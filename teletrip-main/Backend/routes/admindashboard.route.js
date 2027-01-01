const express = require('express');
const router = express.Router();
const { body, param, query } = require('express-validator');
const adminDashboardController = require('../controllers/admindashboard.controller');
const { authUser, requireRole } = require('../middlewares/auth.middleware');
const { validateRequest } = require('../middlewares/validation.middleware');

// ========== MIDDLEWARE ==========
// All admin routes require authentication and admin/super_admin role
const requireAdmin = [authUser, requireRole(['admin', 'super_admin'])];

// ========== VALIDATION SCHEMAS ==========
const userStatusValidation = [
  param('userId').isMongoId().withMessage('Valid user ID is required'),
  body('isActive').optional().isBoolean().withMessage('Active status must be boolean'),
  body('status').optional().isIn(['active', 'inactive', 'suspended', 'banned']).withMessage('Invalid user status'),
  body().custom((value) => {
    if (value?.isActive === undefined && value?.status === undefined) {
      throw new Error('Either isActive or status is required');
    }
    return true;
  }),
  body('reason').optional().trim().isLength({ max: 500 }).withMessage('Reason cannot exceed 500 characters')
];

const userDeleteValidation = [
  param('userId').isMongoId().withMessage('Valid user ID is required'),
  body('reason').trim().notEmpty().withMessage('Deletion reason is required')
];

const bookingStatusValidation = [
  param('bookingId').isMongoId().withMessage('Valid booking ID is required'),
  body('status').isIn(['pending', 'confirmed', 'modified', 'cancellation_requested', 'cancellation_failed', 'cancelled', 'refund_pending', 'completed', 'refunded', 'expired', 'on_hold']).withMessage('Invalid status'),
  body('notes').optional().trim().isLength({ max: 1000 }).withMessage('Notes cannot exceed 1000 characters')
];

const hotelValidation = [
  body('name').trim().isLength({ min: 2, max: 200 }).withMessage('Hotel name must be between 2 and 200 characters'),
  body('location.city').trim().notEmpty().withMessage('City is required'),
  body('location.area').trim().notEmpty().withMessage('Area is required'),
  body('location.address').trim().notEmpty().withMessage('Address is required'),
  body('location.coordinates').optional().isArray({ min: 2, max: 2 }).withMessage('Coordinates must be [longitude, latitude]'),
  body('description').trim().isLength({ min: 10, max: 2000 }).withMessage('Description must be between 10 and 2000 characters'),
  body('amenities').isArray().withMessage('Amenities must be an array'),
  body('rooms').isArray({ min: 1 }).withMessage('At least one room type is required'),
  body('contactInfo.phone').isMobilePhone().withMessage('Valid phone number is required'),
  body('contactInfo.email').isEmail().withMessage('Valid email is required')
];

const hotelStatusValidation = [
  param('hotelId').isMongoId().withMessage('Valid hotel ID is required'),
  body('isActive').optional().isBoolean().withMessage('Active status must be boolean'),
  body('status').optional().isIn(['active', 'inactive', 'rejected']).withMessage('Invalid hotel status'),
  body().custom((value) => {
    if (value?.isActive === undefined && value?.status === undefined) {
      throw new Error('Either isActive or status is required');
    }
    return true;
  }),
  body('reason').optional().trim().isLength({ max: 500 }).withMessage('Reason cannot exceed 500 characters')
];

const refundValidation = [
  param('paymentId').isMongoId().withMessage('Valid payment ID is required'),
  body('amount').isFloat({ min: 0.01 }).withMessage('Refund amount must be greater than 0'),
  body('reason').trim().notEmpty().withMessage('Refund reason is required')
];

const ticketUpdateValidation = [
  param('ticketId').isMongoId().withMessage('Valid ticket ID is required'),
  body('status').optional().isIn(['open', 'in_progress', 'resolved', 'closed']).withMessage('Invalid status'),
  body('priority').optional().isIn(['low', 'medium', 'high', 'urgent']).withMessage('Invalid priority'),
  body('assignedTo').optional().isMongoId().withMessage('Valid user ID required for assignment'),
  body('internalNotes').optional().trim().isLength({ max: 2000 }).withMessage('Internal notes cannot exceed 2000 characters')
];

const ticketResponseValidation = [
  param('ticketId').isMongoId().withMessage('Valid ticket ID is required'),
  body('message').trim().isLength({ min: 1, max: 2000 }).withMessage('Message must be between 1 and 2000 characters'),
  body('isInternal').optional().isBoolean().withMessage('Internal flag must be boolean')
];

const paginationValidation = [
  query('page')
    .optional({ checkFalsy: true })  // Added checkFalsy
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer'),
  query('limit')
    .optional({ checkFalsy: true })  // Added checkFalsy
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be between 1 and 100')
];

const dateRangeValidation = [
  query('startDate')
    .optional({ checkFalsy: true })
    .isISO8601()
    .withMessage('Valid start date required'),
  query('endDate')
    .optional({ checkFalsy: true })
    .isISO8601()
    .withMessage('Valid end date required')
];

// ========== DASHBOARD OVERVIEW ==========
/**
 * @route   GET /api/v1/admin/dashboard
 * @desc    Get admin dashboard overview with comprehensive stats
 * @access  Private (Admin only)
 */
router.get('/dashboard',
  ...requireAdmin,
  [
    query('period')
      .optional({ checkFalsy: true })
      .isIn(['7d', '30d', '90d', '1y'])
      .withMessage('Invalid period')
  ],
  validateRequest,
  adminDashboardController.getDashboardOverview
);

// ========== USER MANAGEMENT ==========
/**
 * @route   GET /api/v1/admin/users
 * @desc    Get all users with filters and pagination
 * @access  Private (Admin only)
 */
router.get('/users',
  ...requireAdmin,
  [
    ...paginationValidation,
    query('status')
      .optional({ checkFalsy: true })
      .isIn(['active', 'inactive'])
      .withMessage('Invalid status'),
    query('role')
      .optional({ checkFalsy: true })
      .isIn(['user', 'admin', 'super_admin', 'admin_staff', 'agent', 'partner'])
      .withMessage('Invalid role'),
    query('search')
      .optional({ checkFalsy: true })
      .trim()
      .isLength({ min: 1 })
      .withMessage('Search term must be at least 1 character'),
    query('sortBy')
      .optional({ checkFalsy: true })
      .isString(),
    query('sortOrder')
      .optional({ checkFalsy: true })
      .isIn(['asc', 'desc'])
      .withMessage('Sort order must be asc or desc')
  ],
  validateRequest,
  adminDashboardController.getAllUsers
);

/**
 * @route   GET /api/v1/admin/users/:userId
 * @desc    Get specific user details with statistics
 * @access  Private (Admin only)
 */
router.get('/users/:userId',
  ...requireAdmin,
  [param('userId').isMongoId().withMessage('Valid user ID is required')],
  validateRequest,
  adminDashboardController.getUserDetails
);

/**
 * @route   PUT /api/v1/admin/users/:userId
 * @desc    Update user profile, role, status, or reset password
 * @access  Private (Admin only)
 */
router.put('/users/:userId',
  ...requireAdmin,
  [
    param('userId').isMongoId().withMessage('Valid user ID is required'),
    body('email').optional({ checkFalsy: true }).isEmail().withMessage('Invalid email address'),
    body('role').optional({ checkFalsy: true }).isIn(['user', 'admin', 'super_admin', 'agent', 'partner']).withMessage('Invalid role'),
    body('status').optional({ checkFalsy: true }).isIn(['active', 'inactive']).withMessage('Invalid status'),
    body('newPassword').optional({ checkFalsy: true }).isLength({ min: 6 }).withMessage('New password must be at least 6 characters')
  ],
  validateRequest,
  adminDashboardController.updateUser
);

/**
 * @route   PUT /api/v1/admin/users/:userId/status
 * @desc    Update user status (activate/deactivate)
 * @access  Private (Admin only)
 */
router.put('/users/:userId/status',
  ...requireAdmin,
  userStatusValidation,
  validateRequest,
  adminDashboardController.updateUserStatus
);

/**
 * @route   POST /api/v1/admin/users/:userId/send-verification-otp
 * @desc    Send or resend email verification OTP to a user
 * @access  Private (Admin only)
 */
router.post('/users/:userId/send-verification-otp',
  ...requireAdmin,
  [param('userId').isMongoId().withMessage('Valid user ID is required')],
  validateRequest,
  async (req, res) => {
    try {
      const UserModel = require('../models/user.model');
      const { issueAndSendEmailOtp } = require('../utils/emailOtp.util');
      const user = await UserModel.findById(req.params.userId);
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }
      const result = await issueAndSendEmailOtp(user, { bypassCooldown: true });
      return res.status(200).json({ success: true, ...result });
    } catch (err) {
      return res.status(err.statusCode || 500).json({
        success: false,
        message: err.message || 'Failed to send verification OTP'
      });
    }
  }
);

