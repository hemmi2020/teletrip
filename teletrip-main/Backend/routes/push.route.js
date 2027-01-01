const express = require('express');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const pushService = require('../services/push.service');
const PushCampaign = require('../models/pushCampaign.model');
const User = require('../models/user.model');
const { authUser, requireRole } = require('../middlewares/auth.middleware');

const requireAdmin = [authUser, requireRole(['admin', 'super_admin'])];

const getClientIp = (req) => {
  const cfIp = req.headers?.['cf-connecting-ip'];
  if (cfIp && typeof cfIp === 'string') return cfIp.trim();
  const xff = req.headers?.['x-forwarded-for'];
  if (xff && typeof xff === 'string') return xff.split(',')[0].trim();
  return req.ip || req.socket?.remoteAddress || 'unknown';
};

const pushLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyGenerator: getClientIp,
  validate: { trustProxy: false, xForwardedForHeader: false },
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many push subscription requests. Please try again later.' }
});

function isAllowedPushEndpoint(urlStr) {
  if (typeof urlStr !== 'string' || !urlStr.trim() || urlStr.length > 1000) return false;
  let parsed;
  try {
    parsed = new URL(urlStr.trim());
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' || (parsed.port && parsed.port !== '443')) return false;
  const host = parsed.hostname.toLowerCase();
  if (host === 'fcm.googleapis.com' || host === 'android.googleapis.com') return true;
  if (host === 'updates.push.services.mozilla.com' || host.endsWith('.push.services.mozilla.com')) return true;
  if (host === 'web.push.apple.com' || host.endsWith('.push.apple.com')) return true;
  if (host.endsWith('.notify.windows.com')) return true;
  return false;
}

async function attachOptionalUser(req, _res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (token && process.env.JWT_SECRET) {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const userId = decoded._id || decoded.id || decoded.userId;
      if (userId) {
        const user = await User.findById(userId).select('_id role').lean();
        if (user) {
          req.user = user;
        }
      }
    }
  } catch {
    // Allow guest subscription when token is missing or invalid
  }
  next();
}

// Public VAPID key for browser PushManager.subscribe()
router.get('/public-key', (_req, res) => {
  const publicKey = pushService.getPublicKey();
  res.json({
    success: Boolean(publicKey),
    configured: pushService.isConfigured(),
    publicKey
  });
});

// Subscribe current browser (links to user/admin if JWT provided)
router.post('/subscribe', pushLimiter, attachOptionalUser, async (req, res) => {
  try {
    const { subscription, marketingOptIn } = req.body;
    if (!subscription || !isAllowedPushEndpoint(subscription.endpoint)) {
      return res.status(400).json({ success: false, message: 'Invalid push subscription endpoint' });
    }
    const result = await pushService.saveSubscription(subscription, {
      userId: req.user?._id || null,
      userRole: req.user?.role || 'guest',
      userAgent: req.get('User-Agent') || null,
      marketingOptIn: typeof marketingOptIn === 'boolean' ? marketingOptIn : true
    });
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to save subscription' });
  }
});

// Unsubscribe browser endpoint
router.post('/unsubscribe', pushLimiter, async (req, res) => {
  try {
    const { endpoint } = req.body;
    if (!isAllowedPushEndpoint(endpoint)) {
      return res.status(400).json({ success: false, message: 'Invalid push subscription endpoint' });
    }
    await pushService.removeSubscription(endpoint);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to unsubscribe' });
  }
});

// Authenticated user: read push preferences
router.get('/preferences', authUser, async (req, res) => {
  try {
    const prefs = await pushService.getUserPreferences(req.user._id || req.user.id);
    res.json({ success: true, data: prefs });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load push preferences' });
  }
});

// Authenticated user: update marketing push opt-in
router.put('/preferences', authUser, async (req, res) => {
  try {
    const { marketingOptIn } = req.body;
    const result = await pushService.updateMarketingOptIn(req.user._id || req.user.id, Boolean(marketingOptIn));
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to update push preferences' });
  }
});

// Admin: subscription stats
router.get('/admin/stats', ...requireAdmin, async (_req, res) => {
  try {
    const stats = await pushService.getStats();
    res.json({ success: true, data: stats });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load push stats' });
  }
});

// Admin: recent campaign history
router.get('/admin/history', ...requireAdmin, async (req, res) => {
  try {
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 15));
    const campaigns = await PushCampaign.find()
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('sentBy', 'fullname email')
      .lean();
    res.json({ success: true, data: campaigns });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load campaign history' });
  }
});

// Admin: send push notification (admins / marketing / customers / all / specific user)
router.post('/admin/send', ...requireAdmin, async (req, res) => {
  try {
    const { audience = 'admins', targetUser, title, body, url = '/', image = '' } = req.body;
    if (!title || !body) {
      return res.status(400).json({ success: false, message: 'Title and message body are required' });
    }
    const payload = {
      title: String(title).trim(),
      body: String(body).trim(),
      url: String(url || '/').trim(),
      ...(image ? { image: String(image).trim() } : {})
    };

    let result;
    if (audience === 'all') {
      result = await pushService.broadcast(payload);
    } else if (audience === 'marketing') {
      result = await pushService.sendToMarketingOptedIn(payload);
    } else if (audience === 'customers') {
      result = await pushService.sendToCustomers(payload);
    } else if (audience === 'user') {
      if (!targetUser) {
        return res.status(400).json({ success: false, message: 'Target customer email or user ID is required' });
      }
      result = await pushService.sendToTargetUser(targetUser, payload);
    } else {
      result = await pushService.sendToAdmins(payload);
    }
    await PushCampaign.create({
      audience: ['admins', 'customers', 'marketing', 'all', 'user'].includes(audience) ? audience : 'admins',
      targetUser: audience === 'user' ? String(targetUser || '').trim() : null,
      title: payload.title,
      body: payload.body,
      url: payload.url,
      image: payload.image || null,
      sent: result?.sent || 0,
      failed: result?.failed || 0,
      removed: result?.removed || 0,
      total: result?.total || 0,
      skipped: Boolean(result?.skipped),
      sentBy: req.user?._id || req.user?.id || null,
    }).catch((e) => console.warn('[PUSH] Failed to log campaign:', e.message));

    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to send push notification' });
  }
});

router.isAllowedPushEndpoint = isAllowedPushEndpoint;
module.exports = router;
