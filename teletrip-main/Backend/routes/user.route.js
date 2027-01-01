const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const { body } = require('express-validator');
const rateLimit = require('express-rate-limit');
const userController = require('../controllers/user.controller');
const authMiddleware = require('../middlewares/auth.middleware');
const { validateRequest } = require('../middlewares/validation.middleware');
const userModel = require('../models/user.model');
const { verifyGoogleIdToken } = require('../utils/googleAuth.util');
const { issueAndSendEmailOtp, verifyEmailOtpForUser } = require('../utils/emailOtp.util');

const getAuthClientIp = (req) => {
  const cfIp = req.headers['cf-connecting-ip'];
  if (cfIp && typeof cfIp === 'string') return cfIp.trim();
  const trueIp = req.headers['true-client-ip'];
  if (trueIp && typeof trueIp === 'string') return trueIp.trim();
  const xff = req.headers['x-forwarded-for'];
  if (xff && typeof xff === 'string') {
    const first = xff.split(',')[0].trim();
    if (first) return first;
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
};

// Strict brute-force protection on authentication & sensitive account endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyGenerator: getAuthClientIp,
  validate: { trustProxy: false, xForwardedForHeader: false },
  message: { success: false, message: 'Too many authentication attempts. Please try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false
});

const STRONG_PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;

router.post(
  '/register',
  authLimiter,
  (_req, res) => {
    return res.status(403).json({
      success: false,
      message: 'Public registration is currently disabled. Accounts are issued by an administrator.'
    });
  }
);

router.post(
  '/login',
  authLimiter,
  [
    body('email').isEmail().withMessage('Invalid Email'),
    body('password').isLength({ min: 6 }).withMessage('Password must be atleast 6 characters long')
  ],
  validateRequest,
  userController.loginUser
);

// Google OAuth Login/Signup Route (cryptographically verified ID token)
router.post('/google-auth', authLimiter, async (req, res) => {
  try {
    const idToken = req.body?.credential || req.body?.idToken;

    if (!idToken || typeof idToken !== 'string') {
      return res.status(400).json({
        success: false,
        message: 'Google ID token (credential) is required'
      });
    }

    let payload;
    try {
      payload = await verifyGoogleIdToken(idToken);
    } catch (verifyErr) {
      if (verifyErr.code === 'GOOGLE_OAUTH_NOT_CONFIGURED' || verifyErr.code === 'GOOGLE_JWKS_FETCH_FAILED' || verifyErr.code === 'GOOGLE_JWKS_EMPTY') {
        return res.status(503).json({
          success: false,
          message: verifyErr.code === 'GOOGLE_OAUTH_NOT_CONFIGURED'
            ? 'Google authentication is not configured'
            : 'Unable to verify Google credentials at this time'
        });
      }
      const status = verifyErr.statusCode || 401;
      return res.status(status).json({
        success: false,
        message: verifyErr.message || 'Invalid Google ID token'
      });
    }

    const googleId = payload.sub;
    const email = String(payload.email).trim().toLowerCase();
    const picture = payload.picture || null;

    let user = await userModel.findOne({ $or: [{ googleId }, { email }] });

    if (user) {
      if (user.isDeleted || (user.status && user.status !== 'active')) {
        return res.status(403).json({
          success: false,
          message: 'Account is not active'
        });
      }

      if (user.googleId && user.googleId !== googleId) {
        return res.status(403).json({
          success: false,
          message: 'Google account does not match the registered user'
        });
      }

      if (user.email && user.email.toLowerCase() !== email) {
        return res.status(403).json({
          success: false,
          message: 'Email does not match the registered Google account'
        });
      }

      const ADMIN_TEAM_ROLES = ['admin', 'super_admin', 'content_editor', 'support_agent'];
      if (ADMIN_TEAM_ROLES.includes(user.role) && !user.googleId) {
        return res.status(403).json({
          success: false,
          message: 'Admin team accounts cannot be auto-linked via Google OAuth'
        });
      }

      if (!user.googleId) {
        user.googleId = googleId;
        user.socialLogins = {
          ...(user.socialLogins || {}),
          google: { id: googleId, email }
        };
        user.isEmailVerified = true;
        if (!user.profilePicture && picture) {
          user.profilePicture = picture;
        }
        await user.save();
      }
    } else {
      return res.status(403).json({
        success: false,
        message: 'Account not found. Public signup is currently disabled — please contact an administrator.'
      });
    }

    if (user.isLocked) {
      return res.status(423).json({
        success: false,
        message: 'Account is temporarily locked due to failed login attempts'
      });
    }

    // Enforce TOTP 2FA challenge before issuing session token or cookies
    if (user.twoFactorEnabled && user.twoFactorSecret) {
      const tempToken = jwt.sign(
        { _id: user._id, purpose: '2fa_challenge' },
        process.env.JWT_SECRET,
        { expiresIn: '5m' }
      );
      return res.status(200).json({
        success: true,
        requires2FA: true,
        tempToken,
        email: user.email,
        data: {
          requires2FA: true,
          tempToken,
          email: user.email
        },
        message: 'Two-factor authentication code required'
      });
    }

    if (typeof user.addLoginHistory === 'function') {
      await user.addLoginHistory(req).catch(() => {});
    }

    const token = user.generateAuthToken();
    const cookieOptions = {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000
    };
    res.cookie('token', token, cookieOptions);
    if (['admin', 'super_admin', 'content_editor', 'support_agent'].includes(user.role)) {
      res.cookie('adminToken', token, cookieOptions);
    }

    return res.status(200).json({
      success: true,
      token,
      user: {
        _id: user._id,
        email: user.email,
        fullname: user.fullname,
        profilePicture: user.profilePicture,
        googleId: user.googleId,
        role: user.role || 'user'
      }
    });
  } catch (error) {
    console.error('Google auth error:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to authenticate with Google'
    });
  }
});

