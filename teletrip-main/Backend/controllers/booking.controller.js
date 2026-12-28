const bookingModel = require('../models/booking.model');
const paymentModel = require('../models/payment.model');
const ApiResponse = require('../utils/response.util');
const DateUtil = require('../utils/date.util');
const { asyncErrorHandler } = require('../middlewares/errorHandler.middleware');
const notificationService = require('../services/notification.service');
const { addLog } = require('../services/certificationLogger');
const { getMTLSAgent } = require('../config/mtls.config');
const { safeJsonParse, mapHotelbedsError } = require('../utils/hotelbedsError.util');
const { getHotelContent } = require('../services/hotelbeds.content.service');
const PricingEngine = require('../services/pricingEngine.service');
const currencyService = require('../services/currency.service');
const activitiesService = require('../services/activities.service');
const {
  getBookingPolicySettings,
  getEffectiveUserBookingPolicy,
  analyzeCancellationPolicy,
  computeAutoCancelAt,
  sanitizeBookingForCustomer,
  checkCustomerCancellationAllowed
} = require('../utils/bookingRules.util');
const mongoose = require('mongoose');
const crypto = require('crypto');
const fetch = require('node-fetch');

function idOrRefFilter(bookingId) {
  return mongoose.Types.ObjectId.isValid(bookingId)
    ? { $or: [{ _id: bookingId }, { bookingReference: bookingId }] }
    : { bookingReference: bookingId };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 30000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

function mapHbxError(status, responseText, fallbackMsg = 'Hotel supplier request failed') {
  return mapHotelbedsError(status, responseText, fallbackMsg);
}
// Hotelbeds API configuration
const HOTELBEDS_API_KEY = process.env.HOTELBEDS_API_KEY;
const HOTELBEDS_SECRET = process.env.HOTELBEDS_SECRET;
const HOTELBEDS_ENV = (process.env.HOTELBEDS_ENV || 'test').toLowerCase();
const HOTELBEDS_BASE_URL = process.env.HOTELBEDS_BASE_URL || (
  HOTELBEDS_ENV === 'live' ? 'https://api-mtls.hotelbeds.com' : 'https://api-mtls.test.hotelbeds.com'
);

// Generate signature for Hotelbeds API
function generateHotelbedsSignature(apiKey, secret, timestamp) {
    const stringToSign = apiKey + secret + timestamp;
    return crypto.createHash('sha256').update(stringToSign).digest('hex');
}

// Call Hotelbeds Booking API
async function confirmHotelbedsBooking(bookingData, rateKey) {
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = generateHotelbedsSignature(HOTELBEDS_API_KEY, HOTELBEDS_SECRET, timestamp);

    // Build paxes array aligned with rateKey requirements
    let paxes = [];
    const match = rateKey ? rateKey.match(/\|\|(\d+)~(\d+)~(\d+)(?:\|([^|]*))?\|/) : null;
    const expAdults = match ? parseInt(match[2], 10) || 1 : (bookingData.guestInfo?.totalGuests?.adults || 1);
    const expChildren = match ? parseInt(match[3], 10) || 0 : (bookingData.guestInfo?.totalGuests?.children || 0);
    const expChildAges = match && match[4] ? match[4].split(',').map(a => parseInt(a, 10)).filter(a => !isNaN(a)) : (bookingData.childAges || []);

    // Add required adults
    for (let i = 0; i < expAdults; i++) {
        paxes.push({
            roomId: 1,
            type: "AD",
            name: i === 0 ? (bookingData.guestInfo?.primaryGuest?.firstName || "Guest") : "Guest",
            surname: i === 0 ? (bookingData.guestInfo?.primaryGuest?.lastName || "Adult") : `Surname${i + 1}`
        });
    }

    // Add required children with matching ages
    for (let i = 0; i < expChildren; i++) {
        paxes.push({
            roomId: 1,
            type: "CH",
            age: expChildAges[i] !== undefined ? expChildAges[i] : 5,
            name: "Child",
            surname: `Guest${i + 1}`
        });
    }

    const hotelbedsRequest = {
        holder: {
            name: bookingData.guestInfo.primaryGuest.firstName,
            surname: bookingData.guestInfo.primaryGuest.lastName
        },
        rooms: [{
            rateKey: rateKey,
            paxes: paxes
        }],
        clientReference: bookingData.bookingReference,
        remark: bookingData.specialRequests || "",
        tolerance: 2.00,
        // ✅ MANDATORY: Source marker for distribution management
        source: {
            channel: 'B2C',
            device: 'WEB',
            deviceInfo: 'TeleTrip Web Application'
        }
    };

    // ✅ MANDATORY: Use MTLS agent for booking flow
    const apiKey = process.env.HOTELBEDS_API_KEY || HOTELBEDS_API_KEY;
    const secret = process.env.HOTELBEDS_SECRET || HOTELBEDS_SECRET;
    if (!apiKey || !secret) {
        const err = new Error('Hotelbeds credentials not configured');
        err.statusCode = 503;
        throw err;
    }
    const baseUrl = process.env.HOTELBEDS_BASE_URL || HOTELBEDS_BASE_URL;
    const freshTimestamp = Math.floor(Date.now() / 1000);
    const freshSignature = generateHotelbedsSignature(apiKey, secret, freshTimestamp);

    const agent = getMTLSAgent();
    const fetchOptions = {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Api-key': apiKey,
            'X-Signature': freshSignature,
            'Accept': 'application/json',
            'Accept-Encoding': 'gzip'
        },
        body: JSON.stringify(hotelbedsRequest),
        timeout: 65000
    };
    if (agent) fetchOptions.agent = agent;

    const response = await fetchWithTimeout(`${baseUrl}/hotel-api/1.0/bookings`, fetchOptions, 65000);
    const responseText = await response.text();
    const responseData = safeJsonParse(responseText);

    // Log for certification
    addLog({
      step: 'Booking',
      request: {
        method: 'POST',
        url: `${baseUrl}/hotel-api/1.0/bookings`,
        headers: { 'Content-Type': 'application/json', 'Api-key': apiKey, 'X-Signature': freshSignature, 'Accept': 'application/json', 'Accept-Encoding': 'gzip' },
        body: hotelbedsRequest
      },
      response: {
        status: response.status,
        body: responseData || responseText
      }
    });

    if (!response.ok) {
        const mapped = mapHbxError(response.status, responseText, 'Hotelbeds booking failed');
        const err = new Error(mapped.message);
        err.statusCode = mapped.statusCode;
        throw err;
    }

    if (!responseData) {
        const err = new Error('Invalid response received from hotel supplier');
        err.statusCode = 502;
        throw err;
    }

    return responseData;
}

