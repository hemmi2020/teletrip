const mongoose = require('mongoose');
const userModel = require('../models/user.model.js');
const bookingModel = require('../models/booking.model.js');
const paymentModel = require('../models/payment.model.js');
const userService = require('../services/user.service.js');
const { validationResult } = require('express-validator');
const blacklistTokenModel = require('../models/blacklistToken.model');
const ApiResponse = require('../utils/response.util');
const DateUtil = require('../utils/date.util');
const crypto = require('crypto');
const emailService = require('../services/email.service');
const { asyncErrorHandler } = require('../middlewares/errorHandler.middleware');
const { isSensitiveKey } = require('../utils/querySanitizer.util');

const VALID_BOOKING_STATUSES = ['pending', 'confirmed', 'cancelled', 'completed', 'refunded', 'expired', 'on_hold'];

function formatValidationErrors(errors) {
  return errors.array().map((error) => {
    const field = error.path || error.param;
    return {
      field,
      message: error.msg,
      value: isSensitiveKey(field) ? '[REDACTED]' : error.value
    };
  });
}

function getCookieClearOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax'
  };
}

async function blacklistRequestTokens(req) {
  const bearer = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.split(' ')[1]
    : null;
  const tokens = Array.from(
    new Set([req.cookies?.token, req.cookies?.adminToken, bearer].filter((t) => typeof t === 'string' && t.length > 0))
  );

  for (const token of tokens) {
    try {
      await blacklistTokenModel.create({ token });
    } catch (err) {
      if (err?.code !== 11000) {
        throw err;
      }
    }
  }
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+?[\d\s\-()]{7,20}$/;

function normalizePhoneDigits(phone) {
  return String(phone || '').replace(/[\s\-()]/g, '');
}

async function findUserByPhone(phone, excludeUserId = null) {
  const trimmed = String(phone || '').trim();
  const normalized = normalizePhoneDigits(trimmed);
  if (!trimmed) return null;
  const query = {
    $or: [
      { phone: trimmed },
      ...(normalized && normalized !== trimmed ? [{ phone: normalized }] : [])
    ]
  };
  if (excludeUserId) {
    query._id = { $ne: excludeUserId };
  }
  const exact = await userModel.findOne(query);
  if (exact) return exact;
  if (!normalized) return null;
  const candidates = await userModel.find({
    phone: { $exists: true, $ne: '' },
    ...(excludeUserId ? { _id: { $ne: excludeUserId } } : {})
  }).select('_id phone');
  return candidates.find((u) => normalizePhoneDigits(u.phone) === normalized) || null;
}

module.exports.registerUser = asyncErrorHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return ApiResponse.badRequest(res, 'Validation failed', formatValidationErrors(errors));
  }

  const { fullname, email, password, phone } = req.body;
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!EMAIL_REGEX.test(normalizedEmail)) {
    return ApiResponse.badRequest(res, 'Please enter a valid email address.');
  }

  const isUserAlreadyExist = await userModel.findOne({ email: normalizedEmail });
  if (isUserAlreadyExist) {
    return ApiResponse.badRequest(res, 'Email already registered. Please login instead.');
  }

  let trimmedPhone;
  if (phone !== undefined && phone !== null && String(phone).trim() !== '') {
    trimmedPhone = String(phone).trim();
    if (!PHONE_REGEX.test(trimmedPhone)) {
      return ApiResponse.badRequest(res, 'Please enter a valid phone number.');
    }
    const existingPhoneUser = await findUserByPhone(trimmedPhone);
    if (existingPhoneUser) {
      return ApiResponse.badRequest(res, 'Phone number is already registered with another account.');
    }
  }

  const user = await userService.createUser({
    firstname: fullname.firstname,
    lastname: fullname.lastname,
    email: normalizedEmail,
    password,
    ...(trimmedPhone ? { phone: trimmedPhone } : {})
  });

  const token = user.generateAuthToken();

  try {
    await emailService.sendWelcomeEmail(user);
  } catch (emailError) {
    console.error('Welcome email failed:', emailError.message);
  }

  try {
    const pushService = require('../services/push.service');
    const { isNotificationEnabled } = require('../utils/notificationSettings.util');
    if (await isNotificationEnabled('admin', 'newUserSignup', 'push')) {
      pushService.sendToAdmins({
        title: 'New Customer Registered',
        body: `${fullname.firstname} ${fullname.lastname || ''} (${normalizedEmail}) joined Telitrip.`.trim(),
        url: `/admin/dashboard?tab=users&userId=${user._id}`,
        tag: `admin-new-user-${user._id}`,
      }).catch(() => {});
    }
  } catch {
    // Non-fatal
  }

  return ApiResponse.created(res, { token, user }, 'User registered successfully');
});

