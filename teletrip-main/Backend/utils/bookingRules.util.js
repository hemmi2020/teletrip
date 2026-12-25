const SystemSettings = require('../models/systemsetting.model');

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const DEFAULT_BOOKING_POLICY = {
  defaultMaxUnpaidBookings: 2,
  defaultAutoCancelDays: 3,
  requireEmailVerificationForPayOnSite: true,
  sendPayOnSiteToHotelbeds: true,
};

/**
 * Format any valid Date or ISO string consistently in Pakistan Standard Time (Asia/Karachi)
 * with exact hour/minute precision, e.g. "12 January 2027, 11:59 PM PKT".
 */
function formatPktDateTime(dateInput, fallback = 'N/A') {
  if (!dateInput) return fallback;
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return fallback;
  try {
    const datePart = date.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Karachi',
    });
    const timePart = date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Karachi',
    });
    return `${datePart}, ${timePart} PKT`;
  } catch {
    return date.toISOString();
  }
}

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
    restrictions.maxUnpaidBookings !== '' &&
    Number.isFinite(Number(restrictions.maxUnpaidBookings))
      ? Math.max(0, Number(restrictions.maxUnpaidBookings))
      : globalSettings.defaultMaxUnpaidBookings;

  const hasUserOverrideDays =
    restrictions.autoCancelDaysOverride !== null &&
    restrictions.autoCancelDaysOverride !== undefined &&
    restrictions.autoCancelDaysOverride !== '' &&
    Number.isFinite(Number(restrictions.autoCancelDaysOverride)) &&
    Number(restrictions.autoCancelDaysOverride) >= 1;

  const userOverrideDays = hasUserOverrideDays
    ? Math.max(1, Number(restrictions.autoCancelDaysOverride))
    : null;

  const autoCancelDays = userOverrideDays !== null
    ? userOverrideDays
    : globalSettings.defaultAutoCancelDays;

  return {
    payOnSiteAllowed,
    maxUnpaidBookings,
    userOverrideDays,
    autoCancelDays,
    restrictionNote: restrictions.restrictionNote || '',
  };
}

/**
 * Compute the customer-facing Free Cancellation deadline from Hotelbeds' raw
 * cancellationPolicies using the Telitrip Free Cancellation Date Brackets
 * (or per-user CMS manual override days before supplier deadline).
 *
 * Partial cancellation tiers are suppressed: the earliest penalty `from`
 * timestamp is treated as the free-cancellation cutoff, and once the computed
 * customer deadline passes, the booking is 100% Non-Refundable to the user.
 */
