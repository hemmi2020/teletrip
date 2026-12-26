const Redis = require('ioredis');

let redisClient = null;
let redisReady = false;
let initAttempted = false;

function getRedisClient() {
  const url = process.env.REDIS_URL;
  if (!url || !String(url).trim()) {
    return null;
  }

  if (initAttempted) {
    return redisClient;
  }
  initAttempted = true;

  try {
    const trimmedUrl = String(url).trim();
    const isTls = trimmedUrl.startsWith('rediss://');

    redisClient = new Redis(trimmedUrl, {
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
      connectTimeout: 5000,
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
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function redisSetJson(key, value, ttlSeconds = 120) {
  const client = getRedisClient();
  if (!client || !redisReady) return false;
  try {
    await client.set(key, JSON.stringify(value), 'EX', Math.max(1, Number(ttlSeconds) || 120));
    return true;
  } catch {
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

module.exports = {
  getRedisClient,
  isRedisReady,
  redisGetJson,
  redisSetJson,
  redisDel
};
