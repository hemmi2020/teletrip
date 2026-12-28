import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { DollarSign, TrendingUp, Save, RefreshCw, AlertCircle, CheckCircle, Sliders, Globe, Search, X, MapPin, Building2, ArrowRight, Loader2 } from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import { getApiUrl } from '../utils/apiConfig';

const CurrencySettings = ({ showToast }) => {
  const { refreshRates } = useCurrency();

  const [rates, setRates] = useState({
    AED: 75.39,
    EUR: 309.84,
    USD: 276.69,
    GBP: 370.90
  });
  const [manualRates, setManualRates] = useState({
    AED: '',
    EUR: '',
    USD: '',
    GBP: ''
  });
  const [autoFetchRates, setAutoFetchRates] = useState(true);
  const [commissionPercentage, setCommissionPercentage] = useState(0);
  const [dummyDiscountPercentage, setDummyDiscountPercentage] = useState(0);
  const [dummyDiscountScope, setDummyDiscountScope] = useState('all');
  const [dummyDiscountCities, setDummyDiscountCities] = useState([]);
  const [dummyDiscountHotels, setDummyDiscountHotels] = useState([]);
  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState([]);
  const [hotelQuery, setHotelQuery] = useState('');
  const [hotelResults, setHotelResults] = useState([]);
  const [serviceChargePercentage, setServiceChargePercentage] = useState(1);
  const [primaryCurrency, setPrimaryCurrency] = useState('AED');

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });
  const [lastUpdated, setLastUpdated] = useState(null);

  // Live test calculator state
  const [simNetPrice, setSimNetPrice] = useState(1000);
  const [simCurrency, setSimCurrency] = useState('AED');

  useEffect(() => {
    fetchSettings();
  }, []);

  useEffect(() => {
    if ((dummyDiscountScope !== 'city' && dummyDiscountScope !== 'custom') || cityQuery.trim().length < 2) {
      setCityResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await axios.get(`${getApiUrl()}/locations/search?q=${encodeURIComponent(cityQuery.trim())}`);
        const raw = res.data?.success && Array.isArray(res.data.data) ? res.data.data : (Array.isArray(res.data) ? res.data : []);
        setCityResults(raw.filter((loc) => loc.type !== 'hotel' && !loc.hotelCode).slice(0, 8));
      } catch {
        setCityResults([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [cityQuery, dummyDiscountScope]);

  useEffect(() => {
    if ((dummyDiscountScope !== 'hotel' && dummyDiscountScope !== 'custom') || hotelQuery.trim().length < 2) {
      setHotelResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await axios.get(`${getApiUrl()}/hotels/search-by-name?q=${encodeURIComponent(hotelQuery.trim())}`);
        if (res.data?.success && Array.isArray(res.data.data)) {
          setHotelResults(res.data.data.slice(0, 8));
        }
      } catch {
        setHotelResults([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [hotelQuery, dummyDiscountScope]);

  const fetchSettings = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
      const response = await axios.get(
        `${getApiUrl()}/currency/settings`,
        { headers: { 'Authorization': `Bearer ${token}` } }
      );

      if (response.data.success && response.data.data) {
        const d = response.data.data;
        if (d.rates) setRates(d.rates);
        setCommissionPercentage(d.commissionPercentage ?? 0);
        setDummyDiscountPercentage(d.dummyDiscountPercentage ?? 0);
        setDummyDiscountScope(d.dummyDiscountScope || 'all');
        setDummyDiscountCities(Array.isArray(d.dummyDiscountCities) ? d.dummyDiscountCities : []);
        setDummyDiscountHotels(Array.isArray(d.dummyDiscountHotels) ? d.dummyDiscountHotels : []);
        setServiceChargePercentage(d.serviceChargePercentage ?? d.transactionFeePercentage ?? 1);
        setPrimaryCurrency(d.primaryCurrency || 'AED');
        setAutoFetchRates(d.autoFetchRates !== false);
        setManualRates({
          AED: d.manualRates?.AED || '',
          EUR: d.manualRates?.EUR || '',
          USD: d.manualRates?.USD || '',
          GBP: d.manualRates?.GBP || ''
        });
        setLastUpdated(d.lastUpdated);
      }
    } catch (error) {
      const errorMsg = error.response?.data?.message || 'Failed to load settings';
      setMessage({ type: 'error', text: errorMsg });
      if (showToast) showToast(errorMsg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveAll = async () => {
    if (commissionPercentage < 0 || commissionPercentage > 100) {
      setMessage({ type: 'error', text: 'Commission must be between 0% and 100%' });
      return;
    }
    if (serviceChargePercentage < 0 || serviceChargePercentage > 20) {
      setMessage({ type: 'error', text: 'Service charge must be between 0% and 20%' });
      return;
    }

    setSaving(true);
    setMessage({ type: '', text: '' });

    try {
      const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
      const payload = {
        commissionPercentage: parseFloat(commissionPercentage) || 0,
        dummyDiscountPercentage: parseFloat(dummyDiscountPercentage) || 0,
        dummyDiscountScope,
        dummyDiscountCities: Array.isArray(dummyDiscountCities) ? dummyDiscountCities : [],
        dummyDiscountHotels: Array.isArray(dummyDiscountHotels) ? dummyDiscountHotels : [],
        serviceChargePercentage: parseFloat(serviceChargePercentage) || 1,
        primaryCurrency,
        autoFetchRates,
        manualRates: {
          AED: manualRates.AED ? parseFloat(manualRates.AED) : null,
          EUR: manualRates.EUR ? parseFloat(manualRates.EUR) : null,
          USD: manualRates.USD ? parseFloat(manualRates.USD) : null,
          GBP: manualRates.GBP ? parseFloat(manualRates.GBP) : null
        }
      };

      const response = await axios.put(
        `${getApiUrl()}/currency/settings`,
        payload,
        {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        }
      );

      if (response.data.success) {
        setMessage({ type: 'success', text: 'Pricing, commission & currency settings updated successfully!' });
        if (showToast) showToast('Settings saved successfully!', 'success');
        if (response.data.data?.rates) setRates(response.data.data.rates);
        setLastUpdated(response.data.data?.lastUpdated || new Date().toISOString());
        if (refreshRates) refreshRates();
        setTimeout(() => setMessage({ type: '', text: '' }), 4000);
      }
    } catch (error) {
      const errorMsg = error.response?.data?.message || 'Failed to update settings';
      setMessage({ type: 'error', text: errorMsg });
      if (showToast) showToast(errorMsg, 'error');
    } finally {
      setSaving(false);
    }
  };

  // Calculation for live simulator
  const simRate = (autoFetchRates ? rates[simCurrency] : (parseFloat(manualRates[simCurrency]) || rates[simCurrency])) || 75.39;
  const simCommission = Math.round(simNetPrice * (commissionPercentage / 100) * 100) / 100;
  const simRetail = Math.round((simNetPrice + simCommission) * 100) / 100;
  const simBasePKR = Math.round(simRetail * simRate);
  const simFeePKR = Math.round(simBasePKR * (serviceChargePercentage / 100));
  const simTotalPKR = simBasePKR + simFeePKR;
  const simCrossoutRetail = dummyDiscountPercentage > 0 && dummyDiscountPercentage < 100
    ? Math.round((simRetail / (1 - dummyDiscountPercentage / 100)) * 100) / 100
    : null;
  const simCrossoutPKR = dummyDiscountPercentage > 0 && dummyDiscountPercentage < 100
    ? Math.round(simTotalPKR / (1 - dummyDiscountPercentage / 100))
    : null;

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-12 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="w-full space-y-5">
      {/* Top Header Card */}
      <div className="bg-white rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] border border-slate-200/90 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center shrink-0">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 tracking-tight text-balance">Pricing, Commission &amp; Currency Engine</h2>
            <p className="text-xs text-slate-500 mt-0.5 text-pretty">
              Live Hotelbeds API currency: <span className="font-semibold text-blue-600">AED (Dirham)</span> &middot; Dual-currency PKR converter
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSaveAll}
          disabled={saving}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors transition-transform active:scale-[0.96] disabled:opacity-50 cursor-pointer shrink-0 self-start sm:self-auto"
        >
          {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          <span>{saving ? 'Saving Changes...' : 'Save All Settings'}</span>
        </button>
      </div>

      {message.text && (
        <div className={`p-3.5 rounded-xl flex items-center gap-2.5 border ${
          message.type === 'success' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'
        }`}>
          {message.type === 'success' ? <CheckCircle className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span className="text-xs font-medium">{message.text}</span>
        </div>
      )}

      {/* Grid: 1. Exchange Rates | 2. Commission & Service Charge */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Section 1: Exchange Rates */}
        <div className="bg-white rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] border border-slate-200/90 p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-blue-600" />
              Live PKR Exchange Rates
            </h3>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[11px] text-slate-500 font-semibold">Auto-Fetch</span>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(autoFetchRates)}
                aria-label="Auto-fetch live exchange rates"
                onClick={() => setAutoFetchRates(!autoFetchRates)}
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors cursor-pointer ${
                  autoFetchRates ? 'bg-blue-600' : 'bg-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                    autoFetchRates ? 'translate-x-[18px]' : 'translate-x-[3px]'
                  }`}
                />
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-500 text-pretty">
            Rates auto-update hourly. Turn off Auto-Fetch to enter custom manual exchange rate overrides.
          </p>

          <div className="space-y-2.5">
            {[
              { code: 'AED', name: 'UAE Dirham (Hotelbeds Live)', flag: '🇦🇪' },
              { code: 'EUR', name: 'Euro', flag: '🇪🇺' },
              { code: 'USD', name: 'US Dollar', flag: '🇺🇸' },
              { code: 'GBP', name: 'British Pound', flag: '🇬🇧' }
            ].map(({ code, name, flag }) => {
              const liveVal = rates[code] || 0;
              const isPrimary = code === primaryCurrency;

              return (
                <div key={code} className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                  isPrimary ? 'bg-blue-50/50 border-blue-200/80' : 'bg-slate-50/80 border-slate-200/80'
                }`}>
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span className="text-xl shrink-0">{flag}</span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-sm text-slate-900">{code}</span>
                        {isPrimary && (
                          <span className="text-[9px] bg-blue-600 text-white font-bold px-1.5 py-0.5 rounded uppercase tracking-wide">
                            Primary
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500 truncate block">{name}</span>
                    </div>
                  </div>

                  <div className="text-right flex items-center gap-2.5 shrink-0">
                    <div className="text-right">
                      <div className="text-[10px] font-medium text-slate-400 uppercase tracking-wide">Live Rate</div>
                      <div className="text-sm font-bold text-slate-800 tabular-nums">
                        1 {code} = {liveVal} PKR
                      </div>
                    </div>
                    {!autoFetchRates && (
                      <input
                        type="number"
                        step="0.01"
                        placeholder={String(liveVal)}
                        value={manualRates[code]}
                        onChange={(e) => setManualRates({ ...manualRates, [code]: e.target.value })}
                        className="w-24 px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-right font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                        title={`Manual ${code} to PKR override`}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {lastUpdated && (
            <p className="text-[11px] text-slate-400 tabular-nums">
              Last synced: {new Date(lastUpdated).toLocaleString()}
            </p>
          )}
        </div>

        {/* Section 2: Commission & Service Charges */}
        <div className="bg-white rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] border border-slate-200/90 p-5 sm:p-6 space-y-5">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-emerald-600" />
            Agency Markup &amp; Service Charges
          </h3>

          {/* Commission / Markup Input */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <label htmlFor="currency-commission" className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Agency Commission / Markup (%)
              </label>
              <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-full tabular-nums">
                +{commissionPercentage}%
              </span>
            </div>
            <p className="text-xs text-slate-500 text-pretty">
              Added directly to the supplier net rate. Displayed customer prices in AED (and PKR) will reflect this margin.
            </p>
            <div className="flex items-center gap-3">
              <input
                id="currency-commission"
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={commissionPercentage}
                onChange={(e) => setCommissionPercentage(parseFloat(e.target.value) || 0)}
                className="w-28 px-3 py-2 text-sm font-bold border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                placeholder="0"
              />
              <span className="text-xs text-slate-500">
                e.g. 10% adds AED 100 on an AED 1,000 net hotel booking.
              </span>
            </div>
          </div>

          <div className="border-t border-slate-100" />

          {/* Dummy Crossout Discount (%) */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <label htmlFor="currency-dummy-discount" className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Dummy Crossout Discount (%)
              </label>
              <span className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200/70 px-2 py-0.5 rounded-full tabular-nums">
                -{dummyDiscountPercentage}%
              </span>
            </div>
            <p className="text-xs text-slate-500 text-pretty">
              When &gt; 0%, displays a higher crossed-out price with a -{dummyDiscountPercentage}% badge while keeping the actual price as the discounted rate. Set to 0 to show Hotelbeds price directly.
            </p>
            <div className="flex items-center gap-3">
              <input
                id="currency-dummy-discount"
                type="number"
                min="0"
                max="90"
                step="1"
                value={dummyDiscountPercentage}
                onChange={(e) => setDummyDiscountPercentage(parseFloat(e.target.value) || 0)}
                className="w-28 px-3 py-2 text-sm font-bold border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                placeholder="0"
              />
              <span className="text-xs text-slate-500">
                0% = disabled (direct price).
              </span>
            </div>

            {dummyDiscountPercentage > 0 && (
              <div className="pt-2 space-y-2">
                <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                  Apply Discount Scope
                </label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'all', label: 'All Hotels (Sitewide)' },
                    { id: 'custom', label: 'Specific Cities & Hotels' }
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDummyDiscountScope(opt.id)}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-colors transition-transform active:scale-[0.96] cursor-pointer ${
                        (opt.id === 'all' ? dummyDiscountScope === 'all' : dummyDiscountScope !== 'all')
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {(dummyDiscountScope === 'city' || dummyDiscountScope === 'custom') && (
                  <div className="space-y-2">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Search &amp; Select Target Cities
                    </label>
                    {dummyDiscountCities.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {dummyDiscountCities.map((city) => (
                          <span key={city} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold">
                            <MapPin className="w-3 h-3" />
                            {city}
                            <button
                              type="button"
                              onClick={() => setDummyDiscountCities((prev) => prev.filter((c) => c !== city))}
                              className="hover:text-red-600 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={cityQuery}
                        onChange={(e) => setCityQuery(e.target.value)}
                        placeholder="Search city or destination (e.g. Dubai, Makkah)..."
                        className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                      />
                      {cityResults.length > 0 && (
                        <div className="absolute z-30 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                          {cityResults.map((loc, idx) => {
                            const label = loc.name || loc.city || loc.destinationName || loc.code;
                            const val = loc.name || loc.code;
                            return (
                              <button
                                key={`${val}-${idx}`}
                                type="button"
                                onClick={() => {
                                  if (val && !dummyDiscountCities.includes(val)) {
                                    setDummyDiscountCities((prev) => [...prev, val]);
                                  }
                                  setCityQuery('');
                                  setCityResults([]);
                                }}
                                className="w-full text-left px-3 py-2 text-xs hover:bg-amber-50 flex items-center justify-between border-b border-slate-100 last:border-0 cursor-pointer"
                              >
                                <span className="font-semibold text-slate-800">{label}</span>
                                <span className="text-[10px] text-slate-400">{loc.country || loc.code || ''}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {(dummyDiscountScope === 'hotel' || dummyDiscountScope === 'custom') && (
                  <div className="space-y-2">
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Search &amp; Select Target Hotels
                    </label>
                    {dummyDiscountHotels.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {dummyDiscountHotels.map((h) => (
                          <span key={h} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold">
                            <Building2 className="w-3 h-3" />
                            {h}
                            <button
                              type="button"
                              onClick={() => setDummyDiscountHotels((prev) => prev.filter((item) => item !== h))}
                              className="hover:text-red-600 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={hotelQuery}
                        onChange={(e) => setHotelQuery(e.target.value)}
                        placeholder="Search hotel name (e.g. Towers Rotana, Atlantis)..."
                        className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                      />
                      {hotelResults.length > 0 && (
                        <div className="absolute z-30 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                          {hotelResults.map((h, idx) => (
                            <button
                              key={`${h.code || h.name}-${idx}`}
                              type="button"
                              onClick={() => {
                                const val = h.name || h.code;
                                if (val && !dummyDiscountHotels.includes(val)) {
                                  setDummyDiscountHotels((prev) => [...prev, val]);
                                }
                                setHotelQuery('');
                                setHotelResults([]);
                              }}
                              className="w-full text-left px-3 py-2 text-xs hover:bg-amber-50 flex items-center justify-between border-b border-slate-100 last:border-0 cursor-pointer"
                            >
                              <span className="font-semibold text-slate-800 truncate">{h.name}</span>
                              <span className="text-[10px] text-slate-400 shrink-0 ml-2">{h.city || h.destinationName || h.code}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="border-t border-slate-100" />

          {/* Service Charge / Local Payment Fee */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <label htmlFor="currency-service-fee" className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Service Charge / Local Payment Fee (%)
              </label>
              <span className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200/70 px-2 py-0.5 rounded-full tabular-nums">
                +{serviceChargePercentage}%
              </span>
            </div>
            <p className="text-xs text-slate-500 text-pretty">
              Percentage added to the final PKR amount for bank handling and local transaction processing.
            </p>
            <div className="flex items-center gap-3">
              <input
                id="currency-service-fee"
                type="number"
                min="0"
                max="20"
                step="0.1"
                value={serviceChargePercentage}
                onChange={(e) => setServiceChargePercentage(parseFloat(e.target.value) || 0)}
                className="w-28 px-3 py-2 text-sm font-bold border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                placeholder="1"
              />
              <span className="text-xs text-slate-500">
                Default 1% (applied on checkout and PKR price display).
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Section 3: Live Interactive Price Calculator */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-blue-600" />
              Live Pricing Simulator
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Preview how a supplier net rate flows to the final price shown to customers.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-semibold text-slate-600">Simulate Net:</span>
            <input
              type="number"
              value={simNetPrice}
              onChange={(e) => setSimNetPrice(parseFloat(e.target.value) || 0)}
              className="w-28 px-2.5 py-1.5 text-sm font-bold bg-slate-50 border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
            <select
              value={simCurrency}
              onChange={(e) => setSimCurrency(e.target.value)}
              className="px-2.5 py-1.5 text-sm font-bold bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            >
              <option value="AED">AED</option>
              <option value="EUR">EUR</option>
              <option value="USD">USD</option>
            </select>
          </div>
        </div>

        {/* Flow Breakdown Row */}
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] items-stretch gap-2.5">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Supplier Net</div>
            <div className="text-base font-extrabold text-slate-900 tabular-nums mt-0.5">{simCurrency} {simNetPrice.toLocaleString()}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">Hotelbeds API rate</div>
          </div>

          <div className="hidden sm:flex items-center justify-center text-slate-300">
            <ArrowRight className="w-4 h-4" />
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/70">
            <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">+ Agency Markup</div>
            <div className="text-base font-extrabold text-emerald-700 tabular-nums mt-0.5">+{simCurrency} {simCommission.toLocaleString()}</div>
            <div className="text-[10px] text-emerald-600 font-medium mt-0.5 tabular-nums">{commissionPercentage}% margin</div>
          </div>

          <div className="hidden sm:flex items-center justify-center text-slate-300">
            <ArrowRight className="w-4 h-4" />
          </div>

          <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200/70">
            <div className="text-[10px] font-bold uppercase tracking-wide text-blue-700">Customer Retail</div>
            {simCrossoutRetail && (
              <div className="text-[11px] text-slate-400 line-through tabular-nums">{simCurrency} {simCrossoutRetail.toLocaleString()}</div>
            )}
            <div className="text-base font-extrabold text-blue-700 tabular-nums mt-0.5">{simCurrency} {simRetail.toLocaleString()}</div>
            <div className="text-[10px] text-blue-600 font-medium mt-0.5">
              {simCrossoutRetail ? `Shows -${dummyDiscountPercentage}% badge` : 'Displayed on card'}
            </div>
          </div>

          <div className="hidden sm:flex items-center justify-center text-slate-300">
            <ArrowRight className="w-4 h-4" />
          </div>

          <div className="p-3.5 rounded-xl bg-slate-900 text-white border border-slate-800">
            <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Total PKR (+ Fee)</div>
            {simCrossoutPKR && (
              <div className="text-[11px] text-slate-400 line-through tabular-nums">PKR {simCrossoutPKR.toLocaleString()}</div>
            )}
            <div className="text-base font-extrabold tabular-nums mt-0.5">PKR {simTotalPKR.toLocaleString()}</div>
            <div className="text-[10px] text-slate-300 mt-0.5 tabular-nums">Incl. {serviceChargePercentage}% service fee</div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CurrencySettings;
