const mongoose = require('mongoose');
const userModel = require('../models/user.model');
const bookingModel = require('../models/booking.model');
const Payment = require('../models/payment.model');
const Hotel = require('../models/hotel.model');
const Review = require('../models/review.model');
const Notification = require('../models/notification.model');
const SupportTicket = require('../models/supportticket.model');
const ApiResponse = require('../utils/response.util');
const { asyncErrorHandler } = require('../middlewares/errorHandler.middleware');
const notificationService = require('../services/notification.service');
const { escapeRegex, buildSafeSort } = require('../utils/querySanitizer.util');
const { sanitizeBookingForCustomer, checkCustomerCancellationAllowed } = require('../utils/bookingRules.util');
const moment = require('moment');


const User = userModel;
const Booking = bookingModel;

const VALID_BOOKING_STATUSES = ['pending', 'confirmed', 'cancelled', 'completed', 'refunded', 'expired', 'on_hold'];

function toObjectIdIfValid(id) {
  if (!id) return id;
  if (id instanceof mongoose.Types.ObjectId) return id;
  return mongoose.Types.ObjectId.isValid(String(id)) ? new mongoose.Types.ObjectId(String(id)) : id;
}

// ========== DASHBOARD OVERVIEW ==========
const getDashboardOverview = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const userObjectId = toObjectIdIfValid(userId);
  console.log('Fetching dashboard overview for user:', userId);
  
  try {
    const [
      totalBookings,
      totalPayments,
      pendingBookings,
      completedBookings,
      cancelledBookings,
      failedPayments,
      successfulPayments,
      recentBookingsRaw,
      recentPaymentsRaw,
      totalSpentResult,
      avgBookingValueResult,
      pendingPayOnSite
    ] = await Promise.allSettled([
      Booking.countDocuments({ user: userId }),
      Payment.countDocuments({ userId: userId }),
      Booking.countDocuments({ user: userId, status: 'pending' }),
      Booking.countDocuments({ user: userId, status: 'confirmed' }),
      Booking.countDocuments({ user: userId, status: 'cancelled' }),
      Payment.countDocuments({ userId: userId, status: 'failed' }),
      Payment.countDocuments({ userId: userId, status: 'completed' }),
      Booking.find({ user: userId }).sort({ createdAt: -1 }).limit(5).lean(),
      Payment.find({ userId: userId }).sort({ createdAt: -1 }).limit(5).lean(),
      Booking.aggregate([
        { $match: { user: userObjectId, status: { $ne: 'cancelled' } } },
        { $group: { _id: null, total: { $sum: '$pricing.totalAmount' } } }
      ]),
      Booking.aggregate([
        { $match: { user: userObjectId, status: { $ne: 'cancelled' } } },
        { $group: { _id: null, average: { $avg: '$pricing.totalAmount' } } }
      ]),
      Payment.countDocuments({ 
    userId: userId, 
    status: 'pending', 
    paymentMethod: 'pay_on_site',
    isDeleted: false 
  })
]);
    

    // Extract values safely
    const totalBookingsCount = totalBookings.status === 'fulfilled' ? totalBookings.value : 0;
    const totalPaymentsCount = totalPayments.status === 'fulfilled' ? totalPayments.value : 0;
    const pendingBookingsCount = pendingBookings.status === 'fulfilled' ? pendingBookings.value : 0;
    const completedBookingsCount = completedBookings.status === 'fulfilled' ? completedBookings.value : 0;
    const cancelledBookingsCount = cancelledBookings.status === 'fulfilled' ? cancelledBookings.value : 0;
    const failedPaymentsCount = failedPayments.status === 'fulfilled' ? failedPayments.value : 0;
    const successfulPaymentsCount = successfulPayments.status === 'fulfilled' ? successfulPayments.value : 0;
    const pendingPayOnSiteCount = pendingPayOnSite.status === 'fulfilled' ? pendingPayOnSite.value : 0;
    
    const totalSpent = (totalSpentResult.status === 'fulfilled' && totalSpentResult.value[0]) ? 
      totalSpentResult.value[0].total : 0;
    
    const avgBookingValue = (avgBookingValueResult.status === 'fulfilled' && avgBookingValueResult.value[0]) ? 
      avgBookingValueResult.value[0].average : 0;

    // Transform recent data
    const recentBookings = recentBookingsRaw.status === 'fulfilled' ? 
      recentBookingsRaw.value.map(transformBookingData) : [];
    
    const recentPayments = recentPaymentsRaw.status === 'fulfilled' ? 
      recentPaymentsRaw.value.map(transformPaymentData) : [];

    // ✅ FORMAT RESPONSE TO MATCH FRONTEND EXPECTATIONS
    const dashboardData = {
      // Frontend expects this structure:
      bookings: {
        total: totalBookingsCount,
        active: completedBookingsCount, // "active" means confirmed/completed bookings
        pending: pendingBookingsCount,
        cancelled: cancelledBookingsCount
      },
      financial: {
        totalSpent: totalSpent || 0,
        averageBookingValue: avgBookingValue || 0,
        currency: 'PKR'
      },
      pendingPayOnSite: {
    count: pendingPayOnSiteCount,
    message: 'Bookings awaiting payment on arrival'
  },
      payments: recentPayments, // Recent payments for the payments section
      upcoming: recentBookings,  // Upcoming/recent bookings
      recent: recentBookings,    // Same as upcoming but different key
      
      // Additional stats that might be used
      stats: {
        totalPayments: totalPaymentsCount,
        failedPayments: failedPaymentsCount,
        successfulPayments: successfulPaymentsCount
      }
    };

    console.log('Dashboard Data being sent to frontend:', {
      totalBookings: totalBookingsCount,
      activeBookings: completedBookingsCount,
      totalSpent: totalSpent,
      avgBookingValue: avgBookingValue,
      recentBookingsLength: recentBookings.length,
      recentPaymentsLength: recentPayments.length
    });
    
    return ApiResponse.success(res, dashboardData, 'Dashboard overview retrieved successfully');
  } catch (error) {
    console.error('Dashboard overview error:', error);
    return ApiResponse.error(res, 'Failed to retrieve dashboard data', 500);
  }
});



