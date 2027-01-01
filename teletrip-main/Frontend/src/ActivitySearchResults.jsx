import React, { useEffect, useState, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import DOMPurify from 'dompurify';
import { getApiUrl } from './utils/apiConfig';
import { optimizeHotelImage } from './utils/imageOptimizer';
import { Loader2, MapPin, Calendar, Users, Filter, SlidersHorizontal, Star, Clock, Search, X, ChevronDown, ChevronLeft, ChevronRight, ShoppingCart, CheckCircle, Compass, List, LayoutGrid, Camera, ImageIcon } from 'lucide-react';
import Header from './components/Header';
import ActivePromoBanner from './components/ActivePromoBanner';
import Footer from './components/Footer';
import { useCart } from './components/CartSystem';
import { useCurrency } from './context/CurrencyContext';
import HotelSearchForm from './components/HotelSearchForm';
import MobileFilters from './components/MobileFilters';
import SearchLoadingScreen from './components/SearchLoadingScreen';
import AnimatedIcon from './components/common/AnimatedIcon';
import logo from './images/Telitrip-Logo.png';
const ActivitySearchResults = () => {
  const [searchParams] = useSearchParams();
  const { addToCart } = useCart();
  const { formatPKR, convert, dummyDiscountPercentage = 0, getCrossoutPrice } = useCurrency();

  const destination = searchParams.get('destination');
  const country = searchParams.get('country');
  const from = searchParams.get('from');
  const to = searchParams.get('to');
  const adults = searchParams.get('adults') || '2';
  const childrenCount = parseInt(searchParams.get('children') || '0', 10) || 0;
  const childAgesRaw = searchParams.get('childAges') || '';
  const paxesArray = useMemo(() => {
    const list = Array(Math.max(1, parseInt(adults, 10) || 1)).fill(null).map(() => ({ age: 30 }));
    if (childrenCount > 0) {
      const ages = childAgesRaw.split(',').map((a) => parseInt(a, 10)).filter((n) => !isNaN(n));
      for (let i = 0; i < childrenCount; i++) {
        list.push({ age: ages[i] ?? 8 });
      }
    }
    return list;
  }, [adults, childrenCount, childAgesRaw]);

  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [selectedActivity, setSelectedActivity] = useState(null);
  const [modalTab, setModalTab] = useState('packages');
  const [sortOption, setSortOption] = useState('default');
  const [viewMode, setViewMode] = useState('list');
  const [showMoreFilters, setShowMoreFilters] = useState({});
  const [showModifySearch, setShowModifySearch] = useState(false);

  // Listen for Search tab press from BottomNavBar
  useEffect(() => {
    const handler = () => setShowModifySearch(s => !s);
    window.addEventListener('toggleModifySearch', handler);
    return () => window.removeEventListener('toggleModifySearch', handler);
  }, []);
  const [notification, setNotification] = useState({ show: false, message: '' });
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [galleryImages, setGalleryImages] = useState([]);
  const [activityDetail, setActivityDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [selectedModality, setSelectedModality] = useState(null);
  const [selectedRateDetail, setSelectedRateDetail] = useState(null);
  const [selectedSession, setSelectedSession] = useState(null);
  const [selectedLanguage, setSelectedLanguage] = useState(null);
  const [questionAnswers, setQuestionAnswers] = useState({});
  const [selectedTime, setSelectedTime] = useState(null);
  const [selectedDate, setSelectedDate] = useState(from);

  // Filter states
  const [nameSearch, setNameSearch] = useState('');
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [selectedDaytimes, setSelectedDaytimes] = useState([]);
  const [selectedRecommended, setSelectedRecommended] = useState([]);
  const [selectedSuppliers, setSelectedSuppliers] = useState([]);
  const [selectedVoucherTypes, setSelectedVoucherTypes] = useState([]);
  const [selectedServices, setSelectedServices] = useState([]);
  const [priceMin, setPriceMin] = useState('');
  const [priceMax, setPriceMax] = useState('');
  const [expandedSections, setExpandedSections] = useState({
    name: true,
    categories: true,
    daytime: true,
    recommended: true,
    supplier: true,
    voucherValidity: true,
    services: true,
    price: true,
  });

  const API_BASE_URL = getApiUrl();

  useEffect(() => {
    let cancelled = false;
    const fetchActivities = async () => {
      try {
        setLoading(true);
        setActivities([]);
        const siteToken = localStorage.getItem('telitrip_site_access_token');
        const userToken = localStorage.getItem('token');
        const headers = { 'Content-Type': 'application/json' };
        if (siteToken) headers['x-site-access-token'] = siteToken;
        if (userToken) headers.Authorization = `Bearer ${userToken}`;
        const response = await fetch(`${API_BASE_URL}/activities/search`, {
          method: 'POST',
          credentials: 'include',
          headers,
          body: JSON.stringify({
            destination,
            country,
            from,
            to,
            paxes: paxesArray,
            language: 'en'
          })
        });

        if (response.status === 401 || response.status === 403) {
          if (!cancelled) {
            setError('Please sign in with an authorized account to search and book activities.');
          }
          return;
        }

        const data = await response.json();
        if (!cancelled) {
          if (data.success) {
            setActivities(data.data.activities || []);
          } else {
            setError(data.error);
          }
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    if (destination && from && to) fetchActivities();
    return () => { cancelled = true; };
  }, [destination, country, from, to, adults]);

  const toggleSection = (section) => {
    setExpandedSections(prev => ({ ...prev, [section]: !prev[section] }));
  };

  // Fetch activity detail when modal opens
  useEffect(() => {
    if (!selectedActivity) {
      setActivityDetail(null);
      setSelectedModality(null);
      setSelectedRateDetail(null);
      setSelectedSession(null);
      setSelectedLanguage(null);
      setQuestionAnswers({});
      setSelectedTime(null);
      setModalTab('packages');
      setSelectedDate(from);
      return;
    }
    const fetchDetail = async () => {
      setLoadingDetail(true);
      try {
        const siteToken = localStorage.getItem('telitrip_site_access_token');
        const headers = {};
        if (siteToken) headers['x-site-access-token'] = siteToken;
        const res = await fetch(`${API_BASE_URL}/activities/detail/${selectedActivity.code}?from=${from}&to=${to}&language=en&paxes=${encodeURIComponent(JSON.stringify(paxesArray))}`, {
          credentials: 'include',
          headers
        });
        if (res.ok) {
          const data = await res.json();
          if (data.success) setActivityDetail(data.data);
        }
      } catch (err) { console.error('Detail fetch error:', err); }
      finally { setLoadingDetail(false); }
    };
    fetchDetail();
  }, [selectedActivity]);

  const clearFilters = () => {
    setNameSearch('');
    setSelectedCategories([]);
    setSelectedDaytimes([]);
    setSelectedRecommended([]);
    setSelectedSuppliers([]);
    setSelectedVoucherTypes([]);
    setSelectedServices([]);
    setPriceMin('');
    setPriceMax('');
  };

  const getModalityPricingTotal = (activity, modality = null, pricing = null, adultsCount = adults) => {
    const selectedPricing = pricing || modality?.pricing?.find(p => p.paxType === 'ADULT') || modality?.pricing?.[0];
    const rateTotalObj = selectedRateDetail?.totalAmount || modality?.rateDetails?.[0]?.totalAmount || null;
    const rateTotalAmt = rateTotalObj?.amount != null ? parseFloat(rateTotalObj.amount) : NaN;
    const hasExactRateTotal = Boolean(modality && !pricing && Number.isFinite(rateTotalAmt) && rateTotalAmt > 0);
    const rawUnitOrTotal = hasExactRateTotal
      ? rateTotalAmt
      : parseFloat(selectedPricing?.amount ?? activity?.pricing?.amount ?? 0);
    const rawCurrency = (
      (hasExactRateTotal ? (rateTotalObj?.currency || activityDetail?.currency) : null) ||
      selectedPricing?.currency ||
      activity?.pricing?.currency ||
      'EUR'
    ).toUpperCase();
    const isTotalRate = hasExactRateTotal || Boolean(selectedPricing?.rateKey && !selectedPricing?.paxType);
    const paxCount = Math.max(1, parseInt(adultsCount) || 1);
    const rawTotal = isTotalRate ? rawUnitOrTotal : rawUnitOrTotal * paxCount;
    const pkrTotal = rawCurrency === 'PKR'
      ? Math.round(rawTotal)
      : Math.round((convert ? convert(rawTotal, rawCurrency) : null) || rawTotal);
    return { selectedPricing, rawUnitOrTotal, rawCurrency, isTotalRate, paxCount, rawTotal, pkrTotal };
  };

  const handleAddActivityToCart = (activity, modality = null, pricing = null, time = null) => {
    const { rawCurrency, paxCount, rawTotal, pkrTotal } = getModalityPricingTotal(activity, modality, pricing, adults);
    const activeRateKey = selectedRateDetail?.rateKey || modality?.rateDetails?.[0]?.rateKey || pricing?.rateKey || null;
    const formattedAnswers = (modality?.questions || [])
      .map((q) => ({
        question: { code: q.code, text: q.text },
        answer: (questionAnswers[q.code] || '').trim()
      }))
      .filter((a) => a.answer);

    addToCart({
      id: `activity-${activity.code}-${modality?.code || 'default'}-${selectedDate}-${time || selectedSession?.code || ''}`,
      type: 'activity',
      name: activity.name,
      code: activity.code,
      activityCode: activity.code,
      modalityCode: modality?.code || null,
      rateKey: activeRateKey,
      session: selectedSession || null,
      language: selectedLanguage || null,
      answers: formattedAnswers,
      comments: modality?.comments || [],
      cancellationPolicies: modality?.cancellationPolicies || activityDetail?.cancellationPolicies || [],
      price: pkrTotal,
      totalPrice: pkrTotal,
      pricePkr: pkrTotal,
      currency: 'PKR',
      originalAmount: rawTotal,
      originalCurrency: rawCurrency,
      checkIn: selectedDate,
      checkOut: to,
      from: selectedDate,
      to: to,
      guests: paxesArray.length,
      adults: parseInt(adults, 10) || 1,
      children: childrenCount,
      paxes: paxesArray,
      destination: activity.destination,
      country: activity.country,
      category: activity.activityFactsheetType,
      supplier: activity.supplier,
      thumbnail: activity.images?.[0],
      modalityName: modality?.name || activity.activityFactsheetType || 'Standard',
      selectedTime: time || selectedSession?.name || null,
      selectedDate: selectedDate,
      duration: modality?.duration || (activity.scheduling?.duration?.value ? `${activity.scheduling.duration.value}h` : null),
      addedAt: new Date().toISOString(),
    });
    setSelectedActivity(null);
    setNotification({ show: true, message: `${activity.name} added to cart!` });
    setTimeout(() => setNotification({ show: false, message: '' }), 3000);
    window.dispatchEvent(new CustomEvent('openCart'));
  };

  // Dynamic filter options from data
  const dynamicCategories = [...new Set(activities.map(a => a.activityFactsheetType).filter(Boolean))].sort();
  
  // Daytime options matching Hotelbeds B2B: Full day, Morning, Afternoon, Evening, Flexible
  const daytimeOptions = ['Full day', 'Morning', 'Afternoon', 'Evening', 'Flexible'];
  
  const dynamicRecommended = [...new Set(activities.flatMap(a => {
    const groups = [];
    if (a.segmentationGroups && Array.isArray(a.segmentationGroups)) {
      a.segmentationGroups.forEach(g => {
        if (g.segments) g.segments.forEach(s => { if (s.name) groups.push(s.name); });
        if (g.name) groups.push(g.name);
      });
    }
    if (groups.length === 0) {
      const text = ((a.name || '') + ' ' + (a.summary || '')).toLowerCase();
      if (text.includes('family') || text.includes('kid')) groups.push('Families');
      if (text.includes('couple') || text.includes('romantic')) groups.push('Couples');
      if (text.includes('youth') || text.includes('young')) groups.push('Youth');
      if (text.includes('senior')) groups.push('Senior');
    }
    return groups;
  }))].filter(Boolean).sort();

  const dynamicSuppliers = [...new Set(activities.map(a => a.supplier).filter(Boolean))].sort();
  const dynamicVoucherTypes = [...new Set(activities.map(a => a.voucherType).filter(Boolean))].sort();
  const dynamicServices = [...new Set(activities.flatMap(a => {
    const svcs = [];
    if (a.services && Array.isArray(a.services)) svcs.push(...a.services);
    const text = ((a.name || '') + ' ' + (a.summary || '') + ' ' + (a.description || '')).toLowerCase();
    if (text.includes('private')) svcs.push('Private');
    if (text.includes('small group')) svcs.push('Small group');
    if (text.includes('wheelchair') || text.includes('accessible')) svcs.push('Wheelchair accessible');
    return svcs;
  }))].filter(Boolean).sort();

  // Count helpers
  const countCat = (c) => activities.filter(a => a.activityFactsheetType === c).length;
  const countDaytime = (d) => activities.filter(a => getActivityDaytimes(a).has(d)).length;
  const countRec = (r) => activities.filter(a => getActivityRecommended(a).has(r)).length;
  const countSupplier = (s) => activities.filter(a => a.supplier === s).length;
  const countVoucher = (v) => activities.filter(a => a.voucherType === v).length;
  const countService = (s) => activities.filter(a => getActivityServices(a).has(s)).length;

  // Derive daytime tag for a single activity
  const getActivityDaytimes = (activity) => {
    const times = new Set();
    const sched = activity.scheduling;
    const name = (activity.name || '').toLowerCase();
    const desc = (activity.description || '').toLowerCase();
    const text = name + ' ' + desc;
    
    if (sched?.duration?.hours >= 6) times.add('Full day');
    if (text.includes('morning') || text.includes('sunrise')) times.add('Morning');
    if (text.includes('afternoon')) times.add('Afternoon');
    if (text.includes('evening') || text.includes('night') || text.includes('sunset')) times.add('Evening');
    if (text.includes('flexible') || (sched && !sched.duration)) times.add('Flexible');
    if (sched?.duration?.hours && sched.duration.hours >= 3 && sched.duration.hours < 6) {
      if (!times.has('Morning') && !times.has('Afternoon')) times.add('Morning');
    }
    if (times.size === 0) times.add('Flexible');
    return times;
  };

  const getActivityRecommended = (activity) => {
    const groups = new Set();
    if (activity.segmentationGroups && Array.isArray(activity.segmentationGroups)) {
      activity.segmentationGroups.forEach(g => {
        if (g.segments) g.segments.forEach(s => { if (s.name) groups.add(s.name); });
        if (g.name) groups.add(g.name);
      });
    }
    if (groups.size === 0) {
      const text = ((activity.name || '') + ' ' + (activity.summary || '')).toLowerCase();
      if (text.includes('family') || text.includes('kid')) groups.add('Families');
      if (text.includes('couple') || text.includes('romantic')) groups.add('Couples');
      if (text.includes('youth') || text.includes('young')) groups.add('Youth');
      if (text.includes('senior')) groups.add('Senior');
    }
    return groups;
  };

  const getActivityServices = (activity) => {
    const svcs = new Set();
    if (activity.services && Array.isArray(activity.services)) activity.services.forEach(s => svcs.add(s));
    const text = ((activity.name || '') + ' ' + (activity.summary || '') + ' ' + (activity.description || '')).toLowerCase();
    if (text.includes('private')) svcs.add('Private');
    if (text.includes('small group')) svcs.add('Small group');
    if (text.includes('wheelchair') || text.includes('accessible')) svcs.add('Wheelchair accessible');
    return svcs;
  };

  // Compute price bounds from all activities for slider (in PKR)
  const priceBounds = useMemo(() => {
    if (!activities.length) return { min: 0, max: 50000 };
    const pricesPkr = activities
      .map(a => {
        const raw = parseFloat(a.pricing?.amount || 0);
        if (!raw || raw <= 0) return 0;
        const cur = (a.pricing?.currency || 'EUR').toUpperCase();
        return cur === 'PKR' ? raw : (convert ? (convert(raw, cur) || raw) : raw);
      })
      .filter(p => p > 0);
    if (!pricesPkr.length) return { min: 0, max: 50000 };
    return { min: Math.floor(Math.min(...pricesPkr)), max: Math.ceil(Math.max(...pricesPkr)) };
  }, [activities, convert]);

  const filteredActivities = useMemo(() => activities.filter(a => {
    if (nameSearch && !a.name.toLowerCase().includes(nameSearch.toLowerCase())) return false;
    if (selectedCategories.length > 0 && !selectedCategories.includes(a.activityFactsheetType)) return false;
    if (selectedDaytimes.length > 0) { const times = getActivityDaytimes(a); if (!selectedDaytimes.some(d => times.has(d))) return false; }
    if (selectedRecommended.length > 0) { const recs = getActivityRecommended(a); if (!selectedRecommended.some(r => recs.has(r))) return false; }
    if (selectedSuppliers.length > 0 && !selectedSuppliers.includes(a.supplier)) return false;
    if (selectedVoucherTypes.length > 0 && !selectedVoucherTypes.includes(a.voucherType)) return false;
    if (selectedServices.length > 0) { const svcs = getActivityServices(a); if (!selectedServices.some(s => svcs.has(s))) return false; }
    const price = parseFloat(a.pricing?.amount || 0);
    const cur = (a.pricing?.currency || 'EUR').toUpperCase();
    const pricePkr = cur === 'PKR' ? price : (convert ? (convert(price, cur) || price) : price);
    if (priceMin && pricePkr < parseFloat(priceMin)) return false;
    if (priceMax && pricePkr > parseFloat(priceMax)) return false;
    return true;
  }), [activities, nameSearch, selectedCategories, selectedDaytimes, selectedRecommended, selectedSuppliers, selectedVoucherTypes, selectedServices, priceMin, priceMax, convert]);

  const sortedActivities = useMemo(() => [...filteredActivities].sort((a, b) => {
    const getPkr = (act) => {
      const amt = parseFloat(act.pricing?.amount || 0);
      const cur = (act.pricing?.currency || 'EUR').toUpperCase();
      return cur === 'PKR' ? amt : (convert ? (convert(amt, cur) || amt) : amt);
    };
    if (sortOption === 'priceLow') return getPkr(a) - getPkr(b);
    if (sortOption === 'priceHigh') return getPkr(b) - getPkr(a);
    if (sortOption === 'name') return (a.name || '').localeCompare(b.name || '');
    return 0;
  }), [filteredActivities, sortOption, convert]);

  if (loading) {
    return (
      <>
        <Header />
        <SearchLoadingScreen type="activities" />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col">
      <Header />
      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 pt-20 sm:pt-24 pb-16 space-y-4">
        <ActivePromoBanner />
        {/* ── TOP SEARCH SUMMARY CAPSULE & MODIFIABLE SEARCH FORM (matches HotelSearchResults) ── */}
        <div className="relative z-40 w-full">
          <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 font-bold shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div className="min-w-0 text-left">
                <div className="text-sm font-extrabold text-gray-900 truncate">
                  {destination || 'Dubai'}{country ? `, ${country}` : ''}
                </div>
                <div className="text-xs text-gray-500 truncate flex items-center gap-1.5 flex-wrap">
                  <span>{from} → {to}</span>
                  <span>·</span>
                  <span>{adults} Adults{childrenCount > 0 ? `, ${childrenCount} Children` : ''}</span>
                </div>
                <div className="text-[11px] sm:text-xs font-bold text-blue-600 mt-1 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0"></span>
                  <span>Showing {sortedActivities.length} verified {destination || 'Dubai'} activities</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowModifySearch(s => !s)}
              className={`px-4 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-1.5 select-none ${showModifySearch ? 'bg-blue-600 text-white shadow-xs' : 'bg-gray-100 hover:bg-gray-200 text-gray-800'}`}
            >
              <span>{showModifySearch ? 'Close' : 'Modify Search'}</span>
            </button>
          </div>
          {showModifySearch && (
            <div className="mt-3 p-3 sm:p-5 bg-white rounded-3xl shadow-lg border border-slate-200/90">
              <HotelSearchForm defaultTab="experiences" variant="light" onSearch={() => setShowModifySearch(false)} />
            </div>
          )}
        </div>

        {/* ── MAIN 12-COLUMN RESPONSIVE GRID (matches HotelSearchResults) ── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Filter Sidebar (Desktop Sticky) */}
          <div className="hidden lg:block lg:col-span-4 xl:col-span-3 self-start sticky top-24 z-20">
            <aside className="w-full bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 space-y-4 shadow-2xs text-left max-h-[calc(100vh-7rem)] overflow-y-auto" style={{scrollbarWidth:'thin',scrollbarColor:'#e5e7eb transparent'}}>
              <div className="flex justify-between items-center pb-3 border-b border-gray-100">
                <span className="text-sm font-extrabold text-gray-900">Filters</span>
                <button onClick={clearFilters} className="text-xs text-blue-600 hover:text-blue-700 font-bold cursor-pointer">Reset all</button>
              </div>

              {/* 1. Search by Activity Name */}
              <div className="py-4 border-b border-gray-100">
                <button onClick={() => toggleSection('name')} className="flex items-center justify-between w-full cursor-pointer">
                  <span className="text-[13px] font-semibold text-gray-800">Activity Name</span>
                  {expandedSections.name ? <ChevronDown className="w-3.5 h-3.5 text-gray-400 transition-transform duration-200 rotate-180" /> : <ChevronDown className="w-3.5 h-3.5 text-gray-400 transition-transform duration-200" />}
                </button>
                {expandedSections.name && (
                  <div className="relative mt-2.5">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                    <input type="text" value={nameSearch} onChange={(e) => setNameSearch(e.target.value)} placeholder="Search activity..." className="w-full pl-8 pr-3 py-1.5 text-[13px] border border-gray-200 rounded-md bg-gray-50/50 focus:bg-white focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all" />
                  </div>
                )}
              </div>

              {/* 2. Categories */}
              {dynamicCategories.length > 0 && (
                <div className="py-4 border-b border-gray-100">
                  <button onClick={() => toggleSection('categories')} className="flex items-center justify-between w-full cursor-pointer">
                    <span className="text-[13px] font-semibold text-gray-800">Categories</span>
                    {expandedSections.categories ? <ChevronDown className="w-3.5 h-3.5 text-gray-400 transition-transform duration-200 rotate-180" /> : <ChevronDown className="w-3.5 h-3.5 text-gray-400 transition-transform duration-200" />}
                  </button>
                  {expandedSections.categories && (
                    <div className="mt-3 space-y-2.5">
                      {(showMoreFilters.categories ? dynamicCategories : dynamicCategories.slice(0, 5)).map(cat => (
                        <label key={cat} className="w-full flex flex-row items-start justify-start gap-3 py-1 cursor-pointer group">
                          <input
                            type="checkbox"
                            checked={selectedCategories.includes(cat)}
                            onChange={() => setSelectedCategories(prev => prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat])}
                            className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 focus:ring-offset-0 cursor-pointer"
                          />
                          <span className="text-[13px] text-gray-600 group-hover:text-gray-900 transition-colors flex-1 text-left whitespace-normal break-words leading-snug">{cat}</span><span className="text-[11px] text-gray-400">{countCat(cat)}</span>
                        </label>
                      ))}
                      {dynamicCategories.length > 5 && (
                        <button type="button" onClick={() => setShowMoreFilters(prev => ({ ...prev, categories: !prev.categories }))} className="text-xs font-semibold text-blue-600 hover:text-blue-700 pt-1 cursor-pointer">
                          {showMoreFilters.categories ? 'Show less' : `Show more (${dynamicCategories.length - 5})`}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* 3. Daytime */}
              <div className="py-4 border-b border-gray-100">
                <button onClick={() => toggleSection('daytime')} className="flex items-center justify-between w-full cursor-pointer">
                  <span className="text-[13px] font-semibold text-gray-800">Daytime</span>
                  {expandedSections.daytime ? <ChevronDown className="w-3.5 h-3.5 text-gray-400 transition-transform duration-200 rotate-180" /> : <ChevronDown className="w-3.5 h-3.5 text-gray-400 transition-transform duration-200" />}
                </button>
                  {expandedSections.daytime && (
                    <div className="flex flex-col space-y-1.5 mt-2">
                      {daytimeOptions.map(time => (
                        <label key={time} className="w-full flex flex-row items-start justify-start gap-3 py-1 cursor-pointer group">
                        <input
                          type="checkbox"
                          checked={selectedDaytimes.includes(time)}
                          onChange={() => setSelectedDaytimes(prev => prev.includes(time) ? prev.filter(t => t !== time) : [...prev, time])}
                          className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 focus:ring-offset-0 cursor-pointer"
                        />
                        <span className="text-[13px] text-gray-600 group-hover:text-gray-900 transition-colors flex-1 text-left whitespace-normal break-words leading-snug">{time}</span><span className="text-[11px] text-gray-400">{countDaytime(time)}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {/* 4. Recommended Activity For */}
              {dynamicRecommended.length > 0 && (
                <div className="py-4 border-b border-gray-100">
                  <button onClick={() => toggleSection('recommended')} className="flex items-center justify-between w-full cursor-pointer">
                    <span className="text-[13px] font-semibold text-gray-800">Recommended For</span>
                    {expandedSections.recommended ? <ChevronDown className="w-3.5 h-3.5 text-gray-400 transition-transform duration-200 rotate-180" /> : <ChevronDown className="w-3.5 h-3.5 text-gray-400 transition-transform duration-200" />}
                  </button>
                  {expandedSections.recommended && (
                    <div className="space-y-1.5">
                      {dynamicRecommended.map(rec => (
                        <label key={rec} className="w-full flex flex-row items-start justify-start gap-3 py-1 cursor-pointer group">
                          <input
                            type="checkbox"
                            checked={selectedRecommended.includes(rec)}
                            onChange={() => setSelectedRecommended(prev => prev.includes(rec) ? prev.filter(r => r !== rec) : [...prev, rec])}
                            className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 focus:ring-offset-0 cursor-pointer"
                          />
                          <span className="text-[13px] text-gray-600 group-hover:text-gray-900 transition-colors flex-1 text-left whitespace-normal break-words leading-snug">{rec}</span><span className="text-[11px] text-gray-400">{countRec(rec)}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* 5. Supplier */}
              {dynamicSuppliers.length > 0 && (
                <div className="py-4 border-b border-gray-100">
                  <button onClick={() => toggleSection('supplier')} className="flex items-center justify-between w-full cursor-pointer">
                    <span className="text-[13px] font-semibold text-gray-800">Supplier</span>
                    {expandedSections.supplier ? <ChevronDown className="w-3.5 h-3.5 text-gray-400 transition-transform duration-200 rotate-180" /> : <ChevronDown className="w-3.5 h-3.5 text-gray-400 transition-transform duration-200" />}
                  </button>
                  {expandedSections.supplier && (
                    <div className="space-y-1.5">
                      {(showMoreFilters.supplier ? dynamicSuppliers : dynamicSuppliers.slice(0, 5)).map(sup => (
                        <label key={sup} className="w-full flex flex-row items-start justify-start gap-3 py-1 cursor-pointer group">
                          <input
                            type="checkbox"
                            checked={selectedSuppliers.includes(sup)}
                            onChange={() => setSelectedSuppliers(prev => prev.includes(sup) ? prev.filter(s => s !== sup) : [...prev, sup])}
                            className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 focus:ring-offset-0 cursor-pointer"
                          />
                          <span className="text-[13px] text-gray-600 group-hover:text-gray-900 transition-colors flex-1 text-left whitespace-normal break-words leading-snug">{sup}</span><span className="text-[11px] text-gray-400">{countSupplier(sup)}</span>
                        </label>
                      ))}
                      {dynamicSuppliers.length > 5 && (
                        <button type="button" onClick={() => setShowMoreFilters(prev => ({ ...prev, supplier: !prev.supplier }))} className="text-xs font-semibold text-blue-600 hover:text-blue-700 pt-1 cursor-pointer">
                          {showMoreFilters.supplier ? 'Show less' : `Show more (${dynamicSuppliers.length - 5})`}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* 6. Voucher Validity */}
              {dynamicVoucherTypes.length > 0 && (
                <div className="py-4 border-b border-gray-100">
                  <button onClick={() => toggleSection('voucherValidity')} className="flex items-center justify-between w-full cursor-pointer">
                    <span className="text-[13px] font-semibold text-gray-800">Voucher Validity</span>
                    {expandedSections.voucherValidity ? <ChevronDown className="w-3.5 h-3.5 text-gray-400 transition-transform duration-200 rotate-180" /> : <ChevronDown className="w-3.5 h-3.5 text-gray-400 transition-transform duration-200" />}
                  </button>
                  {expandedSections.voucherValidity && (
                    <div className="space-y-1.5">
                      {dynamicVoucherTypes.map(vt => (
                        <label key={vt} className="w-full flex flex-row items-start justify-start gap-3 py-1 cursor-pointer group">
                          <input
                            type="checkbox"
                            checked={selectedVoucherTypes.includes(vt)}
                            onChange={() => setSelectedVoucherTypes(prev => prev.includes(vt) ? prev.filter(v => v !== vt) : [...prev, vt])}
                            className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 focus:ring-offset-0 cursor-pointer"
                          />
                          <span className="text-[13px] text-gray-600 group-hover:text-gray-900 transition-colors flex-1 text-left whitespace-normal break-words leading-snug">{vt}</span><span className="text-[11px] text-gray-400">{countVoucher(vt)}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* 7. Services */}
              {dynamicServices.length > 0 && (
                <div className="py-4 border-b border-gray-100">
                  <button onClick={() => toggleSection('services')} className="flex items-center justify-between w-full cursor-pointer">
                    <span className="text-[13px] font-semibold text-gray-800">Services</span>
                    {expandedSections.services ? <ChevronDown className="w-3.5 h-3.5 text-gray-400 transition-transform duration-200 rotate-180" /> : <ChevronDown className="w-3.5 h-3.5 text-gray-400 transition-transform duration-200" />}
                  </button>
                  {expandedSections.services && (
                    <div className="space-y-1.5">
                      {dynamicServices.map(svc => (
                        <label key={svc} className="w-full flex flex-row items-start justify-start gap-3 py-1 cursor-pointer group">
                          <input
                            type="checkbox"
                            checked={selectedServices.includes(svc)}
                            onChange={() => setSelectedServices(prev => prev.includes(svc) ? prev.filter(s => s !== svc) : [...prev, svc])}
                            className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 focus:ring-offset-0 cursor-pointer"
                          />
                          <span className="text-[13px] text-gray-600 group-hover:text-gray-900 transition-colors flex-1 text-left whitespace-normal break-words leading-snug">{svc}</span><span className="text-[11px] text-gray-400">{countService(svc)}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* 8. Price Min & Max */}
              <div className="py-4 border-b border-gray-100">
                <button onClick={() => toggleSection('price')} className="flex items-center justify-between w-full cursor-pointer">
                  <span className="text-[13px] font-semibold text-gray-800">Price Range (PKR)</span>
                  {expandedSections.price ? <ChevronDown className="w-3.5 h-3.5 text-gray-400 transition-transform duration-200 rotate-180" /> : <ChevronDown className="w-3.5 h-3.5 text-gray-400 transition-transform duration-200" />}
                </button>
                {expandedSections.price && (
                  <div className="mt-2 space-y-3">
                    <div className="relative h-6 flex items-center">
                      <div className="absolute left-0 right-0 h-1 bg-gray-200 rounded-full" />
                      <div
                        className="absolute h-1 bg-blue-500 rounded-full"
                        style={{
                          left: `${((parseFloat(priceMin) || priceBounds.min) - priceBounds.min) / (priceBounds.max - priceBounds.min || 1) * 100}%`,
                          right: `${100 - ((parseFloat(priceMax) || priceBounds.max) - priceBounds.min) / (priceBounds.max - priceBounds.min || 1) * 100}%`
                        }}
                      />
                      <input
                        type="range"
                        min={priceBounds.min}
                        max={priceBounds.max}
                        value={parseFloat(priceMin) || priceBounds.min}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          const maxV = parseFloat(priceMax) || priceBounds.max;
                          setPriceMin(v >= maxV ? String(maxV - 1) : String(v));
                        }}
                        className="absolute w-full appearance-none bg-transparent pointer-events-none [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-blue-500 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:shadow-sm [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:appearance-none [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-blue-500 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:cursor-pointer"
                        style={{ zIndex: 3 }}
                      />
                      <input
                        type="range"
                        min={priceBounds.min}
                        max={priceBounds.max}
                        value={parseFloat(priceMax) || priceBounds.max}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          const minV = parseFloat(priceMin) || priceBounds.min;
                          setPriceMax(v <= minV ? String(minV + 1) : String(v));
                        }}
                        className="absolute w-full appearance-none bg-transparent pointer-events-none [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-blue-500 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:shadow-sm [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:appearance-none [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-blue-500 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:cursor-pointer"
                        style={{ zIndex: 4 }}
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        value={priceMin}
                        onChange={(e) => setPriceMin(e.target.value)}
                        placeholder={String(priceBounds.min)}
                        className="w-full px-2.5 py-1.5 text-[13px] border border-gray-200 rounded-md bg-gray-50/50 focus:bg-white focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none"
                      />
                      <span className="text-gray-300 text-xs">–</span>
                      <input
                        type="number"
                        value={priceMax}
                        onChange={(e) => setPriceMax(e.target.value)}
                        placeholder={String(priceBounds.max)}
                        className="w-full px-2.5 py-1.5 text-[13px] border border-gray-200 rounded-md bg-gray-50/50 focus:bg-white focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none"
                      />
                    </div>
                    <div className="flex justify-between text-[10px] text-gray-400">
                      <span>PKR {priceBounds.min.toLocaleString()}</span>
                      <span>PKR {priceBounds.max.toLocaleString()}</span>
                    </div>
                  </div>
                )}
              </div>
            </aside>
          </div>

          {/* Right Column: Sort Bar & Activity Results */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-4 min-w-0">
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
                  {(selectedCategories.length + selectedDaytimes.length + selectedRecommended.length + selectedSuppliers.length + selectedVoucherTypes.length + selectedServices.length + (nameSearch ? 1 : 0) + (priceMin ? 1 : 0) + (priceMax ? 1 : 0)) > 0 && (
                    <span className="bg-white text-blue-600 text-[10px] font-black rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center">
                      {selectedCategories.length + selectedDaytimes.length + selectedRecommended.length + selectedSuppliers.length + selectedVoucherTypes.length + selectedServices.length + (nameSearch ? 1 : 0) + (priceMin ? 1 : 0) + (priceMax ? 1 : 0)}
                    </span>
                  )}
                </button>
                <span className="text-xs font-bold text-slate-500 hidden sm:inline">Sort:</span>
                <select value={sortOption} onChange={(e) => setSortOption(e.target.value)} className="px-3 py-1.5 text-xs font-bold bg-white border border-slate-200/90 rounded-xl text-slate-700 shadow-2xs hover:border-blue-500 cursor-pointer outline-none">
                  <option value="default">Recommended</option>
                  <option value="priceLow">Price: Low to High</option>
                  <option value="priceHigh">Price: High to Low</option>
                  <option value="name">Name A → Z</option>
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

            {error && (<div className="flex flex-col items-center bg-red-50 border border-red-200 rounded-2xl p-6 text-center"><img src={logo} alt="Telitrip" className="h-10 mb-4 opacity-80" /><p className="text-red-800 font-medium mb-1">Something went wrong</p><p className="text-red-600 text-sm">{error}</p></div>)}

            {sortedActivities.length === 0 ? (
              <div className="text-center py-16">
                <div className="flex justify-center mb-3">
                  <AnimatedIcon name="theatre" animation="bounce" size={48} className="text-blue-600" />
                </div>
                <p className="text-gray-800 text-lg font-medium mb-1">No activities match your filters</p>
                <p className="text-gray-400 text-sm mb-4">Try adjusting your filters</p>
                <button onClick={clearFilters} className="px-5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium">Clear All Filters</button>
              </div>
            ) : (
              <div className={viewMode === 'grid' ? 'grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4 pb-6' : 'space-y-4 pb-6'}>
                {sortedActivities.map((activity) => {
                  const unitPkr = activity.pricing?.amount
                    ? (convert ? Math.round(convert(activity.pricing.amount, activity.pricing.currency || 'EUR') || activity.pricing.amount) : Math.round(activity.pricing.amount))
                    : 0;
                  const crossout = unitPkr > 0 && dummyDiscountPercentage > 0 ? getCrossoutPrice(unitPkr, { ...activity, destinationName: activity.destination || destination }) : null;

                  if (viewMode === 'grid') {
                    return (
                      <div
                        key={activity.code}
                        onClick={() => setSelectedActivity(activity)}
                        className="bento-card bg-white rounded-2xl overflow-hidden flex flex-col justify-between group h-full cursor-pointer border border-slate-200/80 shadow-2xs hover:shadow-md transition-shadow text-left"
                      >
                        <div>
                          <div className="relative aspect-[16/10] overflow-hidden bg-gradient-to-br from-slate-100 to-slate-200 flex items-center justify-center">
                            <div className="flex flex-col items-center justify-center text-slate-400 gap-1 select-none">
                              <div className="w-9 h-9 rounded-xl bg-white/80 border border-slate-200/80 flex items-center justify-center shadow-2xs">
                                <ImageIcon className="w-4 h-4 text-slate-400" />
                              </div>
                              <span className="text-[9px] font-semibold tracking-wide uppercase text-slate-400">No Image</span>
                            </div>
                            {activity.images?.[0] && (
                              <img src={optimizeHotelImage(activity.images[0], 'card')} loading="lazy" decoding="async" alt={activity.name} className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" onError={(e) => { e.target.style.display = 'none'; }} />
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent pointer-events-none" />
                            {activity.activityFactsheetType && (
                              <div className="absolute top-2 left-2 z-10 bg-black/75 backdrop-blur-md text-white px-2 py-0.5 rounded-md text-[9px] sm:text-[10px] font-bold">
                                {activity.activityFactsheetType}
                              </div>
                            )}
                          </div>
                          <div className="p-2.5 sm:p-4 space-y-1 sm:space-y-1.5">
                            <h2 className="text-xs sm:text-[15px] font-bold text-gray-900 leading-snug line-clamp-2 group-hover:text-blue-600 transition-colors">{activity.name}</h2>
                            <div className="flex items-center text-gray-500 text-[10px] sm:text-xs gap-1.5 flex-wrap">
                              {activity.destination && <span className="flex items-center gap-1 truncate"><MapPin className="w-3 h-3 text-gray-400 shrink-0" />{activity.destination}</span>}
                              {activity.scheduling?.duration?.value && <span className="flex items-center gap-1 shrink-0"><Clock className="w-3 h-3 text-gray-400" />{activity.scheduling.duration.value}h</span>}
                            </div>
                          </div>
                        </div>
                        <div className="p-2.5 sm:p-4 pt-2 border-t border-slate-100 bg-slate-50/70 space-y-2">
                          <div>
                            <span className="text-[9px] uppercase font-bold text-gray-400 block tracking-wider">Per Person</span>
                            {crossout && (
                              <div className="flex items-center gap-1 mt-0.5">
                                <span className="text-[9px] font-bold bg-lime-600 text-white px-1.5 py-0.5 rounded-full">-{dummyDiscountPercentage}%</span>
                                <span className="text-[10px] text-red-500 line-through">PKR {Math.round(crossout).toLocaleString()}</span>
                              </div>
                            )}
                            {unitPkr > 0 ? (
                              <div className="text-sm sm:text-xl font-black text-slate-900 leading-tight">PKR {unitPkr.toLocaleString()}</div>
                            ) : (
                              <span className="text-xs text-gray-400">On request</span>
                            )}
                            <div className="text-[9px] sm:text-[10px] text-emerald-600 font-semibold truncate">Taxes & fees included</div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); setSelectedActivity(activity); }}
                            className="w-full py-1.5 sm:py-2 px-2 sm:px-3 bg-gradient-to-r from-[#2563eb] to-[#042770] hover:from-[#1d4ed8] hover:to-[#031d56] active:scale-95 text-white rounded-xl text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1 shadow-xs transition-all cursor-pointer"
                          >
                            <Compass className="w-3.5 h-3.5" />
                            <span>View Options</span>
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                  <div
                    key={activity.code}
                    onClick={() => setSelectedActivity(activity)}
                    className="bento-card bg-white rounded-2xl overflow-hidden flex flex-row group border border-slate-200/80 shadow-2xs hover:shadow-md transition-shadow cursor-pointer text-left"
                  >
                    {/* Left: Thumbnail (matches HotelSearchResults mobile horizontal card) */}
                    <div className="w-32 min-[420px]:w-36 sm:w-48 md:w-72 relative shrink-0 overflow-hidden bg-gradient-to-br from-slate-100 to-slate-200 self-stretch min-h-[160px] sm:min-h-[180px] md:min-h-0 flex items-center justify-center">
                      <div className="flex flex-col items-center justify-center text-slate-400 gap-1.5 select-none">
                        <div className="w-10 h-10 rounded-xl bg-white/80 border border-slate-200/80 flex items-center justify-center shadow-2xs">
                          <ImageIcon className="w-5 h-5 text-slate-400" />
                        </div>
                        <span className="text-[10px] font-semibold tracking-wide uppercase text-slate-400">No Image</span>
                      </div>
                      {activity.images?.[0] && (
                        <img src={optimizeHotelImage(activity.images[0], 'card')} loading="lazy" decoding="async" alt={activity.name} className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" onError={(e) => { e.target.style.display = 'none'; }} />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent md:hidden pointer-events-none" />
                      {activity.activityFactsheetType && (<div className="absolute top-1.5 sm:top-2.5 left-1.5 sm:left-2.5 z-10 bg-black/75 backdrop-blur-md text-white px-1.5 sm:px-2.5 py-0.5 rounded-md sm:rounded-lg text-[8px] sm:text-[10px] font-bold">{activity.activityFactsheetType}</div>)}
                    </div>

                    {/* Center Details */}
                    <div className="p-3 sm:p-4 md:p-5 flex-1 min-w-0 flex flex-col justify-between">
                      <div className="space-y-1 sm:space-y-1.5">
                        <h2 className="text-sm sm:text-base md:text-lg font-bold text-gray-900 leading-snug line-clamp-2 group-hover:text-blue-600 transition-colors">{activity.name}</h2>
                        <div className="flex items-center text-gray-500 text-[10px] sm:text-xs gap-2 flex-wrap">
                          {activity.destination && <span className="flex items-center gap-1 truncate"><MapPin className="w-3 sm:w-3.5 h-3 sm:h-3.5 text-gray-400 shrink-0" />{activity.destination}{activity.country ? `, ${activity.country}` : ''}</span>}
                          {activity.scheduling?.duration?.value && <span className="flex items-center gap-1 shrink-0"><Clock className="w-3 sm:w-3.5 h-3 sm:h-3.5 text-gray-400" />{activity.scheduling.duration.value}h</span>}
                        </div>
                        {(activity.summary || activity.description) && (
                          <p className="hidden sm:line-clamp-2 text-xs text-gray-500 leading-relaxed">
                            {String(activity.summary || activity.description).replace(/<[^>]+>/g, ' ').trim()}
                          </p>
                        )}
                        <div className="flex gap-1 sm:gap-1.5 flex-wrap pt-0.5 sm:pt-1">
                          {activity.supplier && <span className="text-[9px] sm:text-[10px] px-1.5 sm:px-2 py-0.5 bg-blue-50 text-blue-700 rounded-md font-semibold">{activity.supplier}</span>}
                          {activity.voucherType && <span className="text-[9px] sm:text-[10px] px-1.5 sm:px-2 py-0.5 bg-gray-100 text-gray-600 rounded-md font-medium">{activity.voucherType}</span>}
                          {activity.services && activity.services.filter(Boolean).slice(0, 2).map((s, i) => (
                            <span key={`svc-${i}`} className="hidden sm:inline-flex text-[10px] px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded-md font-medium">{s}</span>
                          ))}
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
                        {unitPkr > 0 ? (
                          <span className="text-base sm:text-lg font-black text-slate-900 leading-tight">
                            PKR {unitPkr.toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-xs text-gray-400">On request</span>
                        )}
                        <div className="text-[10px] text-emerald-600 font-semibold">Taxes & fees included</div>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setSelectedActivity(activity); }}
                          className="mt-2 w-full py-2 px-3 bg-gradient-to-r from-[#2563eb] to-[#042770] hover:from-[#1d4ed8] hover:to-[#031d56] active:scale-95 text-white font-extrabold text-xs rounded-xl shadow-xs flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Compass className="w-3.5 h-3.5" />
                          <span>View Options</span>
                        </button>
                      </div>
                    </div>

                    {/* Right: Desktop Pricing & CTA Column (matches HotelSearchResults) */}
                    <div className="hidden md:flex p-4 sm:p-5 md:w-60 bg-slate-50/70 border-l border-gray-100 flex-col justify-between shrink-0 text-right">
                      <div className="space-y-1">
                        <span className="text-[10px] uppercase font-bold text-gray-400 block tracking-wider">Per Person</span>
                        {crossout && (
                          <div className="flex items-center justify-end gap-1.5 whitespace-nowrap mt-0.5">
                            <span className="text-[10px] font-bold bg-lime-600 text-white px-1.5 py-0.5 rounded-full">-{dummyDiscountPercentage}%</span>
                            <span className="text-xs text-red-500 line-through whitespace-nowrap">PKR {Math.round(crossout).toLocaleString()}</span>
                          </div>
                        )}
                        {unitPkr > 0 ? (
                          <div className="text-xl font-black text-slate-900 leading-tight whitespace-nowrap">
                            PKR {unitPkr.toLocaleString()}
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400">On request</span>
                        )}
                        <div className="text-[10px] text-emerald-600 font-semibold">Taxes & fees included</div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setSelectedActivity(activity); }}
                        className="w-full px-4 py-2.5 bg-gradient-to-r from-[#2563eb] to-[#042770] hover:from-[#1d4ed8] hover:to-[#031d56] text-white rounded-xl font-bold text-xs shadow-sm transition-all inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Compass className="w-3.5 h-3.5" />View Options
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Mobile Filters Sheet */}
      {(() => {
        const activeFilterCount = selectedCategories.length + selectedDaytimes.length + selectedRecommended.length + selectedSuppliers.length + selectedVoucherTypes.length + selectedServices.length + (nameSearch ? 1 : 0) + (priceMin ? 1 : 0) + (priceMax ? 1 : 0);
        return (
          <>
            <MobileFilters
              isOpen={showMobileFilters}
              onClose={() => setShowMobileFilters(false)}
              onReset={clearFilters}
              activeCount={activeFilterCount}
              quickFilters={
                <>
                  {['Morning', 'Evening', 'Full day'].map((dt) => (
                    <button
                      key={dt}
                      type="button"
                      onClick={() => setSelectedDaytimes(prev => prev.includes(dt) ? prev.filter(x => x !== dt) : [...prev, dt])}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${selectedDaytimes.includes(dt)
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-white text-gray-700 border border-gray-200'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      <span>{dt}</span>
                    </button>
                  ))}
                  {dynamicServices.includes('Private') && (
                    <button
                      type="button"
                      onClick={() => setSelectedServices(prev => prev.includes('Private') ? prev.filter(x => x !== 'Private') : [...prev, 'Private'])}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${selectedServices.includes('Private')
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-white text-gray-700 border border-gray-200'
                      }`}
                    >
                      <span>Private</span>
                    </button>
                  )}
                </>
              }
              sections={[
                {
                  key: 'name', label: 'Activity Name', type: 'search',
                  placeholder: 'Search activity...',
                  value: nameSearch, onChange: setNameSearch,
                },
                ...(dynamicCategories.length > 0 ? [{
                  key: 'categories', label: 'Categories', type: 'checkbox',
                  value: selectedCategories, onChange: setSelectedCategories,
                  options: dynamicCategories.map(c => ({ value: c, label: c, count: countCat(c) })),
                }] : []),
                {
                  key: 'daytime', label: 'Daytime', type: 'checkbox',
                  value: selectedDaytimes, onChange: setSelectedDaytimes,
                  options: daytimeOptions.map(d => ({ value: d, label: d, count: countDaytime(d) })),
                },
                ...(dynamicRecommended.length > 0 ? [{
                  key: 'recommended', label: 'Recommended For', type: 'checkbox',
                  value: selectedRecommended, onChange: setSelectedRecommended,
                  options: dynamicRecommended.map(r => ({ value: r, label: r, count: countRec(r) })),
                }] : []),
                ...(dynamicServices.length > 0 ? [{
                  key: 'services', label: 'Services', type: 'checkbox',
                  value: selectedServices, onChange: setSelectedServices,
                  options: dynamicServices.map(s => ({ value: s, label: s, count: countService(s) })),
                }] : []),
                ...(dynamicVoucherTypes.length > 0 ? [{
                  key: 'voucher', label: 'Voucher Type', type: 'checkbox',
                  value: selectedVoucherTypes, onChange: setSelectedVoucherTypes,
                  options: dynamicVoucherTypes.map(v => ({ value: v, label: v, count: countVoucher(v) })),
                }] : []),
                ...(dynamicSuppliers.length > 0 ? [{
                  key: 'supplier', label: 'Suppliers', type: 'checkbox',
                  value: selectedSuppliers, onChange: setSelectedSuppliers,
                  options: dynamicSuppliers.map(s => ({ value: s, label: s, count: countSupplier(s) })),
                }] : []),
                {
                  key: 'price', label: 'Price Range (PKR)', type: 'range',
                  valueMin: priceMin, onChangeMin: setPriceMin,
                  valueMax: priceMax, onChangeMax: setPriceMax,
                  placeholderMin: String(priceBounds.min),
                  placeholderMax: String(priceBounds.max),
                },
              ]}
            />
          </>
        );
      })()}

      {/* Activity Detail Modal */}
      {selectedActivity && (
        <div className="fixed inset-0 z-[150] flex items-end sm:items-center justify-center" onClick={() => setSelectedActivity(null)}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          <div className="relative bg-white w-full sm:max-w-4xl rounded-t-2xl sm:rounded-2xl max-h-[94vh] sm:max-h-[90vh] overflow-hidden flex flex-col shadow-2xl text-left" onClick={(e) => e.stopPropagation()}>
            {/* ── SINGLE NATIVE SCROLL CONTAINER (60fps smooth hero scroll on mobile & desktop, sticky tabs) ── */}
            <div className="overflow-y-auto flex-1 overscroll-contain" style={{ scrollbarWidth: 'thin' }}>
            {/* ── Dark Hero Cover Header (matches HotelDetailModal) ── */}
            <div className="relative bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 text-white overflow-hidden min-h-[145px] sm:min-h-[190px] flex flex-col justify-between p-3.5 sm:p-5">
              {selectedActivity.images?.[0] && (
                <img
                  src={selectedActivity.images[0]}
                  alt={selectedActivity.name}
                  className="absolute inset-0 w-full h-full object-cover select-none"
                  onError={(e) => { e.target.style.display = 'none'; }}
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/60 to-black/40" />
              <div className="relative z-10 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  {selectedActivity.activityFactsheetType && (
                    <span className="text-[10px] px-2.5 py-0.5 bg-blue-600/90 text-white rounded-full font-bold uppercase tracking-wider">
                      {selectedActivity.activityFactsheetType}
                    </span>
                  )}
                  {selectedActivity.scheduling?.duration?.value && (
                    <span className="text-[11px] text-white/90 flex items-center gap-1 bg-black/40 px-2 py-0.5 rounded-full">
                      <Clock className="w-3 h-3" />{selectedActivity.scheduling.duration.value}h
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {selectedActivity.images?.length > 0 && (
                    <button
                      type="button"
                      onClick={() => { setGalleryImages(selectedActivity.images); setGalleryIndex(0); setGalleryOpen(true); }}
                      className="px-2.5 py-1 rounded-full bg-black/50 hover:bg-black/70 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />Photos ({selectedActivity.images.length})
                    </button>
                  )}
                  <button onClick={() => setSelectedActivity(null)} className="w-8 h-8 rounded-full bg-black/40 hover:bg-black/60 flex items-center justify-center text-white transition-colors cursor-pointer" aria-label="Close">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-2 pt-2">
                <div className="min-w-0 flex-1">
                  <h2 className="text-base sm:text-xl font-extrabold text-white leading-tight drop-shadow line-clamp-2">{selectedActivity.name}</h2>
                  {selectedActivity.destination && (
                    <div className="flex items-center gap-1 text-xs text-white/90 mt-1">
                      <MapPin className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                      <span>{selectedActivity.destination}{selectedActivity.country ? `, ${selectedActivity.country}` : ''}</span>
                    </div>
                  )}
                </div>
                {selectedActivity.pricing?.amount && (
                  <div className="text-left sm:text-right flex-shrink-0">
                    <span className="text-[10px] text-white/75 block uppercase tracking-wider font-semibold">from</span>
                    <div className="text-lg sm:text-2xl font-black text-white leading-tight drop-shadow">
                      {formatPKR(selectedActivity.pricing.amount, selectedActivity.pricing.currency) || `${selectedActivity.pricing.currency} ${parseFloat(selectedActivity.pricing.amount).toFixed(0)}`}
                    </div>
                    <div className="text-[10px] text-white/70">per person</div>
                  </div>
                )}
              </div>
            </div>
            {/* ── Sticky Horizontal Tab Navigation Bar (matches HotelDetailModal) ── */}
            <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-gray-200 px-3 sm:px-6 flex items-center justify-between gap-2 shadow-2xs">
              <div className="flex items-center gap-1 sm:gap-2 overflow-x-auto min-w-0 flex-1" style={{ scrollbarWidth: 'none' }}>
                {[
                  { id: 'packages', label: 'Packages & Rates' },
                  { id: 'overview', label: 'Overview & Inclusions' },
                  { id: 'policies', label: 'Policies & Info' }
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setModalTab(tab.id)}
                    className={`px-2.5 sm:px-4 py-2.5 sm:py-3 text-xs font-bold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                      modalTab === tab.id
                        ? 'border-blue-600 text-blue-600 bg-blue-50/30'
                        : 'border-transparent text-gray-500 hover:text-gray-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setSelectedActivity(null)}
                className="w-7 h-7 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-600 shrink-0 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Tab Content */}
            <div className="px-4 sm:px-6 py-4 space-y-4">
              {modalTab === 'packages' && (
                <>
            {/* Info tags & context */}
            <div className="pb-3 border-b border-gray-100">
              <div className="flex items-center gap-2 text-[12px] text-gray-500 mb-2 flex-wrap">
                <span>{from} → {to}</span><span>·</span><span>{adults} adult{parseInt(adults) !== 1 ? 's' : ''}{childrenCount > 0 ? `, ${childrenCount} child${childrenCount !== 1 ? 'ren' : ''}` : ''}</span>
              </div>
              {/* Tags */}
              {(() => {
                const tags = [];
                if (selectedActivity.supplier) tags.push({ label: selectedActivity.supplier, color: 'bg-gray-100 text-gray-600' });
                if (selectedActivity.scheduling?.duration?.value) tags.push({ label: `${selectedActivity.scheduling.duration.value}h duration`, color: 'bg-gray-100 text-gray-600' });
                if (selectedActivity.voucherType) tags.push({ label: `Voucher: ${selectedActivity.voucherType}`, color: 'bg-amber-50 text-amber-600' });
                if (selectedActivity.segmentationGroups) {
                  selectedActivity.segmentationGroups.forEach(g => {
                    if (g.segments) g.segments.forEach(s => { if (s.name) tags.push({ label: s.name, color: 'bg-purple-50 text-purple-600' }); });
                    else if (g.name) tags.push({ label: g.name, color: 'bg-purple-50 text-purple-600' });
                  });
                }
                if (selectedActivity.services) {
                  selectedActivity.services.forEach(s => { if (s) tags.push({ label: s, color: 'bg-green-50 text-green-600' }); });
                }
                return tags.length > 0 ? (
                  <div className="flex gap-1.5 flex-wrap">
                    {tags.map((t, i) => <span key={i} className={`text-[10px] px-2 py-0.5 rounded-full ${t.color}`}>{t.label}</span>)}
                  </div>
                ) : null;
              })()}
            </div>
            {/* Scrollable details */}
            <div className="space-y-4">
              {/* Select Date */}
              <div>
                <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-2">Select Date</div>
                <div className="flex gap-2 overflow-x-auto pb-1" style={{scrollbarWidth:'none'}}>
                  {(() => {
                    const dates = [];
                    const start = new Date(from);
                    const end = new Date(to);
                    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
                      dates.push(new Date(d));
                    }
                    return dates.map((d, i) => {
                      const dateStr = d.toISOString().split('T')[0];
                      const isSelected = selectedDate === dateStr;
                      return (
                        <div key={i} onClick={() => setSelectedDate(dateStr)} className={`flex-shrink-0 px-3 py-2 rounded-xl text-center transition-all min-w-[60px] ${isSelected ? 'bg-blue-600 text-white' : 'bg-gray-50 text-gray-700 hover:bg-gray-100'}`}>
                          <div className="text-[10px] uppercase">{d.toLocaleDateString('en', { weekday: 'short' })}</div>
                          <div className="text-[16px] font-bold leading-tight">{d.getDate()}</div>
                          <div className="text-[10px]">{d.toLocaleDateString('en', { month: 'short' })}</div>
                        </div>
                      );
                    });
                  })()}
                </div>
              </div>

              {/* Select Package */}
              {loadingDetail ? (
                <div className="flex items-center justify-center py-6"><Loader2 className="w-5 h-5 animate-spin text-blue-600 mr-2" /><span className="text-[13px] text-gray-400">Loading options...</span></div>
              ) : (() => {
                const modalities = activityDetail?.modalities?.length > 0 
                  ? activityDetail.modalities 
                  : [{
                      code: 'standard',
                      name: selectedActivity.activityFactsheetType || 'Standard',
                      duration: selectedActivity.scheduling?.duration?.value ? `${selectedActivity.scheduling.duration.value} ${(selectedActivity.scheduling.duration.metric || 'HOURS').toLowerCase()}` : null,
                      pricing: selectedActivity.pricing?.amount ? [{ amount: selectedActivity.pricing.amount, currency: selectedActivity.pricing.currency || 'EUR', paxType: 'ADULT' }] : []
                    }];
                return (
                <div>
                  <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-2">{selectedActivity.scheduling?.opened?.length > 0 ? '1. Select Package' : 'Select Package'}</div>
                  <div className="space-y-2">
                    {modalities.map((mod, mi) => {
                      const isSelected = selectedModality?.code === mod.code;
                      const bestPrice = mod.pricing?.find(p => p.paxType === 'ADULT') || mod.pricing?.[0];
                      const isBestTotal = Boolean(bestPrice?.rateKey && !bestPrice?.paxType);
                      return (
                        <div
                          key={mi}
                          onClick={() => {
                            setSelectedModality(mod);
                            setSelectedRateDetail(mod.rateDetails?.[0] || null);
                            setSelectedSession(null);
                            setSelectedLanguage(null);
                            setQuestionAnswers({});
                          }}
                          className={`border rounded-xl p-3 transition-all cursor-pointer ${isSelected ? 'border-blue-500 bg-blue-50/50 ring-1 ring-blue-200' : 'border-gray-100 hover:border-gray-200'}`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${isSelected ? 'border-blue-500' : 'border-gray-300'}`}>
                                {isSelected && <div className="w-2 h-2 rounded-full bg-blue-500" />}
                              </div>
                              <div>
                                <span className="text-[13px] font-medium text-gray-800">{mod.name}</span>
                                {mod.duration && <span className="text-[11px] text-gray-400 ml-2">{mod.duration}</span>}
                              </div>
                            </div>
                            {bestPrice?.amount && (
                              <div className="text-right">
                                <span className="text-[14px] font-bold text-blue-600">{formatPKR(bestPrice.amount, bestPrice.currency || 'EUR') || `PKR ${Math.round(parseFloat(bestPrice.amount)).toLocaleString()}`}</span>
                                <span className="block text-[10px] text-gray-400">{isBestTotal ? 'total' : 'per person'}</span>
                              </div>
                            )}
                          </div>
                          {isSelected && mod.pricing && mod.pricing.length > 1 && (() => {
                            const seen = new Set();
                            const rows = [];
                            mod.pricing.forEach((p) => {
                              const amt = parseFloat(p.amount || 0);
                              const hasAges = p.ageFrom !== undefined && p.ageTo !== undefined;
                              let label = p.paxType || 'Per person';
                              if (p.paxType === 'ADULT') {
                                label = hasAges ? `Adult (${p.ageFrom}+ yrs)` : 'Adult';
                              } else if (p.paxType === 'CHILD') {
                                if (hasAges) {
                                  label = Number(p.ageTo) <= 3
                                    ? `Infant (${p.ageFrom}–${p.ageTo} yrs)`
                                    : `Child (${p.ageFrom}–${p.ageTo} yrs)`;
                                } else {
                                  label = amt === 0 ? 'Infant / Child (Free)' : 'Child';
                                }
                              } else if (p.paxType === 'INFANT') {
                                label = hasAges ? `Infant (${p.ageFrom}–${p.ageTo} yrs)` : 'Infant';
                              }
                              const key = `${label}::${amt}`;
                              if (!seen.has(key)) {
                                seen.add(key);
                                rows.push({ label, amt, currency: p.currency });
                              }
                            });
                            return (
                              <div className="mt-2 pt-2 border-t border-blue-100 space-y-1">
                                {rows.map((r, pi) => (
                                  <div key={pi} className="flex items-center justify-between text-[12px]">
                                    <span className="text-gray-500">{r.label}</span>
                                    <span className="font-medium text-gray-700 tabular-nums">
                                      {r.amt === 0
                                        ? 'Free (PKR 0)'
                                        : (formatPKR(r.amt, r.currency) || `PKR ${Math.round(r.amt).toLocaleString()}`)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            );
                          })()}
                        </div>
                      );
                    })}
                  </div>
                </div>
                );
              })()}

              {/* Sessions & Languages (Test 2 Certification) */}
              {selectedModality?.rateDetails?.some((rd) => (rd.sessions?.length > 0) || (rd.languages?.length > 0)) && (() => {
                const allSessions = [];
                const allLanguages = [];
                selectedModality.rateDetails.forEach((rd) => {
                  (rd.sessions || []).forEach((s) => {
                    if (!allSessions.some((x) => (x.code || x.name) === (s.code || s.name))) {
                      allSessions.push({ ...s, rateDetail: rd });
                    }
                  });
                  (rd.languages || []).forEach((l) => {
                    if (!allLanguages.some((x) => (x.code || x.description) === (l.code || l.description))) {
                      allLanguages.push({ ...l, rateDetail: rd });
                    }
                  });
                });
                return (
                  <div className="space-y-3">
                    {allSessions.length > 0 && (
                      <div>
                        <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-2">Select Session</div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {allSessions.map((sess, si) => {
                            const key = sess.code || sess.name;
                            const isSel = (selectedSession?.code || selectedSession?.name) === key;
                            return (
                              <button
                                key={si}
                                type="button"
                                onClick={() => {
                                  setSelectedSession(sess);
                                  if (sess.rateDetail) setSelectedRateDetail(sess.rateDetail);
                                }}
                                className={`px-3 py-2 rounded-lg text-xs font-medium border text-left transition-all cursor-pointer ${isSel ? 'bg-blue-600 text-white border-blue-600' : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'}`}
                              >
                                {sess.name || sess.code}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {allLanguages.length > 0 && (
                      <div>
                        <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-2">Select Language</div>
                        <div className="flex flex-wrap gap-2">
                          {allLanguages.map((lang, li) => {
                            const key = lang.code || lang.description;
                            const isSel = (selectedLanguage?.code || selectedLanguage?.description) === key;
                            return (
                              <button
                                key={li}
                                type="button"
                                onClick={() => {
                                  setSelectedLanguage(lang);
                                  if (lang.rateDetail) setSelectedRateDetail(lang.rateDetail);
                                }}
                                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all cursor-pointer ${isSel ? 'bg-blue-600 text-white border-blue-600' : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'}`}
                              >
                                {lang.description || lang.code}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Mandatory Questions (Test 4 Certification) */}
              {selectedModality?.questions && selectedModality.questions.length > 0 && (
                <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 space-y-2.5">
                  <div className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">Required Activity Questions</div>
                  {selectedModality.questions.map((q, qi) => (
                    <div key={q.code || qi}>
                      <label className="block text-xs font-semibold text-gray-800 mb-1">
                        {q.text} {q.required !== false && <span className="text-red-500">*</span>}
                      </label>
                      <input
                        type="text"
                        value={questionAnswers[q.code] || ''}
                        onChange={(e) => setQuestionAnswers((prev) => ({ ...prev, [q.code]: e.target.value }))}
                        placeholder="Enter your answer..."
                        className="w-full px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Contract Remarks & Rate Comments */}
              {selectedModality?.comments && selectedModality.comments.length > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
                  <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">Contract Remarks & Rate Comments</div>
                  {selectedModality.comments.map((c, ci) => (
                    <p key={ci} className="text-[11px] text-slate-600 leading-relaxed">
                      {c.type ? <strong className="text-slate-800">{c.type}: </strong> : ''}{c.text}
                    </p>
                  ))}
                </div>
              )}

              {/* Step 2: Select Time (only when official API sessions are not already shown for selected modality) */}
              {selectedActivity.scheduling?.opened && selectedActivity.scheduling.opened.length > 0 && !(selectedModality?.rateDetails || []).some((rd) => (rd.sessions || []).length > 0) && (
                <div>
                  <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-2">2. Select Time</div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {selectedActivity.scheduling.opened.map((slot, i) => {
                      const isSelected = selectedTime === slot.openingTime;
                      return (
                        <div key={i} onClick={() => setSelectedTime(slot.openingTime)} className={`flex items-center gap-2 px-3 py-2.5 rounded-lg transition-all ${isSelected ? 'bg-blue-600 text-white' : 'bg-gray-50 text-gray-700 hover:bg-gray-100'}`}>
                          <Clock className={`w-3.5 h-3.5 ${isSelected ? 'text-white' : 'text-blue-500'}`} />
                          <span className="text-[12px] font-medium">{slot.openingTime} – {slot.closeTime}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
                </div>
                </>
              )}

              {modalTab === 'overview' && (
                <div className="space-y-4">
                  {selectedActivity.scheduling?.duration?.value && (
                    <div className="text-xs font-semibold text-gray-700 bg-slate-50 p-3 rounded-xl">
                      Duration: {selectedActivity.scheduling.duration.value} {(selectedActivity.scheduling.duration.metric || 'HOURS').toLowerCase()}
                    </div>
                  )}
                  {selectedActivity.summary && (
                    <div><div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1">Summary</div><p className="text-[13px] text-gray-600 leading-relaxed" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(selectedActivity.summary) }} /></div>
                  )}
                  {selectedActivity.description && (
                    <div><div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-1">Description</div><p className="text-[13px] text-gray-600 leading-relaxed" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(selectedActivity.description) }} /></div>
                  )}
                  {activityDetail?.fullDescription && activityDetail.fullDescription.length > 0 && (
                    <div className="space-y-3">
                      {activityDetail.fullDescription.map((group, gi) => (
                        <div key={gi} className="bg-slate-50 p-3.5 rounded-xl">
                          <div className="text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1.5">{group.title}</div>
                          {group.included.length > 0 && (
                            <ul className="space-y-1 mb-1">{group.included.map((item, ii) => <li key={ii} className="text-[12px] text-green-700 flex items-start gap-1.5"><AnimatedIcon name="check" size={12} className="text-green-500 mt-0.5 shrink-0" />{item}</li>)}</ul>
                          )}
                          {group.excluded.length > 0 && (
                            <ul className="space-y-1">{group.excluded.map((item, ei) => <li key={ei} className="text-[12px] text-red-600 flex items-start gap-1.5"><AnimatedIcon name="close" size={12} className="text-red-400 mt-0.5 shrink-0" />{item}</li>)}</ul>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {modalTab === 'policies' && (
                <div className="space-y-4">
                  {selectedActivity.voucherType && (
                    <div className="bg-slate-50 p-3.5 rounded-xl">
                      <div className="text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">Voucher Information</div>
                      <p className="text-[13px] text-gray-600">{selectedActivity.voucherType === 'PRINTED' ? 'Printed voucher required' : selectedActivity.voucherType === 'MOBILE' ? 'Mobile voucher accepted' : selectedActivity.voucherType}</p>
                    </div>
                  )}
                  {activityDetail?.cancellationPolicies && activityDetail.cancellationPolicies.length > 0 && (
                    <div className="bg-slate-50 p-3.5 rounded-xl">
                      <div className="text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">Cancellation Policy</div>
                      {activityDetail.cancellationPolicies.map((cp, ci) => (
                        <p key={ci} className="text-[12px] text-gray-600">{cp.dateFrom ? `From ${cp.dateFrom}: ` : ''}{cp.amount ? `${cp.amount}%` : 'Free cancellation'}</p>
                      ))}
                    </div>
                  )}
                  {selectedActivity.supplier && (
                    <div className="bg-slate-50 p-3.5 rounded-xl">
                      <div className="text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">Supplier</div>
                      <p className="text-[12px] text-gray-600">{selectedActivity.supplier} · Bookable and payable by Hotelbeds</p>
                    </div>
                  )}
                </div>
              )}
            </div>
            </div>

            {/* ── Sticky Bottom Dock (matches HotelDetailModal) ── */}
            {(() => {
              const { rawTotal, rawCurrency, pkrTotal } = getModalityPricingTotal(selectedActivity, selectedModality, null, adults);
              const crossout = pkrTotal > 0 && dummyDiscountPercentage > 0 ? getCrossoutPrice(pkrTotal, { ...selectedActivity, destinationName: selectedActivity.destination || destination }) : null;
              const missingQuestions = (selectedModality?.questions || []).some((q) => q.required !== false && !(questionAnswers[q.code] || '').trim());
              const hasApiSessions = Boolean((selectedModality?.rateDetails || []).some((rd) => (rd.sessions || []).length > 0));
              const needsTimeSelection = hasApiSessions
                ? !selectedSession
                : (selectedActivity.scheduling?.opened?.length > 0 && !selectedTime);
              const isDisabled = !selectedModality || needsTimeSelection || missingQuestions;
              return (
                <div className="flex-shrink-0 p-3 px-4 sm:p-4 sm:px-6 bg-white border-t border-gray-200 flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-3">
                  <div className="flex items-center justify-between sm:block w-full sm:w-auto text-left">
                    <span className="text-[11px] sm:text-xs text-gray-500 block truncate max-w-[180px] sm:max-w-[260px]">
                      {selectedModality
                        ? `✓ ${selectedModality.name || selectedModality.modalityName || selectedModality.code || 'Selected Package'}`
                        : 'Select a package'} · {new Date(selectedDate).toLocaleDateString('en', { month: 'short', day: 'numeric' })}
                    </span>
                    <div className="flex items-baseline gap-1.5 sm:gap-2 shrink-0">
                      {crossout && (
                        <>
                          <span className="text-[10px] font-bold bg-lime-600 text-white px-1.5 py-0.5 rounded-full">-{dummyDiscountPercentage}%</span>
                          <span className="text-xs text-red-500 line-through">PKR {Math.round(crossout).toLocaleString()}</span>
                        </>
                      )}
                      <span className="text-lg sm:text-2xl font-black text-transparent bg-clip-text bg-gradient-to-r from-[#2563eb] to-[#042770]">
                        {formatPKR(rawTotal, rawCurrency) || `PKR ${pkrTotal.toLocaleString()}`}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const chosenPricing = selectedModality?.pricing?.find(p => p.paxType === 'ADULT') || selectedModality?.pricing?.[0];
                      handleAddActivityToCart(selectedActivity, selectedModality, chosenPricing, selectedTime);
                    }}
                    disabled={isDisabled}
                    className={`w-full sm:w-auto px-6 py-2.5 rounded-xl text-xs font-bold shadow-md transition-all inline-flex items-center justify-center gap-2 ${isDisabled ? 'bg-gray-200 text-gray-400 cursor-not-allowed' : 'bg-gradient-to-r from-[#2563eb] to-[#042770] hover:from-[#1d4ed8] hover:to-[#031d56] text-white cursor-pointer'}`}
                  >
                    <ShoppingCart className="w-4 h-4" />
                    {!selectedModality ? 'Select Package' : missingQuestions ? 'Answer Required Questions' : 'Add to Cart'}
                  </button>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Image Gallery Lightbox */}
      {galleryOpen && galleryImages.length > 0 && (
        <div className="fixed inset-0 z-[200] bg-black/95 flex flex-col">
          <div className="flex items-center justify-between px-4 py-3 flex-shrink-0">
            <span className="text-white/70 text-sm">{galleryIndex + 1} / {galleryImages.length}</span>
            <button onClick={() => setGalleryOpen(false)} className="p-2.5 rounded-full bg-white/15 hover:bg-white/25 transition-colors"><X className="w-5 h-5 text-white" /></button>
          </div>
          <div className="flex-1 flex items-center justify-center px-4 relative min-h-0">
            <button onClick={() => setGalleryIndex(prev => prev > 0 ? prev - 1 : galleryImages.length - 1)} className="absolute left-2 sm:left-6 p-2.5 rounded-full bg-white/10 hover:bg-white/20 transition-colors z-10"><ChevronLeft className="w-5 h-5 text-white" /></button>
            <img src={galleryImages[galleryIndex]} alt="" className="max-h-full max-w-full object-contain rounded-lg" onError={(e) => { e.target.style.display = 'none'; }} />
            <button onClick={() => setGalleryIndex(prev => prev < galleryImages.length - 1 ? prev + 1 : 0)} className="absolute right-2 sm:right-6 p-2.5 rounded-full bg-white/10 hover:bg-white/20 transition-colors z-10"><ChevronRight className="w-5 h-5 text-white" /></button>
          </div>
          <div className="flex-shrink-0 px-4 py-3 overflow-x-auto">
            <div className="flex gap-1.5 justify-center">
              {galleryImages.map((img, i) => (
                <button key={i} onClick={() => setGalleryIndex(i)} className={`flex-shrink-0 w-16 h-12 rounded-md overflow-hidden border-2 transition-all ${i === galleryIndex ? 'border-white opacity-100' : 'border-transparent opacity-50 hover:opacity-80'}`}>
                  <img src={img} alt="" className="w-full h-full object-cover" onError={(e) => { e.target.style.display = 'none'; }} />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Notification */}
      {notification.show && (
        <div className="fixed bottom-4 right-4 z-[200] bg-green-600 text-white px-4 py-2.5 rounded-lg shadow-lg text-sm font-medium flex items-center gap-2">
          <CheckCircle className="w-4 h-4" />{notification.message}
        </div>
      )}
      <Footer />
    </div>
  );
};

export default ActivitySearchResults;
