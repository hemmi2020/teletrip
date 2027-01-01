const mongoose = require('mongoose');
const Booking = require('../models/booking.model');
const User = require('../models/user.model');
const AdminActivity = require('../models/adminactivity.model');
const emailService = require('./email.service');
const pushService = require('./push.service');
const { getRiskGuardSettings, resolveDynamicAdminEmails } = require('../utils/riskGuard.util');

const ALERT_DEDUPE_MS = 5 * 60 * 1000;
const recentAlerts = new Map();

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;');
}

function formatPkr(amount) {
  const n = Math.round(Number(amount) || 0);
  return `PKR ${n.toLocaleString('en-PK')}`;
}

function getBookingPkrValue(doc = {}) {
  return Number(doc?.currencyConversion?.totalPKR || doc?.pricing?.totalAmount || doc?.totalAmount || 0) || 0;
}

function shouldSuppressDuplicateAlert(dedupeKey) {
  if (!dedupeKey) return false;
  const now = Date.now();
  const prev = recentAlerts.get(dedupeKey);
  if (prev && now - prev < ALERT_DEDUPE_MS) {
    return true;
  }
  recentAlerts.set(dedupeKey, now);
  if (recentAlerts.size > 500) {
    for (const [k, ts] of recentAlerts.entries()) {
      if (now - ts >= ALERT_DEDUPE_MS) recentAlerts.delete(k);
    }
  }
  return false;
}

async function sendAdminSecurityAlert({
  title,
  severity = 'critical',
  summary = '',
  details = {},
  dedupeKey = null,
  actionUrl = '/admin/dashboard?tab=settings',
}) {
  if (shouldSuppressDuplicateAlert(dedupeKey)) return { suppressed: true };

  try {
    const settings = await getRiskGuardSettings();
    const { emails } = await resolveDynamicAdminEmails(settings.alertRecipientRoles, settings.alertExtraEmails);
    const badgeColor = severity === 'critical' ? '#b91c1c' : severity === 'warning' ? '#b45309' : '#1d4ed8';
    const badgeBg = severity === 'critical' ? '#fef2f2' : severity === 'warning' ? '#fffbeb' : '#eff6ff';
    const frontendUrl = (process.env.FRONTEND_URL || 'https://telitrip.com').replace(/\/+$/, '');
    const fullUrl = actionUrl.startsWith('http') ? actionUrl : `${frontendUrl}${actionUrl}`;

    const rowsHtml = Object.entries(details || {})
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(
        ([k, v]) => `
          <tr>
            <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;font-weight:600;width:38%;">${escapeHtml(k)}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;">${escapeHtml(typeof v === 'object' ? JSON.stringify(v) : String(v))}</td>
          </tr>`
      )
      .join('');

    const html = `
      <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:14px;background:#ffffff;">
        <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:${badgeBg};color:${badgeColor};font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:10px;">
          ${escapeHtml(severity)} alert
        </div>
        <h2 style="margin:0 0 8px;color:#0f172a;font-size:20px;">${escapeHtml(title)}</h2>
        ${summary ? `<p style="margin:0 0 16px;color:#334155;font-size:14px;line-height:1.5;">${escapeHtml(summary)}</p>` : ''}
        ${rowsHtml ? `<table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;margin-bottom:18px;">${rowsHtml}</table>` : ''}
        <a href="${escapeHtml(fullUrl)}" style="display:inline-block;padding:10px 18px;border-radius:10px;background:#0f172a;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;">Open Admin Security Panel</a>
        <p style="margin:18px 0 0;color:#94a3b8;font-size:11px;">Telitrip Automated Supplier API Risk Guard • ${escapeHtml(new Date().toISOString())}</p>
      </div>
    `;

    const text = [
      `[${severity.toUpperCase()}] ${title}`,
      summary,
      ...Object.entries(details || {}).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`),
      `Panel: ${fullUrl}`,
    ]
      .filter(Boolean)
      .join('\n');

    if (emails.length > 0) {
      await emailService.sendEmail({
        to: emails.join(','),
        skipAdminBcc: true,
        subject: `[Telitrip ${severity.toUpperCase()}] ${title}`,
        html,
        text,
        logMeta: { templateKey: 'security_risk_alert' },
      });
    }

    await pushService.sendToAdmins({
      title: `${severity === 'critical' ? '🚨 ' : '⚠️ '}${title}`,
      body: summary || 'Review the Admin API Security & Risk panel immediately.',
      url: actionUrl,
      tag: dedupeKey || `risk-${Date.now()}`,
    }).catch(() => {});

    return { sent: true, recipients: emails };
  } catch (err) {
    console.warn('[RiskGuard] Alert dispatch warning:', err.message);
    return { sent: false, error: err.message };
  }
}

