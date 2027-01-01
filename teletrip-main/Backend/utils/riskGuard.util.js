const SystemSettings = require('../models/systemsetting.model');
const User = require('../models/user.model');

const SETTINGS_KEY = 'api_risk_guard_settings';
const CACHE_TTL_MS = 30 * 1000;
const ALLOWED_ROLES = ['super_admin', 'admin', 'support_agent', 'content_editor'];

const DEFAULT_RISK_GUARD_SETTINGS = {
  // Emergency Kill-Switch
  freezeAllSupplierBookings: false,
  freezeHotels: false,
  freezeActivities: false,
  freezeTransfers: false,
  freezeReason: '',

  // Spend Caps (PKR; 0 = unlimited)
  globalDailySpendCapPkr: 5000000,
  globalHourlySpendCapPkr: 1500000,
  perUserDailySpendCapPkr: 1000000,

  // Velocity Caps (0 = unlimited)
  perUserMaxBookingsPerHour: 5,
  perUserMaxBookingsPerDay: 12,

  // Pay-on-Site Exposure Caps (PKR; 0 = unlimited)
  payOnSiteMaxSingleBookingPkr: 350000,
  payOnSiteMaxTotalUnpaidPkr: 600000,
  globalMaxActiveUnpaidPkr: 3000000,

  // High-Value Alert & Negative-Margin Protection
  highValueAlertThresholdPkr: 300000,
  enforceNegativeMarginGuard: true,
  maxAllowedLossPercent: 2,

  // Admin Account Security
  requireAdmin2FA: false,

  // Dynamic Daily Summary & Alert Routing
  dailySummaryEnabled: true,
  dailySummaryTimePkt: '09:00',
  dailySummaryIncludeHbxReconciliation: true,
  dailySummaryRecipientRoles: ['super_admin', 'admin'],
  dailySummaryExtraEmails: [],
  alertRecipientRoles: ['super_admin', 'admin'],
  alertExtraEmails: [],
};

let cachedSettings = { ...DEFAULT_RISK_GUARD_SETTINGS };
let cachedAt = 0;

function toNonNegNumber(val, fallback) {
  if (val === '' || val === null || val === undefined) return fallback;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return n;
}

