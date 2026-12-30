const fs = require('fs');
const os = require('os');

const UNLIMITED_THRESHOLD_BYTES = 1024 * 1024 * 1024 * 1024; // 1 TB sentinel for unconfigured cgroup v1

let cachedInfo = null;

function readCgroupLimitBytes() {
  // cgroup v2 (modern Linux / Render)
  try {
    if (fs.existsSync('/sys/fs/cgroup/memory.max')) {
      const raw = fs.readFileSync('/sys/fs/cgroup/memory.max', 'utf8').trim();
      if (raw && raw !== 'max') {
        const bytes = Number(raw);
        if (Number.isFinite(bytes) && bytes > 0 && bytes < UNLIMITED_THRESHOLD_BYTES) {
          return { bytes, source: 'cgroup-v2' };
        }
      }
    }
  } catch {
    // ignore
  }

  // cgroup v1 fallback
  try {
    if (fs.existsSync('/sys/fs/cgroup/memory/memory.limit_in_bytes')) {
      const raw = fs.readFileSync('/sys/fs/cgroup/memory/memory.limit_in_bytes', 'utf8').trim();
      const bytes = Number(raw);
      if (Number.isFinite(bytes) && bytes > 0 && bytes < UNLIMITED_THRESHOLD_BYTES) {
        return { bytes, source: 'cgroup-v1' };
      }
    }
  } catch {
    // ignore
  }

  return null;
}

/**
 * Dynamically detects available container memory (Render / Docker / local OS)
 * and derives safe V8 heap and search caps automatically when compute plans change.
 */
function getContainerMemoryInfo() {
  if (cachedInfo) return cachedInfo;

  let limitMb = null;
  let source = 'os-totalmem';

  const envMb = Number(process.env.MEMORY_LIMIT_MB);
  if (Number.isFinite(envMb) && envMb >= 256) {
    limitMb = Math.round(envMb);
    source = 'env';
  } else {
    const cg = readCgroupLimitBytes();
    if (cg) {
      limitMb = Math.round(cg.bytes / (1024 * 1024));
      source = cg.source;
    } else {
      limitMb = Math.round(os.totalmem() / (1024 * 1024));
      source = 'os-totalmem';
    }
  }

  // Keep 25% (at least 128 MB) headroom for native buffers, TLS/mTLS, sharp, and OS overhead
  const recommendedHeapMb = Math.max(
    256,
    Math.min(4096, Math.min(Math.floor(limitMb * 0.75), limitMb - 128))
  );

  // Dynamically scale default Hotelbeds destination search cap with RAM tier
  const envMaxHotels = Number(process.env.HOTEL_SEARCH_MAX_HOTELS);
  const defaultMaxHotels =
    Number.isFinite(envMaxHotels) && envMaxHotels >= 20
      ? Math.round(envMaxHotels)
      : limitMb >= 3072
      ? 400
      : limitMb >= 1536
      ? 300
      : 150;

  cachedInfo = {
    limitMb,
    recommendedHeapMb,
    defaultMaxHotels,
    source,
  };
  return cachedInfo;
}

module.exports = { getContainerMemoryInfo };