// ========== USER PROFILE MANAGEMENT ==========
function sanitizeUserProfile(userDoc) {
  if (!userDoc) return null;
  const userResponse = typeof userDoc.toJSON === 'function' ? userDoc.toJSON() : { ...userDoc };
  userResponse.hasPassword = Boolean(userDoc.password && typeof userDoc.password === 'string' && userDoc.password.length > 0);
  delete userResponse.password;
  delete userResponse.refreshTokens;
  delete userResponse.passwordResetToken;
  delete userResponse.passwordResetExpires;
  delete userResponse.emailVerificationToken;
  delete userResponse.emailVerificationExpires;
  delete userResponse.phoneVerificationCode;
  delete userResponse.phoneVerificationExpires;
  delete userResponse.twoFactorSecret;
  delete userResponse.twoFactorBackupCodes;
  delete userResponse.failedLoginAttempts;
  delete userResponse.accountLockedUntil;
  return userResponse;
}

const getProfile = asyncErrorHandler(async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const user = await User.findById(userId)
      .select('-refreshTokens');
    
    if (!user) {
      return ApiResponse.error(res, 'User not found', 404);
    }

    // Safely fetch favorite hotels if they exist
    let favoriteHotels = [];
    if (user.preferences?.favoriteHotels?.length > 0) {
      try {
        favoriteHotels = await Hotel.find({
          _id: { $in: user.preferences.favoriteHotels }
        }).select('name location images rating');
      } catch (populateError) {
        console.warn('Could not fetch favorite hotels:', populateError.message);
      }
    }

    const userResponse = sanitizeUserProfile(user);
    if (userResponse.preferences) {
      userResponse.preferences.favoriteHotelsData = favoriteHotels;
    }

    return ApiResponse.success(res, userResponse, 'Profile retrieved successfully');
  } catch (error) {
    console.error('Profile fetch error:', error);
    return ApiResponse.error(res, 'Failed to fetch profile', 500);
  }
});

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+?[\d\s\-()]{7,20}$/;

function normalizePhoneDigits(phone) {
  return String(phone || '').replace(/[\s\-()]/g, '');
}

const updateProfile = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const {
    firstName: rawFirstName,
    lastName: rawLastName,
    fullname,
    email,
    phone,
    dateOfBirth,
    gender,
    nationality,
    address,
    emergencyContact
  } = req.body;

  const firstName = rawFirstName ?? fullname?.firstname;
  const lastName = rawLastName ?? fullname?.lastname;

  const updates = {};
  if (firstName !== undefined && String(firstName).trim() !== '') {
    updates['fullname.firstname'] = String(firstName).trim();
  }
  if (lastName !== undefined && String(lastName).trim() !== '') {
    updates['fullname.lastname'] = String(lastName).trim();
  }
  if (dateOfBirth !== undefined) {
    updates.dateOfBirth = dateOfBirth ? dateOfBirth : null;
  }
  if (gender !== undefined && gender !== '') {
    updates.gender = gender;
  }
  if (nationality !== undefined) {
    updates.nationality = String(nationality || '').trim();
  }

  if (address && typeof address === 'object') {
    updates['address.street'] = String(address.street || '').trim();
    updates['address.city'] = String(address.city || '').trim();
    updates['address.state'] = String(address.state || '').trim();
    updates['address.country'] = String(address.country || '').trim();
    updates['address.postalCode'] = String(address.postalCode ?? address.zipCode ?? '').trim();
  }

  if (emergencyContact && typeof emergencyContact === 'object') {
    updates['emergencyContact.name'] = String(emergencyContact.name || '').trim();
    updates['emergencyContact.relationship'] = String(emergencyContact.relationship || '').trim();
    updates['emergencyContact.phone'] = String(emergencyContact.phone || '').trim();
    updates['emergencyContact.email'] = String(emergencyContact.email || '').trim();
  }

  if (email !== undefined && email !== null && String(email).trim() !== '') {
    const normalizedEmail = String(email).trim().toLowerCase();
    if (!EMAIL_REGEX.test(normalizedEmail)) {
      return ApiResponse.error(res, 'Please enter a valid email address.', 400);
    }
    const existingEmail = await User.findOne({ email: normalizedEmail, _id: { $ne: userId } });
    if (existingEmail) {
      return ApiResponse.error(res, 'Email address is already in use by another account.', 400);
    }
    updates.email = normalizedEmail;
  }

  if (phone !== undefined) {
    const trimmedPhone = phone === null ? '' : String(phone).trim();
    if (trimmedPhone !== '') {
      if (!PHONE_REGEX.test(trimmedPhone)) {
        return ApiResponse.error(res, 'Please enter a valid phone number.', 400);
      }
      const normDigits = normalizePhoneDigits(trimmedPhone);
      const otherUsers = await User.find({
        _id: { $ne: userId },
        phone: { $exists: true, $ne: '' }
      }).select('_id phone');
      const duplicatePhone = otherUsers.find(
        (u) => u.phone === trimmedPhone || (normDigits && normalizePhoneDigits(u.phone) === normDigits)
      );
      if (duplicatePhone) {
        return ApiResponse.error(res, 'Phone number is already in use by another account.', 400);
      }
      updates.phone = trimmedPhone;
    } else {
      updates.phone = '';
    }
  }

  const user = await User.findByIdAndUpdate(
    userId,
    { $set: updates },
    { new: true, runValidators: true }
  ).select('-refreshTokens');

  if (!user) {
    return ApiResponse.error(res, 'User not found', 404);
  }

  return ApiResponse.success(res, sanitizeUserProfile(user), 'Profile updated successfully');
});

const updatePassword = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    return ApiResponse.error(res, 'Current password and new password are required', 400);
  }

  const user = await User.findById(userId).select('+password');
  if (!user) {
    return ApiResponse.error(res, 'User not found', 404);
  }

  if (!user.password || typeof user.password !== 'string') {
    return ApiResponse.error(res, 'No existing password set for this account', 400);
  }

  // Verify current password
  const isCurrentPasswordValid = await user.comparePassword(currentPassword);
  if (!isCurrentPasswordValid) {
    return ApiResponse.error(res, 'Current password is incorrect', 400);
  }

  // Update password
  user.password = newPassword;
  await user.save();

  // Send notification (best-effort)
  try {
    await notificationService.sendPasswordChangeNotification(
      user.email,
      user.fullname?.firstname || 'User'
    );
  } catch (notifyErr) {
    console.warn('Failed to send password change notification:', notifyErr.message);
  }

  return ApiResponse.success(res, null, 'Password updated successfully');
});

const uploadProfilePicture = asyncErrorHandler(async (req, res) => {
  if (!req.file) {
    return ApiResponse.error(res, 'No file uploaded', 400);
  }

  const userId = req.user._id || req.user.id;
  const user = await User.findByIdAndUpdate(
    userId,
    { profilePicture: req.file.path },
    { new: true }
  ).select('-password -refreshTokens');

  if (!user) {
    return ApiResponse.error(res, 'User not found', 404);
  }

  return ApiResponse.success(res, { profilePicture: user.profilePicture }, 'Profile picture updated successfully');
});

