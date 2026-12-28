const FALLBACK_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320"><rect width="480" height="320" fill="#f1f5f9"/><g fill="none" stroke="#cbd5e1" stroke-width="2"><rect x="195" y="120" width="90" height="80" rx="8"/><circle cx="222" cy="146" r="8"/><path d="M202 188l26-26 18 18 14-14 18 22"/></g></svg>'
  );

const HOTELBEDS_GIATA_RE = /^(https?:\/\/photos\.hotelbeds\.com\/giata\/)(?:original|bigger|xl|medium|small)?\/?(.+)$/i;

const VARIANT_PREFIX = {
  thumb: 'medium/',
  card: 'bigger/',
  modal: 'bigger/',
  hero: 'xl/',
};

const VARIANT_WIDTH = {
  thumb: 360,
  card: 800,
  modal: 1024,
  hero: 1280,
};

const ALLOWED_CF_HOST_RE = /^https?:\/\/(?:photos\.hotelbeds\.com|(?:www\.)?telitrip\.com)\//i;

function shouldUseCloudflareTransform(url) {
  if (import.meta.env.VITE_CF_IMAGE_TRANSFORM === 'false') return false;
  if (!ALLOWED_CF_HOST_RE.test(url) || url.includes('/cdn-cgi/image/')) return false;
  if (import.meta.env.VITE_CF_IMAGE_TRANSFORM === 'true') return true;
  if (typeof window !== 'undefined' && /^(www\.)?telitrip\.com$/i.test(window.location.hostname)) {
    return true;
  }
  return false;
}

/**
 * Right-size Hotelbeds GIATA URLs by display context and automatically route
 * allowlisted origins through Cloudflare Image Transformations (AVIF/WebP)
 * on telitrip.com (or whenever VITE_CF_IMAGE_TRANSFORM=true).
 */
export function optimizeHotelImage(rawUrl, variant = 'card') {
  if (!rawUrl || typeof rawUrl !== 'string') return '';

  let url = rawUrl.trim();
  const match = url.match(HOTELBEDS_GIATA_RE);
  if (match) {
    const prefix = VARIANT_PREFIX[variant] !== undefined ? VARIANT_PREFIX[variant] : 'medium/';
    url = `${match[1]}${prefix}${match[2]}`;
  }

  if (shouldUseCloudflareTransform(url)) {
    const width = VARIANT_WIDTH[variant] || 800;
    return `/cdn-cgi/image/width=${width},quality=82,format=auto/${url}`;
  }

  return url;
}

/**
 * Safe image fallback chain for search cards:
 * /giata/bigger/ -> /giata/ -> /giata/medium/ -> neutral inline SVG
 * (Never requests multi-MB /giata/original/ on search cards.)
 */
export function handleHotelImageError(e) {
  const img = e?.currentTarget || e?.target;
  if (!img) return;

  const step = Number(img.dataset.fbStep || '0');
  const src = img.currentSrc || img.src || '';

  // If Cloudflare transform failed, strip wrapper first
  if (src.includes('/cdn-cgi/image/') && step === 0) {
    const idx = src.indexOf('http', 8);
    if (idx > 0) {
      img.dataset.fbStep = '1';
      img.src = src.slice(idx);
      return;
    }
  }

  const match = src.match(HOTELBEDS_GIATA_RE);
  if (match) {
    if (step < 2 && (src.includes('/giata/bigger/') || src.includes('/giata/xl/'))) {
      img.dataset.fbStep = '2';
      img.src = `${match[1]}${match[2]}`;
      return;
    }
    if (step < 3 && !src.includes('/giata/medium/')) {
      img.dataset.fbStep = '3';
      img.src = `${match[1]}medium/${match[2]}`;
      return;
    }
  }

  if (step < 4) {
    img.dataset.fbStep = '4';
    img.onerror = null;
    img.src = FALLBACK_SVG;
  }
}