async function logRiskEvent(action, { userId = null, targetId = null, description = '', metadata = {} } = {}) {
  try {
    await AdminActivity.create({
      actorType: userId ? 'customer' : 'system',
      adminId: userId || undefined,
      action,
      targetType: 'booking',
      targetId: targetId || undefined,
      description,
      metadata,
    });
  } catch (err) {
    console.warn('[RiskGuard] Activity log warning:', err.message);
  }
}

async function aggregateConfirmedSpend(sinceDate, extraMatch = {}) {
  const rows = await Booking.aggregate([
    {
      $match: {
        status: { $in: ['confirmed', 'completed'] },
        createdAt: { $gte: sinceDate },
        ...extraMatch,
      },
    },
    {
      $group: {
        _id: null,
        count: { $sum: 1 },
        totalPkr: {
          $sum: {
            $ifNull: ['$currencyConversion.totalPKR', { $ifNull: ['$pricing.totalAmount', 0] }],
          },
        },
      },
    },
  ]);
  return { count: rows[0]?.count || 0, totalPkr: Math.round(rows[0]?.totalPkr || 0) };
}

async function aggregateActiveUnpaid(extraMatch = {}) {
  const rows = await Booking.aggregate([
    {
      $match: {
        status: { $nin: ['cancelled', 'expired', 'refunded', 'completed'] },
        'payment.status': { $nin: ['completed', 'paid'] },
        ...extraMatch,
      },
    },
    {
      $group: {
        _id: null,
        count: { $sum: 1 },
        totalPkr: {
          $sum: {
            $ifNull: ['$currencyConversion.totalPKR', { $ifNull: ['$pricing.totalAmount', 0] }],
          },
        },
      },
    },
  ]);
  return { count: rows[0]?.count || 0, totalPkr: Math.round(rows[0]?.totalPkr || 0) };
}

async function getLiveRiskMetrics() {
  const now = Date.now();
  const oneHourAgo = new Date(now - 60 * 60 * 1000);
  const oneDayAgo = new Date(now - 24 * 60 * 60 * 1000);

  const [
    hourly,
    daily,
    activeUnpaid,
    cancellationFailedCount,
    onHoldCount,
    blocked24hCount,
    adminAccounts,
  ] = await Promise.all([
    aggregateConfirmedSpend(oneHourAgo),
    aggregateConfirmedSpend(oneDayAgo),
    aggregateActiveUnpaid(),
    Booking.countDocuments({ status: 'cancellation_failed' }),
    Booking.countDocuments({ status: 'on_hold' }),
    AdminActivity.countDocuments({ action: 'risk_guard_blocked', createdAt: { $gte: oneDayAgo } }),
    User.find({
      role: { $in: ['super_admin', 'admin'] },
      status: 'active',
      isDeleted: { $ne: true },
    })
      .select('email fullname role twoFactorEnabled lastLogin')
      .sort({ role: -1, email: 1 })
      .lean(),
  ]);

  const adminTwoFactorStatus = adminAccounts.map((u) => ({
    _id: u._id,
    email: u.email,
    name:
      typeof u.fullname === 'string'
        ? u.fullname.trim()
        : [u.fullname?.firstname, u.fullname?.lastname].filter(Boolean).join(' ').trim() || u.email,
    role: u.role,
    twoFactorEnabled: Boolean(u.twoFactorEnabled),
    lastLogin: u.lastLogin || null,
  }));

  return {
    hourlySpendPkr: hourly.totalPkr,
    hourlyConfirmedCount: hourly.count,
    dailySpendPkr: daily.totalPkr,
    dailyConfirmedCount: daily.count,
    activeUnpaidPkr: activeUnpaid.totalPkr,
    activeUnpaidCount: activeUnpaid.count,
    cancellationFailedCount,
    onHoldCount,
    blocked24hCount,
    adminTwoFactorStatus,
    adminsWithout2FACount: adminTwoFactorStatus.filter((a) => !a.twoFactorEnabled).length,
    capturedAt: new Date().toISOString(),
  };
}