// ========== BOOKING MANAGEMENT ==========

const transformBookingData = (booking) => {
  const cleanBooking = sanitizeBookingForCustomer(booking);
  return {
    _id: cleanBooking._id,
    bookingReference: cleanBooking.bookingReference,
    
    // Frontend expects these fields:
    hotelId: {
      name: cleanBooking.hotelBooking?.hotelName || 'Hotel Name',
      location: {
        city: cleanBooking.hotelBooking?.hotelAddress?.city || 'Location'
      },
      images: cleanBooking.hotelBooking?.images || []
    },
    
    // Map date fields
    checkInDate: cleanBooking.hotelBooking?.checkIn || cleanBooking.travelDates?.departureDate,
    checkOutDate: cleanBooking.hotelBooking?.checkOut || cleanBooking.travelDates?.returnDate,
    
    // Map amount and currency
    totalAmount: cleanBooking.pricing?.totalAmount || 0,
    pricing: cleanBooking.pricing,
    currency: cleanBooking.currencyConversion?.originalCurrency || 
              cleanBooking.backup?.hotelbedsBookingData?.booking?.hotel?.currency ||
              cleanBooking.backup?.hotelbedsBookingData?.booking?.currency ||
              cleanBooking.hotelBooking?.currency || 
              cleanBooking.pricing?.currency || 
              cleanBooking.currency || 
              'AED',
    currencyConversion: cleanBooking.currencyConversion || null,
    payment: cleanBooking.payment || null,
    
    // Map other fields
    status: cleanBooking.status,
    guests: cleanBooking.hotelBooking?.rooms?.[0]?.adults || 
            cleanBooking.guestInfo?.totalGuests?.adults || 1,
    roomType: cleanBooking.hotelBooking?.rooms?.[0]?.roomName || 'Standard',
    
    // Add Hotelbeds-specific fields (sanitized for customer)
    hotelBooking: cleanBooking.hotelBooking,
    guestInfo: cleanBooking.guestInfo,
    backup: cleanBooking.backup,
    paymentMethod: cleanBooking.payment?.method || 'pay_on_site',
    cancellationPolicies: cleanBooking.cancellationPolicies || [],
    customerCancellationDeadline: cleanBooking.customerCancellationDeadline || null,
    isFreeCancellation: Boolean(cleanBooking.isFreeCancellation),
    isCustomerCancellationWindowOpen: Boolean(cleanBooking.isCustomerCancellationWindowOpen),
    autoCancelAt: cleanBooking.autoCancelAt || null,
    
    // Cancellation info
    cancellationReason: cleanBooking.cancellationReason || cleanBooking.cancellation?.reason || null,
    cancelledAt: cleanBooking.cancelledAt || cleanBooking.cancellation?.cancelledAt || null,
    cancellationReference: cleanBooking.backup?.cancellationReference || cleanBooking.cancellation?.cancellationReference || null,
    refundAmount: cleanBooking.cancellation?.refundAmount || null,
    
    // Add other fields the frontend might need
    createdAt: cleanBooking.createdAt,
    bookedAt: cleanBooking.bookedAt,
    confirmedAt: cleanBooking.confirmedAt,
    nights: cleanBooking.hotelBooking?.nights || cleanBooking.travelDates?.duration || 1
  };
};


const getBookings = asyncErrorHandler(async (req, res) => {
  const { page = 1, limit = 10, status, sortBy = 'createdAt', sortOrder = 'desc' } = req.query;
  
  const userId = req.user._id || req.user.id;
  
  const query = { user: userId };
  if (status) {
    if (!VALID_BOOKING_STATUSES.includes(status)) {
      return ApiResponse.error(res, 'Invalid booking status filter', 400);
    }
    query.status = status;
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
  const safeSort = buildSafeSort(
    sortBy,
    sortOrder,
    ['createdAt', 'updatedAt', 'status', 'bookingReference', 'pricing.totalAmount'],
    'createdAt'
  );

  try {
    const skip = (pageNum - 1) * limitNum;
    
    const bookingData = await Booking.find(query)
      .sort(safeSort)
      .skip(skip)
      .limit(limitNum)
      .lean();
    
    const total = await Booking.countDocuments(query);
    
    // Transform the data for frontend
    const transformedBookings = bookingData.map(transformBookingData);
    
    const result = {
      docs: transformedBookings,
      totalDocs: total,
      limit: limitNum,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum),
      hasNextPage: pageNum < Math.ceil(total / limitNum),
      hasPrevPage: pageNum > 1
    };
    
    return ApiResponse.success(res, result, 'Bookings retrieved successfully');
  } catch (error) {
    console.error('Bookings query error:', error);
    return ApiResponse.error(res, 'Failed to retrieve bookings', 500);
  }
});

const getBookingDetails = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const booking = await Booking.findOne({
    _id: req.params.bookingId,
    user: userId
  }).populate('user', 'fullname email phone');

  if (!booking) {
    return ApiResponse.error(res, 'Booking not found', 404);
  }

  const payments = await Payment.find({ bookingId: booking._id })
    .select('amount status paymentMethod transactionId createdAt')
    .lean();

  const bookingObj = sanitizeBookingForCustomer(booking);
  bookingObj.payments = payments;

  return ApiResponse.success(res, bookingObj, 'Booking details retrieved successfully');
});

