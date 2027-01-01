import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { getApiBaseUrl } from '../utils/apiConfig';
import { cachedFetchJson } from '../utils/publicFetchCache';

export const DEFAULT_SITE_SETTINGS = {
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

const SiteSettingsContext = createContext({
  siteSettings: DEFAULT_SITE_SETTINGS,
  loading: false,
  refreshSiteSettings: () => {},
});

function resolveAssetUrl(url) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url) || url.startsWith('data:')) return url;
  return `${getApiBaseUrl()}${url.startsWith('/') ? '' : '/'}${url}`;
}

function applyThemeAndFonts(theme) {
  if (typeof document === 'undefined' || !theme) return;
  const root = document.documentElement.style;
  root.setProperty('--tt-primary', theme.primaryColor || '#2563eb');
  root.setProperty('--tt-secondary', theme.secondaryColor || '#042770');
  root.setProperty('--tt-accent', theme.accentColor || '#f59e0b');
  root.setProperty('--tt-header-bg', theme.headerBg || '#ffffff');
  root.setProperty('--tt-header-text', theme.headerText || '#111827');
  root.setProperty('--tt-footer-bg', theme.footerBg || '#f9fafb');
  root.setProperty('--tt-footer-text', theme.footerText || '#374151');

  const headingFont = (theme.headingFont || 'Plus Jakarta Sans').trim();
  const bodyFont = (theme.bodyFont || 'Inter').trim();
  root.setProperty('--tt-font-heading', `'${headingFont}', system-ui, sans-serif`);
  root.setProperty('--tt-font-body', `'${bodyFont}', system-ui, sans-serif`);

  const fontFamilies = Array.from(new Set([headingFont, bodyFont])).filter(
    (f) => f && !['system-ui', 'Arial', 'Georgia'].includes(f)
  );
  if (fontFamilies.length > 0) {
    const query = fontFamilies
      .map((f) => `family=${encodeURIComponent(f)}:wght@400;500;600;700;800`)
      .join('&');
    const href = `https://fonts.googleapis.com/css2?${query}&display=swap`;
    let link = document.getElementById('tt-google-fonts');
    if (!link) {
      link = document.createElement('link');
      link.id = 'tt-google-fonts';
      link.rel = 'stylesheet';
      document.head.appendChild(link);
    }
    if (link.href !== href) link.href = href;
  }

  let styleTag = document.getElementById('tt-cms-theme');
  if (!styleTag) {
    styleTag = document.createElement('style');
    styleTag.id = 'tt-cms-theme';
    document.head.appendChild(styleTag);
  }
  styleTag.textContent = `
    body { font-family: var(--tt-font-body); }
    h1, h2, h3, h4 { font-family: var(--tt-font-heading); }
  `;
}

function applyFavicon(faviconUrl) {
  if (typeof document === 'undefined' || !faviconUrl) return;
  const resolved = resolveAssetUrl(faviconUrl);
  let link = document.querySelector("link[rel~='icon']");
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  if (link.href !== resolved) link.href = resolved;
}

function injectTrackingScripts(tracking) {
  if (typeof document === 'undefined' || !tracking) return;

  // Google Search Console verification
  if (tracking.googleSiteVerification) {
    let meta = document.querySelector('meta[name="google-site-verification"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'google-site-verification';
      document.head.appendChild(meta);
    }
    meta.content = tracking.googleSiteVerification.trim();
  }

  // GA4
  const ga4Id = (tracking.ga4MeasurementId || '').trim();
  if (ga4Id && /^G-[A-Z0-9]+$/i.test(ga4Id) && !document.getElementById('tt-ga4-script')) {
    const s = document.createElement('script');
    s.id = 'tt-ga4-script';
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4Id)}`;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag() { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', ga4Id);
  }

  // GTM
  const gtmId = (tracking.gtmContainerId || '').trim();
  if (gtmId && /^GTM-[A-Z0-9]+$/i.test(gtmId) && !document.getElementById('tt-gtm-script')) {
    const s = document.createElement('script');
    s.id = 'tt-gtm-script';
    s.textContent = `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtmId}');`;
    document.head.appendChild(s);
  }

  // Meta Pixel
  const pixelId = (tracking.metaPixelId || '').trim();
  if (pixelId && /^\d+$/.test(pixelId) && !document.getElementById('tt-meta-pixel')) {
    const s = document.createElement('script');
    s.id = 'tt-meta-pixel';
    s.textContent = `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${pixelId}');fbq('track','PageView');`;
    document.head.appendChild(s);
  }
}

