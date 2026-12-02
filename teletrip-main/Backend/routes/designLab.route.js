const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const rateLimit = require('express-rate-limit');
const { body } = require('express-validator');
const DesignLabFeedback = require('../models/designLabFeedback.model');
const { authUser, requireAdmin } = require('../middlewares/auth.middleware');
const { validateRequest } = require('../middlewares/validation.middleware');
const { pickAllowedFields } = require('../utils/querySanitizer.util');

const COMMENT_ALLOWED_FIELDS = ['id', 'variant', 'tag', 'text', 'selector', 'elementDescription', 'comment'];

const FEEDBACK_FILE = path.join(__dirname, '..', 'data', 'design_lab_feedback.json');

const designLabFeedbackLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: {
        success: false,
        message: 'Too many feedback submissions. Please try again later.'
    },
    standardHeaders: true,
    legacyHeaders: false
});

// Production kill-switch: disable Design Lab in production unless explicitly enabled
router.use((req, res, next) => {
    if (process.env.NODE_ENV === 'production' && process.env.DESIGN_LAB_ENABLED !== 'true') {
        return res.status(404).json({
            success: false,
            message: 'Not found'
        });
    }
    return next();
});

// Ensure data folder and feedback file exist (non-production only)
function ensureFeedbackFile() {
    const dir = path.dirname(FEEDBACK_FILE);
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    if (!fs.existsSync(FEEDBACK_FILE)) {
        fs.writeFileSync(FEEDBACK_FILE, JSON.stringify([], null, 2), 'utf-8');
    }
}

const feedbackValidation = [
    body('clientName').optional().isString().trim().isLength({ max: 100 }),
    body('clientEmail').optional({ checkFalsy: true }).isEmail().normalizeEmail(),
    body('preferredVariant').optional().isString().trim().isLength({ max: 100 }),
    body('rating').optional().isInt({ min: 1, max: 5 }),
    body('overallDirection').optional().isString().trim().isLength({ max: 2000 }),
    body('comments').optional().isArray({ max: 50 }),
    body('markdown').optional().isString().isLength({ max: 20000 }),
    body('targetName').optional().isString().trim().isLength({ max: 100 }),
];

/**
 * GET /api/design-lab/feedback
 * Fetch all submitted feedback (Admin only)
 */
router.get('/feedback', ...requireAdmin, async (req, res) => {
    try {
        let dbFeedback = [];
        try {
            dbFeedback = await DesignLabFeedback.find().sort({ createdAt: -1 }).lean();
        } catch (dbErr) {
            console.warn('[DesignLab] MongoDB fetch failed, falling back to disk:', dbErr.message);
        }

        if (dbFeedback && dbFeedback.length > 0) {
            return res.json({
                success: true,
                source: 'mongodb',
                count: dbFeedback.length,
                feedback: dbFeedback
            });
        }

        if (process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'test') {
            return res.json({
                success: true,
                source: 'mongodb',
                count: 0,
                feedback: []
            });
        }

        // Fallback to disk file in local development only
        ensureFeedbackFile();
        const content = fs.readFileSync(FEEDBACK_FILE, 'utf-8');
        const feedback = JSON.parse(content || '[]');
        return res.json({
            success: true,
            source: 'disk',
            count: feedback.length,
            feedback
        });
    } catch (err) {
        console.error('[DesignLab] Error reading feedback:', err);
        return res.status(500).json({
            success: false,
            message: 'Failed to read feedback'
        });
    }
});

/**
 * POST /api/design-lab/feedback
 * Submit new client/user feedback from Design Lab (Authenticated + Validated + Rate Limited)
 */
router.post('/feedback', authUser, designLabFeedbackLimiter, feedbackValidation, validateRequest, async (req, res) => {
    try {
        const {
            clientName = 'Anonymous Client',
            clientEmail = '',
            preferredVariant = 'Not Specified',
            rating = 5,
            overallDirection = '',
            comments = [],
            markdown = '',
            targetName = 'HotelSearchExperience'
        } = req.body || {};

        const entryId = `fb_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const normalizedComments = Array.isArray(comments)
            ? comments.slice(0, 50).map((c) => {
                if (typeof c === 'string') {
                    return c.slice(0, 2000);
                }
                if (c && typeof c === 'object' && !Array.isArray(c)) {
                    const picked = pickAllowedFields(c, COMMENT_ALLOWED_FIELDS);
                    const sanitized = {};
                    for (const [key, val] of Object.entries(picked)) {
                        if (val !== undefined && val !== null) {
                            const maxLen = (key === 'comment' || key === 'text') ? 2000 : 500;
                            sanitized[key] = String(val).trim().slice(0, maxLen);
                        }
                    }
                    return sanitized;
                }
                return null;
            }).filter(Boolean)
            : [];

        const newEntry = {
            id: entryId,
            timestamp: new Date().toISOString(),
            clientName: String(clientName).trim().slice(0, 100) || 'Anonymous Client',
            clientEmail: String(clientEmail).trim().slice(0, 200),
            preferredVariant: String(preferredVariant).trim().slice(0, 100),
            rating: Math.min(5, Math.max(1, Number(rating) || 5)),
            overallDirection: String(overallDirection).trim().slice(0, 2000),
            commentsCount: normalizedComments.length,
            comments: normalizedComments,
            markdown: String(markdown || '').slice(0, 20000),
            targetName: String(targetName).trim().slice(0, 100),
            userId: req.user?._id || req.user?.id,
            clientMeta: {
                ip: req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress,
                userAgent: req.headers['user-agent'] || 'unknown'
            }
        };

        // 1. Persist to MongoDB
        const isProdOrTest = process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'test';
        try {
            await DesignLabFeedback.create(newEntry);
            console.log(`[DesignLab] Saved feedback ${entryId} to MongoDB`);
        } catch (dbErr) {
            console.warn('[DesignLab] MongoDB save failed:', dbErr.message);
            if (isProdOrTest) {
                return res.status(500).json({
                    success: false,
                    message: 'Failed to save feedback'
                });
            }
        }

        // 2. Persist to local JSON file only in non-production, non-test local dev
        if (process.env.NODE_ENV !== 'production' && process.env.NODE_ENV !== 'test') {
            try {
                ensureFeedbackFile();
                const existingRaw = fs.readFileSync(FEEDBACK_FILE, 'utf-8');
                const list = JSON.parse(existingRaw || '[]');
                list.unshift(newEntry); // newest first
                if (list.length > 100) list.length = 100;
                fs.writeFileSync(FEEDBACK_FILE, JSON.stringify(list, null, 2), 'utf-8');
            } catch (fsErr) {
                console.warn('[DesignLab] Local disk file write failed:', fsErr.message);
            }
        }

        return res.status(201).json({
            success: true,
            message: 'Feedback successfully recorded for the TeleTrip team!',
            feedbackId: newEntry.id
        });
    } catch (err) {
        console.error('[DesignLab] Error saving feedback:', err);
        return res.status(500).json({
            success: false,
            message: 'Failed to save feedback'
        });
    }
});

module.exports = router;
