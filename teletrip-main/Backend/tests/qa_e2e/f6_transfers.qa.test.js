const request = require('supertest');
const {
  app,
  rel,
  models,
  mockAxiosInstance,
  createUserJwt,
  authedHeaders,
  resetSandboxState,
} = require('./_helpers/sandbox');

const transfersService = require(rel('services/hotelbedsTransfersService'));

describe('F6 — Transfers API Flows, Error Handling, Auth & IDOR', () => {
  beforeEach(() => {
    resetSandboxState();
  });

  // ==========================================================================
  // Tier 1: Functional & Partition Coverage (5 cases)
  // ==========================================================================
  describe('Tier 1 — Functional & Partition Coverage', () => {
    test('F6-T1-01: POST /api/transfers/search maps HBX Transfers API response and request URL', async () => {
      mockAxiosInstance.get.mockResolvedValueOnce({
        data: {
          search: { language: 'en', from: { code: 'DXB', type: 'IATA' }, to: { code: '1234', type: 'ATLAS' } },
          services: [
            {
              id: 1,
              rateKey: 'TRF_RK_001',
              direction: 'ARRIVAL',
              transferType: 'PRIVATE',
              vehicle: { name: 'Standard Sedan', code: 'CR' },
              category: { name: 'Standard', code: 'STND' },
              price: { totalAmount: 55.25, currencyId: 'EUR' },
              minPaxCapacity: 1,
              maxPaxCapacity: 3,
              content: { images: [{ url: 'https://cdn.example/sedan.jpg' }] },
            },
          ],
        },
      });

      const res = await request(app)
        .post('/api/transfers/search')
        .set(authedHeaders())
        .send({
          fromType: 'IATA',
          fromCode: 'DXB',
          toType: 'ATLAS',
          toCode: '1234',
          outbound: '2026-12-01T10:00:00',
          adults: 2,
          children: 0,
          infants: 0,
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.count).toBe(1);
      expect(res.body.data.transfers[0]).toMatchObject({
        rateKey: 'TRF_RK_001',
        vehicle: 'Standard Sedan',
        vehicleCode: 'CR',
        price: { amount: 55.25, currency: 'EUR' },
      });
      expect(mockAxiosInstance.get).toHaveBeenCalledWith(
        '/availability/en/from/IATA/DXB/to/ATLAS/1234/2026-12-01T10:00:00/2/0/0'
      );
    });

    test('F6-T1-02: GET /api/transfers/:code/details returns structured details when searchId is provided', async () => {
      const res = await request(app)
        .get('/api/transfers/CR/details?searchId=SRCH_123')
        .set(authedHeaders());

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toMatchObject({
        code: 'CR',
        vehicle: expect.objectContaining({ code: 'CR' }),
        services: expect.any(Array),
      });
    });

    test('F6-T1-03: POST /api/transfers/availability validates rateKey and returns availability status', async () => {
      const res = await request(app)
        .post('/api/transfers/availability')
        .set(authedHeaders())
        .send({
          rateKey: 'TRF_RK_001',
          transfers: [{ rateKey: 'TRF_RK_001' }],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.available).toBe(true);
    });

    test('F6-T1-04: POST /api/transfers/bookings creates user-scoped transfer booking for authenticated user', async () => {
      const { user, token } = createUserJwt();

      const res = await request(app)
        .post('/api/transfers/bookings')
        .set(authedHeaders({ token }))
        .send({
          holder: {
            name: 'Ali',
            surname: 'Khan',
            email: 'ali@test.com',
            phone: '+923001234567',
          },
          transfers: [
            {
              rateKey: 'TRF_RK_001',
              vehicle: 'Standard Car',
              transferDetails: [{ date: '2026-12-01', time: '10:00' }],
            },
          ],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.bookingReference).toBeTruthy();
      expect(models.Booking.create).toHaveBeenCalledWith(
        expect.objectContaining({
          user: user._id,
          bookingType: 'transfer',
        })
      );
    });

    test('F6-T1-05: GET /api/transfers/bookings lists only caller bookings and DELETE cancels own booking', async () => {
      const { user: userA, token: tokenA } = createUserJwt({ email: 'a@trf.test' });
      const { user: userB } = createUserJwt({ email: 'b@trf.test' });

      await models.Booking.create({
        bookingReference: 'TRF-OWN-1',
        user: userA._id,
        bookingType: 'transfer',
        status: 'confirmed',
        canCancel: true,
        pricing: { totalAmount: 45.5, currency: 'EUR' },
      });
      await models.Booking.create({
        bookingReference: 'TRF-OTHER-2',
        user: userB._id,
        bookingType: 'transfer',
        status: 'confirmed',
        canCancel: true,
        pricing: { totalAmount: 85.0, currency: 'EUR' },
      });

      const listRes = await request(app)
        .get('/api/transfers/bookings')
        .set(authedHeaders({ token: tokenA }));

      expect(listRes.status).toBe(200);
      expect(listRes.body.success).toBe(true);
      expect(listRes.body.data.bookings).toHaveLength(1);
      expect(listRes.body.data.bookings[0].bookingReference).toBe('TRF-OWN-1');

      const cancelRes = await request(app)
        .delete('/api/transfers/bookings/TRF-OWN-1')
        .set(authedHeaders({ token: tokenA }))
        .send({ reason: 'Plans changed' });

      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.success).toBe(true);
      expect(cancelRes.body.data.cancelled).toBe(true);
    });
  });

  // ==========================================================================
  // Tier 2: Boundary, Error, Auth & IDOR Coverage (6 cases)
  // ==========================================================================
  describe('Tier 2 — Boundary, Error, Auth & IDOR Coverage', () => {
    test('F6-T2-01: Unauthenticated requests to transfer booking endpoints are rejected with 401', async () => {
      const createRes = await request(app)
        .post('/api/transfers/bookings')
        .set(authedHeaders())
        .send({
          holder: { name: 'Ali', surname: 'Khan', email: 'ali@test.com', phone: '+923001234567' },
          transfers: [{ rateKey: 'RK', transferDetails: [{ date: '2026-12-01', time: '10:00' }] }],
        });
      expect(createRes.status).toBe(401);

      const listRes = await request(app).get('/api/transfers/bookings').set(authedHeaders());
      expect(listRes.status).toBe(401);

      const getRes = await request(app).get('/api/transfers/bookings/TRF-1').set(authedHeaders());
      expect(getRes.status).toBe(401);

      const delRes = await request(app).delete('/api/transfers/bookings/TRF-1').set(authedHeaders());
      expect(delRes.status).toBe(401);
    });

    test('F6-T2-02: Invalid transfer search, details, availability, and booking payloads return 400', async () => {
      const badSearch = await request(app)
        .post('/api/transfers/search')
        .set(authedHeaders())
        .send({ fromType: 'INVALID', fromCode: 'DXB', toType: 'ATLAS', toCode: '1' });
      expect(badSearch.status).toBe(400);

      const noSearchId = await request(app)
        .get('/api/transfers/CR/details')
        .set(authedHeaders());
      expect(noSearchId.status).toBe(400);

      const badAvail = await request(app)
        .post('/api/transfers/availability')
        .set(authedHeaders())
        .send({ transfers: [] });
      expect(badAvail.status).toBe(400);

      const { token } = createUserJwt();
      const badBooking = await request(app)
        .post('/api/transfers/bookings')
        .set(authedHeaders({ token }))
        .send({
          holder: { name: 'Ali', surname: 'Khan', email: 'not-an-email', phone: '+923001234567' },
          transfers: [{ rateKey: 'RK', transferDetails: [{ date: '2026-12-01' }] }],
        });
      expect(badBooking.status).toBe(400);
    });

    test('F6-T2-03: Upstream HBX Transfers 401 error propagates and empty services returns 0 instead of mock data [APP_BUG_PENDING_M1/M2]', async () => {
      mockAxiosInstance.get.mockRejectedValueOnce(
        Object.assign(new Error('Unauthorized'), {
          response: { status: 401, data: { error: { message: 'Invalid signature' } } },
        })
      );

      const errRes = await request(app)
        .post('/api/transfers/search')
        .set(authedHeaders())
        .send({
          fromType: 'IATA',
          fromCode: 'DXB',
          toType: 'ATLAS',
          toCode: '1234',
          outbound: '2026-12-01T10:00:00',
          adults: 2,
        });

      // [APP_BUG_PENDING_M1/M2]: hotelbedsTransfersService.searchTransfers catches error and returns 200 with getMockTransfers()
      expect([401, 502]).toContain(errRes.status);
      expect(errRes.body.success).toBe(false);

      mockAxiosInstance.get.mockResolvedValueOnce({ data: { search: {}, services: [] } });
      const emptyRes = await request(app)
        .post('/api/transfers/search')
        .set(authedHeaders())
        .send({
          fromType: 'IATA',
          fromCode: 'DXB',
          toType: 'ATLAS',
          toCode: '1234',
          outbound: '2026-12-01T10:00:00',
          adults: 2,
        });

      expect(emptyRes.status).toBe(200);
      expect(emptyRes.body.count).toBe(0);
      expect(emptyRes.body.data.transfers).toEqual([]);
    });

    test('F6-T2-04: GET /api/transfers/bookings/:reference blocks IDOR access to another user booking [APP_BUG_PENDING_M1/M2]', async () => {
      const { user: userA } = createUserJwt({ email: 'owner@trf.test' });
      const { token: tokenB } = createUserJwt({ email: 'attacker@trf.test' });

      await models.Booking.create({
        bookingReference: 'TRF-SECRET-99',
        user: userA._id,
        bookingType: 'transfer',
        status: 'confirmed',
      });

      const idorRes = await request(app)
        .get('/api/transfers/bookings/TRF-SECRET-99')
        .set(authedHeaders({ token: tokenB }));

      // [APP_BUG_PENDING_M1/M2]: transfersService.getBookingDetails queries Booking.findOne({ bookingReference }) without user filter
      expect([403, 404]).toContain(idorRes.status);
      expect(idorRes.body.success).toBe(false);
    });

    test('F6-T2-05: HotelbedsTransfersService uses live transfer-api baseURL when HOTELBEDS_ENV=live [APP_BUG_PENDING_M1/M2]', () => {
      process.env.HOTELBEDS_ENV = 'live';
      const LiveTransfersService = transfersService.constructor;
      const liveInst = new LiveTransfersService();

      // [APP_BUG_PENDING_M1/M2]: hotelbedsTransfersService.js:8 hardcodes api.test.hotelbeds.com
      expect(liveInst.baseURL).toBe('https://api.hotelbeds.com/transfer-api/1.0');
    });

    test('F6-T2-06: Missing TRANSFERS_API_KEY and HOTELBEDS_API_KEY returns 503 Service Unavailable', async () => {
      const prevTrf = process.env.TRANSFERS_API_KEY;
      const prevHbx = process.env.HOTELBEDS_API_KEY;
      delete process.env.TRANSFERS_API_KEY;
      delete process.env.HOTELBEDS_API_KEY;

      try {
        const res = await request(app)
          .post('/api/transfers/search')
          .set(authedHeaders())
          .send({
            fromType: 'IATA',
            fromCode: 'DXB',
            toType: 'ATLAS',
            toCode: '1234',
            outbound: '2026-12-01T10:00:00',
            adults: 1,
          });
        expect(res.status).toBe(503);
        expect(res.body.success).toBe(false);
      } finally {
        process.env.TRANSFERS_API_KEY = prevTrf;
        process.env.HOTELBEDS_API_KEY = prevHbx;
      }
    });
  });
});