const createBooking = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const { hotelId, checkInDate, checkOutDate, guests = 1, rooms = 1, totalAmount, specialRequests } = req.body;

  // Validate hotel availability
  const hotel = await Hotel.findById(hotelId);
  if (!hotel) {
    return ApiResponse.error(res, 'Hotel not found', 404);
  }

  const checkIn = new Date(checkInDate);
  const checkOut = new Date(checkOutDate);
  if (Number.isNaN(checkIn.getTime()) || Number.isNaN(checkOut.getTime()) || checkOut <= checkIn) {
    return ApiResponse.error(res, 'Valid check-in and check-out dates are required', 400);
  }
  const nights = Math.max(1, Math.ceil((checkOut - checkIn) / (1000 * 60 * 60 * 24)));
  const numericTotal = Number(totalAmount);
  if (!Number.isFinite(numericTotal) || numericTotal <= 0) {
    return ApiResponse.error(res, 'Valid positive booking amount is required', 400);
  }
  const guestCount = Math.max(1, parseInt(guests, 10) || 1);
  const roomCount = Math.max(1, parseInt(rooms, 10) || 1);

  if (Array.isArray(hotel.rooms) && hotel.rooms.length > 0) {
    const validPrices = hotel.rooms
      .filter((r) => r && r.isAvailable !== false && Number.isFinite(Number(r.basePrice)) && Number(r.basePrice) > 0)
      .map((r) => Number(r.basePrice));
    if (validPrices.length > 0) {
      const minRoomPrice = Math.min(...validPrices);
      const serverFloor = minRoomPrice * nights * roomCount;
      if (numericTotal < serverFloor) {
        return ApiResponse.error(res, 'Booking total amount is below room rate', 400);
      }
    }
  }

  const bookingData = {
    user: userId,
    bookingType: 'hotel',
    bookingReference: `TT${Date.now()}${Math.floor(Math.random() * 1000)}`,
    status: 'pending',
    payment: {
      status: 'pending'
    },
    pricing: {
      baseAmount: numericTotal,
      totalAmount: numericTotal,
      currency: 'PKR'
    },
    hotelBooking: {
      hotelId: String(hotel._id),
      hotelName: hotel.name,
      hotelAddress: {
        city: hotel.location?.city,
        country: hotel.location?.country
      },
      checkIn,
      checkOut,
      nights,
      rooms: [
        {
          roomName: 'Standard',
          adults: guestCount,
          children: 0
        }
      ],
      specialRequests: typeof specialRequests === 'string' ? specialRequests.slice(0, 500) : undefined
    },
    guestInfo: {
      primaryGuest: {
        firstName: req.user.fullname?.firstname || 'Guest',
        lastName: req.user.fullname?.lastname || 'User',
        email: req.user.email || 'guest@telitrip.com',
        phone: req.user.phone || '0000000000'
      },
      totalGuests: {
        adults: guestCount,
        children: 0,
        infants: 0
      }
    }
  };

  const booking = new Booking(bookingData);
  await booking.save();

  if (typeof booking.populate === 'function') {
    await booking.populate('user', 'fullname email phone');
  }

  // Send confirmation email (best-effort)
  try {
    await notificationService.sendBookingConfirmation(req.user.email, {
      bookingReference: booking.bookingReference,
      checkInDate: checkIn,
      checkOutDate: checkOut,
      totalAmount: numericTotal,
      guests: guestCount,
      rooms: roomCount,
      userId: { firstName: req.user.fullname?.firstname || 'Guest' },
      hotelId: { name: hotel.name }
    });
  } catch (notifyErr) {
    console.warn('Failed to send booking confirmation:', notifyErr.message);
  }

  return ApiResponse.success(res, booking, 'Booking created successfully', 201);
});

const cancelBooking = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const { bookingId } = req.params;
  const { reason } = req.body;

  const booking = await Booking.findOne({
    _id: bookingId,
    user: userId,
    status: { $in: ['pending', 'confirmed'] }
  });

  if (!booking) {
    return ApiResponse.error(res, 'Booking not found or cannot be cancelled', 404);
  }

  const cancelCheck = checkCustomerCancellationAllowed(booking);
  if (!cancelCheck.allowed) {
    return ApiResponse.error(res, cancelCheck.reason, 400);
  }

  // Cancel with Hotelbeds if booking has Hotelbeds reference
  let cancellationReference = null;
  let refundAmount = booking.pricing?.totalAmount || 0;
  
  const hotelbedsReference = booking.backup?.hotelbedsBookingData?.booking?.reference 
    || booking.backup?.hotelbedsBookingData?.reference
    || booking.hotelBooking?.confirmationNumber;
  
  if (hotelbedsReference) {
    console.log('🚫 Cancelling Hotelbeds booking:', hotelbedsReference);
    
    const { cancelBookingWithHotelbeds } = require('../services/hotelbeds.booking.service');
    const cancellationResult = await cancelBookingWithHotelbeds(hotelbedsReference, 'CANCELLATION');
    
    if (cancellationResult.success) {
      cancellationReference = cancellationResult.cancellationReference;
      refundAmount = cancellationResult.refundAmount;
      
      booking.backup.hotelbedsCancellationData = cancellationResult.cancellationData;
      booking.backup.cancellationReference = cancellationReference;
      
      console.log('✅ Hotelbeds cancellation successful:', cancellationReference);
    } else {
      console.error('❌ Hotelbeds cancellation failed:', cancellationResult.error);
      booking.backup.hotelbedsCancellationError = cancellationResult.error;
    }
  }

  // Update booking status
  booking.status = 'cancelled';
  booking.cancellationReason = reason || 'User requested cancellation';
  booking.cancelledAt = new Date();
  booking.cancellation = {
    ...booking.cancellation,
    reason: reason || 'User requested cancellation',
    cancelledAt: new Date(),
    refundAmount
  };
  
  await booking.save();

  // Send cancellation notification
  try {
    await notificationService.sendBookingCancellation(req.user.email, booking);
  } catch (emailError) {
    console.error('Failed to send cancellation email:', emailError);
  }

  return ApiResponse.success(res, {
    booking,
    cancellationReference,
    refundAmount
  }, 'Booking cancelled successfully');
});

// ========== PAYMENT MANAGEMENT ==========

const transformPaymentData = (payment) => {
  return {
    _id: payment._id,
    paymentId: payment.paymentId,
    amount: payment.amount,
    currency: payment.currency || payment.currencyConversion?.originalCurrency || 'AED',
    currencyConversion: payment.currencyConversion || null,
    amountPKR: payment.amountPKR || null,
    paymentMethod: payment.paymentMethod,
    status: payment.status,
    createdAt: payment.createdAt,
    bookingId: payment.bookingId,
    
    // Map booking reference if available
    bookingReference: payment.bookingId?.bookingReference || (payment.bookingId ? 'Loading...' : null),
    
    // Other relevant fields
    gateway: payment.gateway,
    billing: payment.billing,
    errorMessage: payment.errorMessage
  };
};



