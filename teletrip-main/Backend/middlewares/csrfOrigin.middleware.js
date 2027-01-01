const { isOriginAllowed } = require('../config/cors.config');

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const EXEMPT_PATH_PREFIXES = [
  '/api/payments/success',
  '/api/payments/cancel',
  '/api/payments/cancelled',
  '/api/payments/webhook',
];

function extractOriginFromReferer(referer) {
  if (!referer || typeof referer !== 'string') return '';
  try {
    return new URL(referer).origin;
  } catch {
    return '';
  }
}

/**
 * Protects cookie-authenticated state-changing endpoints against CSRF by verifying
 * Origin / Referer / Sec-Fetch-Site against the CORS allowlist.
 * Requests authenticated solely via Authorization: Bearer (non-cookie) are unaffected.
 */
function csrfOriginGuard(req, res, next) {
  if (!STATE_CHANGING_METHODS.has(req.method)) return next();

  const reqPath = (req.originalUrl || req.url || '').split('?')[0];
  if (EXEMPT_PATH_PREFIXES.some((prefix) => reqPath.startsWith(prefix))) {
    return next();
  }

  const hasAuthCookie = Boolean(req.cookies?.token || req.cookies?.adminToken);
  if (!hasAuthCookie) return next();

  const hasBearer = Boolean(req.headers.authorization && req.headers.authorization.startsWith('Bearer '));
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  const refererOrigin = extractOriginFromReferer(req.headers.referer);
  const candidateOrigin = originHeader || refererOrigin;

  if (candidateOrigin && !isOriginAllowed(candidateOrigin)) {
    return res.status(403).json({
      success: false,
      code: 'CSRF_ORIGIN_BLOCKED',
      message: 'Cross-site request blocked by origin policy.',
    });
  }

  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (secFetchSite === 'cross-site' && !hasBearer && (!candidateOrigin || !isOriginAllowed(candidateOrigin))) {
    return res.status(403).json({
      success: false,
      code: 'CSRF_ORIGIN_BLOCKED',
      message: 'Cross-site request blocked by origin policy.',
    });
  }

  return next();
}

module.exports = { csrfOriginGuard };
