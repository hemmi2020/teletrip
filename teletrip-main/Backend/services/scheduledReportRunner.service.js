const moment = require('moment-timezone');
const Booking = require('../models/booking.model');
const User = require('../models/user.model');
const ScheduledReport = require('../models/scheduledReport.model');
const emailService = require('./email.service');

const REPORT_TIMEZONE = process.env.REPORT_TIMEZONE || 'Asia/Karachi';
let runnerTimer = null;
let isSweeping = false;

function getBookingAmount(b) {
  return Number(b?.pricing?.totalAmount ?? b?.totalAmount ?? 0) || 0;
}

function parseTimeHHMM(timeStr) {
  const match = String(timeStr || '09:00').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return { hour: 9, minute: 0 };
  const hour = Math.min(23, Math.max(0, parseInt(match[1], 10)));
  const minute = Math.min(59, Math.max(0, parseInt(match[2], 10)));
  return { hour, minute };
}

function computeNextRun(schedule, fromDate = new Date()) {
  const { hour, minute } = parseTimeHHMM(schedule.time);
  const nowTz = moment(fromDate).tz(REPORT_TIMEZONE);
  const candidate = nowTz.clone().hour(hour).minute(minute).second(0).millisecond(0);

  if (candidate.isSameOrBefore(nowTz)) {
    if (schedule.frequency === 'weekly') {
      candidate.add(1, 'week');
    } else if (schedule.frequency === 'monthly') {
      candidate.add(1, 'month');
    } else {
      candidate.add(1, 'day');
    }
  }
  return candidate.toDate();
}

function isScheduleDue(schedule, now = new Date()) {
  if (!schedule || !schedule.enabled) return false;
  const nowTz = moment(now).tz(REPORT_TIMEZONE);
  const { hour, minute } = parseTimeHHMM(schedule.time);
  const todayTarget = nowTz.clone().hour(hour).minute(minute).second(0).millisecond(0);

  if (schedule.nextRun && new Date(schedule.nextRun) <= now) {
    return true;
  }

  // Only trigger if today's scheduled time has passed
  if (nowTz.isBefore(todayTarget)) return false;

  if (!schedule.lastRun) return true;

  const lastRunTz = moment(schedule.lastRun).tz(REPORT_TIMEZONE);
  if (schedule.frequency === 'monthly') {
    return !lastRunTz.isSame(nowTz, 'month');
  }
  if (schedule.frequency === 'weekly') {
    return !lastRunTz.isSame(nowTz, 'isoWeek');
  }
  // daily
  return !lastRunTz.isSame(nowTz, 'day');
}

function getDateWindowForFrequency(frequency, now = new Date()) {
  const end = new Date(now);
  const days = frequency === 'monthly' ? 30 : frequency === 'weekly' ? 7 : 1;
  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
  return { start, end };
}

