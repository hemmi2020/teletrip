import React, { useState, useEffect, useContext, useMemo, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { UserDataContext, useCart, AuthModal } from './components/CartSystem';
import { useCurrency } from './context/CurrencyContext';
import { getApiBaseUrl, getApiUrl } from './utils/apiConfig';
import { formatFullDate, formatFullDateTime } from './utils/dateFormat';
import Header from './components/Header';
import BookingVoucher from './components/BookingVoucher';
import CheckoutErrorModal from './components/CheckoutErrorModal';
import { getOnBehalfUser, clearOnBehalfUser, getOnBehalfDisplayName } from './utils/onBehalfSession';
import { getActivePromo, clearActivePromo } from './utils/promoSession';
import axios from 'axios';
import { hotelApi } from './services/hotelApi';
import { 
  User, 
  CreditCard, 
  Lock,
  AlertCircle,
  Building2,
  Wallet,
  Loader2,
  ShieldCheck,
  CheckCircle,
  Clock,
  ShoppingBag
} from 'lucide-react';
import { AnimatedIcon } from './components/common/AnimatedIcon';

const computeItemsTotal = (itemsList) =>
  (itemsList || []).reduce((acc, it) => {
    const val = parseFloat(it?.pricePkr ?? it?.totalPrice ?? it?.price ?? 0);
    return acc + (!isNaN(val) && val > 0 ? val : 0);
  }, 0);

const computeItemFareSplit = (item, feePct = 1) => {
  const totalPkr = Math.round(parseFloat(item?.pricePkr ?? item?.totalPrice ?? item?.price ?? 0) || 0);
  if (totalPkr <= 0) return { baseFarePkr: 0, taxesAndFeesPkr: 0 };
  if (item?.baseFarePkr !== undefined && item?.taxesAndFeesPkr !== undefined) {
    const base = Math.round(parseFloat(item.baseFarePkr) || 0);
    const taxes = Math.round(parseFloat(item.taxesAndFeesPkr) || 0);
    if (base > 0 && base + taxes === totalPkr) {
      return { baseFarePkr: base, taxesAndFeesPkr: taxes };
    }
  }
  const effectivePct = feePct > 0 ? feePct : 1;
  const taxes = Math.max(1, Math.round(totalPkr - totalPkr / (1 + effectivePct / 100)));
  const base = Math.max(0, totalPkr - taxes);
  return { baseFarePkr: base, taxesAndFeesPkr: taxes };
};

const deduplicateTaxes = (taxesList = []) => {
  const seen = new Set();
  return taxesList.filter((t) => {
    if (!t) return false;
    const key = `${(t.subType || t.type || '').toUpperCase()}|${(t.currency || '').toUpperCase()}|${parseFloat(t.amount || 0).toFixed(2)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const extractApiErrorMessage = (err, fallback) => {
  const data = err?.response?.data;
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    const msgs = [...new Set(data.errors.map((e) => e?.msg || e?.message).filter(Boolean))];
    if (msgs.length > 0) return msgs.join(' ');
  }
  return data?.error || data?.message || err?.message || fallback;
};

const Checkout = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useContext(UserDataContext);
  const {
    items: cartItems,
    getTotalPrice,
    clearCart,
    holdExpiresAt,
    isHoldExpired: cartHoldExpired,
    resetHold,
    expireHold,
  } = useCart();
  const { convert, serviceChargePercentage } = useCurrency();
  const bookingRedirectingRef = useRef(false);
  const idempotencyKeyRef = useRef({ fingerprint: '', key: '' });
  const getIdempotencyKey = (fingerprint) => {
    if (idempotencyKeyRef.current.fingerprint !== fingerprint || !idempotencyKeyRef.current.key) {
      const nextKey = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
        ? crypto.randomUUID()
        : `idem_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
      idempotencyKeyRef.current = { fingerprint, key: nextKey };
    }
    return idempotencyKeyRef.current.key;
  };

  const existingBookingId = useMemo(
    () => new URLSearchParams(location.search).get('bookingId'),
    [location.search]
  );
  const [existingBooking, setExistingBooking] = useState(null);
  const [loadingExistingBooking, setLoadingExistingBooking] = useState(Boolean(existingBookingId));
  const [existingBookingError, setExistingBookingError] = useState('');
  const [showExistingVoucher, setShowExistingVoucher] = useState(false);

  const isConfirmedReservedBooking = Boolean(
    existingBooking &&
    (existingBooking.hotelBooking?.confirmationNumber ||
      existingBooking.backup?.hotelbedsBookingData?.booking?.reference ||
      existingBooking.status === 'confirmed')
  );
  const existingBookingSavedTotal = existingBooking
    ? Math.round(
        parseFloat(
          existingBooking.currencyConversion?.totalPKR ||
            existingBooking.pricing?.totalAmount ||
            existingBooking.totalAmount ||
            0
        )
      )
    : 0;

  // Get cart data from navigation state, existing bookingId, or current cart
  const rawCheckoutItems = useMemo(() => {
    if (existingBookingId) {
      if (!existingBooking) return [];
      const hb = existingBooking.hotelBooking || {};
      const rooms = Array.isArray(hb.rooms) && hb.rooms.length > 0 ? hb.rooms : [];
      const totalRetail = parseFloat(
        existingBooking.currencyConversion?.totalPKR ||
          existingBooking.pricing?.totalAmount ||
          existingBooking.totalAmount ||
          0
      );
      const perRoomPrice = rooms.length > 0 ? Math.round(totalRetail / rooms.length) : totalRetail;

      if (rooms.length > 0) {
        return rooms.map((rm, rIdx) => ({
          type: existingBooking.bookingType || 'hotel',
          id: `${existingBooking._id}-room-${rIdx}`,
          hotelName: hb.hotelName || existingBooking.hotelName || 'Reserved Hotel',
          roomName: rm.roomName || rm.name || 'Reserved Room',
          rateKey: rm.rateKey || null,
          boardName: rm.boardName || 'Room Only',
          rateClass: rm.rateClass || 'NOR',
          adults: rm.adults || 2,
          children: rm.children || 0,
          childAges: rm.childAges || [],
          checkIn: hb.checkIn || existingBooking.checkInDate,
          checkOut: hb.checkOut || existingBooking.checkOutDate,
          nights: hb.nights || 1,
          location: hb.hotelAddress?.city || hb.destinationName || '',
          taxes: rm.taxes,
          rateComments: rm.rateComments || '',
          paidFacilities: hb.paidFacilities || [],
          thumbnail: hb.images?.[0],
          pricePkr: perRoomPrice,
          totalPrice: perRoomPrice,
          currency: 'PKR',
        }));
      }

      return [{
        type: existingBooking.bookingType || 'hotel',
        id: existingBooking._id,
        hotelName: hb.hotelName || existingBooking.transferBooking?.transfers?.[0]?.vehicle || 'Reserved Booking',
        checkIn: hb.checkIn || existingBooking.transferBooking?.transfers?.[0]?.pickupDate || existingBooking.checkInDate,
        checkOut: hb.checkOut || existingBooking.transferBooking?.transfers?.[0]?.pickupDate || existingBooking.checkOutDate,
        pricePkr: totalRetail,
        totalPrice: totalRetail,
        currency: 'PKR',
      }];
    }
    return location.state?.cartItems || cartItems || [];
  }, [existingBookingId, existingBooking, location.state, cartItems]);

  // Normalize any non-PKR legacy items locally without backend currency/convert calls
  const checkoutItems = useMemo(() => {
    return rawCheckoutItems.map((item) => {
      const itemCur = (item.currency || 'PKR').toUpperCase();
      const hasPkr =
        item.pricePkr !== undefined &&
        item.pricePkr !== null &&
        !isNaN(parseFloat(item.pricePkr)) &&
        parseFloat(item.pricePkr) > 0;
      if (hasPkr || itemCur === 'PKR') {
        const pkrVal = parseFloat(item.pricePkr ?? item.totalPrice ?? item.price ?? 0) || 0;
        return { ...item, pricePkr: pkrVal, totalPrice: pkrVal, currency: 'PKR' };
      }
      const rawVal = parseFloat(item.originalAmount ?? item.totalPrice ?? item.price ?? 0) || 0;
      const converted = convert && rawVal > 0 ? convert(rawVal, itemCur) || rawVal : rawVal;
      const pkrVal = Math.round(converted * 100) / 100;
      return {
        ...item,
        originalAmount: rawVal,
        originalCurrency: itemCur,
        pricePkr: pkrVal,
        totalPrice: pkrVal,
        currency: 'PKR',
      };
    });
  }, [rawCheckoutItems, convert]);

  const initialTotal = useMemo(() => {
    const normalizedSum = computeItemsTotal(checkoutItems);
    if (normalizedSum > 0) return normalizedSum;
    const fromNav = parseFloat(location.state?.totalAmount);
    if (!isNaN(fromNav) && fromNav > 0) return fromNav;
    const fromContext = parseFloat(getTotalPrice());
    if (!isNaN(fromContext) && fromContext > 0) return fromContext;
    return 0;
  }, [checkoutItems, location.state, getTotalPrice]);

  const [totalAmount, setTotalAmount] = useState(initialTotal);
  const [promoCode, setPromoCode] = useState('');
  const [appliedPromo, setAppliedPromo] = useState(null);
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState('');
  const autoAppliedPromoRef = useRef(false);

  const handleApplyPromo = async (overrideCode) => {
    const codeToUse = (typeof overrideCode === 'string' ? overrideCode : promoCode).trim();
    if (!codeToUse) return;
    setPromoLoading(true);
    setPromoError('');
    try {
      const siteToken = localStorage.getItem('telitrip_site_access_token');
      const headers = { 'Content-Type': 'application/json' };
      if (siteToken) headers['x-site-access-token'] = siteToken;
      const firstItem = checkoutItems?.[0];
      const baseAmount = initialTotal || totalAmount;
      const res = await fetch(`${getApiUrl()}/coupons/validate`, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          code: codeToUse,
          bookingAmount: baseAmount,
          destination: firstItem?.location || '',
          city: firstItem?.city || firstItem?.destinationName || firstItem?.location || '',
          hotelName: firstItem?.hotelName || firstItem?.name || '',
          hotelCode: firstItem?.hotelCode || ''
        })
      });
      const text = await res.text();
      let json = {};
      try { json = JSON.parse(text); } catch { /* non-json */ }
      if (res.ok && json.success && json.data) {
        const discount = Math.round(parseFloat(json.data.discountAmount) || 0);
        const adjustedBase = Math.round(parseFloat(json.data.adjustedBaseAmount) || baseAmount);
        const finalAmt = json.data.finalAmount !== undefined
          ? Math.max(0, Math.round(parseFloat(json.data.finalAmount)))
          : Math.max(0, adjustedBase - discount);
        setAppliedPromo({
          code: json.data.code || codeToUse.toUpperCase(),
          discountAmount: discount,
          discountType: json.data.discountType,
          discountValue: json.data.discountValue,
          priceIncreasePercentage: Number(json.data.priceIncreasePercentage) || 0,
          adjustedBaseAmount: adjustedBase,
          finalAmount: finalAmt
        });
        setTotalAmount(finalAmt);
      } else {
        setPromoError(json.message || json.error || `Unable to validate promo code (${res.status})`);
      }
    } catch (err) {
      setPromoError(err?.message || 'Unable to validate promo code right now');
    } finally {
      setPromoLoading(false);
    }
  };

  useEffect(() => {
    if (autoAppliedPromoRef.current || appliedPromo || !initialTotal || initialTotal <= 0) return;
    if (!checkoutItems || checkoutItems.length === 0) return;
    const saved = getActivePromo();
    if (!saved?.code) return;
    autoAppliedPromoRef.current = true;
    setPromoCode(saved.code);
    handleApplyPromo(saved.code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkoutItems?.length, initialTotal]);

  const handleRemovePromo = () => {
    clearActivePromo();
    setAppliedPromo(null);
    setPromoCode('');
    setPromoError('');
    setTotalAmount(initialTotal);
  };

  const [liveQuotePolicy, setLiveQuotePolicy] = useState(null);
  const [rateValidationTick, setRateValidationTick] = useState(0);

  const hasNonRefundable =
    checkoutItems?.some(item => item.rateClass === 'NRF') ||
    (liveQuotePolicy ? liveQuotePolicy.isFreeCancellation === false : false);
  const hasFreeCancellation = checkoutItems?.length > 0 && !hasNonRefundable;
  const deadlineRaw =
    liveQuotePolicy?.customerCancellationDeadline ||
    checkoutItems?.[0]?.cancellationDeadline ||
    checkoutItems?.[0]?.cancellationPolicies?.[0]?.from ||
    checkoutItems?.[0]?.cancellationPolicy?.from;
  let formattedDeadline = '';
  if (deadlineRaw) {
    formattedDeadline = formatFullDateTime(deadlineRaw);
  }

  // State management
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [bookingStage, setBookingStage] = useState(''); // 'validating' | 'creating' | 'redirecting' | 'confirming'
  const [error, setError] = useState('');
  const [errorModalMessage, setErrorModalMessage] = useState('');
  const [success, setSuccess] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('hblpay'); // 'hblpay' or 'pay_on_site' (Pay Later)
  const [onBehalfUser, setOnBehalfUserState] = useState(() => getOnBehalfUser());
  const [adminSettlementMode, setAdminSettlementMode] = useState('unpaid'); // 'unpaid' | 'paid'
  const [sendCustomerEmail, setSendCustomerEmail] = useState(true);

  useEffect(() => {
    const sync = () => setOnBehalfUserState(getOnBehalfUser());
    window.addEventListener('onBehalfChanged', sync);
    return () => window.removeEventListener('onBehalfChanged', sync);
  }, []);
  const [serverQuoteId, setServerQuoteId] = useState(null);
  const [rateComments, setRateComments] = useState([]);
  const [excludedTaxes, setExcludedTaxes] = useState([]);
  const [paidFacilities, setPaidFacilities] = useState([]);
  const [validatedRateKeys, setValidatedRateKeys] = useState({});
  const [rateValidationError, setRateValidationError] = useState(null);
  const [fareBreakdown, setFareBreakdown] = useState({ baseFarePkr: 0, taxesAndFeesPkr: 0 });
  const [priceChangeNotice, setPriceChangeNotice] = useState(null);
  const [isValidatingRates, setIsValidatingRates] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreeNRF, setAgreeNRF] = useState(false);
  const [isHoldExpired, setIsHoldExpired] = useState(false);
  const holdExpired = existingBookingId ? false : (isHoldExpired || Boolean(cartHoldExpired));

  // If live CheckRate + date brackets classify the room as non-refundable, switch Pay Later -> HBLPay
  useEffect(() => {
    if (hasNonRefundable && paymentMethod === 'pay_on_site' && !onBehalfUser) {
      setPaymentMethod('hblpay');
    }
  }, [hasNonRefundable, paymentMethod, onBehalfUser]);

  // Fetch existing reserved booking when /checkout?bookingId=... is used
  useEffect(() => {
    if (!existingBookingId) {
      setExistingBooking(null);
      setLoadingExistingBooking(false);
      setExistingBookingError('');
      return;
    }

    let cancelled = false;
    const loadExistingBooking = async () => {
      const token = localStorage.getItem('token');
      if (!token) {
        if (!cancelled) {
          setLoadingExistingBooking(false);
          setExistingBookingError('Please sign in to complete payment for your reserved booking.');
          setShowAuthModal(true);
        }
        return;
      }

      setLoadingExistingBooking(true);
      setExistingBookingError('');
      try {
        const res = await fetch(`${getApiUrl()}/bookings/${encodeURIComponent(existingBookingId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json?.success || !json?.data) {
          throw new Error(json?.message || json?.error || 'Unable to load reserved booking.');
        }

        const loaded = json.data;
        if (cancelled) return;

        setExistingBooking(loaded);
        setPaymentMethod('hblpay');

        const guest = loaded.guestInfo?.primaryGuest || {};
        setBillingInfo((prev) => ({
          ...prev,
          firstName: guest.firstName || loaded.user?.fullname?.firstname || prev.firstName,
          lastName: guest.lastName || loaded.user?.fullname?.lastname || prev.lastName,
          email: guest.email || loaded.user?.email || prev.email,
          phone: guest.phone || loaded.user?.phone || prev.phone,
          address: guest.address || prev.address || '123 Main Street',
          city: prev.city || loaded.user?.address?.city || 'Karachi',
          state: prev.state || loaded.user?.address?.state || 'SD',
          country: 'PK',
          specialRequests: loaded.hotelBooking?.specialRequests || prev.specialRequests,
        }));

        if (['cancelled', 'refunded', 'expired'].includes(loaded.status)) {
          setExistingBookingError(`This booking cannot be paid because its status is "${loaded.status}".`);
        }
      } catch (err) {
        if (!cancelled) {
          setExistingBookingError(err?.message || 'Unable to load booking details.');
        }
      } finally {
        if (!cancelled) {
          setLoadingExistingBooking(false);
        }
      }
    };

    loadExistingBooking();
    return () => {
      cancelled = true;
    };
  }, [existingBookingId, user?.email]);

  // Inventory hold countdown timer synced with CartProvider holdExpiresAt
  const [timeLeft, setTimeLeft] = useState(() =>
    holdExpiresAt ? Math.max(0, Math.floor((holdExpiresAt - Date.now()) / 1000)) : 899
  );

  // Ensure direct/state-navigated checkouts always have an active hold timestamp
  useEffect(() => {
    if (!existingBookingId && checkoutItems.length > 0 && !holdExpiresAt && !cartHoldExpired && !isHoldExpired && resetHold) {
      resetHold();
    }
  }, [existingBookingId, checkoutItems.length, holdExpiresAt, cartHoldExpired, isHoldExpired, resetHold]);

  useEffect(() => {
    if (!holdExpiresAt) {
      if (cartHoldExpired) setTimeLeft(0);
      return;
    }
    const syncTimer = () => {
      setTimeLeft(Math.max(0, Math.floor((holdExpiresAt - Date.now()) / 1000)));
    };
    syncTimer();
    const timer = setInterval(syncTimer, 1000);
    return () => clearInterval(timer);
  }, [holdExpiresAt, cartHoldExpired]);

  // Clear cart and invalidate hold immediately on timer expiry
  useEffect(() => {
    if (
      Boolean(holdExpiresAt) &&
      timeLeft === 0 &&
      !holdExpired &&
      !isProcessing &&
      !success &&
      !bookingRedirectingRef.current
    ) {
      setIsHoldExpired(true);
      if (expireHold) {
        expireHold();
      } else if (clearCart) {
        clearCart();
      }
    }
  }, [holdExpiresAt, timeLeft, holdExpired, isProcessing, success, expireHold, clearCart]);

  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Form data matching your backend validation
  const [billingInfo, setBillingInfo] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    address: '',
    city: '',
    country: 'PK',
    state: 'SD', // Default to Sindh
    postalCode: '',
    specialRequests: ''
  });

  // Auto-select Pay-on-Site / Concierge Settlement and fill customer details when Admin is booking on behalf
  useEffect(() => {
    if (!onBehalfUser) return;
    setPaymentMethod('pay_on_site');
    setBillingInfo((prev) => ({
      ...prev,
      firstName: prev.firstName || onBehalfUser.fullname?.firstname || '',
      lastName: prev.lastName || onBehalfUser.fullname?.lastname || '',
      email: prev.email || onBehalfUser.email || '',
      phone: prev.phone || onBehalfUser.phone || ''
    }));
  }, [onBehalfUser]);

  // Authentication check function
  const checkAuthentication = () => {
    const token = localStorage.getItem('token');
    const userData = localStorage.getItem('userData');
    
    if (!token || !userData) {
      return null;
    }

    try {
      const parsedUser = JSON.parse(userData);
      return { token, user: parsedUser };
    } catch {
      return null;
    }
  };

  // Populate form with saved customer profile data (localStorage + live /api/user/profile)
  useEffect(() => {
    const authData = checkAuthentication();
    const currentUser = authData?.user || user;
    const token = authData?.token || localStorage.getItem('token');

    const applyUserProfile = (profileData) => {
      if (!profileData) return;
      const addr = profileData.address || {};
      setBillingInfo((prev) => ({
        ...prev,
        firstName: prev.firstName || profileData.fullname?.firstname || profileData.firstName || '',
        lastName: prev.lastName || profileData.fullname?.lastname || profileData.lastName || '',
        email: prev.email || profileData.email || '',
        phone: prev.phone || profileData.phone || '',
        address: prev.address || addr.street || '',
        city: prev.city || addr.city || '',
        state: prev.state && prev.state !== 'SD' ? prev.state : (addr.state || prev.state || 'SD'),
        country: prev.country && prev.country !== 'PK' ? prev.country : (addr.country || prev.country || 'PK'),
        postalCode: prev.postalCode || addr.postalCode || addr.zipCode || '',
      }));
    };

    if (currentUser) {
      applyUserProfile(currentUser);
    }

    if (!token || existingBookingId) return;

    let cancelled = false;
    const siteToken = localStorage.getItem('telitrip_site_access_token');
    const headers = { Authorization: `Bearer ${token}` };
    if (siteToken) headers['x-site-access-token'] = siteToken;

    axios
      .get(`${getApiBaseUrl()}/api/user/profile`, { headers, withCredentials: true })
      .then((res) => {
        if (cancelled) return;
        const liveProfile = res?.data?.data;
        if (liveProfile) {
          applyUserProfile(liveProfile);
          try {
            localStorage.setItem('userData', JSON.stringify(liveProfile));
          } catch {
            // ignore storage errors
          }
        }
      })
      .catch(() => {
        // non-fatal: stored user data already applied
      });

    return () => {
      cancelled = true;
    };
  }, [user, existingBookingId]);

  const checkoutItemsKey = useMemo(
    () => checkoutItems.map((i) => `${i.id || ''}:${i.rateKey || ''}:${i.pricePkr || 0}`).join('|'),
    [checkoutItems]
  );

  // Pre-validate rates with CheckRate on checkout entry (mandatory HBX workflow & disclosure compliance)
  useEffect(() => {
    let cancelled = false;

    const validateRatesOnEntry = async () => {
      if (holdExpired || checkoutItems.length === 0) return;

      // Skip live CheckRate for reserved bookings already confirmed on Hotelbeds
      if (isConfirmedReservedBooking) {
        const lockedTotal = existingBookingSavedTotal || computeItemsTotal(checkoutItems);
        const lockedSplit = checkoutItems.reduce(
          (acc, item) => {
            const split = computeItemFareSplit(item, serviceChargePercentage ?? 1);
            return {
              baseFarePkr: acc.baseFarePkr + split.baseFarePkr,
              taxesAndFeesPkr: acc.taxesAndFeesPkr + split.taxesAndFeesPkr,
            };
          },
          { baseFarePkr: 0, taxesAndFeesPkr: 0 }
        );
        setRateValidationError(null);
        setIsValidatingRates(false);
        setTotalAmount(lockedTotal);
        setFareBreakdown(lockedSplit);
        return;
      }

      const nonHotelItems = checkoutItems.filter(
        (item) => item.type === 'activity' || item.type === 'transfer' || !item.rateKey
      );
      const nonHotelTotal = computeItemsTotal(nonHotelItems);
      const nonHotelSplit = nonHotelItems.reduce(
        (acc, item) => {
          const split = computeItemFareSplit(item, serviceChargePercentage ?? 1);
          return {
            baseFarePkr: acc.baseFarePkr + split.baseFarePkr,
            taxesAndFeesPkr: acc.taxesAndFeesPkr + split.taxesAndFeesPkr,
          };
        },
        { baseFarePkr: 0, taxesAndFeesPkr: 0 }
      );

      const hotelItems = checkoutItems.filter(
        (item) => item.type !== 'activity' && item.type !== 'transfer' && item.rateKey
      );

      // Seed comments, excluded taxes, and paid facilities from cart items immediately
      const seedComments = [];
      const seedTaxes = [];
      const seedFacilities = [];
      checkoutItems.forEach((item) => {
        if (Array.isArray(item.rateComments)) {
          item.rateComments.forEach((c) => c && seedComments.push(c));
        } else if (typeof item.rateComments === 'string' && item.rateComments.trim()) {
          seedComments.push(item.rateComments.trim());
        }
        if (Array.isArray(item.excludedTaxes) && item.excludedTaxes.length > 0) {
          seedTaxes.push(...item.excludedTaxes);
        } else if (Array.isArray(item.taxes?.taxes)) {
          seedTaxes.push(...item.taxes.taxes.filter((t) => t && !t.included));
        }
        if (Array.isArray(item.paidFacilities)) {
          seedFacilities.push(...item.paidFacilities);
        }
        if (Array.isArray(item.hotelFacilities)) {
          seedFacilities.push(
            ...item.hotelFacilities.filter((f) => f && (f.indFee === true || f.fee === true))
          );
        }
      });
      const dedupeFacilities = (list = []) => {
        const seen = new Set();
        return list.filter((f) => {
          const label = f?.name || f?.description?.content || (typeof f?.description === 'string' ? f.description : '') || f?.facilityName || '';
          if (!label) return false;
          const key = label.trim().toLowerCase();
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      };

      if (seedComments.length > 0) setRateComments([...new Set(seedComments)]);
      if (seedTaxes.length > 0) setExcludedTaxes(deduplicateTaxes(seedTaxes));
      if (seedFacilities.length > 0) setPaidFacilities(dedupeFacilities(seedFacilities));

      if (hotelItems.length === 0) {
        setRateValidationError(null);
        setTotalAmount(nonHotelTotal);
        setFareBreakdown(nonHotelSplit);
        setIsValidatingRates(false);
        return;
      }

      const authData = checkAuthentication();
      const hasToken = Boolean(authData?.token || localStorage.getItem('token') || user?.email);
      if (!hasToken) {
        const hotelBaselineTotal = computeItemsTotal(hotelItems);
        const hotelBaselineSplit = hotelItems.reduce(
          (acc, item) => {
            const split = computeItemFareSplit(item, serviceChargePercentage ?? 1);
            return {
              baseFarePkr: acc.baseFarePkr + split.baseFarePkr,
              taxesAndFeesPkr: acc.taxesAndFeesPkr + split.taxesAndFeesPkr,
            };
          },
          { baseFarePkr: 0, taxesAndFeesPkr: 0 }
        );
        setRateValidationError(null);
        setTotalAmount(hotelBaselineTotal + nonHotelTotal);
        setFareBreakdown({
          baseFarePkr: hotelBaselineSplit.baseFarePkr + nonHotelSplit.baseFarePkr,
          taxesAndFeesPkr: hotelBaselineSplit.taxesAndFeesPkr + nonHotelSplit.taxesAndFeesPkr,
        });
        setIsValidatingRates(false);
        return;
      }

      setIsValidatingRates(true);
      setRateValidationError(null);
      const keysMap = {};
      const comments = [...seedComments];
      const taxes = [...seedTaxes];
      const facilities = [...seedFacilities];
      let detectedPriceChange = false;
      let freshHotelTotal = 0;
      let hotelBaseFare = 0;
      let hotelTaxesAndFees = 0;
      let validationFailure = null;

      for (let idx = 0; idx < hotelItems.length; idx++) {
        const item = hotelItems[idx];
        try {
          const res = await hotelApi.checkRate(item.rateKey);
          const freshRate = res?.data?.hotel?.rooms?.[0]?.rates?.[0];
          if (res?.success && freshRate?.rateKey) {
            keysMap[item.rateKey] = freshRate.rateKey;

            if (res.quoteId || res.quote?.quoteId) {
              setServerQuoteId(res.quoteId || res.quote?.quoteId);
            }
            if (res.quote && (res.quote.isFreeCancellation !== undefined || res.quote.customerCancellationDeadline)) {
              setLiveQuotePolicy({
                isFreeCancellation: Boolean(res.quote.isFreeCancellation),
                customerCancellationDeadline: res.quote.customerCancellationDeadline || null,
              });
            }

            if (freshRate.rateComments) {
              comments.push(freshRate.rateComments);
            }
            if (freshRate.excludedTaxes?.length > 0) {
              taxes.push(...freshRate.excludedTaxes);
            } else if (freshRate.taxes?.taxes?.length > 0) {
              const unpaidTaxes = freshRate.taxes.taxes.filter((t) => !t.included);
              taxes.push(...unpaidTaxes);
            }
            if (Array.isArray(res?.data?.hotel?.facilities)) {
              res.data.hotel.facilities
                .filter((f) => f && (f.indFee === true || f.fee === true))
                .forEach((f) => facilities.push(f));
            }

            const freshPkr = parseFloat(
              freshRate.pricePkr ||
                freshRate.totalAmountPkr ||
                res.quote?.totalPkr ||
                freshRate.price ||
                0
            );
            const originalPkr = parseFloat(item.pricePkr ?? item.totalPrice ?? 0);
            const resolvedPkr = freshPkr > 0 ? freshPkr : originalPkr;

            if (freshPkr > 0 && originalPkr > 0 && Math.abs(freshPkr - originalPkr) > 1) {
              detectedPriceChange = true;
            }
            freshHotelTotal += resolvedPkr;

            const splitBase =
              freshRate.baseFarePkr ??
              res.quote?.baseFarePkr ??
              item.baseFarePkr ??
              Math.round(resolvedPkr * 0.78);
            const splitTaxes =
              freshRate.taxesAndFeesPkr ??
              res.quote?.taxesAndFeesPkr ??
              item.taxesAndFeesPkr ??
              Math.max(0, Math.round(resolvedPkr) - Math.round(splitBase));
            hotelBaseFare += Math.round(parseFloat(splitBase) || 0);
            hotelTaxesAndFees += Math.round(parseFloat(splitTaxes) || 0);
          } else {
            validationFailure =
              res?.message || `Live rate validation failed for room ${idx + 1}. Please search again.`;
            break;
          }
        } catch (err) {
          const status = err?.response?.status;
          const serverMsg = err?.response?.data?.error || err?.response?.data?.message;
          validationFailure =
            status === 401
              ? 'Please sign in to verify live room rates and complete your booking.'
              : serverMsg ||
                (status === 409
                  ? 'This room rate expired or availability changed. Please search again for updated options.'
                  : err?.message) ||
                `Unable to verify live room rate for room ${idx + 1}. Please search again.`;
          break;
        }
      }

      if (cancelled) return;

      if (validationFailure) {
        setValidatedRateKeys({});
        setRateValidationError(validationFailure);
        setError(validationFailure);
        setIsValidatingRates(false);
        return;
      }

      const combinedTotal = freshHotelTotal + nonHotelTotal;
      const combinedBaseFare = hotelBaseFare + nonHotelSplit.baseFarePkr;
      const combinedTaxesAndFees = hotelTaxesAndFees + nonHotelSplit.taxesAndFeesPkr;
      const baselineTotal = computeItemsTotal(checkoutItems);

      setValidatedRateKeys(keysMap);
      if (comments.length > 0) setRateComments([...new Set(comments)]);
      if (taxes.length > 0) setExcludedTaxes(deduplicateTaxes(taxes));
      if (facilities.length > 0) setPaidFacilities(dedupeFacilities(facilities));
      if (combinedTotal > 0) {
        setTotalAmount(combinedTotal);
      }
      setFareBreakdown({
        baseFarePkr: combinedBaseFare,
        taxesAndFeesPkr: combinedTaxesAndFees,
      });

      if (
        detectedPriceChange &&
        combinedTotal > 0 &&
        baselineTotal > 0 &&
        Math.abs(combinedTotal - baselineTotal) > 1
      ) {
        setPriceChangeNotice({
          oldTotal: baselineTotal,
          newTotal: combinedTotal,
          difference: (combinedTotal - baselineTotal).toFixed(0),
        });
      }
      setIsValidatingRates(false);
    };

    validateRatesOnEntry();
    return () => {
      cancelled = true;
    };
  }, [checkoutItemsKey, holdExpired, serviceChargePercentage, user?.email, rateValidationTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Redirect if no items to checkout (never preempt hold-expiry UI, existing-booking load, or payment redirect)
  useEffect(() => {
    if (
      !existingBookingId &&
      !loadingExistingBooking &&
      !holdExpired &&
      !isProcessing &&
      !success &&
      !bookingRedirectingRef.current &&
      (!checkoutItems || checkoutItems.length === 0)
    ) {
      navigate('/home');
    }
  }, [existingBookingId, loadingExistingBooking, checkoutItems, holdExpired, isProcessing, success, navigate]);

  const handleInputChange = (field, value) => {
    setBillingInfo(prev => ({
      ...prev,
      [field]: value
    }));
    setError('');
  };

  const validateForm = () => {
    const required = ['firstName', 'lastName', 'email', 'phone', 'address', 'city', 'state'];
    const missing = required.filter(field => !billingInfo[field]);
    
    if (missing.length > 0) {
      setError(`Please fill in: ${missing.join(', ')}`);
      return false;
    }

    // Email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(billingInfo.email)) {
      setError('Please enter a valid email address');
      return false;
    }

    // Phone validation (Flexible international format supporting Pakistani + international)
    const phoneRegex = /^[+]?[0-9\s\-()]{7,20}$/;
    if (!phoneRegex.test(billingInfo.phone.replace(/\s+/g, ''))) {
      setError('Please enter a valid phone number');
      return false;
    }

    return true;
  };

  const handlePayment = async () => {
    if (rateValidationError) {
      setError(rateValidationError);
      return;
    }

    const authData = checkAuthentication();
    if (!authData) {
      setError('Please login to continue with your booking.');
      setShowAuthModal(true);
      return;
    }

    if (!validateForm()) {
      return;
    }

    setIsProcessing(true);
    setBookingStage('validating');
    setError('');
    setErrorModalMessage('');
    setSuccess('');

    try {
      const baseUrl = getApiBaseUrl();
      const firstItem = checkoutItems[0];
      const isActivity = firstItem?.type === 'activity';
      const isTransfer = firstItem?.type === 'transfer';

      let hotelbedsBookingRequest = null;
      let roomsWithFreshKeys = [];
      let freshPrimaryRateKey = validatedRateKeys[firstItem?.rateKey] || firstItem?.rateKey;
      let activeQuoteId = serverQuoteId;
      let verifiedAmount = Math.round(
        parseFloat(totalAmount) || (isConfirmedReservedBooking ? existingBookingSavedTotal : 0) || 0
      );

      // Step 1 (Hotels): Strictly validate live rates via checkRate BEFORE creating booking/payment
      // Skip CheckRate for reserved bookings already confirmed on Hotelbeds
      if (!isActivity && !isTransfer && !isConfirmedReservedBooking) {
        const hotelItems = checkoutItems.filter(
          (item) => item.type !== 'activity' && item.type !== 'transfer' && item.rateKey
        );
        if (hotelItems.length === 0) {
          throw new Error('No valid hotel rate found for checkout.');
        }

        const nonHotelTotal = computeItemsTotal(
          checkoutItems.filter((item) => item.type === 'activity' || item.type === 'transfer' || !item.rateKey)
        );

        roomsWithFreshKeys = await Promise.all(
          hotelItems.map(async (item, idx) => {
            const checkRateResponse = await hotelApi.checkRate(item.rateKey);
            const freshRate = checkRateResponse?.data?.hotel?.rooms?.[0]?.rates?.[0];
            if (!checkRateResponse?.success || !freshRate?.rateKey) {
              throw new Error(
                checkRateResponse?.message || `Live rate validation failed for room ${idx + 1}. Please search again.`
              );
            }
            const freshPkr = parseFloat(
              freshRate.pricePkr ||
                freshRate.totalAmountPkr ||
                checkRateResponse.quote?.totalPkr ||
                freshRate.price ||
                0
            );
            return {
              item,
              rateKey: freshRate.rateKey,
              freshPkr: freshPkr > 0 ? freshPkr : parseFloat(item.pricePkr ?? item.totalPrice ?? 0),
              quoteId: checkRateResponse.quoteId || checkRateResponse.quote?.quoteId || null,
              roomId: idx + 1,
              rateComments: freshRate.rateComments || '',
            };
          })
        );

        freshPrimaryRateKey = roomsWithFreshKeys[0].rateKey;
        activeQuoteId = roomsWithFreshKeys.find((r) => r.quoteId)?.quoteId || serverQuoteId;
        const freshSum = roomsWithFreshKeys.reduce((sum, r) => sum + (r.freshPkr || 0), 0) + nonHotelTotal;
        if (freshSum > 0) {
          verifiedAmount = Math.round(freshSum);
          setTotalAmount(freshSum);
        }

        const allRateComments = roomsWithFreshKeys.map((r) => r.rateComments).filter(Boolean);
        if (allRateComments.length > 0) {
          setRateComments([...new Set(allRateComments)]);
        }

        hotelbedsBookingRequest = {
          holder: {
            name: billingInfo.firstName,
            surname: billingInfo.lastName
          },
          rooms: roomsWithFreshKeys.map(({ item, rateKey, roomId }) => {
            const rateAdults = item.adults || 2;
            const rateChildren = item.children || 0;
            const rateChildAges = item.childAges || [];

            return {
              rateKey,
              paxes: [
                ...Array(rateAdults).fill(null).map((_, i) => ({
                  roomId: roomId || 1,
                  type: 'AD',
                  name: i === 0 ? billingInfo.firstName : 'Guest',
                  surname: i === 0 ? billingInfo.lastName : 'Surname'
                })),
                ...Array(rateChildren).fill(null).map((_, i) => ({
                  roomId: roomId || 1,
                  type: 'CH',
                  age: rateChildAges[i] || 10,
                  name: 'Child',
                  surname: 'Surname'
                }))
              ]
            };
          }),
          clientReference: `TELI_${Date.now()}`,
          source: {
            channel: 'B2C',
            device: 'WEB',
            deviceInfo: 'TeleTrip Web Application'
          },
          remark: billingInfo?.specialRequests ? `${billingInfo.specialRequests} | Booking via TeleTrip` : 'Booking via TeleTrip',
          tolerance: 2.00
        };
      }

      // Step 2: Reuse existing bookingId when completing reserved booking, otherwise create a new booking record
      setBookingStage('creating');
      let bookingResponse;
      let bookingId = existingBooking?._id || null;

      if (!bookingId) {
        if (isTransfer) {
          const transferBookingPayload = {
            holder: {
              name: `${billingInfo.firstName} ${billingInfo.lastName}`,
              surname: billingInfo.lastName,
              email: billingInfo.email,
              phone: billingInfo.phone
            },
            transfers: checkoutItems.map(item => ({
              rateKey: item.rateKey,
              transferDetails: [{
                type: 'PICKUP',
                date: item.pickupDate || item.checkIn,
                time: item.pickupTime || item.flightTime || '10:00',
                pickupInformation: {
                  from: { code: item.fromCode, type: item.fromType },
                  to: { code: item.toCode, type: item.toType }
                },
                passengers: Array(item.adults || 1).fill({ name: billingInfo.firstName, surname: billingInfo.lastName, type: 'ADULT' })
              }]
            })),
            clientReference: `TRANSFER_${Date.now()}`
          };

          bookingResponse = await axios.post(
            `${baseUrl}/api/transfers/bookings`,
            transferBookingPayload,
            {
              headers: {
                'Authorization': `Bearer ${localStorage.getItem('token')}`,
                'Content-Type': 'application/json'
              }
            }
          );
        } else if (isActivity) {
          const activityBookingPayload = {
            holder: {
              name: `${billingInfo.firstName} ${billingInfo.lastName}`,
              email: billingInfo.email,
              phone: billingInfo.phone
            },
            activities: checkoutItems.map(item => ({
              code: item.activityCode || item.code,
              modality: item.modalityCode,
              modalityName: item.modalityName,
              name: item.name,
              date: item.checkIn,
              selectedTime: item.selectedTime,
              duration: item.duration,
              paxes: Array(item.guests || item.adults || 1).fill({ age: 30 }),
              price: parseFloat(item.pricePkr ?? item.totalPrice ?? item.price ?? 0),
              currency: 'PKR'
            })),
            clientReference: `CLIENT_${Date.now()}`
          };

          bookingResponse = await axios.post(
            `${baseUrl}/api/bookings/activity`,
            activityBookingPayload,
            {
              headers: {
                'Authorization': `Bearer ${localStorage.getItem('token')}`,
                'Content-Type': 'application/json'
              }
            }
          );
        } else {
          const hotelBookingPayload = {
            hotelName: firstItem?.hotelName || 'Hotel Booking',
            roomName: firstItem?.roomName || 'Standard Room',
            location: firstItem?.location || 'Karachi, Pakistan',
            checkIn: firstItem?.checkIn || new Date().toISOString(),
            checkOut: firstItem?.checkOut || new Date(Date.now() + 86400000).toISOString(),
            guests: firstItem?.guests || firstItem?.adults || 1,
            totalAmount: verifiedAmount,
            currency: 'PKR',
            boardType: firstItem?.boardName || 'Room Only',
            rateClass: firstItem?.rateClass || 'NOR',
            rateKey: freshPrimaryRateKey,
            quoteId: activeQuoteId,
            specialRequests: billingInfo?.specialRequests || ''
          };

          bookingResponse = await axios.post(
            `${baseUrl}/api/bookings/create`,
            hotelBookingPayload,
            {
              headers: {
                'Authorization': `Bearer ${localStorage.getItem('token')}`,
                'Content-Type': 'application/json'
              }
            }
          );
        }

        // Prefer Mongo _id before string booking references (required by HBLPay isMongoId validation)
        bookingId =
          bookingResponse?.data?.data?.booking?._id ||
          bookingResponse?.data?.data?._id ||
          bookingResponse?.data?._id ||
          bookingResponse?.data?.booking?._id ||
          bookingResponse?.data?.booking?.reference ||
          bookingResponse?.data?.data?.booking?.reference ||
          bookingResponse?.data?.data?.id ||
          bookingResponse?.data?.data?.bookingId ||
          bookingResponse?.data?.id ||
          bookingResponse?.data?.bookingId;
      }

      if (!bookingId) {
        throw new Error('No booking ID returned from booking creation');
      }

      // Step 3: Initiate HBLPay payment
      setBookingStage('redirecting');
      const paymentPayload = {
        userData: {
          firstName: billingInfo.firstName.trim(),
          lastName: billingInfo.lastName.trim(),
          email: billingInfo.email.trim().toLowerCase(),
          phone: billingInfo.phone.trim().replace(/\s+/g, ''),
          address: billingInfo.address.trim(),
          city: billingInfo.city.trim(),
          state: (() => {
            const s = String(billingInfo.state || '').trim().toLowerCase();
            const map = {
              sd: 'SD', sindh: 'SD',
              pb: 'PB', punjab: 'PB',
              kp: 'KP', kpk: 'KP', 'khyber pakhtunkhwa': 'KP',
              ba: 'BA', balochistan: 'BA',
              is: 'IS', ict: 'IS', islamabad: 'IS',
            };
            if (map[s]) return map[s];
            const c = String(billingInfo.city || '').trim().toLowerCase();
            if (c.includes('islamabad')) return 'IS';
            if (c.includes('lahore') || c.includes('rawalpindi') || c.includes('faisalabad') || c.includes('multan')) return 'PB';
            if (c.includes('peshawar')) return 'KP';
            if (c.includes('quetta')) return 'BA';
            return 'SD';
          })(),
          country: 'PK',
          postalCode: billingInfo.postalCode || ''
        },
        bookingData: {
          hotelName: isActivity
            ? firstItem.name
            : isTransfer
              ? (firstItem.vehicle || firstItem.hotelName || 'Transfer Booking')
              : (firstItem?.hotelName || 'Hotel Booking'),
          checkIn: firstItem?.pickupDate || firstItem?.checkIn,
          checkOut: firstItem?.checkOut || firstItem?.pickupDate || firstItem?.checkIn,
          items: checkoutItems.map((item, idx) => {
            const freshRoom = roomsWithFreshKeys.find((r) => r.item === item) || roomsWithFreshKeys[idx];
            return {
              name:
                item.type === 'activity'
                  ? item.name
                  : item.type === 'transfer'
                    ? (item.vehicle || item.name || 'Transfer')
                    : (item.hotelName || 'Hotel Booking'),
              roomName: item.roomName || item.modalityName || null,
              quantity: 1,
              price: parseFloat(item.pricePkr ?? item.totalPrice ?? item.price ?? 0),
              rateKey: freshRoom?.rateKey || item.rateKey || null,
              quoteId: freshRoom?.quoteId || item.quoteId || null
            };
          }),
          itinerary: checkoutItems.map(item =>
            item.type === 'activity'
              ? `${item.name} - ${item.from || item.checkIn} to ${item.to || item.checkOut}`
              : item.type === 'transfer'
                ? `${item.vehicle || item.name} - ${item.from || ''} to ${item.to || ''}`
                : `${item.hotelName} - ${item.checkIn} to ${item.checkOut}`
          ).join('; '),
          hotelbedsBookingRequest: hotelbedsBookingRequest
        },
        amount: verifiedAmount,
        currency: 'PKR',
        quoteId: isConfirmedReservedBooking ? null : activeQuoteId,
        rateKey: isConfirmedReservedBooking ? null : freshPrimaryRateKey,
        bookingId: bookingId,
        orderId: `ORDER_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
      };

      const paymentResponse = await axios.post(
        `${baseUrl}/api/payments/hblpay/initiate`,
        paymentPayload,
        {
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('token')}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': getIdempotencyKey(`hblpay:${bookingId}:${activeQuoteId || ''}:${verifiedAmount}`)
          }
        }
      );

      if (paymentResponse.data.success && paymentResponse.data.data) {
        const { paymentUrl, paymentId, sessionId } = paymentResponse.data.data;

        if (!paymentUrl) {
          throw new Error('No payment URL received from payment gateway');
        }

        localStorage.setItem('currentPayment', JSON.stringify({
          paymentId,
          bookingId,
          sessionId,
          amount: verifiedAmount,
          timestamp: Date.now()
        }));

        setSuccess('Payment initiated successfully! Redirecting to HBLPay...');
        bookingRedirectingRef.current = true;
        clearCart();

        setTimeout(() => {
          window.location.href = paymentUrl;
        }, 1000);
      } else {
        throw new Error(paymentResponse.data.message || 'Payment initiation failed');
      }

    } catch (error) {
      console.error('Checkout error:', error);
      let errorMessage = extractApiErrorMessage(error, 'Payment processing failed. Please try again.');

      if (error.response?.status === 401) {
        errorMessage = 'Your session has expired. Please login again.';
        localStorage.removeItem('token');
        localStorage.removeItem('userData');
        setShowAuthModal(true);
      } else {
        setErrorModalMessage(errorMessage);
      }

      setError(errorMessage);
    } finally {
      setIsProcessing(false);
      setBookingStage('');
    }
  };

