const express = require('express');
const router = express.Router();
const bookingController = require('../controllers/booking.controller');
const { authUser } = require('../middlewares/auth.middleware');
const { body } = require('express-validator');
const { validateRequest, validateBookingDates } = require('../middlewares/validation.middleware');
const { idempotencyGuard } = require('../middlewares/idempotency.middleware');
const { bookingVelocityLimiter } = require('../middlewares/bookingRateLimit.middleware');

// Create booking
router.post('/create', [
  body('hotelName').notEmpty().withMessage('Hotel name is required'),
  body('roomName').notEmpty().withMessage('Room name is required'),
  body('location').notEmpty().withMessage('Location is required'),
  body('checkIn').isISO8601().withMessage('Valid check-in date is required'),
  body('checkOut').isISO8601().withMessage('Valid check-out date is required'),
  body('guests').isInt({ min: 1 }).withMessage('Guests must be at least 1'),
  body('totalAmount').optional().isNumeric().withMessage('Total amount must be a number'),
], authUser, bookingVelocityLimiter, validateRequest, validateBookingDates, idempotencyGuard, bookingController.createBooking);

// Get user bookings
router.get('/', authUser, bookingController.getUserBookings);

// List bookings with filters (must precede /:bookingId)
router.get('/list', authUser, bookingController.listBookings);

// Get booking by reference (must precede /:bookingId)
router.get('/reference/:bookingReference', authUser, bookingController.getBookingByReference);

// Get booking details
router.get('/:bookingId', authUser, bookingController.getBookingDetails);

// Update booking
router.put('/:bookingId', [
  body('checkIn').optional().isISO8601().withMessage('Valid check-in date is required'),
  body('checkOut').optional().isISO8601().withMessage('Valid check-out date is required'),
  body('guests').optional().isInt({ min: 1 }).withMessage('Guests must be at least 1'),
], authUser, validateRequest, validateBookingDates, bookingController.updateBooking);

// Cancel booking
router.put('/:bookingId/cancel', authUser, bookingController.cancelBooking);

// Create activity booking
router.post('/activity', [
  body('holder.name').notEmpty().withMessage('Holder name is required'),
  body('holder.email').isEmail().withMessage('Valid email is required'),
  body('holder.phone').optional().isString().withMessage('Holder phone must be a string'),
  body('activities').isArray({ min: 1 }).withMessage('At least one activity is required'),
  body('activities.*.code').notEmpty().withMessage('Activity code is required'),
  body('activities.*.date').isISO8601().withMessage('Valid activity date is required'),
  body('activities.*.paxes').isArray({ min: 1 }).withMessage('At least one pax is required for each activity'),
], authUser, bookingVelocityLimiter, validateRequest, idempotencyGuard, bookingController.createActivityBooking);

// Generate voucher
router.get('/:bookingId/voucher', authUser, bookingController.generateVoucher);

module.exports = router;