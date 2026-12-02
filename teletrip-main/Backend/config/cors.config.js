const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:5173',
  'https://telitrip.onrender.com',
  'https://www.telitrip.com',
  'https://telitrip.com',
  'https://telitrip-frontend.onrender.com',
];

function normalizeOrigin(origin) {
  if (typeof origin !== 'string') return '';
  return origin.trim().replace(/\/+$/, '');
}

function getAllowedOrigins() {
  const isProd = process.env.NODE_ENV === 'production';
  const baseDefaults = isProd
    ? DEFAULT_ALLOWED_ORIGINS.filter(
        (origin) => origin !== 'http://localhost:3000' && origin !== 'http://localhost:5173'
      )
    : DEFAULT_ALLOWED_ORIGINS;

  const envCorsOrigins = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);

  const candidates = [
    normalizeOrigin(process.env.FRONTEND_URL),
    ...baseDefaults.map(normalizeOrigin),
    ...envCorsOrigins,
  ].filter(Boolean);

  return Array.from(new Set(candidates));
}

function isOriginAllowed(origin) {
  if (!origin) return true;
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  const allowedSet = new Set(getAllowedOrigins());
  return allowedSet.has(normalized);
}

function corsOriginValidator(origin, callback) {
  if (isOriginAllowed(origin)) {
    return callback(null, true);
  }
  return callback(null, false);
}

module.exports = {
  DEFAULT_ALLOWED_ORIGINS,
  normalizeOrigin,
  getAllowedOrigins,
  isOriginAllowed,
  corsOriginValidator,
};
