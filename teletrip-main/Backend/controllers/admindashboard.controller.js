const mongoose = require('mongoose');
const userModel = require('../models/user.model');
const bookingModel = require('../models/booking.model');
const Payment = require('../models/payment.model');
const Hotel = require('../models/hotel.model');
const Review = require('../models/review.model');
const SupportTicket = require('../models/supportticket.model');
const Notification = require('../models/notification.model');
const SyncJob = require('../models/syncJob.model');
const ApiResponse = require('../utils/response.util');
const { asyncErrorHandler } = require('../middlewares/errorHandler.middleware');
const notificationService = require('../services/notification.service');
const emailService = require('../services/email.service');
const exportService = require('../services/export.service');
const { escapeRegex, buildSafeSort, pickAllowedFields } = require('../utils/querySanitizer.util');
const { runHotelContentSync, getLatestSyncStatus, getSyncJobs } = require('../services/hotelSync.service');
const {
  STATIC_CONTENT_TYPES,
  runStaticContentSync,
  getLatestStaticSyncStatus,
  getStaticContentCounts
} = require('../services/hotelbeds.staticcontent.service');
const { runReconciliation, fetchHotelbedsBookingDetail } = require('../services/hotelbeds.reconciliation.service');
const SystemSettings = require('../models/systemsetting.model');
const AdminActivity = require('../models/adminactivity.model');
const moment = require('moment');
const { transitionBookingState, canTransitionBooking } = require('../services/stateMachines/bookingStateMachine');
const { transitionPaymentState } = require('../services/stateMachines/paymentStateMachine');
const {
  computeCustomerCancellationBracket,
  computeAutoCancelAt,
  formatPktDateTime
} = require('../utils/bookingRules.util');

const user = userModel; 
const Booking = bookingModel;

const USER_SAFE_PROJECTION = '-password -refreshTokens -passwordResetToken -passwordResetExpires -emailVerificationToken -phoneVerificationCode -twoFactorSecret -twoFactorBackupCodes';
const HOTEL_ALLOWED_FIELDS = [
  'name',
  'description',
  'location',
  'images',
  'amenities',
  'rooms',
  'policies',
  'contactInfo',
  'priceRange',
  'isActive',
  'isFeatured',
  'rating',
  'type'
];

function parseDateRangeFilter(fromVal, toVal) {
  if (!fromVal && !toVal) return { range: null, error: null };
  const range = {};
  if (fromVal) {
    const dt = new Date(fromVal);
    if (Number.isNaN(dt.getTime())) return { range: null, error: 'Invalid start date filter' };
    range.$gte = dt;
  }
  if (toVal) {
    const dt = new Date(toVal);
    if (Number.isNaN(dt.getTime())) return { range: null, error: 'Invalid end date filter' };
    range.$lte = dt;
  }
  return { range, error: null };
}

// ========== ADMIN DASHBOARD OVERVIEW ==========
const getDashboardOverview = asyncErrorHandler(async (req, res) => {
  const { period = '30d' } = req.query;
  
  let startDate, endDate = new Date();
  
  switch (period) {
    case '7d':
      startDate = moment().subtract(7, 'days').toDate();
      break;
    case '30d':
      startDate = moment().subtract(30, 'days').toDate();
      break;
    case '90d':
      startDate = moment().subtract(90, 'days').toDate();
      break;
    case '1y':
      startDate = moment().subtract(1, 'year').toDate();
      break;
    default:
      startDate = moment().subtract(30, 'days').toDate();
  }

  const [
    // ✅ FIXED: User Statistics - Use status: 'active' instead of isActive
    totalUsers,
    newUsers,
    
    // ✅ Booking Statistics - These work correctly
    totalBookings,
    newBookings,
    pendingBookings,
    cancelledBookings,
    completedBookings,
    
    // ✅ FIXED: Revenue Statistics - Include 'failed' status since that's what you have
    totalRevenue,
    newRevenue,
    
    // ✅ Hotel Statistics
    totalHotels,
    activeHotels,
    
    // Pay on Site Statistics
    payOnSiteStatsRaw,
    
    // Support Statistics
    openTickets,
    averageRating,
    topHotels,
    revenueByMonth,
    bookingsByStatus,
    userRegistrations,
    paymentMethods,
    revenueDaily,
    bookingDaily
  ] = await Promise.all([
    // ✅ FIXED: Count all users (no isActive field exists)
    user.countDocuments(),
    user.countDocuments({ 
      createdAt: { 
        $exists: true,
        $gte: startDate 
      } 
    }),
    
    // Booking Statistics
    Booking.countDocuments(),
    Booking.countDocuments({ createdAt: { $gte: startDate } }),
    Booking.countDocuments({ status: 'pending' }),
    Booking.countDocuments({ status: 'cancelled' }),
    Booking.countDocuments({ status: 'completed' }),
    
    // ✅ FIXED: Revenue from ALL payments (including failed ones for total calculation)
    Payment.aggregate([
      { $match: { status: { $in: ['completed', 'refunded', 'partially_refunded'] } } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]),
    Payment.aggregate([
      { $match: { createdAt: { $gte: startDate }, status: { $in: ['completed', 'refunded', 'partially_refunded'] } } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]),
    // Hotel Statistics
    Hotel.countDocuments({ isDeleted: { $ne: true } }),
    Hotel.countDocuments({ isActive: true, isDeleted: { $ne: true } }),
    
    // Pay on Site Statistics
    Payment.aggregate([
      {
        $match: {
          paymentMethod: 'pay_on_site',
          isDeleted: false
        }
      },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalAmount: { $sum: '$amount' }
        }
      }
    ]),
    
    // Support Statistics
    SupportTicket.countDocuments({ status: 'open' }),
    
    // Rating Statistics
    Review.aggregate([
      { $group: { _id: null, avgRating: { $avg: '$rating' } } }
    ]),
    
    // Top Performing Hotels
    Booking.aggregate([
      { $match: { status: { $ne: 'cancelled' } } },
      {
        $group: {
          _id: '$hotelBooking.hotelId',
          bookings: { $sum: 1 },
          revenue: { $sum: { $ifNull: ['$pricing.totalAmount', { $ifNull: ['$totalAmount', 0] }] } }
        }
      },
      { $sort: { revenue: -1 } },
      { $limit: 5 }
    ]),
    
    // Revenue by Month
    Payment.aggregate([
      {
        $match: {
          createdAt: { $gte: moment().subtract(12, 'months').toDate() }
        }
      },
      {
        $group: {
          _id: {
            year: { $year: '$createdAt' },
            month: { $month: '$createdAt' }
          },
          revenue: { $sum: '$amount' },
          count: { $sum: 1 }
        }
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } }
    ]),
    
    // Bookings by Status
    Booking.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    
    // User Registrations - Handle missing createdAt
    user.aggregate([
      {
        $match: {
          createdAt: { 
            $exists: true,
            $gte: moment().subtract(12, 'months').toDate() 
          }
        }
      },
      {
        $group: {
          _id: {
            year: { $year: '$createdAt' },
            month: { $month: '$createdAt' }
          },
          count: { $sum: 1 }
        }
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } }
    ]),
    
    // Payment Methods Distribution (support either paymentMethod or method)
    Payment.aggregate([
      { $group: { _id: { $ifNull: ['$paymentMethod', '$method'] }, count: { $sum: 1 }, amount: { $sum: '$amount' } } }
    ]),
    
    // Revenue daily trends
    Payment.aggregate([
      {
        $match: {
          createdAt: { $gte: startDate },
          status: { $in: ['completed', 'refunded', 'partially_refunded'] }
        }
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          revenue: { $sum: '$amount' },
          count: { $sum: 1 }
        }
      },
      { $sort: { _id: 1 } }
    ]),

    // Booking daily trends
    Booking.aggregate([
      {
        $match: {
          createdAt: { $gte: startDate }
        }
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          bookings: { $sum: 1 },
          cancelled: {
            $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] }
          }
        }
      },
      { $sort: { _id: 1 } }
    ])
  ]);

  const payOnSiteStats = payOnSiteStatsRaw.reduce((acc, stat) => {
  acc[stat._id] = {
    count: stat.count,
    totalAmount: stat.totalAmount
  };
  return acc;
}, {});

  const overview = {
    period,
    stats: {
      users: {
        total: totalUsers,
        new: newUsers,
        growth: totalUsers > 0 ? ((newUsers / totalUsers) * 100).toFixed(2) : 0
      },
      bookings: {
        total: totalBookings,
        new: newBookings,
        pending: pendingBookings,
        completed: completedBookings,
        cancelled: cancelledBookings,
        growth: totalBookings > 0 ? ((newBookings / totalBookings) * 100).toFixed(2) : 0
      },
      revenue: {
        total: totalRevenue[0]?.total || 0,
        new: newRevenue[0]?.total || 0,
        growth: totalRevenue[0]?.total > 0 ? 
          (((newRevenue[0]?.total || 0) / totalRevenue[0].total) * 100).toFixed(2) : 0
      },
      hotels: {
        total: totalHotels,
        active: activeHotels,
        inactive: totalHotels - activeHotels
      },
      support: {
        openTickets,
        avgRating: averageRating[0]?.avgRating || 0
      },
      payOnSite: {
      pending: payOnSiteStats.pending || { count: 0, totalAmount: 0 },
      completed: payOnSiteStats.completed || { count: 0, totalAmount: 0 },
      total: Object.values(payOnSiteStats).reduce((sum, s) => sum + s.count, 0),
      totalAmount: Object.values(payOnSiteStats).reduce((sum, s) => sum + s.totalAmount, 0)
    }
  
    },
    charts: {
      revenueByMonth,
      bookingsByStatus,
      userRegistrations,
      paymentMethods,
      revenueDaily,
      bookingDaily
    },
    topPerformers: {
      hotels: topHotels
    }
  };

  return ApiResponse.success(res, overview, 'Admin dashboard overview retrieved successfully');
});

// ========== USER MANAGEMENT ==========
const getAllUsers = asyncErrorHandler(async (req, res) => {
  const { 
    page = 1, 
    limit = 20, 
    search, 
    status, 
    role, 
    sortBy = 'createdAt', 
    sortOrder = 'desc',
    dateFrom,
    dateTo
  } = req.query;

  const query = req.query.includeDeleted === 'true' ? {} : { isDeleted: { $ne: true } };
  
  // Search functionality (ReDoS-safe)
  if (search && search.trim()) {
    const safeSearch = escapeRegex(search);
    if (safeSearch) {
      query.$or = [
        { 'fullname.firstname': { $regex: safeSearch, $options: 'i' } },
        { 'fullname.lastname': { $regex: safeSearch, $options: 'i' } },
        { email: { $regex: safeSearch, $options: 'i' } },
        { phone: { $regex: safeSearch, $options: 'i' } }
      ];
    }
  }

  // Filters
  if (status && status.trim()) {
    const s = status.trim();
    if (s === 'locked') {
      query.accountLockedUntil = { $gt: new Date() };
    } else if (s === 'unverified') {
      query.isEmailVerified = { $ne: true };
    } else {
      query.status = s;
    }
  }
  if (role && role.trim()) {
    if (role.trim() === 'admin_staff') {
      query.role = { $in: ['admin', 'super_admin', 'content_editor', 'support_agent'] };
    } else {
      query.role = role.trim();
    }
  }
  const { range: dateRange, error: dateError } = parseDateRangeFilter(dateFrom, dateTo);
  if (dateError) {
    return ApiResponse.error(res, dateError, 400);
  }
  if (dateRange) {
    query.createdAt = dateRange;
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const skip = (pageNum - 1) * limitNum;
  const sort = buildSafeSort(
    sortBy,
    sortOrder,
    ['createdAt', 'updatedAt', 'email', 'status', 'role', 'fullname.firstname'],
    'createdAt'
  );

  // Execute queries
  const [users, totalUsers] = await Promise.all([
    userModel
      .find(query)
      .select(USER_SAFE_PROJECTION)
      .sort(sort)
      .skip(skip)
      .limit(limitNum)
      .lean(),
    userModel.countDocuments(query)
  ]);

  const totalPages = Math.ceil(totalUsers / limitNum);

  const result = {
    users,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total: totalUsers,
      pages: totalPages,
      hasNext: pageNum < totalPages,
      hasPrev: pageNum > 1
    }
  };

  return ApiResponse.success(res, result, 'Users retrieved successfully');
});


