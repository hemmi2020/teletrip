// Payment Controller (modularized — HBLPay crypto, diagnostics & Pay-on-Site extracted)
const crypto = require('crypto');
const fetch = require('node-fetch');
const mongoose = require('mongoose');
const paymentModel = require('../models/payment.model');
const bookingModel = require('../models/booking.model');
const userModel = require('../models/user.model');
const { evaluateBookingRisk, notifyHighValueOrAdminBooking, sendAdminSecurityAlert, logRiskEvent } = require('../services/bookingRiskGuard.service');
const ApiResponse = require('../utils/response.util');
const { asyncErrorHandler } = require('../middlewares/errorHandler.middleware');
const notificationService = require('../services/notification.service');
const pushService = require('../services/push.service');
const logger = require('../utils/logger.util');
const forge = require('node-forge');
const { confirmBookingWithHotelbeds } = require('../services/hotelbeds.booking.service');
const hotelbedsTransfersService = require('../services/hotelbedsTransfersService');
const activitiesService = require('../services/activities.service');
const PricingEngine = require('../services/pricingEngine.service');
const currencyService = require('../services/currency.service');
const { getBookingPolicySettings, getEffectiveUserBookingPolicy, computeCustomerCancellationBracket, analyzeCancellationPolicy, computeAutoCancelAt } = require('../utils/bookingRules.util');
const { extractHbConfirmationFields, resolveVerifiedPaymentAmount } = require('../services/paymentHelpers.service');
const { HBL_CHANNEL, HBL_TYPE_ID, HBL_TIMEOUT, HBL_RETRY_ATTEMPTS, getHblConfig, parseGarbledDataNative, enhancedDecryptionNative, decryptHBLResponseNodeForge, parseDecryptedParams, generatePaymentId, generateOrderId, encryptHBLData, encryptRequestParameters, buildHBLPayRequest, callHBLPayAPI, validateConfiguration } = require('../services/hblpayCrypto.service');
const payOnSiteController = require('./payOnSite.controller');
const hblpayDiagnosticsController = require('./hblpayDiagnostics.controller');

module.exports.buildHBLPayRequest = buildHBLPayRequest;
module.exports.createPayOnSiteBooking = payOnSiteController.createPayOnSiteBooking;
module.exports.testDecryption = hblpayDiagnosticsController.testDecryption;
module.exports.extractHBLData = hblpayDiagnosticsController.extractHBLData;
module.exports.testHBLDecrypt = hblpayDiagnosticsController.testHBLDecrypt;
module.exports.testYourKeys = hblpayDiagnosticsController.testYourKeys;
module.exports.diagnoseHBLIntegration = hblpayDiagnosticsController.diagnoseHBLIntegration;
module.exports.checkHBLServerStatus = hblpayDiagnosticsController.checkHBLServerStatus;
module.exports.quickHBLCheck = hblpayDiagnosticsController.quickHBLCheck;
module.exports.testUnencryptedHBL = hblpayDiagnosticsController.testUnencryptedHBL;
module.exports.testHBLPDFSample = hblpayDiagnosticsController.testHBLPDFSample;
module.exports.testYourCredentials = hblpayDiagnosticsController.testYourCredentials;
module.exports.testExactPDFFormat = hblpayDiagnosticsController.testExactPDFFormat;
module.exports.testMinimalFields = hblpayDiagnosticsController.testMinimalFields;

async function dispatchPostConfirmationEmails(result, payment) {
  if (!result || result.alreadyProcessed || !result.booking) return;
  const confirmedBooking = result.booking;
  const recipientEmail =
    notificationService.resolveBookingRecipientEmail?.(
      confirmedBooking,
      payment?.billing || payment?.userDetails
    ) ||
    payment?.billing?.email ||
    payment?.userDetails?.email;

  try {
    if (result.bookingStatus === 'confirmed') {
      if (recipientEmail) {
        if (confirmedBooking.bookingType === 'transfer') {
          await notificationService.sendTransferConfirmation(recipientEmail, confirmedBooking);
        } else if (confirmedBooking.bookingType === 'activity') {
          await notificationService.sendActivityConfirmation(recipientEmail, confirmedBooking);
        } else {
          await notificationService.sendPaidHotelConfirmation(recipientEmail, confirmedBooking, payment);
        }
      }
      await notificationService.sendAdminNewBookingAlert(confirmedBooking);
    } else if (result.bookingStatus === 'on_hold') {
      await notificationService.sendAdminUrgentOnHoldAlert(
        confirmedBooking,
        payment,
        result.hotelbedsError || 'Confirmation requires manual intervention'
      );
    }
  } catch (err) {
    console.warn('⚠️ [EMAIL] Post-confirmation email dispatch warning:', err.message);
  }
}

async function finalizeConfirmedPayment(payment, gatewayInfo = {}) {
  const result = await executePaymentFinalization(payment, gatewayInfo);
  setImmediate(() => {
    dispatchPostConfirmationEmails(result, payment).catch(() => {});
  });
  return result;
}

