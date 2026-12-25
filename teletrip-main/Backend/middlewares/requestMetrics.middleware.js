const crypto = require('crypto');

const MAX_SAMPLES = 500;
const samples = [];
let slowRequests = 0;

const percentile = (sorted, p) => {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx]);
};

const requestMetricsMiddleware = (req, res, next) => {
  const incomingId = req.headers['x-request-id'];
  req.id = (typeof incomingId === 'string' && incomingId.trim()) ? incomingId.trim().slice(0, 128) : crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);

  const startNs = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    if (samples.length >= MAX_SAMPLES) {
      samples.shift();
    }
    samples.push(durationMs);

    if (durationMs > 2000) {
      slowRequests += 1;
      console.warn(JSON.stringify({
        level: 'warn',
        event: 'slow_request',
        requestId: req.id,
        method: req.method,
        path: req.originalUrl?.split('?')[0] || req.path,
        statusCode: res.statusCode,
        durationMs: Math.round(durationMs),
        timestamp: new Date().toISOString()
      }));
    }
  });

  next();
};

const getLatencyStats = () => {
  if (!samples.length) {
    return { sampleCount: 0, avgMs: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, slowRequests };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    sampleCount: sorted.length,
    avgMs: Math.round(sum / sorted.length),
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    slowRequests
  };
};

module.exports = { requestMetricsMiddleware, getLatencyStats };
