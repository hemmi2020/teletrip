import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import {
  Megaphone,
  Image as ImageIcon,
  Video,
  Save,
  Upload,
  Plus,
  Trash2,
  Loader2,
  Monitor,
  Smartphone,
  Copy,
  ArrowUp,
  ArrowDown,
  Sparkles,
  SlidersHorizontal,
} from 'lucide-react';
import { getApiUrl, getApiBaseUrl } from '../utils/apiConfig';
import HeroAnimatedTaglines, {
  SCRIM_TINTS,
  FOCAL_POINT_CLASS,
  ANIMATION_PRESETS,
} from './HeroAnimatedTaglines';

const TAB_LABELS = {
  stays: 'Hotel / Stays',
  experiences: 'Activities / Experiences',
  transfers: 'Transfers',
};

const DEFAULT_TAB_EXTRA = {
  taglineAnimation: 'slide-up',
  taglineIntervalMs: 4500,
  scrimOpacity: 48,
  scrimTint: 'navy',
  focalPoint: 'center',
  posterUrl: '',
  playbackRate: 1,
  videoLoop: true,
  mediaType: 'images',
  videoUrl: '',
  mobileVideoUrl: '',
  images: [],
};

const DEFAULT_TABS = {
  stays: {
    ...DEFAULT_TAB_EXTRA,
    eyebrow: 'Worldwide Luxury Stays',
    headlinePrimary: 'Hotels, resorts,',
    headlineSecondary: 'luxury stays',
    subtitle: 'Compare 250,000+ handpicked hotels & 5-star resorts with guaranteed best rates.',
    taglines: [
      {
        primary: 'Hotels, resorts,',
        secondary: 'luxury stays',
        subtitle: 'Compare 250,000+ handpicked hotels & 5-star resorts with guaranteed best rates.',
      },
    ],
  },
  transfers: {
    ...DEFAULT_TAB_EXTRA,
    eyebrow: 'Door-to-Door Comfort',
    headlinePrimary: 'Airport, city,',
    headlineSecondary: 'private transfers',
    subtitle: 'Reliable private airport transfers, premium vans & executive chauffeurs waiting when you land.',
    taglines: [
      {
        primary: 'Airport, city,',
        secondary: 'private transfers',
        subtitle: 'Reliable private airport transfers, premium vans & executive chauffeurs waiting when you land.',
      },
    ],
  },
  experiences: {
    ...DEFAULT_TAB_EXTRA,
    eyebrow: 'Curated Adventures',
    headlinePrimary: 'Tours, safaris,',
    headlineSecondary: 'epic experiences',
    subtitle: 'Exclusive desert safaris, private yacht cruises, and bucket-list adventures curated for you.',
    taglines: [
      {
        primary: 'Tours, safaris,',
        secondary: 'epic experiences',
        subtitle: 'Exclusive desert safaris, private yacht cruises, and bucket-list adventures curated for you.',
      },
    ],
  },
};

const normalizeTab = (def, incoming = {}) => {
  const merged = { ...def, ...(incoming || {}) };
  if (!Array.isArray(merged.taglines) || merged.taglines.length === 0) {
    merged.taglines = [
      {
        primary: merged.headlinePrimary || def.headlinePrimary,
        secondary: merged.headlineSecondary || def.headlineSecondary,
        subtitle: merged.subtitle || def.subtitle,
      },
    ];
  }
  return merged;
};

