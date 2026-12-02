const express = require('express');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const { createSiteAccessToken, verifySiteAccessToken, TOKEN_TTL_SECONDS } = require('../middlewares/siteAccess.middleware');

const siteAccessLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 10,
    message: {
        success: false,
        message: 'Too many passcode verification attempts. Please try again later.'
    },
    standardHeaders: true,
    legacyHeaders: false
});

/**
 * Check if the site access gate is currently enabled
 * GET /api/site-access/status
 */
router.get('/status', (req, res) => {
    const isEnabled = process.env.SITE_ACCESS_ENABLED !== 'false';
    const candidates = [
        req.headers['x-site-access-token'],
        req.cookies?.['telitrip_site_access']
    ].filter((t) => typeof t === 'string' && t.length > 0);
    const isUnlocked = !isEnabled || candidates.some((t) => verifySiteAccessToken(t));

    res.json({
        success: true,
        enabled: isEnabled,
        unlocked: !!isUnlocked
    });
});

/**
 * Verify passcode and issue signed 7-day access token
 * POST /api/site-access/verify
 */
router.post('/verify', siteAccessLimiter, (req, res) => {
    try {
        const { passcode } = req.body || {};

        if (!passcode || typeof passcode !== 'string') {
            return res.status(400).json({
                success: false,
                message: 'Passcode is required'
            });
        }

        const rawEnv = process.env.SITE_ACCESS_PASSCODE;
        const envPasscode = typeof rawEnv === 'string'
            ? rawEnv.replace(/^["']|["']$/g, '').trim().toLowerCase()
            : '';

        if (!envPasscode) {
            return res.status(503).json({
                success: false,
                message: 'Site access verification is not configured.'
            });
        }

        const input = String(passcode).trim().toLowerCase();
        const inputDigest = crypto.createHash('sha256').update(input).digest();
        const envDigest = crypto.createHash('sha256').update(envPasscode).digest();
        const isMatch = crypto.timingSafeEqual(inputDigest, envDigest);

        if (!isMatch) {
            return res.status(401).json({
                success: false,
                message: 'Incorrect passcode. Please check and try again.'
            });
        }

        // Passcode correct -> Generate signed 7-day token (fail closed if signing secret missing)
        let token;
        try {
            token = createSiteAccessToken();
        } catch (tokErr) {
            console.error('Error in createSiteAccessToken:', tokErr.message);
            return res.status(503).json({
                success: false,
                message: 'Site access signing is not configured.'
            });
        }

        // Set HttpOnly cookie
        try {
            const isProd = process.env.NODE_ENV === 'production';
            res.cookie('telitrip_site_access', token, {
                maxAge: TOKEN_TTL_SECONDS * 1000,
                httpOnly: true,
                secure: isProd,
                sameSite: isProd ? 'none' : 'lax'
            });
        } catch (cErr) {
            console.warn('Cookie set warning:', cErr.message);
        }

        return res.json({
            success: true,
            token,
            expiresIn: TOKEN_TTL_SECONDS,
            message: 'Passcode verified successfully. Welcome to TeleTrip Private Preview!'
        });
    } catch (err) {
        console.error('Site access verify route error:', err);
        return res.status(500).json({
            success: false,
            message: 'Internal server error occurred'
        });
    }
});

module.exports = router;
