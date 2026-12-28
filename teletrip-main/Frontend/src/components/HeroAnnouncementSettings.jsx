import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Megaphone, Image as ImageIcon, Video, Save, Upload, Plus, Trash2, Loader2 } from 'lucide-react';
import { getApiUrl, getApiBaseUrl } from '../utils/apiConfig';

const DEFAULT_TABS = {
  stays: {
    headlinePrimary: 'Hotels, resorts,',
    headlineSecondary: 'luxury stays',
    subtitle: 'Compare 250,000+ handpicked hotels & 5-star resorts with guaranteed best rates.',
    mediaType: 'images',
    videoUrl: '',
    mobileVideoUrl: '',
    images: [],
  },
  transfers: {
    headlinePrimary: 'Airport, city,',
    headlineSecondary: 'private transfers',
    subtitle: 'Reliable private airport transfers, premium vans & executive chauffeurs waiting when you land.',
    mediaType: 'images',
    videoUrl: '',
    mobileVideoUrl: '',
    images: [],
  },
  experiences: {
    headlinePrimary: 'Tours, safaris,',
    headlineSecondary: 'epic experiences',
    subtitle: 'Exclusive desert safaris, private yacht cruises, and bucket-list adventures curated for you.',
    mediaType: 'images',
    videoUrl: '',
    mobileVideoUrl: '',
    images: [],
  },
};