const handlePayOnSiteBooking = async () => {
  if (rateValidationError) {
    setError(rateValidationError);
    return;
  }

  const authData = checkAuthentication();
  if (!authData) {
    setError('Please login to continue with your booking.');
    setShowAuthModal(true);
    return;
  }

  if (!validateForm()) {
    return;
  }

  setIsProcessing(true);
  setBookingStage('validating');
  setError('');
  setErrorModalMessage('');
  setSuccess('');

  try {
    const baseUrl = getApiBaseUrl();
    const firstItem = checkoutItems[0];
    const isActivity = firstItem?.type === 'activity';
    const isTransfer = firstItem?.type === 'transfer';

    let bookingResponse;

    if (isActivity) {
      const activityBookingPayload = {
        holder: {
          name: `${billingInfo.firstName} ${billingInfo.lastName}`,
          email: billingInfo.email,
          phone: billingInfo.phone
        },
        activities: checkoutItems.map(item => ({
          code: item.activityCode || item.code,
          modality: item.modalityCode,
          modalityName: item.modalityName,
          name: item.name,
          date: item.checkIn,
          selectedTime: item.selectedTime,
          duration: item.duration,
          paxes: Array(item.guests || item.adults || 1).fill({ age: 30 }),
          price: parseFloat(item.pricePkr ?? item.totalPrice ?? item.price ?? 0),
          currency: 'PKR'
        })),
        clientReference: `CLIENT_${Date.now()}`
      };

      bookingResponse = await axios.post(
        `${baseUrl}/api/bookings/activity`,
        activityBookingPayload,
        {
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('token')}`,
            'Content-Type': 'application/json'
          }
        }
      );
    } else if (isTransfer) {
      const totalRounded = Math.round(parseFloat(totalAmount) || 0);
      const payOnSiteTransferPayload = {
        userData: {
          firstName: billingInfo.firstName.trim(),
          lastName: billingInfo.lastName.trim(),
          email: billingInfo.email.trim().toLowerCase(),
          phone: billingInfo.phone.trim().replace(/\s+/g, ''),
          address: billingInfo.address.trim(),
          city: billingInfo.city.trim(),
          state: (() => {
            const s = String(billingInfo.state || '').trim().toLowerCase();
            const map = {
              sd: 'SD', sindh: 'SD',
              pb: 'PB', punjab: 'PB',
              kp: 'KP', kpk: 'KP', 'khyber pakhtunkhwa': 'KP',
              ba: 'BA', balochistan: 'BA',
              is: 'IS', ict: 'IS', islamabad: 'IS',
            };
            if (map[s]) return map[s];
            const c = String(billingInfo.city || '').trim().toLowerCase();
            if (c.includes('islamabad')) return 'IS';
            if (c.includes('lahore') || c.includes('rawalpindi') || c.includes('faisalabad') || c.includes('multan')) return 'PB';
            if (c.includes('peshawar')) return 'KP';
            if (c.includes('quetta')) return 'BA';
            return 'SD';
          })(),
          country: 'PK',
          postalCode: billingInfo.postalCode || ''
        },
        bookingData: {
          bookingType: 'transfer',
          hotelName: firstItem?.hotelName || `${firstItem?.from || ''} → ${firstItem?.to || ''}` || firstItem?.vehicle || 'Transfer Booking',
          pickupDate: firstItem?.pickupDate || firstItem?.checkIn,
          pickupTime: firstItem?.pickupTime || firstItem?.flightTime || '10:00',
          flightCode: firstItem?.flightCode || '',
          checkIn: firstItem?.pickupDate || firstItem?.checkIn,
          checkOut: firstItem?.checkOut || firstItem?.pickupDate || firstItem?.checkIn,
          guests: checkoutItems.reduce((sum, item) => sum + (item.adults || 1) + (item.children || 0) + (item.infants || 0), 0),
          items: checkoutItems.map(item => ({
            name: item.vehicle || item.name || 'Transfer Booking',
            vehicle: item.vehicle || item.name,
            transferType: item.transferType || 'PRIVATE',
            from: item.from,
            to: item.to,
            pickupDate: item.pickupDate || item.checkIn,
            pickupTime: item.pickupTime || item.flightTime || '10:00',
            flightCode: item.flightCode || '',
            quantity: 1,
            price: parseFloat(item.pricePkr ?? item.totalPrice ?? item.price ?? 0),
            totalPrice: parseFloat(item.pricePkr ?? item.totalPrice ?? item.price ?? 0),
            rateKey: item.rateKey || null
          }))
        },
        bookingType: 'transfer',
        amount: totalRounded,
        currency: 'PKR',
        confirmImmediately: false,
        bookingId: `TRANSFER_${Date.now()}`
      };

      bookingResponse = await axios.post(
        `${baseUrl}/api/payments/pay-on-site`,
        payOnSiteTransferPayload,
        {
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('token')}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': getIdempotencyKey(`onsite_transfer:${totalRounded}:${(checkoutItems || []).map((i) => i.rateKey || i.id || i.name).join('|')}`)
          }
        }
      );
    } else {
      const hotelItems = checkoutItems.filter(
        (item) => item.type !== 'activity' && item.type !== 'transfer' && item.rateKey
      );
      if (hotelItems.length === 0) {
        throw new Error('No valid hotel rate found for reservation.');
      }

      const nonHotelTotal = computeItemsTotal(
        checkoutItems.filter((item) => item.type === 'activity' || item.type === 'transfer' || !item.rateKey)
      );

      // Strictly call CheckRate for each room; fail immediately if any checkRate fails
      const roomsWithFreshKeys = await Promise.all(
        hotelItems.map(async (item, idx) => {
          const checkRateResponse = await hotelApi.checkRate(item.rateKey);
          const freshRate = checkRateResponse?.data?.hotel?.rooms?.[0]?.rates?.[0];
          if (!checkRateResponse?.success || !freshRate?.rateKey) {
            throw new Error(
              checkRateResponse?.message || `Rate validation failed for room ${idx + 1}. Please search again.`
            );
          }
          const freshPkr = parseFloat(
            freshRate.pricePkr ||
              freshRate.totalAmountPkr ||
              checkRateResponse.quote?.totalPkr ||
              freshRate.price ||
              0
          );
          return {
            item,
            rateKey: freshRate.rateKey,
            freshPkr: freshPkr > 0 ? freshPkr : parseFloat(item.pricePkr ?? item.totalPrice ?? 0),
            quoteId: checkRateResponse.quoteId || checkRateResponse.quote?.quoteId || null,
            roomId: idx + 1,
            rateComments: freshRate.rateComments || '',
          };
        })
      );

      const activeQuoteId = roomsWithFreshKeys.find((r) => r.quoteId)?.quoteId || serverQuoteId;
      const verifiedSum = roomsWithFreshKeys.reduce((sum, r) => sum + (r.freshPkr || 0), 0) + nonHotelTotal;
      const verifiedRounded = Math.round(verifiedSum > 0 ? verifiedSum : (parseFloat(totalAmount) || 0));
      if (verifiedSum > 0) {
        setTotalAmount(verifiedSum);
      }

      const allRateComments = roomsWithFreshKeys.map((r) => r.rateComments).filter(Boolean);
      if (allRateComments.length > 0) {
        setRateComments([...new Set(allRateComments)]);
      }

      const hotelbedsBookingRequest = {
        holder: {
          name: billingInfo.firstName,
          surname: billingInfo.lastName
        },
        rooms: roomsWithFreshKeys.map(({ item, rateKey, roomId }) => {
          const rateAdults = item.adults || 2;
          const rateChildren = item.children || 0;
          const rateChildAges = item.childAges || [];

          return {
            rateKey,
            paxes: [
              ...Array(rateAdults).fill(null).map((_, i) => ({
                roomId: roomId || 1,
                type: 'AD',
                name: i === 0 ? billingInfo.firstName : 'Guest',
                surname: i === 0 ? billingInfo.lastName : 'Surname'
              })),
              ...Array(rateChildren).fill(null).map((_, i) => ({
                roomId: roomId || 1,
                type: 'CH',
                age: rateChildAges[i] || 10,
                name: 'Child',
                surname: 'Surname'
              }))
            ]
          };
        }),
        clientReference: `TELI_${Date.now()}`,
        source: {
          channel: 'B2C',
          device: 'WEB',
          deviceInfo: 'TeleTrip Web Application'
        },
        remark: billingInfo?.specialRequests ? `${billingInfo.specialRequests} | Booking via TeleTrip` : 'Booking via TeleTrip',
        tolerance: 2.00
      };

      const payOnSitePayload = {
        userData: {
          firstName: billingInfo.firstName.trim(),
          lastName: billingInfo.lastName.trim(),
          email: billingInfo.email.trim().toLowerCase(),
          phone: billingInfo.phone.trim().replace(/\s+/g, ''),
          address: billingInfo.address.trim(),
          city: billingInfo.city.trim(),
          state: (() => {
            const s = String(billingInfo.state || '').trim().toLowerCase();
            const map = {
              sd: 'SD', sindh: 'SD',
              pb: 'PB', punjab: 'PB',
              kp: 'KP', kpk: 'KP', 'khyber pakhtunkhwa': 'KP',
              ba: 'BA', balochistan: 'BA',
              is: 'IS', ict: 'IS', islamabad: 'IS',
            };
            if (map[s]) return map[s];
            const c = String(billingInfo.city || '').trim().toLowerCase();
            if (c.includes('islamabad')) return 'IS';
            if (c.includes('lahore') || c.includes('rawalpindi') || c.includes('faisalabad') || c.includes('multan')) return 'PB';
            if (c.includes('peshawar')) return 'KP';
            if (c.includes('quetta')) return 'BA';
            return 'SD';
          })(),
          country: 'PK',
          postalCode: billingInfo.postalCode || ''
        },
        bookingData: {
          hotelName: firstItem?.hotelName || 'Hotel Booking',
          checkIn: firstItem?.checkIn,
          checkOut: firstItem?.checkOut,
          guests: checkoutItems.reduce((sum, item) => sum + (item.adults || 0) + (item.children || 0), 0),
          items: checkoutItems.map((item, idx) => {
            const freshRoom = roomsWithFreshKeys.find((r) => r.item === item) || roomsWithFreshKeys[idx];
            return {
              name: item.hotelName || item.roomName || 'Hotel Booking',
              roomName: item.roomName || 'Room',
              quantity: 1,
              price: parseFloat(item.pricePkr ?? item.totalPrice ?? item.price ?? 0),
              totalPrice: parseFloat(item.pricePkr ?? item.totalPrice ?? item.price ?? 0),
              adults: item.adults || 2,
              children: item.children || 0,
              childAges: item.childAges || [],
              nights: item.nights || 1,
              boardName: item.boardName || 'Room Only',
              rateKey: freshRoom?.rateKey || item.rateKey || null,
              quoteId: freshRoom?.quoteId || item.quoteId || null
            };
          }),
          hotelbedsBookingRequest: hotelbedsBookingRequest
        },
        amount: verifiedRounded,
        currency: 'PKR',
        quoteId: activeQuoteId,
        rateKey: roomsWithFreshKeys[0]?.rateKey,
        confirmImmediately: true,
        bookingId: `HOTELBEDS_${Date.now()}`,
        ...(onBehalfUser ? { adminSettlementMode, sendCustomerEmail } : {})
      };

      setBookingStage('confirming');
      const authToken = onBehalfUser ? localStorage.getItem('adminToken') : localStorage.getItem('token');
      bookingResponse = await axios.post(
        `${baseUrl}/api/payments/pay-on-site`,
        payOnSitePayload,
        {
          headers: {
            'Authorization': `Bearer ${authToken}`,
            'Content-Type': 'application/json',
            'Idempotency-Key': getIdempotencyKey(`onsite_hotel:${activeQuoteId || ''}:${roomsWithFreshKeys[0]?.rateKey || ''}:${verifiedRounded}`),
            ...(onBehalfUser ? { 'X-Admin-On-Behalf-User': onBehalfUser._id } : {})
          }
        }
      );
    }

    if (bookingResponse.data.success) {
      setSuccess('Booking reserved! Please visit the Telitrip office to complete payment.');
      bookingRedirectingRef.current = true;
      clearCart();

      const resData = bookingResponse.data.data || {};
      const finalAmount = Math.round(parseFloat(totalAmount) || resData.amount || 0);

      setTimeout(() => {
        navigate('/payment-success-onsite', {
          state: {
            bookingId: resData.bookingId,
            bookingReference: resData.bookingReference || resData.hotelbedsReference,
            paymentId: resData.paymentId,
            orderId: resData.orderId,
            amount: finalAmount,
            currency: 'PKR',
            message: resData.message,
            instructions: resData.instructions,
            bookingDetails: {
              ...resData.bookingDetails,
              hotelName: isTransfer
                ? (firstItem?.hotelName || `${firstItem?.from || ''} → ${firstItem?.to || ''}`)
                : isActivity
                  ? firstItem?.name
                  : firstItem?.hotelName,
              checkIn: firstItem?.pickupDate || firstItem?.checkIn,
              checkOut: firstItem?.checkOut || firstItem?.pickupDate || firstItem?.checkIn,
              pickupDate: firstItem?.pickupDate || firstItem?.checkIn,
              pickupTime: firstItem?.pickupTime || firstItem?.flightTime || null,
              roomName: checkoutItems.map(item => item.roomName || item.modalityName || item.vehicle || item.name).join(', '),
              guests: checkoutItems.reduce((sum, item) => sum + (item.adults || 1) + (item.children || 0), 0),
              adults: checkoutItems.reduce((sum, item) => sum + (item.adults || 1), 0),
              children: checkoutItems.reduce((sum, item) => sum + (item.children || 0), 0),
              rooms: checkoutItems.length,
              paidFacilities: firstItem?.paidFacilities || (firstItem?.hotelFacilities || []).filter(f => f.indFee === true) || [],
              roomsList: checkoutItems.map((item, idx) => ({
                name: item.roomName || item.vehicle || item.name || `Item ${idx + 1}`,
                boardName: isTransfer ? (item.transferType || 'Transfer') : isActivity ? (item.modalityName || 'Activity') : (item.boardName || 'Room Only'),
                adults: item.adults || 1,
                children: item.children || 0,
                childAges: item.childAges || [],
                netPrice: parseFloat(item.pricePkr ?? item.totalPrice ?? item.price ?? 0),
                nights: item.nights || 1,
                rateComments: item.rateComments || null
              }))
            },
            bookingType: isActivity ? 'activity' : isTransfer ? 'transfer' : 'hotel'
          }
        });
      }, 1500);
    }

  } catch (error) {
    console.error('Pay on Site error:', error);

    let errorMessage = extractApiErrorMessage(error, 'Booking failed. Please try again.');

    if (error.response?.status === 401) {
      errorMessage = 'Session expired. Please login again.';
      localStorage.removeItem('token');
      localStorage.removeItem('userData');
      setShowAuthModal(true);
    } else {
      setErrorModalMessage(errorMessage);
    }

    setError(errorMessage);
  } finally {
    setIsProcessing(false);
    setBookingStage('');
  }
};

const handlePaymentSubmit = () => {
  if (holdExpired) {
    setError('Your 15-minute price hold has expired. Please search stays again.');
    return;
  }
  if (rateValidationError) {
    setError(rateValidationError);
    return;
  }
  if (hasNonRefundable && !agreeNRF) {
    setError('Please acknowledge that this booking is 100% non-refundable to proceed.');
    return;
  }
  if (!agreeTerms) {
    setError('Please agree to the Terms & Conditions and cancellation policy to proceed.');
    return;
  }
  if (paymentMethod === 'pay_on_site' || paymentMethod === 'pay_later') {
    handlePayOnSiteBooking();
  } else {
    handlePayment();
  }
};

  const handleAuthSuccess = (userData) => {
    setShowAuthModal(false);
    setBillingInfo(prev => ({
      ...prev,
      firstName: userData.fullname?.firstname || '',
      lastName: userData.fullname?.lastname || '',
      email: userData.email || '',
      phone: userData.phone || ''
    }));
  };

  // Render forms
  const renderBillingForm = () => (
    <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-4 shadow-xs text-left">
      <h2 className="text-sm font-extrabold text-gray-900 flex items-center gap-2">
        <User className="w-4 h-4 text-blue-600" />
        <span>Primary Guest Information</span>
      </h2>
      
      <div className="space-y-3.5">
        {/* Name Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              First Name <span className="text-red-500 font-bold ml-0.5">*</span>
            </label>
            <div className="relative">
              <input
                type="text"
                value={billingInfo.firstName}
                onChange={(e) => handleInputChange('firstName', e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50/70 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none font-bold text-slate-900 transition-colors"
                placeholder="Ahmed"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Last Name <span className="text-red-500 font-bold ml-0.5">*</span>
            </label>
            <div className="relative">
              <input
                type="text"
                value={billingInfo.lastName}
                onChange={(e) => handleInputChange('lastName', e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50/70 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none font-bold text-slate-900 transition-colors"
                placeholder="Khan"
                required
              />
            </div>
          </div>
        </div>

        {/* Contact Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Email Address (for official voucher) <span className="text-red-500 font-bold ml-0.5">*</span>
            </label>
            <div className="relative">
              <input
                type="email"
                value={billingInfo.email}
                onChange={(e) => handleInputChange('email', e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50/70 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none font-bold text-slate-900 transition-colors"
                placeholder="guest@example.com"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Mobile Phone <span className="text-red-500 font-bold ml-0.5">*</span>
            </label>
            <div className="relative">
              <input
                type="tel"
                value={billingInfo.phone}
                onChange={(e) => handleInputChange('phone', e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-slate-50/70 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none font-bold text-slate-900 transition-colors"
                placeholder="+971 50 123 4567"
                required
              />
            </div>
          </div>
        </div>

        {/* Address and City Fields (Prefilled & Compact) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Billing Address <span className="text-red-500 font-bold ml-0.5">*</span>
            </label>
            <input
              type="text"
              value={billingInfo.address}
              onChange={(e) => handleInputChange('address', e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs bg-slate-50/70 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-slate-900 transition-colors"
              placeholder="Residential address"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              City <span className="text-red-500 font-bold ml-0.5">*</span>
            </label>
            <input
              type="text"
              value={billingInfo.city}
              onChange={(e) => handleInputChange('city', e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs bg-slate-50/70 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-slate-900 transition-colors"
              placeholder="City"
              required
            />
          </div>
        </div>

        {/* Special Requests */}
        <div className="pt-1">
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Special Requests (Optional)
          </label>
          <textarea
            value={billingInfo.specialRequests}
            onChange={(e) => handleInputChange('specialRequests', e.target.value)}
            placeholder={
              checkoutItems.every((i) => i.type === 'activity')
                ? 'E.g. Dietary preferences, accessibility needs, pickup notes...'
                : checkoutItems.every((i) => i.type === 'transfer')
                  ? 'E.g. Flight number, child seat, extra luggage...'
                  : 'E.g. High floor, quiet room, late check-in...'
            }
            className="w-full px-3.5 py-2.5 text-xs bg-slate-50/70 border border-slate-300 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none resize-none text-slate-900 transition-colors"
            rows={2}
            maxLength={500}
          />
          <p className="text-[10px] text-gray-400 mt-0.5">
            {checkoutItems.every((i) => i.type === 'activity')
              ? 'Relayed to the experience provider upon voucher issuance.'
              : checkoutItems.every((i) => i.type === 'transfer')
                ? 'Relayed to the transfer operator upon confirmation.'
                : 'Relayed directly to hotel reservation desk upon voucher issuance.'}
          </p>
        </div>
      </div>
    </div>
  );

  const renderPaymentMethodSelector = () => (
    <div className="space-y-2.5">
      {/* Option 1: Credit / Debit Card (HBLPay) */}
      <button
        type="button"
        onClick={() => setPaymentMethod('hblpay')}
        className={`w-full p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
          paymentMethod === 'hblpay'
            ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-100'
            : 'border-gray-200 hover:bg-gray-50'
        }`}
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
            <CreditCard className="w-5 h-5" />
          </div>
          <div>
            <span className="text-xs font-extrabold text-gray-900 block">Credit / Debit Card (HBLPay)</span>
            <span className="text-[11px] text-gray-500">Instant confirmation via Visa, Mastercard & UnionPay</span>
          </div>
        </div>
        <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
          paymentMethod === 'hblpay' ? 'border-blue-600' : 'border-gray-300'
        }`}>
          {paymentMethod === 'hblpay' && <div className="w-2 h-2 rounded-full bg-blue-600" />}
        </div>
      </button>

      {/* Option 2: Book Now & Pay Later (Only available for Free Cancellation new bookings) */}
      {!existingBookingId && (hasFreeCancellation ? (
        <button
          type="button"
          onClick={() => setPaymentMethod('pay_on_site')}
          className={`w-full p-3.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
            paymentMethod === 'pay_on_site'
              ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-100'
              : 'border-gray-200 hover:bg-gray-50'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <span className="text-xs font-extrabold text-gray-900 block">Book Now & Pay Later</span>
              <span className="text-[11px] text-emerald-700 font-semibold">Reserve now without immediate payment</span>
            </div>
          </div>
          <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
            paymentMethod === 'pay_on_site' ? 'border-emerald-600' : 'border-gray-300'
          }`}>
            {paymentMethod === 'pay_on_site' && <div className="w-2 h-2 rounded-full bg-emerald-600" />}
          </div>
        </button>
      ) : (
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-500 text-xs">
          <span className="font-bold text-slate-700 block mb-0.5">Pay Later unavailable for this booking:</span>
          <span>This rate is Non-Refundable (NRF). Immediate card payment is required by Bedsonline supplier policies to confirm this reservation.</span>
        </div>
      ))}

      {/* Book Now & Pay Later Terms & Cancellation Warning (Point 13) */}
      {paymentMethod === 'pay_on_site' && hasFreeCancellation && (
        <div className="bg-amber-50/90 border border-amber-300 rounded-xl p-3.5 space-y-1.5 animate-in fade-in-50 duration-200">
          <div className="flex items-center gap-2 text-amber-900 font-bold text-xs">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Pay Later Terms & Cancellation Warning:</span>
          </div>
          <p className="text-[11px] text-amber-900 leading-relaxed">
            Your booking will be reserved without upfront charge. Full payment must be completed before <strong>{formattedDeadline || 'the free cancellation deadline'}</strong>. If payment is not completed by this deadline, your reservation will be <strong>automatically cancelled</strong> to avoid supplier cancellation penalties.
          </p>
        </div>
      )}
    </div>
  );

  const renderPaymentBox = () => (
    <div className="bg-white rounded-2xl border border-gray-200/90 shadow-xs p-5 space-y-4 text-left">
      <div className="flex items-center justify-between pb-3 border-b border-gray-100">
        <div>
          <h2 className="text-sm font-extrabold text-gray-900 flex items-center gap-2">
            <Lock className="w-4 h-4 text-emerald-600" />
            <span>Payment Options</span>
          </h2>
          <p className="text-[11px] text-gray-500">Choose your preferred payment method</p>
        </div>
        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
          256-bit Encrypted
        </span>
      </div>

      {/* Admin Concierge Settlement Panel (visible only in Book on Behalf mode) */}
      {onBehalfUser && (
        <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4 space-y-2.5">
          <div className="text-xs font-extrabold text-slate-900">
            Admin Concierge Mode — Assigning to {getOnBehalfDisplayName(onBehalfUser)} ({onBehalfUser.email})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className={`flex items-start gap-2 p-2.5 rounded-xl border text-xs cursor-pointer bg-white ${adminSettlementMode === 'unpaid' ? 'border-blue-600 ring-1 ring-blue-600' : 'border-slate-200'}`}>
              <input type="radio" name="adminSettlementMode" checked={adminSettlementMode === 'unpaid'} onChange={() => setAdminSettlementMode('unpaid')} className="mt-0.5" />
              <span><strong className="block text-slate-900">Unpaid / Pay-Later</strong><span className="text-[11px] text-slate-500">Customer gets Pay Now button in dashboard</span></span>
            </label>
            <label className={`flex items-start gap-2 p-2.5 rounded-xl border text-xs cursor-pointer bg-white ${adminSettlementMode === 'paid' ? 'border-emerald-600 ring-1 ring-emerald-600' : 'border-slate-200'}`}>
              <input type="radio" name="adminSettlementMode" checked={adminSettlementMode === 'paid'} onChange={() => setAdminSettlementMode('paid')} className="mt-0.5" />
              <span><strong className="block text-slate-900">Paid / Offline Settled</strong><span className="text-[11px] text-slate-500">Voucher unlocked immediately</span></span>
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={sendCustomerEmail} onChange={(e) => setSendCustomerEmail(e.target.checked)} />
            <span>Email booking confirmation / payment link to customer</span>
          </label>
        </div>
      )}

      {/* Payment Method Selector */}
      {renderPaymentMethodSelector()}

      {/* Mandatory Checkboxes (Point 13) */}
      <div className="pt-3 border-t border-gray-100 space-y-2.5">
        {hasNonRefundable && (
          <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={agreeNRF}
              onChange={(e) => setAgreeNRF(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded text-blue-600 border-gray-300 focus:ring-blue-500 accent-blue-600"
            />
            <span>
              I understand and acknowledge that this booking is <strong>100% Non-Refundable</strong> and cannot be amended or cancelled once confirmed. <span className="text-red-500 font-bold">*</span>
            </span>
          </label>
        )}

        <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={agreeTerms}
            onChange={(e) => setAgreeTerms(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded text-blue-600 border-gray-300 focus:ring-blue-500 accent-blue-600"
          />
          <span>
            I have read and agree to the <a href="/terms" target="_blank" className="text-blue-600 underline font-semibold">Terms & Conditions</a>, Privacy Policy, and cancellation policies. <span className="text-red-500 font-bold">*</span>
          </span>
        </label>
      </div>

      {/* Inline blocking reason & retry directly above CTA */}
      {rateValidationError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-rose-800">
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span className="leading-snug">{rateValidationError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setError('');
              setRateValidationError(null);
              setRateValidationTick((t) => t + 1);
            }}
            className="shrink-0 px-3 py-1.5 rounded-lg bg-white border border-rose-300 hover:bg-rose-100 text-rose-800 font-bold text-[11px] cursor-pointer"
          >
            Retry Rate Check
          </button>
        </div>
      )}

      {/* Primary Payment CTA Button */}
      <button
        onClick={handlePaymentSubmit}
        disabled={
          isProcessing ||
          holdExpired ||
          isValidatingRates ||
          Boolean(rateValidationError) ||
          checkoutItems.length === 0 ||
          !agreeTerms ||
          (hasNonRefundable && !agreeNRF)
        }
        className={`w-full min-h-[50px] py-3.5 px-4 rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center space-x-2 shadow-md hover:shadow-lg transition-all cursor-pointer ${
          paymentMethod === 'hblpay'
            ? 'bg-gradient-to-r from-[#2563eb] to-[#042770] hover:from-[#1d4ed8] hover:to-[#031d56] text-white'
            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
        } disabled:opacity-50 disabled:cursor-not-allowed`}
      >
        {isProcessing ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Processing Booking...</span>
          </>
        ) : isValidatingRates ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Verifying Live Rate...</span>
          </>
        ) : (
          <>
            {paymentMethod === 'hblpay' ? (
              <>
                <Lock className="w-4 h-4" />
                <span>Pay with HBLPay · PKR {Math.round(parseFloat(totalAmount)).toLocaleString()}</span>
              </>
            ) : (
              <>
                <Wallet className="w-4 h-4" />
                <span>Confirm Reservation · Pay Later</span>
              </>
            )}
          </>
        )}
      </button>

      {!isProcessing && !isValidatingRates && !rateValidationError && !holdExpired && (!agreeTerms || (hasNonRefundable && !agreeNRF)) && (
        <p className="text-[11px] text-amber-700 text-center font-medium">
          Please accept the required policy checkbox{hasNonRefundable ? 'es' : ''} above to continue.
        </p>
      )}

      <div className="flex items-center justify-center space-x-1.5 text-[11px] text-gray-400 pt-1">
        <Lock className="w-3 h-3 text-gray-400" />
        <span>Bank-grade 256-bit SSL encrypted checkout</span>
      </div>
    </div>
  );

  const renderOrderSummary = () => {
    const roundedTotal = Math.round(
      parseFloat(totalAmount) || (isConfirmedReservedBooking ? existingBookingSavedTotal : 0) || 0
    );
    const derivedSplit = checkoutItems.reduce(
      (acc, item) => {
        const split = computeItemFareSplit(item, serviceChargePercentage ?? 1);
        return {
          baseFarePkr: acc.baseFarePkr + split.baseFarePkr,
          taxesAndFeesPkr: acc.taxesAndFeesPkr + split.taxesAndFeesPkr,
        };
      },
      { baseFarePkr: 0, taxesAndFeesPkr: 0 }
    );
    const hasExactBreakdown =
      fareBreakdown.baseFarePkr > 0 &&
      fareBreakdown.baseFarePkr + fareBreakdown.taxesAndFeesPkr === roundedTotal;
    const displayBaseFare = hasExactBreakdown ? fareBreakdown.baseFarePkr : derivedSplit.baseFarePkr;
    const displayTaxesAndFees = hasExactBreakdown ? fareBreakdown.taxesAndFeesPkr : derivedSplit.taxesAndFeesPkr;

    return (
    <div className="bg-white rounded-2xl border border-gray-200/90 shadow-xs p-5 space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-gray-100">
        <div>
          <h2 className="text-sm font-extrabold text-gray-900">Fare Breakdown & Taxes</h2>
          <p className="text-[11px] text-gray-500">All-inclusive live retail rates</p>
        </div>
        <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
          All-Inclusive
        </span>
      </div>

      {isValidatingRates && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-800">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600 shrink-0" />
          <span>Verifying latest supplier availability &amp; pricing...</span>
        </div>
      )}

      <div className="space-y-2.5 text-xs">
        <div className="flex justify-between items-center text-gray-600">
          <span>Base Fare</span>
          <span className="font-semibold text-gray-800">
            PKR {Math.round(displayBaseFare).toLocaleString()}
          </span>
        </div>

        <div className="flex justify-between items-center text-gray-600">
          <span className="flex items-center gap-1">
            <span>Taxes & Service Fees</span>
            <span className="text-[10px] text-emerald-600 font-semibold bg-emerald-50 px-1.5 py-0.2 rounded">Included</span>
          </span>
          <span className="font-semibold text-emerald-600">
            PKR {Math.round(displayTaxesAndFees).toLocaleString()}
          </span>
        </div>

        {/* Promo Code Input (new bookings only) */}
        {!existingBookingId && (
          <div className="pt-2 border-t border-gray-100">
            {appliedPromo ? (
              <div className="flex items-center justify-between bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-xs">
                <div>
                  <span className="font-bold text-emerald-800">Promo {appliedPromo.code} applied</span>
                  <span className="text-emerald-600 ml-2">-PKR {appliedPromo.discountAmount.toLocaleString()}</span>
                </div>
                <button
                  type="button"
                  onClick={handleRemovePromo}
                  className="text-red-600 hover:text-red-700 font-semibold"
                >
                  Remove
                </button>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                    placeholder="Enter promo code"
                    className="flex-1 px-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 uppercase"
                  />
                  <button
                    type="button"
                    onClick={handleApplyPromo}
                    disabled={promoLoading || !promoCode.trim()}
                    className="px-3 py-1.5 bg-gray-900 hover:bg-gray-800 text-white text-xs font-bold rounded-lg disabled:opacity-50"
                  >
                    {promoLoading ? 'Applying...' : 'Apply'}
                  </button>
                </div>
                {promoError && <p className="text-[11px] text-red-600">{promoError}</p>}
              </div>
            )}
          </div>
        )}

        <div className="pt-3 border-t border-gray-100 flex justify-between items-end">
          <div>
            <span className="text-xs uppercase font-extrabold text-gray-500 block tracking-wider">
              Grand Total
            </span>
            <span className="text-[10px] text-gray-400">
              {checkoutItems.every((i) => i.type === 'activity')
                ? 'All-inclusive experience ticket · Local surcharges (if any) payable on site'
                : checkoutItems.every((i) => i.type === 'transfer')
                  ? 'All-inclusive transfer fare · Waiting/extra stop charges payable directly'
                  : excludedTaxes.length > 0
                    ? 'City/tourist taxes payable at hotel (see breakdown below)'
                    : 'Prepaid room charges · City/local taxes (if applicable) payable at hotel'}
            </span>
          </div>
          <div className="text-right">
            {appliedPromo && appliedPromo.discountAmount > 0 ? (
              <>
                <div className="text-xs text-red-500 line-through font-bold">
                  PKR {Math.round(appliedPromo.adjustedBaseAmount || roundedTotal).toLocaleString()}
                </div>
                <div className="text-xl sm:text-2xl font-black text-blue-600 leading-tight">
                  PKR {Math.max(0, Math.round(appliedPromo.finalAmount ?? (roundedTotal - appliedPromo.discountAmount))).toLocaleString()}
                </div>
              </>
            ) : (
              <div className="text-xl sm:text-2xl font-black text-blue-600 leading-tight">
                PKR {roundedTotal.toLocaleString()}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Error/Success Messages */}
      {(error || rateValidationError) && (
        <div className="p-3 bg-red-50 border border-red-300 rounded-xl text-xs text-red-700 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <div>
              <span className="font-bold block">Booking Notice:</span>
              <span>
                {error || rateValidationError}
                {String(error || '').toLowerCase().includes('contact') && (
                  <a href="/contact" className="underline font-bold text-red-800 ml-1">
                    Contact Us
                  </a>
                )}
              </span>
            </div>
            {rateValidationError && existingBookingId && (
              <button
                type="button"
                onClick={() => navigate('/home')}
                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold cursor-pointer"
              >
                Search Stays Again
              </button>
            )}
          </div>
        </div>
      )}

      {success && (
        <div className="mb-4 p-4 bg-green-50 border-l-4 border-green-500 rounded-r-lg shadow-sm">
          <div className="flex items-start">
            <div className="flex-shrink-0">
              <svg className="w-5 h-5 text-green-500" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/>
              </svg>
            </div>
            <div className="ml-3">
              <p className="text-sm font-medium text-green-800">{success}</p>
            </div>
          </div>
        </div>
      )}

      {/* Rate Change Alert if CheckRate detected updated pricing */}
      {priceChangeNotice && (
        <div className="bg-blue-50 border border-blue-300 rounded-lg p-4 mb-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
          <div>
            <h4 className="text-sm font-bold text-blue-900">Rate Update</h4>
            <p className="text-xs text-blue-800 mt-1">
              The supplier updated the rate from <strong>PKR {Math.round(priceChangeNotice.oldTotal).toLocaleString()}</strong> to <strong>PKR {Math.round(priceChangeNotice.newTotal).toLocaleString()}</strong> ({priceChangeNotice.difference > 0 ? `+PKR ${Math.round(priceChangeNotice.difference).toLocaleString()}` : `PKR ${Math.round(priceChangeNotice.difference).toLocaleString()}`}). Your booking will proceed with the confirmed rate.
            </p>
          </div>
        </div>
      )}

      {/* Mandatory Excluded Taxes & Local Destination Fees */}
      {excludedTaxes.length > 0 ? (
        <div className="bg-orange-50 border border-orange-200 rounded-lg p-4 mb-4">
          <div className="flex items-center gap-2 mb-2">
            <AlertCircle className="w-4 h-4 text-orange-600" />
            <h4 className="text-sm font-semibold text-orange-900">Local Taxes & Destination Fees (Payable at Hotel)</h4>
          </div>
          <p className="text-xs text-orange-800 mb-2">
            The following city tax, municipal fee, or resort charge is excluded from your pre-payment and must be paid directly to the hotel upon check-in:
          </p>
          <ul className="space-y-1">
            {excludedTaxes.map((tax, tIdx) => {
              const rawAmt = parseFloat(tax.amount || 0);
              const cur = (tax.currency || 'AED').toUpperCase();
              const taxPkr = cur === 'PKR' ? rawAmt : (convert ? (convert(rawAmt, cur) || rawAmt) : rawAmt);
              return (
                <li key={tIdx} className="text-xs text-orange-950 font-medium flex justify-between gap-2">
                  <span>{tax.subType || tax.type || 'City Tax / Tourist Fee'}:</span>
                  <span className="text-right">
                    {cur !== 'PKR' && rawAmt > 0
                      ? `${cur} ${rawAmt.toLocaleString()} (approx. PKR ${Math.round(taxPkr).toLocaleString()})`
                      : `PKR ${Math.round(taxPkr).toLocaleString()}`}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : checkoutItems.some((i) => i.type !== 'activity' && i.type !== 'transfer') && (
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 mb-4">
          <div className="flex items-center gap-2 mb-1.5">
            <AlertCircle className="w-4 h-4 text-slate-600" />
            <h4 className="text-sm font-semibold text-slate-900">City Taxes & Property Charges Notice</h4>
          </div>
          <p className="text-xs text-slate-700 leading-relaxed">
            Your booking covers the prepaid accommodation charges. Any local municipal taxes, city/tourism levies, security deposits, or optional resort fees mandated by local regulations or hotel policies are not included and remain payable directly at the property upon check-in/check-out.
          </p>
        </div>
      )}

      {/* Paid Facilities Disclosure (Bedsonline indFee compliance) */}
      {paidFacilities.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-4 mb-4">
          <div className="flex items-center gap-2 mb-1.5">
            <AlertCircle className="w-4 h-4 text-amber-600" />
            <h4 className="text-sm font-semibold text-amber-900">Facilities with Additional Charges (Payable at Property)</h4>
          </div>
          <p className="text-xs text-amber-800 mb-2">
            The following property facilities or services may incur additional fees payable directly at the hotel:
          </p>
          <ul className="space-y-1">
            {paidFacilities.map((fac, fIdx) => {
              const label = fac?.name || fac?.description?.content || (typeof fac?.description === 'string' ? fac.description : '') || fac?.facilityName || 'Paid Facility';
              const hasAmt = fac?.amount !== undefined && fac?.amount !== null && parseFloat(fac.amount) > 0;
              return (
                <li key={fIdx} className="text-xs text-amber-950 font-medium flex justify-between gap-2">
                  <span>• {label}</span>
                  {hasAmt && (
                    <span>{fac.currency ? `${fac.currency} ` : ''}{parseFloat(fac.amount).toLocaleString()}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Rate Comments - Important Hotel Information */}
      {rateComments.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-4">
          <h4 className="text-sm font-semibold text-amber-900 mb-2">Important Hotel Information & Remarks</h4>
          {rateComments.map((comment, idx) => (
            <p key={idx} className="text-xs text-amber-800 mb-1">{comment}</p>
          ))}
        </div>
      )}

      <div className="pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500">
        <span className="flex items-center gap-1.5 text-emerald-700 font-semibold">
          <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
          <span>Confirmed Retail Rates</span>
        </span>
        <span className="text-[11px] text-gray-400">Zero Hidden Booking Fees</span>
      </div>
    </div>
    );
  };

  if (existingBookingId && loadingExistingBooking) {
    return (
      <>
        <Header />
        <div className="pt-24 min-h-screen bg-slate-50 flex items-center justify-center px-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center max-w-md w-full space-y-3 shadow-xs">
            <Loader2 className="w-8 h-8 animate-spin text-blue-600 mx-auto" />
            <h2 className="text-base font-bold text-slate-900">Loading Reserved Booking...</h2>
            <p className="text-xs text-slate-500">Fetching reservation details and preparing live rate check.</p>
          </div>
        </div>
      </>
    );
  }

  if (existingBookingId && existingBooking && (
    existingBooking.payment?.status === 'paid' ||
    existingBooking.payment?.status === 'completed' ||
    existingBooking.paymentStatus === 'paid'
  )) {
    return (
      <>
        <Header />
        <div className="pt-24 min-h-screen bg-slate-50 py-10 px-4">
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 text-center space-y-3">
              <CheckCircle className="w-10 h-10 text-emerald-600 mx-auto" />
              <h1 className="text-xl font-extrabold text-slate-900">Booking Already Paid &amp; Confirmed</h1>
              <p className="text-xs sm:text-sm text-slate-600">
                Reference <strong>{existingBooking.bookingReference}</strong> has already been completed. Your Telitrip voucher is ready below.
              </p>
              <div className="flex justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setShowExistingVoucher(true)}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                >
                  Open Voucher Modal
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/account')}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  View My Bookings
                </button>
              </div>
            </div>
            <BookingVoucher booking={existingBooking} embedded={true} />
          </div>
        </div>
        {showExistingVoucher && <BookingVoucher booking={existingBooking} onClose={() => setShowExistingVoucher(false)} />}
      </>
    );
  }

  if (existingBookingId && existingBookingError) {
    return (
      <>
        <Header />
        <div className="pt-24 min-h-screen bg-slate-50 flex items-center justify-center px-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center max-w-md w-full space-y-4 shadow-xs">
            <AlertCircle className="w-10 h-10 text-amber-600 mx-auto" />
            <h1 className="text-lg font-extrabold text-slate-900">Reserved Booking Unavailable</h1>
            <p className="text-xs sm:text-sm text-slate-600">{existingBookingError}</p>
            <div className="flex flex-col gap-2">
              {!user && (
                <button
                  type="button"
                  onClick={() => setShowAuthModal(true)}
                  className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                >
                  Sign In
                </button>
              )}
              <button
                type="button"
                onClick={() => navigate('/home')}
                className="w-full py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Search Stays Again
              </button>
            </div>
          </div>
        </div>
        <AuthModal
          isOpen={showAuthModal}
          onClose={() => setShowAuthModal(false)}
          onAuthSuccess={handleAuthSuccess}
          defaultTab="login"
        />
      </>
    );
  }

  if (holdExpired || !checkoutItems || checkoutItems.length === 0) {
    return (
      <>
        <Header />
        <div className="pt-28 sm:pt-32 min-h-screen bg-gray-50 flex items-center justify-center">
          <div className="max-w-md mx-auto px-4 py-12 text-center w-full">
            {holdExpired ? (
              <div className="bg-white rounded-2xl p-6 sm:p-8 border border-amber-200 shadow-sm space-y-4">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center">
                  <Clock className="w-7 h-7" />
                </div>
                <h1 className="text-xl sm:text-2xl font-black text-gray-900">Booking Hold Expired</h1>
                <p className="text-xs sm:text-sm text-gray-600 leading-relaxed">
                  Your 15-minute price and room availability hold has expired. The inventory has been released back to the supplier to ensure accurate live availability.
                </p>
                <button
                  onClick={() => navigate('/home')}
                  className="w-full bg-blue-600 text-white py-3 rounded-xl font-bold hover:bg-blue-700 transition-colors shadow-sm cursor-pointer"
                >
                  Search Stays Again
                </button>
              </div>
            ) : (
              <div className="bg-white rounded-2xl p-6 sm:p-8 border border-gray-200 shadow-sm space-y-4">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <ShoppingBag className="w-7 h-7" />
                </div>
                <h1 className="text-xl sm:text-2xl font-black text-gray-900">Your Cart is Empty</h1>
                <p className="text-xs sm:text-sm text-gray-600">
                  Select a room or activity to proceed with checkout.
                </p>
                <button
                  onClick={() => navigate('/home')}
                  className="w-full bg-blue-600 text-white py-3 rounded-xl font-bold hover:bg-blue-700 transition-colors shadow-sm cursor-pointer"
                >
                  Browse Stays
                </button>
              </div>
            )}
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <Header />
      <div className="pt-28 sm:pt-32 min-h-screen bg-gray-50">
        <div className="max-w-7xl mx-auto px-4 py-8">
          <div className="mb-6">
            <h1 className="text-2xl sm:text-3xl font-black text-gray-900">
              {existingBookingId ? 'Complete Reserved Booking' : 'Secure Checkout'}
            </h1>
            <p className="text-xs sm:text-sm text-gray-500 mt-1">
              {existingBooking
                ? isConfirmedReservedBooking
                  ? `Reference: ${existingBooking.bookingReference} · Confirmed with hotel — proceed directly to payment to unlock your voucher`
                  : `Reference: ${existingBooking.bookingReference} · Verifying live room availability & rates with supplier`
                : 'Complete your booking with transparent live PKR rates'}
            </p>
          </div>

          {/* 1. Checkout Timer (new bookings only; hidden in existing-booking payment mode) */}
          {!existingBookingId && (() => {
            const isExpiringSoon = timeLeft > 0 && timeLeft <= 120;
            return (
              <div className={`mb-6 p-4 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3 shadow-2xs transition-colors ${
                isExpiringSoon
                  ? 'bg-red-50 border border-red-300 text-red-950'
                  : 'bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/15 bento-card border-0'
              }`}>
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl text-white flex items-center justify-center font-black shadow-sm shrink-0 ${
                    isExpiringSoon ? 'bg-red-600 animate-pulse' : 'bg-amber-500'
                  }`}>
                    <AnimatedIcon name="time" animation="pulse" size={16} className="text-white" />
                  </div>
                  <div>
                    <div className={`text-xs sm:text-sm font-extrabold flex items-center gap-2 ${isExpiringSoon ? 'text-red-900' : 'text-amber-950'}`}>
                      <span>
                        {isExpiringSoon
                          ? 'Hurry! Hold Expiring Soon'
                          : checkoutItems.every((i) => i.type === 'activity')
                            ? 'Experience & Rate Held'
                            : checkoutItems.every((i) => i.type === 'transfer')
                              ? 'Transfer & Rate Held'
                              : 'Room & Confirmed Rate Held'}
                      </span>
                      <span className={`font-mono text-xs px-2 py-0.5 rounded-md font-black ${
                        isExpiringSoon ? 'bg-red-200 text-red-900' : 'bg-amber-200/80 text-amber-900'
                      }`}>
                        {formatTimer(timeLeft)}
                      </span>
                    </div>
                    <p className={`text-[11px] ${isExpiringSoon ? 'text-red-800 font-semibold' : 'text-amber-800'}`}>
                      {isExpiringSoon
                        ? `Your hold expires in less than ${timeLeft <= 60 ? '1 minute' : '2 minutes'} — complete checkout now to keep this rate.`
                        : 'This rate is reserved exclusively for you. Complete booking before timer expires to avoid repricing.'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-[11px] text-emerald-800 bg-emerald-100/80 px-2.5 py-1 rounded-full font-bold shrink-0 border-0">
                  <AnimatedIcon name="shield" animation="pulse" size={13} className="text-emerald-700 shrink-0" />
                  <span>Instant Confirmation</span>
                </div>
              </div>
            );
          })()}

          {/* Reordered Layout: Mobile Order [1.Timer, 2.Property, 3.Passenger, 4.Fare Breakdown, 5.Payment, 6.Guarantee] */}
          <div className="flex flex-col gap-6 lg:grid lg:grid-cols-12 lg:gap-8 items-start">
            {/* Left 7 Columns on Desktop */}
            <div className="contents lg:block lg:col-span-7 lg:space-y-5">
              {/* Mobile Order 2: Selected Room / Property Cards */}
              <div className="order-1 lg:order-none space-y-4">
                {checkoutItems.map((item, idx) => {
                  const isActivity = item.type === 'activity';
                  const isTransfer = item.type === 'transfer';
                  const checkInDate = item.checkIn ? new Date(item.checkIn) : new Date();
                  const checkOutDate = item.checkOut ? new Date(item.checkOut) : new Date();
                  const nights = Math.max(1, Math.ceil((checkOutDate - checkInDate) / (1000 * 60 * 60 * 24)));
                  const rawActivityImg = item.thumbnail || item.image || (typeof item.images?.[0] === 'string' ? item.images[0] : null);
                  const itemImg = isActivity || isTransfer
                    ? rawActivityImg
                    : (item.thumbnail || item.image || (item.images && item.images[0]?.path ? `https://photos.hotelbeds.com/giata/bigger/${item.images[0].path.replace(/^\/+/, '')}` : "https://images.pexels.com/photos/261102/pexels-photo-261102.jpeg"));
                  const adultsCount = item.adults || (isActivity || isTransfer ? 1 : 2);
                  const displayDateRange = (() => {
                    const startRaw = item.selectedDate || item.pickupDate || item.from || item.checkIn || checkInDate;
                    const endRaw = item.checkOut || item.to || startRaw;
                    const startStr = formatFullDate(startRaw);
                    const endStr = formatFullDate(endRaw);
                    if (isActivity) {
                      return [startStr, item.selectedTime, item.duration].filter(Boolean).join(' · ');
                    }
                    if (isTransfer) {
                      return [startStr, item.pickupTime].filter(Boolean).join(' · ');
                    }
                    return `${startStr} – ${endStr} (${nights} ${nights === 1 ? 'night' : 'nights'})`;
                  })();

                  return (
                    <div key={idx} className="p-4 sm:p-5 rounded-2xl bento-card border-0 bg-slate-50/70 space-y-3 shadow-xs text-left">
                      <div className="flex items-start gap-3.5">
                        {itemImg ? (
                          <img
                            src={itemImg}
                            alt=""
                            className="w-20 h-20 rounded-xl object-cover shrink-0 border-0 bg-slate-200"
                            onError={(e) => {
                              if (isActivity || isTransfer) {
                                e.currentTarget.style.display = 'none';
                              } else {
                                e.currentTarget.src = "https://images.pexels.com/photos/261102/pexels-photo-261102.jpeg";
                              }
                            }}
                          />
                        ) : (
                          <div className="w-20 h-20 rounded-xl shrink-0 bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 text-xs font-bold">
                            {isActivity ? 'Experience' : isTransfer ? 'Transfer' : 'Stay'}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <span className="text-[10px] font-black uppercase text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                            {isActivity ? 'Selected Experience' : isTransfer ? 'Selected Transfer' : 'Selected Property'}
                          </span>
                          <h3 className="text-base font-extrabold text-gray-900 mt-1 truncate">
                            {isActivity ? item.name : isTransfer ? (item.vehicle || item.name) : item.hotelName}
                          </h3>
                          {(item.location || item.destination) && (
                            <p className="text-xs text-gray-500 truncate">{item.location || item.destination}</p>
                          )}
                          <div className="flex items-center gap-2 text-xs text-gray-700 font-semibold mt-1 flex-wrap">
                            <span>{displayDateRange}</span>
                            {isActivity && item.modalityName && (
                              <>
                                <span>·</span>
                                <span className="text-blue-600 truncate">{item.modalityName}</span>
                              </>
                            )}
                            {!isActivity && !isTransfer && item.roomName && (
                              <>
                                <span>·</span>
                                <span className="text-blue-600 truncate">{item.roomName}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-gray-200/80 flex items-center justify-between text-xs text-gray-600 flex-wrap gap-2">
                        <span className="flex items-center gap-1 text-emerald-700 font-semibold">
                          <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                          {item.rateClass === 'NRF' ? 'Non-refundable rate' : 'Free Cancellation Available'}
                        </span>
                        <span className="font-semibold text-gray-800">
                          {adultsCount} {adultsCount === 1 ? 'Adult' : 'Adults'}
                          {item.children > 0 ? `, ${item.children} ${item.children === 1 ? 'Child' : 'Children'}` : ''}
                          {!isActivity && !isTransfer ? ' · 1 Room' : ''}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Mobile Order 3: Passenger / Primary Guest Information */}
              <div className="order-2 lg:order-none space-y-5">
                {!user && (
                  <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 text-left">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-blue-900">Sign in for faster checkout</h3>
                        <p className="text-xs text-blue-700 mt-0.5">Save your information and track your bookings</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowAuthModal(true)}
                        className="bg-blue-600 text-white px-4 py-2 rounded-xl text-xs font-bold hover:bg-blue-700 transition-colors cursor-pointer"
                      >
                        Sign In
                      </button>
                    </div>
                  </div>
                )}

                {/* Primary Guest Information Form (read-only summary for already-confirmed reserved bookings) */}
                {isConfirmedReservedBooking ? (
                  <div className="bento-card p-5 sm:p-6 bg-white rounded-2xl border border-gray-200/80 shadow-2xs space-y-4">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                        <User className="w-4 h-4 text-blue-600" />
                        <span>Saved Guest Details</span>
                      </h3>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle className="w-3 h-3" />
                        Confirmed &amp; Locked
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                        <span className="text-slate-400 block">Lead Guest</span>
                        <span className="font-bold text-slate-900 text-sm">
                          {billingInfo.firstName} {billingInfo.lastName}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                        <span className="text-slate-400 block">Email for Official Voucher</span>
                        <span className="font-semibold text-slate-900 truncate block">
                          {billingInfo.email || '—'}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                        <span className="text-slate-400 block">Mobile Phone</span>
                        <span className="font-semibold text-slate-900 tabular-nums">
                          {billingInfo.phone || '—'}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                        <span className="text-slate-400 block">Billing City</span>
                        <span className="font-semibold text-slate-900">
                          {billingInfo.city || '—'}
                        </span>
                      </div>
                    </div>
                    {existingBooking?.autoCancelAt && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                        <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <span>
                          Complete payment before{' '}
                          <strong className="tabular-nums">
                            {formatFullDateTime(existingBooking.autoCancelAt)}
                          </strong>{' '}
                          to avoid automatic cancellation and immediately unlock your hotel details and voucher.
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  renderBillingForm()
                )}
              </div>

              {/* Mobile Order 6: Teli Trip Guarantee & Cancellation Terms */}
              <div className="order-5 lg:order-none p-4 rounded-2xl bg-blue-50/70 border border-blue-200/80 space-y-2 text-left">
                <div className="flex items-center gap-2 text-xs font-bold text-blue-900">
                  <ShieldCheck className="w-4 h-4 text-blue-600" />
                  <span>Teli Trip Guarantee & Cancellation Terms</span>
                </div>
                <ul className="text-[11px] text-blue-800 space-y-1 list-disc list-inside">
                  <li>Guaranteed reservation with official confirmed booking voucher.</li>
                  <li>100% full refund on eligible refundable rates when cancelled before deadline.</li>
                  <li>No hidden booking surcharges — transparent currency exchange.</li>
                </ul>
              </div>
            </div>

            {/* Right 5 Columns on Desktop: Sticky Sidebar */}
            <div className="contents lg:block lg:col-span-5 lg:space-y-4 lg:sticky lg:top-24">
              {/* Mobile Order 4: Fare Breakdown & Taxes */}
              <div className="order-3 lg:order-none">
                {renderOrderSummary()}
              </div>

              {/* Mobile Order 5: Payment Options */}
              <div className="order-4 lg:order-none">
                {renderPaymentBox()}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Expired Hold Modal (Point 15) */}
      {holdExpired && (
        <div className="fixed inset-0 z-[999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 text-center space-y-4 shadow-2xl border border-gray-100 animate-in fade-in zoom-in-95 duration-200">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center">
              <Clock className="w-7 h-7" />
            </div>
            <h3 className="text-lg font-black text-gray-900">Booking Hold Expired</h3>
            <p className="text-xs sm:text-sm text-gray-600 leading-relaxed">
              Your 15-minute price and room availability hold has expired. The cart has been cleared to prevent bookings on expired supplier rates.
            </p>
            <button
              onClick={() => navigate('/home')}
              className="w-full bg-gradient-to-r from-[#2563eb] to-[#042770] hover:from-[#1d4ed8] hover:to-[#031d56] text-white font-bold py-3 px-4 rounded-xl transition-all cursor-pointer shadow-md"
            >
              Search Stays Again
            </button>
          </div>
        </div>
      )}

      <CheckoutErrorModal
        isOpen={Boolean(errorModalMessage)}
        message={errorModalMessage}
        paymentMethod={paymentMethod}
        onClose={() => setErrorModalMessage('')}
        onSwitchToOnlinePayment={() => {
          setPaymentMethod('hblpay');
          setError('');
          setErrorModalMessage('');
        }}
        onViewBookings={() => {
          setErrorModalMessage('');
          navigate('/bookings');
        }}
        onSearchAgain={() => {
          setErrorModalMessage('');
          navigate('/home');
        }}
        onContactSupport={() => {
          setErrorModalMessage('');
          navigate('/contact');
        }}
      />

      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onAuthSuccess={handleAuthSuccess}
        defaultTab="login"
      />

      {isProcessing && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Processing booking"
          className="fixed inset-0 z-[200] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 sm:p-8 text-center space-y-5">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center">
              <Loader2 className="w-7 h-7 text-blue-600 animate-spin" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                {bookingStage === 'validating' && 'Verifying Live Rates...'}
                {bookingStage === 'creating' && 'Creating Your Reservation...'}
                {bookingStage === 'redirecting' && 'Redirecting to HBLPay Gateway...'}
                {bookingStage === 'confirming' && 'Confirming Pay-on-Site Reservation...'}
                {!bookingStage && 'Processing Your Booking...'}
              </h3>
              <p className="text-xs text-slate-500">
                Please do not close or refresh this window while we finalize your booking.
              </p>
            </div>

            <div className="space-y-2 text-left bg-slate-50 rounded-xl p-3.5 border border-slate-200/80 text-xs">
              {[
                { id: 'validating', label: 'Verify room availability & pricing' },
                { id: 'creating', label: 'Lock reservation & reference number' },
                {
                  id: paymentMethod === 'hblpay' ? 'redirecting' : 'confirming',
                  label: paymentMethod === 'hblpay' ? 'Launch secure HBLPay payment' : 'Confirm Pay-on-Site reservation'
                }
              ].map((step, idx) => {
                const order = ['validating', 'creating', paymentMethod === 'hblpay' ? 'redirecting' : 'confirming'];
                const currentIdx = Math.max(0, order.indexOf(bookingStage));
                const isDone = idx < currentIdx;
                const isActive = idx === currentIdx;
                return (
                  <div key={step.id} className="flex items-center gap-2.5">
                    {isDone ? (
                      <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : isActive ? (
                      <Loader2 className="w-4 h-4 text-blue-600 animate-spin shrink-0" />
                    ) : (
                      <div className="w-4 h-4 rounded-full border-2 border-slate-300 shrink-0" />
                    )}
                    <span className={isDone ? 'text-emerald-700 font-semibold' : isActive ? 'text-slate-900 font-bold' : 'text-slate-400'}>
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default Checkout;