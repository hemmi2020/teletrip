import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { DollarSign, TrendingUp, Save, RefreshCw, AlertCircle, CheckCircle, Sliders, Globe, Search, X, MapPin, Building2 } from 'lucide-react';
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

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <RefreshCw className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="w-full space-y-6">
      {/* Top Banner */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
            <Sliders className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-gray-900">Pricing, Commission & Currency Engine</h2>
            <p className="text-xs text-gray-500">
              Live Hotelbeds API currency: <span className="font-semibold text-blue-600">AED (Dirham)</span> · Dual-currency PKR converter
            </p>
          </div>
        </div>

        <button
          onClick={handleSaveAll}
          disabled={saving}
          className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold flex items-center justify-center gap-2 transition-all shadow-md active:scale-95 disabled:opacity-50 cursor-pointer"
        >
          {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>{saving ? 'Saving Changes...' : 'Save All Settings'}</span>
        </button>
      </div>

      {message.text && (
        <div className={`p-4 rounded-xl flex items-center gap-2 ${
          message.type === 'success' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'
        }`}>
          {message.type === 'success' ? <CheckCircle className="w-5 h-5 flex-shrink-0" /> : <AlertCircle className="w-5 h-5 flex-shrink-0" />}
          <span className="text-sm font-medium">{message.text}</span>
        </div>
      )}

      {/* Grid: 1. Exchange Rates | 2. Commission & Service Charge */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Section 1: Exchange Rates */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-blue-600" />
              Live PKR Exchange Rates
            </h3>
            <div className="flex items-center gap-2">
              <label className="text-xs text-gray-500 font-medium">Auto-Fetch API:</label>
              <input
                type="checkbox"
                checked={autoFetchRates}
                onChange={(e) => setAutoFetchRates(e.target.checked)}
                className="w-4 h-4 accent-blue-600 cursor-pointer"
              />
            </div>
          </div>

          <p className="text-xs text-gray-500">
            Rates auto-update hourly. Enter a value below to set a custom manual exchange rate override.
          </p>

          <div className="space-y-3">
            {[
              { code: 'AED', name: 'UAE Dirham (Hotelbeds Live)', flag: '🇦🇪' },
              { code: 'EUR', name: 'Euro', flag: '🇪🇺' },
              { code: 'USD', name: 'US Dollar', flag: '🇺🇸' },
              { code: 'GBP', name: 'British Pound', flag: '🇬🇧' }
            ].map(({ code, name, flag }) => {
              const liveVal = rates[code] || 0;
              const isPrimary = code === primaryCurrency;

              return (
                <div key={code} className={`p-3 rounded-lg border flex items-center justify-between gap-3 ${
                  isPrimary ? 'bg-blue-50/50 border-blue-200' : 'bg-gray-50 border-gray-200'
                }`}>
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="text-xl">{flag}</span>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-sm text-gray-900">{code}</span>
                        {isPrimary && (
                          <span className="text-[10px] bg-blue-600 text-white font-bold px-1.5 py-0.2 rounded">
                            PRIMARY
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-gray-500 truncate block">{name}</span>
                    </div>
                  </div>

                  <div className="text-right flex items-center gap-2 flex-shrink-0">
                    <div className="text-right">
                      <div className="text-xs text-gray-400">Live Rate</div>
                      <div className="text-sm font-bold text-gray-800">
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
                        className="w-24 px-2 py-1 text-sm border rounded bg-white text-right font-medium"
                        title={`Manual ${code} to PKR override`}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {lastUpdated && (
            <p className="text-[11px] text-gray-400">
              Last synced: {new Date(lastUpdated).toLocaleString()}
            </p>
          )}
        </div>

        {/* Section 2: Commission & Service Charges */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 space-y-5">
          <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-emerald-600" />
            Agency Markup & Service Charges
          </h3>

          {/* Commission / Markup Input */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <label className="text-xs font-bold text-gray-800 uppercase tracking-wider">
                Agency Commission / Markup (%)
              </label>
              <span className="text-xs font-black text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded">
                +{commissionPercentage}%
              </span>
            </div>
            <p className="text-xs text-gray-500">
              Added directly to the supplier net rate. Displayed customer prices in AED (and PKR) will reflect this margin.
            </p>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={commissionPercentage}
                onChange={(e) => setCommissionPercentage(parseFloat(e.target.value) || 0)}
                className="w-32 px-3 py-2 text-base font-bold border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                placeholder="0"
              />
              <span className="text-xs text-gray-500">
                e.g. 10% adds AED 100 on an AED 1,000 net hotel booking.
              </span>
            </div>
          </div>

          <div className="border-t border-gray-100" />

          {/* Dummy Crossout Discount (%) */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <label className="text-xs font-bold text-gray-800 uppercase tracking-wider">
                Dummy Crossout Discount (%)
              </label>
              <span className="text-xs font-black text-amber-600 bg-amber-50 px-2 py-0.5 rounded">
                -{dummyDiscountPercentage}%
              </span>
            </div>
            <p className="text-xs text-gray-500">
              When &gt; 0%, displays a higher crossed-out price with a -{dummyDiscountPercentage}% badge while keeping the actual price as the discounted rate. Set to 0 to show Hotelbeds price directly.
            </p>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min="0"
                max="90"
                step="1"
                value={dummyDiscountPercentage}
                onChange={(e) => setDummyDiscountPercentage(parseFloat(e.target.value) || 0)}
                className="w-32 px-3 py-2 text-base font-bold border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                placeholder="0"
              />
              <span className="text-xs text-gray-500">
                0% = disabled (direct price).
              </span>
            </div>

            {dummyDiscountPercentage > 0 && (
              <div className="pt-2 space-y-2">
                <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider">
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
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
                        (opt.id === 'all' ? dummyDiscountScope === 'all' : dummyDiscountScope !== 'all')
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {(dummyDiscountScope === 'city' || dummyDiscountScope === 'custom') && (
                  <div className="space-y-2">
                    <label className="block text-[11px] font-semibold text-gray-600">
                      Search & Select Target Cities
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
                      <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={cityQuery}
                        onChange={(e) => setCityQuery(e.target.value)}
                        placeholder="Search city or destination (e.g. Dubai, Makkah)..."
                        className="w-full pl-8 pr-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-amber-500"
                      />
                      {cityResults.length > 0 && (
                        <div className="absolute z-30 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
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
                                className="w-full text-left px-3 py-2 text-xs hover:bg-amber-50 flex items-center justify-between border-b border-gray-100 last:border-0 cursor-pointer"
                              >
                                <span className="font-semibold text-gray-800">{label}</span>
                                <span className="text-[10px] text-gray-400">{loc.country || loc.code || ''}</span>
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
                    <label className="block text-[11px] font-semibold text-gray-600">
                      Search & Select Target Hotels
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
                      <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={hotelQuery}
                        onChange={(e) => setHotelQuery(e.target.value)}
                        placeholder="Search hotel name (e.g. Towers Rotana, Atlantis)..."
                        className="w-full pl-8 pr-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-2 focus:ring-amber-500"
                      />
                      {hotelResults.length > 0 && (
                        <div className="absolute z-30 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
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
                              className="w-full text-left px-3 py-2 text-xs hover:bg-amber-50 flex items-center justify-between border-b border-gray-100 last:border-0 cursor-pointer"
                            >
                              <span className="font-semibold text-gray-800 truncate">{h.name}</span>
                              <span className="text-[10px] text-gray-400 shrink-0 ml-2">{h.city || h.destinationName || h.code}</span>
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

          <div className="border-t border-gray-100" />

          {/* Service Charge / Local Payment Fee */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <label className="text-xs font-bold text-gray-800 uppercase tracking-wider">
                Service Charge / Local Payment Fee (%)
              </label>
              <span className="text-xs font-black text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                +{serviceChargePercentage}%
              </span>
            </div>
            <p className="text-xs text-gray-500">
              Percentage added to the final PKR amount for bank handling and local transaction processing.
            </p>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min="0"
                max="20"
                step="0.1"
                value={serviceChargePercentage}
                onChange={(e) => setServiceChargePercentage(parseFloat(e.target.value) || 0)}
                className="w-32 px-3 py-2 text-base font-bold border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                placeholder="1"
              />
              <span className="text-xs text-gray-500">
                Default 1% (applied on checkout and PKR price display).
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Section 3: Live Interactive Price Calculator */}
      <div className="bg-gradient-to-br from-gray-50 to-blue-50/40 rounded-xl border border-gray-200 p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-blue-600" />
              Live Pricing Simulator
            </h3>
            <p className="text-xs text-gray-500">
              Test how a supplier price will look to a customer based on current settings.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-gray-600">Simulate Net:</span>
            <input
              type="number"
              value={simNetPrice}
              onChange={(e) => setSimNetPrice(parseFloat(e.target.value) || 0)}
              className="w-28 px-2.5 py-1 text-sm font-bold bg-white border border-gray-300 rounded-md"
            />
            <select
              value={simCurrency}
              onChange={(e) => setSimCurrency(e.target.value)}
              className="px-2 py-1 text-sm font-bold bg-white border border-gray-300 rounded-md"
            >
              <option value="AED">AED</option>
              <option value="EUR">EUR</option>
              <option value="USD">USD</option>
            </select>
          </div>
        </div>

        {/* Breakdown Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
          <div>
            <div className="text-[11px] text-gray-400 font-medium">Supplier Net Price</div>
            <div className="text-base font-extrabold text-gray-900">{simCurrency} {simNetPrice.toLocaleString()}</div>
            <div className="text-[10px] text-gray-400">Hotelbeds API rate</div>
          </div>

          <div>
            <div className="text-[11px] text-gray-400 font-medium">+ Agency Profit ({commissionPercentage}%)</div>
            <div className="text-base font-extrabold text-emerald-600">+{simCurrency} {simCommission.toLocaleString()}</div>
            <div className="text-[10px] text-emerald-600 font-medium">Your Margin</div>
          </div>

          <div>
            <div className="text-[11px] text-gray-400 font-medium">Customer Retail Price</div>
            <div className="text-lg font-black text-blue-600">{simCurrency} {simRetail.toLocaleString()}</div>
            <div className="text-[10px] text-blue-600 font-medium">Displayed on Card</div>
          </div>

          <div>
            <div className="text-[11px] text-gray-400 font-medium">Total PKR Amount</div>
            <div className="text-lg font-black text-gray-900">PKR {simTotalPKR.toLocaleString()}</div>
            <div className="text-[10px] text-gray-400">Includes {serviceChargePercentage}% service fee</div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CurrencySettings;