const HeroAnnouncementSettings = ({ showToast }) => {
  const [ann, setAnn] = useState({ enabled: false, text: '', linkText: '', linkUrl: '', style: 'gradient' });
  const [hero, setHero] = useState(DEFAULT_TABS);
  const [activeHeroTab, setActiveHeroTab] = useState('stays');
  const [savingAnn, setSavingAnn] = useState(false);
  const [savingHero, setSavingHero] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const authHeaders = () => {
    const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
    return { Authorization: `Bearer ${token}` };
  };

  useEffect(() => {
    const loadAll = async () => {
      try {
        const [annRes, heroRes] = await Promise.all([
          axios.get(`${getApiUrl()}/admin/settings/announcement`, { headers: authHeaders() }),
          axios.get(`${getApiUrl()}/admin/settings/hero`, { headers: authHeaders() }),
        ]);
        if (annRes.data?.success && annRes.data?.data) {
          setAnn((prev) => ({ ...prev, ...annRes.data.data }));
        }
        if (heroRes.data?.success && heroRes.data?.data) {
          const d = heroRes.data.data;
          setHero({
            stays: { ...DEFAULT_TABS.stays, ...(d.stays || {}) },
            transfers: { ...DEFAULT_TABS.transfers, ...(d.transfers || {}) },
            experiences: { ...DEFAULT_TABS.experiences, ...(d.experiences || {}) },
          });
        }
      } catch {
        /* ignore load errors */
      }
    };
    loadAll();
  }, []);

  const saveAnnouncement = async (e) => {
    e.preventDefault();
    setSavingAnn(true);
    try {
      const res = await axios.put(`${getApiUrl()}/admin/settings/announcement`, ann, { headers: authHeaders() });
      if (res.data?.success) {
        showToast?.('Announcement bar settings saved', 'success');
      }
    } catch (err) {
      showToast?.(err.response?.data?.message || 'Failed to save announcement bar', 'error');
    } finally {
      setSavingAnn(false);
    }
  };

  const saveHero = async (e) => {
    e.preventDefault();
    setSavingHero(true);
    try {
      const res = await axios.put(`${getApiUrl()}/admin/settings/hero`, hero, { headers: authHeaders() });
      if (res.data?.success) {
        showToast?.('Hero section settings saved', 'success');
      }
    } catch (err) {
      showToast?.(err.response?.data?.message || 'Failed to save hero settings', 'error');
    } finally {
      setSavingHero(false);
    }
  };

  const updateTabField = (field, value) => {
    setHero((prev) => ({
      ...prev,
      [activeHeroTab]: { ...prev[activeHeroTab], [field]: value },
    }));
  };

  const handleMediaUpload = async (file, target) => {
    if (!file) return;
    setUploadingMedia(true);
    try {
      const fd = new FormData();
      fd.append('media', file);
      const res = await axios.post(`${getApiUrl()}/admin/upload-hero-media`, fd, {
        headers: { ...authHeaders(), 'Content-Type': 'multipart/form-data' },
      });
      if (res.data?.success && res.data?.url) {
        if (target === 'video') {
          updateTabField('mediaType', 'video');
          updateTabField('videoUrl', res.data.url);
        } else if (target === 'mobileVideo') {
          updateTabField('mediaType', 'video');
          updateTabField('mobileVideoUrl', res.data.url);
        } else {
          const curImgs = hero[activeHeroTab].images || [];
          updateTabField('mediaType', 'images');
          updateTabField('images', [...curImgs, { url: res.data.url, title: file.name }]);
        }
        showToast?.('Media uploaded', 'success');
      }
    } catch (err) {
      showToast?.(err.response?.data?.message || 'Failed to upload media', 'error');
    } finally {
      setUploadingMedia(false);
    }
  };

  const tabState = hero[activeHeroTab];
  const baseApi = getApiBaseUrl();
  const previewSrc = (u) => (!u ? '' : /^https?:\/\//i.test(u) ? u : `${baseApi}${u.startsWith('/') ? '' : '/'}${u}`);

  const previewStyles = {
    gradient: 'bg-gradient-to-r from-[#2563eb] to-[#042770] text-white',
    dark: 'bg-slate-900 text-white',
    amber: 'bg-amber-400 text-slate-950',
    emerald: 'bg-emerald-600 text-white',
  };

  return (
    <div className="space-y-5">
      {/* 1. Sitewide Announcement Bar */}
      <form onSubmit={saveAnnouncement} className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 tracking-tight text-balance">Sitewide Announcement Bar</h3>
              <p className="text-xs text-slate-500 mt-0.5 text-pretty">Top banner displayed above the header across all customer pages.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <span className={`text-[11px] font-bold uppercase tracking-wide ${ann.enabled ? 'text-emerald-700' : 'text-slate-400'}`}>
                {ann.enabled ? 'Enabled' : 'Disabled'}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(ann.enabled)}
                aria-label="Enable Announcement Bar"
                onClick={() => setAnn({ ...ann, enabled: !ann.enabled })}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                  ann.enabled ? 'bg-blue-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                    ann.enabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
            <button
              type="submit"
              disabled={savingAnn}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition-colors transition-transform active:scale-[0.96]"
            >
              {savingAnn ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {savingAnn ? 'Saving...' : 'Save Bar'}
            </button>
          </div>
        </div>

        {/* Live Announcement Bar Preview */}
        <div className="space-y-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Live Preview</span>
          <div
            className={`w-full rounded-xl px-4 py-2.5 text-center text-xs font-semibold flex items-center justify-center gap-2 flex-wrap ${
              previewStyles[ann.style] || previewStyles.gradient
            } ${ann.enabled ? 'opacity-100' : 'opacity-50'}`}
          >
            <Megaphone className="w-3.5 h-3.5 shrink-0" />
            <span>{ann.text || 'Summer Sale: Get up to 15% off Dubai hotels!'}</span>
            {ann.linkText && (
              <span className="underline underline-offset-2 font-bold">{ann.linkText}</span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label htmlFor="ann-text" className="block text-xs font-bold text-slate-700 mb-1.5">Announcement Message</label>
            <input
              id="ann-text"
              type="text"
              value={ann.text}
              onChange={(e) => setAnn({ ...ann, text: e.target.value })}
              placeholder="e.g. Summer Sale: Get up to 15% off Dubai hotels!"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
            />
          </div>
          <div>
            <label htmlFor="ann-link-text" className="block text-xs font-bold text-slate-700 mb-1.5">Optional Link Text</label>
            <input
              id="ann-link-text"
              type="text"
              value={ann.linkText}
              onChange={(e) => setAnn({ ...ann, linkText: e.target.value })}
              placeholder="e.g. Explore Deals"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
            />
          </div>
          <div>
            <label htmlFor="ann-link-url" className="block text-xs font-bold text-slate-700 mb-1.5">Optional Link URL</label>
            <input
              id="ann-link-url"
              type="text"
              value={ann.linkUrl}
              onChange={(e) => setAnn({ ...ann, linkUrl: e.target.value })}
              placeholder="e.g. /hotel-search-results?city=Dubai"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
            />
          </div>
          <div>
            <label htmlFor="ann-style" className="block text-xs font-bold text-slate-700 mb-1.5">Bar Style</label>
            <select
              id="ann-style"
              value={ann.style}
              onChange={(e) => setAnn({ ...ann, style: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
            >
              <option value="gradient">Brand Blue Gradient</option>
              <option value="dark">Dark Slate</option>
              <option value="amber">Amber Highlight</option>
              <option value="emerald">Emerald Promo</option>
            </select>
          </div>
        </div>
      </form>

      {/* 2. Hero Content & Tab-wise Media */}
      <form onSubmit={saveHero} className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <ImageIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 tracking-tight text-balance">Hero Section Content &amp; Media</h3>
              <p className="text-xs text-slate-500 mt-0.5 text-pretty">Customize headline, subtitle, and background images or video per search tab.</p>
            </div>
          </div>
          <button
            type="submit"
            disabled={savingHero}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 self-start sm:self-auto shrink-0 transition-colors transition-transform active:scale-[0.96]"
          >
            {savingHero ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            {savingHero ? 'Saving...' : 'Save Hero'}
          </button>
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl w-fit">
          {['stays', 'transfers', 'experiences'].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setActiveHeroTab(t)}
              className={`px-3.5 py-1.5 text-xs font-bold rounded-lg capitalize cursor-pointer transition-colors ${
                activeHeroTab === t ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Headline Line 1 (Dark)</label>
            <input
              type="text"
              value={tabState.headlinePrimary}
              onChange={(e) => updateTabField('headlinePrimary', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Headline Line 2 (Blue Gradient)</label>
            <input
              type="text"
              value={tabState.headlineSecondary}
              onChange={(e) => updateTabField('headlineSecondary', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-gray-700 mb-1">Subtitle</label>
            <textarea
              rows={2}
              value={tabState.subtitle}
              onChange={(e) => updateTabField('subtitle', e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Media Type Selector */}
        <div className="border-t border-gray-100 pt-4 space-y-3">
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-gray-700">Background Media Mode:</span>
            <button
              type="button"
              onClick={() => updateTabField('mediaType', 'images')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer border ${
                tabState.mediaType === 'images' ? 'bg-blue-50 border-blue-500 text-blue-700' : 'border-gray-200 text-gray-600'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" /> Image Slideshow
            </button>
            <button
              type="button"
              onClick={() => updateTabField('mediaType', 'video')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer border ${
                tabState.mediaType === 'video' ? 'bg-blue-50 border-blue-500 text-blue-700' : 'border-gray-200 text-gray-600'
              }`}
            >
              <Video className="w-3.5 h-3.5" /> Background Video
            </button>
            {uploadingMedia && <Loader2 className="w-4 h-4 animate-spin text-blue-600" />}
          </div>

          {tabState.mediaType === 'video' ? (
            <div className="space-y-4 bg-gray-50 p-4 rounded-xl border border-gray-200">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-gray-700">Desktop Video (Landscape — MP4 / WebM / MOV, max 30MB)</label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={tabState.videoUrl}
                    onChange={(e) => updateTabField('videoUrl', e.target.value)}
                    placeholder="Upload below or paste https://..."
                    className="flex-1 px-3 py-2 text-xs bg-white border border-gray-300 rounded-lg outline-none"
                  />
                  <label className="px-3 py-2 bg-white border border-gray-300 hover:bg-gray-100 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-blue-600" />
                    <span>Upload Desktop Video</span>
                    <input type="file" accept="video/mp4,video/webm,video/quicktime" className="hidden" onChange={(e) => handleMediaUpload(e.target.files?.[0], 'video')} />
                  </label>
                  {tabState.videoUrl && (
                    <button
                      type="button"
                      onClick={() => updateTabField('videoUrl', '')}
                      className="px-3 py-2 bg-red-50 border border-red-200 hover:bg-red-100 text-red-700 rounded-lg text-xs font-bold cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
                {String(tabState.videoUrl || '').includes('/uploads/hero/') && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    This video uses a temporary disk path that resets after server restarts. Please re-upload it once so it is saved permanently in the database/CDN.
                  </p>
                )}
                {tabState.videoUrl && (
                  <video
                    src={previewSrc(tabState.videoUrl)}
                    controls
                    muted
                    playsInline
                    className="w-full max-h-40 rounded-lg bg-black object-cover mt-2"
                  />
                )}
              </div>

              <div className="space-y-2 pt-3 border-t border-gray-200">
                <label className="block text-xs font-semibold text-gray-700">Mobile Video (Portrait / Optional — falls back to Desktop Video if empty)</label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={tabState.mobileVideoUrl || ''}
                    onChange={(e) => updateTabField('mobileVideoUrl', e.target.value)}
                    placeholder="Upload below or paste https://..."
                    className="flex-1 px-3 py-2 text-xs bg-white border border-gray-300 rounded-lg outline-none"
                  />
                  <label className="px-3 py-2 bg-white border border-gray-300 hover:bg-gray-100 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-blue-600" />
                    <span>Upload Mobile Video</span>
                    <input type="file" accept="video/mp4,video/webm,video/quicktime" className="hidden" onChange={(e) => handleMediaUpload(e.target.files?.[0], 'mobileVideo')} />
                  </label>
                  {tabState.mobileVideoUrl && (
                    <button
                      type="button"
                      onClick={() => updateTabField('mobileVideoUrl', '')}
                      className="px-3 py-2 bg-red-50 border border-red-200 hover:bg-red-100 text-red-700 rounded-lg text-xs font-bold cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
                {String(tabState.mobileVideoUrl || '').includes('/uploads/hero/') && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    This mobile video uses a temporary disk path that resets after server restarts. Please re-upload it once so it is saved permanently in the database/CDN.
                  </p>
                )}
                {tabState.mobileVideoUrl && (
                  <video
                    src={previewSrc(tabState.mobileVideoUrl)}
                    controls
                    muted
                    playsInline
                    className="w-40 max-h-56 rounded-lg bg-black object-cover mt-2"
                  />
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2 bg-gray-50 p-4 rounded-xl border border-gray-200">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-gray-700">Slideshow Images (leave empty to use defaults)</span>
                <div className="flex items-center gap-2">
                  <label className="px-3 py-1.5 bg-white border border-gray-300 hover:bg-gray-100 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-blue-600" />
                    <span>Upload Image</span>
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleMediaUpload(e.target.files?.[0], 'image')} />
                  </label>
                  <button
                    type="button"
                    onClick={() => updateTabField('images', [...(tabState.images || []), { url: '', title: '' }])}
                    className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add URL
                  </button>
                </div>
              </div>
              {(tabState.images || []).map((img, idx) => (
                <div key={idx} className="flex items-center gap-2 bg-white p-2 rounded-lg border border-gray-200">
                  {img.url && <img src={previewSrc(img.url)} alt="" className="w-12 h-9 object-cover rounded shrink-0 bg-gray-100" />}
                  <input
                    type="text"
                    value={img.url}
                    onChange={(e) => {
                      const next = [...tabState.images];
                      next[idx] = { ...next[idx], url: e.target.value };
                      updateTabField('images', next);
                    }}
                    placeholder="Image URL..."
                    className="flex-1 px-2.5 py-1.5 text-xs border border-gray-200 rounded outline-none"
                  />
                  <input
                    type="text"
                    value={img.title || ''}
                    onChange={(e) => {
                      const next = [...tabState.images];
                      next[idx] = { ...next[idx], title: e.target.value };
                      updateTabField('images', next);
                    }}
                    placeholder="Caption"
                    className="w-32 px-2.5 py-1.5 text-xs border border-gray-200 rounded outline-none hidden sm:block"
                  />
                  <button
                    type="button"
                    onClick={() => updateTabField('images', tabState.images.filter((_, i) => i !== idx))}
                    className="p-1.5 text-red-500 hover:bg-red-50 rounded cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

      </form>
    </div>
  );
};

export default HeroAnnouncementSettings;