function computeCustomerCancellationBracket(rawPolicies = [], rateClass = '', options = {}) {
  const {
    nowMs = Date.now(),
    userOverrideDaysBeforeSupplier = null,
    totalPkr = 0,
  } = options || {};

  const validPolicies = (Array.isArray(rawPolicies) ? rawPolicies : [])
    .filter((p) => p && p.from)
    .map((p) => ({ raw: p, fromMs: new Date(p.from).getTime() }))
    .filter((p) => Number.isFinite(p.fromMs))
    .sort((a, b) => a.fromMs - b.fromMs);

  const earliestMs = validPolicies.length > 0 ? validPolicies[0].fromMs : null;
  const supplierDeadline = earliestMs !== null ? new Date(earliestMs) : null;

  const isExplicitNrf = String(rateClass || '').toUpperCase() === 'NRF';
  const distanceMs = earliestMs !== null ? (earliestMs - nowMs) : -1;

  // Within 72 hours (or already active, or missing deadline, or explicit NRF) => Non-Refundable
  if (isExplicitNrf || earliestMs === null || distanceMs <= 72 * HOUR_MS) {
    return {
      isFreeCancellation: false,
      isNrf: true,
      effectiveRateClass: 'NRF',
      supplierDeadline,
      customerDeadline: null,
      bracketKey: isExplicitNrf ? 'supplier_nrf' : 'within_72h_nrf',
      bracketLabel: isExplicitNrf ? 'Supplier Non-Refundable' : 'Within 72 Hours / Non-Refundable',
      customerPolicies: [],
    };
  }

  let targetMs;
  let bracketKey;
  let bracketLabel;

  const overrideDays =
    userOverrideDaysBeforeSupplier !== null &&
    userOverrideDaysBeforeSupplier !== undefined &&
    userOverrideDaysBeforeSupplier !== '' &&
    Number.isFinite(Number(userOverrideDaysBeforeSupplier)) &&
    Number(userOverrideDaysBeforeSupplier) > 0
      ? Number(userOverrideDaysBeforeSupplier)
      : null;

  if (overrideDays !== null) {
    targetMs = earliestMs - overrideDays * DAY_MS;
    if (targetMs <= nowMs) {
      return {
        isFreeCancellation: false,
        isNrf: true,
        effectiveRateClass: 'NRF',
        supplierDeadline,
        customerDeadline: null,
        bracketKey: 'user_override_expired',
        bracketLabel: `CMS User Override (H - ${overrideDays}d, Expired -> NRF)`,
        customerPolicies: [],
      };
    }
    bracketKey = 'user_override';
    bracketLabel = `CMS User Override (H - ${overrideDays}d)`;
  } else if (distanceMs <= 7 * DAY_MS) {
    targetMs = Math.max(nowMs + 24 * HOUR_MS, Math.min(nowMs + 5 * DAY_MS, earliestMs - 2 * DAY_MS));
    bracketKey = 'within_7d';
    bracketLabel = 'Within 7 Days';
  } else if (distanceMs <= 15 * DAY_MS) {
    targetMs = Math.min(nowMs + 12 * DAY_MS, earliestMs - 3 * DAY_MS);
    bracketKey = 'within_15d';
    bracketLabel = 'Within 15 Days';
  } else if (distanceMs <= 30 * DAY_MS) {
    targetMs = Math.max(nowMs + 12 * DAY_MS, Math.min(nowMs + 20 * DAY_MS, earliestMs - 10 * DAY_MS));
    bracketKey = 'within_30d';
    bracketLabel = 'Within 30 Days';
  } else if (distanceMs <= 90 * DAY_MS) {
    targetMs = Math.min(nowMs + 85 * DAY_MS, earliestMs - 5 * DAY_MS);
    bracketKey = 'within_90d';
    bracketLabel = 'Within 90 Days';
  } else if (distanceMs <= 180 * DAY_MS) {
    targetMs = Math.min(nowMs + 175 * DAY_MS, earliestMs - 5 * DAY_MS);
    bracketKey = 'within_180d';
    bracketLabel = 'Within 180 Days';
  } else if (distanceMs <= 360 * DAY_MS) {
    targetMs = Math.min(nowMs + 190 * DAY_MS, earliestMs - 5 * DAY_MS);
    bracketKey = 'within_360d';
    bracketLabel = 'Within 360 Days';
  } else {
    targetMs = nowMs + 190 * DAY_MS;
    bracketKey = 'over_360d';
    bracketLabel = 'Over 360 Days (T+190d)';
  }

  // Safety cap: customer deadline must always stay at least 24 hours before supplier deadline
  targetMs = Math.min(targetMs, earliestMs - 24 * HOUR_MS);
  if (targetMs <= nowMs) {
    return {
      isFreeCancellation: false,
      isNrf: true,
      effectiveRateClass: 'NRF',
      supplierDeadline,
      customerDeadline: null,
      bracketKey: 'safety_cap_nrf',
      bracketLabel: 'Within Safety Buffer / Non-Refundable',
      customerPolicies: [],
    };
  }

  const customerDeadline = new Date(targetMs);
  const fullPenaltyAmount = Number.isFinite(Number(totalPkr)) && Number(totalPkr) > 0
    ? Math.round(Number(totalPkr))
    : 0;

  return {
    isFreeCancellation: true,
    isNrf: false,
    effectiveRateClass: 'NOR',
    supplierDeadline,
    customerDeadline,
    bracketKey,
    bracketLabel,
    customerPolicies: [
      {
        from: customerDeadline.toISOString(),
        amountPkr: fullPenaltyAmount,
        amount: fullPenaltyAmount,
        currency: 'PKR',
        isFullPenalty: true,
      },
    ],
  };
}

/**
 * Determine whether a hotel booking is Non-Refundable (NRF) and compute both the
 * raw supplier deadline and customer-facing bracketed deadline without double-bracketing.
 */
