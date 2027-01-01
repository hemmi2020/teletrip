import React from 'react';
import { Link } from 'react-router-dom';
import { Mail, Phone, MapPin } from 'lucide-react';
import logo from '../images/Telitrip-Logo.png';
import { useSiteSettings, resolveAssetUrl } from '../context/SiteSettingsContext';

const Footer = () => {
  const { siteSettings } = useSiteSettings();
  const general = siteSettings?.general || {};
  const branding = siteSettings?.branding || {};
  const theme = siteSettings?.theme || {};
  const footerColumns = (siteSettings?.menus?.footerColumns || []).filter((c) => c && c.title);
  const allMobileLinks = footerColumns.flatMap((c) => (c.links || []).filter((l) => l && l.visible !== false));

  const lightLogo = branding.footerLogoLightUrl
    ? resolveAssetUrl(branding.footerLogoLightUrl)
    : branding.headerLogoUrl
    ? resolveAssetUrl(branding.headerLogoUrl)
    : logo;
  const darkLogo = branding.footerLogoDarkUrl
    ? resolveAssetUrl(branding.footerLogoDarkUrl)
    : lightLogo;
  const useInvert = !branding.footerLogoDarkUrl;

  const supportEmail = general.supportEmail || 'support@telitrip.com';
  const supportPhone = general.supportPhone || '+92 300 1234567';
  const supportPhoneHref = `tel:${supportPhone.replace(/[^+\d]/g, '')}`;
  const address = general.address || 'Islamabad, Pakistan';
  const tagline = general.tagline || 'Compare hotels, activities and transfers across the globe. Best rates, guaranteed.';
  const copyrightText = general.copyrightText || 'TELITRIP';
  const social = general.socialLinks || {};

  return (
    <footer className="relative overflow-hidden" style={{ backgroundColor: theme.footerBg || '#f9fafb', color: theme.footerText || '#374151' }}>
      {/* ── Mobile Footer — dark, minimal, centered ── */}
      <div className="md:hidden relative overflow-hidden" style={{ background: '#0f172a' }}>
        <div className="relative px-6 pt-8 pb-10 text-center">
          {/* Logo */}
          <Link to="/home" className="inline-block mb-3">
            <img
              src={darkLogo}
              alt={general.siteName || 'Telitrip'}
              className={`h-14 w-auto mx-auto ${useInvert ? 'brightness-0 invert opacity-80' : ''}`}
            />
          </Link>
          <p className="text-white/30 text-[11px] mb-7 max-w-[240px] mx-auto leading-relaxed">
            {tagline}
          </p>

          {/* Links — single row, dot-separated */}
          <div className="flex items-center justify-center flex-wrap gap-x-1.5 gap-y-1 mb-6">
            {allMobileLinks.map((link, i, arr) => (
              <span key={link.id || i} className="flex items-center">
                <Link to={link.url || link.href || '/'} className="text-white/40 text-[11px] hover:text-white/70 transition-colors">{link.label || link.text}</Link>
                {i < arr.length - 1 && <span className="text-white/15 mx-1.5">·</span>}
              </span>
            ))}
          </div>

          {/* Contact + Social — single row */}
          <div className="flex items-center justify-center gap-4 mb-7">
            <a href={`mailto:${supportEmail}`} className="text-white/35 hover:text-white/60 transition-colors" style={{ minHeight: 'unset' }}>
              <Mail className="w-4 h-4" style={{ strokeWidth: 1.5 }} />
            </a>
            <a href={supportPhoneHref} className="text-white/35 hover:text-white/60 transition-colors" style={{ minHeight: 'unset' }}>
              <Phone className="w-4 h-4" style={{ strokeWidth: 1.5 }} />
            </a>
            {social.facebook && (
              <a href={social.facebook} target="_blank" rel="noreferrer" className="text-white/35 hover:text-white/60 transition-colors" style={{ minHeight: 'unset' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M18 2h-3a5 5 0 00-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 011-1h3z" /></svg>
              </a>
            )}
            {social.instagram && (
              <a href={social.instagram} target="_blank" rel="noreferrer" className="text-white/35 hover:text-white/60 transition-colors" style={{ minHeight: 'unset' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="2" width="20" height="20" rx="5" ry="5" /><circle cx="12" cy="12" r="5" /><circle cx="17.5" cy="6.5" r="1.5" fill="currentColor" stroke="none" /></svg>
              </a>
            )}
          </div>

          {/* Copyright — subtle */}
          <div className="pt-5 border-t border-white/[0.06]">
            <p className="text-white/20 text-[10px]">
              &copy; {new Date().getFullYear()} {copyrightText}
            </p>
          </div>
        </div>
      </div>

      {/* Desktop Footer */}
      <div className="hidden md:block max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-8 relative">
        {/* Main grid */}
        <div className={`grid grid-cols-1 sm:grid-cols-2 ${footerColumns.length >= 3 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'} gap-10 lg:gap-8 mb-14`}>

          {/* Brand */}
          <div className="sm:col-span-2 lg:col-span-1">
            <Link to="/home" className="inline-block mb-5">
              <img src={lightLogo} alt={general.siteName || 'Telitrip'} className="h-12 w-auto object-contain" />
            </Link>
            <p className="text-gray-500 text-sm leading-relaxed mb-5 max-w-xs">
              {tagline}
            </p>
            <div className="flex items-center gap-3">
              {social.facebook && (
                <a href={social.facebook} target="_blank" rel="noreferrer" className="w-9 h-9 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-400 hover:text-blue-600 hover:border-blue-200 hover:shadow-sm transition-all duration-200" style={{ minHeight: 'unset' }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M18 2h-3a5 5 0 00-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 011-1h3z" />
                  </svg>
                </a>
              )}
              {social.instagram && (
                <a href={social.instagram} target="_blank" rel="noreferrer" className="w-9 h-9 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-400 hover:text-pink-500 hover:border-pink-200 hover:shadow-sm transition-all duration-200" style={{ minHeight: 'unset' }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                    <circle cx="12" cy="12" r="5" />
                    <circle cx="17.5" cy="6.5" r="1.5" fill="currentColor" stroke="none" />
                  </svg>
                </a>
              )}
            </div>
          </div>

          {/* Dynamic Footer Columns */}
          {footerColumns.map((col, cIdx) => (
            <div key={col.id || cIdx}>
              <h4 className="text-gray-900 font-semibold text-sm mb-4" style={{ letterSpacing: '-0.01em' }}>{col.title}</h4>
              <ul className="space-y-2.5">
                {(col.links || []).filter((l) => l && l.visible !== false).map((link, i) => (
                  <li key={link.id || i}>
                    {/^https?:\/\//i.test(link.url) ? (
                      <a href={link.url} target={link.openInNewTab ? '_blank' : undefined} rel={link.openInNewTab ? 'noreferrer' : undefined} className="text-gray-500 hover:text-blue-600 text-sm transition-colors duration-200">
                        {link.label}
                      </a>
                    ) : (
                      <Link to={link.url || '/'} className="text-gray-500 hover:text-blue-600 text-sm transition-colors duration-200">
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}

          {/* Contact */}
          <div>
            <h4 className="text-gray-900 font-semibold text-sm mb-4" style={{ letterSpacing: '-0.01em' }}>Contact</h4>
            <div className="space-y-3">
              <a href={`mailto:${supportEmail}`} className="flex items-center gap-2.5 text-gray-500 hover:text-blue-600 text-sm transition-colors">
                <Mail className="w-4 h-4 flex-shrink-0" style={{ strokeWidth: 1.5 }} />
                {supportEmail}
              </a>
              <a href={supportPhoneHref} className="flex items-center gap-2.5 text-gray-500 hover:text-blue-600 text-sm transition-colors">
                <Phone className="w-4 h-4 flex-shrink-0" style={{ strokeWidth: 1.5 }} />
                {supportPhone}
              </a>
              <div className="flex items-start gap-2.5 text-gray-500 text-sm">
                <MapPin className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ strokeWidth: 1.5 }} />
                {address}
              </div>
            </div>
          </div>
        </div>

        {/* Divider */}
        <div className="w-full h-px bg-gray-200 mb-6" />

        {/* Copyright — pill style */}
        <div className="flex justify-center">
          <p className="inline-block px-6 py-2.5 text-[12px] text-gray-500 text-center sm:whitespace-nowrap" style={{ background: '#ffffff', borderRadius: 50, border: '1px solid rgba(0,0,0,0.06)', boxShadow: '0 1px 8px rgba(0,0,0,0.04)' }}>
            &copy; {new Date().getFullYear()} <span className="text-gray-900 font-semibold">{copyrightText}</span> <span className="text-gray-300 mx-1">|</span> All rights reserved
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