const getUserDetails = asyncErrorHandler(async (req, res) => {
  const { userId } = req.params;
  const userObjectId = mongoose.Types.ObjectId.isValid(userId)
    ? new mongoose.Types.ObjectId(userId)
    : userId;

  const [targetUser, userStats] = await Promise.all([
    userModel.findById(userId)
      .select(`${USER_SAFE_PROJECTION} +failedLoginAttempts +accountLockedUntil +twoFactorEnabled +lastLoginAt +loginHistory`)
      .populate('preferences.favoriteHotels', 'name location images'),
    
    // Get user statistics
    Promise.all([
      Booking.countDocuments({ user: userId }),
      Booking.countDocuments({ user: userId, status: 'completed' }),
      Payment.aggregate([
        { $match: { userId: userObjectId, status: 'completed' } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ]),
      Review.countDocuments({ userId }),
      SupportTicket.countDocuments({ userId })
    ])
  ]);

  if (!targetUser) {
    return ApiResponse.error(res, 'User not found', 404);
  }

  const [totalBookings, completedBookings, totalSpent, totalReviews, totalTickets] = userStats;
  const targetUserObj = targetUser.toObject ? targetUser.toObject() : { ...targetUser };
  const isLocked = Boolean(targetUserObj.accountLockedUntil && new Date(targetUserObj.accountLockedUntil) > new Date());

  const userWithStats = {
    ...targetUserObj,
    isLocked,
    twoFactorEnabled: Boolean(targetUserObj.twoFactorEnabled),
    failedLoginAttempts: targetUserObj.failedLoginAttempts || 0,
    loginHistory: Array.isArray(targetUserObj.loginHistory) ? targetUserObj.loginHistory.slice(0, 10) : [],
    stats: {
      totalBookings,
      completedBookings,
      totalSpent: totalSpent[0]?.total || 0,
      totalReviews,
      totalTickets
    }
  };

  return ApiResponse.success(res, userWithStats, 'User details retrieved successfully');
});

const updateUserStatus = asyncErrorHandler(async (req, res) => {
  const { userId } = req.params;
  const { isActive, status, reason } = req.body;
  const nextStatus = typeof isActive === 'boolean' ? (isActive ? 'active' : 'inactive') : status;
  const nextIsActive = nextStatus === 'active';

  const existingTarget = await userModel.findById(userId).select('role').lean();
  if (!existingTarget) {
    return ApiResponse.error(res, 'User not found', 404);
  }
  if (existingTarget.role === 'super_admin' && req.user.role !== 'super_admin') {
    return ApiResponse.error(res, 'Only a super admin can change a super admin account status', 403);
  }

  const updateFields = {
    status: nextStatus,
    ...(reason && { statusChangeReason: reason }),
    statusChangedAt: new Date(),
    statusChangedBy: req.user._id || req.user.id
  };

  const targetUser = await userModel.findByIdAndUpdate(
    userId,
    {
      $set: updateFields,
      ...(!nextIsActive ? { $inc: { tokenVersion: 1 } } : {})
    },
    { new: true, runValidators: true }
  ).select(USER_SAFE_PROJECTION);

  // Send notification to user (best-effort)
  try {
    if (!nextIsActive) {
      await notificationService.sendAccountSuspensionNotification(targetUser.email, reason);
    } else {
      await notificationService.sendAccountReactivationNotification(targetUser.email);
    }
  } catch (notifyErr) {
    console.warn('[Admin] Failed to send user status notification:', notifyErr.message);
  }

  return ApiResponse.success(res, targetUser, `User ${nextIsActive ? 'activated' : 'deactivated'} successfully`);
});

const updateUser = asyncErrorHandler(async (req, res) => {
  const { userId } = req.params;
  const actorId = req.user._id || req.user.id;
  const targetUser = await userModel.findById(userId);

  if (!targetUser) {
    return ApiResponse.error(res, 'User not found', 404);
  }

  if (targetUser.role === 'super_admin' && req.user.role !== 'super_admin') {
    return ApiResponse.error(res, 'Only a super admin can modify a super admin account', 403);
  }

  if (targetUser.role === 'super_admin' && req.user.role !== 'super_admin') {
    return ApiResponse.error(res, 'Only a super admin can modify a super admin account', 403);
  }

  const {
    fullname,
    email,
    phone,
    role,
    status,
    isActive,
    isEmailVerified,
    gender,
    dateOfBirth,
    address,
    loyaltyPoints,
    newPassword
  } = req.body;

  if (email && email.trim().toLowerCase() !== targetUser.email) {
    const normalizedEmail = email.trim().toLowerCase();
    const existing = await userModel.findOne({ email: normalizedEmail, _id: { $ne: userId }, isDeleted: { $ne: true } });
    if (existing) {
      return ApiResponse.error(res, 'A user with this email already exists', 400);
    }
    targetUser.email = normalizedEmail;
  }

  if (fullname && typeof fullname === 'object') {
    targetUser.fullname = {
      firstname: fullname.firstname !== undefined ? String(fullname.firstname).trim() : targetUser.fullname?.firstname || '',
      lastname: fullname.lastname !== undefined ? String(fullname.lastname).trim() : targetUser.fullname?.lastname || ''
    };
  }

  if (phone !== undefined) targetUser.phone = String(phone).trim();
  if (gender !== undefined) targetUser.gender = gender;
  if (dateOfBirth !== undefined) targetUser.dateOfBirth = dateOfBirth || null;
  if (loyaltyPoints !== undefined && !Number.isNaN(Number(loyaltyPoints))) {
    targetUser.loyaltyPoints = Math.max(0, Number(loyaltyPoints));
  }

  if (address && typeof address === 'object') {
    targetUser.address = {
      ...(targetUser.address?.toObject ? targetUser.address.toObject() : (targetUser.address || {})),
      ...address
    };
  }

  if (typeof isEmailVerified === 'boolean') {
    targetUser.isEmailVerified = isEmailVerified;
    if (isEmailVerified) {
      targetUser.emailVerificationOtpHash = undefined;
      targetUser.emailVerificationOtpExpires = undefined;
      targetUser.emailVerificationOtpAttempts = 0;
    }
  }

  if (req.body.bookingRestrictions && typeof req.body.bookingRestrictions === 'object') {
    const br = req.body.bookingRestrictions;
    const current = targetUser.bookingRestrictions?.toObject
      ? targetUser.bookingRestrictions.toObject()
      : (targetUser.bookingRestrictions || {});
    targetUser.bookingRestrictions = {
      payOnSiteAllowed: typeof br.payOnSiteAllowed === 'boolean'
        ? br.payOnSiteAllowed
        : (current.payOnSiteAllowed !== false),
      maxUnpaidBookings: (br.maxUnpaidBookings === '' || br.maxUnpaidBookings === null || br.maxUnpaidBookings === undefined)
        ? null
        : Math.max(0, Number(br.maxUnpaidBookings)),
      autoCancelDaysOverride: (br.autoCancelDaysOverride === '' || br.autoCancelDaysOverride === null || br.autoCancelDaysOverride === undefined)
        ? null
        : Math.max(1, Number(br.autoCancelDaysOverride)),
      restrictionNote: br.restrictionNote !== undefined ? String(br.restrictionNote).trim() : (current.restrictionNote || '')
    };
  }

  if (role) {
    if (role === 'super_admin' && req.user.role !== 'super_admin') {
      return ApiResponse.error(res, 'Only a super admin can assign the super_admin role', 403);
    }
    if (String(userId) === String(actorId) && role !== targetUser.role) {
      return ApiResponse.error(res, 'You cannot change your own role', 400);
    }
    targetUser.role = role;
  }

  const nextStatus = typeof isActive === 'boolean' ? (isActive ? 'active' : 'inactive') : status;
  if (nextStatus && ['active', 'inactive'].includes(nextStatus)) {
    if (String(userId) === String(actorId) && nextStatus !== 'active') {
      return ApiResponse.error(res, 'You cannot deactivate your own account', 400);
    }
    targetUser.status = nextStatus;
    targetUser.statusChangedAt = new Date();
    targetUser.statusChangedBy = actorId;
  }

  if (newPassword && typeof newPassword === 'string' && newPassword.trim().length > 0) {
    const trimmed = newPassword.trim();
    if (!/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(trimmed)) {
      return ApiResponse.error(res, 'New password must be at least 8 characters and include a letter and a number', 400);
    }
    targetUser.password = trimmed;
    targetUser.tokenVersion = (targetUser.tokenVersion || 0) + 1;
    targetUser.failedLoginAttempts = 0;
    targetUser.accountLockedUntil = undefined;
  }

  await targetUser.save();
  const safeUser = await userModel.findById(userId).select(USER_SAFE_PROJECTION).lean();
  return ApiResponse.success(res, safeUser, 'User updated successfully');
});

const deleteUser = asyncErrorHandler(async (req, res) => {
  const { userId } = req.params;
  const { reason } = req.body || {};
  const actorId = req.user._id || req.user.id;

  if (String(userId) === String(actorId)) {
    return ApiResponse.error(res, 'You cannot delete your own account', 400);
  }

  const targetUser = await userModel.findById(userId);
  if (!targetUser) {
    return ApiResponse.error(res, 'User not found', 404);
  }

  if (targetUser.role === 'super_admin' && req.user.role !== 'super_admin') {
    return ApiResponse.error(res, 'Only a super admin can delete a super admin account', 403);
  }

  // Check if user has active bookings (Booking schema owner field is `user`)
  const activeBookings = await Booking.countDocuments({ 
    user: userId, 
    status: { $in: ['pending', 'confirmed', 'on_hold'] } 
  });

  if (activeBookings > 0) {
    return ApiResponse.error(res, 'Cannot delete user with active bookings', 400);
  }

  // Soft delete - mark as deleted, inactive, and revoke all sessions
  await userModel.findByIdAndUpdate(userId, {
    $set: {
      status: 'inactive',
      isDeleted: true,
      deletedAt: new Date(),
      deletedBy: actorId,
      deletionReason: reason || 'Admin initiated deletion'
    },
    $inc: { tokenVersion: 1 }
  });

  return ApiResponse.success(res, null, 'User deleted successfully');
});

// ========== BOOKING MANAGEMENT ==========
const getAllBookings = asyncErrorHandler(async (req, res) => {
  const { 
    page = 1, 
    limit = 20, 
    search, 
    status,
    hotelId,
    userId,
    sortBy = 'createdAt', 
    sortOrder = 'desc',
    dateFrom,
    dateTo
  } = req.query;

  const query = {};
  
  // Search functionality (PNR, Hotelbeds ref, HCN, Hotel, Guest)
  if (search && search.trim()) {
    const safeSearch = escapeRegex(search);
    if (safeSearch) {
      query.$or = [
        { bookingReference: { $regex: safeSearch, $options: 'i' } },
        { 'hotelBooking.confirmationNumber': { $regex: safeSearch, $options: 'i' } },
        { 'hotelBooking.reference': { $regex: safeSearch, $options: 'i' } },
        { 'backup.hotelbedsBookingData.booking.reference': { $regex: safeSearch, $options: 'i' } },
        { 'hotelBooking.hotel.name': { $regex: safeSearch, $options: 'i' } },
        { 'hotelBooking.hotelConfirmationNumber': { $regex: safeSearch, $options: 'i' } },
        { 'guestInfo.primaryGuest.firstName': { $regex: safeSearch, $options: 'i' } },
        { 'guestInfo.primaryGuest.lastName': { $regex: safeSearch, $options: 'i' } },
        { 'guestInfo.primaryGuest.email': { $regex: safeSearch, $options: 'i' } },
        { 'holder.name': { $regex: safeSearch, $options: 'i' } },
        { 'holder.surname': { $regex: safeSearch, $options: 'i' } },
        { 'holder.email': { $regex: safeSearch, $options: 'i' } }
      ];
    }
  }

  // Filters
  if (status && status.trim()) {
    const statuses = status.split(',').map(s => s.trim()).filter(Boolean);
    query.status = statuses.length > 1 ? { $in: statuses } : statuses[0];
  }
  if (req.query.payLater === 'true' || req.query.payLater === '1') {
    query.status = { $nin: ['cancelled', 'expired', 'refunded'] };
    query['payment.method'] = 'pay_on_site';
    query['payment.status'] = { $ne: 'completed' };
  }
  if (hotelId && hotelId.trim()) {
    query['hotelBooking.hotelId'] = hotelId;
  }
  if (userId && userId.trim()) {
    query.user = userId;
  }
  const { range: dateRange, error: dateError } = parseDateRangeFilter(dateFrom, dateTo);
  if (dateError) {
    return ApiResponse.error(res, dateError, 400);
  }
  if (dateRange) {
    query.createdAt = dateRange;
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const skip = (pageNum - 1) * limitNum;
  const sort = buildSafeSort(
    sortBy,
    sortOrder,
    ['createdAt', 'updatedAt', 'status', 'bookingReference', 'pricing.totalAmount'],
    'createdAt'
  );

  const now = new Date();
  const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  // ✅ FIXED: Use 'user' instead of 'userId' for populate
  const [bookings, totalBookings, statusAgg, payLaterCount, urgentAutoCancelCount] = await Promise.all([
    Booking
      .find(query)
      .populate('user', 'fullname email isEmailVerified emailVerified bookingRestrictions')  // Changed from 'userId' to 'user'
      .sort(sort)
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Booking.countDocuments(query),
    Booking.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Booking.countDocuments({
      status: { $nin: ['cancelled', 'expired', 'refunded'] },
      'payment.method': 'pay_on_site',
      'payment.status': { $ne: 'completed' }
    }),
    Booking.countDocuments({
      status: { $nin: ['cancelled', 'expired', 'refunded'] },
      'payment.status': { $ne: 'completed' },
      autoCancelAt: { $gt: now, $lte: in24h }
    })
  ]);

  const byStatus = statusAgg.reduce((acc, row) => {
    if (row._id) acc[row._id] = row.count;
    return acc;
  }, {});
  const allCount = statusAgg.reduce((sum, row) => sum + (row.count || 0), 0);
  const counts = {
    all: allCount,
    pay_later: payLaterCount,
    urgent_auto_cancel: urgentAutoCancelCount,
    confirmed: byStatus.confirmed || 0,
    pending: (byStatus.pending || 0) + (byStatus.on_hold || 0) + (byStatus.failed || 0),
    cancellation_requested: byStatus.cancellation_requested || 0,
    cancelled: (byStatus.cancelled || 0) + (byStatus.refund_pending || 0) + (byStatus.refunded || 0),
    completed: (byStatus.completed || 0) + (byStatus.expired || 0)
  };

  // Attach linked pay_on_site payment info in a single batched query
  const bookingIds = bookings.map(b => b._id);
  const payOnSitePayments = bookingIds.length > 0
    ? await Payment.find({
        bookingId: { $in: bookingIds },
        paymentMethod: 'pay_on_site',
        isDeleted: false
      })
        .select('_id bookingId paymentId amount currency status metadata.hotelbedsError metadata.hotelbedsReference metadata.pendingHotelbedsConfirmation createdAt')
        .sort({ createdAt: -1 })
        .lean()
    : [];

  const payOnSiteByBooking = new Map();
  for (const p of payOnSitePayments) {
    const key = String(p.bookingId);
    if (!payOnSiteByBooking.has(key)) {
      payOnSiteByBooking.set(key, p);
    }
  }

  const enrichedBookings = bookings.map(b => ({
    ...b,
    payOnSitePayment: payOnSiteByBooking.get(String(b._id)) || null
  }));

  const totalPages = Math.ceil(totalBookings / limitNum);

  const result = {
    bookings: enrichedBookings,
    counts,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total: totalBookings,
      pages: totalPages,
      hasNext: pageNum < totalPages,
      hasPrev: pageNum > 1
    }
  };

  return ApiResponse.success(res, result, 'Bookings retrieved successfully');
});

const getBookingDetails = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;

  // ✅ FIXED: Use correct field names from your schema
  const booking = await Booking.findById(bookingId)
    .populate('user', 'fullname email phone address')
    .lean();
  
  // Add cancellation policy information
  if (booking && booking.hotelBooking?.rooms?.[0]?.cancellationPolicies) {
    const now = new Date();
    const policies = booking.hotelBooking.rooms[0].cancellationPolicies;
    
    // Find if free cancellation is available
    const freeCancellation = policies.find(policy => {
      const policyDate = new Date(policy.from);
      return now < policyDate && policy.amount === 0;
    });
    
    booking.cancellationInfo = {
      canCancel: booking.status === 'confirmed' || booking.status === 'pending',
      freeCancellation: !!freeCancellation,
      freeCancellationUntil: freeCancellation?.from,
      cancellationFee: freeCancellation ? 0 : (policies[0]?.amount || 0),
      refundAmount: freeCancellation ? booking.pricing?.totalAmount : 
        (booking.pricing?.totalAmount - (policies[0]?.amount || 0))
    };
  }

  if (!booking) {
    return ApiResponse.error(res, 'Booking not found', 404);
  }

  return ApiResponse.success(res, booking, 'Booking details retrieved successfully');
});

