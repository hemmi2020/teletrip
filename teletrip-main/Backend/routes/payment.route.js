const express = require('express');
const router = express.Router();
const { body, query, param, validationResult } = require('express-validator');
const { authUser, requireAdmin } = require('../middlewares/auth.middleware');
const paymentController = require('../controllers/payment.controller');
const ApiResponse = require('../utils/response.util');
const { cspErrorHandler } = require('../middlewares/errorHandler.middleware');
const { idempotencyGuard } = require('../middlewares/idempotency.middleware');
const { bookingVelocityLimiter } = require('../middlewares/bookingRateLimit.middleware');

// Validation middleware
const validateRequest = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return ApiResponse.error(res, 'Validation failed', 400, errors.array());
  }
  next();
};

// ==================== PUBLIC GATEWAY CALLBACKS & HEALTH ====================

// HBLPay Cancel Routes
router.get('/cancel', paymentController.handlePaymentCancel);
router.post('/cancel', paymentController.handlePaymentCancel);
router.get('/cancelled', paymentController.handlePaymentCancel);

// HBLPay Success Callback Routes
router.get('/success', paymentController.handlePaymentSuccess);
router.post('/success', paymentController.handlePaymentSuccess);

// Webhook route for HBLPay notifications (HMAC verified inside controller)
router.post('/webhook', paymentController.handleWebhook);

// Health check route for payment gateway
router.get('/health', paymentController.healthCheck);

// ==================== DIAGNOSTIC / TEST ROUTES (Non-Production + Admin Only) ====================
if (process.env.NODE_ENV !== 'production') {
  router.get('/extract-hbl-data', ...requireAdmin, paymentController.extractHBLData);
  router.post('/test-decrypt', ...requireAdmin, paymentController.testDecryption);
  router.get('/diagnose-hbl', ...requireAdmin, paymentController.diagnoseHBLIntegration);
  router.get('/hbl-health-check', ...requireAdmin, paymentController.checkHBLServerStatus);
  router.get('/hbl-quick-check', ...requireAdmin, paymentController.quickHBLCheck);
  router.post('/test-unencrypted', ...requireAdmin, paymentController.testUnencryptedHBL);
  router.post('/test-pdf-sample', ...requireAdmin, paymentController.testHBLPDFSample);
  router.post('/test-your-credentials', ...requireAdmin, paymentController.testYourCredentials);
  router.post('/test-exact-pdf', ...requireAdmin, paymentController.testExactPDFFormat);
  router.post('/test-minimal', ...requireAdmin, paymentController.testMinimalFields);

  // Get test data (test cards, etc.)
  router.get('/test-data', ...requireAdmin, (req, res) => {
    const testData = {
      testCards: [
        { type: 'Visa Non-3D', number: '4000000000000101', expiry: '05/2023', cvv: '111', name: 'Test User' },
        { type: 'Visa 3D', number: '4000000000000002', expiry: '05/2023', cvv: '111', passcode: '1234', name: 'Test User' },
        { type: 'Master Non-3D', number: '5200000000000114', expiry: '05/2023', cvv: '111', name: 'Test User' },
        { type: 'Master 3D', number: '5200000000000007', expiry: '05/2023', cvv: '111', passcode: '1234', name: 'Test User' }
      ],
      testAmounts: {
        success: [100, 500, 1000, 5000],
        decline: [1, 2, 3, 4],
        error: [9999, 8888, 7777]
      },
      testUrls: {
        otpViewer: 'https://testpaymentapi.hbl.com/OTPViewer/Home/Email',
        sandbox: process.env.HBL_SANDBOX_API_URL,
        sandboxRedirect: process.env.HBL_SANDBOX_REDIRECT_URL
      },
      documentation: {
        integration: 'https://developer.hbl.com/hblpay',
        testGuide: 'https://developer.hbl.com/hblpay/testing'
      }
    };

    return ApiResponse.success(res, testData, 'Test data retrieved');
  });

  // Test payment creation (mock)
  router.post('/test-payment', ...requireAdmin, validateRequest, async (req, res) => {
    const mockPaymentData = {
      amount: 1000,
      currency: 'PKR',
      userData: {
        firstName: 'Test',
        lastName: 'User',
        email: 'test@example.com',
        phone: '+923001234567',
        address: '123 Test Street',
        city: 'Karachi',
        state: 'SD',
        country: 'PK'
      },
      bookingData: {
        items: [{
          name: 'Test Hotel Room',
          quantity: 1,
          price: 1000,
          category: 'Hotel'
        }],
        checkIn: new Date().toISOString().split('T')[0],
        checkOut: new Date(Date.now() + 86400000).toISOString().split('T')[0]
      }
    };

    try {
      await paymentController.initiateHBLPayPayment(
        { body: mockPaymentData, user: req.user },
        res
      );
    } catch (error) {
      return ApiResponse.error(res, 'Test payment failed: ' + error.message, 500);
    }
  });

  // Mock callback for testing
  router.all('/test-callback', ...requireAdmin, (req, res) => {
    const mockCallbackData = {
      SESSION_ID: 'TEST_SESSION_' + Date.now(),
      PAYMENT_STATUS: req.query.status || 'SUCCESS',
      REFERENCE_NUMBER: 'TEST_REF_' + Date.now(),
      AMOUNT: '1000.00',
      CURRENCY: 'PKR',
      TIMESTAMP: new Date().toISOString()
    };

    return ApiResponse.success(res, {
      received: mockCallbackData,
      processed: true,
      message: 'Test callback processed'
    }, 'Test callback successful');
  });
}