function analyzeCancellationPolicy(bookingData = {}, hotelbedsRooms = [], options = {}) {
  const {
    rawSupplierPolicies = null,
    supplierDeadline = null,
    userOverrideDaysBeforeSupplier = null,
    nowMs = Date.now(),
    totalPkr = 0,
  } = options || {};

  // Explicit flags from frontend/payload
  const explicitFlagNrf =
    String(bookingData.rateClass || '').toUpperCase() === 'NRF' ||
    bookingData.nonRefundable === true ||
    bookingData.isNonRefundable === true;

  const candidates = [];
  if (Array.isArray(bookingData.rooms)) candidates.push(...bookingData.rooms);
  if (Array.isArray(bookingData.hotelBooking?.rooms)) candidates.push(...bookingData.hotelBooking.rooms);
  if (Array.isArray(hotelbedsRooms)) candidates.push(...hotelbedsRooms);

  const anyRoomNrf = candidates.some((r) => String(r?.rateClass || '').toUpperCase() === 'NRF');
  const rateClass = (explicitFlagNrf || anyRoomNrf) ? 'NRF' : '';

  // Case 1: Authoritative raw supplier policies or supplier deadline provided (never double-bracket)
  if (Array.isArray(rawSupplierPolicies) && rawSupplierPolicies.length > 0) {
    const bracket = computeCustomerCancellationBracket(rawSupplierPolicies, rateClass, {
      nowMs,
      userOverrideDaysBeforeSupplier,
      totalPkr,
    });
    return {
      ...bracket,
      earliestDeadline: bracket.supplierDeadline,
    };
  }

  if (supplierDeadline && !Number.isNaN(new Date(supplierDeadline).getTime())) {
    const bracket = computeCustomerCancellationBracket(
      [{ from: new Date(supplierDeadline).toISOString(), amount: totalPkr || 1 }],
      rateClass,
      { nowMs, userOverrideDaysBeforeSupplier, totalPkr }
    );
    return {
      ...bracket,
      earliestDeadline: bracket.supplierDeadline,
    };
  }

  // Case 2: Collect policies from rooms or top-level
  const collectedPolicies = [];
  for (const room of candidates) {
    if (Array.isArray(room?.cancellationPolicies)) {
      collectedPolicies.push(...room.cancellationPolicies);
    }
  }
  const topPolicies = bookingData.cancellationPolicies || bookingData.hotelBooking?.cancellationPolicies || [];
  if (Array.isArray(topPolicies)) {
    collectedPolicies.push(...topPolicies);
  }

  // If policies already carry isFullPenalty === true, they were already bracketed by PricingEngine!
  const alreadyBracketed = collectedPolicies.some((p) => p && p.isFullPenalty === true);
  if (alreadyBracketed) {
    const validMs = collectedPolicies
      .map((p) => (p?.from ? new Date(p.from).getTime() : NaN))
      .filter((ms) => Number.isFinite(ms))
      .sort((a, b) => a - b);
    const earliestCustomerMs = validMs.length > 0 ? validMs[0] : null;
    if (explicitFlagNrf || anyRoomNrf || earliestCustomerMs === null || earliestCustomerMs <= nowMs) {
      return {
        isNrf: true,
        isFreeCancellation: false,
        effectiveRateClass: 'NRF',
        earliestDeadline: null,
        supplierDeadline: null,
        customerDeadline: null,
        bracketKey: 'already_bracketed_nrf',
        bracketLabel: 'Non-Refundable',
        customerPolicies: [],
      };
    }
    const customerDeadline = new Date(earliestCustomerMs);
    const fullAmt = Math.round(Number(totalPkr) || 0);
    return {
      isNrf: false,
      isFreeCancellation: true,
      effectiveRateClass: 'NOR',
      earliestDeadline: null,
      supplierDeadline: null,
      customerDeadline,
      bracketKey: 'already_bracketed',
      bracketLabel: 'Pre-Bracketed Customer Deadline',
      customerPolicies: [
        {
          from: customerDeadline.toISOString(),
          amountPkr: fullAmt,
          amount: fullAmt,
          currency: 'PKR',
          isFullPenalty: true,
        },
      ],
    };
  }

  // Fallback: raw unbracketed policies passed directly
  const bracket = computeCustomerCancellationBracket(collectedPolicies, rateClass, {
    nowMs,
    userOverrideDaysBeforeSupplier,
    totalPkr,
  });
  return {
    ...bracket,
    earliestDeadline: bracket.supplierDeadline,
  };
}

