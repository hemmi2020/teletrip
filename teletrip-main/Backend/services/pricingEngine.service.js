const crypto = require('crypto');
const MarkupEngine = require('./markupEngine.service');
const { getEffectiveRates } = require('./currency.service');
const Quote = require('../models/quote.model');
const { computeCustomerCancellationBracket, getBookingPolicySettings } = require('../utils/bookingRules.util');

// Configurable FX spread buffer to protect against currency fluctuations (e.g., 2%)
const DEFAULT_FX_SPREAD_BUFFER = 1.02;

class PricingEngine {
  /**
   * Calculate customer price in PKR for a raw net amount in supplier currency
   * Formula:
   * 1. Marked up net = rule.calculationType(net, markupValue)
   * 2. Marked up with service fee = markedUpNet * (1 + serviceChargePct / 100)
   * 3. Total PKR = Math.ceil(markedUpWithFee * fxRate * fxSpreadBuffer)
   */
  calculatePkrPrice(rawNet, rule, fxRate, serviceChargePct, fxSpreadBuffer = DEFAULT_FX_SPREAD_BUFFER) {
    const net = Number(rawNet);
    const fx = Number(fxRate);
    const spread = Number(fxSpreadBuffer);
    if (!Number.isFinite(net) || net <= 0 || !Number.isFinite(fx) || fx <= 0 || !Number.isFinite(spread) || spread <= 0) {
      return {
        markedUpNetSupplier: 0,
        totalPkr: 0,
        effectiveFx: 0
      };
    }

    // 1. Apply markup rule (percentage or fixed)
    let markedUp = net;
    if (rule) {
      if (rule.calculationType === 'percentage') {
        markedUp = net * (1 + ((Number(rule.markupValue) || 0) / 100));
      } else if (rule.calculationType === 'fixed_amount') {
        markedUp = net + (Number(rule.markupValue) || 0);
      }
    }

    // 2. Apply service charge / gateway fee percentage
    const serviceFeeMultiplier = 1 + ((Number(serviceChargePct) || 0) / 100);
    const markedUpWithFee = markedUp * serviceFeeMultiplier;

    // 3. Convert to PKR with FX buffer and deterministic whole-rupee ceiling
    const effectiveFx = fx * spread;
    const totalPkr = Math.ceil(markedUpWithFee * effectiveFx);

    return {
      markedUpNetSupplier: Math.round(markedUp * 100) / 100,
      totalPkr: totalPkr,
      effectiveFx
    };
  }

