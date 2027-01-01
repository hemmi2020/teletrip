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
const { publicRouter: staticPagesPublicRoutes, adminRouter: staticPagesAdminRoutes } = require('./routes/staticPage.route');
const { publicRouter: mediaPublicRoutes, adminRouter: mediaAdminRoutes } = require('./routes/media.route');
const { getSiteSettings } = require('./utils/siteSettings.util');
const StaticPage = require('./models/staticPage.model');
const Destination = require('./models/destination.model');
const { siteAccessGuard } = require('./middlewares/siteAccess.middleware');
const { corsOriginValidator } = require('./config/cors.config');
const { requestMetricsMiddleware, getLatencyStats } = require('./middlewares/requestMetrics.middleware');
const { autoAuditMiddleware } = require('./middlewares/audit.middleware');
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

// Automatic Customer & Admin/CMS Audit Trail for state-changing requests
app.use(autoAuditMiddleware);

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
        if (url === '/api/pages' || url.startsWith('/api/pages/')) return true;
        if (url.startsWith('/api/media/')) return true;
        if (url === '/sitemap.xml' || url === '/robots.txt') return true;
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

app.get('/api/settings/site', async (req, res) => {
  res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
  try {
    const data = await getSiteSettings();
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to load site settings' });
  }
});

// Dynamic SEO sitemap.xml & robots.txt
app.get('/sitemap.xml', async (req, res) => {
  try {
    const baseUrl = (process.env.FRONTEND_URL || 'https://www.telitrip.com').replace(/\/+$/, '');
    const [pages, destinations] = await Promise.all([
      StaticPage.find({ status: 'published', 'seo.noindex': { $ne: true } }).select('slug updatedAt').lean().catch(() => []),
      Destination.find({ isActive: { $ne: false } }).select('slug updatedAt').lean().catch(() => []),
    ]);
    const corePaths = ['/', '/destinations', '/about', '/faqs', '/contact', '/privacy-policy', '/terms', '/cancellation-policy'];
    const urlSet = new Map();
    const today = new Date().toISOString().split('T')[0];
    corePaths.forEach((p) => urlSet.set(`${baseUrl}${p}`, { lastmod: today, priority: p === '/' ? '1.0' : '0.7' }));
    (pages || []).forEach((p) => {
      if (p?.slug) {
        const mod = p.updatedAt ? new Date(p.updatedAt).toISOString().split('T')[0] : today;
        urlSet.set(`${baseUrl}/${p.slug}`, { lastmod: mod, priority: '0.6' });
      }
    });
    (destinations || []).forEach((d) => {
      if (d?.slug) {
        const mod = d.updatedAt ? new Date(d.updatedAt).toISOString().split('T')[0] : today;
        urlSet.set(`${baseUrl}/destinations/${d.slug}`, { lastmod: mod, priority: '0.8' });
      }
    });
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...Array.from(urlSet.entries()).map(
        ([loc, meta]) => `  <url><loc>${loc}</loc><lastmod>${meta.lastmod}</lastmod><priority>${meta.priority}</priority></url>`
      ),
      '</urlset>',
    ].join('\n');
    res.set('Content-Type', 'application/xml; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=3600');
    res.send(xml);
  } catch (err) {
    res.status(500).send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>');
  }
});

app.get('/robots.txt', async (req, res) => {
  try {
    const baseUrl = (process.env.FRONTEND_URL || 'https://www.telitrip.com').replace(/\/+$/, '');
    const settings = await getSiteSettings();
    const allow = settings?.seo?.robotsAllowIndex !== false;
    const body = allow
      ? `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nSitemap: ${baseUrl}/sitemap.xml\n`
      : `User-agent: *\nDisallow: /\n`;
    res.set('Content-Type', 'text/plain; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=300');
    res.send(body);
  } catch (_) {
    res.set('Content-Type', 'text/plain; charset=utf-8');
    res.send('User-agent: *\nAllow: /\n');
  }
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
app.use('/api/pages', staticPagesPublicRoutes);
app.use('/api/admin/pages', staticPagesAdminRoutes);
app.use('/api/media', mediaPublicRoutes);
app.use('/api/admin/media', mediaAdminRoutes);

console.log('userRoutes:', typeof userRoutes);
console.log('hotelRoutes:', typeof hotelRoutes);
console.log('paymentRoutes:', typeof paymentRoutes);
console.log('bookingRoutes:', typeof bookingRoutes);

// Error handling middleware (MUST be last)
app.use(globalErrorHandler);

module.exports = app;