// Create booking - ALWAYS creates a pending local booking; HBX confirmation happens only after payment verification
module.exports.createBooking = asyncErrorHandler(async (req, res) => {
  const {
    hotelName,
    roomName,
    location,
    checkIn,
    checkOut,
    guests,
    children = 0,
    childAges = [],
    totalAmount,
    boardType = 'Room Only',
    rateClass = 'NOR',
    rateKey,
    quoteId,
    specialRequests
  } = req.body;

  // Validate rateKey
  if (!rateKey) {
    return ApiResponse.badRequest(res, 'rateKey is required for booking');
  }

  // Get user ID from JWT token (already available in req.user)
  const userId = req.user._id;

  // Enforce dynamic per-user/global restrictions for pay-on-site requests
  const reqPayMethod = String(req.body.paymentMethod || '').toLowerCase();
  if (reqPayMethod === 'pay_on_site' || reqPayMethod === 'pay-on-site') {
    const globalPolicy = await getBookingPolicySettings();
    const userPolicy = getEffectiveUserBookingPolicy(req.user, globalPolicy);

    if (globalPolicy.requireEmailVerificationForPayOnSite && !req.user.isEmailVerified) {
      return ApiResponse.error(
        res,
        'Please verify your email address via OTP in your Dashboard before making a Pay-on-Site reservation.',
        403
      );
    }

    if (!userPolicy.payOnSiteAllowed) {
      return ApiResponse.error(
        res,
        userPolicy.restrictionNote || 'Pay-on-Site / free-cancellation reservations are disabled for your account. Please pay online or contact support.',
        403
      );
    }

    const { isNrf } = analyzeCancellationPolicy(req.body, req.body.rooms);
    if (isNrf) {
      return ApiResponse.error(
        res,
        'Non-refundable (NRF) bookings require immediate online payment and cannot be reserved with Pay-on-Site.',
        400
      );
    }

    const unpaidBookingsCount = await bookingModel.countDocuments({
      $or: [{ user: userId }, { userId }],
      status: { $nin: ['cancelled', 'expired', 'refunded', 'completed'] },
      'payment.status': { $nin: ['completed', 'paid'] }
    });
    if (unpaidBookingsCount >= userPolicy.maxUnpaidBookings) {
      return ApiResponse.error(
        res,
        `You have reached the maximum limit of ${userPolicy.maxUnpaidBookings} unpaid booking${userPolicy.maxUnpaidBookings === 1 ? '' : 's'} per account. Please complete payment for your existing bookings or contact us for assistance.`,
        400
      );
    }
  }

  // Verify pricing against server Quote via PricingEngine when quoteId or rateKey quote exists
  let verifiedTotal = Number(totalAmount);
  let verifiedCurrency = (req.body.currency || 'PKR').toUpperCase();
  let verifiedCurrencyConversion = req.body.currencyConversion || null;

  const verifiedQuote = await PricingEngine.getVerifiedAmount(quoteId || null, rateKey);
  if (quoteId && !verifiedQuote.valid) {
    return ApiResponse.badRequest(res, 'Invalid or expired pricing quote');
  }

  if (verifiedQuote.valid && verifiedQuote.amountPkr > 0) {
    verifiedTotal = verifiedQuote.amountPkr;
    verifiedCurrency = 'PKR';
  } else if (process.env.NODE_ENV === 'production') {
    return ApiResponse.badRequest(res, 'Valid server pricing quote is required');
  } else {
    if (!Number.isFinite(verifiedTotal) || verifiedTotal <= 0) {
      return ApiResponse.badRequest(res, 'A valid pricing quote or positive totalAmount is required');
    }
    if (verifiedCurrency !== 'PKR') {
      try {
        const converted = await currencyService.convertCurrency(verifiedTotal, verifiedCurrency);
        if (converted && converted.totalPKR > 0) {
          verifiedTotal = converted.totalPKR;
          verifiedCurrency = 'PKR';
          verifiedCurrencyConversion = converted;
        }
      } catch (convErr) {
        console.warn('Currency conversion fallback warning in createBooking:', convErr.message);
      }
    }
  }

  // Calculate nights
  const checkInDate = new Date(checkIn);
  const checkOutDate = new Date(checkOut);
  const nights = Math.max(1, Math.ceil((checkOutDate - checkInDate) / (1000 * 60 * 60 * 24)));

  const normalizedSpecialRequests = typeof specialRequests === 'string'
    ? (specialRequests.trim() ? { other: specialRequests.trim() } : {})
    : (specialRequests && typeof specialRequests === 'object' ? specialRequests : {});

  // Create booking data matching schema structure
  const bookingData = {
    user: userId,
    bookingType: 'hotel',
    bookingReference: generateBookingReference('hotel'),
    bookingId: undefined,

    // Always pending prior to verified payment
    status: 'pending',

    currencyConversion: verifiedCurrencyConversion,

    // Pricing structure (required)
    pricing: {
      basePrice: verifiedTotal,
      totalAmount: verifiedTotal,
      currency: verifiedCurrency,
      taxes: 0,
      fees: 0,
      discounts: 0
    },

    // Hotel booking details
    hotelBooking: {
      hotelName: hotelName,
      checkIn: checkInDate,
      checkOut: checkOutDate,
      nights: nights,
      rooms: [{
        roomName: roomName,
        boardName: boardType,
        rateClass: rateClass,
        rateKey: rateKey,
        adults: guests || 1,
        children: children,
        childAges: childAges,
        netPrice: verifiedTotal,
        sellingPrice: verifiedTotal
      }],
      hotelAddress: {
        city: location ? location.split(',')[0] : '',
        country: location ? (location.split(',')[1] || '').trim() : ''
      }
    },

    // Guest information
    guestInfo: {
      primaryGuest: {
        firstName: req.user.fullname?.firstname || req.user.email.split('@')[0],
        lastName: req.user.fullname?.lastname || '',
        email: req.user.email,
        phone: req.user.phone || ''
      },
      totalGuests: {
        adults: guests || 1,
        children: children,
        infants: 0
      }
    },

    rateKey: rateKey,
    specialRequests: normalizedSpecialRequests,

    // Payment information
    payment: {
      status: 'pending',
      method: null,
      paidAmount: 0
    },

    // Travel dates
    travelDates: {
      departureDate: checkInDate,
      returnDate: checkOutDate,
      duration: nights
    },

    // Source tracking
    source: {
      platform: 'web'
    }
  };

  // Deferred confirmation: ALWAYS save pending booking prior to payment verification
  console.log('ℹ️ Saving pending booking record prior to payment collection...');
  const booking = await bookingModel.create(bookingData);
  return ApiResponse.created(res, {
    booking,
    bookingId: booking._id,
    reference: booking.bookingReference
  }, 'Pending booking created successfully');
});