// ==================== VALIDATORS ====================

// Payment initiation validation
const validatePaymentInitiation = [
  body('amount')
    .optional()
    .isFloat({ min: 0.01 })
    .withMessage('Amount must be a positive number'),
  body('currency')
    .optional()
    .isIn(['PKR', 'USD', 'EUR', 'GBP'])
    .withMessage('Currency must be PKR, USD, EUR, or GBP'),
  body('bookingId')
    .notEmpty()
    .withMessage('Booking ID is required')
    .isMongoId()
    .withMessage('Invalid booking ID format'),
  body('userData.firstName')
    .notEmpty()
    .trim()
    .isLength({ min: 2, max: 50 })
    .withMessage('First name is required (2-50 characters)'),
  body('userData.lastName')
    .notEmpty()
    .trim()
    .isLength({ min: 2, max: 50 })
    .withMessage('Last name is required (2-50 characters)'),
  body('userData.email')
    .isEmail()
    .normalizeEmail()
    .withMessage('Valid email is required'),
  body('userData.phone')
    .matches(/^(\+92|0)?[0-9]{10}$/)
    .withMessage('Valid Pakistani phone number is required'),
  body('userData.address')
    .notEmpty()
    .trim()
    .isLength({ min: 5, max: 200 })
    .withMessage('Address is required (5-200 characters)'),
  body('userData.city')
    .notEmpty()
    .trim()
    .isLength({ min: 2, max: 50 })
    .withMessage('City is required (2-50 characters)'),
  body('userData.state')
    .customSanitizer((val, { req }) => {
      const s = String(val || '').trim().toLowerCase();
      const map = {
        sd: 'SD', sindh: 'SD',
        pb: 'PB', punjab: 'PB',
        kp: 'KP', kpk: 'KP', 'khyber pakhtunkhwa': 'KP',
        ba: 'BA', balochistan: 'BA',
        is: 'IS', ict: 'IS', islamabad: 'IS',
      };
      if (map[s]) return map[s];
      const c = String(req.body?.userData?.city || '').trim().toLowerCase();
      if (c.includes('islamabad')) return 'IS';
      if (c.includes('lahore') || c.includes('rawalpindi') || c.includes('faisalabad') || c.includes('multan')) return 'PB';
      if (c.includes('peshawar')) return 'KP';
      if (c.includes('quetta')) return 'BA';
      return 'SD';
    })
    .isIn(['IS', 'BA', 'KP', 'PB', 'SD'])
    .withMessage('Valid state is required'),
  body('userData.country')
    .optional()
    .customSanitizer((val) => {
      const c = String(val || '').trim().toUpperCase();
      if (!c || c === 'PK' || c === 'PAK' || c === 'PAKISTAN') return 'PK';
      return c;
    })
    .isIn(['PK'])
    .withMessage('Country must be PK'),
  body('bookingData.items')
    .isArray({ min: 1 })
    .withMessage('At least one booking item is required'),
  body('bookingData.items.*.name')
    .notEmpty()
    .trim()
    .withMessage('Item name is required'),
  body('bookingData.items.*.quantity')
    .isInt({ min: 1 })
    .withMessage('Item quantity must be a positive integer'),
  body('bookingData.items.*.price')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('Item price must be a positive number')
];

// Payment verification validation
const validatePaymentVerification = [
  param('sessionId')
    .optional()
    .isLength({ min: 10 })
    .withMessage('Invalid session ID'),
  param('paymentId')
    .optional()
    .matches(/^PAY_/)
    .withMessage('Invalid payment ID format')
];

// Payment history validation
const validatePaymentHistory = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be between 1 and 100'),
  query('status')
    .optional()
    .isIn(['pending', 'completed', 'failed', 'cancelled', 'refunded'])
    .withMessage('Invalid payment status')
];

