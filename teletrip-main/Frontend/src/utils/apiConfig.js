export const SITE_ACCESS_STORAGE_KEY = 'telitrip_site_access_token';

export const getApiBaseUrl = () => {
  const raw =
    import.meta.env.VITE_BASE_URL ||
    import.meta.env.VITE_API_BASE_URL ||
    'http://localhost:3000';
  return (
    String(raw)
      .trim()
      .replace(/\/+$/, '')
      .replace(/\/api$/i, '')
      .replace(/\/+$/, '') || 'http://localhost:3000'
  );
};

export const getApiUrl = () => `${getApiBaseUrl()}/api`;

export const attachSiteAccessInterceptor = (instance) => {
  if (!instance?.interceptors?.request?.use) return instance;
  instance.interceptors.request.use((config) => {
    try {
      const token = localStorage.getItem(SITE_ACCESS_STORAGE_KEY);
      if (token) {
        config.headers = config.headers || {};
        config.headers['x-site-access-token'] = token;
      }
    } catch {
      // ignore storage errors
    }
    return config;
  });
  return instance;
};