function extractActivitySupplierPrice(hbxData, activityCode, modalityCode, selectedTime) {
  const list = Array.isArray(hbxData?.activities)
    ? hbxData.activities
    : (hbxData?.activity ? [hbxData.activity] : []);
  if (list.length === 0) return null;

  const act = list.find(a => a?.code === activityCode) || list[0];
  const modalities = Array.isArray(act?.modalities) ? act.modalities : [];
  const mod = modalityCode
    ? (modalities.find(m => m?.code === modalityCode) || null)
    : (modalities[0] || null);
  const targetMod = mod || modalities[0];
  if (!targetMod) return null;

  // 1. Try operationDates -> sessions
  const opDates = Array.isArray(targetMod.operationDates) ? targetMod.operationDates : [];
  for (const op of opDates) {
    const sessions = Array.isArray(op?.sessions) ? op.sessions : [];
    const matchedSession = selectedTime
      ? (sessions.find(s => s?.time === selectedTime) || sessions[0])
      : sessions[0];
    const sessAmt = Number(matchedSession?.totalAmount?.amount);
    if (Number.isFinite(sessAmt) && sessAmt > 0) {
      return {
        amount: sessAmt,
        currency: (matchedSession.totalAmount.currency || 'EUR').toUpperCase(),
        modalityName: targetMod.name || null
      };
    }
  }

  // 2. Try rates array
  const rates = Array.isArray(targetMod.rates) ? targetMod.rates : [];
  for (const r of rates) {
    const amt = Number(r?.totalAmount?.amount ?? r?.amount);
    if (Number.isFinite(amt) && amt > 0) {
      return {
        amount: amt,
        currency: (r?.totalAmount?.currency || r?.currency || 'EUR').toUpperCase(),
        modalityName: targetMod.name || null
      };
    }
  }

  // 3. Try amountsFrom array
  const amountsFrom = Array.isArray(targetMod.amountsFrom) ? targetMod.amountsFrom : [];
  for (const a of amountsFrom) {
    const amt = Number(a?.amount);
    if (Number.isFinite(amt) && amt > 0) {
      return {
        amount: amt,
        currency: (a?.currency || 'EUR').toUpperCase(),
        modalityName: targetMod.name || null
      };
    }
  }

  return null;
}

