const { CircuitBreaker } = require('../middlewares/errorHandler.middleware');

const hotelbedsBreaker = new CircuitBreaker({
  failureThreshold: 6,
  resetTimeout: 30000,
  monitoringPeriod: 120000
});

/**
 * Execute an outbound Hotelbeds supplier call behind the shared circuit breaker.
 * Only 5xx/network/timeout errors increment failure counts (4xx errors pass through).
 */
async function withHotelbedsBreaker(operation, context = 'hotelbeds') {
  if (hotelbedsBreaker.state === 'OPEN') {
    const now = Date.now();
    if (now - hotelbedsBreaker.lastFailureTime <= hotelbedsBreaker.resetTimeout) {
      const err = new Error('Hotel supplier is temporarily busy. Please try again in a few moments.');
      err.code = 'CIRCUIT_BREAKER_OPEN';
      err.status = 503;
      throw err;
    }
    hotelbedsBreaker.state = 'HALF_OPEN';
  }

  try {
    const result = await operation();
    if (hotelbedsBreaker.state === 'HALF_OPEN') {
      hotelbedsBreaker.state = 'CLOSED';
      hotelbedsBreaker.failures = 0;
    }
    return result;
  } catch (err) {
    const status = err?.response?.status;
    const isClientError = typeof status === 'number' && status >= 400 && status < 500;
    if (!isClientError) {
      hotelbedsBreaker.failures += 1;
      hotelbedsBreaker.lastFailureTime = Date.now();
      if (hotelbedsBreaker.failures >= hotelbedsBreaker.failureThreshold) {
        hotelbedsBreaker.state = 'OPEN';
      }
    }
    throw err;
  }
}

module.exports = { hotelbedsBreaker, withHotelbedsBreaker };
