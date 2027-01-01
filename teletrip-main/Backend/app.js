const dotenv = require('dotenv');
const path = require('path');
const cors = require('cors');
const express = require('express');
const mongoose = require('mongoose');
const connectToDb = require('./db/db');
const cookieParser = require('cookie-parser');
const userRoutes = require('./routes/user.route');
const hotelRoutes = require('./routes/hotel.route.js');
const activityRoutes = require('./routes/activity.route');
const activityContentRoutes = require('./routes/activityContent.route');
const paymentRoutes = require('./routes/payment.route');
const bookingRoutes = require('./routes/booking.route');
const transfersRoutes = require('./routes/transfers.route');
const locationsRoutes = require('./routes/locations.route');
const citiesRoutes = require('./routes/cities.route');
const { globalErrorHandler } = require('./middlewares/errorHandler.middleware');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const compression = require('compression');
const mongoSanitize = require('express-mongo-sanitize');
const xss = require('xss-clean');
const userDashboardRoutes = require('./routes/userdashboard.route');
const adminDashboardRoutes = require('./routes/admindashboard.route');
const reportsRoutes = require('./routes/reports.route');
const financialRoutes = require('./routes/financial.route');
const bookingManagementRoutes = require('./routes/bookingManagement.route');
const currencyRoutes = require('./routes/currency.route');
const destinationsRoutes = require('./routes/destinations.route');
const markupRoutes = require('./routes/markup.route');
const couponRoutes = require('./routes/coupon.route');
const emailRoutes = require('./routes/email.route');
const contactRoutes = require('./routes/contact.route');
const siteAccessRoutes = require('./routes/siteAccess.route');
const designLabRoutes = require('./routes/designLab.route');
const pushRoutes = require('./routes/push.route');
const { siteAccessGuard } = require('./middlewares/siteAccess.middleware');
const { corsOriginValidator } = require('./config/cors.config');
const { requestMetricsMiddleware, getLatencyStats } = require('./middlewares/requestMetrics.middleware');
const { streamHeroMedia } = require('./services/heroMedia.service');
const { initSentry } = require('./config/sentry.config');
const { getRedisClient, isRedisReady, redisGetJson, redisSetJson } = require('./config/redis.config');
require('./models/blacklistToken.model');
require('./models/notification.model');
require('./models/review.model');

dotenv.config();
initSentry();
connectToDb();
getRedisClient();
const app = express();

// Trust proxy - IMPORTANT for rate limiting behind Cloudflare / Render multi-hop proxies
app.set('trust proxy', true);

// Request ID + p95 latency instrumentation
app.use(requestMetricsMiddleware);

// Security middleware (allow cross-origin media/uploads and Google OAuth popups)
app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }
}));

// CORS - Must be early in middleware chain
app.use(cors({
    origin: corsOriginValidator,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: [
        'Content-Type',
        'Authorization',
        'Cookie',
        'x-site-access-token',
        'X-Site-Access-Token',
        'x-signature',
        'api-key',
        'Idempotency-Key',
        'X-Request-Id',
        'X-Admin-On-Behalf-User',
        'Accept',
        'Origin'
    ]
}));

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Cookie parser
app.use(cookieParser());

// Data sanitization
app.use(mongoSanitize());
app.use(xss());

// Compression
app.use(compression());

// Resolve real client IP across multi-hop proxies (Cloudflare -> Render LB -> Express)
const getClientIp = (req) => {
    const cfIp = req.headers['cf-connecting-ip'];
    if (cfIp && typeof cfIp === 'string') return cfIp.trim();
    const trueClientIp = req.headers['true-client-ip'];
    if (trueClientIp && typeof trueClientIp === 'string') return trueClientIp.trim();
    const xff = req.headers['x-forwarded-for'];
    if (xff && typeof xff === 'string') {
        const first = xff.split(',')[0].trim();
        if (first) return first;
    }
    return req.ip || req.socket?.remoteAddress || 'unknown';
};

const isPublicReadOnlyRequest = (req) => {
    if (req.method === 'OPTIONS') return true;
    const url = (req.originalUrl || req.url || '').split('?')[0];
    if (url === '/' || url === '/health') return true;
    if (req.method === 'GET') {
        if (url.startsWith('/api/settings/')) return true;
        if (url === '/api/currency/rate') return true;
        if (url === '/api/destinations' || url.startsWith('/api/destinations/')) return true;
        if (url === '/api/push/public-key') return true;
    }
    return false;
};

// General API rate limiting (more lenient, skips lightweight public config/read endpoints)
const generalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 2000,
    keyGenerator: getClientIp,
    validate: { trustProxy: false, xForwardedForHeader: false },
    skip: isPublicReadOnlyRequest,
    message: 'Too many requests from this IP, please try again later.',
    standardHeaders: true,
    legacyHeaders: false,
});

// Strict rate limiting for geocoding API (the problematic endpoint)
const geocodeLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 40, // 40 requests per minute
    keyGenerator: getClientIp,
    validate: { trustProxy: false, xForwardedForHeader: false },
    message: 'Too many geocoding requests, please try again later.',
    standardHeaders: true,
    legacyHeaders: false,
    // Check originalUrl because Express strips mount prefixes from req.path
    skip: (req) => req.originalUrl === '/health' || req.originalUrl === '/'
});

