/**
 * Certification Logger
 * Captures Hotelbeds API request/response logs for certification purposes
 * with recursive redaction of credentials, auth headers, and guest PII.
 * Persisted in MongoDB so logs survive server restarts/redeploys.
 * Access via GET /api/admin/certification-logs
 */

const CertificationLog = require('../models/certificationLog.model');

const MAX_LOGS = 200;

const SENSITIVE_HEADER_PATTERN = /^(api-key|x-signature|authorization|cookie|set-cookie|x-api-key|x-auth-token)$/i;
const PII_CONTAINER_KEYS = new Set(['holder', 'guestInfo', 'primaryGuest', 'additionalGuests', 'billing', 'paxes']);
const PII_FIELD_PATTERN = /^(name|surname|firstName|lastName|email|phone|mobile|address|street|postalCode|passportNumber|documentNumber)$/i;
const GENERIC_SECRET_PATTERN = /^(password|secret|token|cardNumber|cvv|apiKey|api_key|signature)$/i;

function redactCertificationData(value, contextKey = '', inPiiContainer = false, seen = new WeakSet(), depth = 0) {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (value instanceof Date || value instanceof RegExp) return value;
  if (Buffer.isBuffer(value)) return '[Buffer]';
  if (depth >= 12) return '[MaxDepth]';

  if (seen.has(value)) return '[Circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    const childInPii = inPiiContainer || contextKey === 'paxes' || contextKey === 'additionalGuests';
    return value.map((item) => redactCertificationData(item, contextKey, childInPii, seen, depth + 1));
  }

  const out = {};
  const isHeadersObj = contextKey.toLowerCase() === 'headers';

  for (const [key, val] of Object.entries(value)) {
    if (isHeadersObj && SENSITIVE_HEADER_PATTERN.test(key)) {
      out[key] = '[REDACTED]';
      continue;
    }

    if (GENERIC_SECRET_PATTERN.test(key)) {
      out[key] = '[REDACTED]';
      continue;
    }

    if (inPiiContainer && PII_FIELD_PATTERN.test(key)) {
      out[key] = '[REDACTED]';
      continue;
    }

    const nextInPii = inPiiContainer || PII_CONTAINER_KEYS.has(key);
    out[key] = redactCertificationData(val, key, nextInPii, seen, depth + 1);
  }

  return out;
}

async function addLog(entry) {
  try {
    const redactedRequest = redactCertificationData(entry?.request, 'request', false);
    const redactedResponse = redactCertificationData(entry?.response, 'response', false);

    await CertificationLog.create({
      step: entry?.step,
      request: redactedRequest,
      response: redactedResponse,
      timestamp: new Date()
    });

    // Trim collection to last MAX_LOGS entries (best-effort, non-blocking)
    const count = await CertificationLog.countDocuments();
    if (count > MAX_LOGS) {
      const excess = count - MAX_LOGS;
      const oldest = await CertificationLog.find().sort({ timestamp: 1 }).limit(excess).select('_id');
      await CertificationLog.deleteMany({ _id: { $in: oldest.map(o => o._id) } });
    }
  } catch (err) {
    console.error('certificationLogger: failed to persist log entry:', err.message);
  }
}

async function getLogs() {
  try {
    const docs = await CertificationLog.find().sort({ timestamp: 1 }).lean();
    return docs.map(({ _id, __v, ...rest }) => ({
      ...rest,
      request: redactCertificationData(rest.request, 'request', false),
      response: redactCertificationData(rest.response, 'response', false)
    }));
  } catch (err) {
    console.error('certificationLogger: failed to read logs:', err.message);
    return [];
  }
}

async function clearLogs() {
  try {
    await CertificationLog.deleteMany({});
  } catch (err) {
    console.error('certificationLogger: failed to clear logs:', err.message);
  }
}

module.exports = { addLog, getLogs, clearLogs, redactCertificationData };
