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

export function formatFullDateTime(dateInput, fallback = '') {
  const date = parseSafeDate(dateInput);
  if (!date) return fallback;
  const datePart = formatFullDate(date, fallback);
  const timePart = date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart} at ${timePart}`;
}
