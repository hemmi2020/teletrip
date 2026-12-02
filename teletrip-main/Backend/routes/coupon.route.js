const express = require('express');
const router = express.Router();
const { body, param } = require('express-validator');
const couponController = require('../controllers/coupon.controller');
const { authUser, requireRole } = require('../middlewares/auth.middleware');
const { validateRequest } = require('../middlewares/validation.middleware');

const requireAdmin = [authUser, requireRole(['admin', 'super_admin'])];

const idParamValidation = [
  param('id').isMongoId().withMessage('Valid coupon ID is required')
];

const createCouponValidation = [
  body('code').isString().trim().isLength({ min: 3, max: 30 }).withMessage('Coupon code must be 3-30 characters'),
  body('description').optional().isString().trim().isLength({ max: 300 }),
  body('discountType').optional().isIn(['percentage', 'fixed_amount']).withMessage('Invalid discount type'),
  body('discountValue').isFloat({ gt: 0 }).withMessage('Discount value must be greater than 0'),
  body('minBookingAmount').optional().isFloat({ min: 0 }).withMessage('Minimum booking amount must be >= 0'),
  body('maxDiscountAmount').optional({ nullable: true }).isFloat({ gt: 0 }).withMessage('Max discount amount must be > 0'),
  body('currency').optional().isString().trim().isLength({ min: 3, max: 3 }),
  body('validFrom').optional().isISO8601().withMessage('Valid start date required'),
  body('validUntil').isISO8601().withMessage('Valid expiration date is required'),
  body('usageLimit').optional().isInt({ min: 1 }).withMessage('Usage limit must be at least 1'),
  body('applicableDestinations').optional().isArray({ max: 100 })
];

const updateCouponValidation = [
  ...idParamValidation,
  body('description').optional().isString().trim().isLength({ max: 300 }),
  body('discountType').optional().isIn(['percentage', 'fixed_amount']).withMessage('Invalid discount type'),
  body('discountValue').optional().isFloat({ gt: 0 }).withMessage('Discount value must be greater than 0'),
  body('minBookingAmount').optional().isFloat({ min: 0 }),
  body('maxDiscountAmount').optional({ nullable: true }).isFloat({ gt: 0 }),
  body('currency').optional().isString().trim().isLength({ min: 3, max: 3 }),
  body('validFrom').optional().isISO8601().withMessage('Valid start date required'),
  body('validUntil').optional().isISO8601().withMessage('Valid expiration date required'),
  body('usageLimit').optional().isInt({ min: 1 }),
  body('isActive').optional().isBoolean(),
  body('applicableDestinations').optional().isArray({ max: 100 })
];

const validateCouponBody = [
  body('code').isString().trim().notEmpty().withMessage('Coupon code is required'),
  body('bookingAmount').optional().isFloat({ min: 0 }).withMessage('Booking amount must be non-negative')
];

// Public / User Checkout Validation Endpoint
router.post('/validate', validateCouponBody, validateRequest, couponController.validateCoupon);

// Admin routes
router.get('/', ...requireAdmin, couponController.getCoupons);
router.post('/', ...requireAdmin, createCouponValidation, validateRequest, couponController.createCoupon);
router.put('/:id', ...requireAdmin, updateCouponValidation, validateRequest, couponController.updateCoupon);
router.delete('/:id', ...requireAdmin, idParamValidation, validateRequest, couponController.deleteCoupon);
router.patch('/:id/toggle', ...requireAdmin, idParamValidation, validateRequest, couponController.toggleCoupon);

module.exports = router;
