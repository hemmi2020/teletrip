const mongoose = require('mongoose');
const bookingModel = require('../models/booking.model');
const PricingEngine = require('./pricingEngine.service');
const { getBookingPolicySettings, getEffectiveUserBookingPolicy, computeCustomerCancellationBracket } = require('../utils/bookingRules.util');

function extractHbConfirmationFields(hotelbedsData) {
  const hbBooking = hotelbedsData?.booking || hotelbedsData || {};
  const hbHotel = hbBooking?.hotel || {};
  const hbSupplier = hbHotel?.supplier || hbBooking?.supplier || null;
  const hbInvoice = hbBooking?.invoiceCompany || null;
  const hbIncoming = hbHotel?.incomingOffice || null;
  const hbRooms = Array.isArray(hbHotel?.rooms) ? hbHotel.rooms : [];

  const rawPolicies = [];
  const roomUpdates = hbRooms.map((hbRoom) => {
    const rate = hbRoom?.rates?.[0] || {};
    if (Array.isArray(rate.cancellationPolicies)) {
      rate.cancellationPolicies.forEach((cp) => {
        if (cp && cp.from) {
          rawPolicies.push({
            amount: cp.amount,
            from: cp.from,
            percent: cp.percent,
            currency: cp.currency || hbBooking?.currency || 'EUR',
          });
        }
      });
    }
    return {
      roomName: hbRoom?.name || null,
      roomCode: hbRoom?.code || null,
      boardCode: rate?.boardCode || null,
      boardName: rate?.boardName || null,
      rateComments: rate?.rateComments || null,
      rateClass: rate?.rateClass || null,
      paymentType: rate?.paymentType || null,
      taxes: rate?.taxes || null,
      paxes: Array.isArray(hbRoom?.paxes) ? hbRoom.paxes : [],
    };
  });

  return {
    supplier: hbSupplier ? { name: hbSupplier.name || '', vatNumber: hbSupplier.vatNumber || '' } : null,
    invoiceCompany: hbInvoice
      ? { code: hbInvoice.code || '', company: hbInvoice.company || '', registrationNumber: hbInvoice.registrationNumber || '' }
      : null,
    incomingOffice: hbIncoming ? { code: hbIncoming.code ?? '', name: hbIncoming.name || '' } : null,
    categoryName: hbHotel?.categoryName || null,
    categoryCode: hbHotel?.categoryCode || null,
    destinationName: hbHotel?.destinationName || null,
    zoneName: hbHotel?.zoneName || null,
    totalNet: hbBooking?.totalNet !== undefined ? Number(hbBooking.totalNet) : null,
    currency: hbBooking?.currency || null,
    rawPolicies,
    roomUpdates,
  };
}

