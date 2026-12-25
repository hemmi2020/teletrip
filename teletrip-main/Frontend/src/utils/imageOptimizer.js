const FALLBACK_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320"><rect width="480" height="320" fill="#f1f5f9"/><g fill="none" stroke="#cbd5e1" stroke-width="2"><rect x="195" y="120" width="90" height="80" rx="8"/><circle cx="222" cy="146" r="8"/><path d="M202 188l26-26 18 18 14-14 18 22"/></g></svg>'
  );

const HOTELBEDS_GIATA_RE = /^(https?:\/\/photos\.hotelbeds\.com\/giata\/)(?:original|bigger|xl|medium|small)?\/?(.+)$/i;

const VARIANT_PREFIX = {
  thumb: '',
  card: 'medium/',
  modal: 'bigger/',
  hero: 'bigger/',
};

const VARIANT_WIDTH = {
  thumb: 320,
  card: 520,
  modal: 960,
  hero: 1200,
};

/**
 * Right-size Hotelbeds GIATA URLs by display context and optionally route through
 * Cloudflare Image Transformations when VITE_CF_IMAGE_TRANSFORM=true.
 */
export function optimizeHotelImage(rawUrl, variant = 'card') {
  if (!rawUrl || typeof rawUrl !== 'string') return '';

  let url = rawUrl.trim();
  const match = url.match(HOTELBEDS_GIATA_RE);
  if (match) {
    const prefix = VARIANT_PREFIX[variant] !== undefined ? VARIANT_PREFIX[variant] : 'medium/';
    url = `${match[1]}${prefix}${match[2]}`;
  }

  if (
    import.meta.env.VITE_CF_IMAGE_TRANSFORM === 'true' &&
    /^https?:\/\//i.test(url) &&
    !url.includes('/cdn-cgi/image/')
  ) {
    const width = VARIANT_WIDTH[variant] || 520;
    return `/cdn-cgi/image/width=${width},quality=80,format=auto/${url}`;
  }

  return url;
}

/**
 * Safe image fallback chain for search cards:
 * /giata/medium/ -> /giata/ -> /giata/bigger/ -> neutral inline SVG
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
    if (step < 2 && src.includes('/giata/medium/')) {
      img.dataset.fbStep = '2';
      img.src = `${match[1]}${match[2]}`;
      return;
    }
    if (step < 3 && !src.includes('/giata/bigger/')) {
      img.dataset.fbStep = '3';
      img.src = `${match[1]}bigger/${match[2]}`;
      return;
    }
  }

  if (step < 4) {
    img.dataset.fbStep = '4';
    img.onerror = null;
    img.src = FALLBACK_SVG;
  }
}
