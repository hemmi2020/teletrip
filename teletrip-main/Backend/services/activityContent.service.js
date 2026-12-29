const crypto = require('crypto');

class ActivityContentService {
  constructor() {
    this._defaultApiKey = process.env.ACTIVITIES_API_KEY || process.env.HOTELBEDS_API_KEY;
    this._defaultSecret = process.env.ACTIVITIES_SECRET || process.env.HOTELBEDS_SECRET;
  }

  get apiKey() {
    return process.env.ACTIVITIES_API_KEY || process.env.HOTELBEDS_API_KEY || this._defaultApiKey;
  }

  get secret() {
    return process.env.ACTIVITIES_SECRET || process.env.HOTELBEDS_SECRET || this._defaultSecret;
  }

  get baseUrl() {
    if (process.env.ACTIVITY_CONTENT_BASE_URL) {
      return process.env.ACTIVITY_CONTENT_BASE_URL.replace(/\/+$/, '');
    }
    if (process.env.ACTIVITIES_BASE_URL && process.env.ACTIVITIES_BASE_URL.includes('api.test.hotelbeds.com')) {
      return 'https://api.test.hotelbeds.com/activity-content-api/3.0';
    }
    const isLive = (process.env.HOTELBEDS_ENV || 'test').toLowerCase() === 'live';
    return isLive
      ? 'https://api.hotelbeds.com/activity-content-api/3.0'
      : 'https://api.test.hotelbeds.com/activity-content-api/3.0';
  }

  generateSignature(timestamp, apiKey = this.apiKey, secret = this.secret) {
    const stringToSign = apiKey + secret + timestamp;
    return crypto.createHash('sha256').update(stringToSign).digest('hex');
  }

  getAuthHeaders() {
    const apiKey = process.env.ACTIVITIES_API_KEY || process.env.HOTELBEDS_API_KEY;
    const secret = process.env.ACTIVITIES_SECRET || process.env.HOTELBEDS_SECRET;
    if (!apiKey || !secret) {
      const err = new Error('Activities Content API credentials not configured');
      err.statusCode = 503;
      throw err;
    }
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = this.generateSignature(timestamp, apiKey, secret);
    
    return {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      'Api-key': apiKey,
      'X-Signature': signature,
      'Accept-Encoding': 'gzip'
    };
  }

  async fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
    const fetch = (await import('node-fetch')).default;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async makeRequest(endpoint, method = 'GET', body = null, { timeoutMs = 15000, retries = 3 } = {}) {
    const isIdempotent = method === 'GET' || endpoint === '/activities';
    const maxAttempts = isIdempotent ? Math.max(1, retries) : 1;
    let lastError;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const options = {
          method,
          headers: this.getAuthHeaders()
        };

        if (body && method !== 'GET') {
          options.body = JSON.stringify(body);
        }

        const response = await this.fetchWithTimeout(`${this.baseUrl}${endpoint}`, options, timeoutMs);

        if (!response.ok) {
          const errorText = await response.text();
          const err = new Error(`API Error: ${response.status} - ${errorText}`);
          err.statusCode = response.status;
          const isRetryableStatus = response.status === 429 || response.status === 502 || response.status === 503 || response.status === 504;
          if (isRetryableStatus && attempt < maxAttempts - 1) {
            const delay = response.status === 429 ? 2000 : 1000 * Math.pow(2, attempt);
            await new Promise(resolve => setTimeout(resolve, delay));
            lastError = err;
            continue;
          }
          throw err;
        }

        return await response.json();
      } catch (error) {
        lastError = error;
        if (error.statusCode === 503 && error.message.includes('credentials not configured')) {
          throw error;
        }
        const isTimeout = error.name === 'AbortError' || error.type === 'request-timeout';
        if (isTimeout && !error.statusCode) {
          error.statusCode = 504;
        }
        const isRetryable = !error.statusCode || error.statusCode === 429 || error.statusCode >= 500 || isTimeout;
        if (isRetryable && attempt < maxAttempts - 1) {
          const delay = error.statusCode === 429 ? 2000 : 1000 * Math.pow(2, attempt);
          await new Promise(resolve => setTimeout(resolve, delay));
          continue;
        }
        throw error;
      }
    }
    throw lastError;
  }

  async getActivityContentSimple(language, activityCode, modalityCode = null) {
    const lang = encodeURIComponent(language);
    const code = encodeURIComponent(activityCode);
    const endpoint = modalityCode 
      ? `/activities/${lang}/${code}/${encodeURIComponent(modalityCode)}`
      : `/activities/${lang}/${code}`;
    return await this.makeRequest(endpoint, 'GET');
  }

  async getActivityContentMulti(language, activityCodes) {
    const payload = {
      language,
      codes: activityCodes.map(code => ({ activityCode: code }))
    };
    return await this.makeRequest('/activities', 'POST', payload);
  }

  async getCountries(language = 'en') {
    return await this.makeRequest(`/countries/${encodeURIComponent(language)}`, 'GET');
  }

  async getDestinations(language, countryCode) {
    return await this.makeRequest(`/destinations/${encodeURIComponent(language)}/${encodeURIComponent(countryCode)}`, 'GET');
  }

  async getCurrencies(language = 'en') {
    return await this.makeRequest(`/currencies/${encodeURIComponent(language)}`, 'GET');
  }

  async getLanguages() {
    return await this.makeRequest('/languages', 'GET');
  }

  async getSegments(language = 'en') {
    return await this.makeRequest(`/segments/${encodeURIComponent(language)}`, 'GET');
  }
}

module.exports = new ActivityContentService();
