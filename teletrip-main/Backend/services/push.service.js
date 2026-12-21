const crypto = require('crypto');
const mongoose = require('mongoose');
const PushSubscription = require('../models/pushSubscription.model');
const User = require('../models/user.model');

let webpush = null;
let configured = false;

function getWebPush() {
  if (!webpush) {
    try {
      webpush = require('web-push');
    } catch {
      console.warn('[PUSH] web-push package is not installed. Run npm install in Backend.');
      return null;
    }
  }

  if (!configured) {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT || 'mailto:customer@telitrip.com';
    if (!publicKey || !privateKey) {
      return null;
    }
    try {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      configured = true;
    } catch (err) {
      console.warn('[PUSH] Failed to configure VAPID details:', err.message);
      return null;
    }
  }

  return webpush;
}

function hashEndpoint(endpoint) {
  return crypto.createHash('sha256').update(String(endpoint)).digest('hex');
}

function getPublicKey() {
  return process.env.VAPID_PUBLIC_KEY || null;
}

function isConfigured() {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

function sanitizeUrl(rawUrl, fallback = '/') {
  const s = String(rawUrl || '').trim();
  if (!s) return fallback;
  if (s.startsWith('/') || /^https?:\/\//i.test(s)) return s;
  return fallback;
}

async function saveSubscription(subscription, { userId = null, userRole = 'guest', userAgent = null, marketingOptIn = true } = {}) {
  if (!subscription?.endpoint || !subscription?.keys?.p256dh || !subscription?.keys?.auth) {
    throw new Error('Invalid push subscription: endpoint, keys.p256dh, and keys.auth are required');
  }
  const endpointHash = hashEndpoint(subscription.endpoint);
  const normalizedRole = ['guest', 'user', 'agent', 'partner', 'admin', 'super_admin'].includes(userRole)
    ? userRole
    : 'user';

  const record = await PushSubscription.findOneAndUpdate(
    { endpointHash },
    {
      endpoint: subscription.endpoint,
      endpointHash,
      keys: {
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth
      },
      ...(userId ? { userId } : {}),
      userRole: normalizedRole,
      userAgent: userAgent || null,
      ...(typeof marketingOptIn === 'boolean' ? { marketingOptIn } : {})
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  return { success: true, id: record._id, marketingOptIn: record.marketingOptIn };
}

async function updateMarketingOptIn(userId, optIn) {
  if (!userId) return { updated: 0 };
  const result = await PushSubscription.updateMany(
    { userId },
    { $set: { marketingOptIn: Boolean(optIn) } }
  );
  return { updated: result.modifiedCount || 0, marketingOptIn: Boolean(optIn) };
}

async function getUserPreferences(userId) {
  if (!userId) return { subscribed: false, deviceCount: 0, marketingOptIn: true };
  const records = await PushSubscription.find({ userId }).select('marketingOptIn').lean();
  const deviceCount = records.length;
  const marketingOptIn = deviceCount === 0 ? true : records.some(r => r.marketingOptIn !== false);
  return { subscribed: deviceCount > 0, deviceCount, marketingOptIn };
}

async function removeSubscription(endpoint) {
  if (!endpoint) return { success: false };
  const endpointHash = hashEndpoint(endpoint);
  await PushSubscription.deleteMany({ endpointHash });
  return { success: true };
}

async function sendToRecords(records, payload) {
  const wp = getWebPush();
  if (!wp) {
    return { sent: 0, failed: 0, removed: 0, total: records.length, skipped: true, reason: 'VAPID keys not configured' };
  }
  if (!records || records.length === 0) {
    return { sent: 0, failed: 0, removed: 0, total: 0 };
  }

  const image = payload.image ? sanitizeUrl(payload.image, '') : '';
  const actions = Array.isArray(payload.actions)
    ? payload.actions
        .filter((a) => a && a.action && a.title)
        .slice(0, 2)
        .map((a) => ({
          action: String(a.action).slice(0, 40),
          title: String(a.title).slice(0, 40),
          ...(a.url ? { url: sanitizeUrl(a.url, '/') } : {}),
        }))
    : undefined;
  const body = JSON.stringify({
    title: String(payload.title || 'Telitrip').slice(0, 120),
    body: String(payload.body || '').slice(0, 300),
    url: sanitizeUrl(payload.url, '/'),
    icon: payload.icon || '/images/Favicon.png',
    badge: payload.badge || '/images/Favicon.png',
    ...(image ? { image } : {}),
    ...(payload.requireInteraction ? { requireInteraction: true } : {}),
    ...(actions && actions.length > 0 ? { actions } : {}),
    tag: payload.tag || 'telitrip-notification',
    data: payload.data || {}
  });

  let sent = 0;
  let failed = 0;
  let removed = 0;

  await Promise.all(
    records.map(async (rec) => {
      try {
        await wp.sendNotification(
          { endpoint: rec.endpoint, keys: { p256dh: rec.keys.p256dh, auth: rec.keys.auth } },
          body
        );
        sent++;
      } catch (err) {
        const statusCode = err?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await PushSubscription.deleteOne({ _id: rec._id }).catch(() => {});
          removed++;
        } else {
          failed++;
        }
      }
    })
  );

  return { sent, failed, removed, total: records.length };
}

async function sendToUser(userId, payload) {
  if (!userId) return { sent: 0, failed: 0, removed: 0, total: 0 };
  const records = await PushSubscription.find({ userId }).lean();
  return sendToRecords(records, payload);
}

async function sendToUserByEmail(email, payload) {
  if (!email) return { sent: 0, failed: 0, removed: 0, total: 0 };
  const user = await User.findOne({ email: String(email).trim().toLowerCase() }).select('_id').lean();
  if (!user?._id) return { sent: 0, failed: 0, removed: 0, total: 0 };
  return sendToUser(user._id, payload);
}

async function sendToTargetUser(target, payload) {
  if (!target) return { sent: 0, failed: 0, removed: 0, total: 0 };
  const trimmed = String(target).trim();
  if (mongoose.Types.ObjectId.isValid(trimmed)) {
    return sendToUser(trimmed, payload);
  }
  return sendToUserByEmail(trimmed, payload);
}

async function sendToAdmins(payload) {
  const records = await PushSubscription.find({ userRole: { $in: ['admin', 'super_admin'] } }).lean();
  return sendToRecords(records, payload);
}

async function sendToCustomers(payload) {
  const records = await PushSubscription.find({ userRole: { $in: ['guest', 'user', 'agent', 'partner'] } }).lean();
  return sendToRecords(records, payload);
}

async function sendToMarketingOptedIn(payload) {
  const records = await PushSubscription.find({
    userRole: { $in: ['guest', 'user', 'agent', 'partner'] },
    marketingOptIn: true
  }).lean();
  return sendToRecords(records, payload);
}

async function broadcast(payload) {
  const records = await PushSubscription.find().lean();
  return sendToRecords(records, payload);
}

async function getStats() {
  const [total, admins, customers, marketingOptedIn] = await Promise.all([
    PushSubscription.countDocuments(),
    PushSubscription.countDocuments({ userRole: { $in: ['admin', 'super_admin'] } }),
    PushSubscription.countDocuments({ userRole: { $in: ['guest', 'user', 'agent', 'partner'] } }),
    PushSubscription.countDocuments({
      userRole: { $in: ['guest', 'user', 'agent', 'partner'] },
      marketingOptIn: true
    })
  ]);
  return { total, admins, customers, marketingOptedIn, configured: isConfigured() };
}

module.exports = {
  getPublicKey,
  isConfigured,
  saveSubscription,
  updateMarketingOptIn,
  getUserPreferences,
  removeSubscription,
  sendToUser,
  sendToUserByEmail,
  sendToTargetUser,
  sendToAdmins,
  sendToCustomers,
  sendToMarketingOptedIn,
  broadcast,
  getStats
};
