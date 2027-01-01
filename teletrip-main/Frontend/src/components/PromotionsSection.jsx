import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  Tag,
  Sparkles,
  Hotel,
  Compass,
  Car,
  MapPin,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { getApiUrl, getApiBaseUrl } from '../utils/apiConfig';
import { cachedFetchJson } from '../utils/publicFetchCache';
import { useCurrency } from '../context/CurrencyContext';
import {
  buildPromoTargetUrl,
  setActivePromo,
  getPromoStatus,
} from '../utils/promoSession';

const FALLBACK_PROMOS = [
  {
    _id: 'sample-dubai',
    name: 'Dubai',
    country: 'United Arab Emirates',
    promoType: 'hotel',
    promoTitle: 'Dubai Winter Luxury Escape',
    promoSubtitle: 'Handpicked 5-star beachfront & Downtown stays with instant confirmation.',
    promoBadge: 'UP TO 20% OFF',
    ctaText: 'Book Dubai Stays',
    isSpotlight: true,
    startingPrice: 28500,
    originalPrice: 35600,
    currency: 'PKR',
    couponCode: '',
    image: 'https://images.unsplash.com/photo-1512453979798-5ea266f8880c?w=1200&auto=format&fit=crop&q=85',
    bookingConfig: { destination: 'Dubai', checkInOffsetDays: 10, nights: 3, adults: 2, children: 0 },
  },
  {
    _id: 'sample-makkah',
    name: 'Makkah',
    country: 'Saudi Arabia',
    promoType: 'hotel',
    promoTitle: 'Haram-View Umrah Stays',
    promoSubtitle: 'Steps from Masjid al-Haram with flexible free-cancellation options.',
    promoBadge: 'POPULAR',
    ctaText: 'View Hotels',
    startingPrice: 34000,
    originalPrice: null,
    currency: 'PKR',
    image: 'https://images.unsplash.com/photo-1591604129939-f1efa4d9f7fa?w=900&auto=format&fit=crop&q=85',
    bookingConfig: { destination: 'Makkah', checkInOffsetDays: 14, nights: 4, adults: 2, children: 0 },
  },
  {
    _id: 'sample-istanbul',
    name: 'Istanbul',
    country: 'Turkey',
    promoType: 'activity',
    promoTitle: 'Istanbul Bosphorus & Tours',
    promoSubtitle: 'Skip-the-line landmarks, sunset cruises & guided heritage walks.',
    promoBadge: 'TOP PICK',
    ctaText: 'Explore Activities',
    startingPrice: 7900,
    originalPrice: 9500,
    currency: 'PKR',
    image: 'https://images.unsplash.com/photo-1524231757912-21f4fe3a7200?w=900&auto=format&fit=crop&q=85',
    bookingConfig: { destination: 'Istanbul', checkInOffsetDays: 12, nights: 3, adults: 2, children: 0 },
  },
  {
    _id: 'sample-dxb-transfer',
    name: 'Dubai',
    country: 'United Arab Emirates',
    promoType: 'transfer',
    promoTitle: 'DXB Private Airport Transfers',
    promoSubtitle: 'Fixed-fare executive cars & family vans waiting right outside arrivals.',
    promoBadge: 'FIXED FARE',
    ctaText: 'Book Transfer',
    startingPrice: 9200,
    originalPrice: null,
    currency: 'PKR',
    image: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?w=900&auto=format&fit=crop&q=85',
    bookingConfig: {
      fromType: 'IATA',
      fromCode: 'DXB',
      fromName: 'Dubai International Airport (DXB)',
      toType: 'ATLAS',
      toCode: '1',
      toName: 'Downtown Dubai',
      checkInOffsetDays: 10,
      adults: 2,
      children: 0,
    },
  },
];

