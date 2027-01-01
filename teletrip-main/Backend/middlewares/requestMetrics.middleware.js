const crypto = require('crypto');
const { monitorEventLoopDelay } = require('perf_hooks');

const MAX_SAMPLES = 500;
const WINDOW_MS = 5 * 60 * 1000; // Rolling 5-minute window for req/min & error rate
const MAX_RECENT_EVENTS = 5000;

const samples = [];
const recentEvents = []; // { ts, status, isSearch }
let slowRequests = 0;
let totalRequests = 0;

// Lightweight CPU % & Event-Loop Lag sampler (0 DB load, .unref() so it never blocks exit)
let lastCpuUsage = process.cpuUsage();
let lastCpuTs = process.hrtime.bigint();
let latestCpuPercent = 0;
let loopMonitor = null;

try {
  loopMonitor = monitorEventLoopDelay({ resolution: 20 });
  loopMonitor.enable();
} catch {
  loopMonitor = null;
}

const cpuTimer = setInterval(() => {
  const nowNs = process.hrtime.bigint();
  const elapsedUs = Number(nowNs - lastCpuTs) / 1000;
  const diff = process.cpuUsage(lastCpuUsage);
  lastCpuUsage = process.cpuUsage();
  lastCpuTs = nowNs;
  if (elapsedUs > 0) {
    const cpuUs = diff.user + diff.system;
    latestCpuPercent = Math.min(100, Math.max(0, Math.round((cpuUs / elapsedUs) * 100)));
  }
}, 5000);
if (typeof cpuTimer.unref === 'function') cpuTimer.unref();

const percentile = (sorted, p) => {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx]);
};

const pruneRecentEvents = (now) => {
  const cutoff = now - WINDOW_MS;
  while (recentEvents.length > 0 && recentEvents[0].ts < cutoff) {
    recentEvents.shift();
  }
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

    const now = Date.now();
    const cleanPath = req.originalUrl?.split('?')[0] || req.path || '';
    const isSearch = /\/(hotels|transfers|activities)\/search/i.test(cleanPath);
    totalRequests += 1;
    recentEvents.push({ ts: now, status: res.statusCode, isSearch });
    if (recentEvents.length > MAX_RECENT_EVENTS) {
      recentEvents.shift();
    }
    pruneRecentEvents(now);

    if (durationMs > 2000) {
      slowRequests += 1;
      console.warn(JSON.stringify({
        service: 'telitrip-api',
        level: 'warn',
        event: 'slow_request',
        requestId: req.id,
        method: req.method,
        path: cleanPath,
        statusCode: res.statusCode,
        durationMs: Math.round(durationMs),
        userId: req.user?._id || req.user?.id || undefined,
        userRole: req.user?.role || undefined,
        timestamp: new Date().toISOString()
      }));
    } else if (
      (process.env.NODE_ENV === 'production' || process.env.ENABLE_ACCESS_LOGS === 'true') &&
      req.method !== 'OPTIONS' &&
      cleanPath !== '/health'
    ) {
      console.log(JSON.stringify({
        service: 'telitrip-api',
        level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
        event: 'http_request',
        requestId: req.id,
        method: req.method,
        path: cleanPath,
        statusCode: res.statusCode,
        durationMs: Math.round(durationMs),
        userId: req.user?._id || req.user?.id || undefined,
        userRole: req.user?.role || undefined,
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

const getRuntimeMetrics = () => {
  const now = Date.now();
  pruneRecentEvents(now);

  const windowMinutes = Math.max(1 / 60, Math.min(5, process.uptime() / 60));
  const recentCount = recentEvents.length;
  let error4xx = 0;
  let error5xx = 0;
  let searchRequests5m = 0;
  for (const ev of recentEvents) {
    if (ev.status >= 500) error5xx += 1;
    else if (ev.status >= 400) error4xx += 1;
    if (ev.isSearch) searchRequests5m += 1;
  }

  const eventLoopLagMs = loopMonitor
    ? Math.max(0, Math.round((loopMonitor.percentile(95) || 0) / 1e6))
    : 0;

  return {
    cpuPercent: latestCpuPercent,
    eventLoopLagMs,
    requestsPerMin: Math.round((recentCount / windowMinutes) * 10) / 10,
    requests5m: recentCount,
    searchRequests5m,
    totalRequests,
    error4xx5m: error4xx,
    error5xx5m: error5xx,
    error5xxRatePct: recentCount > 0 ? Math.round((error5xx / recentCount) * 1000) / 10 : 0,
  };
};

module.exports = { requestMetricsMiddleware, getLatencyStats, getRuntimeMetrics };