/**
 * @route   GET /api/admin/settings/booking-policy
 * @desc    Get global booking policy settings (auto-cancel days, unpaid limit, OTP gate, Hotelbeds sync)
 * @access  Private (Admin only)
 */
router.get('/settings/booking-policy', ...requireAdmin, async (req, res) => {
  const { getBookingPolicySettings } = require('../utils/bookingRules.util');
  const data = await getBookingPolicySettings();
  return res.json({ success: true, data });
});

/**
 * @route   PUT /api/admin/settings/booking-policy
 * @desc    Update global booking policy settings
 * @access  Private (Admin only)
 */
router.put('/settings/booking-policy', ...requireAdmin, async (req, res) => {
  try {
    const SystemSettings = require('../models/systemsetting.model');
    const {
      DEFAULT_BOOKING_POLICY,
      normalizeCancellationBrackets,
      setCachedBookingPolicySettings
    } = require('../utils/bookingRules.util');
    const bodyVal = req.body || {};
    const nextValue = {
      defaultMaxUnpaidBookings: Number.isFinite(Number(bodyVal.defaultMaxUnpaidBookings))
        ? Math.max(0, Number(bodyVal.defaultMaxUnpaidBookings))
        : DEFAULT_BOOKING_POLICY.defaultMaxUnpaidBookings,
      defaultAutoCancelDays: Number.isFinite(Number(bodyVal.defaultAutoCancelDays))
        ? Math.max(1, Number(bodyVal.defaultAutoCancelDays))
        : DEFAULT_BOOKING_POLICY.defaultAutoCancelDays,
      requireEmailVerificationForPayOnSite:
        typeof bodyVal.requireEmailVerificationForPayOnSite === 'boolean'
          ? bodyVal.requireEmailVerificationForPayOnSite
          : DEFAULT_BOOKING_POLICY.requireEmailVerificationForPayOnSite,
      sendPayOnSiteToHotelbeds:
        typeof bodyVal.sendPayOnSiteToHotelbeds === 'boolean'
          ? bodyVal.sendPayOnSiteToHotelbeds
          : DEFAULT_BOOKING_POLICY.sendPayOnSiteToHotelbeds,
      nrfCutoffHours: Number.isFinite(Number(bodyVal.nrfCutoffHours))
        ? Math.max(1, Number(bodyVal.nrfCutoffHours))
        : DEFAULT_BOOKING_POLICY.nrfCutoffHours,
      safetyBufferHours: Number.isFinite(Number(bodyVal.safetyBufferHours))
        ? Math.max(1, Number(bodyVal.safetyBufferHours))
        : DEFAULT_BOOKING_POLICY.safetyBufferHours,
      overMaxCapDays: Number.isFinite(Number(bodyVal.overMaxCapDays))
        ? Math.max(1, Number(bodyVal.overMaxCapDays))
        : DEFAULT_BOOKING_POLICY.overMaxCapDays,
      cancellationBrackets: normalizeCancellationBrackets(bodyVal.cancellationBrackets),
    };
    const doc = await SystemSettings.findOneAndUpdate(
      { key: 'booking_policy_settings' },
      { key: 'booking_policy_settings', value: nextValue, updatedBy: req.user._id || req.user.id },
      { upsert: true, new: true }
    );
    setCachedBookingPolicySettings(doc.value);
    return res.json({ success: true, data: doc.value, message: 'Booking policy settings saved' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || 'Failed to save booking policy settings' });
  }
});

/**
 * @route   GET /api/admin/settings/notifications
 * @desc    Get admin-wise & customer-wise notification matrix (email & push toggles)
 * @access  Private (Admin only)
 */
router.get('/settings/notifications', ...requireAdmin, async (req, res) => {
  try {
    const { getNotificationSettings } = require('../utils/notificationSettings.util');
    const data = await getNotificationSettings({ forceRefresh: true });
    return res.json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || 'Failed to load notification settings' });
  }
});

/**
 * @route   PUT /api/admin/settings/notifications
 * @desc    Update admin-wise & customer-wise notification matrix
 * @access  Private (Admin only)
 */
router.put('/settings/notifications', ...requireAdmin, async (req, res) => {
  try {
    const { saveNotificationSettings } = require('../utils/notificationSettings.util');
    const data = await saveNotificationSettings(req.body || {}, req.user._id || req.user.id);
    return res.json({ success: true, data, message: 'Notification preferences saved' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || 'Failed to save notification settings' });
  }
});

/**
 * @route   GET /api/admin/settings/site
 * @desc    Get global site settings (branding, theme, menus, SEO, tracking, maintenance)
 * @access  Private (Admin only)
 */
router.get('/settings/site', ...requireAdmin, async (req, res) => {
  try {
    const { getSiteSettings } = require('../utils/siteSettings.util');
    const data = await getSiteSettings();
    return res.json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || 'Failed to load site settings' });
  }
});

/**
 * @route   PUT /api/admin/settings/site
 * @desc    Update global site settings
 * @access  Private (Admin only)
 */
router.put('/settings/site', ...requireAdmin, async (req, res) => {
  try {
    const { saveSiteSettings } = require('../utils/siteSettings.util');
    const data = await saveSiteSettings(req.body || {}, req.user?._id || req.user?.id || null);
    return res.json({ success: true, data, message: 'Site settings saved' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || 'Failed to save site settings' });
  }
});

/**
 * @route   GET /api/admin/system/health
 * @desc    Detailed server health & diagnostics (Admin only)
 * @access  Private (Admin / Super Admin)
 */
router.get('/system/health', ...requireAdmin, (req, res) => {
  const mongoose = require('mongoose');
  const { getLatencyStats } = require('../middlewares/requestMetrics.middleware');
  const { isRedisReady } = require('../config/redis.config');
  const dbReady = mongoose.connection.readyState === 1;
  return res.status(dbReady ? 200 : 503).json({
    success: true,
    data: {
      status: dbReady ? 'OK' : 'DEGRADED',
      database: dbReady ? 'connected' : 'disconnected',
      uptime: process.uptime(),
      environment: process.env.NODE_ENV || 'development',
      latency: getLatencyStats(),
      redis: !process.env.REDIS_URL ? 'not_configured' : (isRedisReady() ? 'connected' : 'disconnected'),
      sentry: Boolean(process.env.SENTRY_DSN),
      timestamp: new Date().toISOString()
    }
  });
});

/**
 * @route   GET /api/admin/settings/risk-guard
 * @desc    Get high-limit supplier API risk guard settings, live spend/exposure metrics, 2FA status & dynamic recipients
 * @access  Private (Admin / Super Admin)
 */