async function executePaymentFinalization(payment, gatewayInfo = {}) {
  const {
    transactionId,
    responseCode,
    responseMessage,
    paymentType,
    cardMasked,
    gatewayResponse,
    via = 'callback'
  } = gatewayInfo;

  // Atomic processing lock so concurrent /success + /webhook deliveries cannot confirm HBX twice
  const lockedPayment = await paymentModel.findOneAndUpdate(
    { _id: payment._id, status: { $in: ['pending', 'initiated'] } },
    { $set: { status: 'processing', updatedAt: new Date() } },
    { new: true }
  );

  if (!lockedPayment) {
    const currentPayment = await paymentModel.findById(payment._id);
    const existingBooking = payment.bookingId ? await bookingModel.findById(payment.bookingId) : null;
    return {
      alreadyProcessed: true,
      bookingStatus: existingBooking?.status || currentPayment?.status || 'confirmed',
      booking: existingBooking
    };
  }

  let booking = lockedPayment.bookingId ? await bookingModel.findById(lockedPayment.bookingId) : null;

  const now = new Date();
  await lockedPayment.updateOne({
    status: 'completed',
    completedAt: now,
    paidAt: now,
    ...(transactionId ? { transactionId } : {}),
    ...(transactionId ? { 'gateway.transactionId': transactionId } : {}),
    ...(responseCode !== undefined ? { 'gateway.responseCode': responseCode } : {}),
    ...(responseMessage !== undefined ? { 'gateway.responseMessage': responseMessage } : {}),
    ...(paymentType !== undefined ? { 'gateway.paymentType': paymentType } : {}),
    ...(cardMasked !== undefined ? { 'gateway.cardMasked': cardMasked } : {}),
    ...(gatewayResponse ? { gatewayResponse } : {}),
    updatedAt: now
  });

  if (!booking) {
    return { alreadyProcessed: false, bookingStatus: 'confirmed', booking: null };
  }

  const bookingPaymentUpdate = {
    'payment.status': 'completed',
    'payment.paidAmount': lockedPayment.amount,
    'payment.paymentDate': now,
    ...(transactionId ? { 'payment.transactionId': transactionId } : {}),
    'payment.method': 'HBLPay',
    autoCancelAt: null,
    autoCancelWarningSentAt: null,
    updatedAt: now
  };
  if (lockedPayment.currencyConversion) {
    bookingPaymentUpdate.currencyConversion = lockedPayment.currencyConversion;
  }

  booking = await bookingModel.findByIdAndUpdate(lockedPayment.bookingId, bookingPaymentUpdate, { new: true });

  // Supersede any pending pay_on_site payment records linked to this booking
  try {
    await paymentModel.updateMany(
      {
        bookingId: lockedPayment.bookingId,
        _id: { $ne: lockedPayment._id },
        paymentMethod: 'pay_on_site',
        status: { $in: ['pending', 'initiated'] }
      },
      { status: 'cancelled', updatedAt: now }
    );
  } catch (supErr) {
    console.warn('⚠️ Non-fatal error cancelling superseded pay_on_site payment:', supErr.message);
  }

  const isHotelBooking = booking && (
    booking.bookingType === 'hotel' ||
    (Boolean(booking.hotelBooking) && booking.bookingType !== 'transfer' && booking.bookingType !== 'activity')
  );

  // Hotelbeds hotel booking confirmation (only after payment completion)
  if (isHotelBooking && !booking.hotelBooking?.confirmationNumber) {
    if (lockedPayment.bookingDetails?.hotelbedsBookingRequest) {
      const riskCheck = await evaluateBookingRisk({
        bookingType: 'hotel',
        userId: booking.user || booking.userId,
        amountPkr: lockedPayment.amount,
        supplierNetPkr: Number(lockedPayment.currencyConversion?.basePKR || booking.currencyConversion?.basePKR || 0),
        paymentMethod: 'hblpay',
        paymentAlreadyCaptured: true,
        bookingReference: booking.bookingReference
      });
      if (!riskCheck.allowed) {
        booking = await bookingModel.findByIdAndUpdate(booking._id, {
          status: 'on_hold',
          'backup.hotelbedsError': `Held by Risk Guard (${riskCheck.code}): ${riskCheck.reason}`,
          'internal.notes': `Payment captured (${via}) but held by API Risk Guard (${riskCheck.code}) — review manually before confirming with Hotelbeds.`,
          'internal.priority': 'urgent',
          updatedAt: new Date()
        }, { new: true });
        await lockedPayment.updateOne({ 'metadata.requiresManualConfirmation': true, 'metadata.hotelbedsError': riskCheck.code, updatedAt: new Date() });
        return { alreadyProcessed: false, bookingStatus: 'on_hold', booking, hotelbedsError: riskCheck.reason };
      }

      console.log(`🏨 [HBLPAY-${via.toUpperCase()}] Confirming booking with Hotelbeds...`);
      try {
        const hotelbedsResult = await confirmBookingWithHotelbeds(
          lockedPayment.bookingDetails.hotelbedsBookingRequest
        );

        if (hotelbedsResult && hotelbedsResult.success) {
          console.log('✅ [HBLPAY] Hotelbeds booking confirmed:', hotelbedsResult.hotelbedsReference);
          const hbFields = extractHbConfirmationFields(hotelbedsResult.hotelbedsData);
          const totalPkr = Math.round(
            Number(booking.currencyConversion?.totalPKR || booking.pricing?.totalAmount || lockedPayment.amount || 0)
          );

          const confirmUpdate = {
            status: 'confirmed',
            confirmedAt: now,
            bookingReference: hotelbedsResult.hotelbedsReference || booking.bookingReference,
            'backup.clientReference': booking.backup?.clientReference || booking.bookingReference,
            'hotelBooking.confirmationNumber': hotelbedsResult.hotelbedsReference,
            'backup.hotelbedsBookingData': hotelbedsResult.hotelbedsData,
            updatedAt: new Date()
          };
          if (hbFields.supplier) confirmUpdate['hotelBooking.supplier'] = hbFields.supplier;
          if (hbFields.invoiceCompany) confirmUpdate['hotelBooking.invoiceCompany'] = hbFields.invoiceCompany;
          if (hbFields.incomingOffice) confirmUpdate['hotelBooking.incomingOffice'] = hbFields.incomingOffice;
          if (hbFields.categoryName) confirmUpdate['hotelBooking.categoryName'] = hbFields.categoryName;
          if (hbFields.categoryCode) confirmUpdate['hotelBooking.categoryCode'] = hbFields.categoryCode;
          if (hbFields.destinationName) confirmUpdate['hotelBooking.destinationName'] = hbFields.destinationName;
          if (hbFields.zoneName) confirmUpdate['hotelBooking.zoneName'] = hbFields.zoneName;
          if (hbFields.totalNet !== null && Number.isFinite(hbFields.totalNet)) confirmUpdate['hotelBooking.totalNet'] = hbFields.totalNet;
          if (hbFields.currency) confirmUpdate['hotelBooking.currency'] = hbFields.currency;

          if (hbFields.rawPolicies.length > 0) {
            confirmUpdate.rawSupplierCancellationPolicies = hbFields.rawPolicies;
          }

          const hasManualOverride = Boolean(booking.manualCancellationOverride?.isOverridden);
          const firstHbRateClass = hbFields.roomUpdates?.[0]?.rateClass || booking.hotelBooking?.rooms?.[0]?.rateClass || '';
          let bracket = null;
          if (!hasManualOverride) {
            let userOverrideDays = null;
            try {
              const userDoc = await userModel.findById(booking.user || booking.userId).select('bookingRestrictions').lean();
              const ov = userDoc?.bookingRestrictions?.autoCancelDaysOverride;
              if (ov !== null && ov !== undefined && ov !== '' && Number.isFinite(Number(ov)) && Number(ov) >= 1) {
                userOverrideDays = Number(ov);
              }
            } catch { /* ignore */ }
            bracket = computeCustomerCancellationBracket(hbFields.rawPolicies, firstHbRateClass, {
              nowMs: now.getTime(),
              userOverrideDaysBeforeSupplier: userOverrideDays,
              totalPkr
            });
            confirmUpdate.isFreeCancellation = bracket.isFreeCancellation;
            confirmUpdate.customerCancellationDeadline = bracket.customerDeadline;
            confirmUpdate.hotelbedsCancellationDeadline = bracket.supplierDeadline;
            confirmUpdate.cancellationBracket = bracket.bracketKey;
          }

          if (Array.isArray(booking.hotelBooking?.rooms) && booking.hotelBooking.rooms.length > 0) {
            confirmUpdate['hotelBooking.rooms'] = booking.hotelBooking.rooms.map((existingRm, idx) => {
              const rmPlain = existingRm.toObject ? existingRm.toObject() : { ...existingRm };
              const hbRm = hbFields.roomUpdates[idx];
              if (hbRm) {
                if (hbRm.paxes?.length > 0) rmPlain.paxes = hbRm.paxes;
                if (hbRm.rateComments) rmPlain.rateComments = hbRm.rateComments;
                if (hbRm.roomName) rmPlain.roomName = hbRm.roomName;
                if (hbRm.roomCode) rmPlain.roomCode = hbRm.roomCode;
                if (hbRm.boardCode) rmPlain.boardCode = hbRm.boardCode;
                if (hbRm.boardName) rmPlain.boardName = hbRm.boardName;
                if (hbRm.taxes) rmPlain.taxes = hbRm.taxes;
                if (hbRm.paymentType) rmPlain.paymentType = hbRm.paymentType;
              }
              if (bracket && !hasManualOverride) {
                rmPlain.rateClass = bracket.effectiveRateClass;
                rmPlain.cancellationPolicies = bracket.customerPolicies;
              }
              return rmPlain;
            });
          }

          booking = await bookingModel.findByIdAndUpdate(booking._id, confirmUpdate, { new: true });
          await lockedPayment.updateOne({
            'metadata.hotelbedsReference': hotelbedsResult.hotelbedsReference,
            'metadata.hotelbedsBookingData': hotelbedsResult.hotelbedsData,
            'metadata.pendingHotelbedsConfirmation': false,
            updatedAt: new Date()
          });
          setImmediate(() => {
            notifyHighValueOrAdminBooking({ booking, amountPkr: lockedPayment.amount, via: 'hblpay' }).catch(() => {});
          });
          return { alreadyProcessed: false, bookingStatus: 'confirmed', booking, hotelbedsReference: hotelbedsResult.hotelbedsReference };
        }

        const errMsg = hotelbedsResult?.error || 'Hotelbeds booking confirmation failed';
        console.error('❌ [HBLPAY] Hotelbeds booking failed:', errMsg);
        booking = await bookingModel.findByIdAndUpdate(booking._id, {
          status: 'on_hold',
          'backup.hotelbedsError': errMsg,
          'internal.notes': `Payment captured (${via}) but Hotelbeds confirmation failed — requires manual confirmation or refund: ${errMsg}`,
          'internal.priority': 'urgent',
          updatedAt: new Date()
        }, { new: true });
        await lockedPayment.updateOne({ 'metadata.requiresManualConfirmation': true, 'metadata.hotelbedsError': errMsg, updatedAt: new Date() });
        setImmediate(async () => {
          notificationService.sendAdminNewBookingAlert(booking).catch(err =>
            console.warn('⚠️ Failed to send urgent admin on_hold alert:', err.message)
          );
          const { isNotificationEnabled } = require('../utils/notificationSettings.util');
          if (await isNotificationEnabled('admin', 'onHoldUrgent', 'push')) {
            pushService.sendToAdmins({
              title: 'Booking On Hold (Action Required)',
              body: `Paid booking ${booking.bookingReference || ''} failed Hotelbeds confirmation: ${errMsg}`,
              url: `/admin/dashboard?tab=bookings&bookingId=${booking._id}`
            }).catch(() => {});
          }
        });
        return { alreadyProcessed: false, bookingStatus: 'on_hold', booking, hotelbedsError: errMsg };
      } catch (hbError) {
        const errMsg = hbError.message || 'Hotelbeds confirmation exception';
        console.error('❌ [HBLPAY] Hotelbeds exception:', errMsg);
        booking = await bookingModel.findByIdAndUpdate(booking._id, {
          status: 'on_hold',
          'backup.hotelbedsError': errMsg,
          'internal.notes': `Payment captured (${via}) but Hotelbeds confirmation threw error — requires manual confirmation or refund: ${errMsg}`,
          'internal.priority': 'urgent',
          updatedAt: new Date()
        }, { new: true });
        await lockedPayment.updateOne({ 'metadata.requiresManualConfirmation': true, 'metadata.hotelbedsError': errMsg, updatedAt: new Date() });
        setImmediate(async () => {
          notificationService.sendAdminNewBookingAlert(booking).catch(err =>
            console.warn('⚠️ Failed to send urgent admin on_hold alert:', err.message)
          );
          const { isNotificationEnabled } = require('../utils/notificationSettings.util');
          if (await isNotificationEnabled('admin', 'onHoldUrgent', 'push')) {
            pushService.sendToAdmins({
              title: 'Booking On Hold (Exception)',
              body: `Paid booking ${booking.bookingReference || ''} threw an error during Hotelbeds confirmation.`,
              url: `/admin/dashboard?tab=bookings&bookingId=${booking._id}`
            }).catch(() => {});
          }
        });
        return { alreadyProcessed: false, bookingStatus: 'on_hold', booking, hotelbedsError: errMsg };
      }
    } else {
      // Hotel booking missing supplier booking payload — hold for manual confirmation rather than faking confirmed with null confirmationNumber
      booking = await bookingModel.findByIdAndUpdate(booking._id, {
        status: 'on_hold',
        'internal.notes': `Payment captured (${via}) but hotelbedsBookingRequest was missing — requires manual confirmation`,
        'internal.priority': 'urgent',
        updatedAt: new Date()
      }, { new: true });
      await lockedPayment.updateOne({ 'metadata.requiresManualConfirmation': true, 'metadata.hotelbedsError': 'Missing hotelbedsBookingRequest payload', updatedAt: new Date() });
      setImmediate(() => {
        notificationService.sendAdminNewBookingAlert(booking).catch(err =>
          console.warn('⚠️ Failed to send urgent admin on_hold alert:', err.message)
        );
      });
      return { alreadyProcessed: false, bookingStatus: 'on_hold', booking };
    }
  }

  // Transfer booking confirmation via Hotelbeds Transfers API
  if (booking && booking.bookingType === 'transfer' && !booking.transferBooking?.confirmationNumber) {
    if (booking.backup?.hotelbedsBookingRequest || lockedPayment.bookingDetails?.transferBookingRequest || booking.transferBooking?.rateKey) {
      const trfRisk = await evaluateBookingRisk({
        bookingType: 'transfer',
        userId: booking.user || booking.userId,
        amountPkr: lockedPayment.amount,
        supplierNetPkr: Number(lockedPayment.currencyConversion?.basePKR || booking.currencyConversion?.basePKR || 0),
        paymentMethod: 'hblpay',
        paymentAlreadyCaptured: true,
        bookingReference: booking.bookingReference
      });
      if (!trfRisk.allowed) {
        booking = await bookingModel.findByIdAndUpdate(booking._id, {
          status: 'on_hold',
          'backup.hotelbedsError': `Held by Risk Guard (${trfRisk.code}): ${trfRisk.reason}`,
          'internal.notes': `Payment captured (${via}) but held by API Risk Guard (${trfRisk.code}).`,
          'internal.priority': 'urgent',
          updatedAt: new Date()
        }, { new: true });
        await lockedPayment.updateOne({ 'metadata.requiresManualConfirmation': true, updatedAt: new Date() });
        return { alreadyProcessed: false, bookingStatus: 'on_hold', booking, hotelbedsError: trfRisk.reason };
      }
      try {
        const trfResult = await hotelbedsTransfersService.confirmBookingWithHotelbeds(booking, lockedPayment);
        if (trfResult && trfResult.success) {
          booking = await bookingModel.findByIdAndUpdate(booking._id, {
            status: 'confirmed',
            confirmedAt: now,
            bookingReference: trfResult.hotelbedsReference || booking.bookingReference,
            'backup.clientReference': booking.backup?.clientReference || booking.bookingReference,
            'transferBooking.confirmationNumber': trfResult.hotelbedsReference,
            'backup.hotelbedsBookingData': trfResult.hotelbedsData,
            updatedAt: new Date()
          }, { new: true });
          await lockedPayment.updateOne({
            'metadata.hotelbedsReference': trfResult.hotelbedsReference,
            'metadata.hotelbedsBookingData': trfResult.hotelbedsData,
            'metadata.pendingHotelbedsConfirmation': false,
            updatedAt: new Date()
          });
          return { alreadyProcessed: false, bookingStatus: 'confirmed', booking, hotelbedsReference: trfResult.hotelbedsReference };
        }
        const errMsg = trfResult?.error || 'Transfer supplier confirmation failed';
        booking = await bookingModel.findByIdAndUpdate(booking._id, {
          status: 'on_hold',
          'backup.hotelbedsError': errMsg,
          'internal.notes': `Payment captured (${via}) but Transfer confirmation failed: ${errMsg}`,
          'internal.priority': 'urgent',
          updatedAt: new Date()
        }, { new: true });
        await lockedPayment.updateOne({ 'metadata.requiresManualConfirmation': true, updatedAt: new Date() });
        return { alreadyProcessed: false, bookingStatus: 'on_hold', booking, hotelbedsError: errMsg };
      } catch (trfErr) {
        const errMsg = trfErr.message || 'Transfer confirmation exception';
        booking = await bookingModel.findByIdAndUpdate(booking._id, {
          status: 'on_hold',
          'backup.hotelbedsError': errMsg,
          'internal.notes': `Payment captured (${via}) but Transfer confirmation threw error: ${errMsg}`,
          'internal.priority': 'urgent',
          updatedAt: new Date()
        }, { new: true });
        await lockedPayment.updateOne({ 'metadata.requiresManualConfirmation': true, updatedAt: new Date() });
        return { alreadyProcessed: false, bookingStatus: 'on_hold', booking, hotelbedsError: errMsg };
      }
    }
  }

  // Activity booking confirmation via Hotelbeds Activities API (if activityBookingRequest provided)
  if (booking && booking.bookingType === 'activity' && !booking.activityBooking?.confirmationNumber && lockedPayment.bookingDetails?.activityBookingRequest) {
    const actRisk = await evaluateBookingRisk({
      bookingType: 'activity',
      userId: booking.user || booking.userId,
      amountPkr: lockedPayment.amount,
      supplierNetPkr: Number(lockedPayment.currencyConversion?.basePKR || booking.currencyConversion?.basePKR || 0),
      paymentMethod: 'hblpay',
      paymentAlreadyCaptured: true,
      bookingReference: booking.bookingReference
    });
    if (!actRisk.allowed) {
      booking = await bookingModel.findByIdAndUpdate(booking._id, {
        status: 'on_hold',
        'backup.hotelbedsError': `Held by Risk Guard (${actRisk.code}): ${actRisk.reason}`,
        'internal.notes': `Payment captured (${via}) but held by API Risk Guard (${actRisk.code}).`,
        'internal.priority': 'urgent',
        updatedAt: new Date()
      }, { new: true });
      await lockedPayment.updateOne({ 'metadata.requiresManualConfirmation': true, updatedAt: new Date() });
      return { alreadyProcessed: false, bookingStatus: 'on_hold', booking, hotelbedsError: actRisk.reason };
    }
    try {
      const actResult = await activitiesService.createBooking(lockedPayment.bookingDetails.activityBookingRequest);
      const actSupplierRef = actResult?.booking?.reference || actResult?.reference || null;
      const actRef = actSupplierRef || booking.bookingReference;
      booking = await bookingModel.findByIdAndUpdate(booking._id, {
        status: 'confirmed',
        confirmedAt: now,
        ...(actSupplierRef ? { bookingReference: actSupplierRef, 'backup.clientReference': booking.backup?.clientReference || booking.bookingReference } : {}),
        'activityBooking.confirmationNumber': actRef,
        'backup.hotelbedsBookingData': actResult,
        updatedAt: new Date()
      }, { new: true });
      await lockedPayment.updateOne({
        'metadata.hotelbedsReference': actRef,
        'metadata.hotelbedsBookingData': actResult,
        'metadata.pendingHotelbedsConfirmation': false,
        updatedAt: new Date()
      });
      return { alreadyProcessed: false, bookingStatus: 'confirmed', booking, hotelbedsReference: actRef };
    } catch (actErr) {
      const errMsg = actErr.message || 'Activity confirmation exception';
      booking = await bookingModel.findByIdAndUpdate(booking._id, {
        status: 'on_hold',
        'backup.hotelbedsError': errMsg,
        'internal.notes': `Payment captured (${via}) but Activity confirmation threw error: ${errMsg}`,
        'internal.priority': 'urgent',
        updatedAt: new Date()
      }, { new: true });
      await lockedPayment.updateOne({ 'metadata.requiresManualConfirmation': true, updatedAt: new Date() });
      return { alreadyProcessed: false, bookingStatus: 'on_hold', booking, hotelbedsError: errMsg };
    }
  }

  // Remaining confirmed bookings (or already-confirmed / non-HBX)
  booking = await bookingModel.findByIdAndUpdate(booking._id, {
    status: 'confirmed',
    confirmedAt: now,
    updatedAt: new Date()
  }, { new: true });

  return { alreadyProcessed: false, bookingStatus: 'confirmed', booking };
}