const HeroAnnouncementSettings = ({ showToast }) => {
  const [ann, setAnn] = useState({ enabled: false, text: '', linkText: '', linkUrl: '', style: 'gradient' });
  const [hero, setHero] = useState(DEFAULT_TABS);
  const [activeHeroTab, setActiveHeroTab] = useState('stays');
  const [previewDevice, setPreviewDevice] = useState('desktop');
  const [previewTaglineIdx, setPreviewTaglineIdx] = useState(0);
  const [savingAnn, setSavingAnn] = useState(false);
  const [savingHero, setSavingHero] = useState(false);
  const [uploadingTarget, setUploadingTarget] = useState('');
  const previewVideoRef = useRef(null);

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
            stays: normalizeTab(DEFAULT_TABS.stays, d.stays),
            transfers: normalizeTab(DEFAULT_TABS.transfers, d.transfers),
            experiences: normalizeTab(DEFAULT_TABS.experiences, d.experiences),
          });
        }
      } catch {
        /* ignore load errors */
      }
    };
    loadAll();
  }, []);

  const tabState = hero[activeHeroTab];
  const baseApi = getApiBaseUrl();
  const previewSrc = (u) => (!u ? '' : /^https?:\/\//i.test(u) ? u : `${baseApi}${u.startsWith('/') ? '' : '/'}${u}`);

  useEffect(() => {
    setPreviewTaglineIdx(0);
  }, [activeHeroTab]);

  useEffect(() => {
    if (previewVideoRef.current) {
      previewVideoRef.current.playbackRate = Math.max(0.5, Math.min(1.5, Number(tabState.playbackRate) || 1));
    }
  }, [tabState.playbackRate, tabState.videoUrl, tabState.mobileVideoUrl, previewDevice]);

  const saveAnnouncement = async (e) => {
    e.preventDefault();
    setSavingAnn(true);
    try {
      const res = await axios.put(`${getApiUrl()}/admin/settings/announcement`, ann, { headers: authHeaders() });
      if (res.data?.success) showToast?.('Announcement bar settings saved', 'success');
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
      // Keep headlinePrimary/Secondary/subtitle synced with taglines[0]
      const payload = {};
      ['stays', 'transfers', 'experiences'].forEach((k) => {
        const t = hero[k];
        const first = t.taglines?.[0];
        payload[k] = {
          ...t,
          headlinePrimary: first?.primary ?? t.headlinePrimary,
          headlineSecondary: first?.secondary ?? t.headlineSecondary,
          subtitle: first?.subtitle ?? t.subtitle,
        };
      });
      const res = await axios.put(`${getApiUrl()}/admin/settings/hero`, payload, { headers: authHeaders() });
      if (res.data?.success) showToast?.('Hero Studio settings saved', 'success');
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

  const updateTagline = (idx, field, value) => {
    setHero((prev) => {
      const list = [...(prev[activeHeroTab].taglines || [])];
      list[idx] = { ...list[idx], [field]: value };
      return { ...prev, [activeHeroTab]: { ...prev[activeHeroTab], taglines: list } };
    });
  };

  const addTagline = () => {
    setHero((prev) => {
      const list = [...(prev[activeHeroTab].taglines || [])];
      if (list.length >= 8) return prev;
      list.push({ primary: '', secondary: '', subtitle: '' });
      return { ...prev, [activeHeroTab]: { ...prev[activeHeroTab], taglines: list } };
    });
  };

  const removeTagline = (idx) => {
    setHero((prev) => {
      const list = [...(prev[activeHeroTab].taglines || [])];
      if (list.length <= 1) return prev;
      list.splice(idx, 1);
      return { ...prev, [activeHeroTab]: { ...prev[activeHeroTab], taglines: list } };
    });
    setPreviewTaglineIdx(0);
  };

  const moveTagline = (idx, dir) => {
    setHero((prev) => {
      const list = [...(prev[activeHeroTab].taglines || [])];
      const next = idx + dir;
      if (next < 0 || next >= list.length) return prev;
      [list[idx], list[next]] = [list[next], list[idx]];
      return { ...prev, [activeHeroTab]: { ...prev[activeHeroTab], taglines: list } };
    });
  };

  const copyMediaToAllTabs = () => {
    const src = hero[activeHeroTab];
    setHero((prev) => {
      const shared = {
        mediaType: src.mediaType,
        videoUrl: src.videoUrl,
        mobileVideoUrl: src.mobileVideoUrl,
        posterUrl: src.posterUrl,
        images: [...(src.images || [])],
        focalPoint: src.focalPoint,
        scrimOpacity: src.scrimOpacity,
        scrimTint: src.scrimTint,
        playbackRate: src.playbackRate,
        videoLoop: src.videoLoop,
      };
      return {
        stays: { ...prev.stays, ...shared },
        transfers: { ...prev.transfers, ...shared },
        experiences: { ...prev.experiences, ...shared },
      };
    });
    showToast?.(`Copied media & scrim from ${TAB_LABELS[activeHeroTab]} to all tabs — click Save Hero to apply`, 'success');
  };

  const handleMediaUpload = async (file, target) => {
    if (!file) return;
    setUploadingTarget(target);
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
        } else if (target === 'poster') {
          updateTabField('posterUrl', res.data.url);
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
      setUploadingTarget('');
    }
  };

  const previewStyles = {
    gradient: 'bg-gradient-to-r from-[#2563eb] to-[#042770] text-white',
    dark: 'bg-slate-900 text-white',
    amber: 'bg-amber-400 text-slate-950',
    emerald: 'bg-emerald-600 text-white',
  };

  const activeScrimRgb = (SCRIM_TINTS[tabState.scrimTint] || SCRIM_TINTS.navy).rgb;
  const activeScrimAlpha = Math.max(0, Math.min(80, Number(tabState.scrimOpacity) || 0)) / 100;
  const activeFocalClass = FOCAL_POINT_CLASS[tabState.focalPoint] || 'object-center';
  const activePreviewVideo = previewDevice === 'mobile'
    ? previewSrc(tabState.mobileVideoUrl || tabState.videoUrl)
    : previewSrc(tabState.videoUrl || tabState.mobileVideoUrl);
  const activePreviewPoster = previewSrc(tabState.posterUrl || tabState.images?.[0]?.url || '');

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
                <span className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${ann.enabled ? 'translate-x-6' : 'translate-x-1'}`} />
              </button>
            </div>
            <button
              type="submit"
              disabled={savingAnn}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition-colors active:scale-[0.96]"
            >
              {savingAnn ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {savingAnn ? 'Saving...' : 'Save Bar'}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Live Preview</span>
          <div className={`w-full rounded-xl px-4 py-2.5 text-center text-xs font-semibold flex items-center justify-center gap-2 flex-wrap ${previewStyles[ann.style] || previewStyles.gradient} ${ann.enabled ? 'opacity-100' : 'opacity-50'}`}>
            <Megaphone className="w-3.5 h-3.5 shrink-0" />
            <span>{ann.text || 'Summer Sale: Get up to 15% off Dubai hotels!'}</span>
            {ann.linkText && <span className="underline underline-offset-2 font-bold">{ann.linkText}</span>}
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
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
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
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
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
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>
          <div>
            <label htmlFor="ann-style" className="block text-xs font-bold text-slate-700 mb-1.5">Bar Style</label>
            <select
              id="ann-style"
              value={ann.style}
              onChange={(e) => setAnn({ ...ann, style: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            >
              <option value="gradient">Brand Blue Gradient</option>
              <option value="dark">Dark Slate</option>
              <option value="amber">Amber Highlight</option>
              <option value="emerald">Emerald Promo</option>
            </select>
          </div>
        </div>
      </form>

      {/* 2. Hero Studio — Video, Scrim, Focal Point & Rotating Taglines */}
      <form onSubmit={saveHero} className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 sm:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 tracking-tight">Hero Studio</h3>
              <p className="text-xs text-slate-500 mt-0.5">Configure background video, cinematic scrim, focal point, and centered animated taglines per search tab.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={copyMediaToAllTabs}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy Media to All Tabs
            </button>
            <button
              type="submit"
              disabled={savingHero}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition-colors active:scale-[0.96]"
            >
              {savingHero ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {savingHero ? 'Saving...' : 'Save Hero'}
            </button>
          </div>
        </div>

        {/* Tab Selector */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl">
            {['stays', 'experiences', 'transfers'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setActiveHeroTab(t)}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-lg cursor-pointer transition-colors ${
                  activeHeroTab === t ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {TAB_LABELS[t]}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setPreviewDevice('desktop')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                previewDevice === 'desktop' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" /> Desktop
            </button>
            <button
              type="button"
              onClick={() => setPreviewDevice('mobile')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                previewDevice === 'mobile' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" /> Mobile
            </button>
          </div>
        </div>

        {/* Live Desktop / Mobile Hero Preview */}
        <div className="rounded-2xl bg-slate-100 p-3 sm:p-4 flex justify-center border border-slate-200/80">
          <div
            className={`relative overflow-hidden rounded-xl bg-slate-950 shadow-lg transition-all duration-300 flex flex-col items-center justify-center px-4 py-8 ${
              previewDevice === 'mobile' ? 'w-[280px] h-[380px]' : 'w-full h-[270px] sm:h-[310px]'
            }`}
          >
            {tabState.mediaType === 'video' && activePreviewVideo ? (
              <video
                ref={previewVideoRef}
                key={`preview-vid-${activePreviewVideo}`}
                src={activePreviewVideo}
                poster={activePreviewPoster || undefined}
                autoPlay
                muted
                loop={tabState.videoLoop !== false}
                playsInline
                className={`absolute inset-0 w-full h-full object-cover ${activeFocalClass}`}
              />
            ) : activePreviewPoster ? (
              <img
                src={activePreviewPoster}
                alt="Hero preview"
                className={`absolute inset-0 w-full h-full object-cover ${activeFocalClass}`}
              />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900" />
            )}

            <div
              className="absolute inset-0 pointer-events-none"
              style={{ backgroundColor: `rgba(${activeScrimRgb}, ${activeScrimAlpha})` }}
            />
            <div
              className="absolute inset-x-0 bottom-0 h-16 pointer-events-none"
              style={{ background: `linear-gradient(to top, rgba(255,255,255,0.65), transparent)` }}
            />

            <div className="relative z-10 w-full">
              <HeroAnimatedTaglines
                taglines={tabState.taglines}
                eyebrow={tabState.eyebrow}
                animation={tabState.taglineAnimation}
                intervalMs={tabState.taglineIntervalMs}
                activeIndex={previewTaglineIdx}
                onSelectIndex={setPreviewTaglineIdx}
                compact
              />
            </div>

            <div className="relative z-10 mt-auto w-full max-w-md pt-3">
              <div className="h-7 rounded-full bg-white/90 border border-white/60 shadow-sm flex items-center justify-between px-3 text-[10px] font-semibold text-slate-400">
                <span>Search {TAB_LABELS[activeHeroTab]}...</span>
                <span className="w-5 h-4 rounded-full bg-blue-600 inline-block" />
              </div>
            </div>
          </div>
        </div>

        {/* Media Type + Upload Controls */}
        <div className="rounded-xl border border-slate-200 p-4 space-y-4 bg-slate-50/40">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <Video className="w-4 h-4 text-blue-600" /> Background Media ({TAB_LABELS[activeHeroTab]})
            </span>
            <div className="flex items-center gap-1 bg-white border border-slate-200 p-0.5 rounded-lg">
              {[
                { id: 'video', label: 'Video BG', icon: Video },
                { id: 'images', label: 'Image Slides', icon: ImageIcon },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateTabField('mediaType', opt.id)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-md inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    tabState.mediaType === opt.id ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <opt.icon className="w-3.5 h-3.5" /> {opt.label}
                </button>
              ))}
            </div>
          </div>

          {tabState.mediaType === 'video' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Desktop Video */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">Desktop Video (MP4 / WebM)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={tabState.videoUrl || ''}
                    onChange={(e) => updateTabField('videoUrl', e.target.value)}
                    placeholder="https://... or upload MP4/WebM"
                    className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                  <label className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                    {uploadingTarget === 'video' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    Upload
                    <input type="file" accept="video/mp4,video/webm,video/quicktime" className="hidden" onChange={(e) => handleMediaUpload(e.target.files?.[0], 'video')} />
                  </label>
                </div>
              </div>

              {/* Mobile Portrait Video */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">Mobile Video (Optional Portrait)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={tabState.mobileVideoUrl || ''}
                    onChange={(e) => updateTabField('mobileVideoUrl', e.target.value)}
                    placeholder="Optional vertical video for phones"
                    className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                  <label className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                    {uploadingTarget === 'mobileVideo' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    Upload
                    <input type="file" accept="video/mp4,video/webm,video/quicktime" className="hidden" onChange={(e) => handleMediaUpload(e.target.files?.[0], 'mobileVideo')} />
                  </label>
                </div>
              </div>

              {/* Poster / Fallback Image */}
              <div className="space-y-1.5 md:col-span-2">
                <label className="block text-xs font-bold text-slate-700">Poster / Fallback Image (Prevents black frame while loading)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={tabState.posterUrl || ''}
                    onChange={(e) => updateTabField('posterUrl', e.target.value)}
                    placeholder="https://... or upload JPG/PNG/WebP"
                    className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                  <label className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                    {uploadingTarget === 'poster' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    Upload
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleMediaUpload(e.target.files?.[0], 'poster')} />
                  </label>
                </div>
              </div>

              {/* Playback Speed & Loop */}
              <div className="flex flex-wrap items-center gap-4 md:col-span-2 pt-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-700">Playback Speed:</span>
                  <div className="flex gap-1">
                    {[0.5, 0.75, 1, 1.25].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => updateTabField('playbackRate', spd)}
                        className={`px-2.5 py-1 text-xs font-bold rounded-lg border cursor-pointer ${
                          Number(tabState.playbackRate || 1) === spd
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {spd}×
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tabState.videoLoop !== false}
                    onChange={(e) => updateTabField('videoLoop', e.target.checked)}
                    className="rounded text-blue-600 focus:ring-0"
                  />
                  Loop Video Continuously
                </label>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">Upload or manage sliding background images.</span>
                <label className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer">
                  {uploadingTarget === 'image' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  Add Image
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => handleMediaUpload(e.target.files?.[0], 'image')} />
                </label>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(tabState.images || []).map((img, i) => (
                  <div key={i} className="relative rounded-xl overflow-hidden border border-slate-200 bg-white group">
                    <img src={previewSrc(img.url)} alt={img.title || `Slide ${i + 1}`} className="w-full h-24 object-cover" />
                    <button
                      type="button"
                      onClick={() => updateTabField('images', tabState.images.filter((_, idx) => idx !== i))}
                      className="absolute top-1.5 right-1.5 p-1 rounded-full bg-red-600 text-white opacity-90 hover:opacity-100 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Scrim & Framing Controls */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 rounded-xl border border-slate-200 p-4 bg-slate-50/40">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" /> Scrim Darkness
              </span>
              <span className="text-xs font-extrabold text-blue-700">{tabState.scrimOpacity ?? 48}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="80"
              step="2"
              value={tabState.scrimOpacity ?? 48}
              onChange={(e) => updateTabField('scrimOpacity', Number(e.target.value))}
              className="w-full accent-blue-600 cursor-pointer"
            />
          </div>

          <div className="space-y-2">
            <span className="text-xs font-bold text-slate-700 block">Scrim Tint</span>
            <div className="flex flex-wrap gap-2">
              {Object.entries(SCRIM_TINTS).map(([key, info]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => updateTabField('scrimTint', key)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1.5 cursor-pointer ${
                    tabState.scrimTint === key ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  <span className="w-3 h-3 rounded-full border border-white/40 shadow-xs" style={{ backgroundColor: info.swatch }} />
                  {info.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-bold text-slate-700 block">Focal Point (Framing)</span>
            <div className="flex flex-wrap gap-1.5">
              {['top', 'center', 'bottom', 'left', 'right'].map((fp) => (
                <button
                  key={fp}
                  type="button"
                  onClick={() => updateTabField('focalPoint', fp)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize border cursor-pointer ${
                    (tabState.focalPoint || 'center') === fp
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {fp}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Rotating Multi-Tagline Manager */}
        <div className="rounded-xl border border-slate-200 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-slate-900">Centered Animated Taglines ({tabState.taglines?.length || 0}/8)</h4>
              <p className="text-xs text-slate-500">Rotates automatically in the center of the hero video on desktop &amp; mobile.</p>
            </div>
            <button
              type="button"
              onClick={addTagline}
              disabled={(tabState.taglines?.length || 0) >= 8}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" /> Add Tagline
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pb-2 border-b border-slate-100">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Eyebrow Badge (Optional)</label>
              <input
                type="text"
                value={tabState.eyebrow || ''}
                onChange={(e) => updateTabField('eyebrow', e.target.value)}
                placeholder="e.g. Worldwide Luxury Stays"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Animation Preset</label>
              <select
                value={tabState.taglineAnimation || 'slide-up'}
                onChange={(e) => updateTabField('taglineAnimation', e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              >
                {ANIMATION_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-slate-700">Rotation Interval</label>
                <span className="text-xs font-extrabold text-blue-700">{((Number(tabState.taglineIntervalMs) || 4500) / 1000).toFixed(1)}s</span>
              </div>
              <input
                type="range"
                min="3000"
                max="12000"
                step="500"
                value={tabState.taglineIntervalMs || 4500}
                onChange={(e) => updateTabField('taglineIntervalMs', Number(e.target.value))}
                className="w-full accent-blue-600 cursor-pointer mt-1.5"
              />
            </div>
          </div>

          <div className="space-y-3">
            {(tabState.taglines || []).map((tl, idx) => (
              <div
                key={idx}
                className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                  idx === previewTaglineIdx ? 'border-blue-300 bg-blue-50/30' : 'border-slate-200 bg-slate-50/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewTaglineIdx(idx)}
                    className="text-[11px] font-bold uppercase tracking-wider text-blue-700 hover:underline cursor-pointer"
                  >
                    Tagline #{idx + 1} {idx === previewTaglineIdx ? '(Previewing)' : '— Click to preview'}
                  </button>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => moveTagline(idx, -1)} disabled={idx === 0} className="p-1 rounded hover:bg-white border border-transparent hover:border-slate-200 disabled:opacity-30 cursor-pointer">
                      <ArrowUp className="w-3.5 h-3.5 text-slate-600" />
                    </button>
                    <button type="button" onClick={() => moveTagline(idx, 1)} disabled={idx === tabState.taglines.length - 1} className="p-1 rounded hover:bg-white border border-transparent hover:border-slate-200 disabled:opacity-30 cursor-pointer">
                      <ArrowDown className="w-3.5 h-3.5 text-slate-600" />
                    </button>
                    <button type="button" onClick={() => removeTagline(idx)} disabled={tabState.taglines.length <= 1} className="p-1 rounded hover:bg-red-50 text-red-600 disabled:opacity-30 cursor-pointer">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={tl.primary || ''}
                    onChange={(e) => updateTagline(idx, 'primary', e.target.value)}
                    placeholder="Line 1 (Crisp White)"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                  <input
                    type="text"
                    value={tl.secondary || ''}
                    onChange={(e) => updateTagline(idx, 'secondary', e.target.value)}
                    placeholder="Line 2 (Sky Gradient Accent)"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                  <input
                    type="text"
                    value={tl.subtitle || ''}
                    onChange={(e) => updateTagline(idx, 'subtitle', e.target.value)}
                    placeholder="Supporting subtitle shown under the headline..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white md:col-span-2 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </form>
    </div>
  );
};

export default HeroAnnouncementSettings;