const getPaymentHistory = asyncErrorHandler(async (req, res) => {
  const { page = 1, limit = 10, status, method, dateFrom, dateTo } = req.query;
  
  const userId = req.user._id || req.user.id;
  
  const query = { userId: userId };
  if (status) query.status = status;
  if (method) query.paymentMethod = method;
  if (dateFrom || dateTo) {
    query.createdAt = {};
    if (dateFrom) {
      const parsedFrom = new Date(dateFrom);
      if (Number.isNaN(parsedFrom.getTime())) {
        return ApiResponse.error(res, 'Invalid dateFrom filter', 400);
      }
      query.createdAt.$gte = parsedFrom;
    }
    if (dateTo) {
      const parsedTo = new Date(dateTo);
      if (Number.isNaN(parsedTo.getTime())) {
        return ApiResponse.error(res, 'Invalid dateTo filter', 400);
      }
      query.createdAt.$lte = parsedTo;
    }
  }

  try {
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
    const skip = (pageNum - 1) * limitNum;
    
    const paymentData = await Payment.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .lean();
    
    const total = await Payment.countDocuments(query);
    
    // Transform the data for frontend
    const transformedPayments = paymentData.map(transformPaymentData);
    
    const result = {
      docs: transformedPayments,
      totalDocs: total,
      limit: limitNum,
      page: pageNum,
      totalPages: Math.ceil(total / limitNum),
      hasNextPage: pageNum < Math.ceil(total / limitNum),
      hasPrevPage: pageNum > 1
    };
    
    return ApiResponse.success(res, result, 'Payment history retrieved successfully');
  } catch (error) {
    console.error('Payment query error:', error);
    return ApiResponse.error(res, 'Failed to retrieve payments', 500);
  }
});

// ========== HOTEL SEARCH & FAVORITES ==========
const searchHotels = asyncErrorHandler(async (req, res) => {
  const {
    location,
    checkIn,
    checkOut,
    guests = 1,
    rooms = 1,
    minPrice,
    maxPrice,
    rating,
    amenities,
    hotelType,
    page = 1,
    limit = 20,
    sortBy = 'rating',
    sortOrder = 'desc'
  } = req.query;

  const searchCriteria = {
    isActive: true
  };

  // Location search (city, area, or coordinates)
  if (location) {
    if (String(location).includes(',')) {
      // Assume coordinates format: "lat,lng"
      const parts = String(location).split(',').map((s) => Number(s.trim()));
      const [lat, lng] = parts;
      if (
        parts.length !== 2 ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        return ApiResponse.error(res, 'Invalid coordinates format', 400);
      }
      searchCriteria['location.coordinates'] = {
        $near: {
          $geometry: { type: 'Point', coordinates: [lng, lat] },
          $maxDistance: 50000 // 50km radius
        }
      };
    } else {
      // Text search with escaped regex to prevent ReDoS
      const safeLocation = escapeRegex(location);
      if (safeLocation) {
        searchCriteria.$or = [
          { 'location.city': { $regex: safeLocation, $options: 'i' } },
          { 'location.area': { $regex: safeLocation, $options: 'i' } },
          { name: { $regex: safeLocation, $options: 'i' } }
        ];
      }
    }
  }

  // Price range
  if (minPrice) searchCriteria['rooms.basePrice'] = { $gte: Number(minPrice) };
  if (maxPrice) {
    if (searchCriteria['rooms.basePrice']) {
      searchCriteria['rooms.basePrice'].$lte = Number(maxPrice);
    } else {
      searchCriteria['rooms.basePrice'] = { $lte: Number(maxPrice) };
    }
  }

  // Rating filter
  if (rating) searchCriteria.rating = { $gte: Number(rating) };

  // Amenities filter
  if (amenities) {
    const amenitiesList = String(amenities).split(',').map((a) => a.trim()).filter(Boolean);
    if (amenitiesList.length > 0) {
      searchCriteria.amenities = { $in: amenitiesList };
    }
  }

  // Hotel type
  if (hotelType) searchCriteria.type = hotelType;

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 20));
  const safeSort = buildSafeSort(
    sortBy,
    sortOrder,
    ['rating', 'createdAt', 'name', 'priceRange.min'],
    'rating'
  );

  const options = {
    page: pageNum,
    limit: limitNum,
    sort: safeSort
  };

  const hotels = await Hotel.paginate(searchCriteria, options);

  return ApiResponse.success(res, hotels, 'Hotels retrieved successfully');
});

const getFavoriteHotels = asyncErrorHandler(async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const user = await User.findById(userId)
      .select('preferences.favoriteHotels');

    if (!user) {
      return ApiResponse.error(res, 'User not found', 404);
    }

    // ✅ FIXED: Safe population without strict populate error
    let favoriteHotels = [];
    if (user.preferences?.favoriteHotels?.length > 0) {
      favoriteHotels = await Hotel.find({
        _id: { $in: user.preferences.favoriteHotels }
      }).select('name location images rating amenities priceRange');
    }

    return ApiResponse.success(res, favoriteHotels, 'Favorite hotels retrieved successfully');
  } catch (error) {
    console.error('Favorite hotels fetch error:', error);
    return ApiResponse.error(res, 'Failed to fetch favorite hotels', 500);
  }
});


const addToFavorites = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const { hotelId } = req.params;
  
  const hotel = await Hotel.findById(hotelId);
  if (!hotel) {
    return ApiResponse.error(res, 'Hotel not found', 404);
  }

  try {
    // ✅ FIXED: Ensure preferences object exists before updating
    const user = await User.findById(userId);
    if (!user) {
      return ApiResponse.error(res, 'User not found', 404);
    }
    
    if (!user.preferences) {
      user.preferences = { favoriteHotels: [] };
    }
    
    if (!user.preferences.favoriteHotels) {
      user.preferences.favoriteHotels = [];
    }

    // Add to favorites if not already present
    if (!user.preferences.favoriteHotels.some(id => String(id) === String(hotelId))) {
      user.preferences.favoriteHotels.push(hotelId);
      await user.save();
    }

    return ApiResponse.success(res, null, 'Hotel added to favorites');
  } catch (error) {
    console.error('Add to favorites error:', error);
    return ApiResponse.error(res, 'Failed to add hotel to favorites', 500);
  }
});

const removeFromFavorites = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const { hotelId } = req.params;

  try {
    const user = await User.findById(userId);
    if (!user) {
      return ApiResponse.error(res, 'User not found', 404);
    }
    
    if (user.preferences?.favoriteHotels) {
      user.preferences.favoriteHotels = user.preferences.favoriteHotels.filter(
        id => id.toString() !== hotelId
      );
      await user.save();
    }

    return ApiResponse.success(res, null, 'Hotel removed from favorites');
  } catch (error) {
    console.error('Remove from favorites error:', error);
    return ApiResponse.error(res, 'Failed to remove hotel from favorites', 500);
  }
});


