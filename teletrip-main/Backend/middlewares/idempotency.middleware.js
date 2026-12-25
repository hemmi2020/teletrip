const IdempotencyRecord = require('../models/idempotencyRecord.model');

/**
 * MongoDB-backed idempotency middleware (zero Redis required).
 * - If no `Idempotency-Key` header is sent, passes through unchanged.
 * - Replays stored non-5xx responses on duplicate completed keys.
 * - Rejects concurrent identical requests with 409 Conflict.
 * - Clears in_progress lock on 5xx responses or aborted connections so retries succeed.
 */
const idempotencyGuard = async (req, res, next) => {
  const rawKey = req.headers['idempotency-key'];
  if (!rawKey || typeof rawKey !== 'string' || !rawKey.trim()) {
    return next();
  }

  const key = rawKey.trim().slice(0, 200);
  const userId = String(req.user?._id || req.ip || 'anon');
  const route = `${req.baseUrl || ''}${req.path || ''}`;

  try {
    await IdempotencyRecord.create({
      key,
      userId,
      route,
      status: 'in_progress'
    });
  } catch (err) {
    if (err && err.code === 11000) {
      try {
        const existing = await IdempotencyRecord.findOne({ key, userId, route }).lean();
        if (existing && existing.status === 'completed') {
          res.setHeader('X-Idempotent-Replay', 'true');
          return res.status(existing.statusCode || 200).json(existing.responseBody);
        }
        return res.status(409).json({
          success: false,
          message: 'This booking/payment request is already being processed. Please wait.'
        });
      } catch (lookupErr) {
        return next(lookupErr);
      }
    }
    // Fail open only if MongoDB itself is unreachable so checkout isn't hard-blocked by middleware
    console.warn('[Idempotency] Record creation warning:', err.message);
    return next();
  }

  let settled = false;
  const originalJson = res.json.bind(res);

  res.json = (body) => {
    settled = true;
    const statusCode = res.statusCode || 200;
    if (statusCode < 500) {
      IdempotencyRecord.updateOne(
        { key, userId, route },
        { $set: { status: 'completed', statusCode, responseBody: body } }
      ).catch((updateErr) => {
        console.warn('[Idempotency] Failed to save response:', updateErr.message);
      });
    } else {
      IdempotencyRecord.deleteOne({ key, userId, route }).catch(() => {});
    }
    return originalJson(body);
  };

  res.on('close', () => {
    if (!settled && !res.writableEnded) {
      IdempotencyRecord.deleteOne({ key, userId, route, status: 'in_progress' }).catch(() => {});
    }
  });

  return next();
};

module.exports = { idempotencyGuard };