// ==================== UPDATED SUCCESS HANDLER ====================
module.exports.handlePaymentSuccess = asyncErrorHandler(async (req, res) => {
  console.log('\n🎉 ========== PAYMENT SUCCESS CALLBACK ==========');
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';

  try {
    let encryptedData = null;

    if (req.url && req.url.includes('data=')) {
      const rawUrl = req.url;
      const dataStart = rawUrl.indexOf('data=') + 5;
      const dataEnd = rawUrl.indexOf('&', dataStart);
      encryptedData = dataEnd === -1 ?
        rawUrl.substring(dataStart) :
        rawUrl.substring(dataStart, dataEnd);
    } else if (req.query && req.query.data) {
      encryptedData = req.query.data;
    } else if (req.body && req.body.data) {
      encryptedData = req.body.data;
    }

    if (!encryptedData) {
      return res.redirect(`${frontendUrl}/payment/failed?reason=missing_data`);
    }

    const { privateKey } = getHblConfig();
    if (!privateKey) {
      return res.redirect(`${frontendUrl}/payment/failed?reason=config_error`);
    }

    const decryptedResponse = decryptHBLResponseNodeForge(encryptedData, privateKey);

    if (!decryptedResponse || Object.keys(decryptedResponse).length === 0) {
      return res.redirect(`${frontendUrl}/payment/failed?reason=key_mismatch`);
    }

    const responseCode = decryptedResponse.RESPONSE_CODE;
    const orderRefNumber = decryptedResponse.ORDER_REF_NUMBER || decryptedResponse.REFERENCE_NUMBER;
    const transactionId = decryptedResponse.TRANSACTION_ID || decryptedResponse.TXN_ID || decryptedResponse.GUID;

    console.log('🎊 [SUCCESS] Decrypted gateway callback:', {
      responseCode,
      orderRefNumber,
      hasTransactionId: !!transactionId
    });

    if (!orderRefNumber) {
      return res.redirect(`${frontendUrl}/payment/failed?reason=payment_not_found`);
    }

    const payment = await paymentModel.findOne({
      $or: [
        { 'gateway.orderRefNumber': orderRefNumber },
        { orderId: orderRefNumber }
      ]
    });

    if (!payment) {
      return res.redirect(`${frontendUrl}/payment/failed?reason=payment_not_found`);
    }

    if (['refunded', 'partially_refunded'].includes(payment.status)) {
      return res.redirect(`${frontendUrl}/payment/failed?reason=payment_refunded&paymentId=${encodeURIComponent(payment.paymentId || '')}`);
    }

    const isSuccess = ['0', '00', '100'].includes(String(responseCode || '').trim());

    // Gateway amount integrity check (prevents tampered/mismatched payment amounts from confirming HBX)
    if (isSuccess) {
      const rawGatewayAmount = decryptedResponse.AMOUNT ?? decryptedResponse.TRANSACTION_AMOUNT ?? decryptedResponse.amount;
      if (rawGatewayAmount !== undefined && rawGatewayAmount !== null && String(rawGatewayAmount).trim() !== '') {
        const gwAmt = parseFloat(String(rawGatewayAmount).replace(/,/g, ''));
        const expectedAmt = Number(payment.amount || 0);
        const tolerance = Math.max(5, expectedAmt * 0.01);
        if (Number.isFinite(gwAmt) && expectedAmt > 0 && Math.abs(gwAmt - expectedAmt) > tolerance) {
          await payment.updateOne({
            status: 'on_hold',
            'metadata.requiresManualConfirmation': true,
            'metadata.amountMismatch': { expectedAmt, gatewayAmt: gwAmt },
            gatewayResponse: decryptedResponse,
            updatedAt: new Date()
          });
          if (payment.bookingId) {
            await bookingModel.findByIdAndUpdate(payment.bookingId, {
              status: 'on_hold',
              'internal.notes': `CRITICAL: HBLPay amount mismatch (expected PKR ${expectedAmt}, got PKR ${gwAmt}). Supplier booking halted.`,
              'internal.priority': 'urgent',
              updatedAt: new Date()
            });
          }
          setImmediate(() => {
            logRiskEvent('payment_amount_mismatch', {
              targetId: payment.bookingId,
              description: `HBLPay success callback amount mismatch: expected ${expectedAmt}, got ${gwAmt}`,
              metadata: { paymentId: payment.paymentId, orderRefNumber, expectedAmt, gwAmt }
            });
            sendAdminSecurityAlert({
              title: 'CRITICAL: HBLPay Amount Mismatch',
              severity: 'critical',
              summary: 'Supplier booking was halted because the paid gateway amount did not match the server payment amount.',
              details: { OrderRef: orderRefNumber, PaymentId: payment.paymentId, ExpectedPKR: expectedAmt, GatewayPKR: gwAmt },
              dedupeKey: `mismatch:${payment.paymentId}`
            }).catch(() => {});
          });
          return res.redirect(`${frontendUrl}/payment/failed?reason=amount_mismatch&paymentId=${encodeURIComponent(payment.paymentId || '')}`);
        }
      }
    }

    if (!isSuccess) {
      await payment.updateOne({
        status: 'failed',
        failedAt: new Date(),
        errorCode: responseCode,
        errorMessage: decryptedResponse.RESPONSE_MESSAGE || 'Payment failed',
        failureReason: decryptedResponse.RESPONSE_MESSAGE || `GATEWAY_CODE_${responseCode}`,
        'gateway.responseCode': responseCode,
        'gateway.responseMessage': decryptedResponse.RESPONSE_MESSAGE,
        gatewayResponse: decryptedResponse,
        updatedAt: new Date()
      });

      if (payment.bookingId) {
        await bookingModel.findByIdAndUpdate(payment.bookingId, {
          'payment.status': 'failed',
          updatedAt: new Date()
        });
      }

      const failEmail = payment?.billing?.email || payment?.userDetails?.email;
      if (failEmail) {
        const failRetryUrl = `${process.env.FRONTEND_URL || 'https://telitrip.com'}/checkout${payment.bookingId ? `?bookingId=${encodeURIComponent(String(payment.bookingId))}` : ''}`;
        setImmediate(() => {
          notificationService.sendPaymentFailureNotification(failEmail, {
            userName: payment?.billing?.firstName || payment?.userDetails?.firstName || 'Customer',
            bookingReference: orderRefNumber || String(payment.bookingId || ''),
            amount: `PKR ${Math.round(parseFloat(payment.amount || 0)).toLocaleString()}`,
            paymentMethod: payment.paymentMethod || 'HBLPay',
            errorMessage: decryptedResponse.RESPONSE_MESSAGE || 'Payment failed',
            retryUrl: failRetryUrl
          }).catch(() => {});
        });
      }

      const failParams = new URLSearchParams({
        RESPONSE_CODE: String(responseCode || ''),
        reason: 'payment_failed',
        message: decryptedResponse.RESPONSE_MESSAGE || 'Payment failed',
        ORDER_REF_NUMBER: orderRefNumber
      });
      return res.redirect(`${frontendUrl}/payment/failed?${failParams.toString()}`);
    }

    const finalization = await finalizeConfirmedPayment(payment, {
      transactionId,
      responseCode,
      responseMessage: decryptedResponse.RESPONSE_MESSAGE,
      paymentType: decryptedResponse.PAYMENT_TYPE,
      cardMasked: decryptedResponse.CARD_NUM_MASKED,
      gatewayResponse: decryptedResponse,
      via: 'success_redirect'
    });

    const successParams = new URLSearchParams({
      RESPONSE_CODE: decryptedResponse.RESPONSE_CODE || '',
      RESPONSE_MESSAGE: decryptedResponse.RESPONSE_MESSAGE || '',
      ORDER_REF_NUMBER: orderRefNumber || '',
      paymentId: payment.paymentId || '',
      sessionId: payment.sessionId || payment.gateway?.sessionId || '',
      amount: payment.amount.toString(),
      currency: payment.currency || 'PKR',
      transactionId: transactionId || '',
      ...(finalization.bookingStatus === 'on_hold' ? { bookingStatus: 'on_hold' } : {})
    });

    return res.redirect(`${frontendUrl}/payment/success?${successParams.toString()}`);
  } catch (error) {
    console.error('❌ [SUCCESS] Error:', error.message);
    return res.redirect(`${frontendUrl}/payment/failed?reason=server_error`);
  }
});