router.get('/settings/risk-guard', ...requireAdmin, async (req, res) => {
  try {
    if (!['admin', 'super_admin'].includes(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Only Admin or Super Admin can view API security settings' });
    }
    const { getRiskGuardSettings, resolveDynamicAdminEmails } = require('../utils/riskGuard.util');
    const { getLiveRiskMetrics } = require('../services/bookingRiskGuard.service');
    const settings = await getRiskGuardSettings({ forceRefresh: true });
    const [liveMetrics, dailyRecipients, alertRecipients] = await Promise.all([
      getLiveRiskMetrics(),
      resolveDynamicAdminEmails(settings.dailySummaryRecipientRoles, settings.dailySummaryExtraEmails),
      resolveDynamicAdminEmails(settings.alertRecipientRoles, settings.alertExtraEmails),
    ]);
    return res.json({
      success: true,
      data: {
        settings,
        liveMetrics,
        resolvedDailyRecipients: dailyRecipients.emails,
        resolvedAlertRecipients: alertRecipients.emails,
        currentUserTwoFactorEnabled: Boolean(req.user?.twoFactorEnabled),
      },
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || 'Failed to load API risk guard settings' });
  }
});

/**
 * @route   PUT /api/admin/settings/risk-guard
 * @desc    Update supplier API risk guard settings (kill-switch, caps, margin guard, mandatory 2FA, daily summary)
 * @access  Private (Admin / Super Admin)
 */
router.put('/settings/risk-guard', ...requireAdmin, async (req, res) => {
  try {
    if (!['admin', 'super_admin'].includes(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Only Admin or Super Admin can update API security settings' });
    }
    const { getRiskGuardSettings, saveRiskGuardSettings, resolveDynamicAdminEmails } = require('../utils/riskGuard.util');
    const { sendAdminSecurityAlert, getLiveRiskMetrics } = require('../services/bookingRiskGuard.service');
    const AdminActivity = require('../models/adminactivity.model');

    const prev = await getRiskGuardSettings({ forceRefresh: true });
    const incoming = req.body || {};

    // Prevent self-lockout when enabling mandatory Admin 2FA
    if (incoming.requireAdmin2FA === true && !req.user?.twoFactorEnabled) {
      return res.status(400).json({
        success: false,
        message: 'Enable 2FA on your own account first before requiring 2FA for all admins.',
      });
    }

    const updated = await saveRiskGuardSettings(incoming, req.user._id || req.user.id);

    setImmediate(() => {
      AdminActivity.create({
        actorType: 'admin',
        adminId: req.user._id || req.user.id,
        action: 'risk_guard_updated',
        targetType: 'settings',
        description: `Updated API Security & Risk Guard settings (${req.user.email})`,
        metadata: {
          freezeAllChanged: prev.freezeAllSupplierBookings !== updated.freezeAllSupplierBookings,
          freezeAllSupplierBookings: updated.freezeAllSupplierBookings,
          requireAdmin2FA: updated.requireAdmin2FA,
          globalDailySpendCapPkr: updated.globalDailySpendCapPkr,
          payOnSiteMaxSingleBookingPkr: updated.payOnSiteMaxSingleBookingPkr,
        },
      }).catch(() => {});

      if (prev.freezeAllSupplierBookings !== updated.freezeAllSupplierBookings) {
        sendAdminSecurityAlert({
          title: updated.freezeAllSupplierBookings
            ? 'EMERGENCY KILL-SWITCH ACTIVATED (All Bookings Frozen)'
            : 'Emergency Kill-Switch Lifted (Bookings Resumed)',
          severity: updated.freezeAllSupplierBookings ? 'critical' : 'info',
          summary: `${req.user.email} ${updated.freezeAllSupplierBookings ? 'froze' : 'resumed'} all outbound supplier booking confirmations.`,
          details: {
            Actor: req.user.email,
            Reason: updated.freezeReason || 'None provided',
          },
          dedupeKey: `killswitch:${updated.freezeAllSupplierBookings}`,
        }).catch(() => {});
      }
    });

    const [liveMetrics, dailyRecipients, alertRecipients] = await Promise.all([
      getLiveRiskMetrics(),
      resolveDynamicAdminEmails(updated.dailySummaryRecipientRoles, updated.dailySummaryExtraEmails),
      resolveDynamicAdminEmails(updated.alertRecipientRoles, updated.alertExtraEmails),
    ]);

    return res.json({
      success: true,
      data: {
        settings: updated,
        liveMetrics,
        resolvedDailyRecipients: dailyRecipients.emails,
        resolvedAlertRecipients: alertRecipients.emails,
        currentUserTwoFactorEnabled: Boolean(req.user?.twoFactorEnabled),
      },
      message: 'API Security & Risk settings saved',
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || 'Failed to save API risk guard settings' });
  }
});

/**
 * @route   POST /api/admin/settings/risk-guard/run-daily-summary
 * @desc    Manually trigger and email the dynamic daily risk & HBX reconciliation summary
 * @access  Private (Admin / Super Admin)
 */
router.post('/settings/risk-guard/run-daily-summary', ...requireAdmin, async (req, res) => {
  try {
    if (!['admin', 'super_admin'].includes(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Only Admin or Super Admin can send daily risk summaries' });
    }
    const { runDailyRiskSummary } = require('../services/dailyRiskSummary.service');
    const result = await runDailyRiskSummary({ trigger: 'manual', triggeredBy: req.user.email });
    return res.json({
      success: true,
      data: result,
      message: `Daily summary sent to ${result.sentTo.length} admin recipient(s)`,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || 'Failed to send daily summary' });
  }
});

/**
 * @route   GET /api/admin/team
 * @desc    List admin team members and role presets
 * @access  Private (Admin / Super Admin)
 */
router.get('/team', ...requireAdmin, async (req, res) => {
  try {
    if (!['admin', 'super_admin'].includes(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Only Admin or Super Admin can manage team roles' });
    }
    const User = require('../models/user.model');
    const { ROLE_PRESETS } = require('../middlewares/rbac.middleware');
    const members = await User.find({
      role: { $in: ['super_admin', 'admin', 'content_editor', 'support_agent'] },
      isDeleted: { $ne: true },
    })
      .select('fullname email role status lastLogin createdAt')
      .sort({ createdAt: -1 })
      .lean();
    return res.json({ success: true, data: { members, presets: ROLE_PRESETS } });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || 'Failed to load team' });
  }
});

/**
 * @route   PUT /api/admin/team/:userId/role
 * @desc    Update a user's admin team role
 * @access  Private (Admin / Super Admin)
 */
router.put('/team/:userId/role', ...requireAdmin, async (req, res) => {
  try {
    if (!['admin', 'super_admin'].includes(req.user?.role)) {
      return res.status(403).json({ success: false, message: 'Only Admin or Super Admin can update roles' });
    }
    const nextRole = String(req.body?.role || '').trim();
    const allowed = ['user', 'admin', 'super_admin', 'content_editor', 'support_agent'];
    if (!allowed.includes(nextRole)) {
      return res.status(400).json({ success: false, message: 'Invalid role' });
    }
    if (nextRole === 'super_admin' && req.user?.role !== 'super_admin') {
      return res.status(403).json({ success: false, message: 'Only Super Admin can assign Super Admin role' });
    }
    const User = require('../models/user.model');
    const updated = await User.findByIdAndUpdate(
      req.params.userId,
      { $set: { role: nextRole } },
      { new: true }
    ).select('fullname email role status');
    if (!updated) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    return res.json({ success: true, data: updated, message: `Updated role to ${nextRole}` });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || 'Failed to update role' });
  }
});

/**
 * @route   POST /api/admin/settings/booking-policy/run-auto-cancel
 * @desc    Manually trigger unpaid booking warning emails/push & auto-cancellation check
 * @access  Private (Admin only)
 */
router.post('/settings/booking-policy/run-auto-cancel', ...requireAdmin, async (req, res) => {
  try {
    const { processExpiredUnpaidBookings } = require('../services/unpaidAutoCancel.service');
    const summary = await processExpiredUnpaidBookings();
    return res.json({
      success: true,
      data: summary,
      message: summary?.skipped
        ? 'Auto-cancel check is already running.'
        : `Completed: ${summary.warningsSent} 24h warning(s), ${summary.urgentWarningsSent} 2h urgent warning(s), ${summary.cancelled} booking(s) cancelled.`
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || 'Failed to run auto-cancel check' });
  }
});

/**
 * @route   DELETE /api/v1/admin/users/:userId
 * @desc    Delete user (soft delete)
 * @access  Private (Admin & Super Admin)
 */
router.delete('/users/:userId',
  ...requireAdmin,
  userDeleteValidation,
  validateRequest,
  adminDashboardController.deleteUser
);

// ========== BOOKING MANAGEMENT ==========
/**
 * @route   GET /api/v1/admin/bookings
 * @desc    Get all bookings with filters
 * @access  Private (Admin only)
 */
router.get('/bookings',
  ...requireAdmin,
  [
    ...paginationValidation,
    ...dateRangeValidation,
    query('status')
      .optional({ checkFalsy: true })
      .isIn(['pending', 'confirmed', 'completed', 'cancelled'])
      .withMessage('Invalid status'),
    query('hotelId')
      .optional({ checkFalsy: true })
      .isMongoId()
      .withMessage('Valid hotel ID required'),
    query('userId')
      .optional({ checkFalsy: true })
      .isMongoId()
      .withMessage('Valid user ID required'),
    query('search')
      .optional({ checkFalsy: true })
      .trim(),
    query('sortBy')
      .optional({ checkFalsy: true })
      .isString(),
    query('sortOrder')
      .optional({ checkFalsy: true })
      .isIn(['asc', 'desc'])
  ],
  validateRequest,
  adminDashboardController.getAllBookings
);

/**
 * @route   GET /api/v1/admin/bookings/:bookingId
 * @desc    Get specific booking details
 * @access  Private (Admin only)
 */
router.get('/bookings/:bookingId',
  ...requireAdmin,
  [param('bookingId').isMongoId().withMessage('Valid booking ID is required')],
  validateRequest,
  adminDashboardController.getBookingDetails
);

/**
 * @route   PUT /api/v1/admin/bookings/:bookingId/status
 * @desc    Update booking status
 * @access  Private (Admin only)
 */
router.put('/bookings/:bookingId/status',
  ...requireAdmin,
  bookingStatusValidation,
  validateRequest,
  adminDashboardController.updateBookingStatus
);

/**
 * @route   POST /api/v1/admin/bookings/:bookingId/send-hcn
 * @desc    Save HCN and email it personally to the customer
 * @access  Private (Admin only)
 */
router.post('/bookings/:bookingId/send-hcn',
  ...requireAdmin,
  [param('bookingId').isMongoId().withMessage('Valid booking ID is required')],
  validateRequest,
  adminDashboardController.sendBookingHcnEmail
);

/**
 * @route   PUT /api/v1/admin/bookings/:bookingId/cancellation-override
 * @desc    Manually override (or reset) a booking's customer free-cancellation deadline & auto-cancel time
 * @access  Private (Admin only)
 */
router.put('/bookings/:bookingId/cancellation-override',
  ...requireAdmin,
  [param('bookingId').isMongoId().withMessage('Valid booking ID is required')],
  validateRequest,
  adminDashboardController.updateBookingCancellationOverride
);