/**
 * Unpaid booking auto-cancel defaults directly to the customer's bracketed
 * Free Cancellation deadline (the last date/time shown to the customer).
 * Never returns a timestamp earlier than (now + 15 minutes).
 */
function computeAutoCancelAt(customerDeadline, fallbackDays = DEFAULT_BOOKING_POLICY.defaultAutoCancelDays) {
  const minFutureMs = Date.now() + 15 * 60 * 1000;

  if (customerDeadline && Number.isFinite(new Date(customerDeadline).getTime())) {
    const targetMs = new Date(customerDeadline).getTime();
    return new Date(Math.max(minFutureMs, targetMs));
  }

  const days = Math.max(1, Number(fallbackDays) || DEFAULT_BOOKING_POLICY.defaultAutoCancelDays);
  return new Date(Date.now() + days * DAY_MS);
}

/**
 * Resolve customer-facing cancellation deadline & eligibility for any booking
 * (handles both new bracketed bookings and legacy pre-bracket bookings).
 */
function resolveBookingCustomerDeadline(booking = {}) {
  const isOverride = Boolean(booking.manualCancellationOverride?.isOverridden);
  const totalPkr = Math.round(
    Number(booking.currencyConversion?.totalPKR || booking.pricing?.totalAmount || booking.totalAmount || 0)
  );

  if (isOverride) {
    const isFreeFlag = Boolean(booking.isFreeCancellation && booking.customerCancellationDeadline);
    const dl = isFreeFlag ? new Date(booking.customerCancellationDeadline) : null;
    return {
      isFreeFlag,
      customerDeadline: dl,
      customerPolicies: dl
        ? [{ from: dl.toISOString(), amountPkr: totalPkr, amount: totalPkr, currency: 'PKR', isFullPenalty: true }]
        : [],
    };
  }

  if (booking.customerCancellationDeadline) {
    const isFreeFlag = booking.isFreeCancellation !== false;
    const dl = isFreeFlag ? new Date(booking.customerCancellationDeadline) : null;
    return {
      isFreeFlag,
      customerDeadline: dl,
      customerPolicies: dl
        ? [{ from: dl.toISOString(), amountPkr: totalPkr, amount: totalPkr, currency: 'PKR', isFullPenalty: true }]
        : [],
    };
  }

  if (booking.isFreeCancellation === false && booking.cancellationBracket) {
    return { isFreeFlag: false, customerDeadline: null, customerPolicies: [] };
  }

  // Legacy booking fallback: compute bracket from stored raw supplier deadline/policies using booking creation time T
  const rawPolicies = Array.isArray(booking.rawSupplierCancellationPolicies) && booking.rawSupplierCancellationPolicies.length > 0
    ? booking.rawSupplierCancellationPolicies
    : (booking.hotelbedsCancellationDeadline
        ? [{ from: new Date(booking.hotelbedsCancellationDeadline).toISOString(), amount: totalPkr || 1 }]
        : (booking.hotelBooking?.rooms?.[0]?.cancellationPolicies || []));

  const firstRateClass = booking.hotelBooking?.rooms?.[0]?.rateClass || '';
  const bookingTimeMs = booking.bookedAt || booking.createdAt
    ? new Date(booking.bookedAt || booking.createdAt).getTime()
    : Date.now();

  // Avoid double-bracketing if legacy room policies already carry isFullPenalty
  const alreadyBracketed = rawPolicies.some((p) => p && p.isFullPenalty === true);
  if (alreadyBracketed) {
    const firstValid = rawPolicies.find((p) => p?.from && Number.isFinite(new Date(p.from).getTime()));
    const dl = firstValid && String(firstRateClass).toUpperCase() !== 'NRF' ? new Date(firstValid.from) : null;
    return {
      isFreeFlag: Boolean(dl),
      customerDeadline: dl,
      customerPolicies: dl
        ? [{ from: dl.toISOString(), amountPkr: totalPkr, amount: totalPkr, currency: 'PKR', isFullPenalty: true }]
        : [],
    };
  }

  const bracket = computeCustomerCancellationBracket(rawPolicies, firstRateClass, {
    nowMs: Number.isFinite(bookingTimeMs) ? bookingTimeMs : Date.now(),
    totalPkr,
  });

  return {
    isFreeFlag: bracket.isFreeCancellation,
    customerDeadline: bracket.customerDeadline,
    customerPolicies: bracket.customerPolicies,
  };
}