router.get('/profile', authMiddleware.authUser, userController.getUserProfile);
router.post('/logout', authMiddleware.authUser, userController.logoutUser);

// Email OTP Verification
router.post('/send-email-otp', authLimiter, authMiddleware.authUser, async (req, res) => {
  try {
    const user = await userModel.findById(req.user._id);
    const result = await issueAndSendEmailOtp(user);
    return res.status(200).json({ success: true, ...result });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || 'Failed to send verification code.'
    });
  }
});

router.post('/verify-email-otp', authLimiter, authMiddleware.authUser, async (req, res) => {
  try {
    const user = await userModel.findById(req.user._id);
    const result = await verifyEmailOtpForUser(user, req.body?.otp);
    return res.status(200).json({
      success: true,
      message: result.alreadyVerified ? 'Email is already verified.' : 'Email verified successfully!',
      user: result.user.toJSON ? result.user.toJSON() : result.user
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      success: false,
      message: err.message || 'Invalid verification code.'
    });
  }
});

// Dashboard profile & bookings routes
router.put(
  '/profile',
  authMiddleware.authUser,
  [
    body('fullname.firstname').optional().isLength({ min: 3 }).withMessage('First name must be at least 3 characters long'),
    body('fullname.lastname').optional().isLength({ min: 3 }).withMessage('Last name must be at least 3 characters long'),
    body('email').optional().isEmail().withMessage('Please enter a valid email address'),
    body('phone').optional({ checkFalsy: true }).matches(/^\+?[\d\s\-()]{7,20}$/).withMessage('Please enter a valid phone number')
  ],
  validateRequest,
  userController.updateUserProfile
);

router.get('/bookings', authMiddleware.authUser, userController.getUserBookings);
router.get('/bookings/:bookingId', authMiddleware.authUser, userController.getBookingDetails);
router.put('/bookings/:bookingId/cancel', authMiddleware.authUser, userController.cancelBooking);

router.get('/payments', authMiddleware.authUser, userController.getPaymentHistory);

router.put(
  '/preferences',
  authMiddleware.authUser,
  [
    body('emailNotifications').optional().isBoolean().withMessage('Email notifications must be boolean'),
    body('twoFactorAuth').optional().isBoolean().withMessage('Two factor auth must be boolean')
  ],
  validateRequest,
  userController.updateUserPreferences
);

router.delete(
  '/account',
  authLimiter,
  authMiddleware.authUser,
  [
    body('password').notEmpty().withMessage('Password is required for account deletion')
  ],
  validateRequest,
  userController.deleteUserAccount
);

// Change/Set password
router.post(
  '/change-password',
  authLimiter,
  authMiddleware.authUser,
  [
    body('newPassword')
      .matches(STRONG_PASSWORD_RE)
      .withMessage('Password must be at least 8 characters and include a letter and a number')
  ],
  validateRequest,
  userController.changePassword
);

// Revoke all sessions (sign out every device)
router.post('/revoke-all-sessions', authLimiter, authMiddleware.authUser, userController.revokeAllSessions);

// Real TOTP 2FA endpoints
router.post('/2fa/setup', authLimiter, authMiddleware.authUser, userController.setup2FA);
router.post('/2fa/enable', authLimiter, authMiddleware.authUser, userController.enable2FA);
router.post('/2fa/disable', authLimiter, authMiddleware.authUser, userController.disable2FA);
router.post('/2fa/verify-login', authLimiter, userController.verify2FALogin);

// Forgot password
router.post(
  '/forgot-password',
  authLimiter,
  [
    body('email').isEmail().withMessage('Valid email is required')
  ],
  validateRequest,
  userController.forgotPassword
);

// Reset password
router.post(
  '/reset-password/:token',
  authLimiter,
  [
    body('password')
      .matches(STRONG_PASSWORD_RE)
      .withMessage('Password must be at least 8 characters and include a letter and a number'),
    body('confirmPassword').custom((value, { req }) => {
      if (value !== req.body.password) {
        throw new Error('Passwords do not match');
      }
      return value;
    })
  ],
  validateRequest,
  userController.resetPassword
);

module.exports = router;
