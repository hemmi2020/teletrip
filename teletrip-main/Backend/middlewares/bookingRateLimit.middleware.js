const rateLimit = require('express-rate-limit');

const getClientIp = (req) => {
  const cfIp = req.headers?.['cf-connecting-ip'];
  if (cfIp && typeof cfIp === 'string') return cfIp.trim();
  const trueClientIp = req.headers?.['true-client-ip'];
  if (trueClientIp && typeof trueClientIp === 'string') return trueClientIp.trim();
  const xff = req.headers?.['x-forwarded-for'];
  if (xff && typeof xff === 'string') {
    const first = xff.split(',')[0].trim();
    if (first) return first;
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
};

const bookingVelocityLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  keyGenerator: (req) => {
    const uid = req.user?._id || req.user?.id;
    return uid ? `u:${uid}` : `ip:${getClientIp(req)}`;
  },
  validate: { trustProxy: false, xForwardedForHeader: false },
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    return res.status(429).json({
      success: false,
      code: 'BOOKING_RATE_LIMITED',
      message: 'Too many booking attempts. Please wait a few minutes and try again.',
    });
  },
});

module.exports = {
  bookingVelocityLimiter,
  getClientIp,
};
