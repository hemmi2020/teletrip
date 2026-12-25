/**
 * Format dates consistently with full month names (e.g., "11 December 2026").
 * Parses YYYY-MM-DD strings in local time to prevent UTC day-shift.
 */
export function parseSafeDate(dateInput) {
  if (!dateInput) return null;
  if (dateInput instanceof Date) {
    return isNaN(dateInput.getTime()) ? null : dateInput;
  }
  const str = String(dateInput).trim();
  if (!str) return null;
  const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (isoDateOnly) {
    const [, y, m, d] = isoDateOnly;
    const local = new Date(Number(y), Number(m) - 1, Number(d));
    return isNaN(local.getTime()) ? null : local;
  }
  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function formatFullDate(dateInput, fallback = '') {
  const date = parseSafeDate(dateInput);
  if (!date) return fallback;
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Always format date + time in Pakistan Standard Time (Asia/Karachi),
 * e.g. "12 January 2027, 11:59 PM PKT".
 */
export function formatFullDateTime(dateInput, fallback = '') {
  const date = parseSafeDate(dateInput);
  if (!date) return fallback;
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

export const formatPktDateTime = formatFullDateTime;

/**
 * Convert a Date/ISO timestamp to YYYY-MM-DDTHH:mm in Asia/Karachi for <input type="datetime-local">.
 */
export function toPktDateTimeLocalInput(dateInput) {
  const date = parseSafeDate(dateInput);
  if (!date) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Karachi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const map = {};
    parts.forEach((p) => { map[p.type] = p.value; });
    const hh = map.hour === '24' ? '00' : map.hour;
    return `${map.year}-${map.month}-${map.day}T${hh}:${map.minute}`;
  } catch {
    return '';
  }
}

/**
 * Parse a YYYY-MM-DDTHH:mm string entered as PKT (UTC+05:00) into an ISO UTC string.
 */
export function pktDateTimeLocalToIso(localVal) {
  if (!localVal || typeof localVal !== 'string') return null;
  const trimmed = localVal.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(trimmed)) return null;
  const withTz = trimmed.length === 16 ? `${trimmed}:00+05:00` : `${trimmed}+05:00`;
  const parsed = new Date(withTz);
  return isNaN(parsed.getTime()) ? null : parsed.toISOString();
}