// ==================== PAYMENT CANCEL HANDLER ====================
module.exports.handlePaymentCancel = asyncErrorHandler(async (req, res) => {
  console.log('\n🚫 ========== PAYMENT CANCEL CALLBACK ==========');
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';

  try {
    let encryptedData = null;

    if (req.url && req.url.includes('data=')) {
      const rawUrl = req.url;
      const dataStart = rawUrl.indexOf('data=') + 5;
      const dataEnd = rawUrl.indexOf('&', dataStart);
      encryptedData = dataEnd === -1 ?
        rawUrl.substring(dataStart) :
        rawUrl.substring(dataStart, dataEnd);
    } else if (req.query && req.query.data) {
      encryptedData = req.query.data;
    } else if (req.body && req.body.data) {
      encryptedData = req.body.data;
    }

    if (!encryptedData) {
      return res.redirect(`${frontendUrl}/payment/cancel?reason=no_data`);
    }

    const { privateKey } = getHblConfig();
    if (!privateKey) {
      return res.redirect(`${frontendUrl}/payment/cancel?reason=config_error`);
    }

    const decryptedResponse = decryptHBLResponseNodeForge(encryptedData, privateKey);

    if (!decryptedResponse || Object.keys(decryptedResponse).length === 0) {
      return res.redirect(`${frontendUrl}/payment/cancel?reason=decrypt_failed`);
    }

    const orderRefNumber = decryptedResponse.ORDER_REF_NUMBER || decryptedResponse.REFERENCE_NUMBER;
    let actualAmount = '0';
    let actualCurrency = 'PKR';

    if (orderRefNumber) {
      try {
        const payment = await paymentModel.findOne({
          $or: [
            { 'gateway.orderRefNumber': orderRefNumber },
            { orderId: orderRefNumber }
          ]
        });

        if (payment) {
          actualAmount = payment.amount.toString();
          actualCurrency = payment.currency || 'PKR';

          await payment.updateOne({
            status: 'cancelled',
            cancelledAt: new Date(),
            'gateway.responseCode': decryptedResponse.RESPONSE_CODE,
            'gateway.responseMessage': decryptedResponse.RESPONSE_MESSAGE || 'Payment cancelled',
            gatewayResponse: decryptedResponse,
            updatedAt: new Date()
          });

          // If this was an unpaid booking NOT confirmed with Hotelbeds (e.g. NRF online checkout cancelled on payment page),
          // mark it cancelled, keep full details for Admin CMS, hide from Customer Dashboard, and NEVER send to Hotelbeds.
          if (payment.bookingId) {
            const linkedBooking = await bookingModel.findById(payment.bookingId);
            const alreadyPaid = linkedBooking && ['completed', 'paid'].includes(linkedBooking.payment?.status);
            const sentToSupplier = linkedBooking && Boolean(
              linkedBooking.hotelBooking?.confirmationNumber ||
              linkedBooking.activityBooking?.confirmationNumber ||
              linkedBooking.transferBooking?.confirmationNumber
            );
            if (linkedBooking && !alreadyPaid && !sentToSupplier) {
              const isNrf =
                linkedBooking.isFreeCancellation === false ||
                (Array.isArray(linkedBooking.hotelBooking?.rooms) &&
                  linkedBooking.hotelBooking.rooms.some(r => String(r.rateClass || '').toUpperCase() === 'NRF')) ||
                (!linkedBooking.customerCancellationDeadline && !linkedBooking.supplierCancellationDeadline);
              const isOnlineHblAttempt = linkedBooking.payment?.method !== 'pay_on_site';

              if (isNrf || isOnlineHblAttempt) {
                const now = new Date();
                linkedBooking.status = 'cancelled';
                linkedBooking.payment = linkedBooking.payment || {};
                linkedBooking.payment.status = 'cancelled';
                linkedBooking.hideFromCustomerDashboard = true;
                linkedBooking.paymentCancelledAt = now;
                linkedBooking.cancellation = {
                  ...(linkedBooking.cancellation || {}),
                  cancelledAt: now,
                  reason: isNrf
                    ? 'Non-refundable booking cancelled on payment gateway (unpaid — not sent to supplier)'
                    : 'Payment cancelled on gateway before confirmation (unpaid — not sent to supplier)'
                };
                linkedBooking.timeline = Array.isArray(linkedBooking.timeline) ? linkedBooking.timeline : [];
                linkedBooking.timeline.push({
                  id: Date.now(),
                  event: isNrf ? 'Payment Cancelled (Unpaid NRF)' : 'Payment Cancelled (Unpaid)',
                  description: 'Customer cancelled on payment page. Booking kept for admin review, hidden from customer dashboard, and not sent to Hotelbeds.',
                  timestamp: now,
                  type: 'payment',
                  icon: 'x-circle'
                });
                await linkedBooking.save();
              }
            }
          }
        }
      } catch (dbError) {
        console.error('❌ [CANCEL] Database error:', dbError.message);
      }
    }

    const cancelParams = new URLSearchParams({
      RESPONSE_CODE: decryptedResponse.RESPONSE_CODE || '',
      RESPONSE_MESSAGE: decryptedResponse.RESPONSE_MESSAGE || 'Payment cancelled',
      ORDER_REF_NUMBER: orderRefNumber || '',
      amount: actualAmount,
      currency: actualCurrency,
      status: 'cancelled'
    });

    return res.redirect(`${frontendUrl}/payment/cancel?${cancelParams.toString()}`);
  } catch (error) {
    console.error('❌ [CANCEL] Handler error:', error.message);
    return res.redirect(`${frontendUrl}/payment/cancel?reason=server_error`);
  }
});