// ========== HOTEL MANAGEMENT ==========
/**
 * @route   GET /api/v1/admin/hotels
 * @desc    Get all hotels with filters
 * @access  Private (Admin only)
 */
router.get('/hotels',
  ...requireAdmin,
  [
    ...paginationValidation,
    query('search')
      .optional({ checkFalsy: true })
      .trim(),
    query('status')
      .optional({ checkFalsy: true })
      .isIn(['active', 'inactive', 'pending', 'rejected'])
      .withMessage('Invalid status'),
    query('city')
      .optional({ checkFalsy: true })
      .trim(),
    query('rating')
      .optional({ checkFalsy: true })
      .isInt({ min: 1, max: 5 })
      .withMessage('Rating must be between 1 and 5'),
    query('sortBy')
      .optional({ checkFalsy: true })
      .isString(),
    query('sortOrder')
      .optional({ checkFalsy: true })
      .isIn(['asc', 'desc'])
  ],
  validateRequest,
  adminDashboardController.getAllHotels
);

/**
 * @route   GET /api/v1/admin/hotels/:hotelId
 * @desc    Get specific hotel details with statistics
 * @access  Private (Admin only)
 */
router.get('/hotels/:hotelId',
  ...requireAdmin,
  [param('hotelId').isMongoId().withMessage('Valid hotel ID is required')],
  validateRequest,
  adminDashboardController.getHotelDetails
);

/**
 * @route   POST /api/v1/admin/hotels
 * @desc    Create new hotel
 * @access  Private (Admin only)
 */
router.post('/hotels',
  ...requireAdmin,
  hotelValidation,
  validateRequest,
  adminDashboardController.createHotel
);

/**
 * @route   PUT /api/v1/admin/hotels/:hotelId
 * @desc    Update hotel information
 * @access  Private (Admin only)
 */
router.put('/hotels/:hotelId',
  ...requireAdmin,
  [
    param('hotelId').isMongoId().withMessage('Valid hotel ID is required'),
    ...hotelValidation
  ],
  validateRequest,
  adminDashboardController.updateHotel
);

/**
 * @route   PUT /api/v1/admin/hotels/:hotelId/status
 * @desc    Update hotel status
 * @access  Private (Admin only)
 */
router.put('/hotels/:hotelId/status',
  ...requireAdmin,
  hotelStatusValidation,
  validateRequest,
  adminDashboardController.updateHotelStatus
);

// ========== PAYMENT MANAGEMENT ==========
/**
 * @route   GET /api/admin/payments/pay-on-site
 * @desc    Get all pay-on-site bookings
 * @access  Private (Admin only)
 */
router.get('/payments/pay-on-site',
  ...requireAdmin,
  [
    ...paginationValidation,
    ...dateRangeValidation,
    query('search').optional({ checkFalsy: true }).trim(),
    query('sortBy').optional({ checkFalsy: true }).isString(),
    query('sortOrder').optional({ checkFalsy: true }).isIn(['asc', 'desc'])
  ],
  validateRequest,
  adminDashboardController.getPayOnSiteBookings
);

/**
 * @route   PUT /api/admin/payments/:paymentId/mark-paid
 * @desc    Mark pay-on-site payment as paid
 * @access  Private (Admin only)
 */
router.put('/payments/:paymentId/mark-paid',
  ...requireAdmin,
  [param('paymentId').isMongoId().withMessage('Valid payment ID is required')],
  validateRequest,
  adminDashboardController.markPayOnSiteAsPaid
);

/**
 * @route   GET /api/v1/admin/payments
 * @desc    Get all payments with filters
 * @access  Private (Admin only)
 */
router.get('/payments',
  ...requireAdmin,
  [
    ...paginationValidation,
    ...dateRangeValidation,
    query('status')
      .optional({ checkFalsy: true })
      .isIn(['pending', 'completed', 'failed', 'refunded', 'cancelled'])
      .withMessage('Invalid payment status'),
    query('method')
      .optional({ checkFalsy: true })
      .trim(),
    query('userId')
      .optional({ checkFalsy: true })
      .isMongoId()
      .withMessage('Valid user ID required'),
    query('search')
      .optional({ checkFalsy: true })
      .trim(),
    query('sortBy')
      .optional({ checkFalsy: true })
      .isString(),
    query('sortOrder')
      .optional({ checkFalsy: true })
      .isIn(['asc', 'desc'])
  ],
  validateRequest,
  adminDashboardController.getAllPayments
);

/**
 * @route   GET /api/v1/admin/payments/:paymentId
 * @desc    Get specific payment details
 * @access  Private (Admin only)
 */
router.get('/payments/:paymentId',
  ...requireAdmin,
  [param('paymentId').isMongoId().withMessage('Valid payment ID is required')],
  validateRequest,
  adminDashboardController.getPaymentDetails
);

/**
 * @route   POST /api/v1/admin/payments/:paymentId/refund
 * @desc    Process payment refund
 * @access  Private (Admin only)
 */
router.post('/payments/:paymentId/refund',
  ...requireAdmin,
  refundValidation,
  validateRequest,
  adminDashboardController.processRefund
);

// ========== SUPPORT MANAGEMENT ==========
/**
 * @route   GET /api/v1/admin/support/tickets
 * @desc    Get all support tickets
 * @access  Private (Admin only)
 */
router.get('/support/tickets',
  ...requireAdmin,
  [
    ...paginationValidation,
    query('status').optional({ checkFalsy: true }).isIn(['open', 'in_progress', 'resolved', 'closed']).withMessage('Invalid status'),
    query('priority').optional({ checkFalsy: true }).isIn(['low', 'medium', 'high', 'urgent']).withMessage('Invalid priority'),
    query('category').optional({ checkFalsy: true }).isIn(['booking', 'payment', 'technical', 'general', 'complaint']).withMessage('Invalid category'),
    query('assignedTo').optional({ checkFalsy: true }).isMongoId().withMessage('Valid user ID required'),
    query('sortBy').optional({ checkFalsy: true }).isString(),
    query('sortOrder').optional({ checkFalsy: true }).isIn(['asc', 'desc'])
  ],
  validateRequest,
  adminDashboardController.getAllSupportTickets
);

/**
 * @route   GET /api/v1/admin/support/tickets/:ticketId
 * @desc    Get specific support ticket details
 * @access  Private (Admin only)
 */
router.get('/support/tickets/:ticketId',
  ...requireAdmin,
  [param('ticketId').isMongoId().withMessage('Valid ticket ID is required')],
  validateRequest,
  adminDashboardController.getSupportTicketDetails
);

/**
 * @route   PUT /api/v1/admin/support/tickets/:ticketId
 * @desc    Update support ticket
 * @access  Private (Admin only)
 */
router.put('/support/tickets/:ticketId',
  ...requireAdmin,
  ticketUpdateValidation,
  validateRequest,
  adminDashboardController.updateSupportTicket
);

/**
 * @route   POST /api/v1/admin/support/tickets/:ticketId/responses
 * @desc    Add response to support ticket
 * @access  Private (Admin only)
 */
router.post('/support/tickets/:ticketId/responses',
  ...requireAdmin,
  ticketResponseValidation,
  validateRequest,
  adminDashboardController.addTicketResponse
);

// ========== ADMIN BOOK-ON-BEHALF, QUICK USER & REASSIGN ==========
router.post('/users/quick-create',
  ...requireAdmin,
  adminDashboardController.quickCreateUser
);

router.post('/bookings/manual',
  ...requireAdmin,
  adminDashboardController.createManualBooking
);

router.patch('/bookings/:bookingId/assign-user',
  ...requireAdmin,
  [
    param('bookingId').isMongoId().withMessage('Valid booking ID required'),
    body('userId').isMongoId().withMessage('Valid user ID required')
  ],
  validateRequest,
  adminDashboardController.assignBookingToUser
);

// ========== CREATE USER (CMS ONLY) ==========
const AdminUserModel = require('../models/user.model');
const cryptoModule = require('crypto');