module.exports.loginUser = asyncErrorHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return ApiResponse.badRequest(res, 'Validation failed', formatValidationErrors(errors));
  }

  const { email, password } = req.body;
  const normalizedEmail = String(email).trim().toLowerCase();

  const user = await userModel.findOne({ email: normalizedEmail }).select('+password');

  if (!user) {
    return ApiResponse.unauthorized(res, 'Invalid email or password');
  }

  if (user.isDeleted || (user.status && user.status !== 'active')) {
    return ApiResponse.forbidden(res, 'Account is not active');
  }

  if (user.isLocked) {
    return ApiResponse.error(res, 'Account is temporarily locked due to failed login attempts', 423);
  }

  if (!user.password || typeof user.password !== 'string') {
    return ApiResponse.unauthorized(res, 'Invalid email or password');
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    if (typeof user.incrementFailedLogins === 'function') {
      await user.incrementFailedLogins();
    }
    return ApiResponse.unauthorized(res, 'Invalid email or password');
  }

  if ((user.failedLoginAttempts > 0 || user.accountLockedUntil) && typeof user.resetFailedLogins === 'function') {
    await user.resetFailedLogins();
  }

  const token = user.generateAuthToken();
  const cookieOptions = {
    ...getCookieClearOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000
  };
  res.cookie('token', token, cookieOptions);
  if (['admin', 'super_admin'].includes(user.role)) {
    res.cookie('adminToken', token, cookieOptions);
  }

  const userResponse = user.toJSON ? user.toJSON() : { ...user };
  delete userResponse.password;

  const responseData = {
    token,
    user: {
      ...userResponse,
      memberSince: DateUtil.formatDate(user.createdAt),
      lastLogin: DateUtil.formatDateTime(new Date())
    }
  };

  return ApiResponse.success(res, responseData, 'Login successful');
});

// Forgot password
module.exports.forgotPassword = asyncErrorHandler(async (req, res) => {
  const normalizedEmail = String(req.body?.email || '').trim().toLowerCase();
  const uniformMessage = 'If email exists, password reset link has been sent';

  const user = await userModel.findOne({ email: normalizedEmail });

  if (!user || user.isDeleted || (user.status && user.status !== 'active')) {
    return ApiResponse.success(res, null, uniformMessage);
  }

  const resetToken = typeof user.generatePasswordResetToken === 'function'
    ? user.generatePasswordResetToken()
    : (() => {
        const raw = crypto.randomBytes(32).toString('hex');
        user.passwordResetToken = crypto.createHash('sha256').update(raw).digest('hex');
        user.passwordResetExpires = Date.now() + 10 * 60 * 1000;
        return raw;
      })();

  await user.save({ validateBeforeSave: false });

  try {
    const emailResult = await emailService.sendPasswordResetEmail(user, resetToken);
    if (emailResult && emailResult.success === false) {
      throw new Error(emailResult.error || 'Failed to send password reset email');
    }
  } catch (emailErr) {
    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    await user.save({ validateBeforeSave: false });
    console.error('Password reset email error:', emailErr.message);
    return ApiResponse.error(res, 'Failed to send password reset email. Please try again later.', 500);
  }

  return ApiResponse.success(res, null, uniformMessage);
});

// Reset password
module.exports.resetPassword = asyncErrorHandler(async (req, res) => {
  const { token } = req.params;
  const { password } = req.body;

  if (!token || typeof token !== 'string') {
    return ApiResponse.badRequest(res, 'Invalid or expired reset token');
  }

  const passwordResetToken = crypto
    .createHash('sha256')
    .update(token)
    .digest('hex');

  const user = await userModel.findOne({
    passwordResetToken,
    passwordResetExpires: { $gt: Date.now() }
  });

  if (!user || user.isDeleted || (user.status && user.status !== 'active')) {
    return ApiResponse.badRequest(res, 'Invalid or expired reset token');
  }

  // Assign plain password so pre('save') hashes once and updates passwordChangedAt
  user.password = password;
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;
  user.failedLoginAttempts = 0;
  user.accountLockedUntil = undefined;

  await user.save();

  return ApiResponse.success(res, null, 'Password reset successful');
});

