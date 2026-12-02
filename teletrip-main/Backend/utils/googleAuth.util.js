const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const fetch = require('node-fetch');

const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

let jwksCache = {
  keys: [],
  expiresAt: 0,
};

function clearGoogleJwksCache() {
  jwksCache = { keys: [], expiresAt: 0 };
}

function parseMaxAgeSeconds(cacheControl) {
  if (!cacheControl || typeof cacheControl !== 'string') return 3600;
  const match = cacheControl.match(/max-age=(\d+)/i);
  if (!match) return 3600;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 3600;
}

async function fetchGoogleJwks(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && jwksCache.keys.length > 0 && now < jwksCache.expiresAt) {
    return jwksCache.keys;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;

  try {
    const response = await fetch(GOOGLE_JWKS_URL, {
      method: 'GET',
      ...(controller ? { signal: controller.signal } : {}),
    });

    if (!response || !response.ok) {
      const err = new Error(`Failed to fetch Google JWKS (status ${response?.status || 'unknown'})`);
      err.code = 'GOOGLE_JWKS_FETCH_FAILED';
      throw err;
    }

    const data = await response.json();
    if (!data || !Array.isArray(data.keys) || data.keys.length === 0) {
      const err = new Error('Google JWKS response contained no keys');
      err.code = 'GOOGLE_JWKS_EMPTY';
      throw err;
    }

    const cacheControl =
      typeof response.headers?.get === 'function' ? response.headers.get('cache-control') : null;
    const maxAgeSec = parseMaxAgeSeconds(cacheControl);

    jwksCache = {
      keys: data.keys,
      expiresAt: Date.now() + maxAgeSec * 1000,
    };

    return jwksCache.keys;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function findJwkByKid(kid) {
  let keys = await fetchGoogleJwks(false);
  let jwk = keys.find((k) => k && k.kid === kid && (!k.kty || k.kty === 'RSA'));
  if (!jwk) {
    keys = await fetchGoogleJwks(true);
    jwk = keys.find((k) => k && k.kid === kid && (!k.kty || k.kty === 'RSA'));
  }
  return jwk || null;
}

/**
 * Cryptographically verify a Google ID token (RS256) using Google JWKS.
 * @param {string} idToken
 * @returns {Promise<{sub: string, email: string, email_verified: boolean, name?: string, given_name?: string, family_name?: string, picture?: string}>}
 */
async function verifyGoogleIdToken(idToken) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    const err = new Error('GOOGLE_CLIENT_ID is not configured');
    err.code = 'GOOGLE_OAUTH_NOT_CONFIGURED';
    err.statusCode = 503;
    throw err;
  }

  if (typeof idToken !== 'string' || idToken.split('.').length !== 3) {
    const err = new Error('Invalid Google ID token format');
    err.code = 'INVALID_GOOGLE_TOKEN';
    err.statusCode = 401;
    throw err;
  }

  const decodedComplete = jwt.decode(idToken, { complete: true });
  if (!decodedComplete || !decodedComplete.header) {
    const err = new Error('Unable to decode Google ID token header');
    err.code = 'INVALID_GOOGLE_TOKEN';
    err.statusCode = 401;
    throw err;
  }

  const { alg, kid } = decodedComplete.header;
  if (alg !== 'RS256' || !kid) {
    const err = new Error('Unsupported Google ID token algorithm or missing key ID');
    err.code = 'INVALID_GOOGLE_TOKEN';
    err.statusCode = 401;
    throw err;
  }

  const jwk = await findJwkByKid(kid);
  if (!jwk) {
    const err = new Error('Google signing key not found');
    err.code = 'INVALID_GOOGLE_TOKEN';
    err.statusCode = 401;
    throw err;
  }

  const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const payload = jwt.verify(idToken, publicKey, {
    algorithms: ['RS256'],
    audience: clientId,
    issuer: GOOGLE_ISSUERS,
  });

  if (!payload || typeof payload !== 'object') {
    const err = new Error('Invalid Google token payload');
    err.code = 'INVALID_GOOGLE_TOKEN';
    err.statusCode = 401;
    throw err;
  }

  if (payload.email_verified !== true) {
    const err = new Error('Google account email is not verified');
    err.code = 'GOOGLE_EMAIL_NOT_VERIFIED';
    err.statusCode = 403;
    throw err;
  }

  if (!payload.sub || typeof payload.sub !== 'string' || !payload.email || typeof payload.email !== 'string') {
    const err = new Error('Google token missing required subject or email claim');
    err.code = 'INVALID_GOOGLE_TOKEN';
    err.statusCode = 401;
    throw err;
  }

  return payload;
}

module.exports = {
  verifyGoogleIdToken,
  clearGoogleJwksCache,
};