const updateBookingStatus = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const { status, notes } = req.body;

  const booking = await Booking.findById(bookingId).populate([
    { path: 'user', select: 'fullname email' }
  ]);

  if (!booking) {
    return ApiResponse.error(res, 'Booking not found', 404);
  }

  // Cancel on Hotelbeds supplier portal FIRST when transitioning to 'cancelled'
  let hbCancelRef = null;
  let hbCancelWarning = null;
  if (status === 'cancelled' && booking.status !== 'cancelled') {
    const { getSupplierReference } = require('../utils/bookingRef.util');
    const hbRef = getSupplierReference(booking);
    if (hbRef && (!booking.bookingType || booking.bookingType === 'hotel')) {
      const { cancelBookingWithHotelbeds } = require('../services/hotelbeds.booking.service');
      booking.backup = booking.backup || {};
      const cancelRes = await cancelBookingWithHotelbeds(hbRef, 'CANCELLATION');
      if (cancelRes?.success) {
        hbCancelRef = cancelRes.cancellationReference;
        booking.backup.hotelbedsCancellationData = cancelRes.cancellationData;
        booking.backup.cancellationReference = hbCancelRef;
        booking.backup.hotelbedsCancellationError = undefined;
      } else {
        const errStr = String(cancelRes?.error || 'Hotelbeds cancellation failed');
        const isAlreadyCancelled = /already\s*cancel|cancelled|not\s*found/i.test(errStr);
        booking.backup.hotelbedsCancellationError = errStr;
        if (!isAlreadyCancelled) {
          await booking.save();
          return ApiResponse.error(
            res,
            `Failed to cancel booking ${hbRef} on Hotelbeds: ${errStr}. Booking status was NOT changed to Cancelled.`,
            502
          );
        }
        hbCancelWarning = errStr;
      }
    }
  }

  // Enforce explicit Finite State Machine
  try {
    await transitionBookingState(booking, status, {
      reason: notes || 'Admin status override',
      actorId: req.user._id || req.user.id,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
      metadata: { notes }
    });
  } catch (err) {
    if (err.status === 409) {
      return ApiResponse.error(res, err.message, 409);
    }
    throw err;
  }

  if (notes) {
    booking.adminNotes = notes;
    await booking.save();
  }

  // Send notification to user if email exists
  const userEmail = booking.user?.email || booking.userId?.email;
  if (userEmail) {
    try {
      await notificationService.sendBookingStatusUpdate(userEmail, booking);
    } catch (notifErr) {
      console.warn('[Notification] Failed to send status email:', notifErr.message);
    }
  }

  if (status === 'cancelled') {
    await Payment.updateMany(
      { bookingId: booking._id, status: { $in: ['pending', 'initiated'] } },
      { status: 'expired', updatedAt: new Date() }
    );
  }

  const msg = status === 'cancelled'
    ? hbCancelRef
      ? `Booking cancelled on Hotelbeds (Cancel Ref: ${hbCancelRef}) and updated in Telitrip.`
      : hbCancelWarning
        ? `Booking marked cancelled locally (Hotelbeds reported: ${hbCancelWarning}).`
        : 'Booking cancelled successfully.'
    : 'Booking status updated successfully';

  return ApiResponse.success(res, booking, msg);
});

const sendBookingHcnEmail = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const hcn = String(req.body?.hcn || '').trim();
  const customMessage = typeof req.body?.customMessage === 'string' ? req.body.customMessage.trim() : '';

  if (!hcn) {
    return ApiResponse.error(res, 'Hotel Confirmation Number (HCN) is required', 400);
  }

  const bookingFilter = mongoose.Types.ObjectId.isValid(bookingId)
    ? { _id: bookingId }
    : { $or: [{ bookingId }, { bookingReference: bookingId }] };

  const booking = await Booking.findOne(bookingFilter).populate([
    { path: 'user', select: 'fullname email phone' }
  ]);

  if (!booking) {
    return ApiResponse.error(res, 'Booking not found', 404);
  }

  const recipientEmail = (
    req.body?.recipientEmail ||
    booking.guestInfo?.primaryGuest?.email ||
    booking.holder?.email ||
    booking.user?.email ||
    ''
  ).trim();

  if (!recipientEmail) {
    return ApiResponse.error(res, 'Customer email address not found for this booking', 400);
  }

  const guestName = booking.guestInfo?.primaryGuest
    ? `${booking.guestInfo.primaryGuest.firstName || ''} ${booking.guestInfo.primaryGuest.lastName || ''}`.trim()
    : (booking.user
      ? `${booking.user.fullname?.firstname || ''} ${booking.user.fullname?.lastname || ''}`.trim()
      : 'Valued Guest');

  const hotelName = booking.hotelBooking?.hotelName ||
    booking.hotelBooking?.hotel?.name ||
    booking.hotelName ||
    'Hotel Reservation';

  const roomName = booking.hotelBooking?.rooms
    ?.map(r => r.roomName || r.name)
    .filter(Boolean)
    .join(', ') || booking.roomType || 'Standard Room';

  const emailResult = await emailService.sendHcnEmail({
    to: recipientEmail,
    guestName: guestName || 'Valued Guest',
    bookingReference: booking.bookingReference || booking.bookingId,
    hotelName,
    checkIn: booking.hotelBooking?.checkIn || booking.checkIn,
    checkOut: booking.hotelBooking?.checkOut || booking.checkOut,
    roomName,
    hcn,
    customMessage
  });

  if (!emailResult?.success) {
    return ApiResponse.error(res, emailResult?.error || 'Failed to send HCN email to client', 502);
  }

  if (!booking.hotelBooking) booking.hotelBooking = {};
  const sentAt = new Date();
  const actorId = req.admin?._id || req.user?._id || null;
  booking.hotelBooking.hotelConfirmationNumber = hcn;
  booking.hotelBooking.hcnSentAt = sentAt;
  booking.hotelBooking.hcnSentBy = actorId;
  if (!Array.isArray(booking.hotelBooking.hcnEmailHistory)) {
    booking.hotelBooking.hcnEmailHistory = [];
  }
  booking.hotelBooking.hcnEmailHistory.push({
    hcn,
    sentTo: recipientEmail,
    subject: `Your Hotel Confirmation Number (HCN) — ${hotelName} (${booking.bookingReference || booking.bookingId})`,
    message: customMessage || 'Standard fast-track check-in message',
    sentAt,
    sentBy: actorId
  });
  await booking.save();

  return ApiResponse.success(res, {
    hcn,
    hcnSentAt: sentAt,
    sentTo: recipientEmail,
    messageId: emailResult.messageId,
    booking
  }, `HCN email sent to ${recipientEmail}`);
});

// ========== HOTEL MANAGEMENT ==========
const getAllHotels = asyncErrorHandler(async (req, res) => {
  const { 
    page = 1, 
    limit = 20, 
    search, 
    status,
    city,
    rating,
    sortBy = 'createdAt', 
    sortOrder = 'desc'
  } = req.query;

  const query = { isDeleted: { $ne: true } };
  
  if (search && search.trim()) {
    const safeSearch = escapeRegex(search);
    if (safeSearch) {
      query.$or = [
        { name: { $regex: safeSearch, $options: 'i' } },
        { 'location.city': { $regex: safeSearch, $options: 'i' } },
        { 'location.area': { $regex: safeSearch, $options: 'i' } }
      ];
    }
  }

  if (status && status.trim()) {
    if (status === 'active') query.isActive = true;
    else if (status === 'inactive') query.isActive = false;
    else query.status = status;
  }
  if (city && city.trim()) {
    const safeCity = escapeRegex(city);
    if (safeCity) query['location.city'] = { $regex: safeCity, $options: 'i' };
  }
  if (rating) query.rating = { $gte: parseInt(rating, 10) };

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const skip = (pageNum - 1) * limitNum;
  const sort = buildSafeSort(
    sortBy,
    sortOrder,
    ['createdAt', 'updatedAt', 'name', 'rating', 'isActive'],
    'createdAt'
  );

  const [hotels, totalHotels] = await Promise.all([
    Hotel
      .find(query)
      .sort(sort)
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Hotel.countDocuments(query)
  ]);

  const totalPages = Math.ceil(totalHotels / limitNum);

  const result = {
    hotels,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total: totalHotels,
      pages: totalPages,
      hasNext: pageNum < totalPages,
      hasPrev: pageNum > 1
    }
  };

  return ApiResponse.success(res, result, 'Hotels retrieved successfully');
});

const getHotelDetails = asyncErrorHandler(async (req, res) => {
  const { hotelId } = req.params;

  const hotelObjectId = mongoose.Types.ObjectId.isValid(hotelId)
    ? new mongoose.Types.ObjectId(hotelId)
    : hotelId;

  const [hotel, hotelStats] = await Promise.all([
    Hotel.findById(hotelId),
    
    // Get hotel statistics - match Booking.hotelBooking.hotelId and Review.hotelId
    Promise.all([
      Booking.countDocuments({ 'hotelBooking.hotelId': String(hotelId) }),
      Booking.countDocuments({ 'hotelBooking.hotelId': String(hotelId), status: 'completed' }),
      Review.countDocuments({ hotelId }),
      Review.aggregate([
        { $match: { hotelId: hotelObjectId } },
        { $group: { _id: null, avgRating: { $avg: '$rating' } } }
      ]),
      Booking.aggregate([
        { $match: { 'hotelBooking.hotelId': String(hotelId), status: 'completed' } },
        { $group: { _id: null, totalRevenue: { $sum: { $ifNull: ['$pricing.totalAmount', { $ifNull: ['$totalAmount', 0] }] } } } }
      ])
    ])
  ]);

  if (!hotel) {
    return ApiResponse.error(res, 'Hotel not found', 404);
  }

  const [totalBookings, completedBookings, totalReviews, avgRating, revenue] = hotelStats;

  const hotelWithStats = {
    ...hotel.toObject(),
    stats: {
      totalBookings,
      completedBookings,
      totalReviews,
      averageRating: avgRating[0]?.avgRating || 0,
      totalRevenue: revenue[0]?.totalRevenue || 0
    }
  };

  return ApiResponse.success(res, hotelWithStats, 'Hotel details retrieved successfully');
});

const createHotel = asyncErrorHandler(async (req, res) => {
  const hotelData = {
    ...pickAllowedFields(req.body, HOTEL_ALLOWED_FIELDS),
    createdBy: req.user._id || req.user.id
  };

  const hotel = new Hotel(hotelData);
  await hotel.save();

  return ApiResponse.success(res, hotel, 'Hotel created successfully', 201);
});

const updateHotel = asyncErrorHandler(async (req, res) => {
  const { hotelId } = req.params;
  const allowedUpdates = pickAllowedFields(req.body, HOTEL_ALLOWED_FIELDS);

  const hotel = await Hotel.findByIdAndUpdate(
    hotelId,
    { 
      ...allowedUpdates,
      updatedBy: req.user._id || req.user.id,
      updatedAt: new Date()
    },
    { new: true, runValidators: true }
  );

  if (!hotel) {
    return ApiResponse.error(res, 'Hotel not found', 404);
  }

  return ApiResponse.success(res, hotel, 'Hotel updated successfully');
});

const updateHotelStatus = asyncErrorHandler(async (req, res) => {
  const { hotelId } = req.params;
  const { isActive, status, reason } = req.body;
  const nextIsActive = typeof isActive === 'boolean' ? isActive : status === 'active';

  const hotel = await Hotel.findByIdAndUpdate(
    hotelId,
    { 
      isActive: nextIsActive,
      ...(reason && { statusChangeReason: reason }),
      statusChangedAt: new Date(),
      statusChangedBy: req.user._id || req.user.id
    },
    { new: true }
  );

  if (!hotel) {
    return ApiResponse.error(res, 'Hotel not found', 404);
  }

  return ApiResponse.success(res, hotel, `Hotel ${nextIsActive ? 'activated' : 'deactivated'} successfully`);
});

// ========== PAYMENT MANAGEMENT ==========
const getAllPayments = asyncErrorHandler(async (req, res) => {
  const { 
    page = 1, 
    limit = 20, 
    status, 
    method, 
    userId,
    search,
    dateFrom, 
    dateTo,
    sortBy = 'createdAt', 
    sortOrder = 'desc'
  } = req.query;

  const query = {};
  
  if (status && status.trim()) query.status = status;
  if (method && method.trim()) query.paymentMethod = method;
  if (userId && userId.trim()) query.userId = userId;

  if (search && search.trim()) {
    const safeSearch = escapeRegex(search);
    if (safeSearch) {
      query.$or = [
        { paymentId: { $regex: safeSearch, $options: 'i' } },
        { orderId: { $regex: safeSearch, $options: 'i' } }
      ];
    }
  }
  
  const { range: dateRange, error: dateError } = parseDateRangeFilter(dateFrom, dateTo);
  if (dateError) {
    return ApiResponse.error(res, dateError, 400);
  }
  if (dateRange) {
    query.createdAt = dateRange;
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
  const skip = (pageNum - 1) * limitNum;
  const sort = buildSafeSort(
    sortBy,
    sortOrder,
    ['createdAt', 'updatedAt', 'amount', 'status', 'paymentMethod'],
    'createdAt'
  );

  const [payments, totalPayments] = await Promise.all([
    Payment
      .find(query)
      .populate('userId', 'fullname email')
      .sort(sort)
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Payment.countDocuments(query)
  ]);

  const totalPages = Math.ceil(totalPayments / limitNum);

  const result = {
    payments,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total: totalPayments,
      pages: totalPages,
      hasNext: pageNum < totalPages,
      hasPrev: pageNum > 1
    }
  };

  return ApiResponse.success(res, result, 'Payments retrieved successfully');
});

const getPaymentDetails = asyncErrorHandler(async (req, res) => {
  const { paymentId } = req.params;

  const payment = await Payment.findById(paymentId).populate([
    { path: 'userId', select: 'fullname email phone' }
  ]);

  if (!payment) {
    return ApiResponse.error(res, 'Payment not found', 404);
  }

  return ApiResponse.success(res, payment, 'Payment details retrieved successfully');
});

