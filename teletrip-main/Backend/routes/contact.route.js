const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const rateLimit = require('express-rate-limit');
const { validateRequest } = require('../middlewares/validation.middleware');
const ApiResponse = require('../utils/response.util');
const notificationService = require('../services/notification.service');

const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { success: false, message: 'Too many messages sent. Please try again in a few minutes.' }
});

router.post(
  '/',
  contactLimiter,
  [
    body('name').trim().notEmpty().withMessage('Name is required').isLength({ max: 120 }),
    body('email').trim().isEmail().withMessage('Valid email address is required').normalizeEmail(),
    body('phone').optional({ checkFalsy: true }).trim().isLength({ max: 30 }),
    body('subject').trim().notEmpty().withMessage('Subject is required').isLength({ max: 200 }),
    body('message').trim().notEmpty().withMessage('Message is required').isLength({ max: 3000 })
  ],
  validateRequest,
  async (req, res) => {
    const { name, email, phone, subject, message } = req.body;

    try {
      await Promise.all([
        notificationService.sendAdminContactAlert({ name, email, phone, subject, message }),
        notificationService.sendContactConfirmation(email, { name, subject })
      ]);
      return ApiResponse.success(res, { sent: true }, 'Your message has been received. Our concierge team will respond shortly.');
    } catch (err) {
      console.error('❌ [CONTACT] Failed to process contact inquiry:', err.message);
      return ApiResponse.error(res, 'Unable to send your message right now. Please try WhatsApp or customer@telitrip.com.', 500);
    }
  }
);

module.exports = router;