  /**
   * Process and sanitize a single rate object according to HBX APItude certification
   */
  processRate(rate, rule, fxRate, serviceChargePct, fxSpreadBuffer = DEFAULT_FX_SPREAD_BUFFER, options = {}) {
    const rawNet = parseFloat(rate.net || rate.sellingRate || 0);
    const calc = this.calculatePkrPrice(rawNet, rule, fxRate, serviceChargePct, fxSpreadBuffer);
    const totalPkr = typeof calc === 'number' ? calc : (calc?.totalPkr || 0);

    // 1. Separate included vs excluded (pay-at-hotel) taxes
    // Under HBX rules: taxes with included === false MUST NOT be added into online PKR total
    // They must remain in their native hotel currency with clear disclosure.
    const excludedTaxes = [];
    let includedTaxesCount = 0;

    const rawTaxes = Array.isArray(rate.taxes?.taxes)
      ? rate.taxes.taxes
      : (Array.isArray(rate.taxes) ? rate.taxes : []);

    rawTaxes.forEach(t => {
      if (t && (t.included === false || t.included === 'false')) {
        excludedTaxes.push({
          amount: t.amount?.toString() || '0.00',
          currency: t.currency || rate.currency || 'AED',
          included: false,
          type: t.type || 'TAX',
          description: 'Payable directly at the property upon check-in.'
        });
      } else if (t) {
        includedTaxesCount++;
      }
    });

    // Break total into base fare and included taxes/fees (typical 78% base, 22% taxes/charges split for clear presentation)
    const baseFarePkr = totalPkr > 0 ? Math.round(totalPkr * 0.78) : 0;
    const taxesAndFeesPkr = totalPkr > 0 ? (totalPkr - baseFarePkr) : 0;

    // 2. Preserve raw supplier cancellation policies snapshot, then apply Telitrip Date Brackets
    // (Partial tiers are suppressed; within 72h becomes NRF; zero supplier deadline leakage to client)
    const rawPoliciesSnapshot = Array.isArray(rate.cancellationPolicies)
      ? rate.cancellationPolicies.map(cp => ({
          amount: cp?.amount,
          from: cp?.from,
          percent: cp?.percent,
          currency: cp?.currency || rate.currency || options?.supplierCurrency || 'AED'
        }))
      : [];

    const bracket = computeCustomerCancellationBracket(rawPoliciesSnapshot, rate.rateClass, {
      userOverrideDaysBeforeSupplier: options?.userOverrideDaysBeforeSupplier ?? null,
      totalPkr,
      bracketConfig: options?.bracketConfig || null
    });

    // 3. ZERO LEAKAGE: Strip raw wholesale net, margin percentages, and supplier internal math
    delete rate.net;
    delete rate.sellingRate;
    delete rate.wholesaleNet;
    delete rate.markupApplied;
    delete rate.commission;
    delete rate.supplierNet;
    delete rate.wholesalePrice;
    delete rate.agencyCommission;

    // 4. Attach clean, server-computed PKR fields & bracketed customer cancellation policy only
    rate.displayCurrency = 'PKR';
    rate.pricePkr = totalPkr;
    rate.totalAmountPkr = totalPkr;
    rate.baseFarePkr = baseFarePkr;
    rate.taxesAndFeesPkr = taxesAndFeesPkr;
    rate.price = totalPkr; // Backward compatibility
    rate.rateClass = bracket.effectiveRateClass;
    rate.isFreeCancellation = bracket.isFreeCancellation;
    rate.customerCancellationDeadline = bracket.customerDeadline ? bracket.customerDeadline.toISOString() : null;
    rate.cancellationPolicies = bracket.customerPolicies;
    rate.excludedTaxes = excludedTaxes;
    rate.packaging = Boolean(rate.packaging);
    rate.rateComments = rate.rateComments || '';

    return {
      totalPkr,
      baseFarePkr,
      taxesAndFeesPkr,
      bracket,
      rawPoliciesSnapshot
    };
  }

  /**
   * Process a hotel entity: sanitize all rooms and rates, calculate min/max rates in PKR
   */
  processHotel(hotel, destinationName, fxData, rules, options = {}) {
    if (!hotel) return hotel;

    const starRating = hotel.categoryCode ? parseInt(hotel.categoryCode.replace(/\D/g, '')) || null : null;
    const rule = MarkupEngine.matchRule(rules, hotel.code, destinationName || hotel.destinationName || hotel.zoneName, starRating);

    const supplierCurrency = (hotel.currency || 'AED').toUpperCase();
    if (supplierCurrency !== 'PKR' && !fxData.effective[supplierCurrency]) {
      console.warn(`[PricingEngine] Unknown supplier currency "${supplierCurrency}" in processHotel — falling back to AED FX rate`);
    }
    const fxRate = supplierCurrency === 'PKR' ? 1 : (fxData.effective[supplierCurrency] || fxData.effective.AED || 75.39);
    const fxSpreadBuffer = supplierCurrency === 'PKR' ? 1 : DEFAULT_FX_SPREAD_BUFFER;
    const serviceChargePct = fxData.settings?.serviceChargePercentage ?? fxData.settings?.transactionFeePercentage ?? 1;

    let minRatePkr = Infinity;
    let maxRatePkr = -Infinity;
    let minRateTaxesPkr = 0;
    let minRateBaseFarePkr = 0;

    if (Array.isArray(hotel.rooms)) {
      hotel.rooms.forEach(room => {
        if (Array.isArray(room.rates)) {
          room.rates.forEach(rate => {
            const { totalPkr, baseFarePkr, taxesAndFeesPkr, bracket, rawPoliciesSnapshot } = this.processRate(
              rate,
              rule,
              fxRate,
              serviceChargePct,
              fxSpreadBuffer,
              {
                ...options,
                supplierCurrency
              }
            );

            if (options?.auditMap instanceof Map && rate?.rateKey) {
              options.auditMap.set(rate.rateKey, {
                rawPolicies: rawPoliciesSnapshot,
                supplierDeadline: bracket.supplierDeadline,
                customerDeadline: bracket.customerDeadline,
                bracketKey: bracket.bracketKey,
                isFreeCancellation: bracket.isFreeCancellation
              });
            }

            if (totalPkr > 0) {
              if (totalPkr < minRatePkr) {
                minRatePkr = totalPkr;
                minRateTaxesPkr = taxesAndFeesPkr;
                minRateBaseFarePkr = baseFarePkr;
              }
              if (totalPkr > maxRatePkr) {
                maxRatePkr = totalPkr;
              }
            }
          });
        }
      });
    }

    // Set hotel-level PKR pricing
    hotel.currency = 'PKR';
    hotel.displayCurrency = 'PKR';
    if (minRatePkr !== Infinity) {
      hotel.minRatePkr = minRatePkr;
      hotel.minRate = minRatePkr;
      hotel.minRateTaxesPkr = minRateTaxesPkr;
      hotel.minRateBaseFarePkr = minRateBaseFarePkr;
    } else {
      hotel.minRatePkr = 0;
      hotel.minRate = 0;
      hotel.minRateTaxesPkr = 0;
      hotel.minRateBaseFarePkr = 0;
    }
    if (maxRatePkr !== -Infinity) {
      hotel.maxRatePkr = maxRatePkr;
      hotel.maxRate = maxRatePkr;
    } else {
      hotel.maxRatePkr = 0;
      hotel.maxRate = 0;
    }

    return hotel;
  }