// ==================== SHARED PAYMENT VERIFICATION & FINALIZATION HELPERS ====================
async function resolveVerifiedPaymentAmount({ quoteId, rateKey, items, bookingRecord, bookingData }) {
  // Already-confirmed reserved booking (Pay Later / Free Cancellation with Hotelbeds ref):
  // Always charge the locked server-saved PKR total instead of re-validating an expired quote.
  const isConfirmedReserved = Boolean(
    bookingRecord && (
      bookingRecord.hotelBooking?.confirmationNumber ||
      bookingRecord.backup?.hotelbedsBookingData?.booking?.reference ||
      bookingRecord.transferBooking?.confirmationNumber ||
      bookingRecord.activityBooking?.confirmationNumber
    )
  );
  if (isConfirmedReserved) {
    const lockedAmount = Math.ceil(Number(
      bookingRecord.currencyConversion?.totalPKR ||
      bookingRecord.pricing?.totalAmount ||
      bookingRecord.totalAmount ||
      0
    ));
    if (Number.isFinite(lockedAmount) && lockedAmount > 0) {
      return {
        valid: true,
        amountPkr: lockedAmount,
        currency: 'PKR',
        lockedFromBooking: true,
        quote: null
      };
    }
  }

  const itemList = Array.isArray(items) ? items : [];
  const itemRateKeys = itemList.map(i => i?.rateKey).filter(Boolean);
  const itemQuoteIds = itemList.map(i => i?.quoteId).filter(Boolean);
  const hbRooms = Array.isArray(bookingData?.hotelbedsBookingRequest?.rooms)
    ? bookingData.hotelbedsBookingRequest.rooms
    : [];
  const hasExplicitQuoteOrRate = Boolean(quoteId || rateKey || itemRateKeys.length > 0 || itemQuoteIds.length > 0);

  if (hasExplicitQuoteOrRate) {
    // 1. Check if top-level quoteId resolves to a single combined multi-room Quote covering all items
    if (quoteId) {
      const topVerified = await PricingEngine.getVerifiedAmount(quoteId, null);
      if (topVerified.valid && topVerified.amountPkr > 0) {
        if (topVerified.quote?.expiresAt && new Date(topVerified.quote.expiresAt) <= new Date()) {
          return { valid: false, statusCode: 400, error: 'Quote has expired. Please refresh prices.' };
        }
        const qRateKeys = String(topVerified.quote?.rateKey || '').split(',').filter(Boolean);
        let coversAllItems = false;

        if (itemList.length <= 1) {
          if (itemRateKeys.length === 1) {
            coversAllItems = qRateKeys.length === 0 || qRateKeys.includes(itemRateKeys[0]);
          } else if (rateKey) {
            coversAllItems = qRateKeys.length === 0 || qRateKeys.includes(rateKey);
          } else {
            coversAllItems = true;
          }
        } else {
          // Multi-item cart: NEVER treat itemRateKeys.length <= 1 as covering itemList.length > 1
          if (itemRateKeys.length === 0 && itemQuoteIds.length === 0) {
            coversAllItems = qRateKeys.length >= itemList.length;
          } else if (itemRateKeys.length === itemList.length) {
            coversAllItems = itemRateKeys.every(rk => qRateKeys.includes(rk));
          } else {
            coversAllItems = false;
          }
        }

        if (coversAllItems) {
          return {
            valid: true,
            amountPkr: Math.ceil(Number(topVerified.amountPkr)),
            currency: (topVerified.quote?.displayCurrency || 'PKR').toUpperCase(),
            quote: topVerified.quote
          };
        }
      } else if (itemRateKeys.length === 0 && itemQuoteIds.length === 0) {
        return { valid: false, statusCode: 400, error: 'Invalid or expired pricing quote' };
      }
    }

    // 2. Multi-room or per-item quote lookup (deduplicated by quoteId or rateKey)
    const pairs = [];
    if (itemList.length > 0 && (itemRateKeys.length > 0 || itemQuoteIds.length > 0)) {
      for (let idx = 0; idx < itemList.length; idx++) {
        const item = itemList[idx];
        const qId = item?.quoteId || (itemList.length === 1 ? quoteId : null) || null;
        const rKey = item?.rateKey || (idx === 0 && itemList.length === 1 ? rateKey : null) || null;
        if (!qId && !rKey) {
          return { valid: false, statusCode: 400, error: 'Each item requires a valid server pricing quote or rateKey' };
        }
        pairs.push({ qId, rKey });
      }
    } else if (itemList.length > 1 && quoteId) {
      return { valid: false, statusCode: 400, error: 'Pricing quote does not cover all booking items' };
    } else {
      pairs.push({ qId: quoteId || null, rKey: rateKey || null });
    }

    const seenQuoteKeys = new Set();
    let totalPkr = 0;
    let lastQuote = null;

    for (const pair of pairs) {
      const verified = await PricingEngine.getVerifiedAmount(pair.qId, pair.rKey);
      if (!verified.valid || !verified.amountPkr || verified.amountPkr <= 0) {
        return { valid: false, statusCode: 400, error: 'Invalid or expired pricing quote' };
      }
      if (verified.quote?.expiresAt && new Date(verified.quote.expiresAt) <= new Date()) {
        return { valid: false, statusCode: 400, error: 'Quote has expired. Please refresh prices.' };
      }
      const dedupeKey = verified.quote?.quoteId || pair.qId || pair.rKey;
      if (!seenQuoteKeys.has(dedupeKey)) {
        seenQuoteKeys.add(dedupeKey);
        totalPkr += Number(verified.amountPkr);
        lastQuote = verified.quote;
      }
    }

    if (totalPkr <= 0 || !Number.isFinite(totalPkr)) {
      return { valid: false, statusCode: 400, error: 'Invalid or expired pricing quote' };
    }

    return {
      valid: true,
      amountPkr: Math.ceil(totalPkr),
      currency: (lastQuote?.displayCurrency || 'PKR').toUpperCase(),
      quote: lastQuote
    };
  }

  // Enforce Quote verification in production when hotelbedsBookingRequest has multiple rooms
  if (process.env.NODE_ENV === 'production' && hbRooms.length > 1) {
    const hbRateKeys = hbRooms.map(r => r?.rateKey).filter(Boolean);
    if (hbRateKeys.length !== hbRooms.length) {
      return { valid: false, statusCode: 400, error: 'Multi-room hotel booking requires verified pricing quotes' };
    }
    const seen = new Set();
    let multiTotal = 0;
    for (const rk of hbRateKeys) {
      const v = await PricingEngine.getVerifiedAmount(null, rk);
      if (!v.valid || !v.amountPkr || v.amountPkr <= 0) {
        return { valid: false, statusCode: 400, error: 'Multi-room hotel booking requires valid server pricing quotes' };
      }
      const key = v.quote?.quoteId || rk;
      if (!seen.has(key)) {
        seen.add(key);
        multiTotal += Number(v.amountPkr);
      }
    }
    return {
      valid: true,
      amountPkr: Math.ceil(multiTotal),
      currency: 'PKR'
    };
  }

  // 3. Fallback ONLY to server-persisted Booking record (never req.body.amount)
  if (!bookingRecord) {
    return { valid: false, statusCode: 400, error: 'Server pricing quote or valid booking is required' };
  }

  const rawServerAmount = bookingRecord.currencyConversion?.totalPKR || bookingRecord.pricing?.totalAmount;
  const numericAmount = Number(rawServerAmount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return { valid: false, statusCode: 400, error: 'Unable to verify server booking amount' };
  }

  const bookingCurrency = (bookingRecord.pricing?.currency || 'PKR').toUpperCase();
  if (bookingCurrency !== 'PKR' && !bookingRecord.currencyConversion?.totalPKR) {
    const converted = await currencyService.convertCurrency(numericAmount, bookingCurrency);
    if (!converted || !Number.isFinite(converted.totalPKR) || converted.totalPKR <= 0) {
      return { valid: false, statusCode: 400, error: 'Unable to convert booking amount to PKR' };
    }
    return {
      valid: true,
      amountPkr: Math.ceil(converted.totalPKR),
      currency: 'PKR'
    };
  }

  return {
    valid: true,
    amountPkr: Math.ceil(numericAmount),
    currency: 'PKR'
  };
}

module.exports = {
  extractHbConfirmationFields,
  resolveVerifiedPaymentAmount,
};
