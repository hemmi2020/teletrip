/**
 * Hotelbeds Booking Reconciliation Service
 * Compares local bookings with Hotelbeds to detect mismatches
 */

const crypto = require('crypto');
const fetch = require('node-fetch');
const bookingModel = require('../models/booking.model');
const { getMTLSAgent } = require('../config/mtls.config');

function getHotelbedsCredentials() {
  const apiKey = process.env.HOTELBEDS_API_KEY;
  const secret = process.env.HOTELBEDS_SECRET;
  if (!apiKey || !secret) {
    throw new Error('Hotelbeds credentials not configured');
  }
  return { apiKey, secret };
}

function getHotelbedsBaseUrl() {
  const env = (process.env.HOTELBEDS_ENV || 'test').toLowerCase();
  return process.env.HOTELBEDS_BASE_URL || (
    env === 'live' ? 'https://api-mtls.hotelbeds.com' : 'https://api-mtls.test.hotelbeds.com'
  );
}

if (!process.env.HOTELBEDS_API_KEY || !process.env.HOTELBEDS_SECRET) {
  console.warn('[Reconciliation] ⚠️ HOTELBEDS_API_KEY or HOTELBEDS_SECRET is not configured in process.env!');
}

function safeJsonParse(text) {
  if (!text || typeof text !== 'string') return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function generateSignature(apiKey, secret, timestamp) {
  return crypto.createHash('sha256').update(apiKey + secret + timestamp).digest('hex');
}

/**
 * Fetch bookings from Hotelbeds for a date range
 * @param {Object} options
 * @param {string} options.startDate - ISO start date
 * @param {string} options.endDate - ISO end date
 * @param {string} options.filterType - CHECKIN, CREATION, MODIFICATION
 * @param {number} options.from - pagination start
 * @param {number} options.to - pagination end
 */
async function fetchHotelbedsBookings({ startDate, endDate, filterType = 'CHECKIN', from = 1, to = 100 } = {}) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);
  try {
    const { apiKey, secret } = getHotelbedsCredentials();
    const baseUrl = getHotelbedsBaseUrl();
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = generateSignature(apiKey, secret, timestamp);

    const params = new URLSearchParams();
    params.append('from', from);
    params.append('to', to);
    params.append('filterType', filterType);
    if (startDate) params.append('start', startDate);
    if (endDate) params.append('end', endDate);

    const agent = getMTLSAgent();
    const response = await fetch(`${baseUrl}/hotel-api/1.0/bookings?${params}`, {
      method: 'GET',
      headers: {
        'Api-key': apiKey,
        'X-Signature': signature,
        'Accept': 'application/json',
        'Accept-Encoding': 'gzip'
      },
      signal: controller.signal,
      ...(agent && { agent })
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Hotelbeds API error ${response.status}: ${errorText}`);
    }

    const responseText = await response.text();
    const data = safeJsonParse(responseText);
    if (!data) {
      const err = new Error('Invalid response received from hotel supplier');
      err.statusCode = 502;
      throw err;
    }
    const rawBookings = data.bookings;
    const normalizedBookings = Array.isArray(rawBookings)
      ? rawBookings
      : (Array.isArray(rawBookings?.bookings) ? rawBookings.bookings : []);
    const normalizedTotal = typeof rawBookings?.total === 'number'
      ? rawBookings.total
      : (typeof data.total === 'number' ? data.total : normalizedBookings.length);
    return {
      bookings: normalizedBookings,
      total: normalizedTotal
    };
  } catch (error) {
    console.error('[Reconciliation] Failed to fetch Hotelbeds bookings:', error.message);
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Run reconciliation between local bookings and Hotelbeds
 * @param {Object} options
 * @param {Date} options.startDate
 * @param {Date} options.endDate
 * @param {string} options.filterType
 */
async function runReconciliation({ startDate, endDate, filterType = 'CHECKIN' } = {}) {
  const results = {
    ranAt: new Date(),
    period: { startDate, endDate },
    matched: [],
    missingLocally: [],      // In Hotelbeds but not in our DB
    missingInHotelbeds: [],  // In our DB but not in Hotelbeds
    statusMismatches: [],
    apiError: null,
    summary: {
      totalHotelbedsBookings: 0,
      totalLocalBookings: 0,
      matchedCount: 0,
      missingLocallyCount: 0,
      missingInHotelbedsCount: 0,
      statusMismatchCount: 0
    }
  };

  // Format dates for Hotelbeds API (YYYY-MM-DD)
  const formatDate = (d) => d ? d.toISOString().split('T')[0] : undefined;

  // 1. Fetch from Hotelbeds (with error handling)
  let hbBookings = [];
  try {
    const hbData = await fetchHotelbedsBookings({
      startDate: formatDate(startDate),
      endDate: formatDate(endDate),
      filterType,
      from: 1,
      to: 1000
    });
    hbBookings = hbData.bookings;
    results.summary.totalHotelbedsBookings = hbData.total;
  } catch (error) {
    console.error('[Reconciliation] Hotelbeds API call failed:', error.message);
    results.apiError = {
      message: error.message,
      note: 'Local bookings were still fetched for comparison. Hotelbeds API may be unavailable or credentials invalid.'
    };
    // Continue with local bookings only - don't crash the entire request
  }

  // Build map by reference
  const hbMap = new Map();
  for (const hb of hbBookings) {
    hbMap.set(hb.reference, hb);
  }

  // 2. Fetch local bookings for the same period
  const localQuery = {
    status: { $in: ['confirmed', 'completed', 'pending'] },
    bookingType: 'hotel'
  };
  if (startDate || endDate) {
    localQuery['hotelBooking.checkIn'] = {};
    if (startDate) localQuery['hotelBooking.checkIn'].$gte = startDate;
    if (endDate) localQuery['hotelBooking.checkIn'].$lte = endDate;
  }

  const localBookings = await bookingModel.find(localQuery)
    .select('bookingReference status hotelBooking.confirmationNumber hotelBooking.hotelName hotelBooking.checkIn pricing.currency pricing.totalAmount createdAt')
    .lean();

  results.summary.totalLocalBookings = localBookings.length;

  // Build local map by Hotelbeds reference
  const localMap = new Map();
  for (const lb of localBookings) {
    const hbRef = lb.hotelBooking?.confirmationNumber || lb.bookingReference;
    localMap.set(hbRef, lb);
  }

  // 3. Compare
  // 3a. Check Hotelbeds bookings against local
  for (const hb of hbBookings) {
    const local = localMap.get(hb.reference);
    if (!local) {
      results.missingLocally.push({
        hotelbedsReference: hb.reference,
        hotelName: hb.hotel?.name,
        checkIn: hb.hotel?.checkIn,
        status: hb.status,
        clientReference: hb.clientReference,
        totalNet: hb.totalNet,
        currency: hb.currency
      });
    } else {
      // Check status mismatch
      const localStatus = local.status === 'confirmed' || local.status === 'completed' ? 'CONFIRMED' : local.status.toUpperCase();
      const hbStatus = hb.status;
      if (localStatus !== hbStatus && hbStatus !== 'CONFIRMED') {
        results.statusMismatches.push({
          hotelbedsReference: hb.reference,
          hotelName: hb.hotel?.name,
          localStatus: local.status,
          hotelbedsStatus: hbStatus,
          checkIn: hb.hotel?.checkIn
        });
      }
      results.matched.push({
        hotelbedsReference: hb.reference,
        localReference: local.bookingReference,
        hotelName: hb.hotel?.name,
        status: hbStatus,
        checkIn: hb.hotel?.checkIn
      });
    }
  }

  // 3b. Check local bookings against Hotelbeds
  for (const lb of localBookings) {
    const hbRef = lb.hotelBooking?.confirmationNumber || lb.bookingReference;
    if (!hbMap.has(hbRef)) {
      results.missingInHotelbeds.push({
        localReference: lb.bookingReference,
        hotelName: lb.hotelBooking?.hotelName,
        checkIn: lb.hotelBooking?.checkIn,
        status: lb.status,
        totalAmount: lb.pricing?.totalAmount,
        currency: lb.pricing?.currency,
        createdAt: lb.createdAt
      });
    }
  }

  results.summary.matchedCount = results.matched.length;
  results.summary.missingLocallyCount = results.missingLocally.length;
  results.summary.missingInHotelbedsCount = results.missingInHotelbeds.length;
  results.summary.statusMismatchCount = results.statusMismatches.length;

  return results;
}

/**
 * Fetch individual booking details from Hotelbeds by reference
 * (Hotelbeds Certification Recommended: Booking Detail Request)
 * @param {string} bookingReference - Hotelbeds booking reference
 */
async function fetchHotelbedsBookingDetail(bookingReference) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);
  try {
    const { apiKey, secret } = getHotelbedsCredentials();
    const baseUrl = getHotelbedsBaseUrl();
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = generateSignature(apiKey, secret, timestamp);

    const agent = getMTLSAgent();
    const response = await fetch(`${baseUrl}/hotel-api/1.0/bookings/${bookingReference}`, {
      method: 'GET',
      headers: {
        'Api-key': apiKey,
        'X-Signature': signature,
        'Accept': 'application/json',
        'Accept-Encoding': 'gzip'
      },
      signal: controller.signal,
      ...(agent && { agent })
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Hotelbeds Booking Detail error ${response.status}: ${errorText}`);
    }

    const responseText = await response.text();
    const data = safeJsonParse(responseText);
    if (!data) {
      const err = new Error('Invalid response received from hotel supplier');
      err.statusCode = 502;
      throw err;
    }
    return data.booking || null;
  } catch (error) {
    console.error(`[Reconciliation] Failed to fetch Hotelbeds booking detail for ${bookingReference}:`, error.message);
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

module.exports = {
  runReconciliation,
  fetchHotelbedsBookings,
  fetchHotelbedsBookingDetail
};