/**
 * Strip raw supplier cancellation deadlines, partial-penalty tiers, and wholesale
 * net pricing before sending a booking object to any customer endpoint.
 */
function sanitizeBookingForCustomer(bookingInput) {
  if (!bookingInput) return bookingInput;
  const booking = typeof bookingInput.toObject === 'function' ? bookingInput.toObject() : { ...bookingInput };

  const { isFreeFlag, customerDeadline, customerPolicies } = resolveBookingCustomerDeadline(booking);
  const nowMs = Date.now();
  const isWindowOpen = Boolean(isFreeFlag && customerDeadline && nowMs < customerDeadline.getTime());

  delete booking.hotelbedsCancellationDeadline;
  delete booking.rawSupplierCancellationPolicies;

  booking.customerCancellationDeadline = customerDeadline ? customerDeadline.toISOString() : null;
  booking.isFreeCancellation = isWindowOpen;
  booking.isCustomerCancellationWindowOpen = isWindowOpen;
  booking.cancellationPolicies = isWindowOpen ? customerPolicies : [];

  if (booking.hotelBooking && typeof booking.hotelBooking === 'object') {
    const hb = { ...booking.hotelBooking };
    delete hb.totalNet;
    if (Array.isArray(hb.rooms)) {
      hb.rooms = hb.rooms.map((rm) => {
        const cleanRm = rm && typeof rm.toObject === 'function' ? rm.toObject() : { ...rm };
        delete cleanRm.netPrice;
        cleanRm.rateClass = isWindowOpen ? 'NOR' : 'NRF';
        cleanRm.cancellationPolicies = isWindowOpen ? customerPolicies : [];
        return cleanRm;
      });
    }
    booking.hotelBooking = hb;
  }

  if (booking.backup?.hotelbedsBookingData?.booking) {
    const cleanHbBooking = { ...booking.backup.hotelbedsBookingData.booking };
    delete cleanHbBooking.totalNet;
    if (cleanHbBooking.hotel && Array.isArray(cleanHbBooking.hotel.rooms)) {
      cleanHbBooking.hotel = {
        ...cleanHbBooking.hotel,
        rooms: cleanHbBooking.hotel.rooms.map((r) => ({
          ...r,
          rates: Array.isArray(r.rates)
            ? r.rates.map((rt) => {
                const { net, sellingRate, cancellationPolicies, ...rest } = rt || {};
                return {
                  ...rest,
                  rateClass: isWindowOpen ? 'NOR' : 'NRF',
                  cancellationPolicies: isWindowOpen ? customerPolicies : [],
                };
              })
            : [],
        })),
      };
    }
    booking.backup = {
      ...booking.backup,
      hotelbedsBookingData: {
        ...booking.backup.hotelbedsBookingData,
        booking: cleanHbBooking,
      },
    };
  }

  return booking;
}

/**
 * Enforce customer-side cancellation window on self-service cancel endpoints.
 */
function checkCustomerCancellationAllowed(booking) {
  const { isFreeFlag, customerDeadline } = resolveBookingCustomerDeadline(booking);
  if (!isFreeFlag || !customerDeadline) {
    return {
      allowed: false,
      reason: 'This booking is non-refundable and cannot be cancelled online. Please contact Telitrip support for assistance.',
    };
  }
  if (Date.now() >= customerDeadline.getTime()) {
    return {
      allowed: false,
      reason: `The free cancellation period ended on ${formatPktDateTime(customerDeadline)}. This booking is now non-refundable. Please contact Telitrip support for assistance.`,
    };
  }
  return { allowed: true, customerDeadline };
}

module.exports = {
  DEFAULT_BOOKING_POLICY,
  formatPktDateTime,
  getBookingPolicySettings,
  getEffectiveUserBookingPolicy,
  computeCustomerCancellationBracket,
  analyzeCancellationPolicy,
  computeAutoCancelAt,
  resolveBookingCustomerDeadline,
  sanitizeBookingForCustomer,
  checkCustomerCancellationAllowed,
};
