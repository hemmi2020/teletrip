const express = require('express');
const router = express.Router();
const { body, param, query } = require('express-validator');
const emailController = require('../controllers/email.controller');
const { authUser, requireRole } = require('../middlewares/auth.middleware');
const { validateRequest } = require('../middlewares/validation.middleware');

// ========== MIDDLEWARE ==========
// All email admin routes require authentication and admin/super_admin role
const requireAdmin = [authUser, requireRole(['admin', 'super_admin'])];

// ========== VALIDATION SCHEMAS ==========
const paginationValidation = [
  query('page')
    .optional({ checkFalsy: true })
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer'),
  query('limit')
    .optional({ checkFalsy: true })
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be between 1 and 100')
];

const templateIdValidation = [
  param('id').isMongoId().withMessage('Valid template ID is required')
];

const createTemplateValidation = [
  body('name').trim().notEmpty().withMessage('Template name is required')
    .isLength({ max: 200 }).withMessage('Name cannot exceed 200 characters'),
  body('slug').trim().notEmpty().withMessage('Slug is required')
    .matches(/^[a-z0-9_]+$/).withMessage('Slug must contain only lowercase letters, numbers, and underscores'),
  body('category').trim().notEmpty().withMessage('Category is required')
    .isIn(['booking', 'payment', 'account', 'support', 'marketing', 'system'])
    .withMessage('Category must be one of: booking, payment, account, support, marketing, system'),
  body('subject').trim().notEmpty().withMessage('Subject is required')
    .isLength({ max: 500 }).withMessage('Subject cannot exceed 500 characters'),
  body('htmlContent').notEmpty().withMessage('HTML content is required'),
  body('textContent').optional().isString().withMessage('Text content must be a string'),
  body('variables').optional().isArray().withMessage('Variables must be an array'),
  body('variables.*.key').optional().matches(/^[a-zA-Z][a-zA-Z0-9_]*$/)
    .withMessage('Variable key must start with a letter and contain only letters, numbers, and underscores'),
  body('sampleData').optional().isObject().withMessage('Sample data must be an object')
];

const updateTemplateValidation = [
  param('id').isMongoId().withMessage('Valid template ID is required'),
  body('name').optional().trim().isLength({ max: 200 }).withMessage('Name cannot exceed 200 characters'),
  body('slug').optional().trim()
    .matches(/^[a-z0-9_]+$/).withMessage('Slug must contain only lowercase letters, numbers, and underscores'),
  body('category').optional().trim()
    .isIn(['booking', 'payment', 'account', 'support', 'marketing', 'system'])
    .withMessage('Category must be one of: booking, payment, account, support, marketing, system'),
  body('subject').optional().trim().isLength({ max: 500 }).withMessage('Subject cannot exceed 500 characters'),
  body('htmlContent').optional().isString().withMessage('HTML content must be a string'),
  body('textContent').optional().isString().withMessage('Text content must be a string'),
  body('variables').optional().isArray().withMessage('Variables must be an array'),
  body('variables.*.key').optional().matches(/^[a-zA-Z][a-zA-Z0-9_]*$/)
    .withMessage('Variable key must start with a letter and contain only letters, numbers, and underscores'),
  body('sampleData').optional().isObject().withMessage('Sample data must be an object'),
  body('isActive').optional().isBoolean().withMessage('isActive must be a boolean')
];

const duplicateTemplateValidation = [
  param('id').isMongoId().withMessage('Valid template ID is required'),
  body('slug').trim().notEmpty().withMessage('A new slug is required for the duplicate')
    .matches(/^[a-z0-9_]+$/).withMessage('Slug must contain only lowercase letters, numbers, and underscores')
];

const previewTemplateValidation = [
  param('id').isMongoId().withMessage('Valid template ID is required'),
  body('sampleData').optional().isObject().withMessage('Sample data must be an object'),
  body('htmlContent').optional().isString().withMessage('HTML content must be a string'),
  body('subject').optional().isString().withMessage('Subject must be a string')
];

const testEmailValidation = [
  param('id').isMongoId().withMessage('Valid template ID is required'),
  body('sampleData').optional().isObject().withMessage('Sample data must be an object')
];

const bulkEmailValidation = [
  body('templateId').isMongoId().withMessage('Valid template ID is required'),
  body('recipientFilter').isObject().withMessage('Recipient filter is required'),
  body('recipientFilter.segment')
    .isIn(['all', 'active', 'inactive'])
    .withMessage('Segment must be one of: all, active, inactive'),
  body('recipientFilter.userIds').optional().isArray().withMessage('User IDs must be an array'),
  body('customVariables').optional().isObject().withMessage('Custom variables must be an object')
];

