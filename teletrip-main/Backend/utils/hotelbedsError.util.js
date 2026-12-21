function safeJsonParse(text) {
  if (!text || typeof text !== 'string') return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Shared Hotelbeds / HBX Group HTTP error mapper.
 * Returns { statusCode, message, code } with user-friendly messages and proper HTTP statuses.
 */
function mapHotelbedsError(status, responseText, fallbackMsg = 'Hotel supplier request failed') {
  const parsed = safeJsonParse(responseText);
  const rawCode = String(parsed?.error?.code || '').toUpperCase();
  const rawMsg = String(parsed?.error?.message || '').trim();

  if (status === 401 || status === 403) {
    return { statusCode: 502, code: rawCode || 'AUTH_ERROR', message: 'Hotel supplier authentication error' };
  }
  if (status === 429 || rawCode === 'QUOTA_EXCEEDED') {
    return { statusCode: 429, code: rawCode || 'RATE_LIMITED', message: 'Too many requests to hotel supplier. Please retry shortly.' };
  }
  if (status >= 500 || rawCode === 'SYSTEM_ERROR') {
    return { statusCode: 502, code: rawCode || 'SUPPLIER_ERROR', message: 'Hotel supplier service temporarily unavailable' };
  }

  // Known Hotelbeds domain error codes / messages
  if (rawCode === 'BOOKING_NOT_FOUND' || /booking not found|reference.*not found/i.test(rawMsg)) {
    return { statusCode: 404, code: 'BOOKING_NOT_FOUND', message: 'Booking reference was not found in Hotelbeds.' };
  }
  if (rawCode === 'ALREADY_CANCELLED' || /already cancel/i.test(rawMsg)) {
    return { statusCode: 409, code: 'ALREADY_CANCELLED', message: 'This booking is already cancelled in Hotelbeds.' };
  }
  if (rawCode === 'STOP_SALES' || rawMsg === 'Insufficient allotment' || /insufficient allotment/i.test(rawMsg)) {
    return { statusCode: 409, code: rawCode || 'NO_ALLOTMENT', message: 'This room is no longer available. Please search again.' };
  }
  if (/price has changed|price difference|please do not retry/i.test(rawMsg)) {
    return { statusCode: 409, code: rawCode || 'PRICE_CHANGED', message: 'Room price or availability has changed. Please search again.' };
  }

  if (rawMsg) {
    return {
      statusCode: [400, 404, 409, 422].includes(status) ? status : (status || 400),
      code: rawCode || null,
      message: rawMsg
    };
  }

  return {
    statusCode: status || 502,
    code: rawCode || null,
    message: fallbackMsg
  };
}

module.exports = {
  safeJsonParse,
  mapHotelbedsError
};
