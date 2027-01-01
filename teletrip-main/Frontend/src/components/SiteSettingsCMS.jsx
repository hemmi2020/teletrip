import React, { useEffect, useState } from 'react';
import axios from 'axios';
import {
  Globe,
  Palette,
  Menu as MenuIcon,
  Search,
  Wrench,
  Save,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  ExternalLink,
  Loader2,
  Image as ImageIcon,
} from 'lucide-react';
import { getApiUrl, getApiBaseUrl } from '../utils/apiConfig';
import { DEFAULT_SITE_SETTINGS } from '../context/SiteSettingsContext';
import MediaLibraryModal from './MediaLibraryModal';

const FONT_OPTIONS = [
  'Inter',
  'Plus Jakarta Sans',
  'Poppins',
  'DM Sans',
  'Outfit',
  'Manrope',
  'Montserrat',
  'Playfair Display',
  'Roboto',
];

const SUB_TABS = [
  { id: 'general', label: 'General & Contact', icon: Globe },
  { id: 'brand', label: 'Brand & Theme', icon: Palette },
  { id: 'menus', label: 'Header & Footer Menus', icon: MenuIcon },
  { id: 'seo', label: 'SEO & Tracking', icon: Search },
  { id: 'maintenance', label: 'Maintenance Mode', icon: Wrench },
];

