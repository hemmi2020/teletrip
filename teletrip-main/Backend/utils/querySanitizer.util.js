/**
 * Query, Sort, Field-Allowlist, and Log Redaction Utilities
 */

const SENSITIVE_KEY_PATTERN =
  /pass(?:word)?|token|secret|api[-_]?key|signature|authorization|cookie|(?:credit|debit)?card(?:num(?:ber)?|no)?|pan|cvv|cvc|pin|private[-_]?key|credential|id[-_]?token/i;

function isSensitiveKey(key) {
  if (typeof key !== 'string') return false;
  return SENSITIVE_KEY_PATTERN.test(key);
}

function redactSensitive(value, seen = new WeakSet(), depth = 0) {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (value instanceof Date || value instanceof RegExp) return value;
  if (Buffer.isBuffer(value)) return '[Buffer]';
  if (depth >= 10) return '[MaxDepth]';

  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitive(item, seen, depth + 1));
  }

  const out = {};
  for (const [key, val] of Object.entries(value)) {
    if (isSensitiveKey(key)) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = redactSensitive(val, seen, depth + 1);
    }
  }
  return out;
}

function escapeRegex(input, maxLen = 100) {
  if (input === null || input === undefined) return '';
  return String(input)
    .trim()
    .slice(0, maxLen)
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildSafeSort(sortBy, sortOrder, allowedFields = ['createdAt'], defaultField = 'createdAt') {
  const allowedSet = new Set(allowedFields);
  const safeField =
    typeof sortBy === 'string' && allowedSet.has(sortBy) ? sortBy : defaultField;
  const order =
    sortOrder === 1 || sortOrder === '1' || String(sortOrder).toLowerCase() === 'asc'
      ? 1
      : -1;
  return { [safeField]: order };
}

function pickAllowedFields(source, allowedFields = []) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return {};
  }
  const result = {};
  for (const field of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(source, field) && source[field] !== undefined) {
      result[field] = source[field];
    }
  }
  return result;
}

module.exports = {
  SENSITIVE_KEY_PATTERN,
  isSensitiveKey,
  redactSensitive,
  escapeRegex,
  buildSafeSort,
  pickAllowedFields,
};