const processRefund = asyncErrorHandler(async (req, res) => {
  const { paymentId } = req.params;
  const { amount, reason } = req.body;

  const payment = await Payment.findById(paymentId);
  if (!payment) {
    return ApiResponse.error(res, 'Payment not found', 404);
  }

  if (payment.status !== 'completed') {
    return ApiResponse.error(res, 'Cannot refund incomplete payment', 400);
  }

  // Process refund (integrate with payment gateway)
  const refundAmount = parseFloat(amount) || (payment.amount - (payment.refundedAmount || 0));
  if (isNaN(refundAmount) || refundAmount <= 0) {
    return ApiResponse.error(res, 'Invalid refund amount', 400);
  }
  if (refundAmount > (payment.amount - (payment.refundedAmount || 0))) {
    return ApiResponse.error(res, 'Refund amount exceeds remaining balance', 400);
  }

  payment.refunds = payment.refunds || [];
  payment.refunds.push({
    amount: refundAmount,
    reason,
    processedBy: req.user._id || req.user.id,
    processedAt: new Date(),
    status: 'processed'
  });

  payment.refundedAmount = (payment.refundedAmount || 0) + refundAmount;
  const targetState = payment.refundedAmount >= payment.amount ? 'refunded' : 'partially_refunded';

  await transitionPaymentState(payment, targetState, {
    reason,
    actorId: req.user._id || req.user.id,
    ipAddress: req.ip,
    userAgent: req.get('user-agent'),
    refundAmount
  });

  // Notify customer about processed refund
  setImmediate(() => {
    (async () => {
      const populatedPayment = await Payment.findById(payment._id)
        .populate('userId', 'fullname email')
        .populate('bookingId', 'bookingReference guestInfo');
      const email =
        populatedPayment?.userId?.email ||
        populatedPayment?.billing?.email ||
        populatedPayment?.bookingId?.guestInfo?.primaryGuest?.email;
      if (email) {
        await notificationService.sendRefundConfirmation(email, {
          userName: populatedPayment?.userId?.fullname?.firstname || populatedPayment?.billing?.firstName || 'Customer',
          bookingReference: populatedPayment?.bookingId?.bookingReference || payment.orderId || payment.paymentId,
          paymentId: payment.paymentId,
          refundAmount,
          reason
        });
      }
    })().catch(err => console.warn('⚠️ Refund email warning:', err.message));
  });

  return ApiResponse.success(res, payment, 'Refund processed successfully');
});

// ========== SUPPORT MANAGEMENT ==========
const getAllSupportTickets = asyncErrorHandler(async (req, res) => {
  const { 
    page = 1, 
    limit = 20, 
    status, 
    priority, 
    category,
    assignedTo,
    sortBy = 'createdAt', 
    sortOrder = 'desc'
  } = req.query;

  const query = {};
  
  if (status) query.status = status;
  if (priority) query.priority = priority;
  if (category) query.category = category;
  if (assignedTo) query.assignedTo = assignedTo;

  const options = {
    page: Math.max(1, parseInt(page, 10) || 1),
    limit: Math.min(100, Math.max(1, parseInt(limit, 10) || 20)),
    sort: buildSafeSort(
      sortBy,
      sortOrder,
      ['createdAt', 'updatedAt', 'status', 'priority'],
      'createdAt'
    ),
    populate: [
      { path: 'userId', model: userModel, select: 'fullname email' },
      { path: 'assignedTo', model: userModel, select: 'fullname email' },
      { path: 'bookingId', select: 'bookingReference' }
    ]
  };

  const tickets = await SupportTicket.paginate(query, options);
  
  return ApiResponse.success(res, tickets, 'Support tickets retrieved successfully');
});

const getSupportTicketDetails = asyncErrorHandler(async (req, res) => {
  const { ticketId } = req.params;

  const ticket = await SupportTicket.findById(ticketId).populate([
    { path: 'userId', model: userModel, select: 'fullname email phone' },
    { path: 'assignedTo', model: userModel, select: 'fullname email' },
    { path: 'bookingId', select: 'bookingReference bookingType status hotelBooking pricing payment guestInfo createdAt' },
    { path: 'responses.userId', model: userModel, select: 'fullname email role' }
  ]);

  if (!ticket) {
    return ApiResponse.error(res, 'Support ticket not found', 404);
  }

  return ApiResponse.success(res, ticket, 'Support ticket details retrieved successfully');
});

function sanitizeTicketForCustomer(ticket) {
  const obj = typeof ticket?.toObject === 'function' ? ticket.toObject() : { ...ticket };
  delete obj.internalNotes;
  if (Array.isArray(obj.responses)) {
    obj.responses = obj.responses.filter((r) => !r.isInternal);
  }
  return obj;
}

const updateSupportTicket = asyncErrorHandler(async (req, res) => {
  const { ticketId } = req.params;
  const { status, priority, assignedTo, internalNotes } = req.body;

  const existingTicket = await SupportTicket.findById(ticketId);
  if (!existingTicket) {
    return ApiResponse.error(res, 'Support ticket not found', 404);
  }

  const isNewAssignment = Boolean(
    assignedTo && String(assignedTo) !== String(existingTicket.assignedTo || '')
  );

  const updates = {};
  if (status) updates.status = status;
  if (priority) updates.priority = priority;
  if (assignedTo) updates.assignedTo = assignedTo;
  if (internalNotes) updates.internalNotes = internalNotes;
  
  updates.updatedBy = req.user._id || req.user.id;
  updates.updatedAt = new Date();

  const ticket = await SupportTicket.findByIdAndUpdate(
    ticketId,
    updates,
    { new: true }
  ).populate([
    { path: 'userId', model: userModel, select: 'fullname email' },
    { path: 'assignedTo', model: userModel, select: 'fullname email' }
  ]);

  if (!ticket) {
    return ApiResponse.error(res, 'Support ticket not found', 404);
  }

  // Send notification if assigned to someone (best-effort)
  if (isNewAssignment) {
    try {
      await notificationService.sendTicketAssignmentNotification(ticket);
    } catch (notifyErr) {
      console.warn('[Admin] Failed to send ticket assignment notification:', notifyErr.message);
    }
  }

  try {
    const io = req.app?.get('io');
    if (io) {
      const ownerId = ticket.userId?._id || ticket.userId;
      io.to('admins').emit('support:ticket_updated', {
        ticketId: String(ticket._id),
        ticket: typeof ticket.toObject === 'function' ? ticket.toObject() : ticket,
        status: ticket.status,
        priority: ticket.priority,
        updatedAt: ticket.updatedAt,
        source: 'admin'
      });
      if (ownerId) {
        io.to(`user:${String(ownerId)}`).emit('support:ticket_updated', {
          ticketId: String(ticket._id),
          status: ticket.status,
          priority: ticket.priority,
          updatedAt: ticket.updatedAt,
          source: 'admin'
        });
      }
    }
  } catch (err) {
    console.warn('[Socket] Failed to emit admin support update:', err.message);
  }

  return ApiResponse.success(res, ticket, 'Support ticket updated successfully');
});

const addTicketResponse = asyncErrorHandler(async (req, res) => {
  const { ticketId } = req.params;
  const { message, isInternal = false } = req.body;

  const ticket = await SupportTicket.findById(ticketId);
  if (!ticket) {
    return ApiResponse.error(res, 'Support ticket not found', 404);
  }

  ticket.responses.push({
    userId: req.user._id || req.user.id,
    message,
    isInternal,
    createdAt: new Date()
  });

  if (!isInternal) {
    ticket.lastResponseAt = new Date();
    ticket.lastResponseBy = req.user._id || req.user.id;
  }

  await ticket.save();

  await ticket.populate([
    { path: 'userId', model: userModel, select: 'fullname email' },
    { path: 'responses.userId', model: userModel, select: 'fullname email role' }
  ]);

  // Send notification to user if response is not internal (best-effort)
  if (!isInternal) {
    try {
      await notificationService.sendTicketResponseNotification(ticket);
    } catch (notifyErr) {
      console.warn('[Admin] Failed to send ticket response notification:', notifyErr.message);
    }
  }

  try {
    const io = req.app?.get('io');
    if (io) {
      const ownerId = ticket.userId?._id || ticket.userId;
      io.to('admins').emit('support:ticket_updated', {
        ticketId: String(ticket._id),
        ticket: typeof ticket.toObject === 'function' ? ticket.toObject() : ticket,
        isInternal: Boolean(isInternal),
        source: 'admin'
      });
      if (!isInternal && ownerId) {
        io.to(`user:${String(ownerId)}`).emit('support:ticket_updated', {
          ticketId: String(ticket._id),
          ticket: sanitizeTicketForCustomer(ticket),
          source: 'admin'
        });
      }
    }
  } catch (err) {
    console.warn('[Socket] Failed to emit admin ticket response:', err.message);
  }

  return ApiResponse.success(res, ticket, 'Response added successfully');
});

// ========== ANALYTICS & REPORTS ==========
const getAnalytics = asyncErrorHandler(async (req, res) => {
  const { startDate, endDate, type = 'revenue' } = req.query;
  
  const start = startDate ? new Date(startDate) : moment().subtract(30, 'days').toDate();
  const end = endDate ? new Date(endDate) : new Date();

  let analytics = {};

  switch (type) {
    case 'revenue':
      analytics = await getRevenueAnalytics(start, end);
      break;
    case 'bookings':
      analytics = await getBookingAnalytics(start, end);
      break;
    case 'users':
      analytics = await getUserAnalytics(start, end);
      break;
    case 'hotels':
      analytics = await getHotelAnalytics(start, end);
      break;
    default:
      analytics = await getRevenueAnalytics(start, end);
  }

  return ApiResponse.success(res, analytics, 'Analytics retrieved successfully');
});

// Helper functions for analytics
const getRevenueAnalytics = async (startDate, endDate) => {
  const revenueData = await Payment.aggregate([
    {
      $match: {
        status: 'completed',
        createdAt: { $gte: startDate, $lte: endDate }
      }
    },
    {
      $group: {
        _id: {
          year: { $year: '$createdAt' },
          month: { $month: '$createdAt' },
          day: { $dayOfMonth: '$createdAt' }
        },
        totalRevenue: { $sum: '$amount' },
        transactionCount: { $sum: 1 },
        averageTransaction: { $avg: '$amount' }
      }
    },
    { $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1 } }
  ]);

  return { type: 'revenue', data: revenueData, period: { startDate, endDate } };
};

const getBookingAnalytics = async (startDate, endDate) => {
  const bookingData = await Booking.aggregate([
    {
      $match: {
        createdAt: { $gte: startDate, $lte: endDate }
      }
    },
    {
      $group: {
        _id: {
          year: { $year: '$createdAt' },
          month: { $month: '$createdAt' },
          day: { $dayOfMonth: '$createdAt' }
        },
        totalBookings: { $sum: 1 },
        completedBookings: {
          $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] }
        },
        cancelledBookings: {
          $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] }
        },
        averageValue: { $avg: { $ifNull: ['$pricing.totalAmount', { $ifNull: ['$totalAmount', 0] }] } }
      }
    },
    { $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1 } }
  ]);

  return { type: 'bookings', data: bookingData, period: { startDate, endDate } };
};

const getUserAnalytics = async (startDate, endDate) => {
  const userData = await userModel.aggregate([
    {
      $match: {
        createdAt: { $gte: startDate, $lte: endDate }
      }
    },
    {
      $group: {
        _id: {
          year: { $year: '$createdAt' },
          month: { $month: '$createdAt' },
          day: { $dayOfMonth: '$createdAt' }
        },
        newUsers: { $sum: 1 },
        activeUsers: {
          $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] }
        }
      }
    },
    { $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1 } }
  ]);

  return { type: 'users', data: userData, period: { startDate, endDate } };
};

const getHotelAnalytics = async (startDate, endDate) => {
  const hotelData = await Hotel.aggregate([
    {
      $lookup: {
        from: 'bookings',
        let: { hid: { $toString: '$_id' } },
        pipeline: [
          { $match: { $expr: { $eq: ['$hotelBooking.hotelId', '$$hid'] } } }
        ],
        as: 'bookings'
      }
    },
    {
      $project: {
        name: 1,
        location: 1,
        totalBookings: { $size: '$bookings' },
        completedBookings: {
          $size: {
            $filter: {
              input: '$bookings',
              cond: { $eq: ['$$this.status', 'completed'] }
            }
          }
        },
        totalRevenue: {
          $sum: {
            $map: {
              input: {
                $filter: {
                  input: '$bookings',
                  cond: { $eq: ['$$this.status', 'completed'] }
                }
              },
              as: 'booking',
              in: { $ifNull: ['$$booking.pricing.totalAmount', { $ifNull: ['$$booking.totalAmount', 0] }] }
            }
          }
        }
      }
    },
    { $sort: { totalRevenue: -1 } },
    { $limit: 20 }
  ]);

  return { type: 'hotels', data: hotelData, period: { startDate, endDate } };
};

