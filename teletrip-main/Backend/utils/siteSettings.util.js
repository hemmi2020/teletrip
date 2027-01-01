const SystemSettings = require('../models/systemsetting.model');
const { redisGetJson, redisSetJson, getRedisClient } = require('../config/redis.config');

const SITE_SETTINGS_KEY = 'site_settings';
const REDIS_KEY = 'settings:site';

const DEFAULT_SITE_SETTINGS = {
  general: {
    siteName: 'Telitrip',
    tagline: 'Compare hotels, activities and transfers across the globe. Best rates, guaranteed.',
    supportEmail: 'support@telitrip.com',
    supportPhone: '+92 300 1234567',
    address: 'Islamabad, Pakistan',
    copyrightText: 'TELITRIP',
    enableCurrencySwitcher: true,
    socialLinks: {
      facebook: '',
      instagram: '',
      twitter: '',
      linkedin: '',
      youtube: '',
      tiktok: '',
    },
  },
  branding: {
    headerLogoUrl: '',
    footerLogoLightUrl: '',
    footerLogoDarkUrl: '',
    voucherLogoUrl: '',
    faviconUrl: '',
    logoHeightPx: 44,
  },
  theme: {
    primaryColor: '#2563eb',
    secondaryColor: '#042770',
    accentColor: '#f59e0b',
    headerBg: '#ffffff',
    headerText: '#111827',
    footerBg: '#f9fafb',
    footerText: '#374151',
    headingFont: 'Plus Jakarta Sans',
    bodyFont: 'Inter',
  },
  menus: {
    headerNav: [
      { id: 'nav-about', label: 'About', url: '/about', openInNewTab: false, visible: true, placement: 'mobile' },
      { id: 'nav-faqs', label: 'FAQs', url: '/faqs', openInNewTab: false, visible: true, placement: 'mobile' },
      { id: 'nav-contact', label: 'Contact', url: '/contact', openInNewTab: false, visible: true, placement: 'mobile' },
    ],
    footerColumns: [
      {
        id: 'col-quick',
        title: 'Quick Links',
        links: [
          { id: 'f-home', label: 'Home', url: '/', openInNewTab: false, visible: true },
          { id: 'f-about', label: 'About Us', url: '/about', openInNewTab: false, visible: true },
          { id: 'f-contact', label: 'Contact', url: '/contact', openInNewTab: false, visible: true },
          { id: 'f-faqs', label: 'FAQs', url: '/faqs', openInNewTab: false, visible: true },
        ],
      },
      {
        id: 'col-legal',
        title: 'Legal',
        links: [
          { id: 'f-privacy', label: 'Privacy Policy', url: '/privacy-policy', openInNewTab: false, visible: true },
          { id: 'f-terms', label: 'Terms & Conditions', url: '/terms', openInNewTab: false, visible: true },
          { id: 'f-cancel', label: 'Cancellation Policy', url: '/cancellation-policy', openInNewTab: false, visible: true },
        ],
      },
    ],
  },
  seo: {
    defaultTitle: 'Telitrip — Travel Smarter',
    titleTemplate: '%s | Telitrip',
    defaultDescription: 'Compare 250,000+ hotels, activities, and private transfers worldwide with instant confirmation and transparent PKR rates.',
    defaultOgImage: '',
    robotsAllowIndex: true,
  },
  tracking: {
    ga4MeasurementId: '',
    gtmContainerId: '',
    metaPixelId: '',
    tiktokPixelId: '',
    googleSiteVerification: '',
  },
  maintenance: {
    enabled: false,
    title: 'We will be right back',
    message: 'Telitrip is undergoing scheduled maintenance to improve your booking experience.',
    expectedBackText: '',
  },
};

function mergeSection(def, incoming) {
  if (!incoming || typeof incoming !== 'object') return { ...def };
  return { ...def, ...incoming };
}

function normalizeSiteSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const general = mergeSection(DEFAULT_SITE_SETTINGS.general, src.general);
  general.socialLinks = mergeSection(DEFAULT_SITE_SETTINGS.general.socialLinks, src.general?.socialLinks);
  general.enableCurrencySwitcher = general.enableCurrencySwitcher !== false;

  const branding = mergeSection(DEFAULT_SITE_SETTINGS.branding, src.branding);
  const logoHeight = Number(branding.logoHeightPx);
  branding.logoHeightPx = Number.isFinite(logoHeight) ? Math.max(24, Math.min(80, logoHeight)) : 44;

  const theme = mergeSection(DEFAULT_SITE_SETTINGS.theme, src.theme);
  const seo = mergeSection(DEFAULT_SITE_SETTINGS.seo, src.seo);
  seo.robotsAllowIndex = seo.robotsAllowIndex !== false;

  const tracking = mergeSection(DEFAULT_SITE_SETTINGS.tracking, src.tracking);
  const maintenance = mergeSection(DEFAULT_SITE_SETTINGS.maintenance, src.maintenance);
  maintenance.enabled = Boolean(maintenance.enabled);

  const headerNav = Array.isArray(src.menus?.headerNav)
    ? src.menus.headerNav
        .filter((i) => i && typeof i.label === 'string' && typeof i.url === 'string')
        .map((i, idx) => ({
          id: i.id || `nav-${idx}`,
          label: i.label.trim(),
          url: i.url.trim(),
          openInNewTab: Boolean(i.openInNewTab),
          visible: i.visible !== false,
          placement: ['desktop', 'mobile', 'both'].includes(i.placement) ? i.placement : 'both',
        }))
    : DEFAULT_SITE_SETTINGS.menus.headerNav;

  const footerColumns = Array.isArray(src.menus?.footerColumns)
    ? src.menus.footerColumns
        .filter((c) => c && typeof c.title === 'string')
        .slice(0, 4)
        .map((c, cIdx) => ({
          id: c.id || `col-${cIdx}`,
          title: c.title.trim(),
          links: Array.isArray(c.links)
            ? c.links
                .filter((l) => l && typeof l.label === 'string' && typeof l.url === 'string')
                .map((l, lIdx) => ({
                  id: l.id || `f-${cIdx}-${lIdx}`,
                  label: l.label.trim(),
                  url: l.url.trim(),
                  openInNewTab: Boolean(l.openInNewTab),
                  visible: l.visible !== false,
                }))
            : [],
        }))
    : DEFAULT_SITE_SETTINGS.menus.footerColumns;

  return {
    general,
    branding,
    theme,
    menus: { headerNav, footerColumns },
    seo,
    tracking,
    maintenance,
  };
}

async function getSiteSettings() {
  try {
    const cached = await redisGetJson(REDIS_KEY);
    if (cached && typeof cached === 'object') {
      return normalizeSiteSettings(cached);
    }
    const doc = await SystemSettings.findOne({ key: SITE_SETTINGS_KEY }).lean();
    const normalized = normalizeSiteSettings(doc?.value);
    await redisSetJson(REDIS_KEY, normalized, 120);
    return normalized;
  } catch (err) {
    console.warn('[SiteSettings] Failed to load from DB, using defaults:', err.message);
    return normalizeSiteSettings(null);
  }
}

async function saveSiteSettings(payload, adminId = null) {
  const existing = await SystemSettings.findOne({ key: SITE_SETTINGS_KEY }).lean();
  const prev = normalizeSiteSettings(existing?.value);
  const mergedInput = {
    general: {
      ...prev.general,
      ...(payload?.general || {}),
      socialLinks: {
        ...prev.general.socialLinks,
        ...(payload?.general?.socialLinks || {}),
      },
    },
    branding: { ...prev.branding, ...(payload?.branding || {}) },
    theme: { ...prev.theme, ...(payload?.theme || {}) },
    menus: {
      headerNav: Array.isArray(payload?.menus?.headerNav) ? payload.menus.headerNav : prev.menus.headerNav,
      footerColumns: Array.isArray(payload?.menus?.footerColumns) ? payload.menus.footerColumns : prev.menus.footerColumns,
    },
    seo: { ...prev.seo, ...(payload?.seo || {}) },
    tracking: { ...prev.tracking, ...(payload?.tracking || {}) },
    maintenance: { ...prev.maintenance, ...(payload?.maintenance || {}) },
  };
  const normalized = normalizeSiteSettings(mergedInput);

  await SystemSettings.findOneAndUpdate(
    { key: SITE_SETTINGS_KEY },
    {
      $set: {
        value: normalized,
        category: 'general',
        description: 'Global site settings, branding, theme, menus, SEO, tracking & maintenance mode',
        isActive: true,
        ...(adminId ? { lastModifiedBy: adminId } : {}),
      },
    },
    { upsert: true, new: true }
  );

  try {
    const client = getRedisClient();
    if (client) await client.del(REDIS_KEY);
  } catch (_) {
    // ignore redis delete error
  }
  await redisSetJson(REDIS_KEY, normalized, 120);
  return normalized;
}

module.exports = {
  SITE_SETTINGS_KEY,
  DEFAULT_SITE_SETTINGS,
  normalizeSiteSettings,
  getSiteSettings,
  saveSiteSettings,
};