module.exports.getUserProfile = asyncErrorHandler(async (req, res) => {
  if (!req.user) {
    return ApiResponse.unauthorized(res, 'Authentication required');
  }

  const userId = req.user._id || req.user.id;
  const user = await userModel.findById(userId).select('+password');

  if (!user) {
    return ApiResponse.notFound(res, 'User not found');
  }

  const userData = {
    _id: user._id,
    fullname: user.fullname,
    email: user.email,
    phone: user.phone || '',
    dateOfBirth: user.dateOfBirth,
    googleId: user.googleId,
    hasPassword: !!user.password,
    address: user.address || '',
    preferences: user.preferences || { emailNotifications: true, twoFactorAuth: false },
    role: user.role,
    memberSince: DateUtil.formatDate(user.createdAt),
    lastUpdated: DateUtil.formatDateTime(user.updatedAt)
  };

  return ApiResponse.success(res, userData, 'Profile retrieved successfully');
});

module.exports.logoutUser = asyncErrorHandler(async (req, res) => {
  await blacklistRequestTokens(req);

  const clearOpts = getCookieClearOptions();
  res.clearCookie('token', clearOpts);
  res.clearCookie('adminToken', clearOpts);

  return ApiResponse.success(res, null, 'Logged out successfully');
});

// Update user profile
module.exports.updateUserProfile = asyncErrorHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return ApiResponse.badRequest(res, 'Validation failed', formatValidationErrors(errors));
  }

  const userId = req.user._id || req.user.id;
  const { fullname, email, phone, address, dateOfBirth, gender, nationality } = req.body;

  const updateData = {};
  if (fullname) updateData.fullname = fullname;

  if (email !== undefined && email !== null && String(email).trim() !== '') {
    const normalizedEmail = String(email).trim().toLowerCase();
    if (!EMAIL_REGEX.test(normalizedEmail)) {
      return ApiResponse.badRequest(res, 'Please enter a valid email address.');
    }
    const existingEmailUser = await userModel.findOne({ email: normalizedEmail, _id: { $ne: userId } });
    if (existingEmailUser) {
      return ApiResponse.badRequest(res, 'Email address is already in use by another account.');
    }
    updateData.email = normalizedEmail;
  }

  if (phone !== undefined) {
    const trimmedPhone = phone === null ? '' : String(phone).trim();
    if (trimmedPhone !== '') {
      if (!PHONE_REGEX.test(trimmedPhone)) {
        return ApiResponse.badRequest(res, 'Please enter a valid phone number.');
      }
      const existingPhoneUser = await findUserByPhone(trimmedPhone, userId);
      if (existingPhoneUser) {
        return ApiResponse.badRequest(res, 'Phone number is already in use by another account.');
      }
      updateData.phone = trimmedPhone;
    } else {
      updateData.phone = '';
    }
  }

  if (address !== undefined) updateData.address = address;
  if (dateOfBirth !== undefined) updateData.dateOfBirth = dateOfBirth;
  if (gender !== undefined) updateData.gender = gender;
  if (nationality !== undefined) updateData.nationality = nationality;

  const updatedUser = await userModel.findByIdAndUpdate(
    userId,
    updateData,
    { new: true, runValidators: true }
  );

  if (!updatedUser) {
    return ApiResponse.notFound(res, 'User not found');
  }

  return ApiResponse.success(res, { user: updatedUser }, 'Profile updated successfully');
});

// Get user bookings
module.exports.getUserBookings = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const { status, page = 1, limit = 10 } = req.query;

  const query = {
    user: userId,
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
  if (status) {
    if (!VALID_BOOKING_STATUSES.includes(status)) {
      return ApiResponse.badRequest(res, 'Invalid booking status filter');
    }
    query.status = status;
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));

  const bookings = await bookingModel.find(query)
    .sort({ createdAt: -1 })
    .limit(limitNum)
    .skip((pageNum - 1) * limitNum);

  const total = await bookingModel.countDocuments(query);

  return ApiResponse.success(res, {
    bookings,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      pages: Math.ceil(total / limitNum)
    }
  }, 'Bookings retrieved successfully');
});

