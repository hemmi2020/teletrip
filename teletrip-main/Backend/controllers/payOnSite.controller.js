const crypto = require('crypto');
const mongoose = require('mongoose');
const paymentModel = require('../models/payment.model');
const bookingModel = require('../models/booking.model');
const userModel = require('../models/user.model');
const PricingEngine = require('../services/pricingEngine.service');
const ApiResponse = require('../utils/response.util');
const { asyncErrorHandler } = require('../middlewares/errorHandler.middleware');
const notificationService = require('../services/notification.service');
const pushService = require('../services/push.service');
const logger = require('../utils/logger.util');
const { confirmBookingWithHotelbeds } = require('../services/hotelbeds.booking.service');
const hotelbedsTransfersService = require('../services/hotelbedsTransfersService');
const activitiesService = require('../services/activities.service');
const currencyService = require('../services/currency.service');
const { getBookingPolicySettings, getEffectiveUserBookingPolicy, computeCustomerCancellationBracket, analyzeCancellationPolicy, computeAutoCancelAt } = require('../utils/bookingRules.util');
const { extractHbConfirmationFields, resolveVerifiedPaymentAmount } = require('../services/paymentHelpers.service');
const { evaluateBookingRisk, notifyHighValueOrAdminBooking } = require('../services/bookingRiskGuard.service');
const { generatePaymentId, generateOrderId } = require('../services/hblpayCrypto.service');

