const AdminActivity = require('../models/adminactivity.model');

const SENSITIVE_KEY_RE =
  /(password|passcode|token|secret|authorization|cookie|cvv|cvc|cardnumber|card_number|privatekey|private_key|otp|apikey|api_key|pan|signature|encrypted)/i;

const LONG_RETENTION_TARGETS = new Set([
  'booking',
  'payment',
  'cms',
  'settings',
  'page',
  'rbac',
  'markup',
  'coupon',
]);

const MEDIUM_RETENTION_TARGETS = new Set([
  'user',
  'promo',
  'media',
  'support',
  'email',
  'push',
  'hotel',
]);

const MAX_PAYLOAD_BYTES = 6000;
const DAY_MS = 24 * 60 * 60 * 1000;

function sanitizeAuditPayload(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (depth > 4) return '[TRUNCATED]';
  if (typeof value === 'string') {
    return value.length > 500 ? `${value.slice(0, 500)}…[truncated]` : value;
  }
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeAuditPayload(item, depth + 1));
  }

  const out = {};
  const keys = Object.keys(value).slice(0, 40);
  for (const key of keys) {
    if (SENSITIVE_KEY_RE.test(key)) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = sanitizeAuditPayload(value[key], depth + 1);
    }
  }
  if (depth === 0) {
    try {
      const serialized = JSON.stringify(out);
      if (serialized.length > MAX_PAYLOAD_BYTES) {
        return { _truncated: true, preview: serialized.slice(0, MAX_PAYLOAD_BYTES) };
      }
    } catch {
      return { _unserializable: true };
    }
  }
  return out;
}

function getRetentionDays(target) {
  const t = String(target || '').toLowerCase();
  if (LONG_RETENTION_TARGETS.has(t)) return 180;
  if (MEDIUM_RETENTION_TARGETS.has(t)) return 90;
  return 30;
}

function recordAuditEvent(event = {}) {
  const target = String(event.target || 'system').trim().toLowerCase();
  const retentionDays = getRetentionDays(target);
  const doc = {
    admin: event.admin || undefined,
    actorType: ['admin', 'customer', 'system', 'guest'].includes(event.actorType)
      ? event.actorType
      : 'system',
    actorEmail: event.actorEmail ? String(event.actorEmail).trim().toLowerCase() : undefined,
    actorRole: event.actorRole ? String(event.actorRole).trim() : undefined,
    requestId: event.requestId ? String(event.requestId).trim() : undefined,
    method: event.method ? String(event.method).toUpperCase() : undefined,
    path: event.path ? String(event.path).slice(0, 240) : undefined,
    statusCode: Number.isFinite(Number(event.statusCode)) ? Number(event.statusCode) : undefined,
    outcome: event.outcome === 'failed' ? 'failed' : 'success',
    durationMs: Number.isFinite(Number(event.durationMs)) ? Math.round(Number(event.durationMs)) : undefined,
    action: String(event.action || 'system.event').trim().slice(0, 140),
    target,
    targetId: event.targetId || undefined,
    details: event.details ? sanitizeAuditPayload(event.details) : undefined,
    ipAddress: event.ipAddress ? String(event.ipAddress).slice(0, 100) : undefined,
    userAgent: event.userAgent ? String(event.userAgent).slice(0, 240) : undefined,
    metadata: {
      oldValues: event.metadata?.oldValues ? sanitizeAuditPayload(event.metadata.oldValues) : undefined,
      newValues: event.metadata?.newValues ? sanitizeAuditPayload(event.metadata.newValues) : undefined,
      reason: event.metadata?.reason ? String(event.metadata.reason).slice(0, 300) : undefined,
    },
    expiresAt: new Date(Date.now() + retentionDays * DAY_MS),
  };

  if (process.env.NODE_ENV === 'production' || process.env.LOG_FORMAT === 'json') {
    try {
      console.log(JSON.stringify({
        service: 'telitrip-api',
        level: doc.outcome === 'failed' ? 'warn' : 'info',
        event: 'audit_event',
        timestamp: new Date().toISOString(),
        requestId: doc.requestId,
        actorType: doc.actorType,
        actorEmail: doc.actorEmail,
        actorRole: doc.actorRole,
        target: doc.target,
        action: doc.action,
        method: doc.method,
        path: doc.path,
        statusCode: doc.statusCode,
        outcome: doc.outcome,
        durationMs: doc.durationMs,
      }));
    } catch {
      // Never break caller
    }
  }

  return AdminActivity.create(doc).catch((err) => {
    if (process.env.NODE_ENV !== 'production') {
      console.warn('[AuditLogger] Failed to persist event:', err.message);
    }
  });
}

module.exports = {
  recordAuditEvent,
  sanitizeAuditPayload,
  getRetentionDays,
};
