const crypto = require('crypto');
const fetch = require('node-fetch');
const moment = require('moment-timezone');
const Booking = require('../models/booking.model');
const User = require('../models/user.model');
const AdminActivity = require('../models/adminactivity.model');
const SystemSettings = require('../models/systemsetting.model');
const emailService = require('./email.service');
const pushService = require('./push.service');
const hotelbedsTransfersService = require('./hotelbedsTransfersService');
const { getMTLSAgent } = require('../config/mtls.config');
const { safeJsonParse } = require('../utils/hotelbedsError.util');
const { registerJob, recordJobRun } = require('../utils/jobTracker.util');
const { getRiskGuardSettings, resolveDynamicAdminEmails } = require('../utils/riskGuard.util');
const { formatPkr, getBookingPkrValue } = require('./bookingRiskGuard.service');

const SUMMARY_TIMEZONE = 'Asia/Karachi';
const STATE_KEY = 'daily_risk_summary_state';
const CHECK_INTERVAL_MS = 15 * 60 * 1000;
let schedulerTimer = null;
let isRunning = false;

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function generateHotelbedsSignature(apiKey, secret, timestamp) {
  return crypto.createHash('sha256').update(apiKey + secret + timestamp).digest('hex');
}

async function fetchHbxConfirmedHotelRefs(startDate, endDate) {
  const apiKey = process.env.HOTELBEDS_API_KEY;
  const secret = process.env.HOTELBEDS_SECRET;
  if (!apiKey || !secret) {
    return { status: 'skipped', reason: 'Hotelbeds credentials not configured', refs: [] };
  }
  const env = (process.env.HOTELBEDS_ENV || 'test').toLowerCase();
  const baseUrl = process.env.HOTELBEDS_BASE_URL || (env === 'live' ? 'https://api-mtls.hotelbeds.com' : 'https://api-mtls.test.hotelbeds.com');
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = generateHotelbedsSignature(apiKey, secret, timestamp);
  const params = new URLSearchParams({
    start: startDate,
    end: endDate,
    filterType: 'CREATION',
    status: 'CONFIRMED',
    from: '1',
    to: '200',
  });
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20000);
  try {
    const agent = getMTLSAgent();
    const res = await fetch(`${baseUrl}/hotel-api/1.0/bookings?${params}`, {
      method: 'GET',
      headers: {
        'Api-key': apiKey,
        'X-Signature': signature,
        Accept: 'application/json',
        'Accept-Encoding': 'gzip',
      },
      signal: controller.signal,
      ...(agent && { agent }),
    });
    const text = await res.text();
    if (!res.ok) {
      return { status: 'error', reason: `HBX Hotels HTTP ${res.status}`, refs: [] };
    }
    const json = safeJsonParse(text);
    const list = json?.bookings?.bookings || [];
    const refs = list.map((b) => ({
      reference: b.reference,
      service: 'hotel',
      status: b.status,
      totalNet: b.totalNet,
      currency: b.currency || 'EUR',
      clientReference: b.clientReference || '',
      creationDate: b.creationDate || '',
    }));
    return { status: 'ok', refs };
  } catch (err) {
    return { status: 'error', reason: err.message, refs: [] };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchHbxTransferRefs(startDate, endDate) {
  if (!process.env.TRANSFERS_API_KEY && !process.env.HOTELBEDS_API_KEY) {
    return { status: 'skipped', reason: 'Transfers credentials not configured', refs: [] };
  }
  try {
    const data = await hotelbedsTransfersService.getBookingList({ fromDate: startDate, toDate: endDate, language: 'en' });
    const list = Array.isArray(data?.bookings) ? data.bookings : [];
    const refs = list
      .filter((b) => String(b.status || '').toUpperCase() !== 'CANCELLED')
      .map((b) => ({
        reference: b.reference,
        service: 'transfer',
        status: b.status,
        totalNet: b.totalAmount ?? b.price?.totalAmount ?? null,
        currency: b.currency || 'EUR',
        clientReference: b.clientReference || '',
        creationDate: b.creationDate || '',
      }));
    return { status: 'ok', refs };
  } catch (err) {
    return { status: 'error', reason: err.message, refs: [] };
  }
}

async function runHbxReconciliation(windowStart) {
  const startStr = moment(windowStart).tz(SUMMARY_TIMEZONE).format('YYYY-MM-DD');
  const endStr = moment().tz(SUMMARY_TIMEZONE).format('YYYY-MM-DD');

  const [hotelRes, transferRes] = await Promise.all([
    fetchHbxConfirmedHotelRefs(startStr, endStr),
    fetchHbxTransferRefs(startStr, endStr),
  ]);

  const allSupplierRefs = [...hotelRes.refs, ...transferRes.refs].filter((r) => r.reference);
  const supplierRefSet = new Set(allSupplierRefs.map((r) => r.reference));

  const localConfirmed = await Booking.find({
    createdAt: { $gte: windowStart },
    status: { $in: ['confirmed', 'completed'] },
    $or: [
      { 'hotelBooking.confirmationNumber': { $ne: null } },
      { 'transferBooking.confirmationNumber': { $ne: null } },
      { 'internal.supplierReference': { $ne: null } },
    ],
  })
    .select('bookingReference bookingType hotelBooking.confirmationNumber transferBooking.confirmationNumber internal.supplierReference pricing.totalAmount')
    .lean();

  const localRefsInWindow = new Set();
  for (const b of localConfirmed) {
    if (b.bookingReference) localRefsInWindow.add(b.bookingReference);
    if (b.hotelBooking?.confirmationNumber) localRefsInWindow.add(b.hotelBooking.confirmationNumber);
    if (b.transferBooking?.confirmationNumber) localRefsInWindow.add(b.transferBooking.confirmationNumber);
    if (b.internal?.supplierReference) localRefsInWindow.add(b.internal.supplierReference);
  }

  let shadowHbxBookings = [];
  if (allSupplierRefs.length > 0) {
    const candidateRefs = allSupplierRefs.map((r) => r.reference);
    const matchedDocs = await Booking.find({
      $or: [
        { bookingReference: { $in: candidateRefs } },
        { 'hotelBooking.confirmationNumber': { $in: candidateRefs } },
        { 'transferBooking.confirmationNumber': { $in: candidateRefs } },
        { 'internal.supplierReference': { $in: candidateRefs } },
      ],
    })
      .select('bookingReference hotelBooking.confirmationNumber transferBooking.confirmationNumber internal.supplierReference')
      .lean();

    const matchedSet = new Set();
    for (const d of matchedDocs) {
      if (d.bookingReference) matchedSet.add(d.bookingReference);
      if (d.hotelBooking?.confirmationNumber) matchedSet.add(d.hotelBooking.confirmationNumber);
      if (d.transferBooking?.confirmationNumber) matchedSet.add(d.transferBooking.confirmationNumber);
      if (d.internal?.supplierReference) matchedSet.add(d.internal.supplierReference);
    }

    shadowHbxBookings = allSupplierRefs.filter((r) => !matchedSet.has(r.reference));
  }

  const localOnlyConfirmed = localConfirmed
    .filter((b) => {
      const ref = b.hotelBooking?.confirmationNumber || b.transferBooking?.confirmationNumber || b.internal?.supplierReference;
      return ref && !String(ref).startsWith('TRF_') && !String(ref).startsWith('ACT_') && !supplierRefSet.has(ref);
    })
    .map((b) => ({
      bookingReference: b.bookingReference,
      service: b.bookingType,
      supplierRef: b.hotelBooking?.confirmationNumber || b.transferBooking?.confirmationNumber || b.internal?.supplierReference,
    }));

  return {
    period: `${startStr} to ${endStr}`,
    hotels: { status: hotelRes.status, count: hotelRes.refs.length, reason: hotelRes.reason || null },
    transfers: { status: transferRes.status, count: transferRes.refs.length, reason: transferRes.reason || null },
    shadowHbxBookings,
    localOnlyConfirmed,
  };
}

function renderSummaryHtml({ metrics, reconciliation, settings, trigger, triggeredBy }) {
  const frontendUrl = (process.env.FRONTEND_URL || 'https://telitrip.com').replace(/\/+$/, '');
  const nowStr = moment().tz(SUMMARY_TIMEZONE).format('DD MMM YYYY, hh:mm A [PKT]');
  const hasCritical =
    metrics.cancellationFailedCount > 0 ||
    (reconciliation?.shadowHbxBookings?.length || 0) > 0;
  const hasWarning = metrics.onHoldCount > 0 || metrics.blocked24hCount > 0 || metrics.adminsWithout2FACount > 0;

  const unpaidPct =
    settings.globalMaxActiveUnpaidPkr > 0
      ? Math.round((metrics.activeUnpaidPkr / settings.globalMaxActiveUnpaidPkr) * 100)
      : 0;

  const shadowRows = (reconciliation?.shadowHbxBookings || [])
    .slice(0, 15)
    .map(
      (s) => `
      <tr>
        <td style="padding:8px;border-bottom:1px solid #fecaca;font-family:monospace;font-size:12px;">${escapeHtml(s.reference)}</td>
        <td style="padding:8px;border-bottom:1px solid #fecaca;font-size:12px;text-transform:uppercase;">${escapeHtml(s.service)}</td>
        <td style="padding:8px;border-bottom:1px solid #fecaca;font-size:12px;">${escapeHtml(s.totalNet ?? 'N/A')} ${escapeHtml(s.currency)}</td>
        <td style="padding:8px;border-bottom:1px solid #fecaca;font-size:12px;">${escapeHtml(s.clientReference || '—')}</td>
      </tr>`
    )
    .join('');

  return `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:680px;margin:0 auto;padding:20px;background:#f8fafc;">
      <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
        <div style="background:#0f172a;color:#ffffff;padding:22px 24px;">
          <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#94a3b8;font-weight:700;">Telitrip Daily Security & Risk Digest</div>
          <h1 style="margin:6px 0 4px;font-size:21px;font-weight:700;">Supplier API & Booking Exposure Summary</h1>
          <div style="font-size:12px;color:#cbd5e1;">${escapeHtml(nowStr)} • Trigger: ${escapeHtml(trigger)}${triggeredBy ? ` (${escapeHtml(triggeredBy)})` : ''}</div>
        </div>

        <div style="padding:22px 24px;">
          ${hasCritical ? `
            <div style="background:#fef2f2;border:1px solid #fca5a5;color:#991b1b;border-radius:12px;padding:14px 16px;margin-bottom:18px;font-size:13px;">
              <strong>Action Required:</strong>
              ${reconciliation?.shadowHbxBookings?.length ? `${reconciliation.shadowHbxBookings.length} booking(s) found on Hotelbeds that are missing in Telitrip DB.` : ''}
              ${metrics.cancellationFailedCount > 0 ? ` ${metrics.cancellationFailedCount} unpaid booking(s) failed auto-cancellation at Hotelbeds.` : ''}
            </div>
          ` : hasWarning ? `
            <div style="background:#fffbeb;border:1px solid #fcd34d;color:#92400e;border-radius:12px;padding:12px 16px;margin-bottom:18px;font-size:13px;">
              <strong>Attention:</strong> ${metrics.onHoldCount} on-hold booking(s), ${metrics.blocked24hCount} blocked risk-guard attempt(s), and ${metrics.adminsWithout2FACount} active admin(s) without 2FA.
            </div>
          ` : `
            <div style="background:#ecfdf5;border:1px solid #6ee7b7;color:#065f46;border-radius:12px;padding:12px 16px;margin-bottom:18px;font-size:13px;">
              <strong>All Clear:</strong> No shadow supplier bookings, no failed auto-cancellations, and all limits are healthy.
            </div>
          `}

          <table style="width:100%;border-collapse:separate;border-spacing:10px;margin:-10px -10px 14px;">
            <tr>
              <td style="width:50%;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px;">
                <div style="font-size:11px;color:#64748b;font-weight:600;text-transform:uppercase;">Confirmed (24h)</div>
                <div style="font-size:20px;font-weight:700;color:#0f172a;margin-top:4px;">${escapeHtml(formatPkr(metrics.confirmed24hPkr))}</div>
                <div style="font-size:12px;color:#475569;margin-top:2px;">${metrics.confirmed24hCount} bookings (Paid: ${metrics.paid24hCount} • Pay-on-Site: ${metrics.payOnSite24hCount})</div>
              </td>
              <td style="width:50%;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px;">
                <div style="font-size:11px;color:#64748b;font-weight:600;text-transform:uppercase;">Active Unpaid Exposure</div>
                <div style="font-size:20px;font-weight:700;color:#0f172a;margin-top:4px;">${escapeHtml(formatPkr(metrics.activeUnpaidPkr))}</div>
                <div style="font-size:12px;color:#475569;margin-top:2px;">${metrics.activeUnpaidCount} unpaid${settings.globalMaxActiveUnpaidPkr > 0 ? ` • ${unpaidPct}% of cap` : ''}</div>
              </td>
            </tr>
            <tr>
              <td style="width:50%;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px;">
                <div style="font-size:11px;color:#64748b;font-weight:600;text-transform:uppercase;">By Service (24h)</div>
                <div style="font-size:13px;color:#0f172a;margin-top:6px;line-height:1.6;">
                  Hotels: <strong>${metrics.byType.hotel}</strong> &nbsp;|&nbsp;
                  Activities: <strong>${metrics.byType.activity}</strong> &nbsp;|&nbsp;
                  Transfers: <strong>${metrics.byType.transfer}</strong>
                </div>
                <div style="font-size:12px;color:#64748b;margin-top:2px;">Cancelled (24h): ${metrics.cancelled24hCount} (Auto: ${metrics.autoCancelled24hCount})</div>
              </td>
              <td style="width:50%;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px;">
                <div style="font-size:11px;color:#64748b;font-weight:600;text-transform:uppercase;">Security & Risk (24h)</div>
                <div style="font-size:13px;color:#0f172a;margin-top:6px;line-height:1.6;">
                  Blocked: <strong>${metrics.blocked24hCount}</strong> &nbsp;|&nbsp;
                  High-Value: <strong>${metrics.highValue24hCount}</strong><br/>
                  Admin-on-Behalf: <strong>${metrics.adminOnBehalf24hCount}</strong> &nbsp;|&nbsp;
                  Raw HBX: <strong>${metrics.rawHbxCalls24h}</strong>
                </div>
              </td>
            </tr>
          </table>

          <h3 style="font-size:14px;color:#0f172a;margin:18px 0 8px;">HBX vs Telitrip Reconciliation</h3>
          ${reconciliation ? `
            <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;font-size:12px;margin-bottom:14px;">
              <tr style="background:#f1f5f9;">
                <th style="text-align:left;padding:8px 10px;border-bottom:1px solid #e2e8f0;">Source</th>
                <th style="text-align:left;padding:8px 10px;border-bottom:1px solid #e2e8f0;">Status</th>
                <th style="text-align:right;padding:8px 10px;border-bottom:1px solid #e2e8f0;">Confirmed Count</th>
              </tr>
              <tr>
                <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">HBX Hotels (${escapeHtml(reconciliation.period)})</td>
                <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${escapeHtml(reconciliation.hotels.status)}${reconciliation.hotels.reason ? ` — ${escapeHtml(reconciliation.hotels.reason)}` : ''}</td>
                <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;">${reconciliation.hotels.count}</td>
              </tr>
              <tr>
                <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">HBX Transfers (${escapeHtml(reconciliation.period)})</td>
                <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${escapeHtml(reconciliation.transfers.status)}${reconciliation.transfers.reason ? ` — ${escapeHtml(reconciliation.transfers.reason)}` : ''}</td>
                <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;">${reconciliation.transfers.count}</td>
              </tr>
              <tr>
                <td style="padding:8px 10px;font-weight:600;color:${reconciliation.shadowHbxBookings.length > 0 ? '#b91c1c' : '#065f46'};">Shadow HBX Bookings (Not in Telitrip DB)</td>
                <td style="padding:8px 10px;">${reconciliation.shadowHbxBookings.length > 0 ? 'INVESTIGATE' : 'Clean'}</td>
                <td style="padding:8px 10px;text-align:right;font-weight:700;">${reconciliation.shadowHbxBookings.length}</td>
              </tr>
            </table>
            ${shadowRows ? `
              <table style="width:100%;border-collapse:collapse;border:1px solid #fca5a5;background:#fef2f2;margin-bottom:14px;">
                <tr style="background:#fee2e2;">
                  <th style="text-align:left;padding:7px 8px;font-size:11px;">HBX Ref</th>
                  <th style="text-align:left;padding:7px 8px;font-size:11px;">Service</th>
                  <th style="text-align:left;padding:7px 8px;font-size:11px;">Net</th>
                  <th style="text-align:left;padding:7px 8px;font-size:11px;">Client Ref</th>
                </tr>
                ${shadowRows}
              </table>
            ` : ''}
          ` : `<p style="font-size:12px;color:#64748b;margin:0 0 14px;">HBX reconciliation is disabled in settings.</p>`}

          <div style="font-size:12px;color:#475569;margin-bottom:18px;line-height:1.6;">
            <strong>Account Security:</strong> ${metrics.adminsWithout2FACount} active admin(s) without 2FA • ${metrics.lockedUsersCount} currently locked account(s) • Failed auto-cancels: <strong>${metrics.cancellationFailedCount}</strong> • On-hold bookings: <strong>${metrics.onHoldCount}</strong> • Kill-switch: <strong>${settings.freezeAllSupplierBookings ? 'ACTIVE (FROZEN)' : 'Normal'}</strong>
          </div>

          <a href="${escapeHtml(frontendUrl)}/admin/dashboard?tab=settings" style="display:inline-block;padding:10px 18px;border-radius:10px;background:#2563eb;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;">Open API Security & Risk Settings</a>
        </div>
      </div>
      <p style="text-align:center;color:#94a3b8;font-size:11px;margin-top:12px;">Recipients are resolved dynamically from active admin accounts on every run.</p>
    </div>
  `;
}

async function runDailyRiskSummary({ trigger = 'scheduled', triggeredBy = null } = {}) {
  const settings = await getRiskGuardSettings({ forceRefresh: true });
  const { emails } = await resolveDynamicAdminEmails(
    settings.dailySummaryRecipientRoles,
    settings.dailySummaryExtraEmails
  );

  const now = new Date();
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const [
    recentBookings,
    activeUnpaidRows,
    cancellationFailedCount,
    onHoldCount,
    blocked24hCount,
    adminOnBehalf24hCount,
    rawHbxCalls24h,
    adminsWithout2FACount,
    lockedUsersCount,
  ] = await Promise.all([
    Booking.find({ createdAt: { $gte: since } })
      .select('bookingType status payment.status pricing.totalAmount currencyConversion.totalPKR autoCancelledAt bookingSource')
      .lean(),
    Booking.aggregate([
      {
        $match: {
          status: { $nin: ['cancelled', 'expired', 'refunded', 'completed'] },
          'payment.status': { $nin: ['completed', 'paid'] },
        },
      },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          totalPkr: {
            $sum: { $ifNull: ['$currencyConversion.totalPKR', { $ifNull: ['$pricing.totalAmount', 0] }] },
          },
        },
      },
    ]),
    Booking.countDocuments({ status: 'cancellation_failed' }),
    Booking.countDocuments({ status: 'on_hold' }),
    AdminActivity.countDocuments({ action: 'risk_guard_blocked', createdAt: { $gte: since } }),
    AdminActivity.countDocuments({ action: 'booking_created_on_behalf', createdAt: { $gte: since } }),
    AdminActivity.countDocuments({ action: 'raw_hotelbeds_booking', createdAt: { $gte: since } }),
    User.countDocuments({
      role: { $in: ['super_admin', 'admin'] },
      status: 'active',
      isDeleted: { $ne: true },
      twoFactorEnabled: { $ne: true },
    }),
    User.countDocuments({ lockUntil: { $gt: now }, isDeleted: { $ne: true } }),
  ]);

  const byType = { hotel: 0, activity: 0, transfer: 0 };
  let confirmed24hCount = 0;
  let confirmed24hPkr = 0;
  let paid24hCount = 0;
  let payOnSite24hCount = 0;
  let cancelled24hCount = 0;
  let autoCancelled24hCount = 0;
  let highValue24hCount = 0;

  for (const b of recentBookings) {
    const t = String(b.bookingType || '').toLowerCase();
    const val = getBookingPkrValue(b);
    if (b.status === 'confirmed' || b.status === 'completed') {
      confirmed24hCount += 1;
      confirmed24hPkr += val;
      if (byType[t] !== undefined) byType[t] += 1;
      if (['completed', 'paid'].includes(b.payment?.status)) paid24hCount += 1;
      else payOnSite24hCount += 1;
      if (settings.highValueAlertThresholdPkr > 0 && val >= settings.highValueAlertThresholdPkr) {
        highValue24hCount += 1;
      }
    }
    if (b.status === 'cancelled') {
      cancelled24hCount += 1;
      if (b.autoCancelledAt) autoCancelled24hCount += 1;
    }
  }

  const metrics = {
    confirmed24hCount,
    confirmed24hPkr: Math.round(confirmed24hPkr),
    paid24hCount,
    payOnSite24hCount,
    cancelled24hCount,
    autoCancelled24hCount,
    highValue24hCount,
    byType,
    activeUnpaidCount: activeUnpaidRows[0]?.count || 0,
    activeUnpaidPkr: Math.round(activeUnpaidRows[0]?.totalPkr || 0),
    cancellationFailedCount,
    onHoldCount,
    blocked24hCount,
    adminOnBehalf24hCount,
    rawHbxCalls24h,
    adminsWithout2FACount,
    lockedUsersCount,
  };

  const reconciliation = settings.dailySummaryIncludeHbxReconciliation
    ? await runHbxReconciliation(since)
    : null;

  const dateLabel = moment().tz(SUMMARY_TIMEZONE).format('DD MMM YYYY');
  const shadowCount = reconciliation?.shadowHbxBookings?.length || 0;
  const subjectPrefix = shadowCount > 0 || cancellationFailedCount > 0 ? '[ACTION REQUIRED] ' : '';
  const subject = `${subjectPrefix}Telitrip Daily Risk & HBX Summary — ${dateLabel} (${formatPkr(metrics.confirmed24hPkr)})`;
  const html = renderSummaryHtml({ metrics, reconciliation, settings, trigger, triggeredBy });
  const text = [
    `Telitrip Daily Risk & HBX Summary (${dateLabel})`,
    `Confirmed (24h): ${metrics.confirmed24hCount} bookings / ${formatPkr(metrics.confirmed24hPkr)}`,
    `Active Unpaid Exposure: ${metrics.activeUnpaidCount} bookings / ${formatPkr(metrics.activeUnpaidPkr)}`,
    `Failed Auto-Cancels: ${metrics.cancellationFailedCount} | On-Hold: ${metrics.onHoldCount}`,
    `Blocked Risk Attempts (24h): ${metrics.blocked24hCount} | Raw HBX Calls: ${metrics.rawHbxCalls24h}`,
    reconciliation ? `Shadow HBX Bookings: ${shadowCount}` : 'Reconciliation: disabled',
  ].join('\n');

  if (emails.length > 0) {
    await emailService.sendEmail({
      to: emails.join(','),
      skipAdminBcc: true,
      subject,
      html,
      text,
      logMeta: { templateKey: 'daily_risk_summary' },
    });
  }

  if (shadowCount > 0 || cancellationFailedCount > 0) {
    await pushService.sendToAdmins({
      title: shadowCount > 0 ? `🚨 ${shadowCount} Shadow HBX Booking(s) Detected` : `🚨 ${cancellationFailedCount} Auto-Cancel Failure(s)`,
      body: 'Open your Daily Risk & HBX Summary email or Admin Security Panel immediately.',
      url: '/admin/dashboard?tab=settings',
      tag: `daily-risk-urgent-${moment().tz(SUMMARY_TIMEZONE).format('YYYYMMDD')}`,
    }).catch(() => {});
  }

  recordJobRun('dailyRiskSummary', {
    status: shadowCount > 0 || cancellationFailedCount > 0 ? 'warning' : 'ok',
    summary: `sent:${emails.length}, shadow:${shadowCount}, failCancel:${cancellationFailedCount}`,
  });

  return { sentTo: emails, metrics, reconciliation };
}

