const Redis = require('ioredis');

let redisClient = null;
let redisReady = false;
let initAttempted = false;
const redisStats = { hits: 0, misses: 0, sets: 0, errors: 0 };

function normalizeRedisUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let cleaned = raw.trim().replace(/^["']+|["']+$/g, '');
  if (!cleaned) return null;

  // Handle accidental copy-paste of full `redis-cli --tls -u rediss://...` command
  const urlMatch = cleaned.match(/rediss?:\/\/[^\s"']+/i);
  if (urlMatch) {
    cleaned = urlMatch[0];
  }
  return cleaned;
}

function getRedisClient() {
  const normalizedUrl = normalizeRedisUrl(process.env.REDIS_URL);
  if (!normalizedUrl) {
    return null;
  }

  if (initAttempted) {
    return redisClient;
  }
  initAttempted = true;

  try {
    const isTls =
      normalizedUrl.toLowerCase().startsWith('rediss://') ||
      /\.upstash\.io\b/i.test(normalizedUrl);

    redisClient = new Redis(normalizedUrl, {
      family: 4,
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
      connectTimeout: 8000,
      ...(isTls ? { tls: { rejectUnauthorized: false } } : {})
    });

    redisClient.on('ready', () => {
      redisReady = true;
      console.log('[Redis] Connected and ready');
    });

    redisClient.on('close', () => {
      redisReady = false;
    });

    redisClient.on('error', (err) => {
      redisReady = false;
      console.warn('[Redis] Warning:', err.message);
    });
  } catch (err) {
    console.warn('[Redis] Initialization skipped:', err.message);
    redisClient = null;
    redisReady = false;
  }

  return redisClient;
}

function isRedisReady() {
  return Boolean(redisClient && redisReady);
}

async function redisGetJson(key) {
  const client = getRedisClient();
  if (!client || !redisReady) return null;
  try {
    const raw = await client.get(key);
    if (raw) {
      redisStats.hits += 1;
      return JSON.parse(raw);
    }
    redisStats.misses += 1;
    return null;
  } catch {
    redisStats.errors += 1;
    return null;
  }
}

async function redisSetJson(key, value, ttlSeconds = 120, maxBytes = 4 * 1024 * 1024) {
  const client = getRedisClient();
  if (!client || !redisReady) return false;
  try {
    const payload = JSON.stringify(value);
    if (Buffer.byteLength(payload, 'utf8') > maxBytes) {
      return false;
    }
    await client.set(key, payload, 'EX', Math.max(1, Number(ttlSeconds) || 120));
    redisStats.sets += 1;
    return true;
  } catch {
    redisStats.errors += 1;
    return false;
  }
}

async function redisDel(key) {
  const client = getRedisClient();
  if (!client || !redisReady) return false;
  try {
    await client.del(key);
    return true;
  } catch {
    return false;
  }
}

function getRedisStats() {
  const totalLookups = redisStats.hits + redisStats.misses;
  return {
    ...redisStats,
    hitRatePct: totalLookups > 0 ? Math.round((redisStats.hits / totalLookups) * 100) : null,
  };
}

module.exports = {
  getRedisClient,
  isRedisReady,
  redisGetJson,
  redisSetJson,
  redisDel,
  getRedisStats
};