// Create activity booking
module.exports.createActivityBooking = asyncErrorHandler(async (req, res) => {
  const { holder, activities, clientReference } = req.body;
  const userId = req.user._id;

  if (!holder || !Array.isArray(activities) || activities.length === 0) {
    return ApiResponse.badRequest(res, 'Holder info and activities are required');
  }

  const parsedDates = [];
  for (const act of activities) {
    if (!act?.code) {
      return ApiResponse.badRequest(res, 'Each activity must include a valid activity code');
    }
    if (!Array.isArray(act?.paxes) || act.paxes.length === 0) {
      return ApiResponse.badRequest(res, 'Each activity must include at least one pax');
    }
    const d = new Date(act?.date);
    if (!act?.date || isNaN(d.getTime())) {
      return ApiResponse.badRequest(res, 'Each activity must have a valid ISO date');
    }
    parsedDates.push(d);
  }

  const verifiedActivities = [];
  let totalAmount = 0;
  let lastConversion = null;

  for (let i = 0; i < activities.length; i++) {
    const act = activities[i];
    const actDate = parsedDates[i];
    const dateStr = actDate.toISOString().split('T')[0];
    const modalityCode = act.modality || act.modalityCode || null;

    let priceInfo = null;
    let lookupError = null;

    try {
      const availData = await activitiesService.checkAvailability({
        activityCode: act.code,
        modalityCode,
        from: dateStr,
        to: dateStr,
        paxes: act.paxes
      });
      priceInfo = extractActivitySupplierPrice(availData, act.code, modalityCode, act.selectedTime);
    } catch (availErr) {
      lookupError = availErr;
      if (availErr.statusCode === 429 || availErr.statusCode === 503) {
        return ApiResponse.error(res, availErr.message || 'Activity supplier temporarily unavailable', availErr.statusCode);
      }
    }

    if (!priceInfo) {
      try {
        const detailData = await activitiesService.getActivityDetails(act.code, dateStr, dateStr);
        priceInfo = extractActivitySupplierPrice(detailData, act.code, modalityCode, act.selectedTime);
      } catch (detailErr) {
        lookupError = lookupError || detailErr;
      }
    }

    if (!priceInfo || !Number.isFinite(priceInfo.amount) || priceInfo.amount <= 0) {
      if (lookupError) {
        const errStatus = lookupError.statusCode === 504 || lookupError.name === 'AbortError'
          ? 504
          : (lookupError.statusCode >= 500 || !lookupError.statusCode ? 502 : 400);
        return ApiResponse.error(res, 'Unable to verify authoritative activity price from supplier', errStatus);
      }
      return ApiResponse.badRequest(res, `Unable to verify authoritative price for activity ${act.code}`);
    }

    const supplierCurrency = priceInfo.currency || 'EUR';
    let itemPkr = priceInfo.amount;
    if (supplierCurrency !== 'PKR') {
      const converted = await currencyService.convertCurrency(priceInfo.amount, supplierCurrency);
      if (!converted || !Number.isFinite(converted.totalPKR) || converted.totalPKR <= 0) {
        return ApiResponse.error(res, 'Unable to compute verified PKR pricing for activity', 502);
      }
      itemPkr = Math.ceil(converted.totalPKR);
      lastConversion = converted;
    } else {
      itemPkr = Math.ceil(priceInfo.amount);
    }

    totalAmount += itemPkr;
    verifiedActivities.push({
      code: act.code,
      modality: modalityCode || '',
      modalityCode: modalityCode || '',
      modalityName: act.modalityName || priceInfo.modalityName || '',
      name: act.name || act.code,
      date: actDate,
      selectedTime: act.selectedTime || null,
      duration: act.duration || null,
      paxes: act.paxes,
      pricePkr: itemPkr,
      supplierPrice: priceInfo.amount,
      supplierCurrency
    });
  }

  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    return ApiResponse.badRequest(res, 'Activity booking total must be greater than zero');
  }

  const bookingReference = generateBookingReference('activity');
  const minDate = new Date(Math.min(...parsedDates.map(d => d.getTime())));
  const maxDate = new Date(Math.max(...parsedDates.map(d => d.getTime())));
  const durationDays = Math.max(1, Math.ceil((maxDate - minDate) / (1000 * 60 * 60 * 24)) || 1);

  const holderPayload = {
    name: holder.name,
    surname: holder.surname || holder.name?.split(' ').slice(1).join(' ') || '',
    email: holder.email,
    phone: holder.phone || ''
  };

  const bookingData = {
    user: userId,
    bookingType: 'activity',
    bookingReference,
    status: 'pending',
    currencyConversion: lastConversion,

    pricing: {
      basePrice: totalAmount,
      totalAmount,
      currency: 'PKR',
      taxes: 0,
      fees: 0,
      discounts: 0
    },

    activityBooking: {
      holder: holderPayload,
      activities: verifiedActivities,
      clientReference: clientReference || bookingReference
    },
    
    guestInfo: {
      primaryGuest: {
        firstName: holder.name?.split(' ')[0] || holder.name,
        lastName: holder.name?.split(' ').slice(1).join(' ') || holder.surname || '',
        email: holder.email,
        phone: holder.phone || ''
      },
      totalGuests: {
        adults: verifiedActivities.reduce((sum, act) => sum + (act.paxes?.length || 1), 0),
        children: 0,
        infants: 0
      }
    },
    
    payment: {
      status: 'pending',
      method: null,
      paidAmount: 0
    },
    
    travelDates: {
      departureDate: minDate,
      returnDate: maxDate,
      duration: durationDays
    },
    
    source: {
      platform: 'web'
    },
    
    backup: {
      originalBookingData: {
        holder: holderPayload,
        activities: verifiedActivities,
        clientReference: clientReference || bookingReference
      }
    }
  };

  try {
    const booking = await bookingModel.create(bookingData);
    
    try {
      await notificationService.sendBookingNotification(
        userId,
        'bookingCreated',
        { ...booking.toObject(), userDetails: req.user }
      );
    } catch (notificationError) {
      console.log('Notification failed:', notificationError.message);
    }

    return ApiResponse.created(res, {
      booking,
      bookingReference: booking.bookingReference,
      status: 'pending',
      voucher: {
        reference: booking.bookingReference,
        activities: verifiedActivities.map(a => ({
          code: a.code,
          name: a.name,
          date: a.date,
          paxes: a.paxes,
          pricePkr: a.pricePkr
        }))
      }
    }, 'Activity booking created successfully');
    
  } catch (error) {
    console.error('Activity booking creation error:', error);
    
    if (error.name === 'ValidationError') {
      const validationErrors = Object.keys(error.errors).map(key => ({
        field: key,
        message: error.errors[key].message
      }));
      
      return ApiResponse.badRequest(res, 'Validation failed', validationErrors);
    }
    
    throw error;
  }
});