// Create HBLPay payment session
module.exports.initiateHBLPayPayment = asyncErrorHandler(async (req, res) => {
  const { bookingData, userData, orderId, bookingId, quoteId } = req.body;
  const onBehalfUserId = req.headers['x-admin-on-behalf-user'];
  const isAdminCaller = ['admin', 'super_admin'].includes(req.user?.role);
  let userId = req.user._id;

  if (onBehalfUserId && isAdminCaller) {
    if (!mongoose.Types.ObjectId.isValid(onBehalfUserId)) {
      return ApiResponse.error(res, 'Invalid on-behalf user ID', 400);
    }
    const targetUser = await userModel.findById(onBehalfUserId);
    if (!targetUser) {
      return ApiResponse.error(res, 'Target customer account not found', 404);
    }
    userId = targetUser._id;
  }

  console.log('🚀 Initiating HBLPay payment:', {
    userId: userId.toString(),
    bookingId,
    quoteId,
    currency: req.body.currency || 'PKR',
    itemCount: bookingData?.items?.length || 0
  });

  if (!userData || !userData.email || !userData.firstName) {
    return ApiResponse.error(res, 'Invalid user data - email and name required', 400);
  }

  if (!bookingData || !bookingData.items || bookingData.items.length === 0) {
    return ApiResponse.error(res, 'Invalid booking data - items required', 400);
  }

  if (!bookingId) {
    return ApiResponse.error(res, 'Booking ID is required', 400);
  }

  // Verify booking ownership and payment state
  let bookingRecord = null;
  try {
    bookingRecord = await bookingModel.findOne({
      _id: bookingId,
      $or: [
        { userId: userId },
        { user: userId }
      ]
    });

    if (!bookingRecord) {
      const bookingWithoutUser = await bookingModel.findOne({ _id: bookingId });
      if (bookingWithoutUser) {
        return ApiResponse.error(res, 'Booking access denied - belongs to different user', 403);
      }
      return ApiResponse.error(res, 'Booking not found', 404);
    }

    if (
      ['completed', 'paid'].includes(bookingRecord.payment?.status) ||
      ['completed', 'paid'].includes(bookingRecord.paymentStatus)
    ) {
      return ApiResponse.error(res, 'This booking is already paid', 400);
    }
    if (['cancelled', 'refunded', 'expired'].includes(bookingRecord.status)) {
      return ApiResponse.error(res, `This booking cannot be paid (status: ${bookingRecord.status})`, 400);
    }
    if (bookingRecord.autoCancelAt && new Date(bookingRecord.autoCancelAt) <= new Date()) {
      return ApiResponse.error(
        res,
        'This reservation has passed its payment deadline and can no longer be paid. Please search again for a new room.',
        400
      );
    }
  } catch (error) {
    console.error('❌ Error finding booking:', error.message);
    return ApiResponse.error(res, 'Database error while finding booking: ' + error.message, 500);
  }

  // Fail-closed server-side pricing verification (NEVER use req.body.amount)
  const serverVerified = await resolveVerifiedPaymentAmount({
    quoteId,
    rateKey: req.body.rateKey,
    items: bookingData.items,
    bookingRecord,
    bookingData
  });

  if (!serverVerified.valid || !serverVerified.amountPkr || serverVerified.amountPkr <= 0) {
    return ApiResponse.error(res, serverVerified.error || 'Unable to verify payment amount from server pricing', serverVerified.statusCode || 400);
  }

  const paymentAmount = serverVerified.amountPkr;
  const currency = serverVerified.currency || 'PKR';

  // Pre-payment API risk check so blocked bookings never charge the customer's card
  const prePayRisk = await evaluateBookingRisk({
    bookingType: bookingRecord?.bookingType || bookingData?.bookingType || 'hotel',
    userId,
    amountPkr: paymentAmount,
    supplierNetPkr: Number(req.body?.currencyConversion?.basePKR || bookingRecord?.currencyConversion?.basePKR || 0),
    paymentMethod: 'hblpay',
    bookingReference: bookingRecord?.bookingReference || '',
    actorUser: req.user
  });
  if (!prePayRisk.allowed) {
    return ApiResponse.error(res, prePayRisk.reason, prePayRisk.statusCode || 400);
  }

  // Sync updated rateKeys & verified retail amount on existing reserved booking before payment
  // (Skip overwriting locked pricing/rateKeys for already-confirmed Hotelbeds reserved bookings)
  if (!serverVerified.lockedFromBooking) {
    try {
      const bookingUpdate = {
        'pricing.totalAmount': paymentAmount,
        'pricing.basePrice': paymentAmount,
        'pricing.currency': currency,
        updatedAt: new Date()
      };
      const hbRooms = bookingData?.hotelbedsBookingRequest?.rooms;
      if (Array.isArray(hbRooms) && hbRooms.length > 0 && Array.isArray(bookingRecord.hotelBooking?.rooms)) {
        const updatedRooms = bookingRecord.hotelBooking.rooms.map((rm, rIdx) => {
          const plainRoom = typeof rm.toObject === 'function' ? rm.toObject() : { ...rm };
          const matchedReqRoom = hbRooms[rIdx];
          const matchedItem = bookingData.items?.[rIdx];
          return {
            ...plainRoom,
            rateKey: matchedReqRoom?.rateKey || matchedItem?.rateKey || plainRoom.rateKey,
            ...(matchedItem?.rateComments ? { rateComments: matchedItem.rateComments } : {})
          };
        });
        bookingUpdate['hotelBooking.rooms'] = updatedRooms;
      }
      if (req.body?.currencyConversion) {
        bookingUpdate.currencyConversion = {
          ...bookingRecord.currencyConversion,
          totalPKR: paymentAmount
        };
      }
      await bookingModel.findByIdAndUpdate(bookingRecord._id, bookingUpdate);
    } catch (syncErr) {
      console.warn('⚠️ Non-fatal error syncing updated rateKeys on booking before HBLPay:', syncErr.message);
    }
  }

  try {
    const finalOrderId = orderId || generateOrderId();
    const paymentId = generatePaymentId();
    const { currencyConversion } = req.body;

    const payment = new paymentModel({
      paymentId,
      userId,
      bookingId: bookingRecord._id,
      amount: paymentAmount,
      currency,
      status: 'pending',
      paymentMethod: 'HBLPay',
      orderId: finalOrderId,
      billing: {
        firstName: userData.firstName,
        lastName: userData.lastName,
        email: userData.email,
        phone: userData.phone,
        address: {
          street: userData.address,
          city: userData.city,
          state: userData.state,
          country: userData.country || 'PK',
          postalCode: userData.postalCode
        }
      },
      userDetails: userData,
      bookingDetails: bookingData,
      currencyConversion: currencyConversion ? {
        originalAmount: currencyConversion.retailAmount || currencyConversion.netAmount || currencyConversion.amountInEUR || paymentAmount,
        originalCurrency: (currencyConversion.fromCurrency || currencyConversion.originalCurrency || 'AED').toUpperCase(),
        exchangeRate: currencyConversion.exchangeRate,
        commissionPercentage: currencyConversion.commissionPercentage || 0,
        serviceChargePercentage: currencyConversion.serviceChargePercentage || currencyConversion.transactionFeePercentage || 1,
        markupPerEuro: currencyConversion.markupPerEuro || 0,
        basePKR: currencyConversion.basePKR,
        markupAmount: currencyConversion.commissionAmount || currencyConversion.markupAmount || 0,
        totalPKR: currencyConversion.totalPKR,
        conversionDate: new Date()
      } : null,
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      gateway: {
        provider: 'HBLPay',
        orderRefNumber: finalOrderId
      },
      metadata: {
        source: 'web',
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      },
      initiatedAt: new Date(),
      expiredAt: new Date(Date.now() + 30 * 60 * 1000)
    });

    await payment.save();

    const hblRequest = buildHBLPayRequest({
      amount: paymentAmount,
      currency,
      orderId: finalOrderId,
      bookingData,
      userData
    }, userId);

    const hblResponse = await callHBLPayAPI(hblRequest);

    if (!hblResponse.IsSuccess) {
      await payment.updateOne({
        status: 'failed',
        failureReason: `${hblResponse.ResponseCode}: ${hblResponse.ResponseMessage}`,
        gatewayResponse: hblResponse,
        updatedAt: new Date()
      });

      return ApiResponse.error(res,
        `Payment gateway error: ${hblResponse.ResponseMessage}`,
        502
      );
    }

    if (!hblResponse.Data || !hblResponse.Data.SESSION_ID) {
      await payment.updateOne({
        status: 'failed',
        failureReason: 'NO_SESSION_ID',
        gatewayResponse: hblResponse,
        updatedAt: new Date()
      });

      return ApiResponse.error(res, 'Failed to create payment session', 502);
    }

    const sessionId = hblResponse.Data.SESSION_ID;

    await payment.updateOne({
      sessionId: sessionId,
      'gateway.sessionId': sessionId,
      transactionId: sessionId,
      'gateway.orderRefNumber': finalOrderId,
      gatewayResponse: hblResponse,
      updatedAt: new Date()
    });

    const paymentUrl = buildRedirectUrl(sessionId);

    return ApiResponse.success(res, {
      sessionId,
      paymentUrl,
      paymentId,
      orderId: finalOrderId,
      amount: paymentAmount,
      currency,
      expiresAt: payment.expiresAt,
      bookingId: bookingRecord._id
    }, 'Payment session created successfully');
  } catch (error) {
    console.error('❌ Payment initiation error:', error.message);
    return ApiResponse.error(res, error.message || 'Failed to initiate payment', 500);
  }
});

