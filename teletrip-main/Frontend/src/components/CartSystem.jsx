// Fixed CartSystem.jsx - Complete working version
import React, { createContext, useContext, useReducer, useEffect, useState, useRef, useCallback } from "react";
import { X, ShoppingCart, MapPin, Trash2, User, Eye, EyeOff, Lock, Mail } from "lucide-react";
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { AnimatedIcon } from './common/AnimatedIcon';
import { useCurrency } from '../context/CurrencyContext';
import { getApiBaseUrl, getApiUrl } from '../utils/apiConfig';
import { formatFullDate } from '../utils/dateFormat';
import { setSentryUser, clearSentryUser } from '../utils/sentry';

export const HOLD_STORAGE_KEY = 'telitrip_cart_hold_expires_at';
export const HOLD_DURATION_MS = 15 * 60 * 1000;

// User Data Context
export const UserDataContext = createContext();

// User Provider with proper authentication check
export const UserProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (user?.email) {
      setSentryUser(user);
    } else {
      clearSentryUser();
    }
  }, [user]);

  useEffect(() => {
    const checkAuthStatus = async () => {
      try {
        const token = localStorage.getItem("token");
        const userData = localStorage.getItem("userData");

        if (token && userData) {
          try {
            const parsedUserData = JSON.parse(userData);

            if (parsedUserData && parsedUserData.email) {
              setUser(parsedUserData);
            } else {
              localStorage.removeItem("token");
              localStorage.removeItem("userData");
            }
          } catch (parseError) {
            console.error("❌ Error parsing user data:", parseError);
            localStorage.removeItem("token");
            localStorage.removeItem("userData");
          }
        }
      } catch (error) {
        console.error("❌ Auth check failed:", error);
        localStorage.removeItem("token");
        localStorage.removeItem("userData");
      } finally {
        setIsLoading(false);
      }
    };

    checkAuthStatus();
  }, []);

  // Show loading spinner while checking auth
  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <UserDataContext.Provider value={{ user, setUser }}>
      {children}
    </UserDataContext.Provider>
  );
};

// Cart Context
export const CartContext = createContext();

// Cart Reducer
const cartReducer = (state, action) => {
  switch (action.type) {
    case "ADD_ITEM": {
      // Automatically remove expired items when a new product is added
      const activeItems = state.items.filter((item) => !item.isExpired);

      // Check if exact same item already exists (same hotel, dates, room)
      const existingItem = activeItems.find(
        (item) =>
          item.id === action.payload.id &&
          item.checkIn === action.payload.checkIn &&
          item.checkOut === action.payload.checkOut &&
          item.roomType === action.payload.roomType
      );

      if (existingItem) {
        return {
          ...state,
          items: activeItems,
        };
      }

      // Add new item as active
      return {
        ...state,
        items: [...activeItems, { ...action.payload, isExpired: false }],
      };
    }

    case "MARK_EXPIRED":
      return {
        ...state,
        items: state.items.map((item) => ({ ...item, isExpired: true })),
      };

    case "REMOVE_ITEM":
      return {
        ...state,
        items: state.items.filter(
          (item) =>
            !(
              item.id === action.payload.id &&
              item.checkIn === action.payload.checkIn &&
              item.checkOut === action.payload.checkOut
            )
        ),
      };

    case "CLEAR_CART":
      return { ...state, items: [] };

    default:
      return state;
  }
};

// Cookie utility functions
const setCookie = (name, value) => {
  try {
    localStorage.setItem(name, JSON.stringify(value));
  } catch (e) {
    console.error("Failed to save to localStorage:", e);
  }
};

const getCookie = (name) => {
  try {
    const item = localStorage.getItem(name);
    return item ? JSON.parse(item) : null;
  } catch (e) {
    console.error("Failed to read from localStorage:", e);
    return null;
  }
};

// Sanitize cart items to prevent any NaN values from legacy storage without corrupting non-PKR currencies
const cleanCartItems = (rawItems) => {
  if (!Array.isArray(rawItems)) return [];
  return rawItems
    .filter((item) => item && typeof item === "object")
    .map((item) => {
      const itemCurrency = (item.currency || "PKR").toUpperCase();
      const hasPkr = item.pricePkr !== undefined && item.pricePkr !== null && !isNaN(parseFloat(item.pricePkr)) && parseFloat(item.pricePkr) > 0;
      const rawVal = hasPkr ? item.pricePkr : (item.totalPrice ?? item.price ?? item.net ?? 0);
      const numVal = parseFloat(rawVal);
      const validTotal = !isNaN(numVal) && numVal > 0 ? numVal : 0;

      if (hasPkr || itemCurrency === "PKR" || !item.currency) {
        const nights = item.type === "activity" || item.type === "transfer" ? 1 : Math.max(1, parseInt(item.nights) || 1);
        const validPerNight = validTotal > 0 ? validTotal / nights : 0;
        return {
          ...item,
          totalPrice: validTotal,
          pricePkr: validTotal,
          price: item.type === "activity" || item.type === "transfer" ? validTotal : validPerNight,
          pricePerNight: validPerNight,
          currency: "PKR",
        };
      }

      // Legacy non-PKR item lacking pricePkr: preserve originalAmount/originalCurrency for lazy conversion
      return {
        ...item,
        originalAmount: item.originalAmount ?? validTotal,
        originalCurrency: item.originalCurrency || itemCurrency,
        currency: itemCurrency,
      };
    });
};

const readStoredHoldExpiry = () => {
  try {
    const raw = localStorage.getItem(HOLD_STORAGE_KEY);
    if (!raw) return null;
    const parsed = parseInt(raw, 10);
    return !isNaN(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
};

const writeStoredHoldExpiry = (timestamp) => {
  try {
    if (timestamp) {
      localStorage.setItem(HOLD_STORAGE_KEY, String(timestamp));
    } else {
      localStorage.removeItem(HOLD_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
};

// Cart Provider
async function showLocalCartNotification({ title, body, url = '/', tag = 'telitrip-cart' }) {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/images/Favicon.png',
          badge: '/images/Favicon.png',
          tag,
          data: { url },
        });
        return;
      }
    }

    const n = new Notification(title, {
      body,
      icon: '/images/Favicon.png',
      tag,
    });
    n.onclick = () => {
      try {
        window.focus();
        const isSafeUrl = typeof url === 'string' && (
          (url.startsWith('/') && !url.startsWith('//')) ||
          (() => {
            try { return new URL(url, window.location.origin).origin === window.location.origin; }
            catch { return false; }
          })()
        );
        if (isSafeUrl && window.location.pathname !== url) {
          window.location.href = url;
        }
      } catch {
        // Ignore navigation errors
      }
      n.close();
    };
  } catch {
    // Non-fatal — never block cart UI
  }
}

