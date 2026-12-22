const SystemSettings = require('../models/systemsetting.model');

const DEFAULT_BOOKING_POLICY = {
  defaultMaxUnpaidBookings: 2,
  defaultAutoCancelDays: 3,
  requireEmailVerificationForPayOnSite: true,
  sendPayOnSiteToHotelbeds: true,
};

async function getBookingPolicySettings() {
  try {
    const doc = await SystemSettings.findOne({ key: 'booking_policy_settings' }).lean();
    const val = doc?.value || {};
    return {
      defaultMaxUnpaidBookings: Number.isFinite(Number(val.defaultMaxUnpaidBookings))
        ? Math.max(0, Number(val.defaultMaxUnpaidBookings))
        : DEFAULT_BOOKING_POLICY.defaultMaxUnpaidBookings,
      defaultAutoCancelDays: Number.isFinite(Number(val.defaultAutoCancelDays))
        ? Math.max(1, Number(val.defaultAutoCancelDays))
        : DEFAULT_BOOKING_POLICY.defaultAutoCancelDays,
      requireEmailVerificationForPayOnSite:
        typeof val.requireEmailVerificationForPayOnSite === 'boolean'
          ? val.requireEmailVerificationForPayOnSite
          : DEFAULT_BOOKING_POLICY.requireEmailVerificationForPayOnSite,
      sendPayOnSiteToHotelbeds:
        typeof val.sendPayOnSiteToHotelbeds === 'boolean'
          ? val.sendPayOnSiteToHotelbeds
          : DEFAULT_BOOKING_POLICY.sendPayOnSiteToHotelbeds,
    };
  } catch (err) {
    console.warn('[BookingPolicy] Fallback to defaults:', err.message);
    return { ...DEFAULT_BOOKING_POLICY };
  }
}

function getEffectiveUserBookingPolicy(user, globalSettings = DEFAULT_BOOKING_POLICY) {
  const restrictions = user?.bookingRestrictions || {};
  const payOnSiteAllowed = restrictions.payOnSiteAllowed !== false;
  const maxUnpaidBookings =
    restrictions.maxUnpaidBookings !== null &&
    restrictions.maxUnpaidBookings !== undefined &&
    Number.isFinite(Number(restrictions.maxUnpaidBookings))
      ? Math.max(0, Number(restrictions.maxUnpaidBookings))
      : globalSettings.defaultMaxUnpaidBookings;
  const autoCancelDays =
    restrictions.autoCancelDaysOverride !== null &&
    restrictions.autoCancelDaysOverride !== undefined &&
    Number.isFinite(Number(restrictions.autoCancelDaysOverride))
      ? Math.max(1, Number(restrictions.autoCancelDaysOverride))
      : globalSettings.defaultAutoCancelDays;

  return {
    payOnSiteAllowed,
    maxUnpaidBookings,
    autoCancelDays,
    restrictionNote: restrictions.restrictionNote || '',
  };
}

/**
 * Determine whether a hotel booking is Non-Refundable (NRF) and find the earliest
 * Hotelbeds free-cancellation deadline.
 */
function analyzeCancellationPolicy(bookingData = {}, hotelbedsRooms = []) {
  const now = Date.now();
  const candidates = [];
  if (Array.isArray(bookingData.rooms)) candidates.push(...bookingData.rooms);
  if (Array.isArray(bookingData.hotelBooking?.rooms)) candidates.push(...bookingData.hotelBooking.rooms);
  if (Array.isArray(hotelbedsRooms)) candidates.push(...hotelbedsRooms);

  let isNrf = false;
  let earliestDeadline = null;

  // Explicit flags from frontend/payload
  if (
    String(bookingData.rateClass || '').toUpperCase() === 'NRF' ||
    bookingData.nonRefundable === true ||
    bookingData.isNonRefundable === true
  ) {
    isNrf = true;
  }

  for (const room of candidates) {
    if (!room) continue;
    if (String(room.rateClass || '').toUpperCase() === 'NRF') {
      isNrf = true;
    }
    if (Array.isArray(room.cancellationPolicies)) {
      for (const policy of room.cancellationPolicies) {
        if (!policy?.from) continue;
        const fromMs = new Date(policy.from).getTime();
        if (!Number.isFinite(fromMs)) continue;
        // If penalty starts now or in the past, it is non-refundable
        if (fromMs <= now + 60 * 60 * 1000) {
          isNrf = true;
        }
        if (earliestDeadline === null || fromMs < earliestDeadline.getTime()) {
          earliestDeadline = new Date(fromMs);
        }
      }
    }
  }

  // Also check top-level cancellationPolicies
  const topPolicies = bookingData.cancellationPolicies || bookingData.hotelBooking?.cancellationPolicies || [];
  if (Array.isArray(topPolicies)) {
    for (const policy of topPolicies) {
      if (!policy?.from) continue;
      const fromMs = new Date(policy.from).getTime();
      if (!Number.isFinite(fromMs)) continue;
      if (fromMs <= now + 60 * 60 * 1000) {
        isNrf = true;
      }
      if (earliestDeadline === null || fromMs < earliestDeadline.getTime()) {
        earliestDeadline = new Date(fromMs);
      }
    }
  }

  return { isNrf, earliestDeadline, isFreeCancellation: !isNrf };
}

/**
 * Compute auto-cancel deadline: whichever comes FIRST between
 * (now + autoCancelDays) and (earliestDeadline - 2 hours buffer).
 */
function computeAutoCancelAt(autoCancelDays, earliestDeadline) {
  const days = Math.max(1, Number(autoCancelDays) || DEFAULT_BOOKING_POLICY.defaultAutoCancelDays);
  const byDaysMs = Date.now() + days * 24 * 60 * 60 * 1000;
  if (earliestDeadline && Number.isFinite(new Date(earliestDeadline).getTime())) {
    const byDeadlineMs = new Date(earliestDeadline).getTime() - 2 * 60 * 60 * 1000;
    const targetMs = Math.min(byDaysMs, byDeadlineMs);
    // Keep at least 15 minutes in the future if deadline is very close
    return new Date(Math.max(Date.now() + 15 * 60 * 1000, targetMs));
  }
  return new Date(byDaysMs);
}

module.exports = {
  DEFAULT_BOOKING_POLICY,
  getBookingPolicySettings,
  getEffectiveUserBookingPolicy,
  analyzeCancellationPolicy,
  computeAutoCancelAt,
};