// ========== TRAVEL PREFERENCES ==========
const getPreferences = asyncErrorHandler(async (req, res) => {
  try {
    const userId = req.user._id || req.user.id;
    const user = await User.findById(userId)
      .select('preferences');

    if (!user) {
      return ApiResponse.error(res, 'User not found', 404);
    }

    // ✅ FIXED: Safe handling of preferences
    let preferences = user.preferences || {};
    
    // Fetch favorite hotels data separately if they exist
    let favoriteHotelsData = [];
    if (preferences.favoriteHotels?.length > 0) {
      try {
        favoriteHotelsData = await Hotel.find({
          _id: { $in: preferences.favoriteHotels }
        }).select('name location images');
      } catch (populateError) {
        console.warn('Could not fetch favorite hotels:', populateError.message);
      }
    }

    // Add favorite hotels data to preferences
    const preferencesObj = preferences.toObject ? preferences.toObject() : { ...preferences };
    const preferencesResponse = {
      ...preferencesObj,
      favoriteHotelsData
    };

    return ApiResponse.success(res, preferencesResponse, 'Preferences retrieved successfully');
  } catch (error) {
    console.error('Preferences fetch error:', error);
    return ApiResponse.error(res, 'Failed to fetch preferences', 500);
  }
});


const updatePreferences = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const body = req.body || {};
  const setFields = {};

  if (body.language !== undefined) setFields['preferences.language'] = body.language;
  if (body.currency !== undefined) setFields['preferences.currency'] = body.currency;
  if (body.timezone !== undefined) setFields['preferences.timezone'] = body.timezone;

  if (body.notifications && typeof body.notifications === 'object') {
    for (const key of ['email', 'sms', 'push', 'marketing', 'bookingUpdates', 'paymentAlerts']) {
      if (body.notifications[key] !== undefined) {
        setFields[`preferences.notifications.${key}`] = Boolean(body.notifications[key]);
      }
    }
  }

  if (body.roomPreferences && typeof body.roomPreferences === 'object') {
    for (const key of ['bedType', 'smokingPreference', 'floorPreference', 'viewPreference']) {
      if (body.roomPreferences[key] !== undefined) {
        setFields[`preferences.travelPreferences.roomPreferences.${key}`] = body.roomPreferences[key];
      }
    }
  }

  if (body.travelPreferences && typeof body.travelPreferences === 'object') {
    for (const key of ['seatPreference', 'mealPreference', 'accommodationType', 'roomPreference']) {
      if (body.travelPreferences[key] !== undefined) {
        setFields[`preferences.travelPreferences.${key}`] = body.travelPreferences[key];
      }
    }
  }

  if (body.budgetRange && typeof body.budgetRange === 'object') {
    if (body.budgetRange.min !== undefined) setFields['preferences.budgetRange.min'] = Number(body.budgetRange.min);
    if (body.budgetRange.max !== undefined) setFields['preferences.budgetRange.max'] = Number(body.budgetRange.max);
  }

  if (body.privacy && typeof body.privacy === 'object') {
    if (body.privacy.profileVisibility !== undefined) setFields['preferences.privacy.profileVisibility'] = body.privacy.profileVisibility;
    if (body.privacy.showBookingHistory !== undefined) setFields['preferences.privacy.showBookingHistory'] = Boolean(body.privacy.showBookingHistory);
    if (body.privacy.allowDataSharing !== undefined) setFields['preferences.privacy.allowDataSharing'] = Boolean(body.privacy.allowDataSharing);
  }

  if (body.marketing && typeof body.marketing === 'object') {
    for (const key of ['emailOffers', 'smsOffers', 'personalizedRecommendations']) {
      if (body.marketing[key] !== undefined) {
        setFields[`preferences.marketing.${key}`] = Boolean(body.marketing[key]);
      }
    }
  }

  const user = Object.keys(setFields).length > 0
    ? await User.findByIdAndUpdate(
        userId,
        { $set: setFields },
        { new: true, runValidators: true }
      ).select('preferences')
    : await User.findById(userId).select('preferences');

  if (!user) {
    return ApiResponse.error(res, 'User not found', 404);
  }

  return ApiResponse.success(res, user.preferences, 'Preferences updated successfully');
});

// ========== NOTIFICATIONS ==========
const getNotifications = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const { page = 1, limit = 20, isRead } = req.query;
  
  const query = { userId };
  if (isRead !== undefined) query.isRead = isRead === 'true';

  const options = {
    page: Math.max(1, parseInt(page, 10) || 1),
    limit: Math.min(100, Math.max(1, parseInt(limit, 10) || 20)),
    sort: { createdAt: -1 }
  };

  const notifications = await Notification.paginate(query, options);
  
  return ApiResponse.success(res, notifications, 'Notifications retrieved successfully');
});

const markNotificationAsRead = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const { notificationId } = req.params;
  
  await Notification.findOneAndUpdate(
    { _id: notificationId, userId },
    { isRead: true, readAt: new Date() }
  );

  return ApiResponse.success(res, null, 'Notification marked as read');
});

const markAllNotificationsAsRead = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;

  await Notification.updateMany(
    { userId, isRead: { $ne: true } },
    { $set: { isRead: true, readAt: new Date() } }
  );

  return ApiResponse.success(res, null, 'All notifications marked as read');
});

// ========== REVIEWS & RATINGS ==========
const getMyReviews = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const { page = 1, limit = 10 } = req.query;
  
  const options = {
    page: Math.max(1, parseInt(page, 10) || 1),
    limit: Math.min(100, Math.max(1, parseInt(limit, 10) || 10)),
    sort: { createdAt: -1 },
    populate: [
      { path: 'hotelId', select: 'name location images' },
      { path: 'bookingId', select: 'bookingReference checkInDate checkOutDate' }
    ]
  };

  const reviews = await Review.paginate({ userId }, options);
  
  return ApiResponse.success(res, reviews, 'Reviews retrieved successfully');
});

const createReview = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const { hotelId, bookingId, rating, comment, categories } = req.body;
  
  // Verify user has stayed at this hotel
  const booking = await Booking.findOne({
    _id: bookingId,
    user: userId,
    status: 'completed'
  });

  if (!booking || (booking.hotelBooking?.hotelId && String(booking.hotelBooking.hotelId) !== String(hotelId))) {
    return ApiResponse.error(res, 'You can only review hotels you have stayed at', 400);
  }

  // Check if review already exists
  const existingReview = await Review.findOne({ userId, hotelId, bookingId });
  if (existingReview) {
    return ApiResponse.error(res, 'You have already reviewed this stay', 400);
  }

  const review = new Review({
    userId,
    hotelId,
    bookingId,
    rating,
    comment,
    categories
  });

  await review.save();

  return ApiResponse.success(res, review, 'Review created successfully', 201);
});

