const express = require('express');
const jwt = require('jsonwebtoken');
const router = express.Router();
const pushService = require('../services/push.service');
const User = require('../models/user.model');
const { authUser, requireRole } = require('../middlewares/auth.middleware');

const requireAdmin = [authUser, requireRole(['admin', 'super_admin'])];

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
router.post('/subscribe', attachOptionalUser, async (req, res) => {
  try {
    const { subscription } = req.body;
    const result = await pushService.saveSubscription(subscription, {
      userId: req.user?._id || null,
      userRole: req.user?.role || 'guest',
      userAgent: req.get('User-Agent') || null
    });
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to save subscription' });
  }
});

// Unsubscribe browser endpoint
router.post('/unsubscribe', async (req, res) => {
  try {
    const { endpoint } = req.body;
    await pushService.removeSubscription(endpoint);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to unsubscribe' });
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

// Admin: send push notification to all / admins / customers
router.post('/admin/send', ...requireAdmin, async (req, res) => {
  try {
    const { audience = 'admins', title, body, url = '/admin/dashboard' } = req.body;
    if (!title || !body) {
      return res.status(400).json({ success: false, message: 'Title and message body are required' });
    }
    const payload = { title: String(title).trim(), body: String(body).trim(), url: String(url || '/').trim() };
    let result;
    if (audience === 'all') {
      result = await pushService.broadcast(payload);
    } else if (audience === 'customers') {
      result = await pushService.sendToCustomers(payload);
    } else {
      result = await pushService.sendToAdmins(payload);
    }
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to send push notification' });
  }
});

module.exports = router;