const logsQueryValidation = [
  ...paginationValidation,
  query('status')
    .optional({ checkFalsy: true })
    .isIn(['queued', 'sent', 'delivered', 'failed', 'bounced'])
    .withMessage('Invalid status'),
  query('templateSlug')
    .optional({ checkFalsy: true })
    .trim(),
  query('recipient')
    .optional({ checkFalsy: true })
    .trim(),
  query('type')
    .optional({ checkFalsy: true })
    .isIn(['transactional', 'bulk', 'system'])
    .withMessage('Invalid email type'),
  query('dateFrom')
    .optional({ checkFalsy: true })
    .isISO8601()
    .withMessage('Valid start date required'),
  query('dateTo')
    .optional({ checkFalsy: true })
    .isISO8601()
    .withMessage('Valid end date required'),
  query('sortBy')
    .optional({ checkFalsy: true })
    .isString(),
  query('sortOrder')
    .optional({ checkFalsy: true })
    .isIn(['asc', 'desc'])
    .withMessage('Sort order must be asc or desc')
];

const statsQueryValidation = [
  query('dateFrom')
    .optional({ checkFalsy: true })
    .isISO8601()
    .withMessage('Valid start date required'),
  query('dateTo')
    .optional({ checkFalsy: true })
    .isISO8601()
    .withMessage('Valid end date required')
];

// ========== TEMPLATE CRUD ==========

/**
 * @route   GET /api/v1/admin/email/templates
 * @desc    Get paginated list of email templates with optional filters
 * @access  Private (Admin only)
 */
router.get('/templates',
  ...requireAdmin,
  [
    ...paginationValidation,
    query('category')
      .optional({ checkFalsy: true })
      .isIn(['booking', 'payment', 'account', 'support', 'marketing', 'system'])
      .withMessage('Invalid category'),
    query('search')
      .optional({ checkFalsy: true })
      .trim(),
    query('sortBy')
      .optional({ checkFalsy: true })
      .isString(),
    query('sortOrder')
      .optional({ checkFalsy: true })
      .isIn(['asc', 'desc'])
      .withMessage('Sort order must be asc or desc')
  ],
  validateRequest,
  emailController.listTemplates
);

/**
 * @route   POST /api/v1/admin/email/templates
 * @desc    Create a new email template
 * @access  Private (Admin only)
 */
router.post('/templates',
  ...requireAdmin,
  createTemplateValidation,
  validateRequest,
  emailController.createTemplate
);

/**
 * @route   POST /api/v1/admin/email/templates/seed
 * @desc    Seed default email templates
 * @access  Private (Admin only)
 */
router.post('/templates/seed',
  ...requireAdmin,
  emailController.seedDefaultTemplates
);

/**
 * @route   GET /api/v1/admin/email/templates/:id
 * @desc    Get a single email template by ID
 * @access  Private (Admin only)
 */
router.get('/templates/:id',
  ...requireAdmin,
  templateIdValidation,
  validateRequest,
  emailController.getTemplate
);

/**
 * @route   PUT /api/v1/admin/email/templates/:id
 * @desc    Update an email template
 * @access  Private (Admin only)
 */
router.put('/templates/:id',
  ...requireAdmin,
  updateTemplateValidation,
  validateRequest,
  emailController.updateTemplate
);

/**
 * @route   DELETE /api/v1/admin/email/templates/:id
 * @desc    Soft delete an email template
 * @access  Private (Admin only)
 */
router.delete('/templates/:id',
  ...requireAdmin,
  templateIdValidation,
  validateRequest,
  emailController.deleteTemplate
);

/**
 * @route   POST /api/v1/admin/email/templates/:id/duplicate
 * @desc    Duplicate an email template with a new slug
 * @access  Private (Admin only)
 */
router.post('/templates/:id/duplicate',
  ...requireAdmin,
  duplicateTemplateValidation,
  validateRequest,
  emailController.duplicateTemplate
);

/**
 * @route   POST /api/v1/admin/email/templates/:id/preview
 * @desc    Preview a template with sample data interpolation
 * @access  Private (Admin only)
 */
router.post('/templates/:id/preview',
  ...requireAdmin,
  previewTemplateValidation,
  validateRequest,
  emailController.previewTemplate
);