const exportData = asyncErrorHandler(async (req, res) => {
  const { type, format = 'csv', startDate, endDate } = req.query;
  
  if (!['users', 'bookings', 'payments', 'hotels'].includes(type)) {
    return ApiResponse.error(res, 'Invalid export type', 400);
  }

  try {
    const exportResult = await exportService.exportData(type, format, {
      startDate: startDate ? new Date(startDate) : undefined,
      endDate: endDate ? new Date(endDate) : undefined
    });

    res.setHeader('Content-Type', exportResult.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${exportResult.filename}"`);
    
    return res.send(exportResult.data);
  } catch (error) { 
    return ApiResponse.error(res, 'Export failed', 500);
  }
});

const getPayOnSiteBookings = asyncErrorHandler(async (req, res) => {
  const { 
    page = 1, 
    limit = 20, 
    status,
    search,
    dateFrom, 
    dateTo,
    sortBy = 'createdAt', 
    sortOrder = 'desc'
  } = req.query;

  console.log('📊 Admin fetching Pay on Site bookings');

  try {
    const query = {
      paymentMethod: 'pay_on_site',
      isDeleted: false
    };
    
    if (status) query.status = status;

    if (search && search.trim()) {
      const safeSearch = escapeRegex(search);
      if (safeSearch) {
        query.$or = [
          { paymentId: { $regex: safeSearch, $options: 'i' } },
          { orderId: { $regex: safeSearch, $options: 'i' } }
        ];
      }
    }
    
    const { range: dateRange, error: dateError } = parseDateRangeFilter(dateFrom, dateTo);
    if (dateError) {
      return ApiResponse.error(res, dateError, 400);
    }
    if (dateRange) {
      query.createdAt = dateRange;
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;
    const sort = buildSafeSort(
      sortBy,
      sortOrder,
      ['createdAt', 'updatedAt', 'amount', 'status'],
      'createdAt'
    );

    const [payments, total, stats] = await Promise.all([
      Payment.find(query)
        .populate({
          path: 'userId',
          model: userModel,
          select: 'fullname email phone'
        })
        .populate({
          path: 'bookingId',
          select: 'bookingReference status hotelBooking.confirmationNumber transferBooking.confirmationNumber activityBooking.confirmationNumber'
        })
        .sort(sort)
        .skip(skip)
        .limit(limitNum)
        .lean(),
      
      Payment.countDocuments(query),
      
      Payment.aggregate([
        { $match: { paymentMethod: 'pay_on_site', isDeleted: false } },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            totalAmount: { $sum: '$amount' }
          }
        }
      ])
    ]);

    console.log(`✅ Found ${payments.length} Pay on Site bookings out of ${total} total`);
    console.log('Query used:', JSON.stringify(query));

    return ApiResponse.success(res, {
      payments,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum),
        hasNext: pageNum < Math.ceil(total / limitNum),
        hasPrev: pageNum > 1
      },
      statistics: {
        byStatus: stats.reduce((acc, stat) => {
          acc[stat._id] = {
            count: stat.count,
            totalAmount: stat.totalAmount
          };
          return acc;
        }, {}),
        totalPayments: total
      }
    }, 'Pay on Site bookings retrieved successfully');

  } catch (error) {
    console.error('❌ Error fetching Pay on Site bookings:', error);
    return ApiResponse.error(res, 'Failed to fetch bookings', 500);
  }
});
const markPayOnSiteAsPaid = asyncErrorHandler(async (req, res) => {
  const { paymentId } = req.params;
  const { transactionId, paymentMethod, notes } = req.body;
  const adminId = req.user._id || req.user.id;

  console.log('💰 Admin marking payment as paid:', {
    paymentId,
    adminId: adminId.toString(),
    transactionId
  });

  try {
    const payment = await Payment.findOne({
      _id: paymentId,
      paymentMethod: 'pay_on_site',
      isDeleted: false
    });

    if (!payment) {
      return ApiResponse.error(res, 'Payment not found', 404);
    }

    if (payment.status === 'completed') {
      return ApiResponse.error(res, 'Payment is already marked as paid', 400);
    }

    // Block Pay-on-Site confirmation if the linked booking is cancelled, expired, or refunded
    if (payment.bookingId) {
      const linkedBooking = await Booking.findById(payment.bookingId).select('status bookingReference').lean();
      if (linkedBooking && ['cancelled', 'expired', 'refunded'].includes(linkedBooking.status)) {
        return ApiResponse.error(
          res,
          `Cannot confirm payment: booking ${linkedBooking.bookingReference || ''} is already ${linkedBooking.status}.`,
          400
        );
      }
    }

    // ✅ STEP 1: If there's a pending Hotelbeds booking request, confirm it NOW
    let hotelbedsResult = null;
    let hotelbedsReference = null;
    const hbBookingRequest = payment.metadata?.hotelbedsBookingRequest;
    
    if (hbBookingRequest && payment.metadata?.pendingHotelbedsConfirmation) {
      console.log('🏨 [ADMIN] Confirming Hotelbeds booking for pay-on-site payment...');
      
      const { confirmBookingWithHotelbeds } = require('../services/hotelbeds.booking.service');
      hotelbedsResult = await confirmBookingWithHotelbeds(hbBookingRequest);
      
      if (hotelbedsResult.success) {
        console.log('✅ [ADMIN] Hotelbeds booking confirmed:', hotelbedsResult.hotelbedsReference);
        hotelbedsReference = hotelbedsResult.hotelbedsReference;
        
        // Update payment with Hotelbeds reference
        await payment.updateOne({
          'metadata.hotelbedsReference': hotelbedsReference,
          'metadata.hotelbedsBookingData': hotelbedsResult.hotelbedsData,
          'metadata.pendingHotelbedsConfirmation': false,
          updatedAt: new Date()
        });
        
        // Update booking with Hotelbeds reference and certification data
        if (payment.bookingId) {
          const booking = await Booking.findById(payment.bookingId);
          if (booking) {
            const hbData = hotelbedsResult.hotelbedsData;
            const hbBooking = hbData?.booking;
            const hbHotel = hbBooking?.hotel;
            const hbSupplier = hbHotel?.supplier || hbBooking?.supplier;
            const hbInvoice = hbBooking?.invoiceCompany;
            const bookingCurrency = hbBooking?.currency || 'EUR';
            const hbRooms = hbHotel?.rooms || [];

            // ✅ Fetch hotel phone & paid facilities from Content API
            let hotelContent = null;
            const hbHotelCode = hbHotel?.code || booking.hotelBooking?.hotelCode;
            if (hbHotelCode) {
              try {
                const { getHotelContent } = require('../services/hotelbeds.content.service');
                hotelContent = await getHotelContent(hbHotelCode);
                console.log('📋 [ADMIN-CONTENT] Hotel details fetched for code:', hbHotelCode);
              } catch (contentErr) {
                console.warn('⚠️ [ADMIN-CONTENT] Failed to fetch hotel content:', contentErr.message);
              }
            }

            booking.status = 'confirmed';
            booking.payment = booking.payment || {};
            booking.payment.status = 'completed';
            booking.payment.paidAmount = booking.pricing?.totalAmount ?? payment.amount;
            booking.payment.paymentDate = new Date();
            booking.confirmedAt = booking.confirmedAt || new Date();
            // Preserve customer's PKR retail pricing — NEVER overwrite with Hotelbeds wholesale totalNet
            booking.hotelBooking.confirmationNumber = hbBooking?.reference || null;
            if (hbBooking?.reference) {
              booking.backup = booking.backup || {};
              booking.backup.clientReference = booking.backup.clientReference || booking.bookingReference;
              booking.bookingReference = hbBooking.reference;
            }
            booking.hotelBooking.currency = bookingCurrency;
            booking.hotelBooking.totalNet = hbBooking?.totalNet || null;
            booking.hotelBooking.categoryCode = hbHotel?.categoryCode || booking.hotelBooking?.categoryCode;
            booking.hotelBooking.categoryName = hbHotel?.categoryName || booking.hotelBooking?.categoryName;
            booking.hotelBooking.destinationCode = hbHotel?.destinationCode || booking.hotelBooking?.destinationCode;
            booking.hotelBooking.destinationName = hbHotel?.destinationName || booking.hotelBooking?.destinationName;
            booking.hotelBooking.zoneName = hbHotel?.zoneName || booking.hotelBooking?.zoneName;
            booking.hotelBooking.latitude = hbHotel?.latitude || booking.hotelBooking?.latitude;
            booking.hotelBooking.longitude = hbHotel?.longitude || booking.hotelBooking?.longitude;
            // ✅ Update rooms from Hotelbeds response
            if (hbRooms.length > 0) {
              booking.hotelBooking.rooms = hbRooms.map((hbRoom, idx) => {
                const roomRate = hbRoom.rates?.[0] || {};
                const roomPaxes = hbRoom.paxes || [];
                const roomChildAges = roomPaxes.filter(p => p.type === 'CH').map(p => p.age);
                const originalRoom = booking.hotelBooking.rooms[idx] || {};
                return {
                  roomName: hbRoom.name || originalRoom.roomName || `Room ${idx + 1}`,
                  roomCode: hbRoom.code || null,
                  boardCode: roomRate.boardCode || null,
                  boardName: roomRate.boardName || originalRoom.boardName || 'Room Only',
                  rateComments: roomRate.rateComments || null,
                  adults: roomRate.adults || roomPaxes.filter(p => p.type === 'AD').length || originalRoom.adults || 1,
                  children: roomRate.children || roomPaxes.filter(p => p.type === 'CH').length || originalRoom.children || 0,
                  childAges: roomChildAges.length > 0 ? roomChildAges : originalRoom.childAges || [],
                  netPrice: parseFloat(roomRate.net) || originalRoom.netPrice || 0,
                  sellingPrice: parseFloat(roomRate.net) || originalRoom.sellingPrice || 0,
                  paymentType: roomRate.paymentType || 'AT_HOTEL',
                  cancellationPolicies: roomRate.cancellationPolicies || [],
                  taxes: roomRate.taxes || null,
                  rateClass: roomRate.rateClass || null,
                  paxes: roomPaxes
                };
              });
            }
            // ✅ Update hotel phone from Content API
            if (hotelContent?.phones?.[0]?.phoneNumber) {
              booking.hotelBooking.hotelPhone = hotelContent.phones[0].phoneNumber;
            }
            // ✅ Update paid facilities
            const allPaidFacilities = [
              ...(hotelContent?.paidFacilities || []),
              ...(hotelContent?.roomPaidFacilities || [])
            ];
            if (allPaidFacilities.length > 0) {
              booking.hotelBooking.paidFacilities = allPaidFacilities;
            }
            // ✅ Update accommodation type
            if (hotelContent?.accommodationTypeCode) {
              booking.hotelBooking.accommodationTypeCode = hotelContent.accommodationTypeCode;
            }
            if (hotelContent?.accommodationType) {
              booking.hotelBooking.accommodationType = hotelContent.accommodationType;
            }
            booking.hotelBooking.supplier = hbSupplier ? {
              name: hbSupplier.name,
              vatNumber: hbSupplier.vatNumber
            } : null;
            booking.hotelBooking.invoiceCompany = hbInvoice ? {
              code: hbInvoice.code,
              company: hbInvoice.company,
              registrationNumber: hbInvoice.registrationNumber
            } : null;
            if (hbHotel?.incomingOffice) {
              booking.hotelBooking.incomingOffice = {
                code: hbHotel.incomingOffice.code ?? '',
                name: hbHotel.incomingOffice.name || ''
              };
            }
            booking.autoCancelAt = null;
            booking.backup.hotelbedsBookingData = hbData;
            const collectedRawPolicies = hbRooms.flatMap((r) => r?.rates?.[0]?.cancellationPolicies || []).filter((p) => p && p.from);
            if (collectedRawPolicies.length > 0) {
              booking.rawSupplierCancellationPolicies = collectedRawPolicies;
              if (!booking.manualCancellationOverride?.isOverridden) {
                const totalPkr = Math.round(Number(booking.currencyConversion?.totalPKR || booking.pricing?.totalAmount || payment.amount || 0));
                const bracket = computeCustomerCancellationBracket(
                  collectedRawPolicies,
                  hbRooms?.[0]?.rates?.[0]?.rateClass || '',
                  { totalPkr }
                );
                booking.isFreeCancellation = bracket.isFreeCancellation;
                booking.customerCancellationDeadline = bracket.customerDeadline;
                booking.hotelbedsCancellationDeadline = bracket.supplierDeadline;
                booking.cancellationBracket = bracket.bracketKey;
              }
            }
            await booking.save();
          }
        }
      } else {
        console.error('❌ [ADMIN] Hotelbeds booking failed:', hotelbedsResult.error);
        await payment.updateOne({
          'metadata.hotelbedsError': hotelbedsResult.error || 'Unknown Hotelbeds error',
          updatedAt: new Date()
        });
        if (payment.bookingId) {
          await Booking.findByIdAndUpdate(payment.bookingId, {
            'backup.hotelbedsError': hotelbedsResult.error || 'Unknown Hotelbeds error',
            updatedAt: new Date()
          });
        }
        return ApiResponse.error(res, 
          `Payment was NOT marked as received because Hotelbeds booking failed: ${hotelbedsResult.error}. Please retry or contact Hotelbeds support.`, 
          502
        );
      }
    } else {
      // Handle transfer/activity supplier confirmation instead of silently faking confirmed
      const existingBooking = payment.bookingId ? await Booking.findById(payment.bookingId) : null;
      if (!existingBooking) {
        return ApiResponse.error(res, 'Associated booking not found for this payment.', 404);
      }

      if (existingBooking.bookingType === 'transfer' && !existingBooking.transferBooking?.confirmationNumber) {
        const hotelbedsTransfersService = require('../services/hotelbedsTransfersService');
        const trfResult = await hotelbedsTransfersService.confirmBookingWithHotelbeds(existingBooking, payment);
        if (!trfResult?.success) {
          return ApiResponse.error(
            res,
            `Payment not finalized: Hotelbeds transfer confirmation failed: ${trfResult?.error || 'Unknown error'}. Please retry.`,
            502
          );
        }
        hotelbedsReference = trfResult.hotelbedsReference;
        await payment.updateOne({
          'metadata.hotelbedsReference': hotelbedsReference,
          'metadata.hotelbedsBookingData': trfResult.hotelbedsData,
          'metadata.pendingHotelbedsConfirmation': false,
          updatedAt: new Date()
        });
        await Booking.findByIdAndUpdate(payment.bookingId, {
          status: 'confirmed',
          bookingReference: hotelbedsReference || existingBooking.bookingReference,
          'backup.clientReference': existingBooking.backup?.clientReference || existingBooking.bookingReference,
          'transferBooking.confirmationNumber': hotelbedsReference,
          'backup.hotelbedsBookingData': trfResult.hotelbedsData,
          'payment.status': 'completed',
          'payment.paidAmount': payment.amount,
          'payment.paymentDate': new Date(),
          confirmedAt: new Date(),
          updatedAt: new Date()
        });
      } else if (existingBooking.bookingType === 'activity' && !existingBooking.activityBooking?.confirmationNumber && payment.bookingDetails?.activityBookingRequest) {
        const activitiesService = require('../services/activities.service');
        const actResult = await activitiesService.createBooking(payment.bookingDetails.activityBookingRequest);
        const actSupplierRef = actResult?.booking?.reference || actResult?.reference || null;
        if (!actSupplierRef) {
          return ApiResponse.error(res, 'Activity supplier did not return a confirmation reference.', 502);
        }
        hotelbedsReference = actSupplierRef;
        await payment.updateOne({
          'metadata.hotelbedsReference': hotelbedsReference,
          'metadata.hotelbedsBookingData': actResult,
          'metadata.pendingHotelbedsConfirmation': false,
          updatedAt: new Date()
        });
        await Booking.findByIdAndUpdate(payment.bookingId, {
          status: 'confirmed',
          bookingReference: actSupplierRef,
          'backup.clientReference': existingBooking.backup?.clientReference || existingBooking.bookingReference,
          'activityBooking.confirmationNumber': actSupplierRef,
          'backup.hotelbedsBookingData': actResult,
          'payment.status': 'completed',
          'payment.paidAmount': payment.amount,
          'payment.paymentDate': new Date(),
          confirmedAt: new Date(),
          updatedAt: new Date()
        });
      } else if (existingBooking.bookingType === 'hotel' && !existingBooking.hotelBooking?.confirmationNumber) {
        return ApiResponse.error(
          res,
          'Cannot mark hotel booking as confirmed: Hotelbeds booking request payload is missing. Please confirm manually in Hotelbeds before marking paid.',
          422
        );
      } else {
        await Booking.findByIdAndUpdate(payment.bookingId, {
          status: 'confirmed',
          'payment.status': 'completed',
          'payment.paidAmount': payment.amount,
          'payment.paymentDate': new Date(),
          confirmedAt: new Date(),
          updatedAt: new Date()
        });
      }
    }

    // Update payment status
    await payment.updateOne({
      status: 'completed',
      completedAt: new Date(),
      transactionId: transactionId || `ONSITE_${Date.now()}`,
      'gateway.responseMessage': notes || 'Payment collected on site',
      'gateway.paymentMethod': paymentMethod || 'cash',
      updatedBy: adminId,
      updatedAt: new Date()
    });

    console.log('✅ Payment marked as paid successfully');

    // Send paid confirmation email (hotel voucher summary / transfer / activity)
    try {
      const booking = await Booking.findById(payment.bookingId).populate('user');
      const recipient = booking?.user?.email || booking?.guestInfo?.primaryGuest?.email || payment?.billing?.email;
      if (booking && recipient) {
        if (booking.bookingType === 'transfer') {
          await notificationService.sendTransferConfirmation(recipient, booking);
        } else if (booking.bookingType === 'activity') {
          await notificationService.sendActivityConfirmation(recipient, booking);
        } else {
          await notificationService.sendPaidHotelConfirmation(recipient, booking, payment);
        }
      }
    } catch (emailError) {
      console.warn('⚠️ Failed to send confirmation email:', emailError.message);
    }

    return ApiResponse.success(res, {
      paymentId,
      status: 'completed',
      hotelbedsReference: hotelbedsReference,
      message: hotelbedsReference 
        ? 'Payment marked as paid and Hotelbeds booking confirmed successfully'
        : 'Payment marked as paid successfully'
    }, 'Payment updated successfully');

  } catch (error) {
    console.error('❌ Error marking payment as paid:', error);
    return ApiResponse.error(res, 'Failed to update payment', 500);
  }
});

