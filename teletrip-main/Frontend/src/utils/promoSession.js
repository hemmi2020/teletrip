const PROMO_STORAGE_KEY = 'telitrip_active_promo';

export function setActivePromo(promo) {
  try {
    if (!promo || !promo.code) return;
    sessionStorage.setItem(
      PROMO_STORAGE_KEY,
      JSON.stringify({
        code: String(promo.code).trim().toUpperCase(),
        title: promo.title || '',
        badge: promo.badge || '',
        promoId: promo.promoId || '',
        promoType: promo.promoType || 'hotel',
        savedAt: Date.now(),
      })
    );
  } catch {
    // ignore storage errors
  }
}

export function getActivePromo() {
  try {
    const raw = sessionStorage.getItem(PROMO_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.code) return null;
    // Expire client session hint after 24 hours
    if (parsed.savedAt && Date.now() - parsed.savedAt > 24 * 60 * 60 * 1000) {
      sessionStorage.removeItem(PROMO_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearActivePromo() {
  try {
    sessionStorage.removeItem(PROMO_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function addDaysYmd(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function resolvePromoDates(config = {}) {
  const todayStr = addDaysYmd(0);
  const offset = Math.max(1, Number(config.checkInOffsetDays) || 7);
  const nights = Math.max(1, Number(config.nights) || 3);

  const hasValidFixed =
    config.checkIn &&
    /^\d{4}-\d{2}-\d{2}$/.test(config.checkIn) &&
    config.checkIn >= todayStr;

  const checkIn = hasValidFixed ? config.checkIn : addDaysYmd(offset);
  let checkOut =
    config.checkOut &&
    /^\d{4}-\d{2}-\d{2}$/.test(config.checkOut) &&
    config.checkOut > checkIn
      ? config.checkOut
      : null;

  if (!checkOut) {
    const d = new Date(`${checkIn}T00:00:00`);
    d.setDate(d.getDate() + nights);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    checkOut = `${y}-${m}-${day}`;
  }

  return { checkIn, checkOut };
}

export function buildPromoTargetUrl(promo = {}) {
  const type = String(promo.promoType || 'hotel').toLowerCase();
  const cfg = promo.bookingConfig || {};
  const destination = (cfg.destination || promo.name || '').trim();
  const country = (promo.country || '').trim();
  const adults = Math.max(1, Number(cfg.adults) || 2);
  const children = Math.max(0, Number(cfg.children) || 0);
  const { checkIn, checkOut } = resolvePromoDates(cfg);

  if (type === 'activity') {
    if (cfg.targetScope === 'specific' && cfg.activityCode && String(cfg.activityCode).trim()) {
      const params = new URLSearchParams({
        from: checkIn,
        to: checkOut,
        adults: String(adults),
        children: String(children),
      });
      return `/activity/${encodeURIComponent(String(cfg.activityCode).trim())}?${params.toString()}`;
    }
    const params = new URLSearchParams({
      destination: destination || 'Dubai',
      ...(country ? { country } : {}),
      from: checkIn,
      to: checkOut,
      adults: String(adults),
      children: String(children),
    });
    return `/activity-search-results?${params.toString()}`;
  }

  if (type === 'transfer') {
    const fromName = cfg.fromName || destination || 'Dubai Airport (DXB)';
    const toName = cfg.toName || `${destination || 'Dubai'} City Center`;
    const params = new URLSearchParams({
      from: fromName,
      to: toName,
      fromType: (cfg.fromType || 'IATA').toUpperCase(),
      fromCode: cfg.fromCode || 'DXB',
      toType: (cfg.toType || 'ATLAS').toUpperCase(),
      toCode: cfg.toCode || '1',
      date: checkIn,
      adults: String(adults),
      children: String(children),
      infants: '0',
    });
    return `/transfers?${params.toString()}`;
  }

  // Default: hotel
  if (cfg.targetScope !== 'city' && cfg.hotelCode && String(cfg.hotelCode).trim()) {
    const params = new URLSearchParams({
      checkIn,
      checkOut,
      adults: String(adults),
      children: String(children),
      rooms: '1',
    });
    return `/hotel-details/${encodeURIComponent(String(cfg.hotelCode).trim())}?${params.toString()}`;
  }

  const params = new URLSearchParams({
    city: destination || 'Dubai',
    ...(country ? { country } : {}),
    ...(cfg.destinationCode ? { destinationCode: cfg.destinationCode } : {}),
    checkIn,
    checkOut,
    adults: String(adults),
    children: String(children),
    rooms: '1',
  });
  if (cfg.luxuryOnly) params.set('luxury', 'true');
  if (cfg.freeCancellationOnly) params.set('freeCancellation', 'true');
  return `/hotel-search-results?${params.toString()}`;
}

export function getPromoStatus(promo = {}) {
  if (promo.isActive === false) return 'inactive';
  const now = Date.now();
  if (promo.promoStartDate) {
    const startMs = new Date(promo.promoStartDate).getTime();
    if (Number.isFinite(startMs) && startMs > now) return 'scheduled';
  }
  if (promo.promoEndDate) {
    const endMs = new Date(promo.promoEndDate).getTime();
    if (Number.isFinite(endMs) && endMs < now) return 'expired';
  }
  return 'live';
}