async function buildReportData(reportType, start, end) {
  if (reportType === 'user-activity') {
    const [totalUsers, activeUsers, newUsers] = await Promise.all([
      User.countDocuments({ isDeleted: { $ne: true } }),
      User.countDocuments({ status: 'active', isDeleted: { $ne: true } }),
      User.countDocuments({ createdAt: { $gte: start, $lte: end }, isDeleted: { $ne: true } })
    ]);
    return { reportType, totalUsers, activeUsers, newUsers };
  }

  if (reportType === 'booking-analytics') {
    const bookings = await Booking.find({ createdAt: { $gte: start, $lte: end } }).lean();
    const totalBookings = bookings.length;
    const confirmed = bookings.filter((b) => b.status === 'confirmed').length;
    const pending = bookings.filter((b) => b.status === 'pending').length;
    const cancelled = bookings.filter((b) => b.status === 'cancelled').length;
    return { reportType, totalBookings, confirmed, pending, cancelled };
  }

  // revenue or custom
  const bookings = await Booking.find({
    createdAt: { $gte: start, $lte: end },
    status: { $in: ['confirmed', 'completed'] }
  }).lean();
  const totalRevenue = bookings.reduce((sum, b) => sum + getBookingAmount(b), 0);
  const totalBookings = bookings.length;
  const avgOrderValue = totalBookings > 0 ? totalRevenue / totalBookings : 0;

  if (reportType === 'custom') {
    const [totalUsers, newUsers] = await Promise.all([
      User.countDocuments({ isDeleted: { $ne: true } }),
      User.countDocuments({ createdAt: { $gte: start, $lte: end }, isDeleted: { $ne: true } })
    ]);
    return { reportType, totalRevenue, totalBookings, avgOrderValue, totalUsers, newUsers };
  }

  return { reportType: 'revenue', totalRevenue, totalBookings, avgOrderValue };
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderReportEmailHtml(title, reportType, data, periodLabel) {
  const rows = Object.entries(data || {})
    .filter(([key]) => key !== 'reportType' && key !== 'activities' && key !== 'topDestinations' && key !== 'byType')
    .map(([key, value]) => {
      const label = key
        .replace(/([A-Z])/g, ' $1')
        .replace(/^./, (s) => s.toUpperCase());
      const formatted = typeof value === 'number'
        ? (key.toLowerCase().includes('revenue') || key.toLowerCase().includes('value')
          ? `PKR ${Math.round(value).toLocaleString()}`
          : value.toLocaleString())
        : escapeHtml(value);
      return `<tr><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;">${escapeHtml(label)}</td><td style="padding:10px 14px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;font-weight:700;text-align:right;">${formatted}</td></tr>`;
    })
    .join('');

  return `
    <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;background:#ffffff;">
      <div style="background:#0f172a;padding:20px 24px;color:#ffffff;">
        <div style="font-size:18px;font-weight:800;letter-spacing:-0.01em;">Telitrip Scheduled Report</div>
        <div style="font-size:12px;color:#93c5fd;margin-top:4px;">${escapeHtml(title)} &bull; ${escapeHtml(reportType || 'report')}</div>
      </div>
      <div style="padding:20px 24px;">
        <p style="font-size:13px;color:#475569;margin:0 0 16px;">Period: <strong>${escapeHtml(periodLabel)}</strong></p>
        <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;">
          <tbody>
            ${rows || '<tr><td style="padding:14px;color:#64748b;font-size:13px;">Report generated successfully.</td></tr>'}
          </tbody>
        </table>
        <p style="font-size:11px;color:#94a3b8;margin:20px 0 0;">Sent automatically by Telitrip Admin Reports (${escapeHtml(REPORT_TIMEZONE)}).</p>
      </div>
    </div>
  `;
}

async function sendReportEmails(recipientsInput, subject, html) {
  const list = Array.isArray(recipientsInput)
    ? recipientsInput
    : String(recipientsInput || '').split(',');
  const emails = [...new Set(list.map((e) => String(e).trim()).filter((e) => e.includes('@')))];

  if (emails.length === 0) {
    throw new Error('No valid recipient email addresses provided');
  }

  const results = [];
  for (const to of emails) {
    const res = await emailService.sendEmail({ to, subject, html });
    results.push({ to, messageId: res?.messageId || null });
  }
  return results;
}

async function executeScheduledReport(schedule, now = new Date()) {
  const { start, end } = getDateWindowForFrequency(schedule.frequency, now);
  const data = await buildReportData(schedule.reportType, start, end);
  const periodLabel = `${moment(start).tz(REPORT_TIMEZONE).format('YYYY-MM-DD')} to ${moment(end).tz(REPORT_TIMEZONE).format('YYYY-MM-DD')}`;
  const html = renderReportEmailHtml(schedule.name, schedule.reportType, data, periodLabel);
  const subject = `[Telitrip Report] ${schedule.name} (${schedule.frequency})`;

  await sendReportEmails(schedule.recipients, subject, html);

  const nextRun = computeNextRun(schedule, new Date(now.getTime() + 60 * 1000));
  await ScheduledReport.findByIdAndUpdate(schedule._id, {
    lastRun: now,
    nextRun
  });

  console.log(`[REPORT-SCHEDULER] Sent "${schedule.name}" (${schedule.frequency}) to ${schedule.recipients}; nextRun=${moment(nextRun).tz(REPORT_TIMEZONE).format()}`);
  return { data, nextRun };
}

async function runScheduledReportsSweep() {
  if (isSweeping) return;
  isSweeping = true;
  try {
    const now = new Date();
    const schedules = await ScheduledReport.find({ enabled: true }).lean();
    for (const schedule of schedules) {
      if (!isScheduleDue(schedule, now)) continue;
      try {
        await executeScheduledReport(schedule, now);
      } catch (err) {
        console.error(`[REPORT-SCHEDULER] Failed to execute "${schedule.name}":`, err.message);
      }
    }
  } catch (err) {
    console.warn('[REPORT-SCHEDULER] Sweep warning:', err.message);
  } finally {
    isSweeping = false;
  }
}

const { registerJob, recordJobRun } = require('../utils/jobTracker.util');

function startScheduledReportRunner() {
  if (process.env.NODE_ENV === 'test' || runnerTimer) {
    return;
  }

  registerJob('scheduledReports', { label: 'Scheduled Reports', intervalLabel: 'Every 60s' });

  const runTracked = async () => {
    try {
      await runScheduledReportsSweep();
      recordJobRun('scheduledReports', { status: 'ok', summary: 'Checked schedules' });
    } catch (err) {
      recordJobRun('scheduledReports', { status: 'error', error: err?.message || 'Runner failed' });
    }
  };

  // Initial check 30s after boot, then every 60s
  setTimeout(() => {
    runTracked().catch(() => {});
  }, 30 * 1000);

  runnerTimer = setInterval(() => {
    runTracked().catch(() => {});
  }, 60 * 1000);

  if (typeof runnerTimer.unref === 'function') {
    runnerTimer.unref();
  }
  console.log(`[REPORT-SCHEDULER] Active (60s poll, timezone=${REPORT_TIMEZONE})`);
}

module.exports = {
  startScheduledReportRunner,
  runScheduledReportsSweep,
  executeScheduledReport,
  computeNextRun,
  renderReportEmailHtml,
  sendReportEmails,
  REPORT_TIMEZONE
};
