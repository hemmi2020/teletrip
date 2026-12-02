import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { getApiBaseUrl, SITE_ACCESS_STORAGE_KEY } from '../utils/apiConfig';

const SiteAccessContext = createContext(null);

// Helper to get stored token
const getStoredToken = () => {
  try {
    return localStorage.getItem(SITE_ACCESS_STORAGE_KEY) || null;
  } catch {
    return null;
  }
};

// Helper to store token
const storeToken = (token) => {
  try {
    if (token) {
      localStorage.setItem(SITE_ACCESS_STORAGE_KEY, token);
      axios.defaults.headers.common['x-site-access-token'] = token;
    } else {
      localStorage.removeItem(SITE_ACCESS_STORAGE_KEY);
      delete axios.defaults.headers.common['x-site-access-token'];
    }
  } catch {
    // ignore storage errors
  }
};

// ── GLOBAL INTERCEPTORS FOR BOTH FETCH AND AXIOS ──
// Set initial axios default header if token is present
const initialToken = getStoredToken();
if (initialToken) {
  axios.defaults.headers.common['x-site-access-token'] = initialToken;
}

// Axios Request Interceptor: ensures all axios calls (hotelApi, transfers, activities) carry the access token
axios.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers = config.headers || {};
    config.headers['x-site-access-token'] = token;
  }
  return config;
});

// Global window.fetch patch at module load: ensures native fetch calls (currency, content, address) carry access token
if (typeof window !== 'undefined' && window.fetch && !window.__telitrip_fetch_patched) {
  const originalFetch = window.fetch;
  window.fetch = async (...args) => {
    const [resource, initConfig] = args;
    const token = getStoredToken();

    const url = typeof resource === 'string' ? resource : resource?.url || '';
    const backendBase = getApiBaseUrl();
    const isBackendReq =
      url.startsWith('/api') ||
      url.startsWith('/users') ||
      url.includes('/api/') ||
      (backendBase && url.startsWith(backendBase)) ||
      url.includes('localhost:3000') ||
      url.includes('127.0.0.1:3000');

    if (token && isBackendReq) {
      const nextConfig = { ...(initConfig || {}) };
      const headers = new Headers(
        nextConfig.headers || (typeof resource === 'object' && resource?.headers ? resource.headers : {})
      );
      if (!headers.has('x-site-access-token')) {
        headers.set('x-site-access-token', token);
      }
      nextConfig.headers = headers;
      return originalFetch(resource, nextConfig);
    }

    return originalFetch(...args);
  };
  window.__telitrip_fetch_patched = true;
}

export const SiteAccessProvider = ({ children }) => {
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isGateEnabled, setIsGateEnabled] = useState(true);
  const [error, setError] = useState(null);

  // Strict server-side passcode verification
  const verifyPasscode = useCallback(async (passcode) => {
    setError(null);
    const clean = (passcode || '').trim();

    if (!clean) {
      const msg = 'Please enter the preview passcode';
      setError(msg);
      return { success: false, message: msg };
    }

    try {
      const backendUrl = getApiBaseUrl();
      const res = await window.fetch(`${backendUrl}/api/site-access/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ passcode: clean })
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        if (data.token) {
          storeToken(data.token);
        }
        setIsUnlocked(true);
        setError(null);
        return { success: true };
      }

      const msg = data?.message || 'Incorrect passcode. Please check and try again.';
      setError(msg);
      return { success: false, message: msg };
    } catch {
      const msg = 'Unable to verify passcode. Please try again.';
      setError(msg);
      return { success: false, message: msg };
    }
  }, []);

  // Lock site (allows testers to return to the preview lock screen)
  const lockSite = useCallback(() => {
    storeToken(null);
    setIsUnlocked(false);
  }, []);

  // Initial check on mount
  useEffect(() => {
    const checkInitialAccess = async () => {
      // Strictly auto-unlock only in dev or test environments
      if (import.meta.env.DEV || import.meta.env.MODE === 'test') {
        setIsUnlocked(true);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);

      // 1. Check for preview link in URL (e.g. ?preview=PASSCODE or ?access=PASSCODE)
      const urlParams = new URLSearchParams(window.location.search);
      const urlPasscode = urlParams.get('preview') || urlParams.get('access');

      if (urlPasscode) {
        const result = await verifyPasscode(urlPasscode);
        if (result.success) {
          urlParams.delete('preview');
          urlParams.delete('access');
          const cleanQuery = urlParams.toString();
          const cleanUrl = window.location.pathname + (cleanQuery ? `?${cleanQuery}` : '') + window.location.hash;
          window.history.replaceState({}, document.title, cleanUrl);
          setIsLoading(false);
          return;
        }
      }

      // 2. Always verify gate status and any stored token with backend
      const storedToken = getStoredToken();
      try {
        const backendUrl = getApiBaseUrl();
        const headers = storedToken ? { 'x-site-access-token': storedToken } : {};
        const res = await window.fetch(`${backendUrl}/api/site-access/status`, {
          headers,
          credentials: 'include'
        });
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          setIsGateEnabled(data.enabled !== false);
          if (data.enabled === false || data.unlocked === true) {
            if (storedToken) {
              axios.defaults.headers.common['x-site-access-token'] = storedToken;
            }
            setIsUnlocked(true);
          } else {
            storeToken(null);
            setIsUnlocked(false);
          }
        } else {
          storeToken(null);
          setIsUnlocked(false);
        }
      } catch {
        storeToken(null);
        setIsUnlocked(false);
      } finally {
        setIsLoading(false);
      }
    };

    checkInitialAccess();
  }, [verifyPasscode]);

  return (
    <SiteAccessContext.Provider
      value={{
        isUnlocked,
        isLoading,
        isGateEnabled,
        error,
        verifyPasscode,
        lockSite
      }}
    >
      {children}
    </SiteAccessContext.Provider>
  );
};

export const useSiteAccess = () => {
  const context = useContext(SiteAccessContext);
  if (!context) {
    throw new Error('useSiteAccess must be used within a SiteAccessProvider');
  }
  return context;
};
