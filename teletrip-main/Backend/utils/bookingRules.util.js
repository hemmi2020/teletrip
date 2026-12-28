const SystemSettings = require('../models/systemsetting.model');

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const DEFAULT_CANCELLATION_BRACKETS = [
  { key: 'within_7d', label: 'Within 7 Days', maxDays: 7, bufferBeforeSupplierDays: 2, minDaysFromNow: 1, maxDaysFromNow: 5 },
  { key: 'within_15d', label: 'Within 15 Days', maxDays: 15, bufferBeforeSupplierDays: 3, minDaysFromNow: 0, maxDaysFromNow: 12 },
  { key: 'within_30d', label: 'Within 30 Days', maxDays: 30, bufferBeforeSupplierDays: 10, minDaysFromNow: 12, maxDaysFromNow: 20 },
  { key: 'within_90d', label: 'Within 90 Days', maxDays: 90, bufferBeforeSupplierDays: 5, minDaysFromNow: 0, maxDaysFromNow: 85 },
  { key: 'within_180d', label: 'Within 180 Days', maxDays: 180, bufferBeforeSupplierDays: 5, minDaysFromNow: 0, maxDaysFromNow: 175 },
  { key: 'within_360d', label: 'Within 360 Days', maxDays: 360, bufferBeforeSupplierDays: 5, minDaysFromNow: 0, maxDaysFromNow: 190 },
];

const DEFAULT_BOOKING_POLICY = {
  defaultMaxUnpaidBookings: 2,
  defaultAutoCancelDays: 3,
  requireEmailVerificationForPayOnSite: true,
  sendPayOnSiteToHotelbeds: true,
  nrfCutoffHours: 72,
  safetyBufferHours: 24,
  overMaxCapDays: 190,
  cancellationBrackets: DEFAULT_CANCELLATION_BRACKETS,
};

let cachedPolicy = null;

function normalizeCancellationBrackets(list) {
  if (!Array.isArray(list) || list.length === 0) {
    return DEFAULT_CANCELLATION_BRACKETS.map((b) => ({ ...b }));
  }
  const normalized = list
    .map((b, idx) => {
      const maxDays = Number(b?.maxDays);
      if (!Number.isFinite(maxDays) || maxDays <= 0) return null;
      const bufferBeforeSupplierDays = Math.max(0, Number(b?.bufferBeforeSupplierDays) || 0);
      const minDaysFromNow = Math.max(0, Number(b?.minDaysFromNow) || 0);
      const maxDaysFromNow = Math.max(0, Number(b?.maxDaysFromNow) || 0);
      const key = String(b?.key || `within_${maxDays}d`).trim().replace(/[^a-zA-Z0-9_-]/g, '_') || `bracket_${idx}`;
      const label = String(b?.label || `Within ${maxDays} Days`).trim();
      return { key, label, maxDays, bufferBeforeSupplierDays, minDaysFromNow, maxDaysFromNow };
    })
    .filter(Boolean)
    .sort((a, b) => a.maxDays - b.maxDays);
  return normalized.length > 0 ? normalized : DEFAULT_CANCELLATION_BRACKETS.map((b) => ({ ...b }));
}

function setCachedBookingPolicySettings(val) {
  if (!val || typeof val !== 'object') return;
  cachedPolicy = {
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
    nrfCutoffHours: Number.isFinite(Number(val.nrfCutoffHours))
      ? Math.max(1, Number(val.nrfCutoffHours))
      : DEFAULT_BOOKING_POLICY.nrfCutoffHours,
    safetyBufferHours: Number.isFinite(Number(val.safetyBufferHours))
      ? Math.max(1, Number(val.safetyBufferHours))
      : DEFAULT_BOOKING_POLICY.safetyBufferHours,
    overMaxCapDays: Number.isFinite(Number(val.overMaxCapDays))
      ? Math.max(1, Number(val.overMaxCapDays))
      : DEFAULT_BOOKING_POLICY.overMaxCapDays,
    cancellationBrackets: normalizeCancellationBrackets(val.cancellationBrackets),
  };
}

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
    setCachedBookingPolicySettings(val);
    return { ...cachedPolicy };
  } catch (err) {
    console.warn('[BookingPolicy] Fallback to defaults:', err.message);
    return { ...DEFAULT_BOOKING_POLICY, cancellationBrackets: DEFAULT_CANCELLATION_BRACKETS.map((b) => ({ ...b })) };
  }
}

setImmediate(() => {
  getBookingPolicySettings().catch(() => {});
});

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

  const policyCfg = options?.bracketConfig || cachedPolicy || DEFAULT_BOOKING_POLICY;
  const nrfCutoffHours = Number.isFinite(Number(policyCfg.nrfCutoffHours))
    ? Math.max(1, Number(policyCfg.nrfCutoffHours))
    : DEFAULT_BOOKING_POLICY.nrfCutoffHours;
  const safetyBufferHours = Number.isFinite(Number(policyCfg.safetyBufferHours))
    ? Math.max(1, Number(policyCfg.safetyBufferHours))
    : DEFAULT_BOOKING_POLICY.safetyBufferHours;
  const overMaxCapDays = Number.isFinite(Number(policyCfg.overMaxCapDays))
    ? Math.max(1, Number(policyCfg.overMaxCapDays))
    : DEFAULT_BOOKING_POLICY.overMaxCapDays;
  const brackets = normalizeCancellationBrackets(policyCfg.cancellationBrackets);

  // Within NRF cutoff hours (or already active, or missing deadline, or explicit NRF) => Non-Refundable
  if (isExplicitNrf || earliestMs === null || distanceMs <= nrfCutoffHours * HOUR_MS) {
    return {
      isFreeCancellation: false,
      isNrf: true,
      effectiveRateClass: 'NRF',
      supplierDeadline,
      customerDeadline: null,
      bracketKey: isExplicitNrf ? 'supplier_nrf' : `within_${nrfCutoffHours}h_nrf`,
      bracketLabel: isExplicitNrf ? 'Supplier Non-Refundable' : `Within ${nrfCutoffHours} Hours / Non-Refundable`,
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
  } else {
    const matched = brackets.find((b) => distanceMs <= b.maxDays * DAY_MS);
    if (matched) {
      const bySupplierBuffer = earliestMs - matched.bufferBeforeSupplierDays * DAY_MS;
      targetMs = matched.maxDaysFromNow > 0
        ? Math.min(nowMs + matched.maxDaysFromNow * DAY_MS, bySupplierBuffer)
        : bySupplierBuffer;
      if (matched.minDaysFromNow > 0) {
        targetMs = Math.max(nowMs + matched.minDaysFromNow * DAY_MS, targetMs);
      }
      bracketKey = matched.key;
      bracketLabel = matched.label;
    } else {
      targetMs = nowMs + overMaxCapDays * DAY_MS;
      bracketKey = 'over_max_cap';
      bracketLabel = `Over ${brackets[brackets.length - 1]?.maxDays || 360} Days (T+${overMaxCapDays}d)`;
    }
  }

  // Safety cap: customer deadline must always stay at least safetyBufferHours before supplier deadline
  targetMs = Math.min(targetMs, earliestMs - safetyBufferHours * HOUR_MS);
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
  DEFAULT_CANCELLATION_BRACKETS,
  DEFAULT_BOOKING_POLICY,
  normalizeCancellationBrackets,
  setCachedBookingPolicySettings,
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
