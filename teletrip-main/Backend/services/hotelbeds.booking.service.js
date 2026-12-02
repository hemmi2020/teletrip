// Hotelbeds Booking Service
// Handles actual hotel booking confirmation with Hotelbeds API

const crypto = require('crypto');
const fetch = require('node-fetch');
const { addLog } = require('./certificationLogger');
const { getMTLSAgent } = require('../config/mtls.config');

// Hotelbeds API configuration - Strictly read from environment
const HOTELBEDS_API_KEY = process.env.HOTELBEDS_API_KEY;
const HOTELBEDS_SECRET = process.env.HOTELBEDS_SECRET;
if (!HOTELBEDS_API_KEY || !HOTELBEDS_SECRET) {
  console.warn('[HOTELBEDS] ⚠️ HOTELBEDS_API_KEY or HOTELBEDS_SECRET is not configured in process.env!');
}
// Use MTLS endpoint when certificate is configured (mandatory for production)
// Test: api-mtls.test.hotelbeds.com | Production: api-mtls.hotelbeds.com
const HOTELBEDS_ENV = (process.env.HOTELBEDS_ENV || 'test').toLowerCase();
const HOTELBEDS_BASE_URL = process.env.HOTELBEDS_BASE_URL || (
  HOTELBEDS_ENV === 'live' ? 'https://api-mtls.hotelbeds.com' : 'https://api-mtls.test.hotelbeds.com'
);

/**
 * Generate Hotelbeds API signature
 */
function generateHotelbedsSignature(apiKey, secret, timestamp) {
  const stringToSign = apiKey + secret + timestamp;
  return crypto.createHash('sha256').update(stringToSign).digest('hex');
}

