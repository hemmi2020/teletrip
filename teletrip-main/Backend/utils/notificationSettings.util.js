const SystemSettings = require('../models/systemsetting.model');

const CACHE_TTL_MS = 30 * 1000;
let cache = null;
let cacheExpiresAt = 0;

const DEFAULT_NOTIFICATION_SETTINGS = {
  admin: {
    newBooking: { email: true, push: true },
    bookingCancellation: { email: true, push: true },
    paymentReceived: { email: true, push: true },
    paymentFailed: { email: true, push: true },
    onHoldUrgent: { email: true, push: true },
    autoCancelWarning: { email: true, push: true },
    newUserSignup: { email: true, push: true },
    supportTicket: { email: true, push: true },
    contactInquiry: { email: true, push: true },
  },
  customer: {
    bookingConfirmation: { email: true, push: true },
    reservedBooking: { email: true, push: true },
    bookingCancellation: { email: true, push: true },
    bookingStatusUpdate: { email: true, push: true },
    hotelHcn: { email: true, push: true },
    paymentReceipt: { email: true, push: true },
    paymentFailed: { email: true, push: true },
    refundConfirmation: { email: true, push: true },
    autoCancelWarning: { email: true, push: true },
    checkinReminder: { email: true, push: true },
    feedbackRequest: { email: true, push: true },
    supportTicketReply: { email: true, push: true },
    accountSecurity: { email: true, push: true },
  },
};

function mergeNotificationSettings(raw = {}) {
  const merged = { admin: {}, customer: {} };
  for (const audience of ['admin', 'customer']) {
    const defaults = DEFAULT_NOTIFICATION_SETTINGS[audience];
    const incoming = raw?.[audience] && typeof raw[audience] === 'object' ? raw[audience] : {};
    for (const key of Object.keys(defaults)) {
      const incEvent = incoming[key] && typeof incoming[key] === 'object' ? incoming[key] : {};
      merged[audience][key] = {
        email: typeof incEvent.email === 'boolean' ? incEvent.email : defaults[key].email,
        push: typeof incEvent.push === 'boolean' ? incEvent.push : defaults[key].push,
      };
    }
  }
  return merged;
}

function invalidateNotificationSettingsCache() {
  cache = null;
  cacheExpiresAt = 0;
}

async function getNotificationSettings({ forceRefresh = false } = {}) {
  if (!forceRefresh && cache && Date.now() < cacheExpiresAt) {
    return cache;
  }
  try {
    const doc = await SystemSettings.findOne({ key: 'notification_settings' }).lean();
    const merged = mergeNotificationSettings(doc?.value || {});
    cache = merged;
    cacheExpiresAt = Date.now() + CACHE_TTL_MS;
    return merged;
  } catch (err) {
    console.warn('[NotificationSettings] Fallback to defaults:', err.message);
    return mergeNotificationSettings({});
  }
}

async function saveNotificationSettings(patch = {}, updatedBy = null) {
  const current = await getNotificationSettings({ forceRefresh: true });
  const mergedInput = {
    admin: { ...current.admin, ...(patch?.admin || {}) },
    customer: { ...current.customer, ...(patch?.customer || {}) },
  };
  const nextValue = mergeNotificationSettings(mergedInput);
  const doc = await SystemSettings.findOneAndUpdate(
    { key: 'notification_settings' },
    {
      key: 'notification_settings',
      value: nextValue,
      category: 'notifications',
      updatedBy: updatedBy || undefined,
    },
    { upsert: true, new: true }
  );
  cache = nextValue;
  cacheExpiresAt = Date.now() + CACHE_TTL_MS;
  return doc?.value || nextValue;
}

async function isNotificationEnabled(audience, eventKey, channel = 'email') {
  try {
    const settings = await getNotificationSettings();
    const entry = settings?.[audience]?.[eventKey];
    if (!entry) return true;
    return entry[channel] !== false;
  } catch {
    return true;
  }
}

module.exports = {
  DEFAULT_NOTIFICATION_SETTINGS,
  mergeNotificationSettings,
  getNotificationSettings,
  saveNotificationSettings,
  invalidateNotificationSettingsCache,
  isNotificationEnabled,
};