/**
 * @route   POST /api/v1/admin/email/templates/:id/test
 * @desc    Send a test email to the admin's own email address
 * @access  Private (Admin only)
 */
router.post('/templates/:id/test',
  ...requireAdmin,
  testEmailValidation,
  validateRequest,
  emailController.sendTestEmail
);

router.post('/templates/:id/reset',
  ...requireAdmin,
  templateIdValidation,
  validateRequest,
  emailController.resetTemplateToDefault
);

// ========== BULK EMAIL ==========

/**
 * @route   POST /api/v1/admin/email/bulk
 * @desc    Queue bulk emails to user segments
 * @access  Private (Admin only)
 */
router.post('/bulk',
  ...requireAdmin,
  bulkEmailValidation,
  validateRequest,
  emailController.sendBulkEmail
);

// ========== LOGS & STATS ==========

/**
 * @route   GET /api/v1/admin/email/logs
 * @desc    Get paginated email logs with filters
 * @access  Private (Admin only)
 */
router.get('/logs',
  ...requireAdmin,
  logsQueryValidation,
  validateRequest,
  emailController.getEmailLogs
);

router.post('/logs/:id/retry',
  ...requireAdmin,
  templateIdValidation,
  validateRequest,
  emailController.retryFailedEmail
);

router.get('/deliverability',
  ...requireAdmin,
  emailController.getDeliverabilityHealth
);

/**
 * @route   GET /api/v1/admin/email/stats
 * @desc    Get email delivery statistics
 * @access  Private (Admin only)
 */
router.get('/stats',
  ...requireAdmin,
  statsQueryValidation,
  validateRequest,
  emailController.getEmailStats
);

// ========== SMTP TEST ENDPOINT ==========
/**
 * @route   POST /api/v1/admin/email/test-smtp
 * @desc    Test SMTP connection and send a test email
 * @access  Private (Admin only)
 */
router.post('/test-smtp', ...requireAdmin, async (req, res) => {
  const emailService = require('../services/email.service');
  const results = { connection: null, send: null, config: {} };

  await emailService.reloadFromCms();

  results.config = {
    source: emailService.configSource,
    provider: emailService.provider,
    host: emailService.smtpHost,
    port: String(emailService.smtpPort),
    user: emailService.smtpUser,
    passSet: Boolean(emailService.smtpPass),
    apiKeySet: Boolean(emailService.apiKey),
    fromName: emailService.fromName,
    fromEmail: emailService.fromEmail,
    replyToEmail: emailService.replyToEmail
  };

  if (emailService.provider === 'resend' || emailService.provider === 'sendgrid') {
    if (!emailService.apiKey) {
      results.connection = { success: false, error: `${emailService.provider.toUpperCase()} API key is missing` };
    } else {
      results.connection = { success: true, message: `${emailService.provider.toUpperCase()} HTTPS API ready` };
    }
  } else {
    try {
      await emailService.transporter.verify();
      results.connection = { success: true, message: `SMTP connection OK (${emailService.configSource.toUpperCase()})` };
    } catch (err) {
      const hint = /timeout|ETIMEDOUT/i.test(err.message || '')
        ? ' (Render/cloud hosts often block outbound SMTP ports 465/587 — try port 587 or switch Provider to Resend HTTPS API)'
        : '';
      results.connection = { success: false, error: `${err.message}${hint}`, code: err.code };
    }
  }

  const testEmail = req.body.to || process.env.ADMIN_EMAIL || req.user.email || emailService.fromEmail;
  if (results.connection?.success) {
    const sendRes = await emailService.sendEmail({
      to: testEmail,
      subject: `Telitrip Email Test (${emailService.provider.toUpperCase()})`,
      text: `Your ${emailService.configSource.toUpperCase()} ${emailService.provider.toUpperCase()} email configuration is working correctly.`,
      html: `<p>Your <strong>${emailService.configSource.toUpperCase()} ${emailService.provider.toUpperCase()}</strong> email configuration is working correctly.</p>`
    });

    if (sendRes.success) {
      results.send = { success: true, messageId: sendRes.messageId, provider: sendRes.provider, to: testEmail };
    } else {
      results.send = { success: false, error: sendRes.error, to: testEmail };
    }
  } else {
    results.send = { success: false, error: results.connection?.error || 'Connection check failed', to: testEmail };
  }

  const statusCode = results.connection?.success && results.send?.success ? 200 : 500;
  return res.status(statusCode).json({ success: statusCode === 200, data: results });
});

module.exports = router;
