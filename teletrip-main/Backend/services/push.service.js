const crypto = require('crypto');
const PushSubscription = require('../models/pushSubscription.model');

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

async function saveSubscription(subscription, { userId = null, userRole = 'guest', userAgent = null } = {}) {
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
      userAgent: userAgent || null
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  return { success: true, id: record._id };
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
    return { sent: 0, failed: 0, removed: 0, skipped: true, reason: 'VAPID keys not configured' };
  }

  const body = JSON.stringify({
    title: payload.title || 'Telitrip',
    body: payload.body || '',
    url: payload.url || '/',
    icon: payload.icon || '/images/Favicon.png',
    badge: payload.badge || '/images/Favicon.png',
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

async function sendToAdmins(payload) {
  const records = await PushSubscription.find({ userRole: { $in: ['admin', 'super_admin'] } }).lean();
  return sendToRecords(records, payload);
}

async function sendToCustomers(payload) {
  const records = await PushSubscription.find({ userRole: { $in: ['guest', 'user', 'agent', 'partner'] } }).lean();
  return sendToRecords(records, payload);
}

async function broadcast(payload) {
  const records = await PushSubscription.find().lean();
  return sendToRecords(records, payload);
}

async function getStats() {
  const [total, admins, customers] = await Promise.all([
    PushSubscription.countDocuments(),
    PushSubscription.countDocuments({ userRole: { $in: ['admin', 'super_admin'] } }),
    PushSubscription.countDocuments({ userRole: { $in: ['guest', 'user', 'agent', 'partner'] } })
  ]);
  return { total, admins, customers, configured: isConfigured() };
}

module.exports = {
  getPublicKey,
  isConfigured,
  saveSubscription,
  removeSubscription,
  sendToUser,
  sendToAdmins,
  sendToCustomers,
  broadcast,
  getStats
};
