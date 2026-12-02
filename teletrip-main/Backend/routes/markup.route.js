const express = require('express');
const router = express.Router();
const { body, param } = require('express-validator');
const markupController = require('../controllers/markup.controller');
const { authUser, requireRole } = require('../middlewares/auth.middleware');
const { validateRequest } = require('../middlewares/validation.middleware');

const requireAdmin = [authUser, requireRole(['admin', 'super_admin'])];

const idParamValidation = [
  param('id').isMongoId().withMessage('Valid markup rule ID is required')
];

const createMarkupValidation = [
  body('name').isString().trim().isLength({ min: 1, max: 100 }).withMessage('Rule name is required (max 100 chars)'),
  body('description').optional().isString().trim().isLength({ max: 300 }),
  body('ruleType').optional().isIn(['global', 'destination', 'hotel', 'star_rating']).withMessage('Invalid rule type'),
  body('targetDestination').optional().isString().trim().isLength({ max: 100 }),
  body('targetHotelId').optional().isString().trim().isLength({ max: 100 }),
  body('targetStarRating').optional().isInt({ min: 1, max: 5 }).withMessage('Target star rating must be 1-5'),
  body('calculationType').optional().isIn(['percentage', 'fixed_amount']).withMessage('Invalid calculation type'),
  body('markupValue').isFloat({ min: 0 }).withMessage('Markup value must be >= 0'),
  body('currency').optional().isString().trim().isLength({ min: 3, max: 3 }),
  body('priority').optional().isInt({ min: -1000, max: 10000 }),
  body('isActive').optional().isBoolean()
];

const updateMarkupValidation = [
  ...idParamValidation,
  body('name').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('description').optional().isString().trim().isLength({ max: 300 }),
  body('ruleType').optional().isIn(['global', 'destination', 'hotel', 'star_rating']),
  body('targetDestination').optional().isString().trim().isLength({ max: 100 }),
  body('targetHotelId').optional().isString().trim().isLength({ max: 100 }),
  body('targetStarRating').optional().isInt({ min: 1, max: 5 }),
  body('calculationType').optional().isIn(['percentage', 'fixed_amount']),
  body('markupValue').optional().isFloat({ min: 0 }),
  body('currency').optional().isString().trim().isLength({ min: 3, max: 3 }),
  body('priority').optional().isInt({ min: -1000, max: 10000 }),
  body('isActive').optional().isBoolean()
];

// Admin routes
router.get('/', ...requireAdmin, markupController.getMarkupRules);
router.post('/', ...requireAdmin, createMarkupValidation, validateRequest, markupController.createMarkupRule);
router.put('/:id', ...requireAdmin, updateMarkupValidation, validateRequest, markupController.updateMarkupRule);
router.delete('/:id', ...requireAdmin, idParamValidation, validateRequest, markupController.deleteMarkupRule);
router.patch('/:id/toggle', ...requireAdmin, idParamValidation, validateRequest, markupController.toggleMarkupRule);

module.exports = router;