export const SiteSettingsProvider = ({ children }) => {
  const [siteSettings, setSiteSettings] = useState(DEFAULT_SITE_SETTINGS);
  const [loading, setLoading] = useState(true);

  const loadSettings = useCallback(async (force = false) => {
    try {
      const url = `${getApiBaseUrl()}/api/settings/site`;
      let json = null;
      if (force) {
        const res = await fetch(url);
        json = res.ok ? await res.json() : null;
      } else {
        json = await cachedFetchJson(url, 60000);
      }
      if (json?.success && json?.data) {
        setSiteSettings(json.data);
        applyThemeAndFonts(json.data.theme);
        applyFavicon(json.data.branding?.faviconUrl);
        injectTrackingScripts(json.data.tracking);
      }
    } catch (_) {
      // Fallback to defaults silently
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings(false);
    const onUpdated = (e) => {
      if (e?.detail) {
        setSiteSettings(e.detail);
        applyThemeAndFonts(e.detail.theme);
        applyFavicon(e.detail.branding?.faviconUrl);
        injectTrackingScripts(e.detail.tracking);
      } else {
        loadSettings(true);
      }
    };
    window.addEventListener('tt:site-settings-updated', onUpdated);
    return () => window.removeEventListener('tt:site-settings-updated', onUpdated);
  }, [loadSettings]);

  const isAdminRoute = typeof window !== 'undefined' && window.location.pathname.startsWith('/admin');
  const showMaintenance = Boolean(siteSettings?.maintenance?.enabled) && !isAdminRoute;

  return (
    <SiteSettingsContext.Provider value={{ siteSettings, loading, refreshSiteSettings: () => loadSettings(true) }}>
      {showMaintenance ? (
        <div className="min-h-screen flex items-center justify-center bg-slate-950 text-white px-6">
          <div className="max-w-lg w-full text-center space-y-5 p-8 rounded-3xl bg-white/5 border border-white/10">
            {siteSettings?.branding?.footerLogoDarkUrl || siteSettings?.branding?.headerLogoUrl ? (
              <img
                src={resolveAssetUrl(siteSettings.branding.footerLogoDarkUrl || siteSettings.branding.headerLogoUrl)}
                alt={siteSettings?.general?.siteName || 'Telitrip'}
                className="h-12 mx-auto object-contain"
              />
            ) : (
              <div className="text-2xl font-black tracking-tight">{siteSettings?.general?.siteName || 'Telitrip'}</div>
            )}
            <div className="inline-flex items-center px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-xs font-semibold uppercase tracking-wider">
              Scheduled Maintenance
            </div>
            <h1 className="text-3xl font-extrabold">{siteSettings?.maintenance?.title || 'We will be right back'}</h1>
            <p className="text-slate-300 text-sm leading-relaxed">
              {siteSettings?.maintenance?.message || 'We are performing scheduled updates. Please check back shortly.'}
            </p>
            {siteSettings?.maintenance?.expectedBackText && (
              <p className="text-xs text-slate-400">Expected return: {siteSettings.maintenance.expectedBackText}</p>
            )}
            {siteSettings?.general?.supportEmail && (
              <div className="pt-3 border-t border-white/10 text-xs text-slate-400">
                Urgent assistance? Contact{' '}
                <a href={`mailto:${siteSettings.general.supportEmail}`} className="text-blue-400 hover:underline">
                  {siteSettings.general.supportEmail}
                </a>
              </div>
            )}
          </div>
        </div>
      ) : (
        children
      )}
    </SiteSettingsContext.Provider>
  );
};

export function useSiteSettings() {
  return useContext(SiteSettingsContext);
}

export { resolveAssetUrl };