export const CartProvider = ({ children }) => {
  const currencyCtx = useCurrency();
  const convert = currencyCtx?.convert;
  const rates = currencyCtx?.rates;

  const [state, dispatch] = useReducer(cartReducer, {
    items: cleanCartItems(getCookie("cart")),
  });

  const [isHoldExpired, setIsHoldExpired] = useState(false);

  const [holdExpiresAt, setHoldExpiresAt] = useState(() => {
    const initialItems = cleanCartItems(getCookie("cart"));
    if (initialItems.length === 0) return null;
    const stored = readStoredHoldExpiry();
    if (stored !== null) return stored;
    const fresh = Date.now() + HOLD_DURATION_MS;
    writeStoredHoldExpiry(fresh);
    return fresh;
  });

  // Lazily normalize legacy non-PKR items lacking pricePkr once CurrencyContext is available
  useEffect(() => {
    if (!convert || state.items.length === 0) return;
    const needsConversion = state.items.some(
      (item) =>
        (!item.pricePkr || parseFloat(item.pricePkr) <= 0) &&
        item.currency &&
        item.currency.toUpperCase() !== "PKR" &&
        parseFloat(item.originalAmount ?? item.totalPrice ?? item.price ?? 0) > 0
    );
    if (!needsConversion) return;

    const normalized = state.items.map((item) => {
      if ((!item.pricePkr || parseFloat(item.pricePkr) <= 0) && item.currency && item.currency.toUpperCase() !== "PKR") {
        const origAmt = parseFloat(item.originalAmount ?? item.totalPrice ?? item.price ?? 0);
        const origCur = (item.originalCurrency || item.currency).toUpperCase();
        const converted = convert(origAmt, origCur);
        const pkrTotal = converted !== null && converted > 0 ? Math.round(converted * 100) / 100 : origAmt;
        const nights = item.type === "activity" || item.type === "transfer" ? 1 : Math.max(1, parseInt(item.nights) || 1);
        return {
          ...item,
          originalAmount: origAmt,
          originalCurrency: origCur,
          pricePkr: pkrTotal,
          totalPrice: pkrTotal,
          price: item.type === "activity" || item.type === "transfer" ? pkrTotal : pkrTotal / nights,
          pricePerNight: pkrTotal / nights,
          currency: "PKR",
        };
      }
      return item;
    });

    dispatch({ type: "CLEAR_CART" });
    normalized.forEach((it) => dispatch({ type: "ADD_ITEM", payload: it }));
  }, [convert, rates, state.items]);

  useEffect(() => {
    setCookie("cart", state.items);
  }, [state.items]);

  const cartNotifRef = useRef({ holdKey: null, warned2Min: false, notifiedExpired: false });

  const resetHold = useCallback(() => {
    const nextExpiry = Date.now() + HOLD_DURATION_MS;
    cartNotifRef.current = { holdKey: nextExpiry, warned2Min: false, notifiedExpired: false };
    writeStoredHoldExpiry(nextExpiry);
    setHoldExpiresAt(nextExpiry);
    setIsHoldExpired(false);
    return nextExpiry;
  }, []);

  const expireHold = useCallback(() => {
    if (!cartNotifRef.current.notifiedExpired) {
      cartNotifRef.current.notifiedExpired = true;
      showLocalCartNotification({
        title: 'Your 15-minute cart hold expired',
        body: 'Your reserved rate has expired. Search again to check the latest availability.',
        url: '/',
        tag: 'telitrip-cart-expired',
      });
    }
    dispatch({ type: "MARK_EXPIRED" });
    writeStoredHoldExpiry(null);
    setHoldExpiresAt(null);
    setIsHoldExpired(true);
  }, []);

  const getRemainingSeconds = useCallback(() => {
    if (!holdExpiresAt) return 0;
    return Math.max(0, Math.floor((holdExpiresAt - Date.now()) / 1000));
  }, [holdExpiresAt]);

  useEffect(() => {
    if (!holdExpiresAt) return;
    const activeCount = state.items.filter((i) => !i.isExpired).length;
    if (activeCount === 0) return;

    if (cartNotifRef.current.holdKey !== holdExpiresAt) {
      cartNotifRef.current = { holdKey: holdExpiresAt, warned2Min: false, notifiedExpired: false };
    }

    const checkHoldNotifications = () => {
      const remaining = Math.max(0, Math.floor((holdExpiresAt - Date.now()) / 1000));
      if (remaining > 0 && remaining <= 120 && !cartNotifRef.current.warned2Min) {
        cartNotifRef.current.warned2Min = true;
        showLocalCartNotification({
          title: 'Your cart hold expires in 2 minutes',
          body: 'Complete your checkout now to keep your selected hotel rate locked.',
          url: '/checkout',
          tag: 'telitrip-cart-expiring',
        });
      }
      if (remaining === 0 && !cartNotifRef.current.notifiedExpired) {
        cartNotifRef.current.notifiedExpired = true;
        showLocalCartNotification({
          title: 'Your 15-minute cart hold expired',
          body: 'Your reserved rate has expired. Search again to check the latest availability.',
          url: '/',
          tag: 'telitrip-cart-expired',
        });
      }
    };

    checkHoldNotifications();
    const timer = setInterval(checkHoldNotifications, 1000);
    return () => clearInterval(timer);
  }, [holdExpiresAt, state.items]);

  const addToCart = useCallback((item) => {
    const rawCur = (item.currency || "PKR").toUpperCase();
    let normalizedItem = item;
    if ((!item.pricePkr || parseFloat(item.pricePkr) <= 0) && rawCur !== "PKR" && convert) {
      const origAmt = parseFloat(item.originalAmount ?? item.totalPrice ?? item.price ?? 0);
      const converted = convert(origAmt, rawCur);
      if (converted !== null && converted > 0) {
        const pkrTotal = Math.round(converted * 100) / 100;
        const nights = item.type === "activity" || item.type === "transfer" ? 1 : Math.max(1, parseInt(item.nights) || 1);
        normalizedItem = {
          ...item,
          originalAmount: origAmt,
          originalCurrency: rawCur,
          pricePkr: pkrTotal,
          totalPrice: pkrTotal,
          price: item.type === "activity" || item.type === "transfer" ? pkrTotal : pkrTotal / nights,
          pricePerNight: pkrTotal / nights,
          currency: "PKR",
        };
      }
    }
    const hadOnlyExpired = state.items.length === 0 || state.items.every((i) => i.isExpired);
    dispatch({ type: "ADD_ITEM", payload: { ...normalizedItem, isExpired: false } });
    setIsHoldExpired(false);
    if (hadOnlyExpired || !holdExpiresAt || holdExpiresAt <= Date.now()) {
      resetHold();
    }
  }, [convert, state.items, holdExpiresAt, resetHold]);

  const removeFromCart = useCallback((item) => {
    dispatch({ type: "REMOVE_ITEM", payload: item });
    const remainingCount = state.items.filter(
      (it) =>
        !(
          it.id === item.id &&
          it.checkIn === item.checkIn &&
          it.checkOut === item.checkOut
        )
    ).length;
    if (remainingCount === 0) {
      writeStoredHoldExpiry(null);
      setHoldExpiresAt(null);
      setIsHoldExpired(false);
    }
  }, [state.items]);

  const clearCart = useCallback(() => {
    dispatch({ type: "CLEAR_CART" });
    writeStoredHoldExpiry(null);
    setHoldExpiresAt(null);
    setIsHoldExpired(false);
  }, []);

  const activeItems = state.items.filter((item) => !item.isExpired);
  const hasExpiredItems = state.items.some((item) => item.isExpired);

  const getTotalPrice = () => {
    return activeItems.reduce((total, item) => {
      let val = 0;
      const itemCur = (item.currency || "PKR").toUpperCase();
      if (item.pricePkr !== undefined && item.pricePkr !== null && !isNaN(parseFloat(item.pricePkr)) && parseFloat(item.pricePkr) > 0) {
        val = parseFloat(item.pricePkr);
      } else if (itemCur !== "PKR" && convert) {
        const raw = parseFloat(item.originalAmount ?? item.totalPrice ?? item.price ?? 0);
        val = raw > 0 ? (convert(raw, itemCur) || raw) : 0;
      } else if (item.type === "activity" || item.type === "transfer") {
        const raw = item.totalPrice ?? item.price ?? 0;
        val = parseFloat(raw);
      } else {
        const rawTotal = item.totalPrice ?? item.net;
        if (rawTotal !== undefined && rawTotal !== null && !isNaN(parseFloat(rawTotal))) {
          val = parseFloat(rawTotal);
        } else {
          const checkIn = new Date(item.checkIn);
          const checkOut = new Date(item.checkOut);
          const nights = Math.ceil((checkOut - checkIn) / (1000 * 60 * 60 * 24)) || 1;
          const p = parseFloat(item.price ?? 0);
          val = (!isNaN(p) ? p : 0) * nights;
        }
      }
      return total + (isNaN(val) ? 0 : val);
    }, 0);
  };

  const getTotalItems = () => {
    return activeItems.length; // Only count active non-expired items
  };

  return (
    <CartContext.Provider
      value={{
        items: state.items,
        activeItems,
        hasExpiredItems,
        addToCart,
        removeFromCart,
        clearCart,
        getTotalPrice,
        getTotalItems,
        holdExpiresAt,
        isHoldExpired,
        resetHold,
        expireHold,
        getRemainingSeconds,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
};

// Cart Icon Component for Header
export const CartIcon = ({ onClick }) => {
  const { getTotalItems } = useCart();
  const itemCount = getTotalItems();

  return (
    <button onClick={onClick} className="relative p-2 hover:bg-gray-100 rounded-lg transition-colors">
      <ShoppingCart className="w-5 h-5 text-gray-600" />
      {itemCount > 0 && (
        <span className="absolute -top-0.5 -right-0.5 bg-blue-600 text-white text-[10px] rounded-full min-w-[18px] h-[18px] flex items-center justify-center font-semibold">{itemCount}</span>
      )}
    </button>
  );
};

// Toast Notification Component
const Toast = ({ message, type, onClose }) => {
  useEffect(() => {
    const timer = setTimeout(onClose, 4000);
    return () => clearTimeout(timer);
  }, [onClose]);

  return (
    <div className={`fixed top-20 right-4 z-[200] px-6 py-4 rounded-lg shadow-lg flex items-center gap-3 animate-slide-in ${
      type === 'error' ? 'bg-red-500 text-white' : 'bg-green-500 text-white'
    }`}>
      <span>{message}</span>
      <button onClick={onClose} className="hover:opacity-70">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};

// FIXED AuthModal Component
export const AuthModal = ({ isOpen, onClose, defaultTab = 'login', returnUrl }) => {
  const [activeTab, setActiveTab] = useState(defaultTab);
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);
  const Navigate = useNavigate();
  const googleBtnRef = useRef(null);

  const { setUser } = useContext(UserDataContext);
  
  // Form states
  const [loginData, setLoginData] = useState({ email: '', password: '' });
  const [twoFaTempToken, setTwoFaTempToken] = useState('');
  const [twoFaCode, setTwoFaCode] = useState('');
  const [signupData, setSignupData] = useState({ 
    firstName: '', 
    lastName: '',
    email: '', 
    phone: '',
    password: ''
  });

  // Google GSI callback — decodes the JWT credential token
  const handleGoogleCredential = useCallback(async (credentialResponse) => {
    setIsLoading(true);
    setError('');
    try {
      // Decode the JWT to get user profile
      const token = credentialResponse.credential;
      const payload = JSON.parse(atob(token.split('.')[1]));

      const googleData = {
        credential: token,
        idToken: token,
        email: payload.email,
        name: payload.name || `${payload.given_name || ''} ${payload.family_name || ''}`.trim(),
        googleId: payload.sub,
        picture: payload.picture
      };

      if (!googleData.email || !googleData.googleId) {
        setError('Google did not provide required info. Please sign in with your email and password.');
        setIsLoading(false);
        return;
      }

      const result = await axios.post(
        `${getApiBaseUrl()}/users/google-auth`,
        googleData
      );

      const data = result.data?.data || result.data;
      if (data?.requires2FA && data?.tempToken) {
        setActiveTab('login');
        setTwoFaTempToken(data.tempToken);
        setTwoFaCode('');
        setError('');
        return;
      }

      if (data?.token && data?.user) {
        localStorage.setItem('token', data.token);
        localStorage.setItem('userData', JSON.stringify(data.user));
        setUser(data.user);
        window.dispatchEvent(new CustomEvent('authStateChanged', { detail: { user: data.user, token: data.token } }));
        onClose();
        if (returnUrl) Navigate(returnUrl);
      } else {
        setError('Unexpected response from Google login.');
      }
    } catch (err) {
      console.error('Google login error:', err);
      setError(err.response?.data?.message || 'Failed to login with Google');
    } finally {
      setIsLoading(false);
    }
  }, [setUser, onClose, Navigate, returnUrl]);

  const googleCallbackRef = useRef(handleGoogleCredential);
  googleCallbackRef.current = handleGoogleCredential;

  // Load Google GSI script and render button once per modal open (no flickering)
  useEffect(() => {
    if (!isOpen) return;
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || '710473926699-mh4slo1rpccvvgo2boi04qqqbdso18ub.apps.googleusercontent.com';
    if (!clientId) return;

    window.__telitripGsiCallback = (resp) => googleCallbackRef.current?.(resp);

    const renderBtn = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;
      if (!window.__telitripGsiInit) {
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (resp) => window.__telitripGsiCallback?.(resp),
        });
        window.__telitripGsiInit = true;
      }
      if (googleBtnRef.current.childElementCount === 0) {
        window.google.accounts.id.renderButton(googleBtnRef.current, {
          theme: 'outline',
          size: 'large',
          width: googleBtnRef.current.offsetWidth || 340,
          text: 'continue_with',
        });
      }
    };

    if (window.google?.accounts?.id) {
      renderBtn();
    } else {
      let script = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
      if (!script) {
        script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }
      script.addEventListener('load', renderBtn);
      return () => script.removeEventListener('load', renderBtn);
    }
  }, [isOpen]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    
    const userData = {
      email: loginData.email,
      password: loginData.password,
    };

    try {
      if (twoFaTempToken) {
        const res = await axios.post(`${getApiBaseUrl()}/users/2fa/verify-login`, {
          tempToken: twoFaTempToken,
          code: twoFaCode.trim(),
        });
        const responseData = res.data?.data || res.data;
        const token = responseData?.token;
        const user = responseData?.user;
        if (!token || !user) {
          setError('Invalid 2FA verification code.');
          return;
        }
        setUser(user);
        localStorage.setItem('token', token);
        localStorage.setItem('userData', JSON.stringify(user));
        window.dispatchEvent(new CustomEvent('authStateChanged', { detail: { user, token } }));
        setTwoFaTempToken('');
        setTwoFaCode('');
        onClose();
        if (returnUrl) Navigate(returnUrl);
        return;
      }

      const response = await axios.post(
        `${getApiBaseUrl()}/users/login`,
        userData
      );
      
      console.log('✅ Login response:', response.data);
      
      if (response.status === 200 || response.status === 201) {
        // Backend returns: { success: true, data: { token, user }, message }
        const responseData = response.data.data || response.data;
        if (responseData?.requires2FA && responseData?.tempToken) {
          setTwoFaTempToken(responseData.tempToken);
          setTwoFaCode('');
          return;
        }
        const token = responseData.token;
        const user = responseData.user;
        
        console.log('✅ Extracted data:', { token: !!token, user: !!user });
        
        setUser(user);
        localStorage.setItem('token', token);
        localStorage.setItem('userData', JSON.stringify(user));
        window.dispatchEvent(new CustomEvent('authStateChanged', { detail: { user, token } }));
        
        console.log('✅ Saved to localStorage, closing modal');
        onClose();
        if (returnUrl) Navigate(returnUrl);
      }
    } catch (error) {
      console.error("Login error:", error);
      setError(error.response?.data?.message || "Failed to login. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignup = async (e) => {
    e.preventDefault();
    setError('');
    const emailTrimmed = String(signupData.email || '').trim();
    const phoneTrimmed = String(signupData.phone || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (phoneTrimmed && !/^\+?[\d\s\-()]{7,20}$/.test(phoneTrimmed)) {
      setError('Please enter a valid phone number.');
      return;
    }
    setIsLoading(true);
    
    const newUser = {
      email: emailTrimmed,
      password: signupData.password,
      ...(phoneTrimmed ? { phone: phoneTrimmed } : {}),
      fullname: {
        firstname: signupData.firstName,
        lastname: signupData.lastName 
      },
    };

    try {
      const response = await axios.post(
        `${getApiBaseUrl()}/users/register`,
        newUser
      );
      
      if (response.status === 200 || response.status === 201) {
        const responseData = response.data.data || response.data;
        const token = responseData.token;
        const user = responseData.user;
        
        setUser(user);
        localStorage.setItem('token', token);
        localStorage.setItem('userData', JSON.stringify(user));
        onClose();
        Navigate(returnUrl || '/home');
      }
    } catch (error) {
      console.error("Registration error:", error);
      const errorMessage = error.response?.data?.message || "Failed to register. Please try again.";
      setToast({ message: errorMessage, type: 'error' });
      setError(errorMessage);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClose = () => {
    setError('');
    setTwoFaTempToken('');
    setTwoFaCode('');
    setLoginData({ email: '', password: '' });
    setSignupData({ firstName: '', lastName: '', email: '', password: '' });
    onClose();
  };

  if (!isOpen) return null;

  return (
    <>
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
      <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-end sm:items-center justify-center z-[150] p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-md sm:rounded-2xl rounded-t-2xl relative max-h-[92vh] overflow-y-auto shadow-2xl" style={{scrollbarWidth:'thin'}}>

        {/* ── Header with gradient accent ── */}
        <div className="relative overflow-hidden">
          <div className="relative px-6 pt-6 pb-4">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-xl sm:text-2xl font-bold text-gray-900" style={{ letterSpacing: '-0.03em' }}>
                {activeTab === 'login' ? 'Welcome back' : 'Get started'}
              </h2>
              <button onClick={handleClose} className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center transition-colors" style={{minHeight:'unset'}}>
                <X className="w-4 h-4 text-gray-500" />
              </button>
            </div>
            <p className="text-gray-500 text-sm">
              Sign in with your authorized Telitrip account to search and book.
            </p>
          </div>
        </div>

        {/* ── Invite-only notice (public signup disabled) ── */}
        <div className="px-6 pb-4">
          <div className="bg-blue-50 border border-blue-100 text-blue-800 rounded-xl px-3.5 py-2 text-xs font-medium text-center">
            Invite-only access · New accounts are issued by administrators.
          </div>
        </div>

        {/* ── Content ── */}
        <div className="px-6 pb-6">
          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-100 text-red-600 rounded-xl text-sm">
              {error}
            </div>
          )}

          {!twoFaTempToken && (
            <>
              {/* Google Sign In */}
              <div ref={googleBtnRef} className="w-full mb-4 flex justify-center" style={{ minHeight: 44 }} />

              {/* Divider */}
              <div className="relative my-5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-gray-200"></div>
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="px-3 bg-white text-gray-400 uppercase tracking-wider font-medium">or</span>
                </div>
              </div>
            </>
          )}

          {/* Login Form */}
          {activeTab === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              {twoFaTempToken ? (
                <>
                  <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 space-y-2">
                    <label className="block text-xs font-bold text-blue-900">2FA Authenticator / Backup Code</label>
                    <p className="text-xs text-blue-700">Enter the 6-digit code from your authenticator app or a one-time backup code.</p>
                    <input
                      type="text"
                      required
                      autoFocus
                      value={twoFaCode}
                      onChange={(e) => setTwoFaCode(e.target.value)}
                      placeholder="123456"
                      className="w-full px-3 py-2 text-sm border border-blue-300 rounded-lg bg-white tracking-widest font-mono"
                    />
                  </div>
                  <button type="submit" disabled={isLoading}
                    className="w-full py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#2563eb] to-[#042770] hover:from-[#1d4ed8] hover:to-[#031d56] transition-colors disabled:opacity-50" style={{minHeight:'unset'}}>
                    {isLoading ? 'Verifying...' : 'Verify & Sign In'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTwoFaTempToken('');
                      setTwoFaCode('');
                      setError('');
                    }}
                    className="w-full py-2.5 rounded-xl text-sm font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 transition-colors"
                    style={{ minHeight: 'unset' }}
                  >
                    Back to Sign In
                  </button>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5">Email</label>
                    <div className="flex items-center border border-gray-200 rounded-xl px-3 py-2.5 gap-2 focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-transparent transition-all">
                      <Mail className="w-4 h-4 text-gray-400 flex-shrink-0" />
                      <input type="email" required value={loginData.email} onChange={(e) => setLoginData({...loginData, email: e.target.value})}
                        className="flex-1 min-w-0 outline-none bg-transparent text-sm text-gray-900 placeholder-gray-400" placeholder="you@example.com" disabled={isLoading} />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1.5">Password</label>
                    <div className="flex items-center border border-gray-200 rounded-xl px-3 py-2.5 gap-2 focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-transparent transition-all">
                      <Lock className="w-4 h-4 text-gray-400 flex-shrink-0" />
                      <input type={showPassword ? 'text' : 'password'} required value={loginData.password} onChange={(e) => setLoginData({...loginData, password: e.target.value})}
                        className="flex-1 min-w-0 outline-none bg-transparent text-sm text-gray-900 placeholder-gray-400" placeholder="Enter password" disabled={isLoading} />
                      <button type="button" onClick={() => setShowPassword(!showPassword)} className="text-gray-400 hover:text-gray-600 flex-shrink-0" disabled={isLoading} style={{minHeight:'unset'}}>
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        Navigate('/forgot-password');
                      }}
                      className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                      style={{ minHeight: 'unset' }}
                    >
                      Forgot password?
                    </button>
                  </div>
                  <button type="submit" disabled={isLoading}
                    className="w-full py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#2563eb] to-[#042770] hover:from-[#1d4ed8] hover:to-[#031d56] transition-colors disabled:opacity-50" style={{minHeight:'unset'}}>
                    {isLoading ? 'Signing in...' : 'Sign In'}
                  </button>
                </>
              )}
            </form>
          )}

          {/* Signup Form */}
          {activeTab === 'signup' && (
            <form onSubmit={handleSignup} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">First Name</label>
                  <div className="flex items-center border border-gray-200 rounded-xl px-3 py-2.5 gap-2 focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-transparent transition-all">
                    <User className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    <input type="text" required value={signupData.firstName} onChange={(e) => setSignupData({...signupData, firstName: e.target.value})}
                      className="flex-1 min-w-0 outline-none bg-transparent text-sm text-gray-900 placeholder-gray-400" placeholder="First" disabled={isLoading} />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1.5">Last Name</label>
                  <div className="flex items-center border border-gray-200 rounded-xl px-3 py-2.5 gap-2 focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-transparent transition-all">
                    <User className="w-4 h-4 text-gray-400 flex-shrink-0" />
                    <input type="text" required value={signupData.lastName} onChange={(e) => setSignupData({...signupData, lastName: e.target.value})}
                      className="flex-1 min-w-0 outline-none bg-transparent text-sm text-gray-900 placeholder-gray-400" placeholder="Last" disabled={isLoading} />
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Email</label>
                <div className="flex items-center border border-gray-200 rounded-xl px-3 py-2.5 gap-2 focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-transparent transition-all">
                  <Mail className="w-4 h-4 text-gray-400 flex-shrink-0" />
                  <input type="email" required value={signupData.email} onChange={(e) => setSignupData({...signupData, email: e.target.value})}
                    className="flex-1 min-w-0 outline-none bg-transparent text-sm text-gray-900 placeholder-gray-400" placeholder="you@example.com" disabled={isLoading} />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Phone Number</label>
                <div className="flex items-center border border-gray-200 rounded-xl px-3 py-2.5 gap-2 focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-transparent transition-all">
                  <input type="tel" value={signupData.phone} onChange={(e) => setSignupData({...signupData, phone: e.target.value})}
                    className="flex-1 min-w-0 outline-none bg-transparent text-sm text-gray-900 placeholder-gray-400" placeholder="+92 300 1234567" disabled={isLoading} />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">Password</label>
                <div className="flex items-center border border-gray-200 rounded-xl px-3 py-2.5 gap-2 focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-transparent transition-all">
                  <Lock className="w-4 h-4 text-gray-400 flex-shrink-0" />
                  <input type={showPassword ? 'text' : 'password'} required value={signupData.password} onChange={(e) => setSignupData({...signupData, password: e.target.value})}
                    className="flex-1 min-w-0 outline-none bg-transparent text-sm text-gray-900 placeholder-gray-400" placeholder="Create password" disabled={isLoading} />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} className="text-gray-400 hover:text-gray-600 flex-shrink-0" disabled={isLoading} style={{minHeight:'unset'}}>
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <button type="submit" disabled={isLoading}
                className="w-full py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#2563eb] to-[#042770] hover:from-[#1d4ed8] hover:to-[#031d56] transition-colors disabled:opacity-50" style={{minHeight:'unset'}}>
                {isLoading ? 'Creating account...' : 'Create Account'}
              </button>
            </form>
          )}
        </div>

        {/* ── Footer ── */}
        <div className="px-6 pb-6 text-center text-xs text-gray-500">
          <p>Need access? Contact a Telitrip administrator to issue an account.</p>
        </div>
      </div>
      </div>
    </>
  );
};