// Get booking by reference
module.exports.getBookingByReference = asyncErrorHandler(async (req, res) => {
  const { bookingReference } = req.params;
  const userId = req.user._id;

  const booking = await bookingModel.findOne({
    bookingReference,
    user: userId
  }).lean();

  if (!booking) {
    return ApiResponse.notFound(res, 'Booking not found');
  }

  return ApiResponse.success(res, sanitizeBookingForCustomer(booking), 'Booking retrieved successfully');
});

// Helper function to generate booking reference
function generateBookingReference(type) {
  const prefix = type.charAt(0).toUpperCase();
  const timestamp = Date.now().toString().slice(-8);
  const random = Math.random().toString(36).substr(2, 4).toUpperCase();
  return `${prefix}${timestamp}${random}`;
}

// Update other methods to use correct field names
module.exports.getUserBookings = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id;
  const { status, page = 1, limit = 10 } = req.query;

  const query = {
    user: userId, // ✅ Changed from 'userId' to 'user'
    hideFromCustomerDashboard: { $ne: true },
    $nor: [
      {
        isFreeCancellation: false,
        status: 'cancelled',
        'payment.status': { $in: ['cancelled', 'failed', 'pending'] },
        'payment.method': { $ne: 'pay_on_site' }
      }
    ]
  };
  if (status) query.status = status;

  const bookings = await bookingModel
    .find(query)
    .sort({ createdAt: -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .lean();

  // Add computed status based on dates (sanitize supplier deadlines for customer)
  const bookingsWithStatus = bookings.map(booking => {
    const clean = sanitizeBookingForCustomer(booking);
    return {
      ...clean,
      computedStatus: DateUtil.getBookingStatus(
        clean.hotelBooking?.checkIn, 
        clean.hotelBooking?.checkOut, 
        clean.status
      ),
      daysToCheckIn: clean.hotelBooking?.checkIn ? 
        DateUtil.getDaysBetween(new Date(), clean.hotelBooking.checkIn) : null,
      duration: clean.hotelBooking?.checkIn && clean.hotelBooking?.checkOut ?
        DateUtil.getDaysBetween(clean.hotelBooking.checkIn, clean.hotelBooking.checkOut) : null
    };
  });

  const total = await bookingModel.countDocuments(query);

  return ApiResponse.paginated(res, bookingsWithStatus, {
    page: parseInt(page),
    limit: parseInt(limit),
    total,
    pages: Math.ceil(total / limit)
  });
});