// Get single booking details
module.exports.getBookingDetails = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const userId = req.user._id || req.user.id;

  const orConditions = [{ bookingReference: bookingId }, { bookingId }];
  if (mongoose.Types.ObjectId.isValid(bookingId)) {
    orConditions.unshift({ _id: bookingId });
  }

  const booking = await bookingModel.findOne({
    $or: orConditions,
    user: userId,
    hideFromCustomerDashboard: { $ne: true },
    $nor: [
      {
        isFreeCancellation: false,
        status: 'cancelled',
        'payment.status': { $in: ['cancelled', 'failed', 'pending'] },
        'payment.method': { $ne: 'pay_on_site' }
      }
    ]
  });

  if (!booking) {
    return ApiResponse.notFound(res, 'Booking not found');
  }

  return ApiResponse.success(res, { booking }, 'Booking details retrieved successfully');
});

// Get user payment history
module.exports.getPaymentHistory = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  const { page = 1, limit = 10 } = req.query;

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));

  const payments = await paymentModel.find({ userId })
    .sort({ createdAt: -1 })
    .limit(limitNum)
    .skip((pageNum - 1) * limitNum)
    .lean();

  const validBookingIds = payments
    .map((p) => p.bookingId)
    .filter((id) => id && mongoose.Types.ObjectId.isValid(String(id)));
  if (validBookingIds.length > 0) {
    const relatedBookings = await bookingModel.find({ _id: { $in: validBookingIds } })
      .select('bookingReference hotelBooking pricing')
      .lean();
    const bookingMap = new Map(relatedBookings.map((b) => [String(b._id), b]));
    for (const p of payments) {
      const matched = p.bookingId ? bookingMap.get(String(p.bookingId)) : null;
      if (matched) {
        p.booking = matched;
      }
    }
  }

  const total = await paymentModel.countDocuments({ userId });

  return ApiResponse.success(res, {
    payments,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      pages: Math.ceil(total / limitNum)
    }
  }, 'Payment history retrieved successfully');
});

// Update user preferences
module.exports.updateUserPreferences = asyncErrorHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return ApiResponse.badRequest(res, 'Validation failed', formatValidationErrors(errors));
  }

  const userId = req.user._id || req.user.id;
  const { emailNotifications, twoFactorAuth } = req.body;

  const updateData = {};
  if (emailNotifications !== undefined) {
    updateData['preferences.notifications.email'] = Boolean(emailNotifications);
  }
  if (twoFactorAuth !== undefined) {
    updateData.twoFactorEnabled = Boolean(twoFactorAuth);
  }

  const updatedUser = await userModel.findByIdAndUpdate(
    userId,
    Object.keys(updateData).length > 0 ? { $set: updateData } : {},
    { new: true, runValidators: true }
  );

  if (!updatedUser) {
    return ApiResponse.notFound(res, 'User not found');
  }

  return ApiResponse.success(res, {
    preferences: updatedUser.preferences
  }, 'Preferences updated successfully');
});