const TYPE_META = {
  hotel: { label: 'Hotels', Icon: Hotel, pill: 'bg-blue-50 text-blue-700 border-blue-200' },
  activity: { label: 'Activities', Icon: Compass, pill: 'bg-purple-50 text-purple-700 border-purple-200' },
  transfer: { label: 'Transfers', Icon: Car, pill: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

function formatCountdown(endDateStr, nowMs) {
  if (!endDateStr) return null;
  const endMs = new Date(endDateStr).getTime();
  if (!Number.isFinite(endMs) || endMs <= nowMs) return null;
  const diff = Math.floor((endMs - nowMs) / 1000);
  const days = Math.floor(diff / 86400);
  const hrs = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  const secs = diff % 60;
  if (days > 0) return `${days}d ${hrs}h ${mins}m left`;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s left`;
  return `${mins}m ${secs}s left`;
}

function resolveImg(url) {
  if (!url) return '';
  if (/^https?:\/\//i.test(url) || url.startsWith('data:')) return url;
  const base = getApiBaseUrl();
  return `${base}${url.startsWith('/') ? '' : '/'}${url}`;
}

export default function PromotionsSection() {
  const navigate = useNavigate();
  const { formatDisplayPrice, displayCurrency } = useCurrency();
  const trackRef = useRef(null);
  const [promos, setPromos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState('all');
  const [activeSlide, setActiveSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let mounted = true;
    cachedFetchJson(`${getApiUrl()}/destinations`, 60000)
      .then((json) => {
        if (!mounted) return;
        const rows = Array.isArray(json?.data) ? json.data : [];
        const live = rows.filter((p) => getPromoStatus(p) === 'live');
        setPromos(live.length > 0 ? live : FALLBACK_PROMOS);
      })
      .catch(() => {
        if (mounted) setPromos(FALLBACK_PROMOS);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => { mounted = false; };
  }, []);

  const hasCountdowns = useMemo(
    () => promos.some((p) => p.promoEndDate && p.showCountdown !== false),
    [promos]
  );

  useEffect(() => {
    if (!hasCountdowns) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasCountdowns]);

  const availableTypes = useMemo(() => {
    const present = new Set(promos.map((p) => p.promoType || 'hotel'));
    return ['all', ...['hotel', 'activity', 'transfer'].filter((t) => present.has(t))];
  }, [promos]);

  const filtered = useMemo(() => {
    if (activeFilter === 'all') return promos;
    return promos.filter((p) => (p.promoType || 'hotel') === activeFilter);
  }, [promos, activeFilter]);

  const spotlight = useMemo(
    () => filtered.find((p) => p.isSpotlight) || null,
    [filtered]
  );

  const cards = useMemo(
    () => (spotlight ? filtered.filter((p) => p._id !== spotlight._id) : filtered),
    [filtered, spotlight]
  );

  // Reset carousel position when filter changes
  useEffect(() => {
    setActiveSlide(0);
    if (trackRef.current) {
      trackRef.current.scrollTo({ left: 0, behavior: 'auto' });
    }
  }, [activeFilter]);

  const getStepWidth = useCallback(() => {
    const track = trackRef.current;
    if (!track) return 320;
    const firstCard = track.firstElementChild;
    if (!firstCard) return track.clientWidth * 0.85;
    const style = window.getComputedStyle(track);
    const gap = parseFloat(style.columnGap || style.gap || '16') || 16;
    return firstCard.getBoundingClientRect().width + gap;
  }, []);

  const scrollToIndex = useCallback((idx) => {
    const track = trackRef.current;
    if (!track || cards.length === 0) return;
    const targetIdx = ((idx % cards.length) + cards.length) % cards.length;
    const step = getStepWidth();
    track.scrollTo({ left: targetIdx * step, behavior: 'smooth' });
    setActiveSlide(targetIdx);
  }, [cards.length, getStepWidth]);

  const scrollNext = useCallback(() => {
    const track = trackRef.current;
    if (!track || cards.length <= 1) return;
    const maxScroll = track.scrollWidth - track.clientWidth;
    if (maxScroll <= 8 || track.scrollLeft >= maxScroll - 12) {
      scrollToIndex(0);
    } else {
      scrollToIndex(activeSlide + 1);
    }
  }, [activeSlide, cards.length, scrollToIndex]);

  const scrollPrev = useCallback(() => {
    const track = trackRef.current;
    if (!track || cards.length <= 1) return;
    if (track.scrollLeft <= 12) {
      scrollToIndex(cards.length - 1);
    } else {
      scrollToIndex(activeSlide - 1);
    }
  }, [activeSlide, cards.length, scrollToIndex]);

  const handleScroll = useCallback(() => {
    const track = trackRef.current;
    if (!track || cards.length === 0) return;
    const step = getStepWidth();
    if (step > 0) {
      const idx = Math.round(track.scrollLeft / step);
      const clamped = Math.max(0, Math.min(cards.length - 1, idx));
      setActiveSlide(clamped);
    }
  }, [cards.length, getStepWidth]);

  // Auto-scroll every 5s (pauses on hover/touch & respects prefers-reduced-motion)
  useEffect(() => {
    if (cards.length <= 1 || isPaused) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const id = setInterval(() => {
      scrollNext();
    }, 5000);
    return () => clearInterval(id);
  }, [cards.length, isPaused, scrollNext]);

  const handleOpenPromo = (promo) => {
    if (promo._id && /^[a-f\d]{24}$/i.test(String(promo._id))) {
      fetch(`${getApiUrl()}/destinations/${promo._id}/click`, { method: 'POST' }).catch(() => {});
    }
    if (promo.couponCode && String(promo.couponCode).trim()) {
      setActivePromo({
        code: promo.couponCode,
        title: promo.promoTitle || promo.name,
        badge: promo.promoBadge || promo.tag || '',
        promoId: promo._id,
        promoType: promo.promoType || 'hotel',
      });
    }
    navigate(buildPromoTargetUrl(promo));
  };

  if (loading && promos.length === 0) return null;
  if (!loading && promos.length === 0) return null;

  const renderPrice = (promo, large = false) => {
    const amt = Number(promo.startingPrice);
    if (!Number.isFinite(amt) || amt <= 0) return null;
    const orig = Number(promo.originalPrice);
    const cur = promo.currency || 'PKR';
    const showConverted = cur === 'PKR' && displayCurrency && displayCurrency !== 'PKR';
    const fmt = (val) => (showConverted ? formatDisplayPrice(val) : `${cur} ${Math.round(val).toLocaleString()}`);
    return (
      <div className={large ? 'flex items-baseline gap-2 flex-wrap' : 'flex items-baseline gap-1.5 flex-wrap'}>
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">From</span>
        {Number.isFinite(orig) && orig > amt && (
          <span className="text-xs text-red-400 line-through font-semibold">
            {fmt(orig)}
          </span>
        )}
        <span className={large ? 'text-xl sm:text-2xl font-black text-white' : 'text-base sm:text-lg font-black text-slate-900'}>
          {fmt(amt)}
        </span>
      </div>
    );
  };

  return (
    <section
      className="py-10 sm:py-14 lg:py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={() => setIsPaused(true)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={() => setIsPaused(false)}
    >
      {/* Header + Filter Pills + Carousel Arrows */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6 sm:mb-8">
        <div>
          <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-900 tracking-tight leading-tight">
            Handpicked deals <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#2563eb] to-[#042770]">ready to book</span>
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-xl">
            Click any offer to jump straight into live availability — linked promo codes apply automatically at Checkout.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {availableTypes.length > 2 && (
            <div className="flex items-center gap-1 flex-wrap bg-slate-100 p-1 rounded-xl w-fit">
              {availableTypes.map((typeKey) => {
                const isActive = activeFilter === typeKey;
                const label = typeKey === 'all' ? 'All Deals' : (TYPE_META[typeKey]?.label || typeKey);
                return (
                  <button
                    key={typeKey}
                    type="button"
                    onClick={() => setActiveFilter(typeKey)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      isActive ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          {cards.length > 1 && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={scrollPrev}
                aria-label="Previous deals"
                className="w-9 h-9 rounded-full border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-700 flex items-center justify-center shadow-2xs transition-all cursor-pointer active:scale-95"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={scrollNext}
                aria-label="Next deals"
                className="w-9 h-9 rounded-full border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-slate-700 flex items-center justify-center shadow-2xs transition-all cursor-pointer active:scale-95"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Optional Wide Featured Spotlight Banner */}
      {spotlight && (() => {
        const meta = TYPE_META[spotlight.promoType || 'hotel'] || TYPE_META.hotel;
        const TypeIcon = meta.Icon;
        const countdown = spotlight.showCountdown !== false ? formatCountdown(spotlight.promoEndDate, nowMs) : null;
        return (
          <div
            onClick={() => handleOpenPromo(spotlight)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') handleOpenPromo(spotlight); }}
            className="group relative rounded-3xl overflow-hidden bg-slate-950 shadow-lg mb-6 sm:mb-8 cursor-pointer grid grid-cols-1 lg:grid-cols-12 min-h-[260px] sm:min-h-[300px]"
          >
            <img
              src={resolveImg(spotlight.heroImage || spotlight.image)}
              alt={spotlight.promoTitle || spotlight.name}
              className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
              loading="lazy"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/65 to-slate-950/20" />

            <div className="relative z-10 lg:col-span-8 p-6 sm:p-8 lg:p-10 flex flex-col justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-wider">
                  <Sparkles className="w-3 h-3" /> {spotlight.promoBadge || spotlight.tag || 'Spotlight Deal'}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/25 text-white text-[10px] font-bold uppercase tracking-wider">
                  <TypeIcon className="w-3 h-3" /> {meta.label}
                </span>
                {countdown && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-500/90 text-white text-[10px] font-bold">
                    <Clock className="w-3 h-3" /> {countdown}
                  </span>
                )}
              </div>

              <div>
                <h3 className="text-2xl sm:text-3xl lg:text-4xl font-black text-white tracking-tight leading-tight">
                  {spotlight.promoTitle || spotlight.name}
                </h3>
                <p className="text-xs sm:text-sm text-white/85 mt-2 max-w-xl leading-relaxed">
                  {spotlight.promoSubtitle || spotlight.description}
                </p>
                {spotlight.country && (
                  <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-200 mt-2">
                    <MapPin className="w-3 h-3" /> {spotlight.name}, {spotlight.country}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                {renderPrice(spotlight, true)}
                {spotlight.couponCode && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/25 text-sky-200 text-xs font-extrabold">
                    <Tag className="w-3.5 h-3.5" /> Auto-applied: {spotlight.couponCode}
                  </span>
                )}
                <span className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#2563eb] to-[#042770] text-white text-xs sm:text-sm font-extrabold shadow-md group-hover:translate-x-0.5 transition-transform">
                  <span>{spotlight.ctaText || 'Explore Deal'}</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Native CSS Scroll-Snap Carousel (0 KB overhead, mobile peek, 2 tablet, 3 desktop) */}
      {cards.length > 0 && (
        <div>
          <div
            ref={trackRef}
            onScroll={handleScroll}
            className="flex gap-4 sm:gap-5 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {cards.map((promo) => {
              const meta = TYPE_META[promo.promoType || 'hotel'] || TYPE_META.hotel;
              const TypeIcon = meta.Icon;
              const countdown = promo.showCountdown !== false ? formatCountdown(promo.promoEndDate, nowMs) : null;
              return (
                <div
                  key={promo._id || promo.name}
                  onClick={() => handleOpenPromo(promo)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') handleOpenPromo(promo); }}
                  className="group w-[84%] sm:w-[calc(50%-10px)] lg:w-[calc(33.333%-14px)] shrink-0 snap-start bg-white rounded-2xl border border-slate-200/90 overflow-hidden shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300 flex flex-col cursor-pointer"
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100">
                    <img
                      src={resolveImg(promo.image)}
                      alt={promo.promoTitle || promo.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent" />
                    <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
                      {(promo.promoBadge || promo.tag) && (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-wider shadow-xs">
                          {promo.promoBadge || promo.tag}
                        </span>
                      )}
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${meta.pill}`}>
                        <TypeIcon className="w-2.5 h-2.5" /> {meta.label}
                      </span>
                    </div>
                    {countdown && (
                      <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-950/80 backdrop-blur-sm text-white text-[10px] font-bold">
                        <Clock className="w-3 h-3 text-rose-400" /> {countdown}
                      </span>
                    )}
                  </div>

                  <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold text-slate-400 flex items-center gap-1">
                        <MapPin className="w-3 h-3" /> {promo.name}{promo.country ? `, ${promo.country}` : ''}
                      </p>
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight leading-snug mt-0.5 group-hover:text-blue-700 transition-colors">
                        {promo.promoTitle || promo.name}
                      </h3>
                      {(promo.promoSubtitle || promo.description) && (
                        <p className="text-xs text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                          {promo.promoSubtitle || promo.description}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        {renderPrice(promo, false) || <span className="text-xs font-bold text-slate-400">Live rates available</span>}
                        {promo.couponCode && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-extrabold">
                            <Tag className="w-2.5 h-2.5" /> {promo.couponCode}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between text-xs font-extrabold text-blue-700 group-hover:text-blue-800">
                        <span>{promo.ctaText || 'Explore Deal'}</span>
                        <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination Dots */}
          {cards.length > 1 && (
            <div className="flex items-center justify-center gap-1.5 mt-5" role="tablist" aria-label="Promotions carousel pages">
              {cards.map((_, idx) => {
                const isActive = idx === activeSlide;
                return (
                  <button
                    key={idx}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={`Go to deal ${idx + 1}`}
                    onClick={() => scrollToIndex(idx)}
                    className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                      isActive ? 'w-7 bg-blue-600' : 'w-2 bg-slate-300 hover:bg-slate-400'
                    }`}
                  />
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