// 🔥 Additional helper function to validate user data before payment
const validateUserDataForPayment = (userData) => {
  const required = ['firstName', 'lastName', 'email', 'phone'];
  const missing = required.filter(field => !userData[field]);
  
  if (missing.length > 0) {
    throw new Error(`Missing required user data: ${missing.join(', ')}`);
  }
  
  // Email validation
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(userData.email)) {
    throw new Error('Invalid email format');
  }
  
  return true;
};

// Handle payment return/callback (deprecated unsigned endpoint — always reject unverified calls)
module.exports.handlePaymentReturn = asyncErrorHandler(async (req, res) => {
  return ApiResponse.error(res, 'Unsigned payment return callback is disabled; use RSA-encrypted /success or HMAC-signed /webhook', 403);
});

// Handle webhook notifications (HMAC-SHA256 verified, fail-closed, idempotent)
module.exports.handleWebhook = asyncErrorHandler(async (req, res) => {
  const webhookSecret = process.env.HBL_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return ApiResponse.error(res, 'Webhook secret not configured', 503);
  }

  const rawSig = req.headers['x-hbl-signature'] || req.headers['x-signature'];
  if (!rawSig) {
    return ApiResponse.error(res, 'Missing webhook signature', 401);
  }

  const cleanSig = String(rawSig).replace(/^sha256=/i, '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(cleanSig)) {
    return ApiResponse.error(res, 'Invalid webhook signature format', 401);
  }

  const payloadForHmac = req.rawBody
    ? (Buffer.isBuffer(req.rawBody) ? req.rawBody : String(req.rawBody))
    : (typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));

  const expectedHex = crypto
    .createHmac('sha256', webhookSecret)
    .update(payloadForHmac)
    .digest('hex')
    .toLowerCase();

  const sigBuf = Buffer.from(cleanSig, 'utf8');
  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return ApiResponse.error(res, 'Invalid webhook signature', 401);
  }

  const webhookData = (req.body && typeof req.body === 'object') ? req.body : {};
  const {
    SESSION_ID,
    PAYMENT_STATUS,
    REFERENCE_NUMBER,
    ORDER_REF_NUMBER,
    RESPONSE_CODE,
    RESPONSE_MESSAGE,
    TRANSACTION_ID,
    TXN_ID,
    PAYMENT_TYPE,
    CARD_NUM_MASKED
  } = webhookData;

  console.log('🔔 Verified webhook received:', {
    hasSessionId: !!SESSION_ID,
    orderRef: ORDER_REF_NUMBER || REFERENCE_NUMBER || null,
    status: PAYMENT_STATUS || null,
    responseCode: RESPONSE_CODE || null
  });

  try {
    const orConditions = [];
    if (SESSION_ID) {
      orConditions.push(
        { sessionId: SESSION_ID },
        { 'gateway.sessionId': SESSION_ID },
        { transactionId: SESSION_ID }
      );
    }
    const orderRef = ORDER_REF_NUMBER || REFERENCE_NUMBER;
    if (orderRef) {
      orConditions.push(
        { 'gateway.orderRefNumber': orderRef },
        { orderId: orderRef },
        { paymentId: orderRef }
      );
    }

    if (orConditions.length === 0) {
      return ApiResponse.error(res, 'Missing payment identifier in webhook payload', 400);
    }

    const payment = await paymentModel.findOne({ $or: orConditions });
    if (!payment) {
      return ApiResponse.error(res, 'Payment not found', 404);
    }

    if (payment.status === 'completed') {
      return ApiResponse.success(res, { received: true, alreadyProcessed: true }, 'Webhook already processed');
    }

    const normalizedStatus = String(PAYMENT_STATUS || '').toUpperCase();
    const normalizedCode = String(RESPONSE_CODE ?? '').trim();
    const isSuccess = ['SUCCESS', 'COMPLETED'].includes(normalizedStatus) || ['0', '00', '100'].includes(normalizedCode);
    const isFailure = ['FAILED', 'DECLINED'].includes(normalizedStatus) || (normalizedCode !== '' && !['0', '00', '100'].includes(normalizedCode));

    if (!['pending', 'processing', 'initiated'].includes(payment.status)) {
      return ApiResponse.success(res, { received: true, status: payment.status }, 'Webhook acknowledged');
    }

    if (isSuccess) {
      const rawWebhookAmt = webhookData.AMOUNT ?? webhookData.TRANSACTION_AMOUNT ?? webhookData.amount;
      if (rawWebhookAmt !== undefined && rawWebhookAmt !== null && String(rawWebhookAmt).trim() !== '') {
        const gwAmt = parseFloat(String(rawWebhookAmt).replace(/,/g, ''));
        const expectedAmt = Number(payment.amount || 0);
        const tolerance = Math.max(5, expectedAmt * 0.01);
        if (Number.isFinite(gwAmt) && expectedAmt > 0 && Math.abs(gwAmt - expectedAmt) > tolerance) {
          await payment.updateOne({
            status: 'on_hold',
            'metadata.requiresManualConfirmation': true,
            'metadata.amountMismatch': { expectedAmt, gatewayAmt: gwAmt },
            gatewayResponse: webhookData,
            updatedAt: new Date()
          });
          if (payment.bookingId) {
            await bookingModel.findByIdAndUpdate(payment.bookingId, {
              status: 'on_hold',
              'internal.notes': `CRITICAL: HBLPay webhook amount mismatch (expected PKR ${expectedAmt}, got PKR ${gwAmt}). Supplier booking halted.`,
              'internal.priority': 'urgent',
              updatedAt: new Date()
            });
          }
          setImmediate(() => {
            logRiskEvent('payment_amount_mismatch', {
              targetId: payment.bookingId,
              description: `HBLPay webhook amount mismatch: expected ${expectedAmt}, got ${gwAmt}`,
              metadata: { paymentId: payment.paymentId, orderRef, expectedAmt, gwAmt }
            });
            sendAdminSecurityAlert({
              title: 'CRITICAL: HBLPay Webhook Amount Mismatch',
              severity: 'critical',
              summary: 'Supplier booking was halted because the webhook amount did not match the server payment amount.',
              details: { OrderRef: orderRef, PaymentId: payment.paymentId, ExpectedPKR: expectedAmt, GatewayPKR: gwAmt },
              dedupeKey: `mismatch:${payment.paymentId}`
            }).catch(() => {});
          });
          return ApiResponse.error(res, 'Payment amount mismatch detected and held for manual review', 409);
        }
      }

      const finalization = await finalizeConfirmedPayment(payment, {
        transactionId: TRANSACTION_ID || TXN_ID || SESSION_ID,
        responseCode: normalizedCode || '0',
        responseMessage: RESPONSE_MESSAGE || normalizedStatus,
        paymentType: PAYMENT_TYPE,
        cardMasked: CARD_NUM_MASKED,
        gatewayResponse: webhookData,
        via: 'webhook'
      });
      console.log('✅ Payment updated via verified webhook:', payment.paymentId, finalization.bookingStatus);
      return ApiResponse.success(res, {
        received: true,
        alreadyProcessed: finalization.alreadyProcessed,
        bookingStatus: finalization.bookingStatus
      }, 'Webhook processed');
    }

    if (isFailure) {
      await payment.updateOne({
        status: 'failed',
        failedAt: new Date(),
        failureReason: RESPONSE_MESSAGE || normalizedStatus || `CODE_${normalizedCode}`,
        gatewayResponse: webhookData,
        updatedAt: new Date()
      });

      if (payment.bookingId) {
        await bookingModel.findByIdAndUpdate(payment.bookingId, {
          'payment.status': 'failed',
          updatedAt: new Date()
        });
      }

      const failEmail = payment?.billing?.email || payment?.userDetails?.email;
      if (failEmail) {
        const failRetryUrl = `${process.env.FRONTEND_URL || 'https://telitrip.com'}/checkout${payment.bookingId ? `?bookingId=${encodeURIComponent(String(payment.bookingId))}` : ''}`;
        setImmediate(() => {
          notificationService.sendPaymentFailureNotification(failEmail, {
            userName: payment?.billing?.firstName || payment?.userDetails?.firstName || 'Customer',
            bookingReference: payment?.orderId || String(payment.bookingId || ''),
            amount: `PKR ${Math.round(parseFloat(payment.amount || 0)).toLocaleString()}`,
            paymentMethod: payment.paymentMethod || 'HBLPay',
            errorMessage: RESPONSE_MESSAGE || normalizedStatus || 'Payment declined',
            retryUrl: failRetryUrl
          }).catch(() => {});
        });
      }
      return ApiResponse.success(res, { received: true, status: 'failed' }, 'Webhook failure recorded');
    }

    return ApiResponse.success(res, { received: true }, 'Webhook processed');
  } catch (error) {
    console.error('❌ Webhook error:', error.message);
    return ApiResponse.error(res, 'Webhook processing failed', 500);
  }
});