// Updated SlideOut Cart Component with Authentication Check
const CartAuthModal = ({ isOpen, onClose, onAuthSuccess, defaultTab, returnUrl }) => {
  if (!isOpen) return null;
  
  return (
    <div className="fixed inset-0 z-[140]">
      <AuthModal
        isOpen={isOpen}
        onClose={onClose}
        onAuthSuccess={onAuthSuccess}
        defaultTab={defaultTab}
        returnUrl={returnUrl}
      />
    </div>
  );
};

export const SlideOutCart = ({ isOpen, onClose, onProceedToCheckout }) => {
  const navigate = useNavigate();
  const { items, activeItems = items.filter((i) => !i.isExpired), hasExpiredItems = items.some((i) => i.isExpired), removeFromCart, expireHold, holdExpiresAt, isHoldExpired: cartHoldExpired, getTotalPrice, getRemainingSeconds } = useCart();
  const { user } = useContext(UserDataContext);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [pendingRemove, setPendingRemove] = useState(null);
  const [timeLeft, setTimeLeft] = useState(() => getRemainingSeconds());
  const [holdExpiredNotice, setHoldExpiredNotice] = useState(false);

  useEffect(() => {
    if (!holdExpiresAt) {
      setTimeLeft(0);
      return;
    }
    const syncRemaining = () => {
      const remaining = Math.max(0, Math.floor((holdExpiresAt - Date.now()) / 1000));
      setTimeLeft(remaining);
      if (remaining > 0) {
        setHoldExpiredNotice(false);
      } else if (activeItems.length > 0) {
        setHoldExpiredNotice(true);
        expireHold();
      }
    };
    syncRemaining();
    const timer = setInterval(syncRemaining, 1000);
    return () => clearInterval(timer);
  }, [holdExpiresAt, activeItems.length, expireHold]);

  const isExpiringSoon = timeLeft > 0 && timeLeft <= 120;

  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleCheckoutClick = () => {
  // ✅ Check BOTH context and localStorage
  const token = localStorage.getItem('token');
  const userData = localStorage.getItem('userData');
  
  // If user exists in EITHER context OR localStorage, allow checkout
  if ((!user || !user.email) && (!token || !userData)) {
    setShowAuthModal(true);
  } else {
    onProceedToCheckout();
  }
};

  const handleAuthSuccess = () => {
    setShowAuthModal(false);
    onProceedToCheckout();
  };

  const handleRemoveItem = (item) => {
    setPendingRemove(item);
  };

  const handleCloseCart = () => {
    console.log('❌ Closing cart');
    onClose();
  };

  const calculateNights = (checkIn, checkOut) => {
    const start = new Date(checkIn);
    const end = new Date(checkOut);
    const diffTime = Math.abs(end - start);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays || 1;
  };

  // Format date with full month name (e.g. 11 December 2026)
  const formatShortDate = (dateString) => formatFullDate(dateString);

  return (
    <>
      {isOpen && (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-[120] transition-opacity duration-300" onClick={onClose} />
      )}

      <div className={`fixed right-0 top-0 h-full w-full sm:w-[440px] bg-white shadow-2xl z-[121] transform transition-transform duration-300 ease-in-out ${isOpen ? "translate-x-0" : "translate-x-full"}`} onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-col h-full relative">
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">Cart</h2>
              <p className="text-[12px] text-gray-400">{items.length} {items.length === 1 ? 'item' : 'items'}</p>
            </div>
            <button onClick={handleCloseCart} className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors"><X className="w-5 h-5 text-gray-400" /></button>
          </div>

          {/* Items */}
          <div className="flex-1 overflow-y-auto" style={{scrollbarWidth:'thin'}}>
            {items.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full px-6 text-center">
                <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mb-4">
                  <ShoppingCart className="w-7 h-7 text-gray-300" />
                </div>
                {holdExpiredNotice || cartHoldExpired ? (
                  <>
                    <p className="text-[14px] font-semibold text-red-600 mb-1">Your 15-minute hold expired</p>
                    <p className="text-[12px] text-gray-500 mb-5">Your held inventory was released because the 15-minute timer reached 00:00.</p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          const last = items?.[0];
                          const params = new URLSearchParams();
                          if (last?.destination || last?.hotelName) params.set('destination', last.destination || last.hotelName);
                          if (last?.checkIn) params.set('checkIn', last.checkIn);
                          if (last?.checkOut) params.set('checkOut', last.checkOut);
                          if (last?.adults) params.set('adults', String(last.adults));
                          if (last?.children) params.set('children', String(last.children));
                          if (last?.rooms) params.set('rooms', String(last.rooms));
                          navigate(`/hotel-search-results${params.toString() ? `?${params.toString()}` : ''}`);
                        }}
                        className="px-5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-[13px] font-medium transition-colors cursor-pointer"
                      >
                        Re-search
                      </button>
                      <button onClick={onClose} className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 text-[13px] font-medium transition-colors cursor-pointer">Close</button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-[14px] font-medium text-gray-800 mb-1">Your cart is empty</p>
                    <p className="text-[12px] text-gray-400 mb-5">Search and add hotels or experiences</p>
                    <button onClick={onClose} className="px-5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-[13px] font-medium transition-colors cursor-pointer">Browse</button>
                  </>
                )}
              </div>
            ) : (
              <div className="p-4 space-y-3">
                {/* 15-Minute Inventory Hold Timer / Expiry / Expiring Soon Warning Banner */}
                {hasExpiredItems || holdExpiredNotice || cartHoldExpired ? (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl space-y-2 text-xs text-red-900">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-red-700">Your 15-minute hold expired</span>
                      <span className="font-mono font-black text-red-700 bg-red-100 px-2 py-0.5 rounded-md text-[11px]">00:00</span>
                    </div>
                    <p className="text-[11px] text-red-700 leading-relaxed">
                      These items are now disabled because the 15-minute hold ended. Add a new stay to replace them automatically or re-search availability.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        const last = items?.[0];
                        const params = new URLSearchParams();
                        if (last?.destination || last?.hotelName) params.set('destination', last.destination || last.hotelName);
                        if (last?.checkIn) params.set('checkIn', last.checkIn);
                        if (last?.checkOut) params.set('checkOut', last.checkOut);
                        navigate(`/hotel-search-results${params.toString() ? `?${params.toString()}` : ''}`);
                      }}
                      className="px-3.5 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-[11px] font-bold transition-colors cursor-pointer"
                    >
                      Re-search Availability
                    </button>
                  </div>
                ) : (
                  <div className={`p-2.5 rounded-xl flex flex-col gap-1.5 text-xs ${
                    isExpiringSoon
                      ? 'bg-red-50 border border-red-300 text-red-900'
                      : 'bg-amber-50/90 bento-card border-0 text-amber-900'
                  }`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-bold min-w-0">
                        <div className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${isExpiringSoon ? 'bg-red-200/80' : 'bg-amber-200/60'}`}>
                          <AnimatedIcon name="time" animation="pulse" size={13} className={isExpiringSoon ? 'text-red-700' : 'text-amber-700'} />
                        </div>
                        <span className="truncate text-[12px]">
                          {isExpiringSoon ? 'Hold expiring soon!' : 'Inventory held for checkout'}
                        </span>
                      </div>
                      <span className={`font-mono font-black px-2 py-0.5 rounded-md text-[11px] shrink-0 ${
                        isExpiringSoon ? 'text-red-800 bg-red-100' : 'text-amber-800 bg-amber-100/90'
                      }`}>
                        {formatTimer(timeLeft)}
                      </span>
                    </div>
                    {isExpiringSoon && (
                      <p className="text-[11px] font-semibold text-red-700">
                        Less than {timeLeft <= 60 ? '1 minute' : '2 minutes'} remaining — proceed to checkout now to avoid losing this rate.
                      </p>
                    )}
                  </div>
                )}
                {items.map((item, index) => {
                  const nights = calculateNights(item.checkIn, item.checkOut);
                  const isActivity = item.type === 'activity';
                  const isTransfer = item.type === 'transfer';
                  const isExpired = Boolean(item.isExpired);
                  const rawTotal = (isActivity || isTransfer)
                    ? (item.pricePkr ?? item.totalPrice ?? item.price ?? 0)
                    : (item.pricePkr ?? item.totalPrice ?? item.net ?? ((item.price || 0) * nights));
                  const parsedTotal = parseFloat(rawTotal);
                  const totalPrice = (!isNaN(parsedTotal) && parsedTotal > 0) ? parsedTotal : 0;

                  return (
                    <div
                      key={index}
                      aria-disabled={isExpired}
                      className={`bento-card rounded-2xl overflow-hidden transition-all text-left ${
                        isExpired
                          ? 'bg-gray-100 border border-red-200 opacity-65 grayscale-[40%] shadow-none'
                          : 'bg-white border border-slate-200/90 shadow-2xs hover:shadow-md'
                      }`}
                    >
                      {/* Header + Thumbnail + Core Details (matches Hotel Search Results / View Rooms) */}
                      <div className="flex gap-3 p-3.5">
                        <div className="w-20 h-20 rounded-xl bg-gradient-to-br from-slate-100 to-slate-200 relative overflow-hidden shrink-0 flex items-center justify-center">
                          <MapPin className="w-5 h-5 text-slate-400" />
                          {item.thumbnail && (
                            <img src={item.thumbnail} alt="" className="absolute inset-0 w-full h-full object-cover" onError={(e) => { e.target.style.display = 'none'; }} />
                          )}
                        </div>
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap mb-1">
                                <span className="inline-block text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                                  {isActivity ? 'Activities' : isTransfer ? 'Transfer' : 'Hotel'}
                                </span>
                                {isExpired && (
                                  <span className="inline-block text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200">
                                    Expired · Disabled
                                  </span>
                                )}
                              </div>
                              <h3 className="text-sm font-extrabold text-slate-900 leading-snug">
                                {isActivity ? item.name : isTransfer ? item.vehicle || item.name : item.hotelName}
                              </h3>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); handleRemoveItem(item); }}
                              className="p-1.5 hover:bg-red-50 rounded-lg transition-colors flex-shrink-0 cursor-pointer"
                              aria-label="Remove item"
                            >
                              <Trash2 className="w-4 h-4 text-gray-400 hover:text-red-500" />
                            </button>
                          </div>

                          {item.location && (
                            <p className="text-[11px] text-gray-500 flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-gray-400 shrink-0" />
                              <span className="break-words">{item.location}</span>
                            </p>
                          )}
                          {isActivity && item.modalityName && (
                            <p className="text-xs font-semibold text-blue-700">{item.modalityName}{item.selectedTime ? ` · ${item.selectedTime}` : ''}</p>
                          )}
                          {isTransfer && (
                            <p className="text-xs font-semibold text-blue-700">{item.from} → {item.to}</p>
                          )}
                          {!isActivity && !isTransfer && item.roomName && (
                            <p className="text-xs font-semibold text-slate-700">{item.roomName}</p>
                          )}
                        </div>
                      </div>

                      {/* Badges & Cancellation Terms (non-truncated) */}
                      <div className="px-3.5 pb-3 space-y-2 border-t border-slate-100 pt-2.5 bg-slate-50/50">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {!isActivity && !isTransfer && item.stars && (
                            <span className="text-[10px] px-2 py-0.5 bg-amber-50 text-amber-700 rounded-md font-semibold">★ {item.stars}-Star</span>
                          )}
                          {!isActivity && !isTransfer && (item.boardName || item.boardCode) && (
                            <span className="text-[10px] px-2 py-0.5 bg-gray-100 text-gray-700 rounded-md font-semibold">{item.boardName || item.boardCode}</span>
                          )}
                          {!isActivity && !isTransfer && (
                            <span className="text-[10px] px-2 py-0.5 bg-blue-50 text-blue-700 rounded-md font-semibold">{nights} Night{nights !== 1 ? 's' : ''}</span>
                          )}
                          {!isActivity && !isTransfer && (item.adults || item.children) && (
                            <span className="text-[10px] px-2 py-0.5 bg-gray-100 text-gray-600 rounded-md font-medium">
                              {item.adults || 0} Adult{(item.adults || 0) !== 1 ? 's' : ''}{item.children > 0 ? `, ${item.children} Child${item.children !== 1 ? 'ren' : ''}` : ''}
                            </span>
                          )}
                          {isTransfer && item.tripType === 'round_trip' && <span className="text-[10px] px-2 py-0.5 bg-blue-100 text-blue-700 rounded-md font-semibold">Round Trip</span>}
                          {isTransfer && item.transferType && <span className="text-[10px] px-2 py-0.5 bg-gray-100 text-gray-600 rounded-md font-medium">{item.transferType}</span>}
                          {isTransfer && item.adults && <span className="text-[10px] px-2 py-0.5 bg-gray-100 text-gray-600 rounded-md font-medium">{item.adults} Traveller{item.adults !== 1 ? 's' : ''}</span>}
                          {isActivity && item.guests && <span className="text-[10px] px-2 py-0.5 bg-gray-100 text-gray-600 rounded-md font-medium">{item.guests} Traveller{item.guests !== 1 ? 's' : ''}</span>}
                          {isActivity && item.duration && <span className="text-[10px] px-2 py-0.5 bg-gray-100 text-gray-600 rounded-md font-medium">{item.duration}</span>}

                          {item.rateClass === 'NRF' ? (
                            <span className="text-[10px] px-2 py-0.5 bg-red-50 text-red-700 border border-red-200 rounded-full font-semibold">
                              Non-Refundable
                            </span>
                          ) : (
                            <span className="text-[10px] px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full font-semibold">
                              Free Cancellation
                            </span>
                          )}
                        </div>

                        {item.cancellationPolicy && item.rateClass !== 'NRF' && (
                          <p className="text-[11px] text-gray-600 whitespace-normal break-words leading-relaxed">
                            {item.cancellationPolicy}
                          </p>
                        )}

                        <div className="flex items-end justify-between pt-1 border-t border-slate-200/60">
                          <span className="text-[11px] font-medium text-gray-500">
                            {formatShortDate(item.checkIn)}{item.checkOut ? ` → ${formatShortDate(item.checkOut)}` : ''}
                          </span>
                          <div className="text-right">
                            <span className="text-base font-black text-slate-900">PKR {Math.round(totalPrice).toLocaleString()}</span>
                            {!isActivity && !isTransfer && nights > 0 && (
                              <span className="text-[10px] text-gray-400 block">PKR {Math.round(totalPrice / nights).toLocaleString()} / night</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer */}
          {items.length > 0 && (
            <div className="sticky bottom-0 border-t border-gray-100 bg-white px-5 py-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[13px] text-gray-500">Total</span>
                <div className="text-right">
                  <div className="text-xl font-bold text-gray-900">PKR {Math.round(getTotalPrice()).toLocaleString()}</div>
                </div>
              </div>
              <button
                onClick={handleCheckoutClick}
                disabled={activeItems.length === 0 || timeLeft === 0 || holdExpiredNotice || cartHoldExpired}
                className="w-full bg-blue-600 text-white py-2.5 rounded-lg font-semibold hover:bg-blue-700 transition-colors text-[14px] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Checkout
              </button>
              {!user?.email && <p className="text-[11px] text-center text-gray-400">Sign in required to proceed</p>}
            </div>
          )}
          {pendingRemove && (
            <div className="absolute inset-0 bg-black/40 z-10 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl p-5 w-full max-w-sm shadow-2xl">
                <p className="text-sm font-semibold text-gray-900 mb-1">Remove from cart?</p>
                <p className="text-xs text-gray-500 mb-4 truncate">{pendingRemove.hotelName || pendingRemove.name || pendingRemove.vehicle}</p>
                <div className="flex gap-3">
                  <button onClick={() => setPendingRemove(null)} className="flex-1 py-2.5 rounded-xl text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 transition-colors">Cancel</button>
                  <button onClick={() => { removeFromCart(pendingRemove); setPendingRemove(null); }} className="flex-1 py-2.5 rounded-xl text-sm font-medium text-white bg-red-500 hover:bg-red-600 transition-colors">Remove</button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <CartAuthModal isOpen={showAuthModal} onClose={() => setShowAuthModal(false)} onAuthSuccess={handleAuthSuccess} defaultTab="login" returnUrl={window.location.pathname} />
    </>
  );
};