  /**
   * Process hotel list from Availability search
   */
  async processHotelsList(hotels, destinationName = '', options = {}) {
    if (!Array.isArray(hotels) || hotels.length === 0) return hotels;

    const [rules, fxData, bookingPolicy] = await Promise.all([
      MarkupEngine.getActiveRules(),
      getEffectiveRates(),
      getBookingPolicySettings()
    ]);

    const mergedOptions = { ...options, bracketConfig: bookingPolicy };
    for (let i = 0; i < hotels.length; i++) {
      this.processHotel(hotels[i], destinationName, fxData, rules, mergedOptions);
    }

    return hotels;
  }

  /**
   * Process CheckRate response, sanitize rates, and create a locked, tamper-proof server Quote
   */
  async processCheckRateAndCreateQuote(checkRateResponse, destinationName = '', options = {}) {
    if (!checkRateResponse?.hotel) return { sanitizedResponse: checkRateResponse, quote: null };

    const hotel = checkRateResponse.hotel;
    const [rules, fxData, bookingPolicy] = await Promise.all([
      MarkupEngine.getActiveRules(),
      getEffectiveRates(),
      getBookingPolicySettings()
    ]);

    const starRating = hotel.categoryCode ? parseInt(hotel.categoryCode.replace(/\D/g, '')) || null : null;
    const rule = MarkupEngine.matchRule(rules, hotel.code, destinationName || hotel.destinationName || hotel.zoneName, starRating);

    const supplierCurrency = (hotel.currency || 'AED').toUpperCase();
    if (supplierCurrency !== 'PKR' && !fxData.effective[supplierCurrency]) {
      console.warn(`[PricingEngine] Unknown supplier currency "${supplierCurrency}" in processHotel — falling back to AED FX rate`);
    }
    const fxRate = supplierCurrency === 'PKR' ? 1 : (fxData.effective[supplierCurrency] || fxData.effective.AED || 75.39);
    const fxSpreadBuffer = supplierCurrency === 'PKR' ? 1 : DEFAULT_FX_SPREAD_BUFFER;
    const serviceChargePct = fxData.settings?.serviceChargePercentage ?? fxData.settings?.transactionFeePercentage ?? 1;

    // Keep an internal copy of raw supplier values before sanitization for server-side quote records
    const rawNetByRateKey = new Map();
    if (Array.isArray(hotel.rooms)) {
      hotel.rooms.forEach(room => {
        if (Array.isArray(room.rates)) {
          room.rates.forEach(rate => {
            if (rate?.rateKey) {
              rawNetByRateKey.set(rate.rateKey, parseFloat(rate.net || rate.sellingRate || 0));
            }
          });
        }
      });
    }

    // Sanitize the hotel response and capture raw supplier cancellation audit info
    const auditMap = new Map();
    this.processHotel(hotel, destinationName, fxData, rules, { ...options, auditMap, bracketConfig: bookingPolicy });

    const validPrimaryRates = [];
    const extraSingleRoomRates = [];
    if (Array.isArray(hotel.rooms)) {
      hotel.rooms.forEach((room, idx) => {
        if (Array.isArray(room.rates) && room.rates.length > 0) {
          const r0 = room.rates[0];
          if (r0 && r0.rateKey && r0.pricePkr > 0) {
            validPrimaryRates.push(r0);
          }
          if (hotel.rooms.length === 1 && idx === 0 && room.rates.length > 1) {
            room.rates.slice(1).forEach(extra => {
              if (extra && extra.rateKey && extra.pricePkr > 0) {
                extraSingleRoomRates.push(extra);
              }
            });
          }
        }
      });
    }

    const createSingleQuote = async (rateObj, roomsSnapshot, customRateKey = null) => {
      const quoteId = `QT_${crypto.randomBytes(12).toString('hex')}`;
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
      const rk = customRateKey || rateObj.rateKey;
      const supplierNet = rawNetByRateKey.get(rateObj.rateKey) ?? 0;
      const audit = auditMap.get(rateObj.rateKey) || {};

      return Quote.create({
        quoteId,
        rateKey: rk,
        hotelbedsRateKey: rateObj.rateKey,
        hotelCode: hotel.code?.toString(),
        hotelName: hotel.name,
        checkIn: checkRateResponse.hotel?.checkIn,
        checkOut: checkRateResponse.hotel?.checkOut,
        displayCurrency: 'PKR',
        totalPkr: rateObj.pricePkr,
        baseFarePkr: rateObj.baseFarePkr,
        taxesAndFeesPkr: rateObj.taxesAndFeesPkr,
        excludedTaxes: rateObj.excludedTaxes || [],
        cancellationPolicies: rateObj.cancellationPolicies || [],
        hotelbedsCancellationDeadline: audit.supplierDeadline || null,
        customerCancellationDeadline: audit.customerDeadline || null,
        cancellationBracket: audit.bracketKey || null,
        isFreeCancellation: Boolean(audit.isFreeCancellation),
        rawSupplierCancellationPolicies: audit.rawPolicies || [],
        rooms: roomsSnapshot,
        supplierCurrency,
        supplierNet,
        markupRuleApplied: rule ? { name: rule.name, type: rule.ruleType, value: rule.markupValue } : null,
        exchangeRateUsed: fxRate,
        fxSpreadBufferUsed: fxSpreadBuffer,
        serviceChargePctUsed: serviceChargePct,
        expiresAt
      });
    };

    let createdQuote = null;
    if (validPrimaryRates.length === 1) {
      try {
        createdQuote = await createSingleQuote(validPrimaryRates[0], hotel.rooms);
        for (const extra of extraSingleRoomRates) {
          await createSingleQuote(extra, hotel.rooms);
        }
        console.log(`🔒 [PricingEngine] Generated tamper-proof quote ${createdQuote.quoteId} for rateKey (${validPrimaryRates[0].pricePkr} PKR)`);
      } catch (err) {
        console.error('Failed to save quote in DB:', err.message);
      }
    } else if (validPrimaryRates.length > 1) {
      try {
        // Create individual per-room Quotes so per-rateKey verification succeeds
        for (let i = 0; i < validPrimaryRates.length; i++) {
          const r = validPrimaryRates[i];
          await createSingleQuote(r, [hotel.rooms[i]]);
        }

        // Create combined multi-room Quote using strictest (earliest) cancellation deadline across rooms
        const combinedRateKeys = validPrimaryRates.map(r => r.rateKey);
        const totalPkr = validPrimaryRates.reduce((sum, r) => sum + (r.pricePkr || 0), 0);
        const baseFarePkr = validPrimaryRates.reduce((sum, r) => sum + (r.baseFarePkr || 0), 0);
        const taxesAndFeesPkr = validPrimaryRates.reduce((sum, r) => sum + (r.taxesAndFeesPkr || 0), 0);
        const excludedTaxes = validPrimaryRates.flatMap(r => r.excludedTaxes || []);
        const totalSupplierNet = combinedRateKeys.reduce((sum, rk) => sum + (rawNetByRateKey.get(rk) || 0), 0);

        const audits = combinedRateKeys.map(rk => auditMap.get(rk) || {});
        const allFree = audits.length > 0 && audits.every(a => a.isFreeCancellation);
        const rawSupplierPolicies = audits.flatMap(a => a.rawPolicies || []);
        const supplierDeadlines = audits
          .map(a => (a.supplierDeadline ? new Date(a.supplierDeadline).getTime() : NaN))
          .filter(ms => Number.isFinite(ms))
          .sort((a, b) => a - b);
        const customerDeadlines = audits
          .map(a => (a.customerDeadline ? new Date(a.customerDeadline).getTime() : NaN))
          .filter(ms => Number.isFinite(ms))
          .sort((a, b) => a - b);
        const earliestSupplier = supplierDeadlines.length > 0 ? new Date(supplierDeadlines[0]) : null;
        const earliestCustomer = allFree && customerDeadlines.length > 0 ? new Date(customerDeadlines[0]) : null;
        const multiCustomerPolicies = earliestCustomer
          ? [{
              from: earliestCustomer.toISOString(),
              amountPkr: totalPkr,
              amount: totalPkr,
              currency: 'PKR',
              isFullPenalty: true
            }]
          : [];

        if (totalPkr > 0) {
          const quoteId = `QT_${crypto.randomBytes(12).toString('hex')}`;
          const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
          createdQuote = await Quote.create({
            quoteId,
            rateKey: combinedRateKeys.join(','),
            hotelbedsRateKey: combinedRateKeys[0],
            hotelCode: hotel.code?.toString(),
            hotelName: hotel.name,
            checkIn: checkRateResponse.hotel?.checkIn,
            checkOut: checkRateResponse.hotel?.checkOut,
            displayCurrency: 'PKR',
            totalPkr,
            baseFarePkr,
            taxesAndFeesPkr,
            excludedTaxes,
            cancellationPolicies: multiCustomerPolicies,
            hotelbedsCancellationDeadline: earliestSupplier,
            customerCancellationDeadline: earliestCustomer,
            cancellationBracket: allFree ? (audits[0]?.bracketKey || null) : 'multi_room_nrf',
            isFreeCancellation: allFree,
            rawSupplierCancellationPolicies: rawSupplierPolicies,
            rooms: hotel.rooms,
            supplierCurrency,
            supplierNet: totalSupplierNet,
            markupRuleApplied: rule ? { name: rule.name, type: rule.ruleType, value: rule.markupValue } : null,
            exchangeRateUsed: fxRate,
            fxSpreadBufferUsed: fxSpreadBuffer,
            serviceChargePctUsed: serviceChargePct,
            expiresAt
          });
          console.log(`🔒 [PricingEngine] Generated multi-room quote ${createdQuote.quoteId} (${totalPkr} PKR across ${validPrimaryRates.length} rooms)`);
        }
      } catch (err) {
        console.error('Failed to save multi-room quote in DB:', err.message);
      }
    }

    return {
      sanitizedResponse: checkRateResponse,
      quote: createdQuote
    };
  }