// Verify payment status
module.exports.verifyPayment = asyncErrorHandler(async (req, res) => {
  const { sessionId, paymentId } = req.params;
  const userId = req.user._id;

  const orConditions = [];
  if (sessionId) {
    orConditions.push(
      { sessionId },
      { 'gateway.sessionId': sessionId },
      { transactionId: sessionId }
    );
  }
  if (paymentId) {
    orConditions.push({ paymentId });
  }

  if (orConditions.length === 0) {
    return ApiResponse.error(res, 'Session ID or Payment ID is required', 400);
  }

  try {
    const payment = await paymentModel.findOne({
      $and: [
        { userId },
        { $or: orConditions }
      ]
    });

    if (!payment) {
      return ApiResponse.error(res, 'Payment not found', 404);
    }

    let booking = null;
    if (payment.status === 'completed' && payment.bookingId) {
      booking = await bookingModel.findById(payment.bookingId).lean();
      if (booking) {
        // Mask wholesale supplier net fields on customer verification payload
        if (booking.hotelBooking) {
          delete booking.hotelBooking.totalNet;
          if (Array.isArray(booking.hotelBooking.rooms)) {
            booking.hotelBooking.rooms = booking.hotelBooking.rooms.map(({ netPrice, ...rest }) => rest);
          }
        }
        if (booking.backup?.hotelbedsBookingData?.booking) {
          delete booking.backup.hotelbedsBookingData.booking.totalNet;
        }
      }
    }

    return ApiResponse.success(res, {
      paymentId: payment.paymentId,
      orderId: payment.orderId || null,
      bookingId: payment.bookingId || null,
      paymentMethod: payment.paymentMethod || 'HBLPay',
      status: payment.status,
      amount: payment.amount,
      currency: payment.currency,
      paidAt: payment.paidAt,
      createdAt: payment.createdAt,
      booking
    }, 'Payment status retrieved');

  } catch (error) {
    console.error('❌ Payment verification error:', error.message);
    return ApiResponse.error(res, 'Failed to verify payment', 500);
  }
});