module.exports.getBookingDetails = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const userId = req.user._id;

  const booking = await bookingModel.findOne({
    ...idOrRefFilter(bookingId),
    user: userId, // ✅ Changed from userId to user
    hideFromCustomerDashboard: { $ne: true },
    $nor: [
      {
        isFreeCancellation: false,
        status: 'cancelled',
        'payment.status': { $in: ['cancelled', 'failed', 'pending'] },
        'payment.method': { $ne: 'pay_on_site' }
      }
    ]
  }).lean();

  if (!booking) {
    return ApiResponse.notFound(res, 'Booking not found');
  }

  // Get associated payments
  const payments = await paymentModel.find({ bookingId: booking._id });

  // Add computed fields (sanitize supplier deadlines for customer)
  const clean = sanitizeBookingForCustomer(booking);
  const bookingWithDetails = {
    ...clean,
    computedStatus: DateUtil.getBookingStatus(
      clean.hotelBooking?.checkIn, 
      clean.hotelBooking?.checkOut, 
      clean.status
    ),
    daysToCheckIn: clean.hotelBooking?.checkIn ?
      DateUtil.getDaysBetween(new Date(), clean.hotelBooking.checkIn) : null,
    duration: clean.hotelBooking?.checkIn && clean.hotelBooking?.checkOut ?
      DateUtil.getDaysBetween(clean.hotelBooking.checkIn, clean.hotelBooking.checkOut) : null,
    payments,
    canCancel: clean.status !== 'cancelled' && clean.status !== 'completed' && 
               Boolean(clean.isCustomerCancellationWindowOpen) &&
               clean.hotelBooking?.checkIn && DateUtil.isUpcoming(clean.hotelBooking.checkIn)
  };

  return ApiResponse.success(res, bookingWithDetails, 'Booking details retrieved');
});

module.exports.updateBooking = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const userId = req.user._id;
  const updates = req.body || {};

  const booking = await bookingModel.findOne({
    ...idOrRefFilter(bookingId),
    user: userId
  });

  if (!booking) {
    return ApiResponse.notFound(res, 'Booking not found');
  }

  if (booking.status !== 'pending') {
    return ApiResponse.badRequest(res, `Cannot update ${booking.status} booking`);
  }

  // Check if check-in date is not in the past
  const newCheckIn = updates.checkIn || booking.hotelBooking?.checkIn;
  if (newCheckIn && DateUtil.isPast(newCheckIn)) {
    return ApiResponse.badRequest(res, 'Cannot update to a past date');
  }

  // Allowlist of mutable fields for pending bookings ONLY (never pricing, payment, status, user, or references)
  if (updates.checkIn || updates.checkOut || updates.hotelName || updates.roomName) {
    if (!booking.hotelBooking) booking.hotelBooking = {};

    if (updates.checkIn) booking.hotelBooking.checkIn = new Date(updates.checkIn);
    if (updates.checkOut) booking.hotelBooking.checkOut = new Date(updates.checkOut);
    if (booking.hotelBooking.checkIn && booking.hotelBooking.checkOut) {
      const nights = Math.max(
        1,
        Math.ceil((new Date(booking.hotelBooking.checkOut) - new Date(booking.hotelBooking.checkIn)) / (1000 * 60 * 60 * 24))
      );
      booking.hotelBooking.nights = nights;
      booking.travelDates = {
        ...(booking.travelDates || {}),
        departureDate: booking.hotelBooking.checkIn,
        returnDate: booking.hotelBooking.checkOut,
        duration: nights
      };
    }
    if (updates.hotelName) booking.hotelBooking.hotelName = String(updates.hotelName).trim();
    if (updates.roomName && booking.hotelBooking.rooms && booking.hotelBooking.rooms[0]) {
      booking.hotelBooking.rooms[0].roomName = String(updates.roomName).trim();
    }
  }

  if (updates.specialRequests !== undefined) {
    if (typeof updates.specialRequests === 'string') {
      if (!booking.specialRequests || typeof booking.specialRequests !== 'object') {
        booking.specialRequests = {};
      }
      booking.specialRequests.other = updates.specialRequests.trim();
    } else if (updates.specialRequests && typeof updates.specialRequests === 'object') {
      booking.specialRequests = {
        ...(booking.specialRequests || {}),
        ...(updates.specialRequests.other !== undefined ? { other: String(updates.specialRequests.other) } : {}),
        ...(updates.specialRequests.roomPreferences !== undefined ? { roomPreferences: String(updates.specialRequests.roomPreferences) } : {})
      };
    }
  }

  if (updates.guestInfo?.primaryGuest) {
    if (!booking.guestInfo) booking.guestInfo = { primaryGuest: {} };
    if (!booking.guestInfo.primaryGuest) booking.guestInfo.primaryGuest = {};
    const pg = updates.guestInfo.primaryGuest;
    if (pg.firstName !== undefined) booking.guestInfo.primaryGuest.firstName = String(pg.firstName).trim();
    if (pg.lastName !== undefined) booking.guestInfo.primaryGuest.lastName = String(pg.lastName).trim();
    if (pg.phone !== undefined) booking.guestInfo.primaryGuest.phone = String(pg.phone).trim();
  }

  await booking.save();

  return ApiResponse.success(res, booking, 'Booking updated successfully');
});

