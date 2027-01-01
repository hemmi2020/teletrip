import React, { createContext, useContext, useState, useEffect } from 'react';
import { getApiUrl } from '../utils/apiConfig';

const CurrencyContext = createContext();

export const SUPPORTED_DISPLAY_CURRENCIES = ['PKR', 'USD', 'AED', 'EUR'];

export const CurrencyProvider = ({ children }) => {
  const [displayCurrency, setDisplayCurrencyState] = useState(() => {
    try {
      const saved = localStorage.getItem('telitrip_display_currency');
      return SUPPORTED_DISPLAY_CURRENCIES.includes(saved) ? saved : 'PKR';
    } catch {
      return 'PKR';
    }
  });

  const setDisplayCurrency = (cur) => {
    const next = String(cur || 'PKR').toUpperCase();
    if (!SUPPORTED_DISPLAY_CURRENCIES.includes(next)) return;
    setDisplayCurrencyState(next);
    try {
      localStorage.setItem('telitrip_display_currency', next);
    } catch {
      // ignore storage errors
    }
  };
  const [rates, setRates] = useState({
    AED: 75.39,
    EUR: 309.84,
    USD: 276.69,
    GBP: 370.90,
    PKR: 1.00
  });
  const [commissionPercentage, setCommissionPercentage] = useState(0);
  const [dummyDiscountPercentage, setDummyDiscountPercentage] = useState(0);
  const [dummyDiscountScope, setDummyDiscountScope] = useState('all');
  const [dummyDiscountCities, setDummyDiscountCities] = useState([]);
  const [dummyDiscountHotels, setDummyDiscountHotels] = useState([]);
  const [serviceChargePercentage, setServiceChargePercentage] = useState(1);
  const [primaryCurrency, setPrimaryCurrency] = useState('AED');
  const [rate, setRate] = useState(75.39);
  const [markup, setMarkup] = useState(0);
  const [txFee, setTxFee] = useState(1);
  const [loading, setLoading] = useState(true);

  const API_BASE = getApiUrl();

  const fetchRate = async () => {
    try {
      const res = await fetch(`${API_BASE}/currency/rate`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.data) {
          const d = data.data;
          if (d.rates) setRates(d.rates);
          const comm = parseFloat(d.commissionPercentage) || 0;
          const dummyDisc = parseFloat(d.dummyDiscountPercentage) || 0;
          const service = parseFloat(d.serviceChargePercentage ?? d.transactionFeePercentage) || 1;
          const prim = d.primaryCurrency || 'AED';
          setCommissionPercentage(comm);
          setDummyDiscountPercentage(dummyDisc);
          setDummyDiscountScope(d.dummyDiscountScope || 'all');
          setDummyDiscountCities(Array.isArray(d.dummyDiscountCities) ? d.dummyDiscountCities : []);
          setDummyDiscountHotels(Array.isArray(d.dummyDiscountHotels) ? d.dummyDiscountHotels : []);
          setServiceChargePercentage(service);
          setPrimaryCurrency(prim);
          setRate(d.rates?.[prim] || d.exchangeRate || 75.39);
          setMarkup(comm);
          setTxFee(service);
        }
      }
    } catch (err) {
      console.error('Currency rate fetch error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRate();
    // Refresh every 30 minutes
    const interval = setInterval(fetchRate, 1800000);
    return () => clearInterval(interval);
  }, []);

  // Calculate marked-up customer price in original currency (e.g. AED)
  const applyCommission = (amount) => {
    const num = parseFloat(amount);
    if (isNaN(num) || num <= 0) return 0;
    if (!commissionPercentage || commissionPercentage <= 0) return num;
    return Math.round((num * (1 + commissionPercentage / 100)) * 100) / 100;
  };

  // Convert to PKR with exchange rate, commission & service charge
  // amount: supplier net or customer retail amount
  // currency: 'AED' | 'EUR' | 'USD' | 'GBP' (defaults to primaryCurrency or 'AED')
  // isAlreadyRetail: if true, does not re-apply commission
  const convert = (amount, currency = null, isAlreadyRetail = false) => {
    const num = parseFloat(amount);
    if (isNaN(num) || num <= 0) return null;

    const cur = (currency || primaryCurrency || 'AED').toUpperCase();
    if (cur === 'PKR') return Math.round(num * 100) / 100;
    const exRate = rates[cur] || (cur === 'AED' ? 75.39 : cur === 'EUR' ? 309.84 : cur === 'USD' ? 276.69 : 75.39);

    const retailAmount = isAlreadyRetail ? num : applyCommission(num);
    const basePKR = retailAmount * exRate;
    const fee = (basePKR * serviceChargePercentage) / 100;
    return Math.round((basePKR + fee) * 100) / 100;
  };

  const formatPKR = (amount, currency = null, isAlreadyRetail = false) => {
    const pkr = convert(amount, currency, isAlreadyRetail);
    if (pkr === null) return null;
    return `PKR ${Math.round(pkr).toLocaleString('en-PK')}`;
  };

  // Calculate higher crossed-out price when dummyDiscountPercentage > 0 (respecting scope)
  const getCrossoutPrice = (actualPrice, hotel = null) => {
    const num = parseFloat(actualPrice);
    if (isNaN(num) || num <= 0 || !dummyDiscountPercentage || dummyDiscountPercentage <= 0 || dummyDiscountPercentage >= 100) {
      return null;
    }
    if (hotel && dummyDiscountScope !== 'all') {
      const cityTargets = (dummyDiscountCities || []).map((c) => c.toLowerCase().trim()).filter(Boolean);
      const hotelTargets = (dummyDiscountHotels || []).map((h) => h.toLowerCase().trim()).filter(Boolean);
      const checkCity = dummyDiscountScope === 'city' || dummyDiscountScope === 'custom';
      const checkHotel = dummyDiscountScope === 'hotel' || dummyDiscountScope === 'custom';

      const cityHay = [
        hotel.destinationName,
        hotel.destination,
        hotel.city,
        hotel.zone,
        hotel.zoneName,
        hotel.destinationCode,
        hotel.address,
        hotel.location
      ].filter(Boolean).map((v) => String(v).toLowerCase().trim());
      const hotelHay = [hotel.code, hotel.id, hotel.name]
        .filter(Boolean).map((v) => String(v).toLowerCase().trim());

      const cityMatch = checkCity && cityTargets.length > 0 && cityHay.some((v) => cityTargets.some((t) => v === t || v.includes(t)));
      const hotelMatch = checkHotel && hotelTargets.length > 0 && hotelHay.some((v) => hotelTargets.some((t) => v === t || v.includes(t)));

      if (!cityMatch && !hotelMatch) return null;
    }
    return Math.round((num / (1 - dummyDiscountPercentage / 100)) * 100) / 100;
  };

  const convertFromPKR = (pkrAmount, targetCurrency = displayCurrency) => {
    const num = parseFloat(pkrAmount);
    if (isNaN(num) || num <= 0) return null;
    const target = String(targetCurrency || 'PKR').toUpperCase();
    if (target === 'PKR') return num;
    const targetRate = rates[target];
    if (!targetRate || targetRate <= 0) return num;
    return num / targetRate;
  };

  const formatDisplayPrice = (pkrAmount, targetCurrency = displayCurrency) => {
    const target = String(targetCurrency || 'PKR').toUpperCase();
    const val = convertFromPKR(pkrAmount, target);
    if (val === null) return null;
    return `${target} ${Math.round(val).toLocaleString('en-US')}`;
  };

  const formatPrice = (amount, currency = null, isAlreadyRetail = false) => {
    const pkr = convert(amount, currency, isAlreadyRetail);
    if (pkr === null) return null;
    return formatDisplayPrice(pkr, displayCurrency);
  };

  return (
    <CurrencyContext.Provider value={{
      rates,
      rate,
      displayCurrency,
      setDisplayCurrency,
      supportedDisplayCurrencies: SUPPORTED_DISPLAY_CURRENCIES,
      convertFromPKR,
      formatDisplayPrice,
      formatPrice,
      commissionPercentage,
      dummyDiscountPercentage,
      dummyDiscountScope,
      dummyDiscountCities,
      dummyDiscountHotels,
      serviceChargePercentage,
      primaryCurrency,
      markup,
      txFee,
      loading,
      applyCommission,
      convert,
      formatPKR,
      getCrossoutPrice,
      refreshRates: fetchRate
    }}>
      {children}
    </CurrencyContext.Provider>
  );
};

export const useCurrency = () => useContext(CurrencyContext);