// Get payment history
module.exports.getPaymentHistory = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id;
  const { page = 1, limit = 10, status } = req.query;

  try {
    const query = { userId };
    if (status) {
      query.status = status;
    }

    const payments = await paymentModel.find(query)
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .select('-gatewayResponse -userDetails');

    const total = await paymentModel.countDocuments(query);

    return ApiResponse.success(res, {
      payments,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit)
      }
    }, 'Payment history retrieved');

  } catch (error) {
    console.error('❌ Payment history error:', error);
    return ApiResponse.error(res, 'Failed to get payment history', 500);
  }
});

// Get payment details
module.exports.getPaymentDetails = asyncErrorHandler(async (req, res) => {
  const { paymentId } = req.params;
  const userId = req.user._id;

  try {
    const payment = await paymentModel.findOne({
      paymentId,
      userId
    }).select('-gatewayResponse');

    if (!payment) {
      return ApiResponse.error(res, 'Payment not found', 404);
    }

    return ApiResponse.success(res, payment, 'Payment details retrieved');

  } catch (error) {
    console.error('❌ Payment details error:', error);
    return ApiResponse.error(res, 'Failed to get payment details', 500);
  }
});

// Process refund (Admin only via requireAdmin middleware)
module.exports.processRefund = asyncErrorHandler(async (req, res) => {
  const { paymentId } = req.params;
  const { amount, reason } = req.body;
  const adminUserId = req.user._id;

  try {
    const payment = await paymentModel.findOne({
      paymentId,
      status: 'completed',
      isDeleted: { $ne: true }
    });

    if (!payment) {
      return ApiResponse.error(res, 'Payment not found or not eligible for refund', 404);
    }

    const numericAmount = Number(amount);
    const refundable = payment.refundableAmount ?? (payment.amount - (payment.refund?.amount || 0));
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > refundable) {
      return ApiResponse.error(res, 'Refund amount exceeds refundable payment amount', 400);
    }

    const isFullRefund = numericAmount === payment.amount;
    const totalRefunded = (payment.refund?.amount || 0) + numericAmount;
    const refundTransactionId = `REF_${payment.paymentId}_${Date.now()}`;
    const now = new Date();

    await payment.updateOne({
      status: isFullRefund ? 'refunded' : 'partially_refunded',
      'refund.amount': totalRefunded,
      'refund.reason': reason,
      'refund.refundedAt': now,
      'refund.refundStatus': 'processed',
      'refund.refundedBy': adminUserId,
      'refund.refundTransactionId': refundTransactionId,
      updatedAt: now
    });

    if (payment.bookingId) {
      await bookingModel.findByIdAndUpdate(payment.bookingId, {
        'payment.status': isFullRefund ? 'refunded' : 'partial_refund',
        'payment.refundedAmount': totalRefunded,
        'payment.refundDate': now,
        ...(isFullRefund ? { status: 'refunded' } : {}),
        updatedAt: now
      });
    }

    console.log('💰 Refund processed:', {
      paymentId,
      refundAmount: numericAmount,
      isFullRefund,
      adminId: adminUserId.toString()
    });

    return ApiResponse.success(res, {
      paymentId,
      refundAmount: numericAmount,
      refundTransactionId,
      status: isFullRefund ? 'refunded' : 'partially_refunded'
    }, 'Refund processed successfully');

  } catch (error) {
    console.error('❌ Refund error:', error.message);
    return ApiResponse.error(res, 'Failed to process refund', 500);
  }
});


// Health check with decryption validation
module.exports.healthCheck = asyncErrorHandler(async (req, res) => {
  try {
    const configCheck = validateConfiguration();
    const cfg = configCheck.cfg;

    if (!configCheck.configured && process.env.NODE_ENV === 'production') {
      return ApiResponse.error(res, `Payment gateway configuration error: Missing ${configCheck.missing.join(', ')}`, 503);
    }

    const decryptionTest = {
      functionAvailable: typeof decryptHBLResponseNodeForge === 'function' && typeof enhancedDecryptionNative === 'function',
      nativeCryptoAvailable: typeof crypto?.privateDecrypt === 'function',
      nodeForgeAvailable: !!forge,
      privateKeyConfigured: !!cfg.privateKey
    };

    return ApiResponse.success(res, {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV,
      gateway: 'HBLPay',
      version: '2.0.0',
      configuration: {
        configured: configCheck.configured,
        missing: configCheck.missing,
        userId: !!cfg.userId,
        password: !!cfg.password,
        publicKey: !!cfg.publicKey,
        privateKey: !!cfg.privateKey,
        apiUrl: cfg.apiUrl || null,
        redirectUrl: cfg.redirectUrl || null
      },
      decryption: decryptionTest
    }, 'Payment gateway is healthy with updated decryption');

  } catch (error) {
    return ApiResponse.error(res, 'Payment gateway configuration error: ' + error.message, 503);
  }
});



