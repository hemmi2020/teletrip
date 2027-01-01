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
const jwt = require('jsonwebtoken');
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

  // Real TOTP 2FA challenge before issuing full session token
  if (user.twoFactorEnabled && user.twoFactorSecret) {
    const tempToken = jwt.sign(
      { _id: user._id, purpose: '2fa_challenge' },
      process.env.JWT_SECRET,
      { expiresIn: '5m' }
    );
    return ApiResponse.success(res, {
      requires2FA: true,
      tempToken,
      email: user.email
    }, 'Two-factor authentication code required');
  }

  if (typeof user.addLoginHistory === 'function') {
    await user.addLoginHistory(req).catch(() => {});
  }

  const token = user.generateAuthToken();
  const cookieOptions = {
    ...getCookieClearOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000
  };
  res.cookie('token', token, cookieOptions);
  if (['admin', 'super_admin', 'content_editor', 'support_agent'].includes(user.role)) {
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
  user.tokenVersion = (user.tokenVersion || 0) + 1;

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
    isEmailVerified: Boolean(user.isEmailVerified),
    twoFactorEnabled: Boolean(user.twoFactorEnabled),
    lastLogin: user.lastLoginAt ? DateUtil.formatDateTime(user.lastLoginAt) : null,
    loginHistory: Array.isArray(user.loginHistory) ? user.loginHistory.slice(0, 10) : [],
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
    const currentUser = await userModel.findById(userId).select('email').lean();
    if (currentUser && normalizedEmail !== String(currentUser.email || '').toLowerCase()) {
      updateData.isEmailVerified = false;
      updateData.emailVerificationOtpHash = undefined;
      updateData.emailVerificationOtpExpires = undefined;
      updateData.emailVerificationOtpAttempts = 0;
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
  // Security fix: never allow toggling twoFactorEnabled via preferences without verified TOTP setup
  if (twoFactorAuth === false) {
    // Allow disabling only via dedicated /users/2fa/disable endpoint
    return ApiResponse.badRequest(res, 'Use the Two-Factor Authentication controls in Security to disable 2FA.');
  }
  if (twoFactorAuth === true) {
    return ApiResponse.badRequest(res, 'Complete authenticator app setup in Security to enable 2FA.');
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
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  user.failedLoginAttempts = 0;
  user.accountLockedUntil = undefined;
  await user.save();

  // Issue fresh token for current device so other devices are immediately revoked
  const freshToken = user.generateAuthToken();
  const cookieOptions = {
    ...getCookieClearOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000
  };
  res.cookie('token', freshToken, cookieOptions);
  if (['admin', 'super_admin', 'content_editor', 'support_agent'].includes(user.role)) {
    res.cookie('adminToken', freshToken, cookieOptions);
  }

  const message = hasExistingPassword ? 'Password changed successfully. Other devices have been signed out.' : 'Password set successfully';
  return ApiResponse.success(res, { token: freshToken }, message);
});

// Revoke all active sessions for current user
module.exports.revokeAllSessions = asyncErrorHandler(async (req, res) => {
  const userId = req.user._id || req.user.id;
  await userModel.findByIdAndUpdate(userId, { $inc: { tokenVersion: 1 } });
  await blacklistRequestTokens(req);
  const clearOpts = getCookieClearOptions();
  res.clearCookie('token', clearOpts);
  res.clearCookie('adminToken', clearOpts);
  return ApiResponse.success(res, null, 'All sessions have been signed out.');
});

// Setup TOTP 2FA (returns QR DataURL, secret, and one-time backup codes)
module.exports.setup2FA = asyncErrorHandler(async (req, res) => {
  const qrcode = require('qrcode');
  const user = await userModel.findById(req.user._id || req.user.id);
  if (!user) return ApiResponse.notFound(res, 'User not found');

  const { secret, qrCode, backupCodes } = user.enable2FA();
  // Store hashed backup codes so plaintext codes are never persisted
  user.twoFactorBackupCodes = backupCodes.map((c) => crypto.createHash('sha256').update(c).digest('hex'));
  user.twoFactorEnabled = false; // Enabled only after verifying a live 6-digit code
  await user.save({ validateBeforeSave: false });

  const qrCodeDataUrl = await qrcode.toDataURL(qrCode);
  return ApiResponse.success(res, {
    secret,
    qrCodeDataUrl,
    backupCodes
  }, 'Scan the QR code with your authenticator app and enter a 6-digit code to activate 2FA.');
});

// Verify live 6-digit code and activate 2FA
module.exports.enable2FA = asyncErrorHandler(async (req, res) => {
  const code = String(req.body?.code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) {
    return ApiResponse.badRequest(res, 'Please enter a valid 6-digit authenticator code.');
  }
  const user = await userModel.findById(req.user._id || req.user.id);
  if (!user || !user.twoFactorSecret) {
    return ApiResponse.badRequest(res, 'Please start 2FA setup first.');
  }
  if (!user.verify2FA(code)) {
    return ApiResponse.unauthorized(res, 'Invalid verification code. Please check your authenticator app clock and try again.');
  }
  user.twoFactorEnabled = true;
  await user.save({ validateBeforeSave: false });
  return ApiResponse.success(res, { twoFactorEnabled: true }, 'Two-factor authentication is now enabled!');
});

// Disable 2FA (requires current password or valid TOTP code)
module.exports.disable2FA = asyncErrorHandler(async (req, res) => {
  const { password, code } = req.body || {};
  const user = await userModel.findById(req.user._id || req.user.id).select('+password');
  if (!user) return ApiResponse.notFound(res, 'User not found');

  let authorized = false;
  if (password && user.password) {
    authorized = await user.comparePassword(password);
  }
  if (!authorized && code && user.twoFactorSecret) {
    authorized = user.verify2FA(String(code).replace(/\s+/g, ''));
  }
  if (!authorized) {
    return ApiResponse.unauthorized(res, 'Provide your current password or a valid 6-digit authenticator code to disable 2FA.');
  }

  user.twoFactorEnabled = false;
  user.twoFactorSecret = undefined;
  user.twoFactorBackupCodes = [];
  await user.save({ validateBeforeSave: false });
  return ApiResponse.success(res, { twoFactorEnabled: false }, 'Two-factor authentication disabled.');
});

// Complete login using 2FA TOTP code or one-time backup code
module.exports.verify2FALogin = asyncErrorHandler(async (req, res) => {
  const { tempToken, code } = req.body || {};
  if (!tempToken || !code) {
    return ApiResponse.badRequest(res, 'Verification token and code are required.');
  }

  let decoded;
  try {
    decoded = jwt.verify(tempToken, process.env.JWT_SECRET);
  } catch {
    return ApiResponse.unauthorized(res, '2FA challenge expired. Please sign in again.');
  }
  if (decoded?.purpose !== '2fa_challenge' || !decoded?._id) {
    return ApiResponse.unauthorized(res, 'Invalid 2FA challenge token.');
  }

  const user = await userModel.findById(decoded._id);
  if (!user || user.isDeleted || (user.status && user.status !== 'active')) {
    return ApiResponse.forbidden(res, 'Account is not active');
  }

  const cleanCode = String(code).replace(/\s+/g, '').toUpperCase();
  let valid = /^\d{6}$/.test(cleanCode) && user.verify2FA(cleanCode);

  if (!valid && Array.isArray(user.twoFactorBackupCodes) && user.twoFactorBackupCodes.length > 0) {
    const hashedInput = crypto.createHash('sha256').update(cleanCode).digest('hex');
    const idx = user.twoFactorBackupCodes.indexOf(hashedInput);
    if (idx !== -1) {
      valid = true;
      user.twoFactorBackupCodes.splice(idx, 1);
      await user.save({ validateBeforeSave: false });
    }
  }

  if (!valid) {
    return ApiResponse.unauthorized(res, 'Invalid authentication or backup code.');
  }

  if (typeof user.addLoginHistory === 'function') {
    await user.addLoginHistory(req).catch(() => {});
  }

  const token = user.generateAuthToken();
  const cookieOptions = {
    ...getCookieClearOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000
  };
  res.cookie('token', token, cookieOptions);
  if (['admin', 'super_admin', 'content_editor', 'support_agent'].includes(user.role)) {
    res.cookie('adminToken', token, cookieOptions);
  }

  const userResponse = user.toJSON ? user.toJSON() : { ...user };
  delete userResponse.password;
  return ApiResponse.success(res, {
    token,
    user: {
      ...userResponse,
      memberSince: DateUtil.formatDate(user.createdAt),
      lastLogin: DateUtil.formatDateTime(new Date())
    }
  }, 'Login successful');
});