  /**
   * Look up a quote by quoteId or rateKey to get the verified, tamper-proof amount in PKR
   */
  async getVerifiedAmount(quoteId, rateKey) {
    const now = new Date();
    if (quoteId) {
      const quote = await Quote.findOne({ quoteId, expiresAt: { $gt: now }, totalPkr: { $gt: 0 } });
      if (quote) {
        if (rateKey) {
          const qKeys = String(quote.rateKey || '').split(',').filter(Boolean);
          const matchesRateKey = (quote.rateKey === rateKey) || qKeys.includes(rateKey) || (quote.hotelbedsRateKey === rateKey);
          if (!matchesRateKey) {
            return {
              valid: false,
              amountPkr: null,
              quote: null
            };
          }
        }
        return {
          valid: true,
          amountPkr: quote.totalPkr,
          quote
        };
      }
    }

    if (rateKey) {
      // Find latest unexpired quote with this rateKey
      const quote = await Quote.findOne({ rateKey, expiresAt: { $gt: now }, totalPkr: { $gt: 0 } }).sort({ createdAt: -1 });
      if (quote) {
        return {
          valid: true,
          amountPkr: quote.totalPkr,
          quote
        };
      }
    }

    return {
      valid: false,
      amountPkr: null,
      quote: null
    };
  }
}

const pricingEngineInstance = new PricingEngine();
pricingEngineInstance.DEFAULT_FX_SPREAD_BUFFER = DEFAULT_FX_SPREAD_BUFFER;
module.exports = pricingEngineInstance;