/**
 * Centralized pre-supplier-booking financial & security circuit breaker.
 * Call right before creating Pay-on-Site reservations, initiating HBLPay, or
 * sending outbound confirmation requests to Hotelbeds (Hotels / Activities / Transfers).
 */
async function evaluateBookingRisk({
  bookingType = 'hotel',
  userId = null,
  amountPkr = 0,
  supplierNetPkr = 0,
  paymentMethod = 'hblpay',
  isAdminOnBehalf = false,
  paymentAlreadyCaptured = false,
  bookingReference = '',
  actorUser = null,
} = {}) {
  const settings = await getRiskGuardSettings();
  const typeNorm = String(bookingType || 'hotel').toLowerCase();
  const amt = Math.max(0, Number(amountPkr) || 0);
  const net = Math.max(0, Number(supplierNetPkr) || 0);
  const uid = userId && mongoose.Types.ObjectId.isValid(userId) ? new mongoose.Types.ObjectId(userId) : null;

  const block = async (code, statusCode, reason, extra = {}) => {
    const details = {
      Rule: code,
      Service: typeNorm.toUpperCase(),
      Amount: formatPkr(amt),
      ...(net > 0 ? { 'Supplier Net (est)': formatPkr(net) } : {}),
      PaymentMethod: paymentMethod,
      Reference: bookingReference || 'N/A',
      User: actorUser?.email || (uid ? String(uid) : 'N/A'),
      CapturedPayment: paymentAlreadyCaptured ? 'YES (Hold Manually!)' : 'No',
      ...extra,
    };

    setImmediate(() => {
      logRiskEvent('risk_guard_blocked', {
        userId: actorUser?._id || uid,
        description: `Blocked ${typeNorm} booking (${code}): ${reason}`,
        metadata: { code, bookingType: typeNorm, amountPkr: amt, supplierNetPkr: net, paymentMethod, bookingReference, paymentAlreadyCaptured },
      });
      sendAdminSecurityAlert({
        title: `Booking Blocked: ${code}`,
        severity: paymentAlreadyCaptured || code === 'NEGATIVE_MARGIN_BLOCKED' ? 'critical' : 'warning',
        summary: reason,
        details,
        dedupeKey: `${code}:${uid || 'global'}:${typeNorm}`,
      }).catch(() => {});
    });

    return { allowed: false, code, statusCode, reason };
  };

  // 1. Emergency Supplier Kill-Switch
  const moduleFrozen =
    (typeNorm === 'hotel' && settings.freezeHotels) ||
    (typeNorm === 'activity' && settings.freezeActivities) ||
    (typeNorm === 'transfer' && settings.freezeTransfers);

  if (settings.freezeAllSupplierBookings || moduleFrozen) {
    const scopeLabel = settings.freezeAllSupplierBookings ? 'all supplier' : `${typeNorm}`;
    return block(
      'SUPPLIER_FROZEN',
      503,
      settings.freezeReason || `New ${scopeLabel} bookings are temporarily paused by operations for security maintenance.`
    );
  }

  // 2. Negative-Margin / FX-Sanity Circuit Breaker
  if (settings.enforceNegativeMarginGuard && net > 0 && amt > 0) {
    const minAllowedPkr = net * (1 - settings.maxAllowedLossPercent / 100);
    if (amt < minAllowedPkr) {
      return block(
        'NEGATIVE_MARGIN_BLOCKED',
        400,
        'Booking price failed margin safety check. Please refresh rates or contact support.',
        {
          'Min Allowed': formatPkr(minAllowedPkr),
          'Loss %': `${(((net - amt) / net) * 100).toFixed(2)}%`,
        }
      );
    }
  }

  // 3. Pay-on-Site Monetary Exposure Caps
  if (paymentMethod === 'pay_on_site' && !isAdminOnBehalf) {
    if (settings.payOnSiteMaxSingleBookingPkr > 0 && amt > settings.payOnSiteMaxSingleBookingPkr) {
      return block(
        'PAY_ON_SITE_SINGLE_CAP',
        400,
        `Pay-on-Site reservations are limited to ${formatPkr(settings.payOnSiteMaxSingleBookingPkr)} per booking. Please complete this booking via online card payment (HBLPay).`
      );
    }

    if (uid && settings.payOnSiteMaxTotalUnpaidPkr > 0) {
      const userUnpaid = await aggregateActiveUnpaid({ $or: [{ user: uid }, { userId: uid }] });
      if (userUnpaid.totalPkr + amt > settings.payOnSiteMaxTotalUnpaidPkr) {
        return block(
          'PAY_ON_SITE_USER_CAP',
          400,
          `This reservation would exceed your unpaid Pay-on-Site credit limit (${formatPkr(settings.payOnSiteMaxTotalUnpaidPkr)}). Current unpaid exposure: ${formatPkr(userUnpaid.totalPkr)}. Please pay online or settle existing bookings.`,
          { 'Current User Unpaid': formatPkr(userUnpaid.totalPkr) }
        );
      }
    }

    if (settings.globalMaxActiveUnpaidPkr > 0) {
      const globalUnpaid = await aggregateActiveUnpaid();
      if (globalUnpaid.totalPkr + amt > settings.globalMaxActiveUnpaidPkr) {
        return block(
          'PAY_ON_SITE_GLOBAL_CAP',
          503,
          'Pay-on-Site is temporarily unavailable while platform credit exposure resets. Please complete your booking via online card payment (HBLPay).',
          { 'Current Global Unpaid': formatPkr(globalUnpaid.totalPkr) }
        );
      }
    }
  }

  // 4. Global Spend Caps (1h & 24h)
  const now = Date.now();
  if (settings.globalHourlySpendCapPkr > 0) {
    const hourly = await aggregateConfirmedSpend(new Date(now - 60 * 60 * 1000));
    if (hourly.totalPkr + amt > settings.globalHourlySpendCapPkr) {
      return block(
        'GLOBAL_HOURLY_CAP',
        503,
        'Platform hourly booking limit reached. Our team has been notified — please try again shortly.',
        { '1h Spend': formatPkr(hourly.totalPkr), 'Hourly Cap': formatPkr(settings.globalHourlySpendCapPkr) }
      );
    }
  }

  if (settings.globalDailySpendCapPkr > 0) {
    const daily = await aggregateConfirmedSpend(new Date(now - 24 * 60 * 60 * 1000));
    if (daily.totalPkr + amt > settings.globalDailySpendCapPkr) {
      return block(
        'GLOBAL_DAILY_CAP',
        503,
        'Platform daily booking limit reached. Our team has been notified — please contact support.',
        { '24h Spend': formatPkr(daily.totalPkr), 'Daily Cap': formatPkr(settings.globalDailySpendCapPkr) }
      );
    }
  }

  // 5. Per-User Velocity & Daily Spend Caps (pre-payment only)
  if (uid && !isAdminOnBehalf && !paymentAlreadyCaptured) {
    const oneHourAgo = new Date(now - 60 * 60 * 1000);
    const oneDayAgo = new Date(now - 24 * 60 * 60 * 1000);

    if (settings.perUserMaxBookingsPerHour > 0) {
      const count1h = await Booking.countDocuments({
        $or: [{ user: uid }, { userId: uid }],
        createdAt: { $gte: oneHourAgo },
        status: { $nin: ['cancelled', 'expired', 'refunded'] },
      });
      if (count1h >= settings.perUserMaxBookingsPerHour) {
        return block(
          'USER_HOURLY_VELOCITY',
          429,
          `Hourly booking limit reached (${settings.perUserMaxBookingsPerHour} bookings/hour). Please wait before creating another booking.`
        );
      }
    }

    if (settings.perUserMaxBookingsPerDay > 0) {
      const count24h = await Booking.countDocuments({
        $or: [{ user: uid }, { userId: uid }],
        createdAt: { $gte: oneDayAgo },
        status: { $nin: ['cancelled', 'expired', 'refunded'] },
      });
      if (count24h >= settings.perUserMaxBookingsPerDay) {
        return block(
          'USER_DAILY_VELOCITY',
          429,
          `Daily booking limit reached (${settings.perUserMaxBookingsPerDay} bookings/day). Please contact support for group bookings.`
        );
      }
    }

    if (settings.perUserDailySpendCapPkr > 0) {
      const userDaily = await aggregateConfirmedSpend(oneDayAgo, { $or: [{ user: uid }, { userId: uid }] });
      if (userDaily.totalPkr + amt > settings.perUserDailySpendCapPkr) {
        return block(
          'USER_DAILY_SPEND_CAP',
          400,
          `This booking exceeds your daily spend limit (${formatPkr(settings.perUserDailySpendCapPkr)}). Please contact support to raise your limit.`,
          { 'User 24h Spend': formatPkr(userDaily.totalPkr) }
        );
      }
    }
  }

  return { allowed: true };
}

