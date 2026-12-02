const crypto = require('crypto');

const TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

let ephemeralNonProdSecret = null;

function getSigningSecret() {
    const configured = process.env.NODE_ENV === 'production'
        ? process.env.SITE_ACCESS_SECRET
        : (process.env.SITE_ACCESS_SECRET || process.env.JWT_SECRET);
    if (configured && configured.trim()) {
        return configured.trim();
    }
    if (process.env.NODE_ENV === 'production') {
        return null;
    }
    if (!ephemeralNonProdSecret) {
        ephemeralNonProdSecret = crypto.randomBytes(32).toString('hex');
    }
    return ephemeralNonProdSecret;
}

/**
 * Generate a signed site access token valid for 7 days
 */
function createSiteAccessToken() {
    const secret = getSigningSecret();
    if (!secret) {
        throw new Error('SITE_ACCESS_SECRET is not configured');
    }
    const expiresAt = Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS;
    const payload = JSON.stringify({ exp: expiresAt, v: 1, site: 'telitrip' });
    const payloadB64 = Buffer.from(payload).toString('base64url');
    const signature = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
    return `${payloadB64}.${signature}`;
}

/**
 * Verify a signed site access token
 */
function verifySiteAccessToken(token) {
    if (!token || typeof token !== 'string') return false;

    const secret = getSigningSecret();
    if (!secret) return false;

    const parts = token.split('.');
    if (parts.length !== 2) return false;

    const [payloadB64, signature] = parts;
    if (!payloadB64 || !signature) return false;

    const expectedSignature = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');

    const bufSig = Buffer.from(signature);
    const bufExp = Buffer.from(expectedSignature);

    if (bufSig.length !== bufExp.length || !crypto.timingSafeEqual(bufSig, bufExp)) {
        return false;
    }

    try {
        const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8'));
        if (
            payload &&
            payload.v === 1 &&
            payload.site === 'telitrip' &&
            typeof payload.exp === 'number' &&
            Math.floor(Date.now() / 1000) <= payload.exp
        ) {
            return true;
        }
    } catch {
        return false;
    }

    return false;
}

function isWhitelistedPath(reqPath) {
    const path = (reqPath || '').replace(/\/+$/, '') || '/';
    return (
        path === '/health' ||
        path === '/api/site-access' ||
        path.startsWith('/api/site-access/') ||
        path === '/api/currency' ||
        path.startsWith('/api/currency/') ||
        path === '/api/destinations' ||
        path.startsWith('/api/destinations/') ||
        path === '/api/payments/webhook' ||
        path.startsWith('/api/payments/webhook/') ||
        path === '/api/payments/hbl' ||
        path.startsWith('/api/payments/hbl/') ||
        path.startsWith('/api/payments/hbl-callback') ||
        path === '/api/payments/callback' ||
        path.startsWith('/api/payments/callback/') ||
        path === '/api/payments/success' ||
        path.startsWith('/api/payments/success/') ||
        path === '/api/payments/cancel' ||
        path.startsWith('/api/payments/cancel/') ||
        path === '/api/payments/cancelled' ||
        path.startsWith('/api/payments/cancelled/')
    );
}

/**
 * Site Access Guard Middleware
 * Restricts public traffic unless explicitly disabled via SITE_ACCESS_ENABLED=false
 */
function siteAccessGuard(req, res, next) {
    // 1. If feature toggle is explicitly disabled, allow all traffic immediately (instant launch switch)
    if (process.env.SITE_ACCESS_ENABLED === 'false') {
        return next();
    }

    // 2. Allow CORS preflights
    if (req.method === 'OPTIONS') {
        return next();
    }

    // 3. Whitelisted system, payment return & webhook routes
    if (isWhitelistedPath(req.path)) {
        return next();
    }

    // 4. Evaluate all candidate token sources so Authorization: Bearer <user_jwt>
    // does not shadow a valid telitrip_site_access cookie.
    const bearerToken = req.headers['authorization']?.startsWith('Bearer ')
        ? req.headers['authorization'].slice(7).trim()
        : null;

    const candidates = [
        req.headers['x-site-access-token'],
        req.cookies?.['telitrip_site_access'],
        req.query?.preview_token,
        bearerToken && bearerToken.split('.').length === 2 ? bearerToken : null,
    ].filter((candidate) => typeof candidate === 'string' && candidate.length > 0);

    if (candidates.some((candidate) => verifySiteAccessToken(candidate))) {
        return next();
    }

    // 5. Block unauthorized requests
    return res.status(403).json({
        success: false,
        code: 'SITE_ACCESS_REQUIRED',
        message: 'TeleTrip is currently in private preview mode. A valid access passcode is required to view live APIs.'
    });
}

module.exports = {
    siteAccessGuard,
    createSiteAccessToken,
    verifySiteAccessToken,
    getSigningSecret,
    TOKEN_TTL_SECONDS
};
