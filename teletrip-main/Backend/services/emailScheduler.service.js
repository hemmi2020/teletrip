const Booking = require('../models/booking.model');
const EmailLog = require('../models/emailLog.model');
const notificationService = require('./notification.service');

let schedulerTimer = null;

async function hasSentReminder(bookingId, templateSlug) {
  const existing = await EmailLog.exists({
    templateSlug,
    'metadata.bookingId': String(bookingId),
    status: { $in: ['sent', 'delivered', 'queued'] }
  });
  return Boolean(existing);
}

async function runEmailLifecycleSweep() {
  const now = new Date();
  const in48Hours = new Date(now.getTime() + 48 * 60 * 60 * 1000);
  const in24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const ago24Hours = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const ago72Hours = new Date(now.getTime() - 72 * 60 * 60 * 1000);

  let sentCheckin = 0;
  let sentPayLater = 0;
  let sentFeedback = 0;

  try {
    // 1. Check-in reminders (confirmed/paid hotel stays arriving within next 48 hours)
    const upcomingStays = await Booking.find({
      bookingType: 'hotel',
      status: 'confirmed',
      'hotelBooking.checkIn': { $gte: now, $lte: in48Hours }
    })
      .populate('user', 'fullname email')
      .limit(100)
      .lean();

    for (const booking of upcomingStays) {
      const email = notificationService.resolveBookingRecipientEmail(booking);
      if (!email) continue;
      if (await hasSentReminder(booking._id, 'checkin_reminder')) continue;
      await notificationService.sendCheckinReminder(email, booking).catch(() => {});
      sentCheckin++;
    }

    // 2. Pay-Later payment deadline reminders (pending unpaid reservations arriving in <= 48h or deadline within 24h)
    const pendingPayLater = await Booking.find({
      status: 'pending',
      'payment.status': { $ne: 'completed' },
      'hotelBooking.checkIn': { $gte: now, $lte: in48Hours }
    })
      .populate('user', 'fullname email')
      .limit(100)
      .lean();

    for (const booking of pendingPayLater) {
      const email = notificationService.resolveBookingRecipientEmail(booking);
      if (!email) continue;
      const firstPolicyFrom = booking.hotelBooking?.rooms?.[0]?.cancellationPolicies?.[0]?.from;
      const cutoff = firstPolicyFrom ? new Date(firstPolicyFrom) : new Date(booking.hotelBooking?.checkIn);
      if (cutoff > in48Hours && cutoff > in24Hours) continue;
      if (await hasSentReminder(booking._id, 'pay_later_deadline_reminder')) continue;
      await notificationService.sendPayLaterDeadlineReminder(email, booking).catch(() => {});
      sentPayLater++;
    }

    // 3. Post-stay feedback requests (checked out 24h to 72h ago)
    const completedStays = await Booking.find({
      bookingType: 'hotel',
      status: { $in: ['confirmed', 'completed'] },
      'hotelBooking.checkOut': { $gte: ago72Hours, $lte: ago24Hours }
    })
      .populate('user', 'fullname email')
      .limit(100)
      .lean();

    for (const booking of completedStays) {
      const email = notificationService.resolveBookingRecipientEmail(booking);
      if (!email) continue;
      if (await hasSentReminder(booking._id, 'feedback_request')) continue;
      await notificationService.sendFeedbackRequest(email, booking).catch(() => {});
      sentFeedback++;
    }

    if (sentCheckin + sentPayLater + sentFeedback > 0) {
      console.log(`[EMAIL-SCHEDULER] Sweep sent: checkin=${sentCheckin}, payLater=${sentPayLater}, feedback=${sentFeedback}`);
    }
  } catch (err) {
    console.warn('[EMAIL-SCHEDULER] Sweep warning:', err.message);
  }
}

const { registerJob, recordJobRun } = require('../utils/jobTracker.util');

function startEmailLifecycleScheduler() {
  if (process.env.NODE_ENV === 'test' || schedulerTimer) {
    return;
  }

  registerJob('emailLifecycle', { label: 'Email Lifecycle', intervalLabel: 'Hourly' });

  const runTracked = async () => {
    try {
      await runEmailLifecycleSweep();
      recordJobRun('emailLifecycle', { status: 'ok', summary: 'Sweep completed' });
    } catch (err) {
      recordJobRun('emailLifecycle', { status: 'error', error: err?.message || 'Sweep failed' });
    }
  };

  // Run initial sweep 60s after boot, then hourly
  setTimeout(() => {
    runTracked().catch(() => {});
  }, 60 * 1000);

  schedulerTimer = setInterval(() => {
    runTracked().catch(() => {});
  }, 60 * 60 * 1000);

  if (typeof schedulerTimer.unref === 'function') {
    schedulerTimer.unref();
  }
  console.log('[EMAIL-SCHEDULER] Hourly booking email lifecycle sweep active');
}

module.exports = {
  startEmailLifecycleScheduler,
  runEmailLifecycleSweep
};