router.get('/users/export', ...requireAdmin, async (req, res) => {
  try {
    const q = { isDeleted: { $ne: true } };
    if (req.query.role && req.query.role !== 'all') q.role = String(req.query.role).trim();
    if (req.query.status === 'locked') q.accountLockedUntil = { $gt: new Date() };
    else if (req.query.status === 'unverified') q.isEmailVerified = { $ne: true };
    else if (req.query.status && req.query.status !== 'all') q.status = String(req.query.status).trim();

    const users = await AdminUserModel.find(q)
      .select('fullname email phone role status isEmailVerified twoFactorEnabled accountLockedUntil lastLoginAt createdAt')
      .sort({ createdAt: -1 })
      .limit(5000)
      .lean();

    const esc = (v) => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const now = Date.now();
    const lines = [
      'Name,Email,Phone,Role,Status,EmailVerified,2FA,Locked,LastLogin,Joined',
      ...users.map((u) => [
        `${u.fullname?.firstname || ''} ${u.fullname?.lastname || ''}`.trim(),
        u.email || '',
        u.phone || '',
        u.role || 'user',
        u.status || 'active',
        u.isEmailVerified ? 'Yes' : 'No',
        u.twoFactorEnabled ? 'Enabled' : 'Off',
        u.accountLockedUntil && new Date(u.accountLockedUntil).getTime() > now ? 'Locked' : 'No',
        u.lastLoginAt ? new Date(u.lastLoginAt).toISOString() : '',
        u.createdAt ? new Date(u.createdAt).toISOString() : '',
      ].map(esc).join(','))
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="telitrip-users-${Date.now()}.csv"`);
    return res.send(lines.join('\n'));
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || 'Failed to export users' });
  }
});

router.post('/users/:userId/unlock', ...requireAdmin, [param('userId').isMongoId()], validateRequest, async (req, res) => {
  try {
    const updated = await AdminUserModel.findByIdAndUpdate(
      req.params.userId,
      { $set: { failedLoginAttempts: 0 }, $unset: { accountLockedUntil: 1 } },
      { new: true }
    ).select('fullname email status failedLoginAttempts accountLockedUntil');
    if (!updated) return res.status(404).json({ success: false, message: 'User not found' });
    return res.json({ success: true, data: updated, message: 'Account unlocked and failed login counter reset.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || 'Failed to unlock account' });
  }
});

router.post('/users/:userId/send-password-reset', ...requireAdmin, [param('userId').isMongoId()], validateRequest, async (req, res) => {
  try {
    const user = await AdminUserModel.findById(req.params.userId);
    if (!user || user.isDeleted) return res.status(404).json({ success: false, message: 'User not found' });
    if (user.role === 'super_admin' && req.user.role !== 'super_admin') {
      return res.status(403).json({ success: false, message: 'Only a super admin can reset a super admin password.' });
    }
    const rawToken = cryptoModule.randomBytes(32).toString('hex');
    user.passwordResetToken = cryptoModule.createHash('sha256').update(rawToken).digest('hex');
    user.passwordResetExpires = Date.now() + 30 * 60 * 1000;
    await user.save({ validateBeforeSave: false });
    const emailService = require('../services/email.service');
    await emailService.sendPasswordResetEmail(user, rawToken);
    return res.json({ success: true, message: `Password reset link sent to ${user.email}` });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || 'Failed to send password reset email' });
  }
});

router.post('/users/:userId/revoke-sessions', ...requireAdmin, [param('userId').isMongoId()], validateRequest, async (req, res) => {
  try {
    const target = await AdminUserModel.findById(req.params.userId).select('role');
    if (!target) return res.status(404).json({ success: false, message: 'User not found' });
    if (target.role === 'super_admin' && req.user.role !== 'super_admin') {
      return res.status(403).json({ success: false, message: 'Only a super admin can revoke super admin sessions.' });
    }
    await AdminUserModel.findByIdAndUpdate(req.params.userId, { $inc: { tokenVersion: 1 } });
    return res.json({ success: true, message: 'All active sessions for this user have been revoked.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || 'Failed to revoke sessions' });
  }
});

router.post('/users/:userId/disable-2fa', ...requireAdmin, [param('userId').isMongoId()], validateRequest, async (req, res) => {
  try {
    const target = await AdminUserModel.findById(req.params.userId).select('role');
    if (!target) return res.status(404).json({ success: false, message: 'User not found' });
    if (target.role === 'super_admin' && req.user.role !== 'super_admin') {
      return res.status(403).json({ success: false, message: 'Only a super admin can reset super admin 2FA.' });
    }
    await AdminUserModel.findByIdAndUpdate(req.params.userId, {
      $set: { twoFactorEnabled: false, twoFactorBackupCodes: [] },
      $unset: { twoFactorSecret: 1 }
    });
    return res.json({ success: true, message: '2FA has been reset for this user.' });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message || 'Failed to disable 2FA' });
  }
});

router.post('/users', ...requireAdmin, async (req, res) => {
  try {
    const { firstname, lastname, email, password, phone, role, sendInviteEmail } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanFirst = String(firstname || '').trim();
    const cleanLast = String(lastname || '').trim();
    const allowedRoles = ['user', 'agent', 'partner', 'support_agent', 'content_editor', 'admin'];
    if (req.user.role === 'super_admin') allowedRoles.push('super_admin');
    const resolvedRole = allowedRoles.includes(role) ? role : 'user';

    if (!cleanEmail || !cleanFirst) {
      return res.status(400).json({ success: false, message: 'First name and valid email are required.' });
    }
    let finalPassword = password ? String(password).trim() : '';
    if (!sendInviteEmail && !/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(finalPassword)) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters and include a letter and a number (or check Send Welcome & Set-Password Email).'
      });
    }
    if (!finalPassword) {
      finalPassword = `Tt${cryptoModule.randomBytes(12).toString('hex')}9`;
    }

    const existing = await AdminUserModel.findOne({ email: cleanEmail });
    if (existing && !existing.isDeleted) {
      return res.status(400).json({ success: false, message: 'A user with this email already exists.' });
    }

    let created;
    if (existing && existing.isDeleted) {
      existing.fullname = { firstname: cleanFirst, lastname: cleanLast || 'User' };
      existing.password = finalPassword;
      existing.phone = phone ? String(phone).trim() : undefined;
      existing.role = resolvedRole;
      existing.status = 'active';
      existing.isActive = true;
      existing.isEmailVerified = !sendInviteEmail;
      existing.isDeleted = false;
      existing.deletedAt = undefined;
      existing.deletedBy = undefined;
      existing.deletionReason = undefined;
      existing.tokenVersion = (existing.tokenVersion || 0) + 1;
      created = await existing.save();
    } else {
      created = await AdminUserModel.create({
        fullname: { firstname: cleanFirst, lastname: cleanLast || 'User' },
        email: cleanEmail,
        password: finalPassword,
        phone: phone ? String(phone).trim() : undefined,
        role: resolvedRole,
        status: 'active',
        isActive: true,
        isEmailVerified: !sendInviteEmail
      });
    }

    if (sendInviteEmail) {
      const rawToken = cryptoModule.randomBytes(32).toString('hex');
      created.passwordResetToken = cryptoModule.createHash('sha256').update(rawToken).digest('hex');
      created.passwordResetExpires = Date.now() + 24 * 60 * 60 * 1000;
      await created.save({ validateBeforeSave: false });
      try {
        const emailService = require('../services/email.service');
        await emailService.sendPasswordResetEmail(created, rawToken);
      } catch (mailErr) {
        console.warn('[Admin] Invite email warning:', mailErr.message);
      }
    }

    const safeUser = created.toObject();
    delete safeUser.password;
    return res.status(201).json({
      success: true,
      data: safeUser,
      message: sendInviteEmail ? 'User created and set-password invite email sent!' : 'User created successfully'
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || 'Failed to create user' });
  }
});

// ========== BULK ACTIONS ==========
/**
 * @route   POST /api/admin/users/bulk/:action
 * @desc    Bulk update users (activate/deactivate/delete)
 * @access  Private (Admin only)
 */
router.post('/users/bulk/:action',
  ...requireAdmin,
  [
    param('action').isIn(['activate', 'deactivate', 'delete']).withMessage('Invalid action'),
    body('userIds').isArray({ min: 1 }).withMessage('User IDs array required'),
    body('userIds.*').isMongoId().withMessage('Each user ID must be valid')
  ],
  validateRequest,
  adminDashboardController.bulkUpdateUsers
);

/**
 * @route   POST /api/admin/bookings/bulk/:action
 * @desc    Bulk update bookings (approve/reject)
 * @access  Private (Admin only)
 */
router.post('/bookings/bulk/:action',
  ...requireAdmin,
  [
    param('action').isIn(['approve', 'reject']).withMessage('Invalid action'),
    body('bookingIds').isArray({ min: 1 }).withMessage('Booking IDs array required'),
    body('bookingIds.*').isMongoId().withMessage('Each booking ID must be valid')
  ],
  validateRequest,
  adminDashboardController.bulkUpdateBookings
);

/**
 * @route   POST /api/admin/hotels/bulk/:action
 * @desc    Bulk update hotels (approve/reject/delete)
 * @access  Private (Admin only)
 */
router.post('/hotels/bulk/:action',
  ...requireAdmin,
  [
    param('action').isIn(['approve', 'reject', 'delete']).withMessage('Invalid action'),
    body('hotelIds').isArray({ min: 1 }).withMessage('Hotel IDs array required'),
    body('hotelIds.*').isMongoId().withMessage('Each hotel ID must be valid')
  ],
  validateRequest,
  adminDashboardController.bulkUpdateHotels
);

/**
 * @route   POST /api/admin/support/tickets/bulk/:action
 * @desc    Bulk update support tickets (close)
 * @access  Private (Admin only)
 */
router.post('/support/tickets/bulk/:action',
  ...requireAdmin,
  [
    param('action').isIn(['close']).withMessage('Invalid action'),
    body('ticketIds').isArray({ min: 1 }).withMessage('Ticket IDs array required'),
    body('ticketIds.*').isMongoId().withMessage('Each ticket ID must be valid')
  ],
  validateRequest,
  adminDashboardController.bulkUpdateTickets
);

/**
 * @route   POST /api/admin/export/bulk
 * @desc    Bulk export data
 * @access  Private (Admin only)
 */
router.post('/export/bulk',
  ...requireAdmin,
  [
    body('type').isIn(['users', 'bookings', 'hotels', 'payments', 'support']).withMessage('Invalid type'),
    body('ids').isArray({ min: 1 }).withMessage('IDs array required'),
    body('ids.*').isMongoId().withMessage('Each ID must be valid')
  ],
  validateRequest,
  adminDashboardController.bulkExport
);

/**
 * @route   POST /api/admin/email/bulk
 * @desc    Send bulk emails
 * @access  Private (Admin only)
 */
router.post('/email/bulk',
  ...requireAdmin,
  [
    body('type').isIn(['users', 'bookings', 'hotels', 'payments', 'support']).withMessage('Invalid type'),
    body('ids').isArray({ min: 1 }).withMessage('IDs array required'),
    body('ids.*').isMongoId().withMessage('Each ID must be valid'),
    body('subject').trim().notEmpty().withMessage('Subject required'),
    body('message').trim().notEmpty().withMessage('Message required')
  ],
  validateRequest,
  adminDashboardController.bulkEmail
);

// ========== ANALYTICS & REPORTS ==========
/**
 * @route   GET /api/v1/admin/analytics
 * @desc    Get comprehensive analytics data
 * @access  Private (Admin only)
 */
router.get('/analytics',
  ...requireAdmin,
  [
    ...dateRangeValidation,
    query('type').optional().isIn(['revenue', 'bookings', 'users', 'hotels']).withMessage('Invalid analytics type')
  ],
  validateRequest,
  adminDashboardController.getAnalytics
);

/**
 * @route   GET /api/v1/admin/reports/export
 * @desc    Export data in various formats (CSV, Excel, PDF)
 * @access  Private (Admin only)
 */
router.get('/reports/export',
  ...requireAdmin,
  [
    ...dateRangeValidation,
    query('type').isIn(['users', 'bookings', 'payments', 'hotels']).withMessage('Export type is required'),
    query('format').optional().isIn(['csv', 'excel', 'pdf']).withMessage('Invalid export format')
  ],
  validateRequest,
  adminDashboardController.exportData
);

// ========== EMAIL SETTINGS ==========
/**
 * @route   GET /api/v1/admin/settings/email
 * @desc    Get email SMTP settings
 * @access  Private (Admin only)
 */
router.get('/settings/email',
  ...requireAdmin,
  adminDashboardController.getEmailSettings
);

/**
 * @route   PUT /api/v1/admin/settings/email
 * @desc    Update email SMTP settings
 * @access  Private (Admin only)
 */
router.put('/settings/email',
  ...requireAdmin,
  adminDashboardController.updateEmailSettings
);

// ========== WHATSAPP SETTINGS ==========
const SystemSettings = require('../models/systemsetting.model');

router.get('/settings/whatsapp', ...requireAdmin, async (req, res) => {
  try {
    const doc = await SystemSettings.findOne({ key: 'whatsapp_settings' }).lean();
    res.json({
      success: true,
      data: doc?.value || {
        enabled: false,
        phoneNumber: '',
        defaultMessage: 'Hello! I would like to inquire about a booking on Telitrip.',
        businessName: 'Telitrip Support',
        greetingText: 'Chat with us on WhatsApp',
        position: 'bottom-right'
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to load WhatsApp settings' });
  }
});

router.put('/settings/whatsapp', ...requireAdmin, async (req, res) => {
  try {
    const { enabled, phoneNumber, chatUrl, defaultMessage, businessName, greetingText, position } = req.body;
    const cleanPhone = String(phoneNumber || '').replace(/[^0-9+]/g, '');
    const value = {
      enabled: Boolean(enabled),
      phoneNumber: cleanPhone,
      chatUrl: String(chatUrl || '').trim().slice(0, 300),
      defaultMessage: String(defaultMessage || 'Hello! I would like to inquire about a booking on Telitrip.').slice(0, 500),
      businessName: String(businessName || 'Telitrip Support').slice(0, 80),
      greetingText: String(greetingText || 'Chat with us on WhatsApp').slice(0, 120),
      position: position === 'bottom-left' ? 'bottom-left' : 'bottom-right'
    };
    const updated = await SystemSettings.findOneAndUpdate(
      { key: 'whatsapp_settings' },
      { key: 'whatsapp_settings', value, category: 'general', isActive: true, lastModifiedBy: req.user?._id },
      { upsert: true, new: true }
    );
    res.json({ success: true, data: updated.value, message: 'WhatsApp settings saved' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to save WhatsApp settings' });
  }
});

// ========== HERO CMS & MEDIA UPLOAD SETTINGS ==========
const multer = require('multer');
const path = require('path');
const { saveHeroMedia } = require('../services/heroMedia.service');

const heroMediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 30 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const okImg = file.mimetype.startsWith('image/') && ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext);
    const okVid = file.mimetype.startsWith('video/') && ['.mp4', '.webm', '.mov'].includes(ext);
    if (okImg || okVid) return cb(null, true);
    cb(new Error('Only JPG, PNG, WebP, GIF images or MP4, WebM, MOV videos are allowed.'));
  }
});

function hasValidHeroMediaMagicBytes(buffer, mimetype = '') {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return false;
  const mt = String(mimetype || '').toLowerCase();
  if (mt === 'image/jpeg' || mt === 'image/jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mt === 'image/png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
      buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
    );
  }
  if (mt === 'image/gif') {
    return buffer.slice(0, 4).toString('ascii') === 'GIF8';
  }
  if (mt === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
      buffer.slice(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mt === 'video/webm') {
    return buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
  }
  if (mt === 'video/mp4' || mt === 'video/quicktime') {
    if (buffer.length < 8) return false;
    const boxType = buffer.slice(4, 8).toString('ascii');
    return ['ftyp', 'moov', 'mdat', 'wide'].includes(boxType);
  }
  return false;
}

router.post('/upload-hero-media', ...requireAdmin, (req, res) => {
  heroMediaUpload.single('media')(req, res, async (err) => {
    if (err) {
      return res.status(400).json({ success: false, message: err.message || 'Upload failed' });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No media file uploaded' });
    }
    if (!hasValidHeroMediaMagicBytes(req.file.buffer, req.file.mimetype)) {
      return res.status(400).json({ success: false, message: 'Unsupported or mismatched hero media binary signature' });
    }
    try {
      const saved = await saveHeroMedia(req.file);
      return res.json({
        success: true,
        url: saved.url,
        mediaType: saved.mediaType,
        storage: saved.storage
      });
    } catch (saveErr) {
      console.error('[HeroUpload] Persistent save failed:', saveErr.message);
      return res.status(500).json({ success: false, message: 'Failed to store hero media' });
    }
  });
});

router.get('/settings/hero', ...requireAdmin, async (req, res) => {
  try {
    const doc = await SystemSettings.findOne({ key: 'hero_settings' }).lean();
    res.json({ success: true, data: doc?.value || null });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to load hero settings' });
  }
});

router.put('/settings/hero', ...requireAdmin, async (req, res) => {
  try {
    const raw = req.body || {};
    const ALLOWED_ANIMATIONS = new Set(['slide-up', 'word-reveal', 'blur-cinematic', 'typewriter-flip']);
    const ALLOWED_TINTS = new Set(['navy', 'charcoal', 'ocean']);
    const ALLOWED_FOCAL = new Set(['center', 'top', 'bottom', 'left', 'right']);
    const clampNum = (val, min, max, fallback) => {
      const n = Number(val);
      if (!Number.isFinite(n)) return fallback;
      return Math.min(max, Math.max(min, n));
    };

    const sanitizeTab = (tab = {}) => {
      const taglines = Array.isArray(tab.taglines)
        ? tab.taglines
            .filter((tl) => tl && (String(tl.primary || '').trim() || String(tl.secondary || '').trim()))
            .slice(0, 8)
            .map((tl) => ({
              primary: String(tl.primary || '').slice(0, 120),
              secondary: String(tl.secondary || '').slice(0, 120),
              subtitle: String(tl.subtitle || '').slice(0, 320)
            }))
        : [];

      const headlinePrimary = taglines.length > 0
        ? taglines[0].primary
        : String(tab.headlinePrimary || '').slice(0, 120);
      const headlineSecondary = taglines.length > 0
        ? taglines[0].secondary
        : String(tab.headlineSecondary || '').slice(0, 120);
      const subtitle = taglines.length > 0
        ? taglines[0].subtitle
        : String(tab.subtitle || '').slice(0, 320);

      const animation = ALLOWED_ANIMATIONS.has(tab.taglineAnimation) ? tab.taglineAnimation : 'slide-up';
      const scrimTint = ALLOWED_TINTS.has(tab.scrimTint) ? tab.scrimTint : 'navy';
      const focalPoint = ALLOWED_FOCAL.has(tab.focalPoint) ? tab.focalPoint : 'center';

      return {
        headlinePrimary,
        headlineSecondary,
        subtitle,
        eyebrow: String(tab.eyebrow || '').slice(0, 80),
        taglines,
        taglineAnimation: animation,
        taglineIntervalMs: Math.round(clampNum(tab.taglineIntervalMs, 3000, 12000, 4500)),
        scrimOpacity: Math.round(clampNum(tab.scrimOpacity, 0, 80, 48)),
        scrimTint,
        focalPoint,
        posterUrl: String(tab.posterUrl || '').trim().slice(0, 500),
        playbackRate: Number(clampNum(tab.playbackRate, 0.5, 1.5, 1).toFixed(2)),
        videoLoop: tab.videoLoop !== false,
        mediaType: tab.mediaType === 'video' ? 'video' : 'images',
        videoUrl: String(tab.videoUrl || '').trim().slice(0, 500),
        mobileVideoUrl: String(tab.mobileVideoUrl || '').trim().slice(0, 500),
        images: Array.isArray(tab.images)
          ? tab.images
              .filter((img) => img && String(img.url || '').trim())
              .slice(0, 10)
              .map((img) => ({
                url: String(img.url).trim().slice(0, 500),
                title: String(img.title || '').slice(0, 100)
              }))
          : []
      };
    };
    const value = {
      stays: sanitizeTab(raw.stays),
      transfers: sanitizeTab(raw.transfers),
      experiences: sanitizeTab(raw.experiences)
    };
    const updated = await SystemSettings.findOneAndUpdate(
      { key: 'hero_settings' },
      { key: 'hero_settings', value, category: 'general', isActive: true, lastModifiedBy: req.user?._id },
      { upsert: true, new: true }
    );
    res.json({ success: true, data: updated.value, message: 'Hero settings saved' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to save hero settings' });
  }
});

// ========== ANNOUNCEMENT BAR SETTINGS ==========
router.get('/settings/announcement', ...requireAdmin, async (req, res) => {
  try {
    const doc = await SystemSettings.findOne({ key: 'announcement_settings' }).lean();
    res.json({
      success: true,
      data: doc?.value || { enabled: false, text: '', linkText: '', linkUrl: '', style: 'gradient' }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to load announcement settings' });
  }
});

router.put('/settings/announcement', ...requireAdmin, async (req, res) => {
  try {
    const { enabled, text, linkText, linkUrl, style } = req.body || {};
    const allowedStyles = ['gradient', 'dark', 'amber', 'emerald'];
    const value = {
      enabled: Boolean(enabled),
      text: String(text || '').trim().slice(0, 240),
      linkText: String(linkText || '').trim().slice(0, 60),
      linkUrl: String(linkUrl || '').trim().slice(0, 300),
      style: allowedStyles.includes(style) ? style : 'gradient'
    };
    const updated = await SystemSettings.findOneAndUpdate(
      { key: 'announcement_settings' },
      { key: 'announcement_settings', value, category: 'general', isActive: true, lastModifiedBy: req.user?._id },
      { upsert: true, new: true }
    );
    res.json({ success: true, data: updated.value, message: 'Announcement bar saved' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to save announcement settings' });
  }
});

// ========== CERTIFICATION LOGS ==========
const { getLogs, clearLogs } = require('../services/certificationLogger');

/**
 * GET /api/admin/certification-logs
 * Retrieve Hotelbeds API request/response logs for certification
 */
router.get('/certification-logs', ...requireAdmin, async (req, res) => {
  try {
    const logs = await getLogs();
    res.json({
      success: true,
      count: logs.length,
      logs
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to retrieve certification logs' });
  }
});

/**
 * GET /api/v1/admin/certification-logs/download
 * Direct browser download of hotelbeds_certification_logs.json
 */
router.get('/certification-logs/download', ...requireAdmin, async (req, res) => {
  try {
    const logs = await getLogs();
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="hotelbeds_certification_logs.json"');
    res.send(JSON.stringify(logs, null, 2));
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to download certification logs' });
  }
});

/**
 * DELETE /api/admin/certification-logs
 * Clear certification logs
 */
/**
 * DELETE /api/admin/certification-logs
 * Clear certification logs
 */
router.delete('/certification-logs', ...requireAdmin, async (req, res) => {
  try {
    await clearLogs();
    res.json({ success: true, message: 'Certification logs cleared' });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to clear certification logs' });
  }
});

// ========== HOTEL CONTENT SYNC (Hotelbeds 90% mapping coverage) ==========
/**
 * POST /api/admin/sync-hotels
 * Start full hotel content sync from Hotelbeds Content API
 * @access Private (Admin only)
 */
router.post('/sync-hotels',
  ...requireAdmin,
  [
    body('batchSize').optional().isInt({ min: 50, max: 1000 }).withMessage('Batch size must be 50-1000'),
    body('force').optional().isBoolean().withMessage('Force must be boolean')
  ],
  validateRequest,
  adminDashboardController.startHotelSync
);

/**
 * POST /api/admin/sync-hotels/reset
 * Reset a stuck sync job so a new one can be started
 * @access Private (Admin only)
 */
router.post('/sync-hotels/reset',
  ...requireAdmin,
  adminDashboardController.resetHotelSync
);

/**
 * GET /api/admin/sync-hotels/status
 * Get latest hotel sync status and progress
 * @access Private (Admin only)
 */
router.get('/sync-hotels/status',
  ...requireAdmin,
  adminDashboardController.getHotelSyncStatus
);

/**
 * GET /api/admin/sync-hotels/history
 * Get sync job history
 * @access Private (Admin only)
 */
router.get('/sync-hotels/history',
  ...requireAdmin,
  [
    query('limit').optional().isInt({ min: 1, max: 50 }).withMessage('Limit must be 1-50')
  ],
  validateRequest,
  adminDashboardController.getHotelSyncHistory
);

// ========== STATIC CONTENT SYNC (Hotelbeds recommended item) ==========
/**
 * POST /api/admin/sync-static-content
 * Start static content sync (destinations, boards, chains, categories, etc.)
 * Body: { types?: string[], force?: boolean }
 * @access Private (Admin only)
 */
router.post('/sync-static-content',
  ...requireAdmin,
  [
    body('types').optional().isArray().withMessage('Types must be an array'),
    body('force').optional().isBoolean().withMessage('Force must be boolean')
  ],
  validateRequest,
  adminDashboardController.startStaticSync
);

/**
 * GET /api/admin/static-content-status
 * Get static content sync progress and per-type local counts
 * @access Private (Admin only)
 */
router.get('/static-content-status',
  ...requireAdmin,
  adminDashboardController.getStaticSyncStatus
);
// ========== HOTELBEDS RECONCILIATION & HCN (Recommended items) ==========
/**
 * POST /api/admin/reconcile-bookings
 * Reconcile local bookings with Hotelbeds booking list
 * @access Private (Admin only)
 */
router.post('/reconcile-bookings',
  ...requireAdmin,
  [
    body('startDate').optional().isISO8601(),
    body('endDate').optional().isISO8601(),
    body('filterType').optional().isIn(['CHECKIN', 'CREATION', 'MODIFICATION'])
  ],
  validateRequest,
  adminDashboardController.reconcileBookings
);

/**
 * GET /api/admin/hotelbeds-booking-detail/:reference
 * Fetch single booking detail directly from Hotelbeds (Booking Detail Request)
 * @access Private (Admin only)
 */
router.get('/hotelbeds-booking-detail/:reference',
  ...requireAdmin,
  adminDashboardController.getHotelbedsBookingDetail
);

/**
 * POST /api/admin/poll-hcn
 * Poll Hotelbeds for Hotel Confirmation Numbers
 * @access Private (Admin only)
 */
router.post('/poll-hcn',
  ...requireAdmin,
  [
    body('maxAgeDays').optional().isInt({ min: 1, max: 90 }),
    body('batchSize').optional().isInt({ min: 1, max: 100 })
  ],
  validateRequest,
  adminDashboardController.pollHCN
);

/**
 * GET /api/admin/hcn-summary
 * Get HCN coverage summary
 * @access Private (Admin only)
 */
router.get('/hcn-summary',
  ...requireAdmin,
  adminDashboardController.getHCNSummary
);

// ========== SYNC SETTINGS (Auto-sync schedule) ==========
/**
 * GET /api/admin/sync-settings
 * Get auto-sync configuration
 * @access Private (Admin only)
 */
router.get('/sync-settings',
  ...requireAdmin,
  adminDashboardController.getSyncSettings
);

/**
 * PUT /api/admin/sync-settings
 * Update auto-sync configuration
 * @access Private (Admin only)
 */
router.put('/sync-settings',
  ...requireAdmin,
  [
    body('autoSyncEnabled').optional().isBoolean(),
    body('autoSyncIntervalDays').optional().isInt({ min: 1, max: 30 }),
    body('notifyOnComplete').optional().isBoolean()
  ],
  validateRequest,
  adminDashboardController.updateSyncSettings
);

// ========== AUDIT TRAIL ==========
/**
 * GET /api/admin/audit-logs
 * Get system audit trail and state machine transitions
 * @access Private (Admin only)
 */
router.get('/audit-logs/export',
  ...requireAdmin,
  adminDashboardController.exportAuditLogsCsv
);

router.get('/audit-logs',
  ...requireAdmin,
  adminDashboardController.getAuditLogs
);

// ========== LIVE SYSTEM STATUS (ALL APIS & SERVICES) ==========
/**
 * GET /api/admin/system-status
 * Live health and configuration status for core infrastructure, supplier APIs, and services.
 * Never exposes secrets, API keys, or credentials.
 * @access Private (Admin only)
 */
router.get('/system-status',
  ...requireAdmin,
  async (req, res) => {
    try {
      const mongoose = require('mongoose');
      const { isRedisReady, getRedisStats } = require('../config/redis.config');
      const { hotelbedsBreaker } = require('../utils/hotelbedsCircuitBreaker.util');
      const { getLatencyStats, getRuntimeMetrics } = require('../middlewares/requestMetrics.middleware');
      const { getContainerMemoryInfo } = require('../utils/memoryLimit.util');
      const { getJobsStatus } = require('../utils/jobTracker.util');

      const dbReady = mongoose.connection.readyState === 1;
      const envName = process.env.NODE_ENV || 'development';
      const uptimeSeconds = Math.floor(process.uptime());
      const mem = process.memoryUsage();
      const rssMb = Math.round(mem.rss / (1024 * 1024));
      const heapUsedMb = Math.round(mem.heapUsed / (1024 * 1024));
      const { limitMb, recommendedHeapMb, source: memorySource } = getContainerMemoryInfo();
      const usagePercent = limitMb > 0 ? Math.round((rssMb / limitMb) * 100) : 0;
      const memory = { rssMb, heapUsedMb, limitMb, heapLimitMb: recommendedHeapMb, usagePercent, source: memorySource };
      const latency = getLatencyStats();
      const runtime = getRuntimeMetrics();
      const redisStats = getRedisStats();
      const jobs = getJobsStatus();

      const formatUptime = (sec) => {
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        if (h > 0) return `${h}h ${m}m`;
        return `${m}m ${sec % 60}s`;
      };

      const io = req.app.get('io');
      const wsClients = io?.engine?.clientsCount ?? 0;

      const redisConfigured = Boolean(process.env.REDIS_URL);
      const redisOnline = isRedisReady();
      const sentryConfigured = Boolean(process.env.SENTRY_DSN);

      // Supplier / Travel APIs
      const hbEnv = (process.env.HOTELBEDS_ENV || 'test').toUpperCase();
      const hbMtls = Boolean(process.env.HOTELBEDS_MTLS_CERT || process.env.HOTELBEDS_MTLS_CERT_PATH);
      const hbHotelsConfigured = Boolean(process.env.HOTELBEDS_API_KEY && process.env.HOTELBEDS_SECRET);
      const hbBreakerState = hotelbedsBreaker?.state || 'CLOSED';
      const hbHotelsStatus = !hbHotelsConfigured
        ? 'unconfigured'
        : hbBreakerState === 'OPEN'
        ? 'offline'
        : hbBreakerState === 'HALF_OPEN'
        ? 'warning'
        : 'online';

      const hbTransfersConfigured = Boolean(
        (process.env.TRANSFERS_API_KEY || process.env.HOTELBEDS_API_KEY) &&
        (process.env.TRANSFERS_SECRET || process.env.HOTELBEDS_SECRET)
      );
      const hbActivitiesConfigured = Boolean(
        (process.env.ACTIVITIES_API_KEY || process.env.HOTELBEDS_API_KEY) &&
        (process.env.ACTIVITIES_SECRET || process.env.HOTELBEDS_SECRET)
      );
      const geocodingConfigured = Boolean(process.env.GEOCODING_API_KEY);

      // Payments & Delivery Services
      const hblConfigured = Boolean(
        process.env.HBLPAY_USER_ID &&
        process.env.HBLPAY_PASSWORD &&
        process.env.HBL_PUBLIC_KEY_PEM &&
        process.env.MERCHANT_PRIVATE_KEY_PEM
      );

      let smtpHost = process.env.SMTP_HOST || process.env.EMAIL_HOST || '';
      try {
        const emailDoc = await SystemSettings.findOne({ key: 'email_settings' }).lean();
        if (emailDoc?.value?.host) smtpHost = emailDoc.value.host;
        else if (emailDoc?.value?.smtpHost) smtpHost = emailDoc.value.smtpHost;
      } catch {
        // Fallback to env-only detection
      }
      const smtpLabel = smtpHost ? String(smtpHost).trim() : '';

      const cloudinaryReady =
        String(process.env.CLOUDINARY_ENABLED || '').toLowerCase() === 'true' &&
        Boolean(process.env.CLOUDINARY_CLOUD_NAME) &&
        Boolean(process.env.CLOUDINARY_API_KEY) &&
        Boolean(process.env.CLOUDINARY_API_SECRET);

      const vapidConfigured = Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

      const p95 = latency?.p95Ms;
      let overall = 'online';
      if (!dbReady) {
        overall = 'offline';
      } else if (
        (redisConfigured && !redisOnline) ||
        hbBreakerState === 'OPEN' ||
        hbBreakerState === 'HALF_OPEN' ||
        (typeof p95 === 'number' && p95 >= 2000) ||
        usagePercent >= 84 ||
        runtime.cpuPercent >= 85 ||
        runtime.error5xxRatePct >= 10
      ) {
        overall = 'warning';
      }

      return res.json({
        success: true,
        data: {
          overall,
          timestamp: new Date().toISOString(),
          uptimeSeconds,
          memory,
          latency,
          runtime,
          redisStats,
          jobs,
          services: {
            api: {
              status: 'online',
              detail: `${envName} · ${formatUptime(uptimeSeconds)}`,
              uptimeSeconds,
              memory,
            },
            database: {
              status: dbReady ? 'online' : 'offline',
              detail: dbReady ? 'MongoDB Atlas' : 'Disconnected',
            },
            redis: {
              status: !redisConfigured ? 'unconfigured' : (redisOnline ? 'online' : 'offline'),
              detail: !redisConfigured ? 'Not configured' : (redisOnline ? 'Upstash connected' : 'Disconnected'),
            },
            websocket: {
              status: io ? 'online' : 'offline',
              detail: `${wsClients} connected`,
              clients: wsClients,
            },
            sentry: {
              status: sentryConfigured ? 'online' : 'unconfigured',
              detail: sentryConfigured ? 'Error tracking active' : 'Not configured',
            },
            hotelbedsHotels: {
              status: hbHotelsStatus,
              detail: !hbHotelsConfigured
                ? 'Not configured'
                : `${hbEnv} · ${hbMtls ? 'mTLS' : 'TLS'}${hbBreakerState !== 'CLOSED' ? ` · ${hbBreakerState}` : ''}`,
              breakerState: hbBreakerState,
            },
            hotelbedsTransfers: {
              status: hbTransfersConfigured ? 'online' : 'unconfigured',
              detail: hbTransfersConfigured ? `${hbEnv} API` : 'Not configured',
            },
            hotelbedsActivities: {
              status: hbActivitiesConfigured ? 'online' : 'unconfigured',
              detail: hbActivitiesConfigured ? `${hbEnv} API` : 'Not configured',
            },
            geocoding: {
              status: geocodingConfigured ? 'online' : 'warning',
              detail: geocodingConfigured ? 'OpenCage' : 'Nominatim fallback',
            },
            hblpay: {
              status: hblConfigured ? 'online' : 'unconfigured',
              detail: hblConfigured
                ? (envName === 'production' ? 'Production' : 'Sandbox')
                : 'Not configured',
            },
            emailSmtp: {
              status: smtpLabel ? 'online' : 'unconfigured',
              detail: smtpLabel || 'Not configured',
            },
            mediaStorage: {
              status: cloudinaryReady ? 'online' : (dbReady ? 'online' : 'offline'),
              detail: cloudinaryReady ? 'Cloudinary CDN' : (dbReady ? 'MongoDB GridFS' : 'Unavailable'),
            },
            webPush: {
              status: vapidConfigured ? 'online' : 'unconfigured',
              detail: vapidConfigured ? 'VAPID active' : 'Not configured',
            },
          },
        },
      });
    } catch (error) {
      console.error('System status error:', error);
      return res.status(500).json({ success: false, message: 'Failed to retrieve system status' });
    }
  }
);

module.exports = router;
