/**
 * Hotelbeds HCN (Hotel Confirmation Number) Polling Service
 * Automatically fetches hotel confirmation numbers for confirmed bookings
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
  console.warn('[HCN] ⚠️ HOTELBEDS_API_KEY or HOTELBEDS_SECRET is not configured in process.env!');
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
 * Fetch booking details from Hotelbeds to get HCN
 * @param {string} bookingReference - Hotelbeds booking reference
 */
async function fetchBookingDetail(bookingReference) {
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
      throw new Error(`Hotelbeds API error ${response.status}: ${errorText}`);
    }

    const responseText = await response.text();
    const data = safeJsonParse(responseText);
    if (!data) {
      const err = new Error('Invalid response received from hotel supplier');
      err.statusCode = 502;
      throw err;
    }
    return data.booking;
  } catch (error) {
    console.error(`[HCN] Failed to fetch booking detail for ${bookingReference}:`, error.message);
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Poll HCN for all confirmed bookings that don't have one yet
 * @param {Object} options
 * @param {number} options.maxAgeDays - Only poll bookings newer than this many days
 * @param {number} options.batchSize - Max bookings to poll per run
 */
async function pollHCNForBookings({ maxAgeDays = 30, batchSize = 50 } = {}) {
  const results = {
    ranAt: new Date(),
    processed: 0,
    updated: 0,
    failed: 0,
    alreadyHaveHCN: 0,
    details: []
  };

  // Find confirmed bookings without HCN
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - maxAgeDays);

  const bookings = await bookingModel.find({
    status: { $in: ['confirmed', 'completed'] },
    bookingType: 'hotel',
    createdAt: { $gte: cutoffDate },
    $or: [
      { 'hotelBooking.confirmationNumber': { $exists: false } },
      { 'hotelBooking.confirmationNumber': null },
      { 'hotelBooking.confirmationNumber': '' }
    ]
  })
  .select('bookingReference hotelBooking.confirmationNumber hotelBooking.hotelName')
  .limit(batchSize)
  .lean();

  console.log(`[HCN] Found ${bookings.length} bookings to poll for HCN`);

  for (const booking of bookings) {
    const hbRef = booking.hotelBooking?.confirmationNumber || booking.bookingReference;
    if (!hbRef) continue;

    results.processed++;

    try {
      const hbBooking = await fetchBookingDetail(hbRef);
      
      if (!hbBooking) {
        results.details.push({
          reference: hbRef,
          status: 'not_found',
          message: 'Booking not found in Hotelbeds'
        });
        results.failed++;
        continue;
      }

      // Extract HCN from Hotelbeds response
      // HCN can be in hotel.supplierReference or hotel.confirmationNumber
      const hotelData = hbBooking.hotel || {};
      const hcn = hotelData.supplierReference || hotelData.confirmationNumber || null;
      
      if (hcn) {
        // Update local booking with HCN (stored in hotelBooking.confirmationNumber per schema)
        await bookingModel.findByIdAndUpdate(booking._id, {
          'hotelBooking.confirmationNumber': hcn,
          'backup.hotelbedsBookingData': hbBooking
        });

        results.updated++;
        results.details.push({
          reference: hbRef,
          status: 'updated',
          hcn: hcn,
          hotelName: hotelData.name
        });
        console.log(`[HCN] Updated booking ${hbRef} with HCN: ${hcn}`);
      } else {
        results.alreadyHaveHCN++;
        results.details.push({
          reference: hbRef,
          status: 'pending',
          message: 'HCN not yet available from hotel'
        });
      }
    } catch (error) {
      results.failed++;
      results.details.push({
        reference: hbRef,
        status: 'error',
        message: error.message
      });
    }
  }

  return results;
}

/**
 * Get HCN status summary for admin dashboard
 */
async function getHCNStatusSummary() {
  const total = await bookingModel.countDocuments({
    status: { $in: ['confirmed', 'completed'] },
    bookingType: 'hotel'
  });

  const withHCN = await bookingModel.countDocuments({
    status: { $in: ['confirmed', 'completed'] },
    bookingType: 'hotel',
    'hotelBooking.confirmationNumber': { $exists: true, $ne: null, $ne: '' }
  });

  const withoutHCN = await bookingModel.countDocuments({
    status: { $in: ['confirmed', 'completed'] },
    bookingType: 'hotel',
    $or: [
      { 'hotelBooking.confirmationNumber': { $exists: false } },
      { 'hotelBooking.confirmationNumber': null },
      { 'hotelBooking.confirmationNumber': '' }
    ]
  });

  return {
    total,
    withHCN,
    withoutHCN,
    percentage: total > 0 ? Math.round((withHCN / total) * 100) : 0
  };
}

module.exports = {
  pollHCNForBookings,
  fetchBookingDetail,
  getHCNStatusSummary
};
