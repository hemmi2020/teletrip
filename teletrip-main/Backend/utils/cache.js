// Simple bounded LRU in-memory cache for activity details
const cache = new Map();
const CACHE_TTL = 3600000; // 1 hour
const MAX_CACHE_SIZE = 500;

const cacheMiddleware = (req, res, next) => {
  const key = `${req.method}:${req.originalUrl}`;
  const cached = cache.get(key);

  if (cached) {
    if (Date.now() - cached.timestamp < CACHE_TTL) {
      // Refresh LRU position
      cache.delete(key);
      cache.set(key, cached);
      res.set('Cache-Control', 'public, max-age=3600');
      return res.json(cached.data);
    }
    cache.delete(key);
  }

  const originalJson = res.json.bind(res);
  res.json = (data) => {
    if (res.statusCode >= 200 && res.statusCode < 300 && data?.success !== false && !data?.partial) {
      const now = Date.now();
      if (cache.size >= MAX_CACHE_SIZE) {
        for (const [k, v] of cache.entries()) {
          if (now - v.timestamp >= CACHE_TTL) {
            cache.delete(k);
          }
        }
        while (cache.size >= MAX_CACHE_SIZE) {
          const oldestKey = cache.keys().next().value;
          if (oldestKey === undefined) break;
          cache.delete(oldestKey);
        }
      }
      cache.delete(key);
      cache.set(key, { data, timestamp: now });
    }
    return originalJson(data);
  };

  next();
};

module.exports = {
  cacheMiddleware,
  clearCache: () => cache.clear(),
  getCacheSize: () => cache.size
};