// ========== EMAIL SETTINGS ==========

/**
 * GET /api/v1/admin/settings/email
 * Fetch all email settings from SystemSettings where category='email'
 */
const getEmailSettings = asyncErrorHandler(async (req, res) => {
  const settings = await SystemSettings.find({ category: 'email' }).lean();
  
  // Convert array of {key, value} docs into a flat object
  const settingsObj = {};
  for (const s of settings) {
    settingsObj[s.key] = s.value;
  }

  return ApiResponse.success(res, settingsObj, 'Email settings retrieved successfully');
});

/**
 * PUT /api/v1/admin/settings/email
 * Update email settings (upsert each key)
 */
const updateEmailSettings = asyncErrorHandler(async (req, res) => {
  const allowedKeys = [
    'email_provider',
    'api_key',
    'smtp_host',
    'smtp_port',
    'smtp_user',
    'smtp_password',
    'sender_name',
    'sender_email',
    'reply_to_email',
    'enable_tls'
  ];
  const updates = req.body;

  const results = [];
  for (const key of allowedKeys) {
    if (updates[key] !== undefined) {
      const result = await SystemSettings.findOneAndUpdate(
        { key, category: 'email' },
        { 
          key, 
          value: updates[key], 
          category: 'email',
          lastModifiedBy: req.user?._id || req.user?.id,
          isActive: true
        },
        { upsert: true, new: true }
      );
      results.push(result);
    }
  }

  // Reload live EmailService transport immediately with updated CMS configuration
  const activeConfig = await emailService.reloadFromCms();

  return ApiResponse.success(res, { updated: results.length, activeConfig }, 'Email settings updated and applied');
});

// ========== HOTEL CONTENT SYNC (Hotelbeds 90% mapping) ==========
const startHotelSync = asyncErrorHandler(async (req, res) => {
  const { batchSize = 100, force = false } = req.body;

  // Check if a sync is already running or can be resumed
  const latest = await getLatestSyncStatus();
  
  if (latest && latest.status === 'running') {
    // Auto-detect stale jobs: if no activity > 15 min, treat as dead
    // Use lastActivityAt if available, fall back to log timestamps
    const fifteenMinAgo = new Date(Date.now() - 15 * 60 * 1000);
    const lastActivity = latest.lastActivityAt 
      ? new Date(latest.lastActivityAt)
      : (latest.logs?.length > 0 
          ? new Date(latest.logs[latest.logs.length - 1].timestamp)
          : latest.startedAt);
    
    const isStale = !lastActivity || lastActivity < fifteenMinAgo;
    
    if (!force && !isStale) {
      return ApiResponse.success(res, {
        jobId: latest._id,
        status: latest.status,
        message: 'A sync job is already running',
        progress: {
          processed: latest.processedItems,
          total: latest.totalItems,
          percentage: latest.totalItems > 0 ? Math.round((latest.processedItems / latest.totalItems) * 100) : 0
        }
      }, 'Sync already in progress');
    }
    
    // Mark stale job as failed
    if (isStale) {
      console.log(`[AdminSync] Detected stale job ${latest._id}. Marking as failed.`);
      await SyncJob.findByIdAndUpdate(latest._id, {
        status: 'failed',
        errorMessage: 'Auto-marked as failed: sync stalled or process restarted',
        logs: [...(latest.logs || []), { message: 'Auto-marked as failed: sync stalled or process restarted', timestamp: new Date() }]
      });
    }
  }

  // Check if there's an incomplete job we can resume (pending or failed with progress)
  let jobToResume = null;
  if (!force && latest && latest.status !== 'completed') {
    const hasProgress = (latest.processedItems || 0) > 0 && (latest.currentFrom || 0) > 1;
    if (hasProgress) {
      jobToResume = latest;
      console.log(`[AdminSync] Resuming existing job ${jobToResume._id} from ${jobToResume.currentFrom}`);
    }
  }

  let job;
  if (jobToResume) {
    // Resume existing job
    job = await SyncJob.findByIdAndUpdate(jobToResume._id, {
      status: 'pending',
      logs: [...(jobToResume.logs || []), { message: 'Resumed by admin', timestamp: new Date() }]
    }, { new: true });
  } else {
    // Create a new sync job
    job = await SyncJob.create({
      jobType: 'hotel_content_full',
      status: 'pending',
      batchSize: parseInt(batchSize) || 100,
      logs: [{ message: 'Job created via admin API' }]
    });
  }

  // Fire and forget — respond immediately, sync runs async
  runHotelContentSync({ jobId: job._id }).catch(err => {
    console.error('[AdminSync] Background sync error:', err.message);
  });

  const isResume = !!jobToResume;
  return ApiResponse.success(res, {
    jobId: job._id,
    status: 'started',
    message: isResume 
      ? `Hotel content sync resumed from ${job.currentFrom || 1}. Check status endpoint for progress.`
      : 'Hotel content sync started in background. Check status endpoint for progress.',
    estimatedTime: isResume ? '~5-10 minutes remaining' : '~15-25 minutes for full portfolio',
    resumed: isResume,
    startingFrom: job.currentFrom || 1
  }, isResume ? 'Hotel sync resumed' : 'Hotel sync started', 202);
});

const resetHotelSync = asyncErrorHandler(async (req, res) => {
  const latest = await getLatestSyncStatus();
  
  if (!latest) {
    return ApiResponse.success(res, { message: 'No sync jobs to reset' }, 'No jobs found');
  }
  
  if (latest.status === 'running') {
    await SyncJob.findByIdAndUpdate(latest._id, {
      status: 'failed',
      errorMessage: 'Manually reset by admin',
      logs: [...(latest.logs || []), { message: 'Manually reset by admin', timestamp: new Date() }]
    });
    return ApiResponse.success(res, { jobId: latest._id, status: 'failed', message: 'Sync job reset successfully' }, 'Sync job reset');
  }
  
  return ApiResponse.success(res, { jobId: latest._id, status: latest.status, message: 'Job was not running, no reset needed' }, 'No reset needed');
});

const getHotelSyncStatus = asyncErrorHandler(async (req, res) => {
  const latest = await getLatestSyncStatus();
  if (!latest) {
    return ApiResponse.success(res, { status: 'none', message: 'No sync jobs found' }, 'Sync status');
  }

  const percentage = latest.totalItems > 0
    ? Math.round((latest.processedItems / latest.totalItems) * 100)
    : 0;

  return ApiResponse.success(res, {
    jobId: latest._id,
    status: latest.status,
    progress: {
      processed: latest.processedItems,
      total: latest.totalItems,
      failed: latest.failedItems,
      percentage,
      currentFrom: latest.currentFrom
    },
    timing: {
      startedAt: latest.startedAt,
      completedAt: latest.completedAt,
      durationMinutes: latest.startedAt && latest.completedAt
        ? Math.round((new Date(latest.completedAt) - new Date(latest.startedAt)) / 60000)
        : null
    },
    recentLogs: latest.logs?.slice(-10) || []
  }, 'Sync status retrieved');
});

const getHotelSyncHistory = asyncErrorHandler(async (req, res) => {
  const safeLimit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const jobs = await getSyncJobs(safeLimit);
  return ApiResponse.success(res, { jobs, count: jobs.length }, 'Sync history retrieved');
});

// ========== STATIC CONTENT SYNC (Hotelbeds recommended: auto-download static data) ==========
const startStaticSync = asyncErrorHandler(async (req, res) => {
  const { types, force = false } = req.body;

  const validTypes = Object.keys(STATIC_CONTENT_TYPES);
  const requested = Array.isArray(types) && types.length
    ? types.filter(t => validTypes.includes(t))
    : validTypes;

  if (!requested.length) {
    return ApiResponse.error(res, `No valid types provided. Valid types: ${validTypes.join(', ')}`, 400);
  }

  // Check if a static sync is already running
  const latest = await getLatestStaticSyncStatus();
  if (latest && latest.status === 'running') {
    const fifteenMinAgo = new Date(Date.now() - 15 * 60 * 1000);
    const lastActivity = latest.lastActivityAt
      ? new Date(latest.lastActivityAt)
      : (latest.logs?.length > 0
          ? new Date(latest.logs[latest.logs.length - 1].timestamp)
          : latest.startedAt);
    const isStale = !lastActivity || lastActivity < fifteenMinAgo;

    if (!force && !isStale) {
      return ApiResponse.success(res, {
        jobId: latest._id,
        status: latest.status,
        message: 'A static content sync job is already running',
        progress: {
          processed: latest.processedItems,
          total: latest.totalItems,
          percentage: latest.totalItems > 0 ? Math.round((latest.processedItems / latest.totalItems) * 100) : 0
        }
      }, 'Static content sync already in progress');
    }

    if (isStale) {
      console.log(`[AdminStaticSync] Detected stale job ${latest._id}. Marking as failed.`);
      await SyncJob.findByIdAndUpdate(latest._id, {
        status: 'failed',
        errorMessage: 'Auto-marked as failed: sync stalled or process restarted',
        logs: [...(latest.logs || []), { message: 'Auto-marked as failed: sync stalled or process restarted', timestamp: new Date() }]
      });
    }
  }

  const job = await SyncJob.create({
    jobType: 'static_content_full',
    status: 'pending',
    batchSize: 1000,
    logs: [{ message: `Static content sync requested via admin API for: ${requested.join(', ')}` }]
  });

  // Fire and forget — respond immediately, sync runs async
  runStaticContentSync({ jobId: job._id, types: requested }).catch(err => {
    console.error('[AdminStaticSync] Background sync error:', err.message);
  });

  return ApiResponse.success(res, {
    jobId: job._id,
    status: 'started',
    types: requested,
    message: 'Static content sync started in background. Check status endpoint for progress.'
  }, 'Static content sync started', 202);
});

const getStaticSyncStatus = asyncErrorHandler(async (req, res) => {
  const latest = await getLatestStaticSyncStatus();
  const counts = await getStaticContentCounts();

  const expected = {};
  for (const key of Object.keys(STATIC_CONTENT_TYPES)) {
    expected[key] = counts[key] || { count: 0, lastSynced: null };
  }

  const progress = latest ? {
    jobId: latest._id,
    status: latest.status,
    processed: latest.processedItems,
    total: latest.totalItems,
    failed: latest.failedItems,
    percentage: latest.totalItems > 0 ? Math.round((latest.processedItems / latest.totalItems) * 100) : 0,
    startedAt: latest.startedAt,
    completedAt: latest.completedAt,
    errorMessage: latest.errorMessage || null,
    recentLogs: latest.logs?.slice(-10) || []
  } : { status: 'none' };

  return ApiResponse.success(res, { progress, counts: expected }, 'Static content status retrieved');
});

// ========== HOTELBEDS RECONCILIATION (Recommended) ==========

const reconcileBookings = asyncErrorHandler(async (req, res) => {
  const { startDate, endDate, filterType = 'CHECKIN' } = req.body;

  const start = startDate ? new Date(startDate) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const end = endDate ? new Date(endDate) : new Date();

  console.log(`[AdminReconcile] Starting reconciliation: ${start.toISOString()} to ${end.toISOString()}`);

  const result = await runReconciliation({ startDate: start, endDate: end, filterType });

  return ApiResponse.success(res, result, 'Reconciliation completed');
});

const getHotelbedsBookingDetail = asyncErrorHandler(async (req, res) => {
  const { reference } = req.params;
  if (!reference) {
    return ApiResponse.error(res, 'Booking reference is required', 400);
  }

  const booking = await fetchHotelbedsBookingDetail(reference);
  return ApiResponse.success(res, booking, 'Hotelbeds booking detail retrieved');
});

// ========== HCN POLLING (Recommended) ==========
const { pollHCNForBookings, getHCNStatusSummary } = require('../services/hotelbeds.hcn.service');

const pollHCN = asyncErrorHandler(async (req, res) => {
  const { maxAgeDays = 30, batchSize = 50 } = req.body;

  console.log(`[AdminHCN] Starting HCN poll: maxAgeDays=${maxAgeDays}, batchSize=${batchSize}`);

  const result = await pollHCNForBookings({ maxAgeDays, batchSize });

  return ApiResponse.success(res, result, 'HCN poll completed');
});

const getHCNSummary = asyncErrorHandler(async (req, res) => {
  const summary = await getHCNStatusSummary();
  return ApiResponse.success(res, summary, 'HCN status summary retrieved');
});


// ========== SYNC SETTINGS (Auto-sync schedule) ==========

const getSyncSettings = asyncErrorHandler(async (req, res) => {
  const settings = await SystemSettings.find({ category: 'general', key: /^sync_/ }).lean();
  const result = {};
  settings.forEach(s => { result[s.key] = s.value; });
  return ApiResponse.success(res, {
    autoSyncEnabled: result.sync_auto_enabled || false,
    autoSyncIntervalDays: result.sync_auto_interval_days || 7,
    lastAutoSyncCheck: result.sync_last_auto_check || null,
    notifyOnComplete: result.sync_notify_on_complete !== false
  }, 'Sync settings retrieved');
});

