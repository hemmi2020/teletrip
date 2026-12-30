const Booking = require('../models/booking.model');
const Payment = require('../models/payment.model');
const { cancelBookingWithHotelbeds } = require('./hotelbeds.booking.service');
const emailService = require('./email.service');
const pushService = require('./push.service');
const { registerJob, recordJobRun } = require('../utils/jobTracker.util');
const { isNotificationEnabled } = require('../utils/notificationSettings.util');

const CHECK_INTERVAL_MS = 15 * 60 * 1000; // Check every 15 minutes
const WARNING_WINDOW_MS = 24 * 60 * 60 * 1000; // Warn 24 hours before auto-cancel
const URGENT_WARNING_WINDOW_MS = 2 * 60 * 60 * 1000; // Final urgent reminder 2 hours before auto-cancel
let isRunning = false;

const { formatPktDateTime } = require('../utils/bookingRules.util');

function formatDateTime(dt) {
  return formatPktDateTime(dt, 'N/A');
}

async function sendUpcomingAutoCancelWarnings({ windowMs = WARNING_WINDOW_MS, urgent = false } = {}) {
  const now = new Date();
  const warnUntil = new Date(now.getTime() + windowMs);
  const sentField = urgent ? 'autoCancelUrgentWarningSentAt' : 'autoCancelWarningSentAt';

  const soonExpiring = await Booking.find({
    autoCancelAt: { $gt: now, $lte: warnUntil },
    [sentField]: { $exists: false },
    status: { $in: ['pending', 'confirmed', 'on_hold'] },
    'payment.status': { $nin: ['completed', 'paid'] }
  }).populate('user', 'email fullname').limit(50);

  if (soonExpiring.length === 0) return 0;

  console.log(`[AutoCancel] Sending ${urgent ? 'URGENT (2h)' : '24h'} expiry warning notifications for ${soonExpiring.length} unpaid booking(s).`);

  for (const booking of soonExpiring) {
    const ref = booking.bookingReference || String(booking._id).slice(-8);
    const hotelName = booking.hotelBooking?.hotelName || 'Hotel Booking';
    const userEmail = booking.guestInfo?.primaryGuest?.email || booking.user?.email;
    const guestName = [
      booking.guestInfo?.primaryGuest?.firstName || booking.user?.fullname?.firstname,
      booking.guestInfo?.primaryGuest?.lastName || booking.user?.fullname?.lastname
    ].filter(Boolean).join(' ') || 'Traveler';
    const autoCancelStr = formatDateTime(booking.autoCancelAt);

    const subjectPrefix = urgent ? 'FINAL WARNING (2h left)' : 'Action Required';

    // 1. Warning Email to User (+ automatic admin BCC handled by emailService; NEVER leak raw supplier deadline)
    if (userEmail && (await isNotificationEnabled('customer', 'autoCancelWarning', 'email'))) {
      try {
        await emailService.sendEmail({
          to: userEmail,
          skipAdminBcc: false,
          subject: `${subjectPrefix}: Booking ${ref} will auto-cancel on ${autoCancelStr}`,
          html: `
            <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #fecaca;border-radius:14px;background:#fff;">
              <h2 style="margin:0 0 8px;color:#b91c1c;font-size:19px;">${urgent ? 'Final Reminder: Payment Due in ~2 Hours' : 'Payment Deadline Approaching'}</h2>
              <p style="margin:0 0 14px;color:#334155;font-size:14px;line-height:1.5;">
                Hi ${guestName}, your unpaid reservation for <strong>${hotelName}</strong> (Ref: <strong>${ref}</strong>) is approaching its cancellation deadline. If payment is not completed in time, it will be <strong>cancelled automatically</strong>.
              </p>
              <div style="background:#fef2f2;border:1px solid #fee2e2;border-radius:10px;padding:14px;font-size:13px;color:#7f1d1d;margin-bottom:16px;">
                <div><strong>Payment / Free Cancellation Deadline:</strong> ${autoCancelStr}</div>
                <div style="margin-top:4px;font-size:12px;color:#991b1b;">After this deadline, the reservation becomes non-refundable or will auto-cancel automatically.</div>
              </div>
              <p style="margin:0;color:#475569;font-size:13px;">
                Please sign in to your Telitrip Account Dashboard and click <strong>Pay Now</strong> to secure your booking and unlock your voucher.
              </p>
            </div>
          `,
          text: `${subjectPrefix}: Booking ${ref} (${hotelName}) will auto-cancel on ${autoCancelStr}. Complete payment in your Telitrip dashboard before this deadline to keep your booking.`,
          logMeta: { templateKey: urgent ? 'auto_cancel_warning_urgent' : 'auto_cancel_warning', bookingId: booking._id }
        });
      } catch (emailErr) {
        console.warn(`[AutoCancel] Failed to send warning email for ${ref}:`, emailErr.message);
      }
    }

    // 2. Push Notification to User
    try {
      const targetUserId = booking.user?._id || booking.user;
      if (targetUserId && (await isNotificationEnabled('customer', 'autoCancelWarning', 'push'))) {
        await pushService.sendToUser(targetUserId, {
          title: `${urgent ? 'URGENT: ' : ''}Payment Due Soon: ${ref}`,
          body: `${hotelName} will auto-cancel on ${autoCancelStr} if unpaid.`,
          url: `/account?tab=bookings&bookingId=${booking._id}`,
          tag: `autocancel-${urgent ? 'urgent-' : 'warn-'}${ref}`,
        });
      }
    } catch (pushErr) {
      console.warn(`[AutoCancel] User push warning failed for ${ref}:`, pushErr.message);
    }

    // 3. Push Notification to Admins
    try {
      if (await isNotificationEnabled('admin', 'autoCancelWarning', 'push')) {
        await pushService.sendToAdmins({
          title: `${urgent ? 'URGENT (2h): ' : ''}Unpaid Booking Expiring Soon: ${ref}`,
          body: `${guestName} • ${hotelName} • Auto-cancels ${autoCancelStr}`,
          url: `/admin/dashboard?tab=bookings&bookingId=${booking._id}`,
          tag: `admin-autocancel-${urgent ? 'urgent-' : 'warn-'}${ref}`,
        });
      }
    } catch (adminPushErr) {
      console.warn(`[AutoCancel] Admin push warning failed for ${ref}:`, adminPushErr.message);
    }

    booking[sentField] = now;
    booking.timeline = Array.isArray(booking.timeline) ? booking.timeline : [];
    booking.timeline.push({
      id: Date.now(),
      event: urgent ? 'Final 2h Warning Sent' : 'Expiry Warning Sent',
      description: `${urgent ? 'Final urgent' : '24h'} warning email and push notifications sent to user and admins (auto-cancels ${autoCancelStr}).`,
      timestamp: now,
      type: 'notification',
      icon: 'alert-circle'
    });
    await booking.save();
  }
  return soonExpiring.length;
}

