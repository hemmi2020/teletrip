const crypto = require('crypto');

class ActivitiesService {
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
    if (process.env.ACTIVITIES_BASE_URL) {
      return process.env.ACTIVITIES_BASE_URL.replace(/\/+$/, '');
    }
    const isLive = (process.env.HOTELBEDS_ENV || 'test').toLowerCase() === 'live';
    return isLive
      ? 'https://api.hotelbeds.com/activity-api/3.0'
      : 'https://api.test.hotelbeds.com/activity-api/3.0';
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

  // Get 3-letter destination code from coordinates
  async getDestinationCodeFromCoords(latitude, longitude) {
    try {
      const url = `https://api.opencagedata.com/geocode/v1/json?q=${encodeURIComponent(latitude)}+${encodeURIComponent(longitude)}&key=${encodeURIComponent(process.env.GEOCODING_API_KEY || '')}`;
      
      const response = await this.fetchWithTimeout(url, {}, 10000);
      if (!response.ok) {
        return 'LON';
      }
      const data = await response.json();
      
      if (data.results && data.results[0]) {
        const components = data.results[0].components;
        const city = components.city || components.town || components.village || components.county;
        
        if (city) {
          // Convert city name to 3-letter code
          return this.cityToCode(city);
        }
      }
      
      // Fallback: use first 3 letters of city name
      return 'LON'; // Default fallback
    } catch (error) {
      console.error('Error getting destination code:', error);
      return 'LON'; // Default fallback
    }
  }

  // Convert city name to 3-letter IATA-like code
  cityToCode(cityName) {
    const cityMap = {
      'dubai': 'DXB', 'london': 'LON', 'paris': 'PAR', 'new york': 'NYC',
      'barcelona': 'BCN', 'madrid': 'MAD', 'rome': 'ROM', 'amsterdam': 'AMS',
      'berlin': 'BER', 'tokyo': 'TYO', 'singapore': 'SIN', 'hong kong': 'HKG',
      'bangkok': 'BKK', 'istanbul': 'IST', 'lisbon': 'LIS', 'prague': 'PRG',
      'vienna': 'VIE', 'athens': 'ATH', 'budapest': 'BUD', 'dublin': 'DUB',
      'edinburgh': 'EDI', 'milan': 'MIL', 'venice': 'VCE', 'florence': 'FLR',
      'munich': 'MUC', 'zurich': 'ZRH', 'geneva': 'GVA', 'brussels': 'BRU',
      'copenhagen': 'CPH', 'stockholm': 'STO', 'oslo': 'OSL', 'helsinki': 'HEL',
      'warsaw': 'WAW', 'krakow': 'KRK', 'moscow': 'MOW', 'st petersburg': 'LED',
      'cairo': 'CAI', 'marrakech': 'RAK', 'casablanca': 'CAS', 'cape town': 'CPT',
      'johannesburg': 'JNB', 'sydney': 'SYD', 'melbourne': 'MEL', 'auckland': 'AKL',
      'los angeles': 'LAX', 'san francisco': 'SFO', 'las vegas': 'LAS',
      'miami': 'MIA', 'orlando': 'ORL', 'chicago': 'CHI', 'boston': 'BOS',
      'washington': 'WAS', 'seattle': 'SEA', 'toronto': 'YTO', 'vancouver': 'YVR',
      'montreal': 'YMQ', 'mexico city': 'MEX', 'cancun': 'CUN',
      'rio de janeiro': 'RIO', 'sao paulo': 'SAO', 'buenos aires': 'BUE',
      'lima': 'LIM', 'bogota': 'BOG', 'santiago': 'SCL', 'havana': 'HAV',
      'punta cana': 'PUJ', 'bali': 'DPS', 'phuket': 'HKT', 'kuala lumpur': 'KUL',
      'manila': 'MNL', 'seoul': 'SEL', 'beijing': 'BJS', 'shanghai': 'SHA',
      'mumbai': 'BOM', 'delhi': 'DEL', 'bangalore': 'BLR', 'tel aviv': 'TLV',
      'jerusalem': 'JRS', 'doha': 'DOH', 'abu dhabi': 'AUH', 'muscat': 'MCT',
      'riyadh': 'RUH', 'jeddah': 'JED'
    };

    const normalized = cityName.toLowerCase().trim();
    return cityMap[normalized] || normalized.substring(0, 3).toUpperCase();
  }



  generateSignature(timestamp, apiKey = this.apiKey, secret = this.secret) {
    const stringToSign = apiKey + secret + timestamp;
    return crypto.createHash('sha256').update(stringToSign).digest('hex');
  }