export default function SiteSettingsCMS({ showToast }) {
  const [subTab, setSubTab] = useState('general');
  const [settings, setSettings] = useState(DEFAULT_SITE_SETTINGS);
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [mediaCallback, setMediaCallback] = useState(null);
  const onOpenMediaPicker = (cb) => setMediaCallback(() => cb);

  const authHeaders = () => {
    const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  useEffect(() => {
    let mounted = true;
    Promise.all([
      axios.get(`${getApiUrl()}/admin/settings/site`, { headers: authHeaders() }),
      axios.get(`${getApiUrl()}/admin/pages`, { headers: authHeaders() }).catch(() => ({ data: { data: [] } })),
    ])
      .then(([siteRes, pagesRes]) => {
        if (!mounted) return;
        if (siteRes.data?.data) setSettings(siteRes.data.data);
        if (Array.isArray(pagesRes.data?.data)) setPages(pagesRes.data.data);
      })
      .catch(() => {
        if (mounted) showToast?.('Failed to load site settings', 'error');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await axios.put(`${getApiUrl()}/admin/settings/site`, settings, {
        headers: authHeaders(),
      });
      if (res.data?.success && res.data?.data) {
        setSettings(res.data.data);
        window.dispatchEvent(new CustomEvent('tt:site-settings-updated', { detail: res.data.data }));
        showToast?.('Site settings saved & applied live!', 'success');
      }
    } catch (err) {
      showToast?.(err.response?.data?.message || 'Failed to save site settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const updateSection = (section, patch) => {
    setSettings((prev) => ({
      ...prev,
      [section]: { ...(prev[section] || {}), ...patch },
    }));
  };

  const moveItem = (arr, index, dir) => {
    const next = [...arr];
    const target = index + dir;
    if (target < 0 || target >= next.length) return next;
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  };

  const addHeaderLink = (label = 'New Link', url = '/') => {
    updateSection('menus', {
      headerNav: [
        ...(settings.menus?.headerNav || []),
        { id: `nav-${Date.now()}`, label, url, openInNewTab: false, visible: true, placement: 'both' },
      ],
    });
  };

  const addFooterColumn = () => {
    if ((settings.menus?.footerColumns || []).length >= 4) return;
    updateSection('menus', {
      footerColumns: [
        ...(settings.menus?.footerColumns || []),
        { id: `col-${Date.now()}`, title: 'New Column', links: [] },
      ],
    });
  };

  const renderUrlInput = (label, value, onChange, placeholder = 'https://...') => (
    <div>
      <label className="block text-xs font-semibold text-slate-700 mb-1">{label}</label>
      <div className="flex gap-2">
        <input
          type="text"
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none"
        />
        {onOpenMediaPicker && (
          <button
            type="button"
            onClick={() => onOpenMediaPicker((pickedUrl) => onChange(pickedUrl))}
            className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center gap-1 cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            Media
          </button>
        )}
      </div>
    </div>
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-500 gap-2 text-sm">
        <Loader2 className="w-4 h-4 animate-spin" /> Loading Site Settings…
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">Site Branding, Theme & Navigation</h3>
          <p className="text-xs text-slate-500">
            Dynamically control colors, fonts, logos, favicon, header/footer menus, SEO, tracking & maintenance mode.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-60 cursor-pointer shadow-sm"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Save & Publish
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {SUB_TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer border ${
              subTab === id
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* GENERAL & CONTACT */}
      {subTab === 'general' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Site Name</label>
              <input
                value={settings.general.siteName}
                onChange={(e) => updateSection('general', { siteName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Copyright Label</label>
              <input
                value={settings.general.copyrightText}
                onChange={(e) => updateSection('general', { copyrightText: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Footer Tagline</label>
              <textarea
                rows={2}
                value={settings.general.tagline}
                onChange={(e) => updateSection('general', { tagline: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Support Email</label>
              <input
                value={settings.general.supportEmail}
                onChange={(e) => updateSection('general', { supportEmail: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Support Phone</label>
              <input
                value={settings.general.supportPhone}
                onChange={(e) => updateSection('general', { supportPhone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Office Address</label>
              <input
                value={settings.general.address}
                onChange={(e) => updateSection('general', { address: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.general.enableCurrencySwitcher !== false}
              onChange={(e) => updateSection('general', { enableCurrencySwitcher: e.target.checked })}
              className="rounded border-slate-300 text-blue-600"
            />
            Show Multi-Currency Display Switcher (PKR / USD / AED / EUR) in Header
          </label>

          <div className="pt-4 border-t border-slate-100">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">Social Links</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {['facebook', 'instagram', 'twitter', 'linkedin', 'youtube', 'tiktok'].map((key) => (
                <div key={key}>
                  <label className="block text-xs font-semibold text-slate-600 capitalize mb-1">{key}</label>
                  <input
                    placeholder={`https://${key}.com/...`}
                    value={settings.general.socialLinks?.[key] || ''}
                    onChange={(e) =>
                      updateSection('general', {
                        socialLinks: { ...(settings.general.socialLinks || {}), [key]: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* BRAND & THEME STUDIO */}
      {subTab === 'brand' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {renderUrlInput('Header Logo URL', settings.branding.headerLogoUrl, (v) =>
              updateSection('branding', { headerLogoUrl: v })
            )}
            {renderUrlInput('Footer Logo (Light Bg) URL', settings.branding.footerLogoLightUrl, (v) =>
              updateSection('branding', { footerLogoLightUrl: v })
            )}
            {renderUrlInput('Footer Logo (Dark Bg) URL', settings.branding.footerLogoDarkUrl, (v) =>
              updateSection('branding', { footerLogoDarkUrl: v })
            )}
            {renderUrlInput('Favicon URL (.png / .ico / .svg)', settings.branding.faviconUrl, (v) =>
              updateSection('branding', { faviconUrl: v })
            )}
            {renderUrlInput('Voucher / Email Logo URL', settings.branding.voucherLogoUrl, (v) =>
              updateSection('branding', { voucherLogoUrl: v })
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Header Logo Height ({settings.branding.logoHeightPx || 44}px)
              </label>
              <input
                type="range"
                min={24}
                max={72}
                value={settings.branding.logoHeightPx || 44}
                onChange={(e) => updateSection('branding', { logoHeightPx: Number(e.target.value) })}
                className="w-full"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Brand Colors</h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                ['primaryColor', 'Primary'],
                ['secondaryColor', 'Secondary'],
                ['accentColor', 'Accent'],
                ['headerBg', 'Header Bg'],
                ['headerText', 'Header Text'],
                ['footerBg', 'Footer Bg'],
                ['footerText', 'Footer Text'],
              ].map(([key, label]) => (
                <label key={key} className="flex flex-col gap-1.5 text-xs font-semibold text-slate-700">
                  {label}
                  <div className="flex items-center gap-2 border border-slate-200 rounded-xl p-1.5">
                    <input
                      type="color"
                      value={settings.theme[key] || '#2563eb'}
                      onChange={(e) => updateSection('theme', { [key]: e.target.value })}
                      className="w-8 h-7 rounded cursor-pointer border-0 bg-transparent"
                    />
                    <input
                      type="text"
                      value={settings.theme[key] || ''}
                      onChange={(e) => updateSection('theme', { [key]: e.target.value })}
                      className="w-full text-xs font-mono outline-none"
                    />
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Heading Font</label>
              <select
                value={settings.theme.headingFont}
                onChange={(e) => updateSection('theme', { headingFont: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
              >
                {FONT_OPTIONS.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Body Font</label>
              <select
                value={settings.theme.bodyFont}
                onChange={(e) => updateSection('theme', { bodyFont: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
              >
                {FONT_OPTIONS.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {/* MENUS BUILDER */}
      {subTab === 'menus' && (
        <div className="space-y-5">
          {/* Header Nav */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-slate-900">Header Navigation</h4>
              <div className="flex items-center gap-2">
                {pages.length > 0 && (
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const p = pages.find((pg) => pg.slug === e.target.value);
                      if (p) addHeaderLink(p.title, `/${p.slug}`);
                      e.target.value = '';
                    }}
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
                  >
                    <option value="">+ Add from Page…</option>
                    {pages.map((p) => (
                      <option key={p._id} value={p.slug}>{p.title} (/{p.slug})</option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => addHeaderLink()}
                  className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Link
                </button>
              </div>
            </div>
            {(settings.menus?.headerNav || []).map((item, idx, arr) => (
              <div key={item.id || idx} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-slate-50 border border-slate-200/80">
                <input
                  value={item.label}
                  onChange={(e) => {
                    const next = [...arr];
                    next[idx] = { ...item, label: e.target.value };
                    updateSection('menus', { headerNav: next });
                  }}
                  placeholder="Label"
                  className="md:col-span-3 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                />
                <input
                  value={item.url}
                  onChange={(e) => {
                    const next = [...arr];
                    next[idx] = { ...item, url: e.target.value };
                    updateSection('menus', { headerNav: next });
                  }}
                  placeholder="/about or https://..."
                  className="md:col-span-4 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                />
                <select
                  value={item.placement || 'both'}
                  onChange={(e) => {
                    const next = [...arr];
                    next[idx] = { ...item, placement: e.target.value };
                    updateSection('menus', { headerNav: next });
                  }}
                  className="md:col-span-2 px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="both">Desktop & Mobile</option>
                  <option value="desktop">Desktop Only</option>
                  <option value="mobile">Mobile Only</option>
                </select>
                <div className="md:col-span-3 flex items-center justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => updateSection('menus', { headerNav: moveItem(arr, idx, -1) })}
                    className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSection('menus', { headerNav: moveItem(arr, idx, 1) })}
                    className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateSection('menus', { headerNav: arr.filter((_, i) => i !== idx) })}
                    className="p-1.5 rounded-lg hover:bg-red-50 text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Footer Columns */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">Footer Menu Columns (max 4)</h4>
              <button
                type="button"
                onClick={addFooterColumn}
                disabled={(settings.menus?.footerColumns || []).length >= 4}
                className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold flex items-center gap-1 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Column
              </button>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {(settings.menus?.footerColumns || []).map((col, cIdx, cols) => (
                <div key={col.id || cIdx} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <input
                      value={col.title}
                      onChange={(e) => {
                        const next = [...cols];
                        next[cIdx] = { ...col, title: e.target.value };
                        updateSection('menus', { footerColumns: next });
                      }}
                      className="flex-1 px-2.5 py-1.5 text-sm font-bold border border-slate-200 rounded-lg bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => updateSection('menus', { footerColumns: cols.filter((_, i) => i !== cIdx) })}
                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {(col.links || []).map((lnk, lIdx, links) => (
                    <div key={lnk.id || lIdx} className="flex items-center gap-1.5">
                      <input
                        value={lnk.label}
                        onChange={(e) => {
                          const nextLinks = [...links];
                          nextLinks[lIdx] = { ...lnk, label: e.target.value };
                          const nextCols = [...cols];
                          nextCols[cIdx] = { ...col, links: nextLinks };
                          updateSection('menus', { footerColumns: nextCols });
                        }}
                        placeholder="Label"
                        className="w-1/3 px-2 py-1 text-xs border border-slate-200 rounded-lg bg-white"
                      />
                      <input
                        value={lnk.url}
                        onChange={(e) => {
                          const nextLinks = [...links];
                          nextLinks[lIdx] = { ...lnk, url: e.target.value };
                          const nextCols = [...cols];
                          nextCols[cIdx] = { ...col, links: nextLinks };
                          updateSection('menus', { footerColumns: nextCols });
                        }}
                        placeholder="/slug"
                        className="flex-1 px-2 py-1 text-xs border border-slate-200 rounded-lg bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const nextCols = [...cols];
                          nextCols[cIdx] = { ...col, links: links.filter((_, i) => i !== lIdx) };
                          updateSection('menus', { footerColumns: nextCols });
                        }}
                        className="p-1 text-red-500 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const nextCols = [...cols];
                      nextCols[cIdx] = {
                        ...col,
                        links: [...(col.links || []), { id: `fl-${Date.now()}`, label: 'Link', url: '/', openInNewTab: false, visible: true }],
                      };
                      updateSection('menus', { footerColumns: nextCols });
                    }}
                    className="text-xs font-semibold text-blue-600 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Add link to {col.title}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SEO & TRACKING */}
      {subTab === 'seo' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Default Meta Title</label>
              <input
                value={settings.seo.defaultTitle}
                onChange={(e) => updateSection('seo', { defaultTitle: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Title Template</label>
              <input
                value={settings.seo.titleTemplate}
                onChange={(e) => updateSection('seo', { titleTemplate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Default Meta Description</label>
              <textarea
                rows={2}
                value={settings.seo.defaultDescription}
                onChange={(e) => updateSection('seo', { defaultDescription: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div className="md:col-span-2">
              {renderUrlInput('Default OG Share Image URL', settings.seo.defaultOgImage, (v) =>
                updateSection('seo', { defaultOgImage: v })
              )}
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.seo.robotsAllowIndex !== false}
              onChange={(e) => updateSection('seo', { robotsAllowIndex: e.target.checked })}
            />
            Allow search engines to index this site (`robots.txt`)
          </label>

          <div className="flex flex-wrap gap-3 text-xs">
            <a
              href={`${getApiBaseUrl()}/sitemap.xml`}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold flex items-center gap-1"
            >
              View sitemap.xml <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={`${getApiBaseUrl()}/robots.txt`}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold flex items-center gap-1"
            >
              View robots.txt <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">
            <h4 className="md:col-span-2 text-xs font-bold uppercase tracking-wider text-slate-500">Tracking & Verification</h4>
            {[
              ['ga4MeasurementId', 'GA4 Measurement ID', 'G-XXXXXXXXXX'],
              ['gtmContainerId', 'Google Tag Manager ID', 'GTM-XXXXXXX'],
              ['metaPixelId', 'Meta (Facebook) Pixel ID', '123456789012345'],
              ['tiktokPixelId', 'TikTok Pixel ID', 'CXXXXXXXXX'],
              ['googleSiteVerification', 'Google Search Console Verification Code', 'verification token'],
            ].map(([key, label, ph]) => (
              <div key={key}>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{label}</label>
                <input
                  placeholder={ph}
                  value={settings.tracking[key] || ''}
                  onChange={(e) => updateSection('tracking', { [key]: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MAINTENANCE MODE */}
      {subTab === 'maintenance' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <label className="flex items-center justify-between p-4 rounded-xl bg-amber-50 border border-amber-200 cursor-pointer">
            <div>
              <div className="text-sm font-bold text-amber-900">Enable Maintenance Mode</div>
              <div className="text-xs text-amber-700">Visitors see a branded maintenance screen while `/admin` stays fully accessible.</div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(settings.maintenance.enabled)}
              onChange={(e) => updateSection('maintenance', { enabled: e.target.checked })}
              className="w-5 h-5 accent-amber-600"
            />
          </label>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Heading</label>
              <input
                value={settings.maintenance.title}
                onChange={(e) => updateSection('maintenance', { title: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Expected Return Text (optional)</label>
              <input
                placeholder="e.g. Today at 4:00 PM PKT"
                value={settings.maintenance.expectedBackText || ''}
                onChange={(e) => updateSection('maintenance', { expectedBackText: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Message</label>
              <textarea
                rows={3}
                value={settings.maintenance.message}
                onChange={(e) => updateSection('maintenance', { message: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>
          </div>
        </div>
      )}
      <MediaLibraryModal
        isOpen={Boolean(mediaCallback)}
        onClose={() => setMediaCallback(null)}
        showToast={showToast}
        onSelect={(url) => {
          if (mediaCallback) mediaCallback(url);
          setMediaCallback(null);
        }}
      />
    </div>
  );
}