// ========== SUPPORT & HELP ==========
function emitSupportEvent(req, userId, eventName, adminPayload, userPayload) {
  try {
    const io = req.app?.get('io');
    if (!io) return;
    if (adminPayload !== undefined) {
      io.to('admins').emit(eventName, adminPayload);
    }
    if (userPayload !== undefined && userId) {
      io.to(`user:${String(userId)}`).emit(eventName, userPayload);
    }
  } catch (err) {
    console.warn(`[Socket] Failed to emit ${eventName}:`, err.message);
  }
}

const createSupportTicket = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const { subject, description, category, priority = 'medium', bookingId } = req.body;
  
  const ticket = new SupportTicket({
    userId,
    ticketNumber: `SP${Date.now()}`,
    subject,
    description,
    category,
    priority,
    bookingId,
    status: 'open'
  });

  await ticket.save();

  if (typeof ticket.populate === 'function') {
    await ticket.populate([
      { path: 'userId', model: userModel, select: 'fullname email' },
      { path: 'bookingId', select: 'bookingReference' }
    ]);
  }
  
  // Send notification to support team
  try {
    await notificationService.sendSupportTicketNotification(ticket);
  } catch (notifyErr) {
    console.warn('Failed to send support ticket notification:', notifyErr.message);
  }

  const ticketObj = typeof ticket.toObject === 'function' ? ticket.toObject() : { ...ticket };
  delete ticketObj.internalNotes;
  if (Array.isArray(ticketObj.responses)) {
    ticketObj.responses = ticketObj.responses.filter((r) => !r.isInternal);
  }
  emitSupportEvent(
    req,
    userId,
    'support:ticket_created',
    { ticketId: String(ticket._id), ticket: ticketObj, source: 'customer' },
    { ticketId: String(ticket._id), ticket: ticketObj, source: 'customer' }
  );

  return ApiResponse.success(res, ticket, 'Support ticket created successfully', 201);
});

const getMySupportTickets = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const { page = 1, limit = 10, status } = req.query;
  
  const query = { userId };
  if (status) query.status = status;

  const options = {
    page: Math.max(1, parseInt(page, 10) || 1),
    limit: Math.min(100, Math.max(1, parseInt(limit, 10) || 10)),
    sort: { createdAt: -1 },
    populate: [
      { path: 'bookingId', select: 'bookingReference' }
    ]
  };

  const tickets = await SupportTicket.paginate(query, options);
  if (tickets && Array.isArray(tickets.docs)) {
    tickets.docs = tickets.docs.map((doc) => {
      const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
      delete obj.internalNotes;
      if (Array.isArray(obj.responses)) {
        obj.responses = obj.responses.filter((r) => !r.isInternal);
      }
      return obj;
    });
  }
  
  return ApiResponse.success(res, tickets, 'Support tickets retrieved successfully');
});

const getMySupportTicketDetails = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const { ticketId } = req.params;

  const ticket = await SupportTicket.findOne({ _id: ticketId, userId }).populate([
    { path: 'bookingId', select: 'bookingReference status bookingType hotelBooking.hotelName hotelBooking.checkIn hotelBooking.checkOut pricing.totalAmount payment.status' },
    { path: 'responses.userId', model: userModel, select: 'fullname email role' }
  ]);

  if (!ticket) {
    return ApiResponse.error(res, 'Support ticket not found', 404);
  }

  const obj = typeof ticket.toObject === 'function' ? ticket.toObject() : { ...ticket };
  delete obj.internalNotes;
  if (Array.isArray(obj.responses)) {
    obj.responses = obj.responses.filter((r) => !r.isInternal);
  }

  return ApiResponse.success(res, obj, 'Support ticket details retrieved successfully');
});

const addMySupportTicketResponse = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const { ticketId } = req.params;
  const message = String(req.body?.message || '').trim();

  if (!message || message.length > 2000) {
    return ApiResponse.error(res, 'Message is required (1-2000 characters)', 400);
  }

  const ticket = await SupportTicket.findOne({ _id: ticketId, userId });
  if (!ticket) {
    return ApiResponse.error(res, 'Support ticket not found', 404);
  }

  ticket.responses.push({
    userId,
    message,
    isInternal: false,
    createdAt: new Date()
  });
  ticket.lastResponseAt = new Date();
  ticket.lastResponseBy = userId;
  if (ticket.status === 'resolved' || ticket.status === 'closed') {
    ticket.status = 'open';
    ticket.closedAt = undefined;
    ticket.closedBy = undefined;
  }

  await ticket.save();
  await ticket.populate([
    { path: 'bookingId', select: 'bookingReference status bookingType hotelBooking.hotelName hotelBooking.checkIn hotelBooking.checkOut pricing.totalAmount payment.status' },
    { path: 'responses.userId', model: userModel, select: 'fullname email role' }
  ]);

  const obj = typeof ticket.toObject === 'function' ? ticket.toObject() : { ...ticket };
  delete obj.internalNotes;
  if (Array.isArray(obj.responses)) {
    obj.responses = obj.responses.filter((r) => !r.isInternal);
  }

  emitSupportEvent(
    req,
    userId,
    'support:ticket_updated',
    { ticketId: String(ticket._id), ticket: obj, source: 'customer' },
    { ticketId: String(ticket._id), ticket: obj, source: 'customer' }
  );

  return ApiResponse.success(res, obj, 'Reply sent successfully');
});

const updateMySupportTicketStatus = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const { ticketId } = req.params;
  const status = String(req.body?.status || '').toLowerCase();

  if (!['closed', 'open'].includes(status)) {
    return ApiResponse.error(res, 'Status must be either open or closed', 400);
  }

  const ticket = await SupportTicket.findOne({ _id: ticketId, userId });
  if (!ticket) {
    return ApiResponse.error(res, 'Support ticket not found', 404);
  }

  ticket.status = status;
  if (status === 'closed') {
    ticket.closedAt = new Date();
    ticket.closedBy = userId;
  } else {
    ticket.closedAt = undefined;
    ticket.closedBy = undefined;
  }

  await ticket.save();

  emitSupportEvent(
    req,
    userId,
    'support:ticket_updated',
    { ticketId: String(ticket._id), status: ticket.status, updatedAt: ticket.updatedAt, source: 'customer' },
    { ticketId: String(ticket._id), status: ticket.status, updatedAt: ticket.updatedAt, source: 'customer' }
  );

  return ApiResponse.success(res, { _id: ticket._id, status: ticket.status }, 'Ticket status updated');
});