  getAuthHeaders() {
    const apiKey = process.env.ACTIVITIES_API_KEY || process.env.HOTELBEDS_API_KEY;
    const secret = process.env.ACTIVITIES_SECRET || process.env.HOTELBEDS_SECRET;
    if (!apiKey || !secret) {
      const err = new Error('Activities API credentials not configured');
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

  async makeRequest(endpoint, method = 'GET', body = null, { timeoutMs = 15000, retries = 3, retryOnError = true } = {}) {
    const isIdempotent = method === 'GET' || endpoint === '/activities' || endpoint === '/activities/availability';
    const maxAttempts = (isIdempotent && retryOnError) ? Math.max(1, retries) : 1;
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

  async searchActivities(params) {
    const { latitude, longitude, destinationCode: explicitCode, destination, from, to, paxes = [{ age: 30 }], language = 'en', pagination, keywords } = params;

    let destinationCode = explicitCode;
    if (!destinationCode && destination && /^[A-Z]{3}$/i.test(String(destination).trim())) {
      destinationCode = String(destination).trim().toUpperCase();
    }
    if (!destinationCode && destination) {
      destinationCode = this.cityToCode(destination);
    }
    if (!destinationCode && latitude != null && longitude != null) {
      destinationCode = await this.getDestinationCodeFromCoords(latitude, longitude);
    }

    const searchFilterItems = [{ type: 'destination', value: destinationCode || 'LON' }];
    if (keywords) {
      searchFilterItems.push({ type: 'keywords', value: String(keywords).trim() });
    }

    const payload = {
      filters: [{ searchFilterItems }],
      from,
      to,
      paxes: paxes.map((p) => ({ age: Number(p.age) || 30 })),
      language,
      pagination: pagination || { itemsPerPage: 20, page: 1 }
    };

    console.log(`Searching activities for destination=${destinationCode} (${from} -> ${to})`);
    return await this.makeRequest('/activities', 'POST', payload, { timeoutMs: 15000, retries: 3 });
  }

  async getActivityDetails(activityCode, from, to, language = 'en', paxes = [{ age: 30 }]) {
    const payload = {
      code: activityCode,
      from,
      to,
      language,
      paxes: paxes.map((p) => ({ age: Number(p.age) || 30 }))
    };
    try {
      return await this.makeRequest('/activities/details/full', 'POST', payload, { timeoutMs: 20000, retries: 2 });
    } catch (err) {
      return await this.makeRequest(
        `/activities/${encodeURIComponent(activityCode)}/details?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&language=${encodeURIComponent(language)}`,
        'GET',
        null,
        { timeoutMs: 15000, retries: 2 }
      );
    }
  }

  async checkAvailability(params) {
    const { activityCode, modalityCode, from, to, paxes = [{ age: 30 }], language = 'en' } = params;
    const activity = {
      code: activityCode,
      from,
      to,
      paxes: paxes.map((p) => ({ age: Number(p.age) || 30 }))
    };
    if (modalityCode) {
      activity.modalities = [{ code: modalityCode }];
    }
    return await this.makeRequest('/activities/availability', 'POST', { activities: [activity], language }, { timeoutMs: 15000, retries: 3 });
  }

  _buildBookingPayload({ language = 'en', clientReference, holder, activities, rateKey, from, to, paxes, answers }) {
    const activityItems = Array.isArray(activities) && activities.length > 0
      ? activities
      : [{
          rateKey,
          from,
          to,
          paxes: (paxes || [{ age: 30 }]).map((p) => ({
            age: Number(p.age) || 30,
            ...(p.name ? { name: p.name } : {}),
            ...(p.surname ? { surname: p.surname } : {})
          })),
          ...(Array.isArray(answers) && answers.length > 0 ? { answers } : {})
        }];

    return {
      language,
      clientReference: clientReference || `ACT_${Date.now()}`,
      holder: {
        name: holder?.name || 'Guest',
        surname: holder?.surname || 'User',
        ...(holder?.email ? { email: holder.email } : {}),
        ...(holder?.telephones?.length ? { telephones: holder.telephones } : holder?.phone ? { telephones: [holder.phone] } : {}),
        ...(holder?.address ? { address: holder.address } : {}),
        ...(holder?.zipCode ? { zipCode: holder.zipCode } : {}),
        ...(holder?.country ? { country: holder.country } : {})
      },
      activities: activityItems
    };
  }

  // 1-step confirmation: PUT /bookings
  async confirmBooking(bookingData) {
    const payload = this._buildBookingPayload(bookingData);
    return await this.makeRequest('/bookings', 'PUT', payload, { timeoutMs: 30000, retries: 1, retryOnError: false });
  }

  // 2-step confirmation (Step 1): PUT /bookings/preconfirm
  async preConfirmBooking(bookingData) {
    const payload = this._buildBookingPayload(bookingData);
    return await this.makeRequest('/bookings/preconfirm', 'PUT', payload, { timeoutMs: 30000, retries: 1, retryOnError: false });
  }

  // 2-step confirmation (Step 2): PUT /bookings/reconfirm
  async reConfirmBooking({ language = 'en', reference, clientReference, holder, activities }) {
    const payload = {
      language,
      reference,
      ...(clientReference ? { clientReference } : {}),
      ...(holder ? { holder } : {}),
      ...(activities ? { activities } : {})
    };
    return await this.makeRequest('/bookings/reconfirm', 'PUT', payload, { timeoutMs: 30000, retries: 1, retryOnError: false });
  }

  // Legacy alias
  async createBooking(bookingData) {
    return this.confirmBooking(bookingData);
  }

  async getBooking(bookingReference, language = 'en') {
    return await this.makeRequest(`/bookings/${encodeURIComponent(language)}/${encodeURIComponent(bookingReference)}`, 'GET', null, { timeoutMs: 15000, retries: 2 });
  }

  async getBookingList({ from, to, start = 1, end = 20, language = 'en' }) {
    return await this.makeRequest(
      `/bookings?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&start=${start}&end=${end}&language=${encodeURIComponent(language)}`,
      'GET',
      null,
      { timeoutMs: 15000, retries: 2 }
    );
  }

  async cancelBooking(bookingReference, language = 'en') {
    return await this.makeRequest(
      `/bookings/${encodeURIComponent(language)}/${encodeURIComponent(bookingReference)}?cancellationFlag=true`,
      'DELETE',
      null,
      { timeoutMs: 20000, retries: 1, retryOnError: false }
    );
  }
}

module.exports = new ActivitiesService();