function normalizeTimeHHMM(val, fallback = '09:00') {
  const s = String(val || '').trim();
  const match = s.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallback;
  const hh = Math.min(23, Math.max(0, parseInt(match[1], 10)));
  const mm = Math.min(59, Math.max(0, parseInt(match[2], 10)));
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function normalizeRoles(rawRoles, fallback = ['super_admin', 'admin']) {
  if (!Array.isArray(rawRoles)) return [...fallback];
  const filtered = [...new Set(
    rawRoles
      .map((r) => String(r || '').trim().toLowerCase())
      .filter((r) => ALLOWED_ROLES.includes(r))
  )];
  return filtered.length > 0 ? filtered : [...fallback];
}

function normalizeEmailList(raw) {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[,;\n]+/)
      : [];
  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const clean = String(item || '').trim().toLowerCase();
    if (clean && emailRe.test(clean) && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function normalizeRiskGuardSettings(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_RISK_GUARD_SETTINGS;
  return {
    freezeAllSupplierBookings:
      typeof src.freezeAllSupplierBookings === 'boolean' ? src.freezeAllSupplierBookings : d.freezeAllSupplierBookings,
    freezeHotels: typeof src.freezeHotels === 'boolean' ? src.freezeHotels : d.freezeHotels,
    freezeActivities: typeof src.freezeActivities === 'boolean' ? src.freezeActivities : d.freezeActivities,
    freezeTransfers: typeof src.freezeTransfers === 'boolean' ? src.freezeTransfers : d.freezeTransfers,
    freezeReason: typeof src.freezeReason === 'string' ? src.freezeReason.trim().slice(0, 300) : d.freezeReason,

    globalDailySpendCapPkr: toNonNegNumber(src.globalDailySpendCapPkr, d.globalDailySpendCapPkr),
    globalHourlySpendCapPkr: toNonNegNumber(src.globalHourlySpendCapPkr, d.globalHourlySpendCapPkr),
    perUserDailySpendCapPkr: toNonNegNumber(src.perUserDailySpendCapPkr, d.perUserDailySpendCapPkr),

    perUserMaxBookingsPerHour: Math.floor(toNonNegNumber(src.perUserMaxBookingsPerHour, d.perUserMaxBookingsPerHour)),
    perUserMaxBookingsPerDay: Math.floor(toNonNegNumber(src.perUserMaxBookingsPerDay, d.perUserMaxBookingsPerDay)),

    payOnSiteMaxSingleBookingPkr: toNonNegNumber(src.payOnSiteMaxSingleBookingPkr, d.payOnSiteMaxSingleBookingPkr),
    payOnSiteMaxTotalUnpaidPkr: toNonNegNumber(src.payOnSiteMaxTotalUnpaidPkr, d.payOnSiteMaxTotalUnpaidPkr),
    globalMaxActiveUnpaidPkr: toNonNegNumber(src.globalMaxActiveUnpaidPkr, d.globalMaxActiveUnpaidPkr),

    highValueAlertThresholdPkr: toNonNegNumber(src.highValueAlertThresholdPkr, d.highValueAlertThresholdPkr),
    enforceNegativeMarginGuard:
      typeof src.enforceNegativeMarginGuard === 'boolean' ? src.enforceNegativeMarginGuard : d.enforceNegativeMarginGuard,
    maxAllowedLossPercent: Math.min(50, toNonNegNumber(src.maxAllowedLossPercent, d.maxAllowedLossPercent)),

    requireAdmin2FA: typeof src.requireAdmin2FA === 'boolean' ? src.requireAdmin2FA : d.requireAdmin2FA,

    dailySummaryEnabled: typeof src.dailySummaryEnabled === 'boolean' ? src.dailySummaryEnabled : d.dailySummaryEnabled,
    dailySummaryTimePkt: normalizeTimeHHMM(src.dailySummaryTimePkt, d.dailySummaryTimePkt),
    dailySummaryIncludeHbxReconciliation:
      typeof src.dailySummaryIncludeHbxReconciliation === 'boolean'
        ? src.dailySummaryIncludeHbxReconciliation
        : d.dailySummaryIncludeHbxReconciliation,
    dailySummaryRecipientRoles: normalizeRoles(src.dailySummaryRecipientRoles, d.dailySummaryRecipientRoles),
    dailySummaryExtraEmails: normalizeEmailList(src.dailySummaryExtraEmails),
    alertRecipientRoles: normalizeRoles(src.alertRecipientRoles, d.alertRecipientRoles),
    alertExtraEmails: normalizeEmailList(src.alertExtraEmails),
  };
}

function setCachedRiskGuardSettings(val) {
  cachedSettings = normalizeRiskGuardSettings(val);
  cachedAt = Date.now();
  return cachedSettings;
}

function getCachedRiskGuardSettingsSync() {
  return cachedSettings || DEFAULT_RISK_GUARD_SETTINGS;
}

async function getRiskGuardSettings({ forceRefresh = false } = {}) {
  if (!forceRefresh && cachedAt > 0 && Date.now() - cachedAt < CACHE_TTL_MS) {
    return { ...cachedSettings };
  }
  try {
    const doc = await SystemSettings.findOne({ key: SETTINGS_KEY }).lean();
    return { ...setCachedRiskGuardSettings(doc?.value || {}) };
  } catch (err) {
    console.warn('[RiskGuard] Using cached/default settings:', err.message);
    return { ...(cachedSettings || DEFAULT_RISK_GUARD_SETTINGS) };
  }
}

async function saveRiskGuardSettings(payload = {}, updatedBy = null) {
  const current = await getRiskGuardSettings({ forceRefresh: true });
  const merged = normalizeRiskGuardSettings({ ...current, ...(payload || {}) });
  const doc = await SystemSettings.findOneAndUpdate(
    { key: SETTINGS_KEY },
    { key: SETTINGS_KEY, value: merged, updatedBy: updatedBy || null },
    { upsert: true, new: true }
  );
  return { ...setCachedRiskGuardSettings(doc.value) };
}

/**
 * Dynamically resolve active admin recipient emails from MongoDB by role,
 * merged with optional extra emails and ADMIN_EMAIL env fallback.
 */
async function resolveDynamicAdminEmails(roles = ['super_admin', 'admin'], extraEmails = []) {
  const validRoles = normalizeRoles(roles, ['super_admin', 'admin']);
  const extras = normalizeEmailList(extraEmails);

  let dbAdmins = [];
  try {
    dbAdmins = await User.find({
      role: { $in: validRoles },
      status: 'active',
      isDeleted: { $ne: true },
    })
      .select('email fullname role twoFactorEnabled')
      .lean();
  } catch (err) {
    console.warn('[RiskGuard] Failed querying dynamic admin emails:', err.message);
  }

  const seen = new Set();
  const emails = [];
  const admins = [];

  for (const u of dbAdmins) {
    const email = String(u.email || '').trim().toLowerCase();
    if (!email) continue;
    const name =
      typeof u.fullname === 'string'
        ? u.fullname.trim()
        : [u.fullname?.firstname, u.fullname?.lastname].filter(Boolean).join(' ').trim() || email;
    admins.push({
      _id: u._id,
      email,
      name,
      role: u.role,
      twoFactorEnabled: Boolean(u.twoFactorEnabled),
    });
    if (!seen.has(email)) {
      seen.add(email);
      emails.push(email);
    }
  }

  for (const ex of extras) {
    if (!seen.has(ex)) {
      seen.add(ex);
      emails.push(ex);
    }
  }

  if (emails.length === 0 && process.env.ADMIN_EMAIL) {
    const fallback = String(process.env.ADMIN_EMAIL).trim().toLowerCase();
    if (fallback) emails.push(fallback);
  }

  return { emails, admins };
}

if (process.env.NODE_ENV !== 'test') {
  setImmediate(() => {
    getRiskGuardSettings().catch(() => {});
  });
}

module.exports = {
  SETTINGS_KEY,
  ALLOWED_ROLES,
  DEFAULT_RISK_GUARD_SETTINGS,
  normalizeRiskGuardSettings,
  setCachedRiskGuardSettings,
  getCachedRiskGuardSettingsSync,
  getRiskGuardSettings,
  saveRiskGuardSettings,
  resolveDynamicAdminEmails,
};