const updateSyncSettings = asyncErrorHandler(async (req, res) => {
  const { autoSyncEnabled, autoSyncIntervalDays, notifyOnComplete } = req.body;
  const adminId = req.user._id || req.user.id;

  const updates = [
    { key: 'sync_auto_enabled', value: autoSyncEnabled, category: 'general', lastModifiedBy: adminId },
    { key: 'sync_auto_interval_days', value: autoSyncIntervalDays || 7, category: 'general', lastModifiedBy: adminId },
    { key: 'sync_notify_on_complete', value: notifyOnComplete !== false, category: 'general', lastModifiedBy: adminId }
  ];

  for (const u of updates) {
    await SystemSettings.findOneAndUpdate(
      { key: u.key },
      { ...u, isActive: true },
      { upsert: true, new: true }
    );
  }

  return ApiResponse.success(res, { updated: true }, 'Sync settings updated');
});

// ========== AUDIT TRAIL / SYSTEM ACTIVITIES ==========
const getAuditLogs = asyncErrorHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(Math.max(1, parseInt(req.query.limit) || 20), 100);
  const skip = (page - 1) * limit;

  const query = {};
  if (req.query.target && req.query.target !== 'all') {
    query.target = req.query.target;
  }
  if (req.query.actorType && req.query.actorType !== 'all') {
    query.actorType = req.query.actorType;
  }
  if (req.query.outcome && req.query.outcome !== 'all') {
    query.outcome = req.query.outcome;
  }
  if (req.query.requestId) {
    query.requestId = String(req.query.requestId).trim();
  }
  if (req.query.action && req.query.action !== 'all') {
    query.action = req.query.action;
  }
  if (req.query.search) {
    const safeSearch = escapeRegex(req.query.search);
    if (safeSearch) {
      const searchRegex = new RegExp(safeSearch, 'i');
      query.$or = [
        { action: searchRegex },
        { target: searchRegex },
        { actorEmail: searchRegex },
        { requestId: searchRegex },
        { path: searchRegex },
        { 'metadata.reason': searchRegex }
      ];
    }
  }
  const { range: auditDateRange, error: auditDateError } = parseDateRangeFilter(req.query.startDate, req.query.endDate);
  if (auditDateError) {
    return ApiResponse.error(res, auditDateError, 400);
  }
  if (auditDateRange) {
    query.createdAt = auditDateRange;
  }

  const [logs, total] = await Promise.all([
    AdminActivity.find(query)
      .populate({ path: 'admin', model: 'user', select: 'fullname email role' })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    AdminActivity.countDocuments(query)
  ]);

  return ApiResponse.success(res, {
    logs,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1
    }
  }, 'Audit logs retrieved successfully');
});

const csvEscape = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
};

const exportAuditLogsCsv = asyncErrorHandler(async (req, res) => {
  const query = {};
  if (req.query.target && req.query.target !== 'all') query.target = req.query.target;
  if (req.query.actorType && req.query.actorType !== 'all') query.actorType = req.query.actorType;
  if (req.query.outcome && req.query.outcome !== 'all') query.outcome = req.query.outcome;
  if (req.query.requestId) query.requestId = String(req.query.requestId).trim();
  if (req.query.search) {
    const safeSearch = escapeRegex(req.query.search);
    if (safeSearch) {
      const searchRegex = new RegExp(safeSearch, 'i');
      query.$or = [
        { action: searchRegex },
        { target: searchRegex },
        { actorEmail: searchRegex },
        { requestId: searchRegex },
        { path: searchRegex },
        { 'metadata.reason': searchRegex }
      ];
    }
  }
  const { range: auditDateRange, error: auditDateError } = parseDateRangeFilter(req.query.startDate, req.query.endDate);
  if (auditDateError) return ApiResponse.error(res, auditDateError, 400);
  if (auditDateRange) query.createdAt = auditDateRange;

  const logs = await AdminActivity.find(query)
    .populate({ path: 'admin', model: 'user', select: 'fullname email role' })
    .sort({ createdAt: -1 })
    .limit(5000)
    .lean();

  const headers = ['Timestamp', 'ActorType', 'ActorEmail', 'ActorRole', 'Target', 'Action', 'Outcome', 'StatusCode', 'Method', 'Path', 'DurationMs', 'RequestId', 'IP', 'Reason'];
  const rows = [
    headers.join(','),
    ...logs.map((l) =>
      [
        l.createdAt ? new Date(l.createdAt).toISOString() : '',
        l.actorType || (l.admin ? 'admin' : 'system'),
        l.actorEmail || l.admin?.email || '',
        l.actorRole || l.admin?.role || '',
        l.target || '',
        l.action || '',
        l.outcome || 'success',
        l.statusCode ?? '',
        l.method || '',
        l.path || '',
        l.durationMs ?? '',
        l.requestId || '',
        l.ipAddress || '',
        l.metadata?.reason || '',
      ].map(csvEscape).join(',')
    ),
  ];

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="telitrip-audit-logs-${Date.now()}.csv"`);
  return res.send(rows.join('\n'));
});

const updateBookingCancellationOverride = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const {
    customerCancellationDeadline,
    isFreeCancellation,
    syncAutoCancel = true,
    clearOverride = false,
    note = ''
  } = req.body || {};

  const booking = await Booking.findById(bookingId);
  if (!booking) {
    return ApiResponse.error(res, 'Booking not found', 404);
  }

  const totalPkr = Math.round(
    Number(booking.currencyConversion?.totalPKR || booking.pricing?.totalAmount || 0)
  );
  const isUnpaid = !['completed', 'paid'].includes(booking.payment?.status);
  const adminActor = req.user?.email || req.user?.fullname?.firstname || 'admin';
  const now = new Date();

  let finalIsFree = false;
  let finalCustomerDeadline = null;
  let finalBracketKey = 'manual_admin_override';
  let eventTitle = 'Cancellation Deadline Overridden';
  let eventDesc = '';

  if (clearOverride) {
    let userOverrideDays = null;
    try {
      const userDoc = await userModel.findById(booking.user || booking.userId).select('bookingRestrictions').lean();
      const rawOv = userDoc?.bookingRestrictions?.autoCancelDaysOverride;
      if (rawOv !== null && rawOv !== undefined && rawOv !== '' && Number.isFinite(Number(rawOv)) && Number(rawOv) >= 1) {
        userOverrideDays = Number(rawOv);
      }
    } catch { /* ignore */ }

    const rawPolicies = Array.isArray(booking.rawSupplierCancellationPolicies) && booking.rawSupplierCancellationPolicies.length > 0
      ? booking.rawSupplierCancellationPolicies
      : (booking.hotelbedsCancellationDeadline
          ? [{ from: new Date(booking.hotelbedsCancellationDeadline).toISOString(), amount: totalPkr || 1 }]
          : []);

    const bookingBaseMs = booking.bookedAt || booking.createdAt
      ? new Date(booking.bookedAt || booking.createdAt).getTime()
      : now.getTime();
    const bracket = computeCustomerCancellationBracket(rawPolicies, '', {
      nowMs: Number.isFinite(bookingBaseMs) ? bookingBaseMs : now.getTime(),
      userOverrideDaysBeforeSupplier: userOverrideDays,
      totalPkr
    });
    finalIsFree = bracket.isFreeCancellation;
    finalCustomerDeadline = bracket.customerDeadline;
    finalBracketKey = bracket.bracketKey;
    booking.manualCancellationOverride = {
      isOverridden: false,
      overriddenAt: null,
      overriddenBy: null,
      note: ''
    };
    eventTitle = 'Cancellation Override Reset';
    eventDesc = `Reset to automatic bracket (${bracket.bracketLabel})${finalCustomerDeadline ? `: ${formatPktDateTime(finalCustomerDeadline)}` : ' (Non-Refundable)'}.`;
  } else {
    if (isFreeCancellation === false) {
      finalIsFree = false;
      finalCustomerDeadline = null;
      eventDesc = `Admin marked booking Non-Refundable.${note ? ` Note: ${note}` : ''}`;
    } else {
      const parsed = customerCancellationDeadline ? new Date(customerCancellationDeadline) : null;
      if (!parsed || Number.isNaN(parsed.getTime())) {
        return ApiResponse.error(res, 'Please provide a valid cancellation deadline date & time.', 400);
      }
      finalIsFree = true;
      finalCustomerDeadline = parsed;
      eventDesc = `Admin set customer free-cancellation deadline to ${formatPktDateTime(parsed)}.${note ? ` Note: ${note}` : ''}`;
    }
    booking.manualCancellationOverride = {
      isOverridden: true,
      overriddenAt: now,
      overriddenBy: adminActor,
      note: String(note || '').trim()
    };
  }

  booking.isFreeCancellation = finalIsFree;
  booking.customerCancellationDeadline = finalCustomerDeadline;
  booking.cancellationBracket = finalBracketKey;

  const newCustomerPolicies = finalIsFree && finalCustomerDeadline
    ? [{
        from: finalCustomerDeadline,
        amount: totalPkr,
        amountPkr: totalPkr,
        currency: 'PKR',
        isFullPenalty: true
      }]
    : [];

  if (Array.isArray(booking.hotelBooking?.rooms)) {
    booking.hotelBooking.rooms = booking.hotelBooking.rooms.map((rm) => {
      const plain = rm && typeof rm.toObject === 'function' ? rm.toObject() : { ...rm };
      plain.rateClass = finalIsFree ? 'NOR' : 'NRF';
      plain.cancellationPolicies = newCustomerPolicies;
      return plain;
    });
  }

  if (isUnpaid && syncAutoCancel) {
    if (finalCustomerDeadline) {
      const nextAuto = computeAutoCancelAt(finalCustomerDeadline);
      booking.autoCancelAt = nextAuto;
      if (nextAuto.getTime() > now.getTime() + 24 * 60 * 60 * 1000) {
        booking.autoCancelWarningSentAt = undefined;
      }
      if (nextAuto.getTime() > now.getTime() + 2 * 60 * 60 * 1000) {
        booking.autoCancelUrgentWarningSentAt = undefined;
      }
    }
  }

  booking.timeline = Array.isArray(booking.timeline) ? booking.timeline : [];
  booking.timeline.push({
    id: Date.now(),
    event: eventTitle,
    description: eventDesc,
    timestamp: now,
    type: 'admin',
    icon: 'clock'
  });

  await booking.save();

  return ApiResponse.success(res, booking, clearOverride ? 'Cancellation deadline reset to automatic bracket' : 'Cancellation deadline override saved');
});

// Bulk Actions
const bulkActions = require('./bulkActions.controller');

// ========== ADMIN BOOK-ON-BEHALF, QUICK USER & REASSIGN ==========
const quickCreateUser = asyncErrorHandler(async (req, res) => {
  const { firstname, lastname = '', email, phone = '', sendWelcomeEmail = true } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanFirst = String(firstname || '').trim();
  const cleanLast = String(lastname || '').trim();

  if (!cleanEmail || !cleanFirst) {
    return ApiResponse.error(res, 'First name and email are required', 400);
  }

  const existing = await userModel.findOne({ email: cleanEmail }).select('-password');
  if (existing) {
    return res.status(200).json({
      success: true,
      existed: true,
      message: 'Existing customer account found',
      data: existing
    });
  }

  const crypto = require('crypto');
  const tempPassword = crypto.randomBytes(12).toString('base64url');
  const hashedPassword = await userModel.hashPassword(tempPassword);

  const newUser = await userModel.create({
    fullname: { firstname: cleanFirst, lastname: cleanLast },
    email: cleanEmail,
    phone: String(phone || '').trim(),
    password: hashedPassword,
    role: 'user',
    status: 'active',
    isEmailVerified: true
  });

  try {
    await AdminActivity.create({
      adminId: req.user._id || req.user.id,
      action: 'user_quick_created',
      targetType: 'user',
      targetId: newUser._id,
      details: `Quick-created customer account ${cleanEmail} during booking flow`
    });
  } catch { /* non-blocking */ }

  if (sendWelcomeEmail) {
    const baseFrontend = (process.env.FRONTEND_URL || 'https://www.telitrip.com').replace(/\/+$/, '');
    emailService.sendEmail({
      to: cleanEmail,
      subject: 'Your Telitrip Account Has Been Created',
      html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#0f172a">
        <h2 style="margin-bottom:8px">Welcome to Telitrip, ${cleanFirst}!</h2>
        <p>Our concierge team created an account for you so you can view, pay for, and manage your bookings online.</p>
        <p><strong>Email:</strong> ${cleanEmail}<br/><strong>Temporary Password:</strong> <code>${tempPassword}</code></p>
        <p><a href="${baseFrontend}/login" style="display:inline-block;padding:10px 20px;background:#0f172a;color:#fff;text-decoration:none;border-radius:999px;font-weight:bold">Sign In to Your Dashboard</a></p>
        <p style="font-size:12px;color:#64748b">For security, please change your password after signing in.</p>
      </div>`
    }).catch((err) => console.warn('[QuickCreateUser] Welcome email warning:', err.message));
  }

  const safeUser = newUser.toObject();
  delete safeUser.password;
  return res.status(201).json({
    success: true,
    existed: false,
    message: 'Customer account created successfully',
    data: safeUser
  });
});

