import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  MapPin,
  Hotel,
  Compass,
  Car,
  X,
  Loader2,
  CheckCircle,
  Link2,
  ArrowRight,
} from 'lucide-react';
import { getApiUrl } from '../utils/apiConfig';
import { buildPromoTargetUrl, resolvePromoDates } from '../utils/promoSession';
import { TOP_DESTINATIONS } from '../utils/instantSearchData';

const API_BASE = getApiUrl();

const getAuthHeaders = () => {
  const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

export default function PromoTargetPicker({
  promoType = 'hotel',
  bookingConfig = {},
  destinationName = '',
  country = '',
  onChangeConfig,
  onSyncDestination,
  onAdoptImage,
}) {
  const cfg = bookingConfig || {};
  const scope = cfg.targetScope || (cfg.hotelCode || cfg.activityCode ? 'specific' : 'city');

  // City search state
  const [cityQuery, setCityQuery] = useState(cfg.destination || destinationName || '');
  const [cityResults, setCityResults] = useState([]);
  const [cityLoading, setCityLoading] = useState(false);
  const [cityOpen, setCityOpen] = useState(false);

  // Hotel search state
  const [hotelQuery, setHotelQuery] = useState('');
  const [hotelResults, setHotelResults] = useState([]);
  const [hotelLoading, setHotelLoading] = useState(false);
  const [hotelOpen, setHotelOpen] = useState(false);

  // Activity search state
  const [activityFilter, setActivityFilter] = useState('');
  const [activityResults, setActivityResults] = useState([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState('');

  // Transfer search state
  const [fromQuery, setFromQuery] = useState(cfg.fromName || '');
  const [fromResults, setFromResults] = useState([]);
  const [fromOpen, setFromOpen] = useState(false);
  const [toQuery, setToQuery] = useState(cfg.toName || '');
  const [toResults, setToResults] = useState([]);
  const [toOpen, setToOpen] = useState(false);

  const cityTimer = useRef(null);
  const hotelTimer = useRef(null);
  const fromTimer = useRef(null);
  const toTimer = useRef(null);

  useEffect(() => {
    if (cfg.destination && !cityQuery) setCityQuery(cfg.destination);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg.destination]);

  useEffect(() => {
    if (cfg.fromName && !fromQuery) setFromQuery(cfg.fromName);
    if (cfg.toName && !toQuery) setToQuery(cfg.toName);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg.fromName, cfg.toName]);

  const handleCityInput = (val) => {
    setCityQuery(val);
    onChangeConfig('destination', val);
    setCityOpen(true);
    clearTimeout(cityTimer.current);
    const trimmed = val.trim();
    if (trimmed.length < 2) {
      setCityResults(TOP_DESTINATIONS.slice(0, 6));
      return;
    }
    cityTimer.current = setTimeout(async () => {
      setCityLoading(true);
      try {
        const res = await fetch(`${API_BASE}/locations/search?q=${encodeURIComponent(trimmed)}`);
        if (res.ok) {
          const json = await res.json();
          const list = json?.data || json?.results || json || [];
          if (Array.isArray(list) && list.length > 0) {
            setCityResults(list.slice(0, 10));
            return;
          }
        }
      } catch {
        /* fallback to instant list */
      } finally {
        setCityLoading(false);
      }
      const q = trimmed.toLowerCase();
      setCityResults(
        TOP_DESTINATIONS.filter(
          (d) =>
            (d.name || d.city || '').toLowerCase().includes(q) ||
            (d.country || '').toLowerCase().includes(q)
        ).slice(0, 8)
      );
    }, 250);
  };

  const selectCity = (loc) => {
    const cityName = loc.name || loc.city || loc.destinationName || '';
    const cityCountry = loc.country || loc.countryName || '';
    const code = loc.code || loc.destinationCode || '';
    setCityQuery(cityName);
    setCityOpen(false);
    onChangeConfig('destination', cityName);
    if (code) onChangeConfig('destinationCode', code);
    if (onSyncDestination) onSyncDestination(cityName, cityCountry);
  };

  const handleHotelInput = (val) => {
    setHotelQuery(val);
    setHotelOpen(true);
    clearTimeout(hotelTimer.current);
    const trimmed = val.trim();
    if (trimmed.length < 2) {
      setHotelResults([]);
      return;
    }
    hotelTimer.current = setTimeout(async () => {
      setHotelLoading(true);
      try {
        const cityHint = (cfg.destination || destinationName || '').trim();
        const params = new URLSearchParams({ q: trimmed, limit: '15' });
        if (cityHint) params.set('city', cityHint);
        const res = await fetch(`${API_BASE}/hotels/search-by-name?${params.toString()}`);
        if (res.ok) {
          const json = await res.json();
          setHotelResults(Array.isArray(json?.data) ? json.data : []);
        }
      } catch {
        setHotelResults([]);
      } finally {
        setHotelLoading(false);
      }
    }, 250);
  };

  const selectHotel = (h) => {
    onChangeConfig('hotelCode', String(h.code));
    onChangeConfig('hotelName', h.name);
    if (h.destinationName || h.city) {
      onChangeConfig('destination', h.destinationName || h.city);
      setCityQuery(h.destinationName || h.city);
    }
    if (h.destinationCode) onChangeConfig('destinationCode', h.destinationCode);
    setHotelQuery('');
    setHotelOpen(false);
  };

  const fetchActivitiesForCity = async () => {
    const city = (cfg.destination || destinationName || '').trim();
    if (!city) {
      setActivityError('Select a city first to load live activities.');
      return;
    }
    setActivityLoading(true);
    setActivityError('');
    try {
      const { checkIn, checkOut } = resolvePromoDates(cfg);
      const res = await fetch(`${API_BASE}/activities/search`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          destination: city,
          country: country || undefined,
          from: checkIn,
          to: checkOut,
          paxes: [{ age: 30 }],
          language: 'en',
        }),
      });
      const json = await res.json();
      if (res.ok && json?.success) {
        const list = json?.data?.activities || [];
        setActivityResults(list);
        if (list.length === 0) setActivityError(`No live activities found in ${city} for those dates.`);
      } else {
        setActivityError(json?.error || json?.message || `Unable to load activities (${res.status})`);
      }
    } catch (err) {
      setActivityError(err?.message || 'Failed to load activities');
    } finally {
      setActivityLoading(false);
    }
  };

  const searchTransferLoc = (val, side) => {
    const setQ = side === 'from' ? setFromQuery : setToQuery;
    const setRes = side === 'from' ? setFromResults : setToResults;
    const setOpen = side === 'from' ? setFromOpen : setToOpen;
    const timer = side === 'from' ? fromTimer : toTimer;

    setQ(val);
    setOpen(true);
    clearTimeout(timer.current);
    const trimmed = val.trim();
    if (trimmed.length < 2) {
      setRes([]);
      return;
    }
    timer.current = setTimeout(async () => {
      try {
        const res = await fetch(`${API_BASE}/locations/transfers?search=${encodeURIComponent(trimmed)}`);
        if (res.ok) {
          const json = await res.json();
          const list = json?.data || json?.locations || json || [];
          setRes(Array.isArray(list) ? list.slice(0, 12) : []);
        }
      } catch {
        setRes([]);
      }
    }, 200);
  };

  const selectTransferLoc = (loc, side) => {
    const label = loc.name || loc.city || loc.code;
    if (side === 'from') {
      onChangeConfig('fromType', (loc.type || 'IATA').toUpperCase());
      onChangeConfig('fromCode', String(loc.code || ''));
      onChangeConfig('fromName', label);
      setFromQuery(label);
      setFromOpen(false);
    } else {
      onChangeConfig('toType', (loc.type || 'ATLAS').toUpperCase());
      onChangeConfig('toCode', String(loc.code || ''));
      onChangeConfig('toName', label);
      setToQuery(label);
      setToOpen(false);
    }
  };

  const filteredActivities = activityResults.filter((a) => {
    const q = activityFilter.trim().toLowerCase();
    if (!q) return true;
    return (a.name || '').toLowerCase().includes(q) || (a.code || '').toLowerCase().includes(q);
  });

  const previewUrl = buildPromoTargetUrl({
    promoType,
    name: destinationName || cfg.destination || 'Dubai',
    country,
    bookingConfig: cfg,
  });

  return (
    <div className="space-y-3">
      {/* Scope toggle for Hotel & Activity */}
      {(promoType === 'hotel' || promoType === 'activity') && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-slate-600 mr-1">Apply Offer To:</span>
          <button
            type="button"
            onClick={() => {
              onChangeConfig('targetScope', 'city');
              if (promoType === 'hotel') {
                onChangeConfig('hotelCode', '');
                onChangeConfig('hotelName', '');
              } else {
                onChangeConfig('activityCode', '');
                onChangeConfig('activityName', '');
              }
            }}
            className={`px-3 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
              scope === 'city'
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            City-wide {promoType === 'hotel' ? 'Hotels' : 'Activities'}
          </button>
          <button
            type="button"
            onClick={() => onChangeConfig('targetScope', 'specific')}
            className={`px-3 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
              scope === 'specific'
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Specific {promoType === 'hotel' ? 'Hotel' : 'Activity'}
          </button>
        </div>
      )}

      {/* Hotel & Activity City Picker */}
      {(promoType === 'hotel' || promoType === 'activity') && (
        <div className="relative">
          <label className="block font-bold text-slate-700 mb-1">
            City / Destination Search
          </label>
          <div className="relative">
            <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={cityQuery}
              onChange={(e) => handleCityInput(e.target.value)}
              onFocus={() => {
                setCityOpen(true);
                if (cityResults.length === 0) setCityResults(TOP_DESTINATIONS.slice(0, 6));
              }}
              onBlur={() => setTimeout(() => setCityOpen(false), 180)}
              placeholder="Search city (e.g. Dubai, Makkah, Istanbul, London)..."
              className="w-full pl-8 pr-8 py-2 border border-slate-300 rounded-lg bg-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
            {cityLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 absolute right-3 top-1/2 -translate-y-1/2" />}
          </div>
          {cityOpen && cityResults.length > 0 && (
            <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto">
              {cityResults.map((loc, i) => (
                <button
                  key={`${loc.code || loc.name}-${i}`}
                  type="button"
                  onMouseDown={() => selectCity(loc)}
                  className="w-full px-3 py-2 text-left hover:bg-blue-50 flex items-center justify-between gap-2 text-xs cursor-pointer border-b border-slate-50 last:border-b-0"
                >
                  <span className="font-semibold text-slate-800 truncate">
                    {loc.name || loc.city || loc.destinationName}
                    {loc.country ? <span className="text-slate-400 font-normal">, {loc.country}</span> : null}
                  </span>
                  {(loc.code || loc.destinationCode) && (
                    <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded shrink-0">
                      {loc.code || loc.destinationCode}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Specific Hotel Dynamic Search */}
      {promoType === 'hotel' && scope === 'specific' && (
        <div className="space-y-1.5 relative">
          <label className="block font-bold text-slate-700">Search &amp; Select Specific Hotel</label>
          {cfg.hotelCode ? (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                <Hotel className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span className="font-bold truncate">{cfg.hotelName || `Hotel #${cfg.hotelCode}`}</span>
                <span className="text-[10px] font-bold bg-white border border-emerald-200 px-1.5 py-0.5 rounded shrink-0">
                  Code {cfg.hotelCode}
                </span>
              </div>
              <button
                type="button"
                onClick={() => { onChangeConfig('hotelCode', ''); onChangeConfig('hotelName', ''); }}
                className="p-1 rounded hover:bg-emerald-100 text-emerald-700 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={hotelQuery}
                onChange={(e) => handleHotelInput(e.target.value)}
                onFocus={() => hotelResults.length > 0 && setHotelOpen(true)}
                onBlur={() => setTimeout(() => setHotelOpen(false), 180)}
                placeholder={`Type hotel name${cityQuery ? ` in ${cityQuery}` : ''} (min 2 chars)...`}
                className="w-full pl-8 pr-8 py-2 border border-slate-300 rounded-lg bg-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
              {hotelLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 absolute right-3 top-1/2 -translate-y-1/2" />}
              {hotelOpen && hotelResults.length > 0 && (
                <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg max-h-56 overflow-y-auto">
                  {hotelResults.map((h) => (
                    <button
                      key={h.code}
                      type="button"
                      onMouseDown={() => selectHotel(h)}
                      className="w-full px-3 py-2 text-left hover:bg-blue-50 flex items-center justify-between gap-2 text-xs cursor-pointer border-b border-slate-50 last:border-b-0"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{h.name}</div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {h.destinationName || h.city} {h.countryCode ? `· ${h.countryCode}` : ''} {h.categoryCode ? `· ${h.categoryCode}` : ''}
                        </div>
                      </div>
                      <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded shrink-0">
                        #{h.code}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Specific Activity Dynamic Search */}
      {promoType === 'activity' && scope === 'specific' && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="font-bold text-slate-700">Search &amp; Select Specific Activity</label>
            <button
              type="button"
              onClick={fetchActivitiesForCity}
              disabled={activityLoading}
              className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              {activityLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Compass className="w-3 h-3" />}
              Load Live Activities{cityQuery ? ` in ${cityQuery}` : ''}
            </button>
          </div>

          {cfg.activityCode && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-purple-50 border border-purple-200 text-purple-900">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle className="w-4 h-4 text-purple-600 shrink-0" />
                <span className="font-bold truncate">{cfg.activityName || cfg.activityCode}</span>
                <span className="text-[10px] font-bold bg-white border border-purple-200 px-1.5 py-0.5 rounded shrink-0">
                  {cfg.activityCode}
                </span>
              </div>
              <button
                type="button"
                onClick={() => { onChangeConfig('activityCode', ''); onChangeConfig('activityName', ''); }}
                className="p-1 rounded hover:bg-purple-100 text-purple-700 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {activityError && <p className="text-[11px] text-amber-700 font-medium">{activityError}</p>}

          {activityResults.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              <div className="p-2 border-b border-slate-100">
                <input
                  type="text"
                  value={activityFilter}
                  onChange={(e) => setActivityFilter(e.target.value)}
                  placeholder="Filter loaded activities by name..."
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
                />
              </div>
              <div className="max-h-48 overflow-y-auto divide-y divide-slate-50">
                {filteredActivities.slice(0, 25).map((act) => (
                  <button
                    key={act.code}
                    type="button"
                    onClick={() => {
                      onChangeConfig('activityCode', act.code);
                      onChangeConfig('activityName', act.name);
                      if (onAdoptImage && act.images?.[0]) onAdoptImage(act.images[0]);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-purple-50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {act.images?.[0] && (
                        <img src={act.images[0]} alt="" className="w-8 h-8 rounded object-cover shrink-0 bg-slate-100" />
                      )}
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{act.name}</div>
                        <div className="text-[10px] text-slate-500">{act.code}</div>
                      </div>
                    </div>
                    {act.pricing?.amount && (
                      <span className="text-[10px] font-bold text-purple-700 shrink-0">
                        {act.pricing.currency || 'EUR'} {act.pricing.amount}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Transfer Origin & Destination Dynamic Pickers */}
      {promoType === 'transfer' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Pickup */}
            <div className="relative">
              <label className="block font-bold text-slate-700 mb-1">Pickup / Origin (Airport, Hotel, Port, Station)</label>
              <div className="relative">
                <Car className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={fromQuery}
                  onChange={(e) => searchTransferLoc(e.target.value, 'from')}
                  onFocus={() => fromResults.length > 0 && setFromOpen(true)}
                  onBlur={() => setTimeout(() => setFromOpen(false), 180)}
                  placeholder="Search pickup (e.g. DXB, Barcelona)..."
                  className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                />
              </div>
              {fromOpen && fromResults.length > 0 && (
                <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                  {fromResults.map((loc, i) => (
                    <button
                      key={`f-${loc.code}-${i}`}
                      type="button"
                      onMouseDown={() => selectTransferLoc(loc, 'from')}
                      className="w-full px-3 py-2 text-left hover:bg-emerald-50 flex items-center justify-between gap-2 text-xs cursor-pointer border-b border-slate-50 last:border-b-0"
                    >
                      <span className="truncate font-semibold text-slate-800">{loc.name || loc.city}</span>
                      <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded shrink-0">
                        {loc.type} · {loc.code}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Drop-off */}
            <div className="relative">
              <label className="block font-bold text-slate-700 mb-1">Drop-off / Destination</label>
              <div className="relative">
                <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={toQuery}
                  onChange={(e) => searchTransferLoc(e.target.value, 'to')}
                  onFocus={() => toResults.length > 0 && setToOpen(true)}
                  onBlur={() => setTimeout(() => setToOpen(false), 180)}
                  placeholder="Search drop-off (e.g. Hotel, Port)..."
                  className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                />
              </div>
              {toOpen && toResults.length > 0 && (
                <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                  {toResults.map((loc, i) => (
                    <button
                      key={`t-${loc.code}-${i}`}
                      type="button"
                      onMouseDown={() => selectTransferLoc(loc, 'to')}
                      className="w-full px-3 py-2 text-left hover:bg-emerald-50 flex items-center justify-between gap-2 text-xs cursor-pointer border-b border-slate-50 last:border-b-0"
                    >
                      <span className="truncate font-semibold text-slate-800">{loc.name || loc.city}</span>
                      <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded shrink-0">
                        {loc.type} · {loc.code}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {(cfg.fromCode || cfg.toCode) && (
            <div className="flex items-center gap-2 flex-wrap px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-semibold">
              <span>{cfg.fromName || cfg.fromCode} ({cfg.fromType || 'IATA'} {cfg.fromCode})</span>
              <ArrowRight className="w-3.5 h-3.5 text-emerald-600" />
              <span>{cfg.toName || cfg.toCode} ({cfg.toType || 'ATLAS'} {cfg.toCode})</span>
            </div>
          )}
        </div>
      )}

      {/* Common Date / Guest Controls */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
        <div>
          <label className="block font-bold text-slate-700 mb-1">Start Offset (days)</label>
          <input
            type="number"
            min="1"
            value={cfg.checkInOffsetDays ?? 7}
            onChange={(e) => onChangeConfig('checkInOffsetDays', Number(e.target.value))}
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
          />
        </div>
        {promoType !== 'transfer' && (
          <div>
            <label className="block font-bold text-slate-700 mb-1">{promoType === 'hotel' ? 'Nights' : 'Days'}</label>
            <input
              type="number"
              min="1"
              value={cfg.nights ?? 3}
              onChange={(e) => onChangeConfig('nights', Number(e.target.value))}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
            />
          </div>
        )}
        <div>
          <label className="block font-bold text-slate-700 mb-1">Adults</label>
          <input
            type="number"
            min="1"
            value={cfg.adults ?? 2}
            onChange={(e) => onChangeConfig('adults', Number(e.target.value))}
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
          />
        </div>
        <div>
          <label className="block font-bold text-slate-700 mb-1">Children</label>
          <input
            type="number"
            min="0"
            value={cfg.children ?? 0}
            onChange={(e) => onChangeConfig('children', Number(e.target.value))}
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
          />
        </div>
      </div>

      {promoType === 'hotel' && scope === 'city' && (
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(cfg.luxuryOnly)}
              onChange={(e) => onChangeConfig('luxuryOnly', e.target.checked)}
              className="rounded text-blue-600"
            />
            Luxury Only Filter
          </label>
          <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(cfg.freeCancellationOnly)}
              onChange={(e) => onChangeConfig('freeCancellationOnly', e.target.checked)}
              className="rounded text-blue-600"
            />
            Free Cancellation Only
          </label>
        </div>
      )}

      {/* Live Resulting Customer Link Preview */}
      <div className="rounded-lg bg-slate-100 border border-slate-200 px-3 py-2 flex items-center gap-2 text-[11px] text-slate-600 overflow-hidden">
        <Link2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
        <span className="font-bold text-slate-700 shrink-0">Link:</span>
        <span className="truncate font-mono text-[10px]">{previewUrl}</span>
      </div>
    </div>
  );
}