// Refund validation
const validateRefundRequest = [
  body('amount')
    .isFloat({ min: 0.01 })
    .withMessage('Refund amount must be positive'),
  body('reason')
    .notEmpty()
    .trim()
    .isLength({ min: 5, max: 200 })
    .withMessage('Refund reason is required (5-200 characters)')
];

// ==================== PROTECTED ROUTES (Require Authentication) ====================

// Initiate HBLPay payment
router.post('/hblpay/initiate',
  authUser,
  bookingVelocityLimiter,
  validatePaymentInitiation,
  validateRequest,
  idempotencyGuard,
  cspErrorHandler,
  paymentController.initiateHBLPayPayment
);

// Verify payment status (must precede /:paymentId)
router.get('/verify/:sessionId',
  authUser,
  validatePaymentVerification,
  validateRequest,
  paymentController.verifyPayment
);

router.get('/verify/payment/:paymentId',
  authUser,
  validatePaymentVerification,
  validateRequest,
  paymentController.verifyPayment
);

// Get payment history (must precede /:paymentId)
router.get('/history',
  authUser,
  validatePaymentHistory,
  validateRequest,
  paymentController.getPaymentHistory
);

// Get payment statistics (must precede /:paymentId)
router.get('/stats/:period',
  authUser,
  param('period').optional().isIn(['7d', '30d', '90d', '1y']).withMessage('Invalid period'),
  validateRequest,
  async (req, res) => {
    const { period = '30d' } = req.params;
    const userId = req.user._id;

    try {
      const paymentService = require('../services/payment.service');
      const stats = await paymentService.getPaymentStats(userId, period);

      return ApiResponse.success(res, stats, 'Payment statistics retrieved');
    } catch (error) {
      console.error('Payment stats error:', error);
      return ApiResponse.error(res, error.message, 500);
    }
  }
);

// Pay on Site booking
router.post('/pay-on-site',
  authUser,
  bookingVelocityLimiter,
  idempotencyGuard,
  [
    body('amount')
      .optional()
      .isFloat({ min: 0.01 })
      .withMessage('Valid amount is required'),
    body('currency')
      .optional()
      .isIn(['PKR', 'USD', 'EUR', 'GBP'])
      .withMessage('Invalid currency'),
    body('bookingId')
      .optional()
      .trim(),
    body('userData.firstName')
      .notEmpty()
      .trim()
      .withMessage('First name is required'),
    body('userData.lastName')
      .notEmpty()
      .trim()
      .withMessage('Last name is required'),
    body('userData.email')
      .isEmail()
      .normalizeEmail()
      .withMessage('Valid email is required'),
    body('userData.phone')
      .notEmpty()
      .trim()
      .withMessage('Phone number is required'),
    body('bookingData.items')
      .isArray({ min: 1 })
      .withMessage('Booking items are required')
  ],
  validateRequest,
  paymentController.createPayOnSiteBooking
);

// Process refund (Admin only)
router.post('/:paymentId/refund',
  ...requireAdmin,
  param('paymentId').matches(/^PAY_/).withMessage('Invalid payment ID format'),
  validateRefundRequest,
  validateRequest,
  paymentController.processRefund
);

// Get payment details by payment ID (MUST be after all static GET routes)
router.get('/:paymentId',
  authUser,
  param('paymentId').matches(/^PAY_/).withMessage('Invalid payment ID format'),
  validateRequest,
  paymentController.getPaymentDetails
);



// ==================== ERROR HANDLING MIDDLEWARE ====================

// Handle payment-specific errors
router.use((error, req, res, next) => {
  console.error('Payment route error:', error);
  const errMsg = String(error?.message || '');

  // Handle specific payment errors
  if (errMsg.includes('HBLPay')) {
    return ApiResponse.error(res, 'Payment gateway error: ' + errMsg, 502);
  }

  if (errMsg.includes('SESSION_ID')) {
    return ApiResponse.error(res, 'Payment session error: ' + errMsg, 400);
  }

  if (errMsg.includes('Booking')) {
    return ApiResponse.error(res, 'Booking error: ' + errMsg, 404);
  }

  // Handle validation errors
  if (error?.type === 'entity.parse.failed') {
    return ApiResponse.error(res, 'Invalid JSON in request body', 400);
  }

  // Generic error
  return ApiResponse.error(res, 'Payment processing error', 500);
});

// 404 handler for payment routes
router.use('/error', (req, res) => {
  return ApiResponse.error(res, `Payment endpoint not found: ${req.method} ${req.originalUrl}`, 404);
});

module.exports = router;