async function checkAndRunDailySummary() {
  if (isRunning) return;
  isRunning = true;
  try {
    const settings = await getRiskGuardSettings();
    if (!settings.dailySummaryEnabled) return;

    const nowTz = moment().tz(SUMMARY_TIMEZONE);
    const todayStr = nowTz.format('YYYY-MM-DD');
    const currentHHMM = nowTz.format('HH:mm');
    if (currentHHMM < (settings.dailySummaryTimePkt || '09:00')) return;

    const stateDoc = await SystemSettings.findOne({ key: STATE_KEY }).lean();
    if (stateDoc?.value?.lastRunDate === todayStr) return;

    await runDailyRiskSummary({ trigger: 'scheduled' });
    await SystemSettings.findOneAndUpdate(
      { key: STATE_KEY },
      { key: STATE_KEY, value: { lastRunDate: todayStr, lastRunAt: new Date().toISOString() } },
      { upsert: true }
    );
  } catch (err) {
    console.error('[DailyRiskSummary] Scheduler error:', err.message);
    recordJobRun('dailyRiskSummary', { status: 'error', error: err.message });
  } finally {
    isRunning = false;
  }
}

function startDailyRiskSummaryScheduler() {
  if (process.env.NODE_ENV === 'test' || schedulerTimer) return;
  registerJob('dailyRiskSummary', { label: 'Daily Risk & HBX Summary', intervalLabel: 'Daily (PKT)' });

  setTimeout(() => {
    checkAndRunDailySummary().catch(() => {});
  }, 90 * 1000);

  schedulerTimer = setInterval(() => {
    checkAndRunDailySummary().catch(() => {});
  }, CHECK_INTERVAL_MS);

  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }
  console.log('[DailyRiskSummary] Daily dynamic admin risk & HBX reconciliation scheduler started.');
}

module.exports = {
  runDailyRiskSummary,
  runHbxReconciliation,
  startDailyRiskSummaryScheduler,
};