async function notifyHighValueOrAdminBooking({
  booking = null,
  amountPkr = 0,
  isAdminOnBehalf = false,
  actorUser = null,
  via = '',
} = {}) {
  try {
    const settings = await getRiskGuardSettings();
    const amt = Math.round(Number(amountPkr || getBookingPkrValue(booking)) || 0);
    const isHighValue = settings.highValueAlertThresholdPkr > 0 && amt >= settings.highValueAlertThresholdPkr;

    if (!isAdminOnBehalf && !isHighValue) return;

    const ref = booking?.bookingReference || String(booking?._id || '').slice(-8) || 'N/A';
    const bType = String(booking?.bookingType || 'hotel').toUpperCase();
    const guestName = [
      booking?.guestInfo?.primaryGuest?.firstName,
      booking?.guestInfo?.primaryGuest?.lastName,
    ]
      .filter(Boolean)
      .join(' ') || 'N/A';

    const title = isAdminOnBehalf
      ? `Admin-on-Behalf Booking: ${ref} (${formatPkr(amt)})`
      : `High-Value Booking Alert: ${ref} (${formatPkr(amt)})`;

    await sendAdminSecurityAlert({
      title,
      severity: isHighValue ? 'warning' : 'info',
      summary: isAdminOnBehalf
        ? `An admin created a booking on behalf of a customer${via ? ` via ${via}` : ''}.`
        : `A confirmed ${bType} booking exceeded the high-value monitoring threshold (${formatPkr(settings.highValueAlertThresholdPkr)}).`,
      details: {
        Reference: ref,
        Service: bType,
        Amount: formatPkr(amt),
        Guest: guestName,
        'Guest Email': booking?.guestInfo?.primaryGuest?.email || 'N/A',
        'Payment Method': booking?.payment?.method || via || 'N/A',
        'Created By': actorUser?.email || (isAdminOnBehalf ? 'Admin' : 'Customer'),
      },
      dedupeKey: `hv:${ref}:${isAdminOnBehalf ? 'admin' : 'hv'}`,
      actionUrl: booking?._id ? `/admin/dashboard?tab=bookings&bookingId=${booking._id}` : '/admin/dashboard?tab=bookings',
    });
  } catch (err) {
    console.warn('[RiskGuard] High-value alert warning:', err.message);
  }
}

module.exports = {
  formatPkr,
  getBookingPkrValue,
  sendAdminSecurityAlert,
  logRiskEvent,
  getLiveRiskMetrics,
  evaluateBookingRisk,
  notifyHighValueOrAdminBooking,
};
