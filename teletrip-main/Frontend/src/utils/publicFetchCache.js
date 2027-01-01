const responseCache = new Map();
const inFlightRequests = new Map();

/**
 * Lightweight in-memory GET JSON cache with concurrent request deduplication.
 * Prevents duplicate network calls from React StrictMode double-mounts or
 * rapid route switches. Only caches successful (res.ok) JSON responses.
 */
export function cachedFetchJson(url, ttlMs = 60000) {
  const now = Date.now();
  const cached = responseCache.get(url);
  if (cached && now < cached.expiresAt) {
    return Promise.resolve(cached.data);
  }

  const inFlight = inFlightRequests.get(url);
  if (inFlight) {
    return inFlight;
  }

  const promise = fetch(url)
    .then(async (res) => {
      if (!res.ok) return null;
      const json = await res.json();
      responseCache.set(url, { data: json, expiresAt: Date.now() + ttlMs });
      return json;
    })
    .finally(() => {
      inFlightRequests.delete(url);
    });

  inFlightRequests.set(url, promise);
  return promise;
}
