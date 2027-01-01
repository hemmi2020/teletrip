import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import Header from './components/Header';
import ActivePromoBanner from './components/ActivePromoBanner';
import Footer from './components/Footer';
import HotelSearchForm from './components/HotelSearchForm';
import { useCart } from './components/CartSystem';
import { useCurrency } from './context/CurrencyContext';
import { searchTransfers } from './services/transfersApi';
import {
  MapPin, Calendar, Users, ArrowRight, AlertTriangle, SearchX, Car, Clock,
  Filter, SlidersHorizontal, ChevronDown, ChevronRight, X, ShoppingCart, CheckCircle, Plane,
  Briefcase, Shield, Info, ChevronLeft, Eye, Luggage, List, LayoutGrid, ImageIcon, Camera
} from 'lucide-react';
import MobileFilters from './components/MobileFilters';
import logo from './images/Telitrip-Logo.png';

const TransferSearch = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { addToCart } = useCart();
  const { formatPKR, convert, dummyDiscountPercentage = 0, getCrossoutPrice } = useCurrency();

  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  const [searchInfo, setSearchInfo] = useState(null);
  const [selectedTransfer, setSelectedTransfer] = useState(null);
  const [notification, setNotification] = useState({ show: false, message: '' });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sortOption, setSortOption] = useState('price_asc');
  const [viewMode, setViewMode] = useState('list');
  const [modalTab, setModalTab] = useState('vehicle');
  const [showModifySearch, setShowModifySearch] = useState(false);

  // Listen for Search tab press from BottomNavBar
  useEffect(() => {
    const handler = () => setShowModifySearch(s => !s);
    window.addEventListener('toggleModifySearch', handler);
    return () => window.removeEventListener('toggleModifySearch', handler);
  }, []);
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  // Modal booking fields
  const [transportType, setTransportType] = useState('FLIGHT');
  const [companyName, setCompanyName] = useState('');
  const [flightCode, setFlightCode] = useState('');
  const [flightTime, setFlightTime] = useState('');
  const [returnFlightCode, setReturnFlightCode] = useState('');
  const [returnFlightTime, setReturnFlightTime] = useState('');
  const [selectedExtras, setSelectedExtras] = useState({});
  const [clientRemark, setClientRemark] = useState('');

  // Filters
  const [selectedTypes, setSelectedTypes] = useState([]);
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [priceMin, setPriceMin] = useState('');
  const [priceMax, setPriceMax] = useState('');
  const [minCapacity, setMinCapacity] = useState('');
  const [expandedSections, setExpandedSections] = useState({ type: true, category: true, price: true, capacity: true });

  // Gallery
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [galleryImages, setGalleryImages] = useState([]);

  useEffect(() => {
    let active = true;
    const se = sessionStorage.getItem('transferError');
    if (se) {
      try { setError(JSON.parse(se)); } catch { setError({ message: se }); }
      sessionStorage.removeItem('transferError');
    }

    const fromCode = searchParams.get('fromCode');
    const toCode = searchParams.get('toCode');
    const dateParam = searchParams.get('date');
    const returnDateParam = searchParams.get('returnDate');
    const urlTripType = searchParams.get('tripType') || 'one_way';
    const urlInfo = searchParams.get('from')
      ? {
          pickupName: searchParams.get('from'),
          dropoffName: searchParams.get('to'),
          fromCode,
          toCode,
          fromType: (searchParams.get('fromType') || 'ATLAS').toUpperCase(),
          toType: (searchParams.get('toType') || 'IATA').toUpperCase(),
          outbound: dateParam ? `${dateParam}T10:00:00` : null,
          inbound: urlTripType === 'round_trip' && returnDateParam ? `${returnDateParam}T10:00:00` : null,
          tripType: urlTripType,
          adults: parseInt(searchParams.get('adults') || '1', 10),
          children: parseInt(searchParams.get('children') || '0', 10),
          infants: parseInt(searchParams.get('infants') || '0', 10),
        }
      : null;

    if (urlInfo) {
      setSearchInfo(urlInfo);
    } else {
      const ss = sessionStorage.getItem('transferSearch');
      if (ss) {
        try { setSearchInfo(JSON.parse(ss)); } catch { /* ignore invalid json */ }
      }
    }

    // 1. Prefer router state transfers (unwrap .data if API wrapper was passed)
    const stateTransfers = location.state?.transfers;
    if (stateTransfers) {
      const unwrapped = stateTransfers?.data || stateTransfers;
      setError(null);
      setResults(unwrapped);
      try { sessionStorage.setItem('transferResults', JSON.stringify(unwrapped)); } catch { /* ignore */ }
      return () => { active = false; };
    }

    // 2. Otherwise read from sessionStorage (unwrap .data if needed)
    const sr = sessionStorage.getItem('transferResults');
    if (sr) {
      try {
        const parsed = JSON.parse(sr);
        setResults(parsed?.data || parsed);
        return () => { active = false; };
      } catch {
        setError({ message: 'Failed to load results.' });
      }
    }

    // 3. Fallback: auto-fetch from URL params on refresh or direct link
    if (fromCode && toCode && dateParam) {
      const fetchParams = {
        fromType: (searchParams.get('fromType') || 'ATLAS').toUpperCase(),
        fromCode,
        toType: (searchParams.get('toType') || 'IATA').toUpperCase(),
        toCode,
        outbound: `${dateParam}T10:00:00`,
        ...(urlTripType === 'round_trip' && returnDateParam ? { inbound: `${returnDateParam}T10:00:00` } : {}),
        adults: parseInt(searchParams.get('adults') || '1', 10),
        children: parseInt(searchParams.get('children') || '0', 10),
        infants: parseInt(searchParams.get('infants') || '0', 10),
      };
      searchTransfers(fetchParams)
        .then((res) => {
          if (!active) return;
          const unwrapped = res?.data || res;
          setError(null);
          setResults(unwrapped);
          try { sessionStorage.setItem('transferResults', JSON.stringify(unwrapped)); } catch { /* ignore */ }
        })
        .catch((err) => {
          if (!active) return;
          setError({
            message:
              err?.response?.data?.message ||
              err?.response?.data?.error ||
              err?.message ||
              'Failed to load transfer results.',
          });
        });
    }

    return () => { active = false; };
  }, [searchParams, location.state]);

  // Reset modal fields when transfer changes
  useEffect(() => { setFlightCode(''); setFlightTime(''); setReturnFlightCode(''); setReturnFlightTime(''); }, [selectedTransfer]);

  const transfers = useMemo(() => results?.transfers || [], [results]);
  const hasSearched = results !== null || error !== null;
  const toggleSection = (s) => setExpandedSections(p => ({ ...p, [s]: !p[s] }));
  const toggleFilter = (arr, setArr, val) => setArr(p => p.includes(val) ? p.filter(v => v !== val) : [...p, val]);
  const clearFilters = () => { setSelectedTypes([]); setSelectedCategories([]); setPriceMin(''); setPriceMax(''); setMinCapacity(''); };

  const dynamicTypes = useMemo(() => { const m = {}; transfers.forEach(t => { const k = t.transferType || 'OTHER'; m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); }, [transfers]);
  const dynamicCategories = useMemo(() => { const m = {}; transfers.forEach(t => { const k = t.category || 'Standard'; m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); }, [transfers]);

  const getTransferPkr = (t) => {
    const rawAmt = parseFloat(t?.price?.amount ?? t?.price?.totalAmount ?? 0);
    if (!rawAmt || rawAmt <= 0) return 0;
    const rawCur = (t?.price?.currency || t?.price?.currencyId || 'EUR').toUpperCase();
    if (rawCur === 'PKR') return rawAmt;
    return convert ? (convert(rawAmt, rawCur) || rawAmt) : rawAmt;
  };

  const priceBounds = useMemo(() => {
    if (!transfers.length) return { min: 0, max: 50000 };
    const prices = transfers.map(t => {
      const rawAmt = parseFloat(t?.price?.amount ?? t?.price?.totalAmount ?? 0);
      if (!rawAmt || rawAmt <= 0) return 0;
      const rawCur = (t?.price?.currency || t?.price?.currencyId || 'EUR').toUpperCase();
      if (rawCur === 'PKR') return rawAmt;
      return convert ? (convert(rawAmt, rawCur) || rawAmt) : rawAmt;
    }).filter(p => p > 0);
    if (!prices.length) return { min: 0, max: 50000 };
    return { min: Math.floor(Math.min(...prices)), max: Math.ceil(Math.max(...prices)) };
  }, [transfers, convert]);

  const filteredTransfers = useMemo(() => transfers.filter(t => {
    if (selectedTypes.length && !selectedTypes.includes(t.transferType)) return false;
    if (selectedCategories.length && !selectedCategories.includes(t.category)) return false;
    const rawAmt = parseFloat(t?.price?.amount ?? t?.price?.totalAmount ?? 0);
    const rawCur = (t?.price?.currency || t?.price?.currencyId || 'EUR').toUpperCase();
    const pkr = rawCur === 'PKR' ? rawAmt : (convert ? (convert(rawAmt, rawCur) || rawAmt) : rawAmt);
    if (priceMin && pkr < parseFloat(priceMin)) return false;
    if (priceMax && pkr > parseFloat(priceMax)) return false;
    if (minCapacity && (t.maxPaxCapacity || 0) < parseInt(minCapacity)) return false;
    return true;
  }), [transfers, selectedTypes, selectedCategories, priceMin, priceMax, minCapacity, convert]);

  const sortedTransfers = useMemo(() => [...filteredTransfers].sort((a, b) => {
    const getPkr = (t) => {
      const rawAmt = parseFloat(t?.price?.amount ?? t?.price?.totalAmount ?? 0);
      const rawCur = (t?.price?.currency || t?.price?.currencyId || 'EUR').toUpperCase();
      return rawCur === 'PKR' ? rawAmt : (convert ? (convert(rawAmt, rawCur) || rawAmt) : rawAmt);
    };
    const pa = getPkr(a), pb = getPkr(b);
    if (sortOption === 'price_asc') return pa - pb;
    if (sortOption === 'price_desc') return pb - pa;
    if (sortOption === 'capacity') return (b.maxPaxCapacity || 0) - (a.maxPaxCapacity || 0);
    return 0;
  }), [filteredTransfers, sortOption, convert]);

  const fmtDT = (dt) => { if (!dt) return ''; try { const d = new Date(dt); return d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }); } catch { return dt; } };
  const isAirportRoute = true; // Always show flight details for all transfers
  const isDeparture = searchInfo?.toType === 'IATA' || (!searchInfo?.fromType && !searchInfo?.toType);

  const handleAddToCart = (transfer) => {
    if (!searchInfo) return;
    const extrasList = Object.entries(selectedExtras)
      .filter(([, unit]) => unit > 0)
      .map(([type, unit]) => {
        const found = (transfer.extras || []).find(ex => (ex.type || ex.code) === type);
        return { type, unit, name: found?.name || type, price: parseFloat(found?.price?.totalAmount || found?.price?.amount || 0) };
      });
    const extrasRawSum = extrasList.reduce((s, ex) => s + (ex.price * ex.unit), 0);
    const rawAmount = parseFloat(transfer.price?.amount ?? transfer.price?.totalAmount ?? 0) + extrasRawSum;
    const rawCurrency = (transfer.price?.currency || transfer.price?.currencyId || 'EUR').toUpperCase();
    const convertedPkr = rawCurrency === 'PKR'
      ? Math.round(rawAmount * 100) / 100
      : (convert ? (convert(rawAmount, rawCurrency) || rawAmount) : rawAmount);
    const pkrTotal = Math.round(convertedPkr * 100) / 100;
    const pickupDate = searchInfo.outbound?.split('T')[0] || '';
    const pickupTime = flightTime || searchInfo.outbound?.split('T')[1]?.slice(0, 5) || '10:00';
    addToCart({
      type: 'transfer', id: `transfer-${transfer.id}-${Date.now()}`,
      name: `${transfer.vehicle || 'Transfer'} - ${transfer.category || ''}`,
      hotelName: `${searchInfo.pickupName || searchInfo.fromCode} → ${searchInfo.dropoffName || searchInfo.toCode}`,
      rateKey: transfer.rateKey, transferType: transfer.transferType,
      vehicle: transfer.vehicle, category: transfer.category,
      vehiclesNumber: Number(transfer.vehiclesNumber) || 1,
      contentName: transfer.contentName || null,
      price: pkrTotal, totalPrice: pkrTotal, pricePkr: pkrTotal,
      currency: 'PKR',
      originalAmount: rawAmount,
      originalCurrency: rawCurrency,
      pickupDate,
      pickupTime,
      checkIn: pickupDate, checkOut: searchInfo.inbound?.split('T')[0] || pickupDate,
      from: searchInfo.pickupName || searchInfo.fromCode, to: searchInfo.dropoffName || searchInfo.toCode,
      fromCode: searchInfo.fromCode, toCode: searchInfo.toCode, fromType: searchInfo.fromType, toType: searchInfo.toType,
      adults: searchInfo.adults || 1, children: searchInfo.children || 0, infants: searchInfo.infants || 0,
      maxPaxCapacity: transfer.maxPaxCapacity, minPaxCapacity: transfer.minPaxCapacity,
      cancellationPolicies: transfer.cancellationPolicies || [],
      thumbnail: transfer.images?.[0] || '',
      location: `${searchInfo.pickupName || searchInfo.fromCode} → ${searchInfo.dropoffName || searchInfo.toCode}`,
      transportType, companyName,
      flightCode: flightCode || '', flightTime: flightTime || '',
      returnFlightCode: returnFlightCode || '', returnFlightTime: returnFlightTime || '',
      extras: extrasList,
      remark: clientRemark || '',
      mustCheckPickupTime: Boolean(transfer.mustCheckPickupTime),
      checkPickup: transfer.checkPickup || null,
      direction: transfer.direction, pickupInformation: transfer.pickupInformation,
      transferDetails: transfer.transferDetails || [], remarks: transfer.remarks || [],
      tripType: searchInfo.tripType || 'one_way',
      inbound: searchInfo.inbound || null,
      addedAt: new Date().toISOString(),
    });
    setSelectedTransfer(null);
    setNotification({ show: true, message: `${transfer.vehicle || 'Transfer'} added to cart!` });
    setTimeout(() => setNotification({ show: false, message: '' }), 3000);
    window.dispatchEvent(new CustomEvent('openCart'));
  };

  return (
    <>
      <Header />
      {notification.show && (
        <div className="fixed top-20 right-4 z-[200] px-5 py-3 rounded-lg shadow-lg bg-green-500 text-white flex items-center gap-2 animate-slide-in">
          <CheckCircle className="w-4 h-4" /><span className="text-sm">{notification.message}</span>
          <button onClick={() => setNotification({ show: false, message: '' })}><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="min-h-screen bg-[#f8fafc] flex flex-col">
      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 pt-20 sm:pt-24 pb-16 space-y-4">
        <ActivePromoBanner />
        {/* ── TOP SEARCH SUMMARY CAPSULE & MODIFIABLE SEARCH FORM (matches HotelSearchResults) ── */}
        <div className="relative z-40 w-full">
          <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 font-bold shrink-0">
                <Car className="w-5 h-5" />
              </div>
              <div className="min-w-0 text-left">
                <div className="text-sm font-extrabold text-gray-900 truncate">
                  {searchInfo ? `${searchInfo.pickupName || searchInfo.fromCode} → ${searchInfo.dropoffName || searchInfo.toCode}` : 'Transfer Search'}
                </div>
                <div className="text-xs text-gray-500 truncate flex items-center gap-1.5 flex-wrap">
                  {searchInfo?.outbound && <span>{fmtDT(searchInfo.outbound)}</span>}
                  {searchInfo?.inbound && <><span>→</span><span>{fmtDT(searchInfo.inbound)}</span></>}
                  {searchInfo && <><span>·</span><span>{searchInfo.adults || 1} Adult{(searchInfo.adults || 1) !== 1 ? 's' : ''}{searchInfo.children > 0 ? `, ${searchInfo.children} Child` : ''}{searchInfo.infants > 0 ? `, ${searchInfo.infants} Infant` : ''}</span></>}
                </div>
                <div className="text-[11px] sm:text-xs font-bold text-blue-600 mt-1 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0"></span>
                  <span>Showing {sortedTransfers.length} verified transfer options</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowModifySearch(!showModifySearch)}
              className={`px-4 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-1.5 select-none ${showModifySearch ? 'bg-blue-600 text-white shadow-xs' : 'bg-gray-100 hover:bg-gray-200 text-gray-800'}`}
            >
              <span>{showModifySearch ? 'Close' : 'Modify Search'}</span>
            </button>
          </div>
          {showModifySearch && (
            <div className="mt-3 p-3 sm:p-5 bg-white rounded-3xl shadow-lg border border-slate-200/90">
              <HotelSearchForm defaultTab="transfers" variant="light" onSearch={() => setShowModifySearch(false)} />
            </div>
          )}
        </div>

        {/* ── MAIN 12-COLUMN RESPONSIVE GRID (matches HotelSearchResults) ── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Filter Sidebar (Desktop Sticky) */}
          {transfers.length > 0 && (
          <div className="hidden lg:block lg:col-span-4 xl:col-span-3 self-start sticky top-24 z-20">
            <aside className="w-full bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 space-y-4 shadow-2xs text-left max-h-[calc(100vh-7rem)] overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <span className="text-sm font-extrabold text-gray-900">Filters</span>
                <button onClick={clearFilters} className="text-xs text-blue-600 hover:text-blue-700 font-bold cursor-pointer">Reset all</button>
              </div>
              {dynamicTypes.length > 0 && (<div className="py-4 border-b border-gray-100"><button onClick={() => toggleSection('type')} className="flex items-center justify-between w-full cursor-pointer"><span className="text-[13px] font-semibold text-gray-800">Transfer Type</span><ChevronDown className={`w-3.5 h-3.5 text-gray-400 transition-transform ${expandedSections.type ? 'rotate-180' : ''}`} /></button>{expandedSections.type && (<div className="mt-3 flex flex-col space-y-2.5">{dynamicTypes.map(([t, c]) => (<label key={t} className="w-full flex flex-row items-start justify-start gap-3 py-1 cursor-pointer group"><input type="checkbox" checked={selectedTypes.includes(t)} onChange={() => toggleFilter(selectedTypes, setSelectedTypes, t)} className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 cursor-pointer" /><span className="text-[13px] text-gray-600 group-hover:text-gray-900 flex-1 text-left whitespace-normal break-words leading-snug">{t}</span><span className="text-[11px] text-gray-400">{c}</span></label>))}</div>)}</div>)}
              {dynamicCategories.length > 0 && (<div className="py-4 border-b border-gray-100"><button onClick={() => toggleSection('category')} className="flex items-center justify-between w-full cursor-pointer"><span className="text-[13px] font-semibold text-gray-800">Vehicle Category</span><ChevronDown className={`w-3.5 h-3.5 text-gray-400 transition-transform ${expandedSections.category ? 'rotate-180' : ''}`} /></button>{expandedSections.category && (<div className="mt-3 flex flex-col space-y-2.5">{dynamicCategories.map(([cat, c]) => (<label key={cat} className="w-full flex flex-row items-start justify-start gap-3 py-1 cursor-pointer group"><input type="checkbox" checked={selectedCategories.includes(cat)} onChange={() => toggleFilter(selectedCategories, setSelectedCategories, cat)} className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 cursor-pointer" /><span className="text-[13px] text-gray-600 group-hover:text-gray-900 flex-1 text-left whitespace-normal break-words leading-snug">{cat}</span><span className="text-[11px] text-gray-400">{c}</span></label>))}</div>)}</div>)}
              <div className="py-4 border-b border-gray-100"><button onClick={() => toggleSection('price')} className="flex items-center justify-between w-full cursor-pointer"><span className="text-[13px] font-semibold text-gray-800">Price Range (PKR)</span><ChevronDown className={`w-3.5 h-3.5 text-gray-400 transition-transform ${expandedSections.price ? 'rotate-180' : ''}`} /></button>{expandedSections.price && (<div className="mt-2 space-y-3"><div className="relative h-6 flex items-center"><div className="absolute left-0 right-0 h-1 bg-gray-200 rounded-full" /><div className="absolute h-1 bg-blue-500 rounded-full" style={{ left: `${((parseFloat(priceMin) || priceBounds.min) - priceBounds.min) / (priceBounds.max - priceBounds.min || 1) * 100}%`, right: `${100 - ((parseFloat(priceMax) || priceBounds.max) - priceBounds.min) / (priceBounds.max - priceBounds.min || 1) * 100}%` }} /><input type="range" min={priceBounds.min} max={priceBounds.max} value={parseFloat(priceMin) || priceBounds.min} onChange={(e) => { const v = parseFloat(e.target.value); setPriceMin(v >= (parseFloat(priceMax) || priceBounds.max) ? String((parseFloat(priceMax) || priceBounds.max) - 1) : String(v)); }} className="absolute w-full appearance-none bg-transparent pointer-events-none [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-blue-500 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:cursor-pointer [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-blue-500 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:cursor-pointer" style={{ zIndex: 3 }} /><input type="range" min={priceBounds.min} max={priceBounds.max} value={parseFloat(priceMax) || priceBounds.max} onChange={(e) => { const v = parseFloat(e.target.value); setPriceMax(v <= (parseFloat(priceMin) || priceBounds.min) ? String((parseFloat(priceMin) || priceBounds.min) + 1) : String(v)); }} className="absolute w-full appearance-none bg-transparent pointer-events-none [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-blue-500 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:cursor-pointer [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-blue-500 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:cursor-pointer" style={{ zIndex: 4 }} /></div><div className="flex items-center gap-2"><input type="number" value={priceMin} onChange={(e) => setPriceMin(e.target.value)} placeholder={String(priceBounds.min)} className="w-full px-2.5 py-1.5 text-[13px] border border-gray-200 rounded-md outline-none" /><span className="text-gray-300 text-xs">–</span><input type="number" value={priceMax} onChange={(e) => setPriceMax(e.target.value)} placeholder={String(priceBounds.max)} className="w-full px-2.5 py-1.5 text-[13px] border border-gray-200 rounded-md outline-none" /></div><div className="flex justify-between text-[10px] text-gray-400"><span>PKR {priceBounds.min.toLocaleString()}</span><span>PKR {priceBounds.max.toLocaleString()}</span></div></div>)}</div>
              <div className="py-3"><button onClick={() => toggleSection('capacity')} className="flex items-center justify-between w-full cursor-pointer"><span className="text-[13px] font-semibold text-gray-800">Min Passengers</span><ChevronDown className={`w-3.5 h-3.5 text-gray-400 transition-transform ${expandedSections.capacity ? 'rotate-180' : ''}`} /></button>{expandedSections.capacity && (<div className="mt-2"><input type="number" min="1" max="50" value={minCapacity} onChange={(e) => setMinCapacity(e.target.value)} placeholder="Any" className="w-full px-2.5 py-1.5 text-[13px] border border-gray-200 rounded-md outline-none" /></div>)}</div>
            </aside>
          </div>
          )}

        {/* Mobile Filters Sheet */}
        <MobileFilters
          isOpen={showMobileFilters}
          onClose={() => setShowMobileFilters(false)}
          onReset={clearFilters}
          activeCount={selectedTypes.length + selectedCategories.length + (priceMin ? 1 : 0) + (priceMax ? 1 : 0) + (minCapacity ? 1 : 0)}
          quickFilters={
            <>
              {dynamicTypes.map(([t]) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => toggleFilter(selectedTypes, setSelectedTypes, t)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${selectedTypes.includes(t)
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-white text-gray-700 border border-gray-200'
                  }`}
                >
                  <Car className="w-3 h-3" />
                  <span>{t}</span>
                </button>
              ))}
            </>
          }
          sections={[
            ...(dynamicTypes.length > 0 ? [{
              key: 'type', label: 'Transfer Type', type: 'checkbox',
              value: selectedTypes, onChange: setSelectedTypes,
              options: dynamicTypes.map(([t, c]) => ({ value: t, label: t, count: c })),
            }] : []),
            ...(dynamicCategories.length > 0 ? [{
              key: 'category', label: 'Vehicle Category', type: 'checkbox',
              value: selectedCategories, onChange: setSelectedCategories,
              options: dynamicCategories.map(([cat, c]) => ({ value: cat, label: cat, count: c })),
            }] : []),
            {
              key: 'price', label: 'Price Range (PKR)', type: 'range',
              valueMin: priceMin, onChangeMin: setPriceMin,
              valueMax: priceMax, onChangeMax: setPriceMax,
              placeholderMin: String(priceBounds.min),
              placeholderMax: String(priceBounds.max),
            },
            {
              key: 'capacity', label: 'Min Passengers', type: 'search',
              placeholder: 'Any',
              value: minCapacity, onChange: setMinCapacity,
            },
          ]}
        />

        {/* Right Column: Sort Bar & Transfer Results */}
        <div className={`${transfers.length > 0 ? 'lg:col-span-8 xl:col-span-9' : 'lg:col-span-12'} space-y-4 min-w-0`}>
          {transfers.length > 0 && (
            <div className="flex items-center justify-between gap-2.5 py-1.5 px-0.5 sm:px-1 bg-slate-50/95 backdrop-blur-xs sticky top-20 z-30">
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowMobileFilters(true)}
                  aria-label="Open filters"
                  className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-xs cursor-pointer transition-colors"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Filters</span>
                  {(selectedTypes.length + selectedCategories.length + (priceMin ? 1 : 0) + (priceMax ? 1 : 0) + (minCapacity ? 1 : 0)) > 0 && (
                    <span className="bg-white text-blue-600 text-[10px] font-black rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center">
                      {selectedTypes.length + selectedCategories.length + (priceMin ? 1 : 0) + (priceMax ? 1 : 0) + (minCapacity ? 1 : 0)}
                    </span>
                  )}
                </button>
                <span className="text-xs font-bold text-slate-500 hidden sm:inline">Sort:</span>
                <select value={sortOption} onChange={(e) => setSortOption(e.target.value)} className="px-3 py-1.5 text-xs font-bold bg-white border border-slate-200/90 rounded-xl text-slate-700 shadow-2xs hover:border-blue-500 cursor-pointer outline-none">
                  <option value="price_asc">Price: Low to High</option>
                  <option value="price_desc">Price: High to Low</option>
                  <option value="capacity">Capacity</option>
                </select>
              </div>
              <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200/80 shadow-2xs shrink-0">
                <button type="button" onClick={() => setViewMode('list')} className={`px-2.5 sm:px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${viewMode === 'list' ? 'bg-blue-600 text-white shadow-xs' : 'text-gray-600 hover:bg-gray-100'}`}>
                  <List className="w-3.5 h-3.5" /><span>List</span>
                </button>
                <button type="button" onClick={() => setViewMode('grid')} className={`px-2.5 sm:px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${viewMode === 'grid' ? 'bg-blue-600 text-white shadow-xs' : 'text-gray-600 hover:bg-gray-100'}`}>
                  <LayoutGrid className="w-3.5 h-3.5" /><span>Grid</span>
                </button>
              </div>
            </div>
          )}

          <div className="w-full space-y-4">
            {/* Error / Empty / No search states */}
            {error && (
              <div className="bg-white rounded-2xl shadow-sm border border-amber-200 p-8 sm:p-10 text-center">
                <SearchX className="w-10 h-10 text-amber-400 mx-auto mb-3" />
                <h3 className="text-lg font-bold text-gray-900 mb-2">No Transfers Available</h3>
                <p className="text-gray-600 text-sm mb-4">{typeof error === 'string' ? error : (error?.message || 'No transfer routes found between these locations.')}</p>
                <button onClick={() => setShowModifySearch(true)} className="px-5 py-2.5 bg-gradient-to-r from-[#2563eb] to-[#042770] text-white rounded-xl text-xs font-bold cursor-pointer">
                  Modify Search
                </button>
              </div>
            )}
            {hasSearched && !error && transfers.length === 0 && (
              <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-10 text-center">
                <img src={logo} alt="Telitrip" className="h-10 mb-6 mx-auto opacity-80" />
                <SearchX className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                <h3 className="text-lg font-semibold text-gray-900 mb-2">No Transfers Available</h3>
                <p className="text-gray-500 text-sm mb-1">No transfer services found for this route.</p>
                <ul className="text-gray-400 text-[13px] max-w-sm mx-auto text-left list-disc list-inside space-y-1 mb-5">
                  <li>The route between these locations is not serviced</li>
                  <li>No vehicles available for the selected date/time</li>
                  <li>Try swapping pickup and dropoff locations</li>
                </ul>
                <button onClick={() => navigate('/home')} className="px-5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium cursor-pointer">Search Again</button>
              </div>
            )}
            {!hasSearched && (
              <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-10 text-center">
                <img src={logo} alt="Telitrip" className="h-10 mb-6 mx-auto opacity-80" />
                <Car className="w-10 h-10 text-blue-300 mx-auto mb-3" />
                <h3 className="text-lg font-semibold text-gray-900 mb-2">Search for Transfers</h3>
                <p className="text-gray-500 text-sm mb-5">Use the search form on the home page to find available transfers.</p>
                <button onClick={() => navigate('/home')} className="px-5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium cursor-pointer">Go to Search</button>
              </div>
            )}

            {/* Cards */}
            {!error && transfers.length > 0 && (
              <div className={viewMode === 'grid' ? 'grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4 pb-6' : 'space-y-4 pb-6'}>
                {filteredTransfers.length === 0 && (
                  <div className="bg-white rounded-2xl p-8 text-center border border-gray-100 col-span-full">
                    <p className="text-gray-500 text-sm">No transfers match your filters.</p>
                    <button onClick={clearFilters} className="mt-3 text-blue-600 text-sm font-medium cursor-pointer">Clear Filters</button>
                  </div>
                )}
                {sortedTransfers.map((t, idx) => {
                  const pkrVal = Math.round(getTransferPkr(t));
                  const crossout = pkrVal > 0 && dummyDiscountPercentage > 0 ? getCrossoutPrice(pkrVal, { destinationName: searchInfo?.dropoffName || searchInfo?.pickupName }) : null;
                  const typeLabel = t.transferType === 'PRIVATE' ? 'Private' : t.transferType === 'SHARED' ? 'Shared' : t.transferType || 'Transfer';
                  const details = t.transferDetails || [];
                  const durationInfo = details.find(d => /duration|journey|time|min/i.test(d.name || d.description || ''));
                  const luggageInfo = details.find(d => /luggage|suitcase|bag/i.test(d.name || d.description || ''));
                  const openModal = () => {
                    setSelectedTransfer(t);
                    setModalTab('vehicle');
                    setSelectedExtras({});
                    setClientRemark('');
                  };

                  if (viewMode === 'grid') {
                    return (
                      <div key={idx} onClick={openModal} className="bento-card bg-white rounded-2xl overflow-hidden flex flex-col justify-between group h-full cursor-pointer border border-slate-200/80 shadow-2xs hover:shadow-md transition-shadow text-left">
                        <div>
                          <div className="relative aspect-[16/10] overflow-hidden bg-gradient-to-br from-slate-100 to-slate-200 flex items-center justify-center">
                            <div className="flex flex-col items-center justify-center text-slate-400 gap-1 select-none">
                              <div className="w-9 h-9 rounded-xl bg-white/80 border border-slate-200/80 flex items-center justify-center shadow-2xs">
                                <Car className="w-4 h-4 text-slate-400" />
                              </div>
                              <span className="text-[9px] font-semibold tracking-wide uppercase text-slate-400">{typeLabel}</span>
                            </div>
                            {t.images?.[0] && (
                              <img src={t.images[0]} loading="lazy" decoding="async" alt={t.vehicle} className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" onError={(e) => { e.target.style.display = 'none'; }} />
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent pointer-events-none" />
                            <span className={`absolute top-2 left-2 z-10 text-[9px] sm:text-[10px] px-2 py-0.5 rounded-md font-bold ${t.transferType === 'PRIVATE' ? 'bg-blue-600/90 text-white' : 'bg-amber-500/90 text-white'}`}>{typeLabel}</span>
                          </div>
                          <div className="p-2.5 sm:p-4 space-y-1 sm:space-y-1.5">
                            <h2 className="text-xs sm:text-[15px] font-bold text-gray-900 leading-snug line-clamp-2 group-hover:text-blue-600 transition-colors">{t.contentName || t.vehicle || 'Transfer Vehicle'}</h2>
                            <div className="flex items-center text-gray-500 text-[10px] sm:text-xs gap-1.5 flex-wrap">
                              <span className="text-[9px] sm:text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">{t.category || 'Standard'}</span>
                              {Number(t.vehiclesNumber) > 1 && (
                                <span className="text-[9px] sm:text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">{t.vehiclesNumber}× Vehicles</span>
                              )}
                              <span>{t.minPaxCapacity || 1}–{t.maxPaxCapacity || '?'} pax</span>
                            </div>
                          </div>
                        </div>
                        <div className="p-2.5 sm:p-4 pt-2 border-t border-slate-100 bg-slate-50/70 space-y-2">
                          <div>
                            <span className="text-[9px] uppercase font-bold text-gray-400 block tracking-wider">Total Transfer</span>
                            {crossout && (
                              <div className="flex items-center gap-1 mt-0.5">
                                <span className="text-[9px] font-bold bg-lime-600 text-white px-1.5 py-0.5 rounded-full">-{dummyDiscountPercentage}%</span>
                                <span className="text-[10px] text-red-500 line-through">PKR {Math.round(crossout).toLocaleString()}</span>
                              </div>
                            )}
                            <div className="text-sm sm:text-xl font-black text-slate-900 leading-tight">PKR {pkrVal.toLocaleString()}</div>
                            <div className="text-[9px] sm:text-[10px] text-emerald-600 font-semibold truncate">Taxes & fees included</div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); openModal(); }}
                            className="w-full py-1.5 sm:py-2 px-2 sm:px-3 bg-gradient-to-r from-[#2563eb] to-[#042770] hover:from-[#1d4ed8] hover:to-[#031d56] active:scale-95 text-white rounded-xl text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 shadow-xs transition-all cursor-pointer"
                          >
                            <Car className="w-3.5 h-3.5" />
                            <span>Select Transfer</span>
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div key={idx} onClick={openModal} className="bento-card bg-white rounded-2xl overflow-hidden flex flex-row group border border-slate-200/80 shadow-2xs hover:shadow-md transition-shadow cursor-pointer text-left">
                      {/* Left: Thumbnail (matches HotelSearchResults mobile horizontal card) */}
                      <div className="w-32 min-[420px]:w-36 sm:w-48 md:w-72 relative shrink-0 overflow-hidden bg-gradient-to-br from-slate-100 to-slate-200 self-stretch min-h-[160px] sm:min-h-[180px] md:min-h-0 flex items-center justify-center">
                        <div className="flex flex-col items-center justify-center text-slate-400 gap-1.5 select-none">
                          <div className="w-10 h-10 rounded-xl bg-white/80 border border-slate-200/80 flex items-center justify-center shadow-2xs">
                            <Car className="w-5 h-5 text-slate-400" />
                          </div>
                          <span className="text-[10px] font-semibold tracking-wide uppercase text-slate-400">{typeLabel}</span>
                        </div>
                        {t.images?.[0] && (
                          <img src={t.images[0]} alt={t.vehicle} className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" onError={(e) => { e.target.style.display = 'none'; }} />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent md:hidden pointer-events-none" />
                        <span className={`absolute top-1.5 sm:top-2.5 left-1.5 sm:left-2.5 z-10 text-[8px] sm:text-[10px] px-1.5 sm:px-2.5 py-0.5 rounded-md sm:rounded-lg font-bold ${t.transferType === 'PRIVATE' ? 'bg-blue-600/90 text-white' : 'bg-amber-500/90 text-white'}`}>{typeLabel}</span>
                        {t.cancellationPolicies?.[0]?.amount === 0 && (
                          <div className="hidden sm:block absolute top-2.5 right-2.5 z-10 bg-emerald-600/90 text-white px-2 py-0.5 rounded-full text-[10px] font-bold">Free cancel</div>
                        )}
                      </div>

                      {/* Center Details */}
                      <div className="p-3 sm:p-4 md:p-5 flex-1 min-w-0 flex flex-col justify-between">
                        <div className="space-y-1 sm:space-y-1.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded bg-blue-50 text-blue-700">{t.category || 'Standard'}</span>
                            {Number(t.vehiclesNumber) > 1 && (
                              <span className="text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">{t.vehiclesNumber}× Vehicles</span>
                            )}
                            {t.mustCheckPickupTime && (
                              <span className="text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded bg-amber-50 text-amber-700">Reconfirm Pickup</span>
                            )}
                          </div>
                          <h2 className="text-sm sm:text-base md:text-lg font-bold text-gray-900 leading-snug line-clamp-2 group-hover:text-blue-600 transition-colors">{t.contentName || t.vehicle || 'Transfer Vehicle'}</h2>
                          {searchInfo && (
                            <div className="flex items-center text-gray-500 text-[10px] sm:text-xs truncate">
                              <MapPin className="w-3 sm:w-3.5 h-3 sm:h-3.5 mr-1 text-gray-400 shrink-0" />
                              <span className="truncate">{searchInfo.pickupName || searchInfo.fromCode} → {searchInfo.dropoffName || searchInfo.toCode}</span>
                            </div>
                          )}
                          <div className="flex gap-1 sm:gap-1.5 flex-wrap pt-0.5 sm:pt-1">
                            <span className="text-[9px] sm:text-[10px] px-1.5 sm:px-2 py-0.5 bg-slate-100 text-slate-700 rounded-md font-medium">{t.minPaxCapacity || 1}–{t.maxPaxCapacity || '?'} pax</span>
                            {durationInfo && <span className="hidden sm:inline-flex text-[10px] px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md">{durationInfo.name || durationInfo.description}</span>}
                            {luggageInfo && <span className="hidden sm:inline-flex text-[10px] px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md">{luggageInfo.name || luggageInfo.description}</span>}
                            {t.extras?.length > 0 && <span className="text-[9px] sm:text-[10px] px-1.5 sm:px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded-md font-medium">{t.extras.length} Extras</span>}
                          </div>
                        </div>

                        {/* Mobile-Only Bottom Row (matches HotelSearchResults) */}
                        <div className="flex md:hidden flex-col items-end pt-2 mt-1.5 border-t border-gray-100 w-full">
                          {crossout && (
                            <div className="flex items-center gap-1.5 justify-end">
                              <span className="text-[9px] font-bold bg-lime-600 text-white px-1.5 py-0.5 rounded-full">-{dummyDiscountPercentage}%</span>
                              <span className="text-red-600 line-through text-xs font-bold">PKR {Math.round(crossout).toLocaleString()}</span>
                            </div>
                          )}
                          <span className="text-base sm:text-lg font-black text-slate-900 leading-tight">
                            PKR {pkrVal.toLocaleString()}
                          </span>
                          <div className="text-[10px] text-emerald-600 font-semibold">Taxes & fees included</div>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); openModal(); }}
                            className="mt-2 w-full py-2 px-3 bg-gradient-to-r from-[#2563eb] to-[#042770] hover:from-[#1d4ed8] hover:to-[#031d56] active:scale-95 text-white font-extrabold text-xs rounded-xl shadow-xs flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Car className="w-3.5 h-3.5" />
                            <span>Select Transfer</span>
                          </button>
                        </div>
                      </div>

                      {/* Right: Desktop Pricing & CTA Column (matches HotelSearchResults) */}
                      <div className="hidden md:flex p-4 sm:p-5 md:w-60 bg-slate-50/70 border-l border-gray-100 flex-col justify-between shrink-0 text-right">
                        <div className="space-y-1">
                          <span className="text-[10px] uppercase font-bold text-gray-400 block tracking-wider">Total Transfer</span>
                          {crossout && (
                            <div className="flex items-center justify-end gap-1.5 whitespace-nowrap mt-0.5">
                              <span className="text-[10px] font-bold bg-lime-600 text-white px-1.5 py-0.5 rounded-full">-{dummyDiscountPercentage}%</span>
                              <span className="text-xs text-red-500 line-through whitespace-nowrap">PKR {Math.round(crossout).toLocaleString()}</span>
                            </div>
                          )}
                          <div className="text-xl font-black text-slate-900 leading-tight whitespace-nowrap">
                            PKR {pkrVal.toLocaleString()}
                          </div>
                          <div className="text-[10px] text-emerald-600 font-semibold">Taxes & fees included</div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); openModal(); }}
                          className="w-full px-4 py-2.5 bg-gradient-to-r from-[#2563eb] to-[#042770] hover:from-[#1d4ed8] hover:to-[#031d56] text-white rounded-xl font-bold text-xs shadow-sm transition-all inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <Car className="w-3.5 h-3.5" />Select Transfer
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        </div>
      </main>
        {/* ── Transfer Detail Modal (matches HotelDetailModal) ── */}
        {selectedTransfer && (() => {
          const baseRaw = parseFloat(selectedTransfer.price?.amount ?? selectedTransfer.price?.totalAmount ?? 0);
          const rawCur = (selectedTransfer.price?.currency || selectedTransfer.price?.currencyId || 'EUR').toUpperCase();
          const extrasRaw = Object.entries(selectedExtras).reduce((sum, [type, unit]) => {
            if (!unit) return sum;
            const found = (selectedTransfer.extras || []).find(ex => (ex.type || ex.code) === type);
            return sum + (parseFloat(found?.price?.totalAmount || found?.price?.amount || 0) * unit);
          }, 0);
          const totalRaw = baseRaw + extrasRaw;
          const totalPkr = rawCur === 'PKR' ? Math.round(totalRaw) : Math.round((convert ? convert(totalRaw, rawCur) : null) || totalRaw);
          const crossout = totalPkr > 0 && dummyDiscountPercentage > 0 ? getCrossoutPrice(totalPkr, { destinationName: searchInfo?.dropoffName || searchInfo?.pickupName }) : null;

          return (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[150] flex items-end sm:items-center justify-center" onClick={() => setSelectedTransfer(null)}>
            <div className="relative bg-white w-full sm:max-w-4xl sm:rounded-2xl rounded-t-2xl max-h-[94vh] sm:max-h-[90vh] overflow-hidden flex flex-col shadow-2xl text-left" onClick={(e) => e.stopPropagation()}>
              {/* ── SINGLE NATIVE SCROLL CONTAINER (60fps smooth hero scroll on mobile & desktop, sticky tabs) ── */}
              <div className="overflow-y-auto flex-1 overscroll-contain" style={{ scrollbarWidth: 'thin' }}>
              {/* Dark Hero Header */}
              <div className="relative bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 text-white overflow-hidden min-h-[145px] sm:min-h-[190px] flex flex-col justify-between p-3.5 sm:p-5">
                <div className="absolute inset-0 flex items-center justify-center opacity-10 pointer-events-none">
                  <Car className="w-20 h-20 text-white" />
                </div>
                {selectedTransfer.images?.[0] && (
                  <img src={selectedTransfer.images[0]} alt={selectedTransfer.vehicle} className="absolute inset-0 w-full h-full object-cover select-none" onError={(e) => { e.target.style.display = 'none'; }} />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/60 to-black/40" />
                <div className="relative z-10 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] px-2.5 py-0.5 bg-blue-600/90 text-white rounded-full font-bold uppercase">{selectedTransfer.transferType || 'TRANSFER'}</span>
                    <span className="text-[10px] px-2.5 py-0.5 bg-black/45 text-white rounded-full font-semibold">{selectedTransfer.category || 'Standard'}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {selectedTransfer.images?.length > 0 && (
                      <button type="button" onClick={() => { setGalleryImages(selectedTransfer.images); setGalleryIndex(0); setGalleryOpen(true); }} className="px-2.5 py-1 rounded-full bg-black/50 hover:bg-black/70 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                        <Camera className="w-3.5 h-3.5" />Photos ({selectedTransfer.images.length})
                      </button>
                    )}
                    <button onClick={() => setSelectedTransfer(null)} className="w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 flex items-center justify-center text-white cursor-pointer"><X className="w-4 h-4" /></button>
                  </div>
                </div>
                <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-2 pt-2">
                  <div className="min-w-0 flex-1">
                    <h2 className="text-base sm:text-xl font-extrabold text-white leading-tight drop-shadow truncate">{selectedTransfer.vehicle || 'Transfer Vehicle'}</h2>
                    {searchInfo && (
                      <div className="flex items-center gap-1 text-xs text-white/90 mt-1">
                        <MapPin className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                        <span className="truncate">{searchInfo.pickupName || searchInfo.fromCode} → {searchInfo.dropoffName || searchInfo.toCode}</span>
                      </div>
                    )}
                  </div>
                  <div className="text-left sm:text-right flex-shrink-0">
                    <span className="text-[10px] text-white/75 block uppercase tracking-wider font-semibold">Total</span>
                    {crossout && (
                      <div className="flex items-center sm:justify-end gap-1.5">
                        <span className="text-[10px] font-bold bg-lime-500 text-white px-1.5 py-0.5 rounded-full">-{dummyDiscountPercentage}%</span>
                        <span className="text-xs text-red-300 line-through">PKR {Math.round(crossout).toLocaleString()}</span>
                      </div>
                    )}
                    <div className="text-lg sm:text-2xl font-black text-white leading-tight drop-shadow">PKR {totalPkr.toLocaleString()}</div>
                  </div>
                </div>
              </div>

              {/* Sticky Horizontal Tab Bar */}
              <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-gray-200 px-3 sm:px-6 flex items-center justify-between gap-2 shadow-2xs">
                <div className="flex items-center gap-1 sm:gap-2 overflow-x-auto min-w-0 flex-1" style={{ scrollbarWidth: 'none' }}>
                  {[
                    { id: 'vehicle', label: 'Vehicle & Extras' },
                    { id: 'route', label: 'Route & Pickup' },
                    { id: 'policies', label: 'Policies & Remarks' }
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setModalTab(tab.id)}
                      className={`px-2.5 sm:px-4 py-2.5 sm:py-3 text-xs font-bold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${modalTab === tab.id ? 'border-blue-600 text-blue-600 bg-blue-50/30' : 'border-transparent text-gray-500 hover:text-gray-900'}`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTransfer(null)}
                  className="w-7 h-7 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-600 shrink-0 cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Tab Body */}
              <div className="p-4 sm:p-5 space-y-4">
                {modalTab === 'vehicle' && (
                  <>
                    {selectedTransfer.mustCheckPickupTime && (
                      <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 space-y-1">
                        <div className="font-bold flex items-center gap-1.5"><Clock className="w-4 h-4 text-amber-600" />Pickup Time Reconfirmation Required</div>
                        <p>
                          You must reconfirm your exact pickup time via{' '}
                          <a href={selectedTransfer.checkPickup?.url || 'https://www.checkpickup.com'} target="_blank" rel="noopener noreferrer" className="underline font-bold">
                            checkpickup.com
                          </a>{' '}
                          {selectedTransfer.checkPickup?.hoursBeforeConsultingMin
                            ? `between ${selectedTransfer.checkPickup.hoursBeforeConsultingMin}h and ${selectedTransfer.checkPickup.hoursBeforeConsultingMax || 24}h before service.`
                            : 'prior to departure.'}
                        </p>
                      </div>
                    )}

                    {Array.isArray(selectedTransfer.extras) && selectedTransfer.extras.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Optional Extras</div>
                        {selectedTransfer.extras.map((ex, ei) => {
                          const exType = ex.type || ex.code || `EXTRA_${ei}`;
                          const unit = selectedExtras[exType] || 0;
                          const exAmt = parseFloat(ex.price?.totalAmount || ex.price?.amount || 0);
                          const exPkr = formatPKR(exAmt, ex.price?.currencyId || rawCur) || `PKR ${Math.round(exAmt).toLocaleString()}`;
                          return (
                            <div key={exType} className="flex items-center justify-between p-3 rounded-xl border border-gray-200 bg-slate-50/70">
                              <div className="min-w-0 pr-3">
                                <div className="text-xs font-bold text-gray-800">{ex.name || exType}</div>
                                {ex.description && <div className="text-[11px] text-gray-500 line-clamp-1">{ex.description}</div>}
                                <div className="text-[11px] font-semibold text-blue-600 mt-0.5">{exPkr} / unit</div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button type="button" onClick={() => setSelectedExtras(p => ({ ...p, [exType]: Math.max(0, (p[exType] || 0) - 1) }))} className="w-7 h-7 rounded-lg border border-gray-300 bg-white text-gray-700 font-bold cursor-pointer">-</button>
                                <span className="text-xs font-bold w-4 text-center">{unit}</span>
                                <button type="button" onClick={() => setSelectedExtras(p => ({ ...p, [exType]: Math.min(ex.maxUnits || 10, (p[exType] || 0) + 1) }))} className="w-7 h-7 rounded-lg border border-gray-300 bg-white text-gray-700 font-bold cursor-pointer">+</button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-3.5 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Plane className="w-4 h-4 text-amber-600 shrink-0" />
                          <p className="text-xs font-bold text-amber-900">Transport Details Required</p>
                        </div>
                        <select value={transportType} onChange={(e) => setTransportType(e.target.value)} className="text-xs font-bold px-2.5 py-1 rounded-lg border border-amber-300 bg-white text-gray-800">
                          <option value="FLIGHT">Flight (IATA)</option>
                          <option value="TRAIN">Train (Station)</option>
                          <option value="CRUISE">Cruise (Port)</option>
                        </select>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-gray-600 mb-1">{transportType} Number *</label>
                          <input type="text" value={flightCode} onChange={(e) => setFlightCode(e.target.value.toUpperCase().slice(0, 7))} placeholder="e.g. EK203" maxLength={7} className="w-full px-2.5 py-2 text-xs bg-white border border-gray-300 rounded-lg outline-none focus:ring-1 focus:ring-blue-500" />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-gray-600 mb-1">{isDeparture ? 'Departure' : 'Arrival'} Time *</label>
                          <input type="time" value={flightTime} onChange={(e) => setFlightTime(e.target.value)} className="w-full px-2.5 py-2 text-xs bg-white border border-gray-300 rounded-lg outline-none focus:ring-1 focus:ring-blue-500" />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-gray-600 mb-1">Company (Optional)</label>
                          <input type="text" value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="e.g. Emirates / MSC" className="w-full px-2.5 py-2 text-xs bg-white border border-gray-300 rounded-lg outline-none focus:ring-1 focus:ring-blue-500" />
                        </div>
                      </div>
                      {searchInfo?.tripType === 'round_trip' && (
                        <div className="border-t border-amber-200 pt-2.5">
                          <p className="text-[11px] font-semibold text-gray-700 mb-2">Return Leg: {searchInfo?.dropoffName || searchInfo?.toCode} → {searchInfo?.pickupName || searchInfo?.fromCode}</p>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] font-semibold text-gray-600 mb-1">Return {transportType} Number *</label>
                              <input type="text" value={returnFlightCode} onChange={(e) => setReturnFlightCode(e.target.value.toUpperCase().slice(0, 7))} placeholder="e.g. EK204" maxLength={7} className="w-full px-2.5 py-2 text-xs bg-white border border-gray-300 rounded-lg outline-none focus:ring-1 focus:ring-blue-500" />
                            </div>
                            <div>
                              <label className="block text-[10px] font-semibold text-gray-600 mb-1">Return Time *</label>
                              <input type="time" value={returnFlightTime} onChange={(e) => setReturnFlightTime(e.target.value)} className="w-full px-2.5 py-2 text-xs bg-white border border-gray-300 rounded-lg outline-none focus:ring-1 focus:ring-blue-500" />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-1">Client Remarks (Optional)</label>
                      <input type="text" value={clientRemark} onChange={(e) => setClientRemark(e.target.value)} placeholder="Special instructions for the driver..." className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:ring-1 focus:ring-blue-500" />
                    </div>
                  </>
                )}

                {modalTab === 'route' && (
                  <div className="space-y-3 text-xs">
                    {selectedTransfer.pickupInformation && (
                      <div className="bg-slate-50 p-3.5 rounded-xl space-y-1.5">
                        <div className="font-bold text-gray-800">Pickup Information</div>
                        <p className="text-gray-600">{selectedTransfer.pickupInformation?.pickup?.description || `${selectedTransfer.pickupInformation?.from?.description || ''} → ${selectedTransfer.pickupInformation?.to?.description || ''}`}</p>
                        {selectedTransfer.pickupInformation?.pickup?.time && (
                          <p className="text-blue-700 font-semibold">Pickup Time: {selectedTransfer.pickupInformation.pickup.time}</p>
                        )}
                      </div>
                    )}
                    {selectedTransfer.transferDetails?.length > 0 && (
                      <div className="bg-slate-50 p-3.5 rounded-xl space-y-1.5">
                        <div className="font-bold text-gray-800">Service Details</div>
                        {selectedTransfer.transferDetails.map((d, i) => (
                          <div key={i} className="flex items-start gap-2 text-gray-600">
                            <CheckCircle className="w-3.5 h-3.5 text-emerald-500 mt-0.5 shrink-0" />
                            <span>{d.description || d.name}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {modalTab === 'policies' && (
                  <div className="space-y-3 text-xs">
                    {selectedTransfer.cancellationPolicies?.length > 0 && (
                      <div className="bg-slate-50 p-3.5 rounded-xl space-y-1">
                        <div className="font-bold text-gray-800">Cancellation Policy</div>
                        {selectedTransfer.cancellationPolicies.map((cp, ci) => (
                          <p key={ci} className="text-gray-600">
                            {parseFloat(cp.amount) === 0 ? 'Free cancellation available' : `Fee: ${cp.currencyId || rawCur} ${cp.amount}`}{cp.from ? ` (from ${cp.from})` : ''}
                          </p>
                        ))}
                      </div>
                    )}
                    {selectedTransfer.remarks?.length > 0 && (
                      <div className="bg-slate-50 p-3.5 rounded-xl space-y-1.5">
                        <div className="font-bold text-gray-800">Transfer Remarks</div>
                        {selectedTransfer.remarks.map((r, i) => (
                          <p key={i} className={r.mandatory ? 'text-red-600 font-medium' : 'text-gray-600'}>• {r.description}</p>
                        ))}
                      </div>
                    )}
                    <div className="bg-slate-50 p-3.5 rounded-xl text-blue-700 font-semibold">
                      Bookable and payable by Hotelbeds
                    </div>
                  </div>
                )}
              </div>
              </div>

              {/* Sticky Bottom Dock */}
              <div className="flex-shrink-0 p-3 px-4 sm:p-4 sm:px-6 bg-white border-t border-gray-200 flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-3">
                <div className="flex items-center justify-between sm:block w-full sm:w-auto text-left">
                  <span className="text-[11px] sm:text-xs text-gray-500 block truncate max-w-[180px] sm:max-w-[260px]">
                    {selectedTransfer.vehicle} · {selectedTransfer.category || 'Standard'}
                  </span>
                  <div className="flex items-baseline gap-1.5 sm:gap-2 shrink-0">
                    {crossout && (
                      <>
                        <span className="text-[10px] font-bold bg-lime-600 text-white px-1.5 py-0.5 rounded-full">-{dummyDiscountPercentage}%</span>
                        <span className="text-xs text-red-500 line-through">PKR {Math.round(crossout).toLocaleString()}</span>
                      </>
                    )}
                    <span className="text-lg sm:text-2xl font-black text-transparent bg-clip-text bg-gradient-to-r from-[#2563eb] to-[#042770]">PKR {totalPkr.toLocaleString()}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleAddToCart(selectedTransfer)}
                  disabled={!flightCode.trim() || !flightTime || (searchInfo?.tripType === 'round_trip' && (!returnFlightCode.trim() || !returnFlightTime))}
                  className="w-full sm:w-auto px-6 py-2.5 bg-gradient-to-r from-[#2563eb] to-[#042770] hover:from-[#1d4ed8] hover:to-[#031d56] text-white rounded-xl font-bold text-xs shadow-md transition-all inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <ShoppingCart className="w-4 h-4" /> Add to Cart
                </button>
              </div>
            </div>
          </div>
          );
        })()}

        {/* Gallery */}
        {galleryOpen && galleryImages.length > 0 && (
          <div className="fixed inset-0 bg-black/95 z-[200] flex items-center justify-center" onClick={() => setGalleryOpen(false)}>
            <button onClick={() => setGalleryOpen(false)} className="absolute top-4 right-4 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white z-10 cursor-pointer"><X className="w-6 h-6" /></button>
            <button onClick={(e) => { e.stopPropagation(); setGalleryIndex(i => (i - 1 + galleryImages.length) % galleryImages.length); }} className="absolute left-2 sm:left-4 p-2 rounded-full bg-black/50 hover:bg-black/70 text-white z-10 cursor-pointer"><ChevronLeft className="w-6 h-6 sm:w-8 sm:h-8" /></button>
            <img src={galleryImages[galleryIndex]} alt="" className="max-h-[82vh] max-w-[92vw] object-contain rounded-lg" onClick={(e) => e.stopPropagation()} />
            <button onClick={(e) => { e.stopPropagation(); setGalleryIndex(i => (i + 1) % galleryImages.length); }} className="absolute right-2 sm:right-4 p-2 rounded-full bg-black/50 hover:bg-black/70 text-white z-10 cursor-pointer"><ChevronRight className="w-6 h-6 sm:w-8 sm:h-8" /></button>
            <div className="absolute bottom-4 text-white/70 text-sm">{galleryIndex + 1} / {galleryImages.length}</div>
          </div>
        )}

      <Footer />
    </div>
    </>
  );
};

export default TransferSearch;