// ========== ANALYTICS & INSIGHTS ==========
const getTravelInsights = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const userObjectId = toObjectIdIfValid(userId);
  const yearInt = parseInt(req.query.year, 10) || new Date().getUTCFullYear();

  const startDate = new Date(Date.UTC(yearInt, 0, 1, 0, 0, 0, 0));
  const endDate = new Date(Date.UTC(yearInt, 11, 31, 23, 59, 59, 999));

  const insights = await Booking.aggregate([
    {
      $match: {
        user: userObjectId,
        createdAt: { $gte: startDate, $lte: endDate },
        status: { $ne: 'cancelled' }
      }
    },
    {
      $group: {
        _id: null,
        totalBookings: { $sum: 1 },
        totalSpent: { $sum: { $ifNull: ['$pricing.totalAmount', 0] } },
        averageStayDuration: {
          $avg: { $ifNull: ['$hotelBooking.nights', { $ifNull: ['$travelDates.duration', 1] }] }
        },
        totalNights: {
          $sum: { $ifNull: ['$hotelBooking.nights', { $ifNull: ['$travelDates.duration', 1] }] }
        }
      }
    }
  ]);

  // Get most visited cities from embedded hotelBooking.hotelAddress.city
  const cities = await Booking.aggregate([
    {
      $match: {
        user: userObjectId,
        createdAt: { $gte: startDate, $lte: endDate },
        status: { $ne: 'cancelled' },
        'hotelBooking.hotelAddress.city': { $exists: true, $ne: '' }
      }
    },
    {
      $group: {
        _id: '$hotelBooking.hotelAddress.city',
        visits: { $sum: 1 }
      }
    },
    {
      $sort: { visits: -1 }
    },
    {
      $limit: 5
    }
  ]);

  const result = {
    year: yearInt,
    summary: insights[0] || {},
    topDestinations: cities
  };

  return ApiResponse.success(res, result, 'Travel insights retrieved successfully');
});


const testQueries = asyncErrorHandler(async (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    return ApiResponse.error(res, 'Not found', 404);
  }
  const userId = req.user._id || req.user.id;
  
  try {
    console.log('Testing queries for user:', userId, 'Type:', typeof userId);
    
    // Test booking query without populate
    const bookings = await Booking.find({ user: userId }).limit(3).lean();
    console.log('Bookings found:', bookings.length);
    
    // Test payment query without populate
    const payments = await Payment.find({ userId: userId }).limit(3).lean();
    console.log('Payments found:', payments.length);
    
    return res.json({
      success: true,
      userId: userId,
      userIdType: typeof userId,
      bookingsFound: bookings.length,
      paymentsFound: payments.length,
      bookingSample: bookings[0] || null,
      paymentSample: payments[0] || null
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Query test failed'
    });
  }
});

const getPendingPayments = asyncErrorHandler(async (req, res) => {
  const { page = 1, limit = 10 } = req.query;
  const userId = req.user._id || req.user.id;
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));

  try {
    const skip = (pageNum - 1) * limitNum;
    
    const pendingPayments = await Payment.find({
      userId,
      status: 'pending',
      paymentMethod: 'pay_on_site',
      isDeleted: false
    })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limitNum)
    .lean();

    const validBookingIds = pendingPayments
      .map((p) => p.bookingId)
      .filter((id) => id && mongoose.Types.ObjectId.isValid(String(id)));
    if (validBookingIds.length > 0) {
      const bookings = await Booking.find({ _id: { $in: validBookingIds } })
        .select('bookingReference hotelName checkInDate checkOutDate status hotelBooking')
        .lean();
      const bookingMap = new Map(bookings.map((b) => [String(b._id), b]));
      for (const p of pendingPayments) {
        const matched = p.bookingId ? bookingMap.get(String(p.bookingId)) : null;
        if (matched) {
          p.bookingId = matched;
        }
      }
    }

    const total = await Payment.countDocuments({
      userId,
      status: 'pending',
      paymentMethod: 'pay_on_site',
      isDeleted: false
    });

    const result = {
      payments: pendingPayments,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum),
        hasNext: pageNum < Math.ceil(total / limitNum),
        hasPrev: pageNum > 1
      }
    };

    return ApiResponse.success(res, result, 'Pending payments retrieved successfully');

  } catch (error) {
    console.error('❌ Error fetching pending payments:', error);
    return ApiResponse.error(res, 'Failed to fetch pending payments', 500);
  }
});

const exportUserData = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;

  const [userDoc, bookingsList, paymentsList, ticketsList] = await Promise.all([
    User.findById(userId).select('-refreshTokens'),
    Booking.find({ user: userId }).sort({ createdAt: -1 }).lean(),
    Payment.find({ userId }).sort({ createdAt: -1 }).lean(),
    SupportTicket.find({ userId }).sort({ createdAt: -1 }).lean()
  ]);

  if (!userDoc) {
    return ApiResponse.error(res, 'User not found', 404);
  }

  const exportPayload = {
    exportedAt: new Date().toISOString(),
    profile: sanitizeUserProfile(userDoc),
    preferences: userDoc.preferences || {},
    bookings: bookingsList.map(transformBookingData),
    payments: paymentsList.map(transformPaymentData),
    supportTickets: ticketsList
  };

  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="telitrip-account-data-${Date.now()}.json"`);
  return res.status(200).send(JSON.stringify(exportPayload, null, 2));
});

const deleteAccount = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const { password } = req.body || {};

  const user = await User.findById(userId).select('+password');
  if (!user) {
    return ApiResponse.error(res, 'User not found', 404);
  }

  if (user.password && typeof user.password === 'string' && user.password.length > 0) {
    if (!password) {
      return ApiResponse.error(res, 'Password is required to delete your account', 400);
    }
    const isValid = await user.comparePassword(password);
    if (!isValid) {
      return ApiResponse.error(res, 'Incorrect password', 400);
    }
  }

  user.isDeleted = true;
  user.status = 'inactive';
  user.deletedAt = new Date();
  user.deletionReason = 'Customer self-service account deletion';
  await user.save({ validateBeforeSave: false });

  return ApiResponse.success(res, null, 'Account deactivated and scheduled for deletion');
});

module.exports = {
  getDashboardOverview,
  getProfile,
  getPendingPayments,
  updateProfile,
  updatePassword,
  uploadProfilePicture,
  transformBookingData,
  getBookings,
  getBookingDetails,
  createBooking,
  cancelBooking,
  transformPaymentData,
  getPaymentHistory,
  searchHotels,
  getFavoriteHotels,
  addToFavorites,
  removeFromFavorites,
  getPreferences,
  updatePreferences,
  getNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  getMyReviews,
  createReview,
  createSupportTicket,
  getMySupportTickets,
  getMySupportTicketDetails,
  addMySupportTicketResponse,
  updateMySupportTicketStatus,
  getTravelInsights,
  exportUserData,
  deleteAccount,
  testQueries
};