function safeJsonParse(text) {
  if (!text || typeof text !== 'string') return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function mapHotelbedsHttpError(status, responseText) {
  const parsed = safeJsonParse(responseText);
  const rawMsg = parsed?.error?.message || '';
  if (status === 401 || status === 403) {
    return 'Hotel supplier authentication error';
  }
  if (status === 429) {
    return 'Too many requests to hotel supplier. Please retry shortly.';
  }
  if (status >= 500) {
    return 'Hotel supplier service temporarily unavailable';
  }
  if (rawMsg) {
    if (rawMsg === 'Insufficient allotment') {
      return 'This room is no longer available. Please search again.';
    }
    if (rawMsg.includes('Price has changed') || rawMsg.includes('price difference')) {
      return 'Room price has changed. Please search again for updated pricing.';
    }
    return rawMsg;
  }
  return responseText || `Hotelbeds API error (${status})`;
}

/**
 * Confirm booking with Hotelbeds
 * @param {Object} bookingRequest - Hotelbeds booking request payload
 * @returns {Promise<Object>} - Booking confirmation result
 */
async function confirmBookingWithHotelbeds(bookingRequest) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 65000);
  try {
    const apiKey = process.env.HOTELBEDS_API_KEY || HOTELBEDS_API_KEY;
    const secret = process.env.HOTELBEDS_SECRET || HOTELBEDS_SECRET;
    if (!apiKey || !secret) {
      return {
        success: false,
        statusCode: 503,
        error: 'Hotelbeds credentials not configured'
      };
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const signature = generateHotelbedsSignature(apiKey, secret, timestamp);

    console.log('📞 [HOTELBEDS] Calling POST /bookings API...');
    console.log('📦 [HOTELBEDS] Request:', JSON.stringify(bookingRequest, null, 2));

    // Hotelbeds requirement: sourceMarket must ONLY be in availability requests, NOT in booking requests
    delete bookingRequest.sourceMarket;
    if (bookingRequest.source?.sourceMarket) {
      delete bookingRequest.source.sourceMarket;
    }

    // Add source marker for distribution management (Hotelbeds recommendation)
    if (!bookingRequest.source) {
      bookingRequest.source = {
        channel: 'B2C',
        device: 'WEB',
        deviceInfo: 'TeleTrip Web Application'
      };
    }
    // Add clientReference fallback if missing
    if (!bookingRequest.clientReference) {
      bookingRequest.clientReference = `TELI_${Date.now()}`;
    }

    // Ensure Hotelbeds compliant pax distribution: auto-align paxes with rateKey requirements
    if (Array.isArray(bookingRequest.rooms)) {
      bookingRequest.rooms = bookingRequest.rooms.map(room => {
        let paxes = Array.isArray(room.paxes) ? [...room.paxes] : [];
        const match = room.rateKey ? room.rateKey.match(/\|\|(\d+)~(\d+)~(\d+)(?:\|([^|]*))?\|/) : null;

        if (match) {
          const expAdults = parseInt(match[2], 10) || 1;
          const expChildren = parseInt(match[3], 10) || 0;
          const expChildAges = match[4] ? match[4].split(',').map(a => parseInt(a, 10)).filter(a => !isNaN(a)) : [];

          let adults = paxes.filter(p => p.type === 'AD');
          let children = paxes.filter(p => p.type === 'CH');

          // Exactly match adults count
          if (adults.length > expAdults) {
            adults = adults.slice(0, expAdults);
          } else {
            while (adults.length < expAdults) {
              const idx = adults.length;
              adults.push({
                roomId: 1,
                type: 'AD',
                name: idx === 0 ? (bookingRequest.holder?.name || 'Guest') : 'Guest',
                surname: idx === 0 ? (bookingRequest.holder?.surname || 'Adult') : `Surname${idx + 1}`
              });
            }
          }

          // Exactly match children count
          if (children.length > expChildren) {
            children = children.slice(0, expChildren);
          } else {
            while (children.length < expChildren) {
              const idx = children.length;
              const age = expChildAges[idx] !== undefined ? expChildAges[idx] : 5;
              children.push({
                roomId: 1,
                type: 'CH',
                age: age,
                name: 'Child',
                surname: `Guest${idx + 1}`
              });
            }
          }

          paxes = [...adults, ...children];
        }

        // Ensure all paxes have roomId: 1 for Hotelbeds room item schema
        paxes.forEach(p => { p.roomId = 1; });

        return {
          ...room,
          paxes
        };
      });
    }

    const baseUrl = process.env.HOTELBEDS_BASE_URL || HOTELBEDS_BASE_URL;
    const url = `${baseUrl}/hotel-api/1.0/bookings`;
    const headers = {
      'Content-Type': 'application/json',
      'Api-key': apiKey,
      'X-Signature': signature,
      'Accept': 'application/json',
      'Accept-Encoding': 'gzip'
    };

    const agent = getMTLSAgent();
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(bookingRequest),
      timeout: 65000,
      signal: controller.signal,
      ...(agent && { agent })
    });

    const responseText = await response.text();
    console.log('📥 [HOTELBEDS] Response status:', response.status);
    console.log('📥 [HOTELBEDS] Response body:', responseText);

    const parsedBody = safeJsonParse(responseText);

    // Log for certification
    addLog({
      step: 'Booking',
      request: {
        method: 'POST',
        url,
        headers: { 'Content-Type': 'application/json', 'Api-key': apiKey, 'X-Signature': signature, 'Accept': 'application/json', 'Accept-Encoding': 'gzip' },
        body: bookingRequest
      },
      response: {
        status: response.status,
        body: parsedBody || responseText
      }
    });

    if (!response.ok) {
      console.error('❌ [HOTELBEDS] Booking failed:', response.status, responseText);
      const errorMessage = mapHotelbedsHttpError(response.status, responseText);
      return {
        success: false,
        statusCode: (response.status === 401 || response.status === 403 || response.status >= 500) ? 502 : response.status,
        error: errorMessage,
        rawError: responseText
      };
    }

    if (!parsedBody) {
      return {
        success: false,
        statusCode: 502,
        error: 'Invalid response received from hotel supplier',
        rawError: responseText
      };
    }

    const hotelbedsResponse = parsedBody;
    const bookingReference = hotelbedsResponse.booking?.reference;

    console.log('✅ [HOTELBEDS] Booking confirmed successfully!');
    console.log('📋 [HOTELBEDS] Reference:', bookingReference);
    console.log('📋 [HOTELBEDS] Status:', hotelbedsResponse.booking?.status);

    return {
      success: true,
      hotelbedsReference: bookingReference,
      hotelbedsData: hotelbedsResponse,
      booking: hotelbedsResponse.booking
    };

  } catch (error) {
    console.error('❌ [HOTELBEDS] Exception:', error.message);
    const isTimeout = error.name === 'AbortError' || error.type === 'request-timeout';
    return {
      success: false,
      statusCode: isTimeout ? 504 : 502,
      error: isTimeout ? 'Hotel supplier request timed out. Please try again.' : error.message
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Cancel booking with Hotelbeds
 * @param {String} bookingReference - Hotelbeds booking reference
 * @param {String} cancellationFlag - CANCELLATION or SIMULATION
 * @returns {Promise<Object>} - Cancellation result
 */
async function cancelBookingWithHotelbeds(bookingReference, cancellationFlag = 'CANCELLATION') {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);
  try {
    const apiKey = process.env.HOTELBEDS_API_KEY || HOTELBEDS_API_KEY;
    const secret = process.env.HOTELBEDS_SECRET || HOTELBEDS_SECRET;
    if (!apiKey || !secret) {
      return {
        success: false,
        statusCode: 503,
        error: 'Hotelbeds credentials not configured'
      };
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const signature = generateHotelbedsSignature(apiKey, secret, timestamp);

    console.log('🚫 [HOTELBEDS] Cancelling booking:', bookingReference);

    const baseUrl = process.env.HOTELBEDS_BASE_URL || HOTELBEDS_BASE_URL;
    const url = `${baseUrl}/hotel-api/1.0/bookings/${bookingReference}?cancellationFlag=${cancellationFlag}`;
    const headers = {
      'Api-key': apiKey,
      'X-Signature': signature,
      'Accept': 'application/json',
      'Accept-Encoding': 'gzip'
    };

    const agent = getMTLSAgent();
    const response = await fetch(url, {
      method: 'DELETE',
      headers,
      timeout: 30000,
      signal: controller.signal,
      ...(agent && { agent })
    });

    const responseText = await response.text();
    const parsedBody = safeJsonParse(responseText);

    // Log for certification
    addLog({
      step: 'Cancellation',
      request: {
        method: 'DELETE',
        url,
        headers: { 'Api-key': apiKey, 'X-Signature': signature, 'Accept': 'application/json', 'Accept-Encoding': 'gzip' }
      },
      response: {
        status: response.status,
        body: parsedBody || responseText || null
      }
    });

    if (!response.ok) {
      console.error('❌ [HOTELBEDS] Cancellation failed:', response.status, responseText);
      return {
        success: false,
        statusCode: (response.status === 401 || response.status === 403 || response.status >= 500) ? 502 : response.status,
        error: mapHotelbedsHttpError(response.status, responseText)
      };
    }

    if (!parsedBody) {
      return {
        success: false,
        statusCode: 502,
        error: 'Invalid response received from hotel supplier'
      };
    }

    const cancellationResponse = parsedBody;
    console.log('✅ [HOTELBEDS] Booking cancelled:', cancellationResponse.booking?.cancellationReference);

    const cancellationFee = parseFloat(cancellationResponse.booking?.cancellationAmount || cancellationResponse.booking?.totalNet || 0);

    return {
      success: true,
      cancellationReference: cancellationResponse.booking?.cancellationReference,
      cancellationFee,
      cancellationCost: cancellationFee,
      refundAmount: cancellationResponse.booking?.totalNet || 0,
      cancellationData: cancellationResponse
    };

  } catch (error) {
    console.error('❌ [HOTELBEDS] Cancellation exception:', error.message);
    const isTimeout = error.name === 'AbortError' || error.type === 'request-timeout';
    return {
      success: false,
      statusCode: isTimeout ? 504 : 502,
      error: isTimeout ? 'Hotel supplier request timed out. Please try again.' : error.message
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Get booking details from Hotelbeds
 * @param {String} bookingReference - Hotelbeds booking reference
 * @returns {Promise<Object>} - Booking details
 */
async function getBookingDetails(bookingReference) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);
  try {
    const apiKey = process.env.HOTELBEDS_API_KEY || HOTELBEDS_API_KEY;
    const secret = process.env.HOTELBEDS_SECRET || HOTELBEDS_SECRET;
    if (!apiKey || !secret) {
      return {
        success: false,
        statusCode: 503,
        error: 'Hotelbeds credentials not configured'
      };
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const signature = generateHotelbedsSignature(apiKey, secret, timestamp);

    const baseUrl = process.env.HOTELBEDS_BASE_URL || HOTELBEDS_BASE_URL;
    const agent = getMTLSAgent();
    const response = await fetch(
      `${baseUrl}/hotel-api/1.0/bookings/${bookingReference}`,
      {
        method: 'GET',
        headers: {
          'Api-key': apiKey,
          'X-Signature': signature,
          'Accept': 'application/json',
          'Accept-Encoding': 'gzip'
        },
        timeout: 30000,
        signal: controller.signal,
        ...(agent && { agent })
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      return {
        success: false,
        statusCode: (response.status === 401 || response.status === 403 || response.status >= 500) ? 502 : response.status,
        error: mapHotelbedsHttpError(response.status, errorText)
      };
    }

    const text = await response.text();
    const bookingData = safeJsonParse(text);
    if (!bookingData) {
      return {
        success: false,
        statusCode: 502,
        error: 'Invalid response received from hotel supplier'
      };
    }
    return {
      success: true,
      booking: bookingData.booking
    };

  } catch (error) {
    const isTimeout = error.name === 'AbortError' || error.type === 'request-timeout';
    return {
      success: false,
      statusCode: isTimeout ? 504 : 502,
      error: isTimeout ? 'Hotel supplier request timed out. Please try again.' : error.message
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

module.exports = {
  confirmBookingWithHotelbeds,
  cancelBookingWithHotelbeds,
  getBookingDetails
};