const createManualBooking = asyncErrorHandler(async (req, res) => {
  const {
    userId,
    bookingType = 'hotel',
    hotelName,
    destination = '',
    roomName = 'Standard Room',
    boardName = 'Room Only',
    checkIn,
    checkOut,
    adults = 2,
    children = 0,
    infants = 0,
    roomsCount = 1,
    totalAmountPKR,
    paymentStatus = 'unpaid',
    paymentMethod = 'pay_on_site',
    supplierReference = '',
    hotelConfirmationNumber = '',
    cancellationDeadline = '',
    isFreeCancellation = false,
    specialRequests = '',
    guestInfo = {},
    sendEmail = true,
    // Activity-specific fields
    activityDate,
    modalityName = '',
    // Transfer-specific fields
    pickupLocation = '',
    dropoffLocation = '',
    pickupDate,
    pickupTime = '10:00',
    vehicleName = '',
    transferType = 'PRIVATE'
  } = req.body || {};

  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
    return ApiResponse.error(res, 'Valid target customer userId is required', 400);
  }
  const targetUser = await userModel.findById(userId);
  if (!targetUser) {
    return ApiResponse.error(res, 'Target customer account not found', 404);
  }
  const normalizedType = ['hotel', 'transfer', 'activity', 'flight', 'package'].includes(bookingType)
    ? bookingType
    : 'hotel';
  const cleanTitle = String(hotelName || vehicleName || '').trim();
  const parsedAmount = Math.round(parseFloat(totalAmountPKR || 0));
  if (!cleanTitle || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return ApiResponse.error(res, 'Service/Hotel name and positive PKR amount are required', 400);
  }

  const refPrefix = normalizedType === 'activity' ? 'TT-ACT' : normalizedType === 'transfer' ? 'TT-TRF' : 'TT-MNL';
  const ref = String(supplierReference || '').trim() || `${refPrefix}-${Date.now().toString().slice(-6)}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;

  const primaryFirst = guestInfo.firstName || targetUser.fullname?.firstname || 'Guest';
  const primaryLast = guestInfo.lastName || targetUser.fullname?.lastname || '';
  const primaryEmail = guestInfo.email || targetUser.email;
  const primaryPhone = guestInfo.phone || targetUser.phone || '';
  const adultsNum = Math.max(1, parseInt(adults, 10) || 1);
  const childrenNum = Math.max(0, parseInt(children, 10) || 0);
  const infantsNum = Math.max(0, parseInt(infants, 10) || 0);
  const isPaid = paymentStatus === 'paid';

  let departureDate = checkIn ? new Date(checkIn) : new Date();
  let returnDate = checkOut ? new Date(checkOut) : new Date(departureDate.getTime() + 86400000);
  let duration = Math.max(1, Math.ceil((returnDate - departureDate) / (1000 * 60 * 60 * 24)));

  const typePayload = {};
  if (normalizedType === 'activity') {
    const actDate = activityDate ? new Date(activityDate) : departureDate;
    departureDate = actDate;
    returnDate = actDate;
    duration = 1;
    const paxes = [];
    for (let i = 0; i < adultsNum; i++) {
      paxes.push({ type: 'ADULT', name: i === 0 ? primaryFirst : `Adult ${i + 1}`, surname: i === 0 ? primaryLast : 'Guest', age: 30 });
    }
    for (let i = 0; i < childrenNum; i++) {
      paxes.push({ type: 'CHILD', name: `Child ${i + 1}`, surname: primaryLast || 'Guest', age: 8 });
    }
    typePayload.activityBooking = {
      activityName: cleanTitle,
      modalityName: String(modalityName || roomName || 'Standard Ticket').trim(),
      destination,
      fromDate: actDate,
      toDate: actDate,
      paxes,
      confirmationNumber: String(supplierReference || '').trim() || null,
      currency: 'PKR',
      totalAmount: parsedAmount
    };
  } else if (normalizedType === 'transfer') {
    const pDate = pickupDate ? new Date(pickupDate) : departureDate;
    departureDate = pDate;
    returnDate = pDate;
    duration = 1;
    typePayload.transferBooking = {
      holder: {
        name: primaryFirst,
        surname: primaryLast,
        email: primaryEmail,
        phone: primaryPhone
      },
      transfers: [{
        transferType: String(transferType || 'PRIVATE').toUpperCase(),
        vehicle: String(vehicleName || cleanTitle).trim(),
        pickupDate: pDate,
        pickupTime: String(pickupTime || '10:00').trim(),
        pickupLocation: { description: String(pickupLocation || destination || '').trim() },
        dropoffLocation: { description: String(dropoffLocation || '').trim() }
      }],
      clientReference: ref,
      confirmationNumber: String(supplierReference || '').trim() || null
    };
  } else {
    typePayload.hotelBooking = {
      hotelName: cleanTitle,
      destinationName: destination,
      checkIn: departureDate,
      checkOut: returnDate,
      nights: duration,
      confirmationNumber: String(supplierReference || '').trim() || null,
      hotelConfirmationNumber: String(hotelConfirmationNumber || '').trim() || null,
      currency: 'PKR',
      remark: specialRequests || null,
      hotelAddress: { city: destination, fullAddress: destination },
      rooms: Array.from({ length: Math.max(1, parseInt(roomsCount, 10) || 1) }).map((_, idx) => ({
        roomName: roomName || `Room ${idx + 1}`,
        boardName: boardName || 'Room Only',
        adults: adultsNum,
        children: childrenNum,
        sellingPrice: Math.round(parsedAmount / Math.max(1, parseInt(roomsCount, 10) || 1)),
        netPrice: Math.round(parsedAmount / Math.max(1, parseInt(roomsCount, 10) || 1)),
        paymentType: isPaid ? 'AT_WEB' : 'AT_HOTEL',
        rateClass: isFreeCancellation ? 'NOR' : 'NRF'
      }))
    };
  }

  const booking = await bookingModel.create({
    user: targetUser._id,
    createdByAdmin: req.user._id || req.user.id,
    assignedByAdmin: req.user._id || req.user.id,
    bookingSource: 'admin_manual',
    bookingType: normalizedType,
    bookingReference: ref,
    status: isPaid ? 'confirmed' : 'pending',
    confirmedAt: isPaid ? new Date() : undefined,
    isFreeCancellation: Boolean(isFreeCancellation),
    customerCancellationDeadline: cancellationDeadline ? new Date(cancellationDeadline) : undefined,
    pricing: {
      basePrice: parsedAmount,
      totalAmount: parsedAmount,
      currency: 'PKR',
      taxes: 0,
      fees: 0,
      discounts: 0
    },
    currencyConversion: {
      originalAmount: parsedAmount,
      originalCurrency: 'PKR',
      fromCurrency: 'PKR',
      totalPKR: parsedAmount,
      conversionDate: new Date()
    },
    ...typePayload,
    guestInfo: {
      primaryGuest: {
        firstName: primaryFirst,
        lastName: primaryLast,
        email: primaryEmail,
        phone: primaryPhone
      },
      totalGuests: {
        adults: adultsNum,
        children: childrenNum,
        infants: infantsNum
      },
      specialRequests: specialRequests || undefined
    },
    payment: {
      method: paymentMethod || 'pay_on_site',
      status: isPaid ? 'completed' : 'pending',
      paidAmount: isPaid ? parsedAmount : 0,
      ...(isPaid ? { paidAt: new Date() } : {})
    },
    travelDates: {
      departureDate,
      returnDate,
      duration
    },
    source: { platform: 'admin' }
  });

  try {
    await AdminActivity.create({
      adminId: req.user._id || req.user.id,
      action: 'booking_created_manual',
      targetType: 'booking',
      targetId: booking._id,
      details: `Created manual ${normalizedType} booking ${booking.bookingReference} (${cleanTitle}) for ${targetUser.email} — PKR ${parsedAmount.toLocaleString()} (${isPaid ? 'paid' : 'unpaid'})`
    });
  } catch { /* non-blocking */ }

  if (sendEmail) {
    const baseFrontend = (process.env.FRONTEND_URL || 'https://www.telitrip.com').replace(/\/+$/, '');
    const actionUrl = isPaid ? `${baseFrontend}/account` : `${baseFrontend}/checkout?bookingId=${booking._id}`;
    const actionLabel = isPaid ? 'View Booking & Voucher' : 'Complete Payment Now';
    emailService.sendEmail({
      to: targetUser.email,
      subject: isPaid
        ? `Booking Confirmed: ${booking.bookingReference} — ${cleanTitle}`
        : `Booking Reserved: ${booking.bookingReference} — Payment Pending`,
      html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#0f172a">
        <h2 style="margin-bottom:8px">${isPaid ? 'Your Booking Is Confirmed' : 'Your Booking Has Been Reserved'}</h2>
        <p>Hi ${primaryFirst}, our Telitrip team has added a ${normalizedType} booking to your account:</p>
        <p><strong>Reference:</strong> ${booking.bookingReference}<br/>
        <strong>Property / Service:</strong> ${cleanTitle}<br/>
        <strong>Total Amount:</strong> PKR ${parsedAmount.toLocaleString()}<br/>
        <strong>Status:</strong> ${isPaid ? 'Confirmed & Paid' : 'Pending Payment'}</p>
        <p><a href="${actionUrl}" style="display:inline-block;padding:10px 20px;background:#2563eb;color:#fff;text-decoration:none;border-radius:999px;font-weight:bold">${actionLabel}</a></p>
      </div>`
    }).catch((err) => console.warn('[ManualBooking] Customer email warning:', err.message));
  }

  return ApiResponse.success(res, booking, 'Manual booking created and assigned to customer', 201);
});

const assignBookingToUser = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const { userId, sendEmail = true, note = '' } = req.body || {};

  if (!mongoose.Types.ObjectId.isValid(bookingId) || !mongoose.Types.ObjectId.isValid(userId)) {
    return ApiResponse.error(res, 'Valid bookingId and userId are required', 400);
  }

  const adminId = req.user._id || req.user.id;
  const booking = await bookingModel.findById(bookingId);
  if (!booking) return ApiResponse.error(res, 'Booking not found', 404);

  const [prevUser, targetUser, adminUser] = await Promise.all([
    booking.user ? userModel.findById(booking.user).select('fullname email').lean() : Promise.resolve(null),
    userModel.findById(userId),
    adminId && mongoose.Types.ObjectId.isValid(adminId)
      ? userModel.findById(adminId).select('fullname email').lean()
      : Promise.resolve(null)
  ]);

  if (!targetUser) return ApiResponse.error(res, 'Target user not found', 404);

  const formatUserName = (u, fallback = 'Customer') => {
    const full = `${u?.fullname?.firstname || ''} ${u?.fullname?.lastname || ''}`.trim();
    return full || u?.email || fallback;
  };

  const fromName = formatUserName(prevUser, 'Previous Owner');
  const fromEmail = prevUser?.email || '';
  const toName = formatUserName(targetUser, 'Customer');
  const toEmail = targetUser.email || '';
  const adminName = formatUserName(adminUser, req.user?.email || 'Admin');
  const adminEmail = adminUser?.email || req.user?.email || '';
  const cleanNote = String(note || '').trim();
  const transferredAt = new Date();

  const transferEntry = {
    fromUser: booking.user || null,
    fromUserEmail: fromEmail,
    fromUserName: fromName,
    toUser: targetUser._id,
    toUserEmail: toEmail,
    toUserName: toName,
    transferredBy: adminId || null,
    transferredByEmail: adminEmail,
    transferredByName: adminName,
    note: cleanNote,
    notifiedCustomer: Boolean(sendEmail),
    transferredAt
  };

  booking.user = targetUser._id;
  booking.assignedByAdmin = adminId;
  booking.transferHistory = Array.isArray(booking.transferHistory) ? booking.transferHistory : [];
  booking.transferHistory.push(transferEntry);
  booking.timeline = Array.isArray(booking.timeline) ? booking.timeline : [];
  booking.timeline.push({
    id: Date.now(),
    event: 'Booking Transferred',
    description: `Transferred from ${fromEmail || fromName} to ${toEmail || toName} by ${adminName}${cleanNote ? ` — Note: ${cleanNote}` : ''}`,
    timestamp: transferredAt,
    type: 'admin',
    icon: 'repeat'
  });
  await booking.save();

  // Keep linked payments aligned with reassigned user
  await Payment.updateMany({ bookingId: booking._id }, { $set: { userId: targetUser._id } }).catch(() => {});

  const serviceLabel =
    booking.bookingType === 'activity'
      ? (booking.activityBooking?.activityName || 'Activity Booking')
      : booking.bookingType === 'transfer'
        ? (booking.transferBooking?.transfers?.[0]?.vehicle || 'Transfer Booking')
        : (booking.hotelBooking?.hotelName || 'Your Telitrip Booking');

  try {
    await AdminActivity.create({
      adminId,
      action: 'booking_reassigned',
      targetType: 'booking',
      targetId: booking._id,
      details: `Reassigned ${booking.bookingType || 'hotel'} booking ${booking.bookingReference} (${serviceLabel}) from ${fromEmail || booking.user} to ${toEmail}${cleanNote ? ` — ${cleanNote}` : ''}`
    });
  } catch { /* non-blocking */ }

  if (sendEmail) {
    const baseFrontend = (process.env.FRONTEND_URL || 'https://www.telitrip.com').replace(/\/+$/, '');
    emailService.sendEmail({
      to: targetUser.email,
      subject: `Booking Linked to Your Account: ${booking.bookingReference}`,
      html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#0f172a">
        <h2 style="margin-bottom:8px">Booking Assigned to Your Dashboard</h2>
        <p>Hi ${targetUser.fullname?.firstname || 'Customer'}, booking <strong>${booking.bookingReference}</strong> (${serviceLabel}) has been linked to your Telitrip account.</p>
        ${cleanNote ? `<p><strong>Note:</strong> ${cleanNote}</p>` : ''}
        <p><a href="${baseFrontend}/account" style="display:inline-block;padding:10px 20px;background:#0f172a;color:#fff;text-decoration:none;border-radius:999px;font-weight:bold">Open My Bookings</a></p>
      </div>`
    }).catch((err) => console.warn('[AssignBooking] Customer email warning:', err.message));
  }

  const populatedBooking = await bookingModel
    .findById(booking._id)
    .populate('user', 'fullname email phone isEmailVerified bookingRestrictions');

  return ApiResponse.success(res, populatedBooking || booking, `Booking assigned to ${targetUser.email}`);
});

module.exports = {
  getDashboardOverview,
  getAllUsers,
  getUserDetails,
  updateUser,
  updateUserStatus,
  deleteUser,
  getAllBookings,
  getBookingDetails,
  updateBookingStatus,
  updateBookingCancellationOverride,
  sendBookingHcnEmail,
  getAllHotels,
  getHotelDetails,
  createHotel,
  updateHotel,
  updateHotelStatus,
  getAllPayments,
  getPaymentDetails,
  processRefund,
  getAllSupportTickets,
  getSupportTicketDetails,
  updateSupportTicket,
  addTicketResponse,
  quickCreateUser,
  createManualBooking,
  assignBookingToUser,
  getAnalytics,
  exportData,
  getPayOnSiteBookings,
  markPayOnSiteAsPaid,
  bulkUpdateUsers: bulkActions.bulkUpdateUsers,
  bulkUpdateBookings: bulkActions.bulkUpdateBookings,
  bulkUpdateHotels: bulkActions.bulkUpdateHotels,
  bulkUpdateTickets: bulkActions.bulkUpdateTickets,
  bulkExport: bulkActions.bulkExport,
  bulkEmail: bulkActions.bulkEmail,
  getEmailSettings,
  updateEmailSettings,
  startHotelSync,
  resetHotelSync,
  getHotelSyncStatus,
  getHotelSyncHistory,
  startStaticSync,
  getStaticSyncStatus,
  reconcileBookings,
  getHotelbedsBookingDetail,
  pollHCN,
  getHCNSummary,
  getSyncSettings,
  updateSyncSettings,
  getAuditLogs,
  exportAuditLogsCsv
};