module.exports.cancelBooking = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const userId = req.user._id;

  const booking = await bookingModel.findOne({
    ...idOrRefFilter(bookingId),
    user: userId
  });

  if (!booking) {
    return ApiResponse.notFound(res, 'Booking not found');
  }

  if (booking.status === 'cancelled') {
    return ApiResponse.badRequest(res, 'Booking is already cancelled');
  }

  if (booking.status === 'completed') {
    return ApiResponse.badRequest(res, 'Cannot cancel completed booking');
  }

  const cancelCheck = checkCustomerCancellationAllowed(booking);
  if (!cancelCheck.allowed) {
    return ApiResponse.badRequest(res, cancelCheck.reason);
  }

  // ⚠️ STEP 1: Cancel with Hotelbeds API
  let hotelbedsResponse = null;
  const hotelbedsReference = booking.backup?.hotelbedsBookingData?.booking?.reference
    || booking.backup?.hotelbedsBookingData?.reference
    || booking.hotelBooking?.confirmationNumber;

  if (hotelbedsReference) {
    try {
      const apiKey = process.env.HOTELBEDS_API_KEY || HOTELBEDS_API_KEY;
      const secret = process.env.HOTELBEDS_SECRET || HOTELBEDS_SECRET;
      if (!apiKey || !secret) {
        return ApiResponse.error(res, 'Hotelbeds credentials not configured', 503);
      }
      const baseUrl = process.env.HOTELBEDS_BASE_URL || HOTELBEDS_BASE_URL;
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = generateHotelbedsSignature(apiKey, secret, timestamp);

      const url = `${baseUrl}/hotel-api/1.0/bookings/${hotelbedsReference}?cancellationFlag=CANCELLATION`;
      
      // ✅ MANDATORY: Use MTLS agent for cancellation flow
      const agent = getMTLSAgent();
      const fetchOptions = {
        method: 'DELETE',
        headers: {
          'Api-key': apiKey,
          'X-Signature': signature,
          'Accept': 'application/json',
          'Accept-Encoding': 'gzip'
        },
        timeout: 30000
      };
      if (agent) fetchOptions.agent = agent;
      
      const response = await fetchWithTimeout(url, fetchOptions, 30000);

      const responseText = await response.text();
      const responseBody = safeJsonParse(responseText);

      // Log for certification
      addLog({
        step: 'Cancellation',
        request: {
          method: 'DELETE',
          url,
          headers: { 'Api-key': apiKey, 'X-Signature': signature, 'Accept': 'application/json', 'Accept-Encoding': 'gzip' }
        },
        response: {
          status: response.status,
          body: responseBody || responseText
        }
      });

      if (!response.ok) {
        console.error('Hotelbeds cancellation failed:', responseText);
        const mapped = mapHbxError(response.status, responseText, 'Failed to cancel booking with hotel provider');
        return ApiResponse.error(res, mapped.message, mapped.statusCode);
      }

      hotelbedsResponse = responseBody;
      console.log('✅ Hotelbeds booking cancelled:', hotelbedsResponse);
    } catch (error) {
      console.error('Hotelbeds cancellation error:', error);
      const isTimeout = error.name === 'AbortError' || error.type === 'request-timeout';
      return ApiResponse.error(
        res,
        isTimeout ? 'Hotel supplier request timed out. Please try again.' : 'Failed to cancel booking with hotel provider',
        isTimeout ? 504 : 502
      );
    }
  }

  // STEP 2: Calculate cancellation fee (converting supplier currency to PKR when needed)
  let cancellationFee = 0;
  let cancellationFeeCurrency = (booking.pricing?.currency || 'PKR').toUpperCase();
  if (hotelbedsResponse?.booking) {
    const rawFee = parseFloat(hotelbedsResponse.booking.cancellationAmount || hotelbedsResponse.booking.totalNet || 0);
    const hbCurrency = (hotelbedsResponse.booking.currency || 'EUR').toUpperCase();
    const localCurrency = (booking.pricing?.currency || 'PKR').toUpperCase();
    if (rawFee > 0 && hbCurrency !== localCurrency && localCurrency === 'PKR') {
      try {
        const converted = await currencyService.convertCurrency(rawFee, hbCurrency);
        cancellationFee = Math.round(converted?.basePKR || converted?.totalPKR || rawFee);
      } catch {
        cancellationFee = rawFee;
        cancellationFeeCurrency = hbCurrency;
      }
    } else {
      cancellationFee = rawFee;
      cancellationFeeCurrency = hbCurrency;
    }
  } else {
    cancellationFee = calculateCancellationFee(booking);
  }
  const refundAmount = cancellationFeeCurrency === (booking.pricing?.currency || 'PKR').toUpperCase()
    ? Math.max(0, (booking.pricing?.totalAmount || 0) - cancellationFee)
    : 0;

  // STEP 3: Update local booking status
  booking.status = 'cancelled';
  if (!booking.cancellation) booking.cancellation = {};
  booking.cancellation.cancelledAt = new Date();
  booking.cancellation.cancelledBy = userId;
  booking.cancellation.cancellationFee = cancellationFee;
  booking.cancellation.refundAmount = refundAmount;
  booking.cancellation.cancellationReference = hotelbedsResponse?.booking?.cancellationReference;
  
  await booking.save();

  // Process refund if payment was made
  if (booking.payment && booking.payment.status === 'completed') {
    const payment = await paymentModel.findOne({ 
      bookingId: booking._id, 
      status: 'completed' 
    });
    
    if (payment) {
      await paymentModel.create({
        userId,
        bookingId: booking._id,
        paymentId: `REF_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        amount: -refundAmount,
        method: 'Refund',
        status: 'completed',
        transactionId: `refund_${payment.transactionId}`,
        currency: payment.currency
      });

      payment.status = 'refunded'; 
      await payment.save();

      booking.payment.status = 'refunded';
      await booking.save();
    }
  }

  const bookingObj = {
    ...booking.toObject(),
    userDetails: req.user,
    cancellation: { fee: cancellationFee, refundAmount }
  };

  try {
    await notificationService.sendBookingNotification(
      userId,
      'bookingCancellation',
      bookingObj
    );
  } catch (notificationError) {
    console.log('Notification failed:', notificationError.message);
  }

  setImmediate(() => {
    Promise.all([
      notificationService.sendBookingCancellation(req.user?.email, bookingObj),
      notificationService.sendAdminCancellationAlert(bookingObj)
    ]).catch(err => console.warn('⚠️ Cancellation email warning:', err.message));
  });

  return ApiResponse.success(res, {
    booking,
    cancellationFee,
    refundAmount
  }, 'Booking cancelled successfully');
});

// Calculate cancellation fee using Hotelbeds cancellation policies with UTC deadline parsing
function calculateCancellationFee(booking) {
  const policies = booking.hotelBooking?.rooms?.[0]?.cancellationPolicies || [];
  const totalAmount = booking.pricing?.totalAmount || 0;
  
  if (booking.hotelBooking?.rooms?.[0]?.rateClass === 'NRF') {
    return totalAmount; // Non-refundable rate
  }
  
  if (!policies || policies.length === 0) return 0;
  
  const now = new Date();
  const sorted = [...policies].sort((a, b) => new Date(a.from) - new Date(b.from));
  
  // If current UTC time is before the first penalty threshold, cancellation is 100% free
  const firstPenaltyDate = new Date(sorted[0].from);
  if (now < firstPenaltyDate) {
    return 0;
  }
  
  // Determine highest penalty tier that has taken effect
  let activeFee = 0;
  for (const policy of sorted) {
    if (now >= new Date(policy.from)) {
      activeFee = parseFloat(policy.amount || 0);
    }
  }
  return Math.min(totalAmount, activeFee);
}

// Generate voucher
module.exports.generateVoucher = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const userId = req.user._id;

  const booking = await bookingModel.findOne({
    ...idOrRefFilter(bookingId),
    user: userId
  }).populate('user', 'fullname email phone');

  if (!booking) {
    return ApiResponse.notFound(res, 'Booking not found');
  }

  const paymentStatus = String(booking.payment?.status || '').toLowerCase();
  if (paymentStatus !== 'paid' && paymentStatus !== 'completed') {
    return ApiResponse.error(res, 'Booking voucher is only available after payment is completed.', 403);
  }

  if (booking.status !== 'confirmed' && booking.status !== 'completed') {
    return ApiResponse.badRequest(res, 'Voucher only available for confirmed bookings');
  }

  const voucher = {
    bookingReference: booking.bookingReference,
    bookingType: booking.bookingType,
    status: booking.status,
    guestName: `${booking.guestInfo?.primaryGuest?.firstName || ''} ${booking.guestInfo?.primaryGuest?.lastName || ''}`.trim(),
    email: booking.guestInfo?.primaryGuest?.email,
    phone: booking.guestInfo?.primaryGuest?.phone,
    activities: booking.backup?.originalBookingData?.activities || [],
    travelDates: booking.travelDates,
    totalAmount: booking.pricing.totalAmount,
    currency: booking.pricing.currency,
    generatedAt: new Date()
  };

  return ApiResponse.success(res, voucher, 'Voucher generated successfully');
});

// List bookings with filters
module.exports.listBookings = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id;
  const { from, to, startDate, endDate, status, page = 1, limit = 10 } = req.query;

  const query = { user: userId };
  
  if (from || to) {
    query['travelDates.departureDate'] = {};
    if (from) query['travelDates.departureDate'].$gte = new Date(from);
    if (to) query['travelDates.departureDate'].$lte = new Date(to);
  }
  
  if (startDate || endDate) {
    query.createdAt = {};
    if (startDate) query.createdAt.$gte = new Date(startDate);
    if (endDate) query.createdAt.$lte = new Date(endDate);
  }
  
  if (status) query.status = status;

  const bookings = await bookingModel
    .find(query)
    .sort({ createdAt: -1 })
    .limit(limit * 1)
    .skip((page - 1) * limit)
    .lean();

  const total = await bookingModel.countDocuments(query);

  return ApiResponse.paginated(res, bookings.map(sanitizeBookingForCustomer), {
    page: parseInt(page),
    limit: parseInt(limit),
    total,
    pages: Math.ceil(total / limit)
  });
});