async function processExpiredUnpaidBookings() {
  if (isRunning) return { skipped: true, warningsSent: 0, urgentWarningsSent: 0, cancelled: 0 };
  isRunning = true;
  let warningsSent = 0;
  let urgentWarningsSent = 0;
  let cancelled = 0;
  try {
    // First send 24h warnings and 2h urgent reminders
    warningsSent = await sendUpcomingAutoCancelWarnings({ windowMs: WARNING_WINDOW_MS, urgent: false });
    urgentWarningsSent = await sendUpcomingAutoCancelWarnings({ windowMs: URGENT_WARNING_WINDOW_MS, urgent: true });

    const now = new Date();
    const expiredBookings = await Booking.find({
      autoCancelAt: { $lte: now },
      status: { $in: ['pending', 'confirmed', 'on_hold', 'cancellation_requested'] },
      'payment.status': { $nin: ['completed', 'paid'] }
    }).limit(50);

    if (expiredBookings.length === 0) return { warningsSent, urgentWarningsSent, cancelled };

    console.log(`[AutoCancel] Found ${expiredBookings.length} unpaid booking(s) past auto-cancel deadline.`);

    for (const booking of expiredBookings) {
      const hbRef =
        booking.hotelBooking?.confirmationNumber ||
        booking.backup?.hotelbedsBookingData?.booking?.reference ||
        booking.backup?.hotelbedsBookingData?.reference ||
        null;

      if (hbRef && booking.bookingType === 'hotel') {
        try {
          const cancelRes = await cancelBookingWithHotelbeds(hbRef, 'CANCELLATION');
          if (cancelRes?.success) {
            booking.backup = booking.backup || {};
            booking.backup.hotelbedsCancellationData = cancelRes.cancellationData;
            booking.backup.cancellationReference = cancelRes.cancellationReference;
          } else {
            console.warn(`[AutoCancel] Hotelbeds cancellation failed for ${hbRef}:`, cancelRes?.error);
            booking.backup = booking.backup || {};
            booking.backup.hotelbedsCancellationError = cancelRes?.error || 'Auto-cancel failed at Hotelbeds';
          }
        } catch (hbErr) {
          console.error(`[AutoCancel] Exception cancelling ${hbRef}:`, hbErr.message);
          booking.backup = booking.backup || {};
          booking.backup.hotelbedsCancellationError = hbErr.message;
        }
      }

      booking.status = 'cancelled';
      booking.autoCancelledAt = now;
      booking.autoCancelReason = 'Auto-cancelled: payment was not completed before the deadline.';
      booking.timeline = Array.isArray(booking.timeline) ? booking.timeline : [];
      booking.timeline.push({
        id: Date.now(),
        event: 'Auto-Cancelled',
        description: 'Booking was automatically cancelled because payment was not received before the deadline.',
        timestamp: now,
        type: 'system',
        icon: 'x-circle'
      });
      await booking.save();

      await Payment.updateMany(
        { bookingId: booking._id, status: { $in: ['pending', 'initiated'] } },
        { status: 'expired', updatedAt: now }
      );

      cancelled += 1;
      console.log(`[AutoCancel] Cancelled unpaid booking ${booking.bookingReference}`);
    }
    const summary = `warnings:${warningsSent}, urgent:${urgentWarningsSent}, cancelled:${cancelled}`;
    recordJobRun('unpaidAutoCancel', { status: 'ok', summary });
    return { warningsSent, urgentWarningsSent, cancelled };
  } catch (err) {
    console.error('[AutoCancel] Scheduler error:', err.message);
    recordJobRun('unpaidAutoCancel', { status: 'error', error: err.message });
    return { warningsSent, urgentWarningsSent, cancelled, error: err.message };
  } finally {
    isRunning = false;
  }
}

function startUnpaidAutoCancelScheduler() {
  registerJob('unpaidAutoCancel', { label: 'Unpaid Auto-Cancel', intervalLabel: 'Every 15m' });
  // Initial check 60 seconds after startup, then every 15 minutes
  setTimeout(() => {
    processExpiredUnpaidBookings().catch(() => {});
  }, 60 * 1000);

  setInterval(() => {
    processExpiredUnpaidBookings().catch(() => {});
  }, CHECK_INTERVAL_MS);

  console.log('[AutoCancel] Unpaid free-cancellation auto-cancel & warning scheduler started (every 15 min).');
}

module.exports = {
  startUnpaidAutoCancelScheduler,
  processExpiredUnpaidBookings,
  sendUpcomingAutoCancelWarnings,
};