module.exports.createPayOnSiteBooking = asyncErrorHandler(async (req, res) => {
  const { bookingData, userData, bookingId, currencyConversion, quoteId, adminSettlementMode, sendCustomerEmail } = req.body;
  const onBehalfUserId = req.headers['x-admin-on-behalf-user'];
  const isAdminCaller = ['admin', 'super_admin'].includes(req.user?.role);
  let isAdminOnBehalf = false;
  let effectiveUser = req.user;
  let userId = req.user._id;

  if (onBehalfUserId && isAdminCaller) {
    if (!mongoose.Types.ObjectId.isValid(onBehalfUserId)) {
      return ApiResponse.error(res, 'Invalid on-behalf user ID', 400);
    }
    const targetUser = await userModel.findById(onBehalfUserId);
    if (!targetUser) {
      return ApiResponse.error(res, 'Target customer account not found', 404);
    }
    isAdminOnBehalf = true;
    effectiveUser = targetUser;
    userId = targetUser._id;
  }

  const settleAsPaid = isAdminOnBehalf && adminSettlementMode === 'paid';
  const shouldEmailCustomer = sendCustomerEmail !== false;

  if (!userData || !userData.email || !userData.firstName) {
    return ApiResponse.error(res, 'Invalid user data - email and name required', 400);
  }

  if (!bookingData || !bookingData.items || bookingData.items.length === 0) {
    return ApiResponse.error(res, 'Invalid booking data - items required', 400);
  }

  // If bookingId is a MongoDB ObjectId, verify booking ownership and state
  let bookingRecord = null;
  if (bookingId && mongoose.Types.ObjectId.isValid(bookingId)) {
    bookingRecord = await bookingModel.findOne({
      _id: bookingId,
      $or: [{ userId }, { user: userId }]
    });
    if (!bookingRecord) {
      const existingOther = await bookingModel.findOne({ _id: bookingId });
      if (existingOther) {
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
    if (['confirmed', 'cancelled', 'expired', 'refunded', 'completed'].includes(bookingRecord.status)) {
      return ApiResponse.error(res, `Cannot create Pay on Site payment for ${bookingRecord.status} booking`, 400);
    }
  }

  // Enforce dynamic per-user/global restrictions for Pay-on-Site (admin on-behalf bypasses limits)
  const globalPolicy = await getBookingPolicySettings();
  const userPolicy = getEffectiveUserBookingPolicy(effectiveUser, globalPolicy);

  if (!isAdminOnBehalf && globalPolicy.requireEmailVerificationForPayOnSite && !effectiveUser.isEmailVerified) {
    return ApiResponse.error(
      res,
      'Please verify your email address via OTP in your Dashboard before making a Pay-on-Site reservation.',
      403
    );
  }

  if (!isAdminOnBehalf && !userPolicy.payOnSiteAllowed) {
    return ApiResponse.error(
      res,
      userPolicy.restrictionNote || 'Pay-on-Site / free-cancellation reservations are disabled for your account. Please pay online or contact support.',
      403
    );
  }

  // Look up quote's authoritative raw supplier cancellation policies before evaluating brackets
  let preloadedQuote = null;
  const primaryRateKeyHint = req.body.rateKey || bookingData.items?.[0]?.rateKey || null;
  if (quoteId || primaryRateKeyHint) {
    try {
      const qv = await PricingEngine.getVerifiedAmount(quoteId || null, primaryRateKeyHint);
      if (qv?.valid && qv?.quote) preloadedQuote = qv.quote;
    } catch { /* ignore */ }
  }

  const cancellationInfo = analyzeCancellationPolicy(
    bookingData,
    bookingData.hotelbedsBookingRequest?.rooms || [],
    {
      rawSupplierPolicies: preloadedQuote?.rawSupplierCancellationPolicies || null,
      supplierDeadline: preloadedQuote?.hotelbedsCancellationDeadline || bookingRecord?.hotelbedsCancellationDeadline || null,
      userOverrideDaysBeforeSupplier: userPolicy.userOverrideDays,
      totalPkr: preloadedQuote?.totalPkr || bookingRecord?.pricing?.totalAmount || 0,
    }
  );
  if (!isAdminOnBehalf && cancellationInfo.isNrf) {
    return ApiResponse.error(
      res,
      'Non-refundable (NRF) bookings require immediate online payment and cannot be reserved with Pay-on-Site.',
      400
    );
  }

  const unpaidFilter = {
    $or: [{ user: userId }, { userId }],
    status: { $nin: ['cancelled', 'expired', 'refunded', 'completed'] },
    'payment.status': { $nin: ['completed', 'paid'] }
  };
  if (bookingRecord?._id) {
    unpaidFilter._id = { $ne: bookingRecord._id };
  }
  const unpaidBookingsCount = isAdminOnBehalf ? 0 : await bookingModel.countDocuments(unpaidFilter);
  if (!isAdminOnBehalf && unpaidBookingsCount >= userPolicy.maxUnpaidBookings) {
    return ApiResponse.error(
      res,
      `You have reached the maximum limit of ${userPolicy.maxUnpaidBookings} unpaid booking${userPolicy.maxUnpaidBookings === 1 ? '' : 's'} per account. Please complete payment for your existing bookings or contact us for assistance.`,
      400
    );
  }

  const computedAutoCancelAt = computeAutoCancelAt(
    cancellationInfo.customerDeadline,
    userPolicy.autoCancelDays
  );

  const isTransfer = (bookingData.bookingType || req.body.bookingType) === 'transfer' ||
    (typeof bookingId === 'string' && bookingId.startsWith('TRANSFER_')) ||
    bookingRecord?.bookingType === 'transfer';

  const isActivity = !isTransfer && (
    (bookingData.bookingType || req.body.bookingType) === 'activity' ||
    (typeof bookingId === 'string' && bookingId.startsWith('ACTIVITY_')) ||
    bookingRecord?.bookingType === 'activity'
  );

  let paymentAmount = 0;
  let currency = 'PKR';
  let resolvedConversion = currencyConversion || null;

  if (isTransfer && !bookingRecord) {
    // Verify transfer price server-side via Quote / HBX availability + currencyService.convertCurrency (never req.body.amount)
    const primaryRateKey = req.body.rateKey || bookingData.items?.[0]?.rateKey || null;
    let verifiedTransfer = false;

    if (quoteId || primaryRateKey) {
      const qv = await PricingEngine.getVerifiedAmount(quoteId || null, primaryRateKey);
      if (qv.valid && qv.amountPkr > 0) {
        paymentAmount = Math.ceil(Number(qv.amountPkr));
        currency = (qv.quote?.displayCurrency || 'PKR').toUpperCase();
        verifiedTransfer = true;
      }
    }

    if (!verifiedTransfer) {
      try {
        const avail = await hotelbedsTransfersService.checkAvailability({
          rateKey: primaryRateKey,
          transfers: bookingData.items.map(item => ({
            rateKey: item.rateKey || primaryRateKey,
            transferDetails: [{
              date: item.pickupDate || bookingData.pickupDate || bookingData.checkIn,
              time: item.pickupTime || bookingData.pickupTime || '10:00'
            }]
          }))
        });
        const supplierAmt = Number(avail?.price?.amount ?? avail?.services?.[0]?.price?.totalAmount ?? 0);
        const supplierCur = (avail?.price?.currency || avail?.services?.[0]?.price?.currencyId || 'EUR').toUpperCase();
        if (Number.isFinite(supplierAmt) && supplierAmt > 0) {
          if (supplierCur === 'PKR') {
            paymentAmount = Math.ceil(supplierAmt);
          } else {
            const converted = await currencyService.convertCurrency(supplierAmt, supplierCur);
            if (!converted || !Number.isFinite(converted.totalPKR) || converted.totalPKR <= 0) {
              return ApiResponse.error(res, 'Unable to convert transfer amount to PKR', 502);
            }
            paymentAmount = Math.ceil(converted.totalPKR);
            resolvedConversion = converted;
          }
          currency = 'PKR';
          verifiedTransfer = true;
        }
      } catch (availErr) {
        const errStatus = availErr.status || availErr.response?.status || 502;
        return ApiResponse.error(res, availErr.message || 'Unable to verify transfer pricing from supplier', errStatus >= 400 && errStatus < 600 ? errStatus : 502);
      }
    }

    if (!verifiedTransfer || !Number.isFinite(paymentAmount) || paymentAmount <= 0) {
      return ApiResponse.error(res, 'Unable to verify server transfer pricing', 400);
    }
  } else {
    // Fail-closed server-side pricing verification (NEVER fall back to client req.body.amount)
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

    paymentAmount = serverVerified.amountPkr;
    currency = serverVerified.currency || 'PKR';
  }

  // Centralized API risk & exposure guard (kill-switch, margin, Pay-on-Site PKR caps, velocity, global caps)
  const estimatedSupplierNetPkr = Number(
    preloadedQuote?.supplierNetPkr ||
    resolvedConversion?.basePKR ||
    0
  );
  const riskCheck = await evaluateBookingRisk({
    bookingType: isTransfer ? 'transfer' : (isActivity ? 'activity' : 'hotel'),
    userId,
    amountPkr: paymentAmount,
    supplierNetPkr: estimatedSupplierNetPkr,
    paymentMethod: 'pay_on_site',
    isAdminOnBehalf,
    bookingReference: bookingRecord?.bookingReference || '',
    actorUser: req.user
  });
  if (!riskCheck.allowed) {
    return ApiResponse.error(res, riskCheck.reason, riskCheck.statusCode || 400);
  }

  console.log('🏨 Creating Pay on Site booking:', {
    userId: userId.toString(),
    amount: paymentAmount,
    currency,
    bookingType: isTransfer ? 'transfer' : (bookingData.bookingType || 'hotel'),
    bookingId: bookingId || null,
    quoteId: quoteId || null
  });

  try {
    const paymentId = generatePaymentId();
    const orderId = generateOrderId();
    const hotelbedsBookingRequest = bookingData.hotelbedsBookingRequest || null;
    const Booking = require('../models/booking.model');

    let newBooking = bookingRecord;

    if (!newBooking) {
      if (isTransfer) {
        const bookingTimestamp = Date.now().toString().slice(-8);
        const bookingRandom = Math.random().toString(36).substr(2, 4).toUpperCase();
        const bookingReference = `T${bookingTimestamp}${bookingRandom}`;
        const pickupDateVal = bookingData.pickupDate || bookingData.checkIn || bookingData.items?.[0]?.pickupDate;
        const parsedPickupDate = pickupDateVal ? new Date(pickupDateVal) : new Date();
        const primaryRateKey = req.body.rateKey || bookingData.items?.[0]?.rateKey || null;

        newBooking = await Booking.create({
          user: userId,
          createdByAdmin: isAdminOnBehalf ? (req.user._id || req.user.id) : null,
          assignedByAdmin: isAdminOnBehalf ? (req.user._id || req.user.id) : null,
          bookingSource: isAdminOnBehalf ? 'admin_on_behalf' : 'customer_web',
          bookingType: 'transfer',
          bookingReference,
          status: settleAsPaid ? 'confirmed' : 'pending',
          ...(settleAsPaid ? { confirmedAt: new Date() } : {}),
          currencyConversion: resolvedConversion ? {
            ...resolvedConversion,
            originalCurrency: (resolvedConversion.fromCurrency || resolvedConversion.originalCurrency || 'EUR').toUpperCase()
          } : {
            originalAmount: paymentAmount,
            originalCurrency: 'PKR',
            conversionDate: new Date()
          },
          pricing: {
            basePrice: paymentAmount,
            totalAmount: paymentAmount,
            currency: 'PKR',
            taxes: 0,
            fees: 0,
            discounts: 0
          },
          transferBooking: {
            rateKey: primaryRateKey,
            holder: {
              name: userData.firstName,
              surname: userData.lastName,
              email: userData.email,
              phone: userData.phone || ''
            },
            transfers: (bookingData.items || []).map(item => ({
              transferType: item.transferType || 'PRIVATE',
              vehicle: item.vehicle || item.name || 'Transfer Vehicle',
              pickupDate: item.pickupDate ? new Date(item.pickupDate) : parsedPickupDate,
              pickupTime: item.pickupTime || bookingData.pickupTime || '10:00',
              pickupLocation: { description: item.from || '' },
              dropoffLocation: { description: item.to || '' }
            })),
            clientReference: bookingData.clientReference || bookingReference,
            confirmationNumber: null
          },
          guestInfo: {
            primaryGuest: {
              firstName: userData.firstName,
              lastName: userData.lastName,
              email: userData.email,
              phone: userData.phone || ''
            },
            totalGuests: {
              adults: bookingData.guests || 1,
              children: 0,
              infants: 0
            }
          },
          payment: {
            method: 'pay_on_site',
            status: settleAsPaid ? 'completed' : 'pending',
            paidAmount: settleAsPaid ? paymentAmount : 0,
            ...(settleAsPaid ? { paidAt: new Date() } : {})
          },
          travelDates: {
            departureDate: parsedPickupDate,
            returnDate: parsedPickupDate,
            duration: 1
          },
          source: {
            platform: isAdminOnBehalf ? 'admin' : 'web'
          }
        });
      } else if (isActivity) {
        const bookingTimestamp = Date.now().toString().slice(-8);
        const bookingRandom = Math.random().toString(36).substr(2, 4).toUpperCase();
        const bookingReference = `A${bookingTimestamp}${bookingRandom}`;
        const firstItem = bookingData.items?.[0] || {};
        const fromDateVal = firstItem.fromDate || bookingData.checkIn || bookingData.from;
        const toDateVal = firstItem.toDate || bookingData.checkOut || bookingData.to || fromDateVal;
        const parsedFromDate = fromDateVal ? new Date(fromDateVal) : new Date();
        const parsedToDate = toDateVal ? new Date(toDateVal) : parsedFromDate;

        newBooking = await Booking.create({
          user: userId,
          createdByAdmin: isAdminOnBehalf ? (req.user._id || req.user.id) : null,
          assignedByAdmin: isAdminOnBehalf ? (req.user._id || req.user.id) : null,
          bookingSource: isAdminOnBehalf ? 'admin_on_behalf' : 'customer_web',
          bookingType: 'activity',
          bookingReference,
          status: settleAsPaid ? 'confirmed' : 'pending',
          ...(settleAsPaid ? { confirmedAt: new Date() } : {}),
          currencyConversion: resolvedConversion ? {
            ...resolvedConversion,
            originalCurrency: (resolvedConversion.fromCurrency || resolvedConversion.originalCurrency || 'EUR').toUpperCase()
          } : {
            originalAmount: paymentAmount,
            originalCurrency: 'PKR',
            conversionDate: new Date()
          },
          pricing: {
            basePrice: paymentAmount,
            totalAmount: paymentAmount,
            currency: 'PKR',
            taxes: 0,
            fees: 0,
            discounts: 0
          },
          activityBooking: {
            activityName: firstItem.name || firstItem.activityName || 'Activity Experience',
            modalityName: firstItem.modalityName || firstItem.modality || '',
            destination: firstItem.destination || bookingData.destination || '',
            fromDate: parsedFromDate,
            toDate: parsedToDate,
            paxes: Array.isArray(firstItem.paxes) ? firstItem.paxes : [],
            confirmationNumber: null,
            currency: 'PKR',
            totalAmount: paymentAmount
          },
          guestInfo: {
            primaryGuest: {
              firstName: userData.firstName,
              lastName: userData.lastName,
              email: userData.email,
              phone: userData.phone || ''
            },
            totalGuests: {
              adults: bookingData.adults || bookingData.guests || 1,
              children: bookingData.children || 0,
              infants: bookingData.infants || 0
            }
          },
          payment: {
            method: 'pay_on_site',
            status: settleAsPaid ? 'completed' : 'pending',
            paidAmount: settleAsPaid ? paymentAmount : 0,
            ...(settleAsPaid ? { paidAt: new Date() } : {})
          },
          travelDates: {
            departureDate: parsedFromDate,
            returnDate: parsedToDate,
            duration: Math.max(1, Math.ceil((parsedToDate - parsedFromDate) / (1000 * 60 * 60 * 24)))
          },
          source: {
            platform: isAdminOnBehalf ? 'admin' : 'web'
          }
        });
      } else {
        const { getHotelContent } = require('../services/hotelbeds.content.service');

        let hotelCode = null;
        if (hotelbedsBookingRequest?.rooms?.[0]?.rateKey) {
          const rateKeyParts = hotelbedsBookingRequest.rooms[0].rateKey.split('|');
          if (rateKeyParts.length >= 5) hotelCode = rateKeyParts[4];
        }
        if (!hotelCode && bookingData.items?.[0]?.id) {
          const idParts = String(bookingData.items[0].id).split('-');
          if (idParts.length >= 1 && /^\d+$/.test(idParts[0])) hotelCode = idParts[0];
        }

        let hotelContent = null;
        if (hotelCode) {
          try {
            hotelContent = await getHotelContent(hotelCode);
          } catch (contentErr) {
            console.warn('⚠️ [CONTENT-API] Failed to fetch hotel content:', contentErr.message);
          }
        }

        const checkInDate = bookingData.checkIn ? new Date(bookingData.checkIn) : null;
        const checkOutDate = bookingData.checkOut ? new Date(bookingData.checkOut) : null;
        const nights = (checkInDate && checkOutDate)
          ? Math.max(1, Math.ceil((checkOutDate - checkInDate) / (1000 * 60 * 60 * 24)))
          : 1;

        const bookingRefPrefix = 'H';
        const bookingTimestamp = Date.now().toString().slice(-8);
        const bookingRandom = Math.random().toString(36).substr(2, 4).toUpperCase();
        const bookingReference = `${bookingRefPrefix}${bookingTimestamp}${bookingRandom}`;

        const builtRooms = [];
        (bookingData.items || []).forEach((item, idx) => {
          const hbRoom = hotelbedsBookingRequest?.rooms?.[idx];
          const paxes = hbRoom?.paxes || [];
          const childAges = paxes.filter(p => p.type === 'CH').map(p => p.age);
          const adults = item.adults || paxes.filter(p => p.type === 'AD').length || bookingData.guests || 1;
          const children = item.children || paxes.filter(p => p.type === 'CH').length || 0;
          const roomTotal = parseFloat(item.pricePkr) || parseFloat(item.totalPrice) || parseFloat(item.price) || 0;

          builtRooms.push({
            roomName: item.roomName || item.name || `Room ${idx + 1}`,
            roomCode: item.roomCode || null,
            rateKey: hbRoom?.rateKey || item.rateKey || null,
            boardName: item.boardName || item.board || 'Room Only',
            rateComments: item.rateComments || null,
            adults,
            children,
            childAges: item.childAges?.length > 0 ? item.childAges : (childAges.length > 0 ? childAges : []),
            netPrice: roomTotal,
            sellingPrice: roomTotal,
            paymentType: 'AT_HOTEL',
            cancellationPolicies: item.cancellationPolicies || [],
            taxes: item.taxes || null,
            rateClass: item.rateClass || null,
            paxes
          });
        });

        if (builtRooms.length === 0 && hotelbedsBookingRequest?.rooms) {
          hotelbedsBookingRequest.rooms.forEach((hbRoom, idx) => {
            const paxes = hbRoom.paxes || [];
            const childAges = paxes.filter(p => p.type === 'CH').map(p => p.age);
            const adults = paxes.filter(p => p.type === 'AD').length || bookingData.guests || 1;
            const children = paxes.filter(p => p.type === 'CH').length || 0;
            builtRooms.push({
              roomName: hbRoom.name || `Room ${idx + 1}`,
              roomCode: hbRoom.code || null,
              rateKey: hbRoom.rateKey || req.body.rateKey || null,
              boardName: 'Room Only',
              rateComments: null,
              adults,
              children,
              childAges,
              netPrice: 0,
              sellingPrice: 0,
              paymentType: 'AT_HOTEL',
              cancellationPolicies: [],
              taxes: null,
              rateClass: null,
              paxes
            });
          });
        }

        const resolvedSupplierCurrency = (
          resolvedConversion?.fromCurrency ||
          resolvedConversion?.originalCurrency ||
          'AED'
        ).toUpperCase();

        newBooking = await Booking.create({
          user: userId,
          ...(isAdminOnBehalf ? {
            createdByAdmin: req.user._id,
            assignedByAdmin: req.user._id,
            bookingSource: 'admin_on_behalf'
          } : {}),
          bookingType: bookingData.bookingType || 'hotel',
          bookingReference,
          status: settleAsPaid ? 'confirmed' : 'pending',
          ...(settleAsPaid ? { confirmedAt: new Date() } : {}),
          currencyConversion: resolvedConversion ? {
            ...resolvedConversion,
            originalCurrency: resolvedSupplierCurrency,
            fromCurrency: resolvedSupplierCurrency
          } : {
            originalAmount: paymentAmount,
            originalCurrency: 'PKR',
            conversionDate: new Date()
          },
          pricing: {
            basePrice: paymentAmount,
            totalAmount: paymentAmount,
            currency: 'PKR',
            taxes: 0,
            fees: 0,
            discounts: 0
          },
          hotelBooking: {
            hotelName: bookingData.hotelName || 'Hotel Booking',
            hotelCode,
            checkIn: checkInDate,
            checkOut: checkOutDate,
            nights,
            rooms: builtRooms,
            hotelAddress: {
              city: hotelContent?.city?.content || hotelContent?.city || bookingData.city || userData.city || '',
              zone: hotelContent?.zone?.content || hotelContent?.zone || '',
              street: hotelContent?.address?.content || hotelContent?.address?.street || '',
              fullAddress: hotelContent
                ? [hotelContent.address?.content || hotelContent.address?.street, hotelContent.city?.content || hotelContent.city, hotelContent.postalCode].filter(Boolean).join(', ')
                : (bookingData.address || '')
            },
            hotelPhone: hotelContent?.phones?.[0]?.phoneNumber || null,
            hotelEmail: hotelContent?.email || null,
            accommodationTypeCode: hotelContent?.accommodationTypeCode || null,
            accommodationType: hotelContent?.accommodationType || null,
            paidFacilities: [
              ...(hotelContent?.paidFacilities || []),
              ...(hotelContent?.roomPaidFacilities || [])
            ],
            description: hotelContent?.description || null,
            confirmationNumber: null,
            currency: resolvedSupplierCurrency,
            remark: bookingData.specialRequests || null
          },
          guestInfo: {
            primaryGuest: {
              firstName: userData.firstName,
              lastName: userData.lastName,
              email: userData.email,
              phone: userData.phone || ''
            },
            totalGuests: {
              adults: (bookingData.hotelbedsBookingRequest?.rooms || []).reduce((sum, room) => {
                const match = room.rateKey?.match(/\|\|(\d+)~(\d+)~(\d+)/);
                return sum + (match ? parseInt(match[2], 10) : (bookingData.guests || 2));
              }, 0) || bookingData.guests || 1,
              children: (bookingData.hotelbedsBookingRequest?.rooms || []).reduce((sum, room) => {
                const match = room.rateKey?.match(/\|\|(\d+)~(\d+)~(\d+)/);
                return sum + (match ? parseInt(match[3], 10) : 0);
              }, 0),
              infants: 0
            }
          },
          payment: {
            method: 'pay_on_site',
            status: settleAsPaid ? 'completed' : 'pending',
            paidAmount: settleAsPaid ? paymentAmount : 0,
            ...(settleAsPaid ? { paidAt: new Date() } : {})
          },
          travelDates: {
            departureDate: checkInDate,
            returnDate: checkOutDate,
            duration: nights
          },
          source: {
            platform: 'web'
          },
          backup: {
            hotelbedsBookingRequest: hotelbedsBookingRequest,
            hotelbedsBookingData: null
          }
        });
      }
    }

    // Immediately send free-cancellation Pay-on-Site hotel booking to Hotelbeds (when enabled)
    let confirmedHotelbedsRef = newBooking.hotelBooking?.confirmationNumber || null;
    let confirmedHotelbedsData = newBooking.backup?.hotelbedsBookingData || null;
    if (
      !isTransfer &&
      globalPolicy.sendPayOnSiteToHotelbeds &&
      !confirmedHotelbedsRef &&
      hotelbedsBookingRequest
    ) {
      try {
        console.log('🏨 [PAY-ON-SITE] Confirming free-cancellation booking with Hotelbeds...');
        const hbResult = await confirmBookingWithHotelbeds(hotelbedsBookingRequest);
        if (hbResult && hbResult.success && hbResult.hotelbedsReference) {
          confirmedHotelbedsRef = hbResult.hotelbedsReference;
          confirmedHotelbedsData = hbResult.hotelbedsData;
          const hbFields = extractHbConfirmationFields(confirmedHotelbedsData);
          const authoritativeBracket = hbFields.rawPolicies.length > 0
            ? computeCustomerCancellationBracket(hbFields.rawPolicies, hbFields.roomUpdates?.[0]?.rateClass || '', {
                userOverrideDaysBeforeSupplier: userPolicy.userOverrideDays,
                totalPkr: paymentAmount,
              })
            : cancellationInfo;
          const finalCustomerDeadline = authoritativeBracket.customerDeadline || cancellationInfo.customerDeadline || null;
          const finalSupplierDeadline = authoritativeBracket.supplierDeadline || cancellationInfo.earliestDeadline || null;
          const finalAutoCancelAt = computeAutoCancelAt(finalCustomerDeadline, userPolicy.autoCancelDays);

          const updatePayload = {
            status: 'confirmed',
            confirmedAt: new Date(),
            bookingReference: confirmedHotelbedsRef,
            'backup.clientReference': newBooking.backup?.clientReference || newBooking.bookingReference,
            'hotelBooking.confirmationNumber': confirmedHotelbedsRef,
            'backup.hotelbedsBookingData': confirmedHotelbedsData,
            isFreeCancellation: Boolean(authoritativeBracket.isFreeCancellation),
            customerCancellationDeadline: finalCustomerDeadline,
            hotelbedsCancellationDeadline: finalSupplierDeadline,
            cancellationBracket: authoritativeBracket.bracketKey || cancellationInfo.bracketKey || null,
            rawSupplierCancellationPolicies: hbFields.rawPolicies.length > 0
              ? hbFields.rawPolicies
              : (preloadedQuote?.rawSupplierCancellationPolicies || []),
            autoCancelAt: finalAutoCancelAt,
            updatedAt: new Date()
          };
          if (hbFields.supplier) updatePayload['hotelBooking.supplier'] = hbFields.supplier;
          if (hbFields.invoiceCompany) updatePayload['hotelBooking.invoiceCompany'] = hbFields.invoiceCompany;
          if (hbFields.incomingOffice) updatePayload['hotelBooking.incomingOffice'] = hbFields.incomingOffice;
          if (hbFields.categoryName) updatePayload['hotelBooking.categoryName'] = hbFields.categoryName;
          if (hbFields.categoryCode) updatePayload['hotelBooking.categoryCode'] = hbFields.categoryCode;
          if (hbFields.destinationName) updatePayload['hotelBooking.destinationName'] = hbFields.destinationName;
          if (hbFields.zoneName) updatePayload['hotelBooking.zoneName'] = hbFields.zoneName;
          if (hbFields.totalNet !== null && Number.isFinite(hbFields.totalNet)) updatePayload['hotelBooking.totalNet'] = hbFields.totalNet;
          if (hbFields.currency) updatePayload['hotelBooking.currency'] = hbFields.currency;

          if (Array.isArray(newBooking.hotelBooking?.rooms) && newBooking.hotelBooking.rooms.length > 0) {
            updatePayload['hotelBooking.rooms'] = newBooking.hotelBooking.rooms.map((rm, idx) => {
              const rmPlain = rm.toObject ? rm.toObject() : { ...rm };
              const hbRm = hbFields.roomUpdates[idx];
              if (hbRm) {
                if (hbRm.paxes?.length > 0) rmPlain.paxes = hbRm.paxes;
                if (hbRm.rateComments) rmPlain.rateComments = hbRm.rateComments;
                if (hbRm.roomName) rmPlain.roomName = hbRm.roomName;
                if (hbRm.roomCode) rmPlain.roomCode = hbRm.roomCode;
                if (hbRm.boardCode) rmPlain.boardCode = hbRm.boardCode;
                if (hbRm.boardName) rmPlain.boardName = hbRm.boardName;
                if (hbRm.taxes) rmPlain.taxes = hbRm.taxes;
              }
              rmPlain.rateClass = authoritativeBracket.effectiveRateClass || 'NOR';
              rmPlain.cancellationPolicies = authoritativeBracket.customerPolicies || [];
              return rmPlain;
            });
          }

          newBooking = await bookingModel.findByIdAndUpdate(newBooking._id, updatePayload, { new: true });
          console.log('✅ [PAY-ON-SITE] Hotelbeds confirmed & reference synced:', confirmedHotelbedsRef);
        } else {
          const errMsg = hbResult?.error || 'Hotelbeds booking confirmation failed';
          console.error('❌ [PAY-ON-SITE] Hotelbeds booking failed:', errMsg);
          await bookingModel.findByIdAndUpdate(newBooking._id, {
            status: 'on_hold',
            'backup.hotelbedsError': errMsg,
            isFreeCancellation: true,
            autoCancelAt: computedAutoCancelAt,
            updatedAt: new Date()
          });
        }
      } catch (hbErr) {
        console.error('❌ [PAY-ON-SITE] Hotelbeds exception:', hbErr.message);
        await bookingModel.findByIdAndUpdate(newBooking._id, {
          status: 'on_hold',
          'backup.hotelbedsError': hbErr.message,
          isFreeCancellation: true,
          autoCancelAt: computedAutoCancelAt,
          updatedAt: new Date()
        });
      }
    } else if (!newBooking.autoCancelAt) {
      await bookingModel.findByIdAndUpdate(newBooking._id, {
        isFreeCancellation: cancellationInfo.isFreeCancellation,
        customerCancellationDeadline: cancellationInfo.customerDeadline || null,
        hotelbedsCancellationDeadline: cancellationInfo.earliestDeadline || null,
        cancellationBracket: cancellationInfo.bracketKey || null,
        rawSupplierCancellationPolicies: preloadedQuote?.rawSupplierCancellationPolicies || [],
        autoCancelAt: computedAutoCancelAt
      });
      newBooking.autoCancelAt = computedAutoCancelAt;
    }

    // Save Payment AFTER Booking is resolved/created so failed Booking.create never orphans a Payment
    const payment = new paymentModel({
      paymentId,
      userId,
      bookingId: newBooking._id,
      amount: paymentAmount,
      currency,
      status: settleAsPaid ? 'completed' : 'pending',
      paymentMethod: 'pay_on_site',
      orderId,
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
      createdAt: new Date(),
      expiresAt: computedAutoCancelAt,
      gateway: {
        provider: 'Pay on Site',
        orderRefNumber: orderId,
        responseMessage: 'Payment will be collected on site'
      },
      metadata: {
        source: 'web',
        ipAddress: req.ip,
        userAgent: req.get('User-Agent'),
        paymentType: 'pay_on_site',
        pendingHotelbedsConfirmation: !confirmedHotelbedsRef && (Boolean(hotelbedsBookingRequest) || isTransfer),
        ...(confirmedHotelbedsRef ? { hotelbedsReference: confirmedHotelbedsRef, hotelbedsBookingData: confirmedHotelbedsData } : {}),
        ...(hotelbedsBookingRequest ? { hotelbedsBookingRequest } : {})
      },
      initiatedAt: new Date()
    });

    await payment.save();
    console.log('💾 Pay on Site payment record created:', paymentId);

    if (isAdminOnBehalf) {
      try {
        const AdminActivity = require('../models/adminactivity.model');
        await AdminActivity.create({
          adminId: req.user._id,
          action: 'booking_created_on_behalf',
          targetType: 'booking',
          targetId: newBooking._id,
          details: `Created booking ${newBooking.bookingReference} on behalf of ${effectiveUser.email} (${settleAsPaid ? 'paid' : 'unpaid'})`
        });
      } catch (actErr) {
        console.warn('[AdminOnBehalf] Activity log warning:', actErr.message);
      }
    }

    setImmediate(() => {
      const tasks = [notificationService.sendAdminNewBookingAlert(newBooking)];
      if (shouldEmailCustomer) {
        tasks.push(notificationService.sendReservedBookingNotification(userData.email, newBooking, payment));
      }
      tasks.push(notifyHighValueOrAdminBooking({
        booking: newBooking,
        amountPkr: paymentAmount,
        isAdminOnBehalf,
        actorUser: req.user,
        via: 'pay_on_site'
      }));
      Promise.all(tasks).catch(err => console.warn('⚠️ Pay-later reservation email warning:', err.message));
    });

    const checkInDate = bookingData.checkIn ? new Date(bookingData.checkIn) : null;
    const checkOutDate = bookingData.checkOut ? new Date(bookingData.checkOut) : null;
    const nights = (checkInDate && checkOutDate)
      ? Math.max(1, Math.ceil((checkOutDate - checkInDate) / (1000 * 60 * 60 * 24)))
      : 1;

    return ApiResponse.success(res, {
      success: true,
      bookingId: newBooking._id,
      bookingReference: newBooking.bookingReference,
      hotelbedsReference: confirmedHotelbedsRef,
      autoCancelAt: computedAutoCancelAt,
      paymentId,
      orderId,
      amount: paymentAmount,
      currency: 'PKR',
      paymentMethod: 'pay_on_site',
      status: confirmedHotelbedsRef ? 'confirmed' : 'pending',
      message: confirmedHotelbedsRef
        ? 'Booking confirmed with hotel! Please complete payment before the auto-cancel deadline to keep your reservation.'
        : 'Booking reserved! Please visit the Telitrip office to complete payment. Your booking will be confirmed once payment is received.',
      instructions: [
        'Your booking is reserved',
        'Payment must be completed at the Telitrip office before travel',
        'Please bring a valid ID and payment method',
        'Booking will be confirmed once payment is received',
        'You can view this booking in your dashboard'
      ],
      expiresAt: payment.expiresAt,
      bookingDetails: {
        hotelName: bookingData.hotelName,
        checkIn: bookingData.checkIn,
        checkOut: bookingData.checkOut,
        guests: bookingData.guests,
        rooms: bookingData.items?.length || 1,
        roomsList: (bookingData.items || []).map((item, idx) => ({
          name: item.roomName || item.name || `Item ${idx + 1}`,
          boardName: item.boardName || item.board || 'Room Only',
          adults: item.adults || item.guests || 1,
          children: item.children || 0,
          childAges: item.childAges || [],
          netPrice: parseFloat(item.pricePkr) || parseFloat(item.totalPrice) || parseFloat(item.price) || 0,
          nights: item.nights || nights || 1,
          rateComments: item.rateComments || null
        }))
      }
    }, 'Pay at Office booking created successfully', 201);

  } catch (error) {
    console.error('❌ Pay on Site booking creation error:', error.message);
    return ApiResponse.error(res, error.message || 'Failed to create booking', 500);
  }
});