// Cancel booking
module.exports.cancelBooking = asyncErrorHandler(async (req, res) => {
  const { bookingId } = req.params;
  const { reason } = req.body;
  const userId = req.user._id || req.user.id;

  const orConditions = [{ bookingReference: bookingId }, { bookingId }];
  if (mongoose.Types.ObjectId.isValid(bookingId)) {
    orConditions.unshift({ _id: bookingId });
  }

  const booking = await bookingModel.findOne({
    $or: orConditions,
    user: userId,
    hideFromCustomerDashboard: { $ne: true },
    $nor: [
      {
        isFreeCancellation: false,
        status: 'cancelled',
        'payment.status': { $in: ['cancelled', 'failed', 'pending'] },
        'payment.method': { $ne: 'pay_on_site' }
      }
    ]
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

  let cancellationReference = null;
  let refundAmount = booking.pricing?.totalAmount ?? booking.totalAmount ?? 0;

  const hotelbedsReference = booking.backup?.hotelbedsBookingData?.booking?.reference
    || booking.backup?.hotelbedsBookingData?.reference
    || booking.hotelBooking?.confirmationNumber;

  if (hotelbedsReference) {
    booking.backup = booking.backup || {};
    const { cancelBookingWithHotelbeds } = require('../services/hotelbeds.booking.service');
    const cancellationResult = await cancelBookingWithHotelbeds(hotelbedsReference, 'CANCELLATION');

    if (cancellationResult.success) {
      cancellationReference = cancellationResult.cancellationReference;
      if (cancellationResult.refundAmount !== undefined) {
        refundAmount = cancellationResult.refundAmount;
      }
      booking.backup.hotelbedsCancellationData = cancellationResult.cancellationData;
      booking.backup.cancellationReference = cancellationReference;
    } else {
      console.error('Hotelbeds cancellation failed:', cancellationResult.error);
      booking.backup.hotelbedsCancellationError = cancellationResult.error;
    }
  }

  booking.status = 'cancelled';
  booking.cancellationReason = reason || 'User requested cancellation';
  booking.cancelledAt = new Date();
  booking.cancellation = {
    ...(booking.cancellation || {}),
    reason: reason || 'User requested cancellation',
    cancelledAt: booking.cancelledAt,
    cancellationReference,
    refundAmount
  };
  await booking.save();

  const isPaid = booking.payment?.status === 'completed' || booking.paymentStatus === 'paid';
  if (isPaid) {
    const primaryGuest = booking.guestInfo?.primaryGuest || {};
    const refundPayment = new paymentModel({
      userId,
      bookingId: booking._id,
      paymentId: `REF-${Date.now()}`,
      amount: refundAmount,
      paymentMethod: booking.payment?.method || 'hbl_account',
      status: 'pending',
      billing: {
        firstName: primaryGuest.firstName || req.user.fullname?.firstname || 'Guest',
        lastName: primaryGuest.lastName || req.user.fullname?.lastname || 'User',
        email: primaryGuest.email || req.user.email || 'guest@telitrip.com',
        phone: primaryGuest.phone || req.user.phone || '0000000000'
      },
      refund: {
        amount: refundAmount,
        reason: reason || 'User requested cancellation',
        refundStatus: 'pending'
      },
      metadata: {
        cancellationReference,
        originalAmount: booking.pricing?.totalAmount ?? booking.totalAmount ?? refundAmount
      }
    });
    await refundPayment.save();
  }

  return ApiResponse.success(res, {
    booking,
    cancellationReference,
    refundAmount
  }, 'Booking cancelled successfully');
});

module.exports.deleteUserAccount = asyncErrorHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return ApiResponse.badRequest(res, 'Validation failed', formatValidationErrors(errors));
  }

  const userId = req.user._id || req.user.id;
  const { password } = req.body;

  if (!password || typeof password !== 'string') {
    return ApiResponse.badRequest(res, 'Password is required for account deletion');
  }

  const user = await userModel.findById(userId).select('+password');
  if (!user) {
    return ApiResponse.notFound(res, 'User not found');
  }

  if (!user.password || typeof user.password !== 'string') {
    return ApiResponse.badRequest(res, 'Cannot verify password for this account');
  }

  const isMatch = await user.comparePassword(password);
  if (!isMatch) {
    return ApiResponse.unauthorized(res, 'Invalid password');
  }

  const activeBookings = await bookingModel.findOne({
    user: userId,
    status: { $in: ['pending', 'confirmed', 'on_hold'] }
  });

  if (activeBookings) {
    return ApiResponse.badRequest(res, 'Cannot delete account with active bookings. Please cancel or complete all bookings first.');
  }

  await userModel.findByIdAndDelete(userId);
  await bookingModel.deleteMany({ user: userId });
  await paymentModel.deleteMany({ userId });

  await blacklistRequestTokens(req);

  const clearOpts = getCookieClearOptions();
  res.clearCookie('token', clearOpts);
  res.clearCookie('adminToken', clearOpts);
  return ApiResponse.success(res, null, 'Account deleted successfully');
});

// Change/Set password
module.exports.changePassword = asyncErrorHandler(async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return ApiResponse.badRequest(res, 'Validation failed', formatValidationErrors(errors));
  }

  const { currentPassword, newPassword } = req.body;
  const userId = req.user._id || req.user.id;

  if (!newPassword) {
    return ApiResponse.badRequest(res, 'New password is required');
  }

  const user = await userModel.findById(userId).select('+password');

  if (!user) {
    return ApiResponse.notFound(res, 'User not found');
  }

  const hasExistingPassword = Boolean(user.password && typeof user.password === 'string' && user.password.length > 0);
  const requireCurrentPassword = hasExistingPassword;

  if (requireCurrentPassword) {
    if (!currentPassword) {
      return ApiResponse.badRequest(res, 'Current password is required');
    }

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      return ApiResponse.unauthorized(res, 'Current password is incorrect');
    }
  }

  user.password = newPassword;
  await user.save();

  const message = hasExistingPassword ? 'Password changed successfully' : 'Password set successfully';
  return ApiResponse.success(res, null, message);
});