// Rate limiting for location & city search endpoints (autocomplete + HBX/GeoNames)
const locationSearchLimiter = rateLimit({
    windowMs: 1 * 60 * 1000, // 1 minute
    max: 120,
    keyGenerator: getClientIp,
    validate: { trustProxy: false, xForwardedForHeader: false },
    message: 'Too many location search requests, please try again later.',
    standardHeaders: true,
    legacyHeaders: false,
});

// Apply general rate limiter to all API routes
app.use('/api', generalLimiter);

// Static files (cross-origin accessible for uploaded hero images/videos)
app.use('/uploads', (req, res, next) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
}, express.static(path.join(__dirname, 'uploads')));

// Root route (no rate limit)
app.get('/', (req, res) => {
    res.json({
        message: 'TeleTrip Backend API is running!',
        status: 'OK',
        timestamp: new Date().toISOString()
    });
});

// Health check route (no rate limit)
app.get('/health', (req, res) => {
    const dbReady = mongoose.connection.readyState === 1;
    res.status(dbReady ? 200 : 503).json({
        status: dbReady ? 'OK' : 'DEGRADED',
        message: dbReady ? 'Server is running' : 'Database connection unavailable',
        database: dbReady ? 'connected' : 'disconnected',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        environment: process.env.NODE_ENV || 'development',
        latency: getLatencyStats(),
        redis: !process.env.REDIS_URL ? 'not_configured' : (isRedisReady() ? 'connected' : 'disconnected'),
        sentry: Boolean(process.env.SENTRY_DSN),
        version: '2026-12-26-v7'
    });
});

// Site Access Gate - Verification endpoint
app.use('/api/site-access', siteAccessRoutes);

// Public WhatsApp, Hero & Announcement settings (no auth required)
const SystemSettings = require('./models/systemsetting.model');
app.get('/api/settings/whatsapp', async (req, res) => {
  res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
  try {
    const cached = await redisGetJson('settings:whatsapp');
    if (cached) return res.json({ success: true, data: cached });
    const doc = await SystemSettings.findOne({ key: 'whatsapp_settings' }).lean();
    const value = doc?.value || { enabled: false, phoneNumber: '', defaultMessage: '', businessName: 'Telitrip Support', greetingText: 'Chat with us on WhatsApp', position: 'bottom-right' };
    await redisSetJson('settings:whatsapp', value, 120);
    res.json({ success: true, data: value });
  } catch (err) {
    res.json({ success: true, data: { enabled: false } });
  }
});

app.get('/api/settings/hero', async (req, res) => {
  res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
  try {
    const cached = await redisGetJson('settings:hero');
    if (cached !== null) return res.json({ success: true, data: cached });
    const doc = await SystemSettings.findOne({ key: 'hero_settings' }).lean();
    const value = doc?.value || null;
    if (value) await redisSetJson('settings:hero', value, 120);
    res.json({ success: true, data: value });
  } catch (err) {
    res.json({ success: true, data: null });
  }
});

app.get('/api/settings/hero/media/:id', (req, res) => {
  return streamHeroMedia(req, res, req.params.id);
});

app.get('/api/settings/announcement', async (req, res) => {
  res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
  try {
    const cached = await redisGetJson('settings:announcement');
    if (cached) return res.json({ success: true, data: cached });
    const doc = await SystemSettings.findOne({ key: 'announcement_settings' }).lean();
    const value = doc?.value || { enabled: false };
    await redisSetJson('settings:announcement', value, 120);
    res.json({ success: true, data: value });
  } catch (err) {
    res.json({ success: true, data: { enabled: false } });
  }
});

const { getBookingPolicySettings } = require('./utils/bookingRules.util');
app.get('/api/settings/booking-policy', async (req, res) => {
  res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
  const cached = await redisGetJson('settings:booking_policy');
  if (cached) return res.json({ success: true, data: cached });
  const policy = await getBookingPolicySettings();
  await redisSetJson('settings:booking_policy', policy, 120);
  res.json({ success: true, data: policy });
});

// Site lock removed — search & booking are gated by authenticated user accounts

// Routes 
app.use('/users', generalLimiter, userRoutes);
app.use('/api/geocode', geocodeLimiter);
app.use('/api/locations/address', geocodeLimiter);
app.use('/api', hotelRoutes);
app.use('/api/activities', activityRoutes);
app.use('/api/activity-content', activityContentRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/transfers', transfersRoutes);
app.use('/api/locations', locationSearchLimiter, locationsRoutes);
app.use('/api/cities', locationSearchLimiter, citiesRoutes);
app.use('/api/user', userDashboardRoutes);
app.use('/api/admin', adminDashboardRoutes);
app.use('/api/v1/admin', adminDashboardRoutes);
console.log('[Routes] Admin dashboard routes mounted at /api/admin and /api/v1/admin');
app.use('/api/v1/admin/email', emailRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/financial', financialRoutes);
app.use('/api/bookings', bookingManagementRoutes);
app.use('/api/currency', currencyRoutes);
app.use('/api/destinations', destinationsRoutes);
app.use('/api/markups', markupRoutes);
app.use('/api/v1/admin/markups', markupRoutes);
app.use('/api/coupons', couponRoutes);
app.use('/api/v1/admin/coupons', couponRoutes);
app.use('/api/design-lab', designLabRoutes);
app.use('/api/push', pushRoutes);

console.log('userRoutes:', typeof userRoutes);
console.log('hotelRoutes:', typeof hotelRoutes);
console.log('paymentRoutes:', typeof paymentRoutes);
console.log('bookingRoutes:', typeof bookingRoutes);

// Error handling middleware (MUST be last)
app.use(globalErrorHandler);

module.exports = app;