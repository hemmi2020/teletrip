const crypto = require('crypto');
const request = require('supertest');
const {
  app,
  models,
  nodeFetchMock,
  mockAxiosInstance,
  makeFetchResponse,
  defaultOpenCageResponse,
  createUserJwt,
  createAdminJwt,
  authedHeaders,
  nextTestIp,
  resetSandboxState,
  setTestHblRsaKeys,
} = require('./_helpers/sandbox');

describe('Tier 4 — Real-World Backend E2E Scenarios', () => {
  beforeEach(() => {
    resetSandboxState();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('T4-S1: Full Hotel Booking Lifecycle (Gate -> Search -> Content -> CheckRate -> Booking -> HBLPay -> Webhook -> Cert Logs)', async () => {
    setTestHblRsaKeys(true);
    const { user, token: userToken } = createUserJwt({ email: 'traveler@telitrip.test' });
    const { token: adminToken } = createAdminJwt();

    // 1. Unlock Site-Access Preview Gate
    const gateRes = await request(app)
      .post('/api/site-access/verify')
      .set('X-Forwarded-For', nextTestIp())
      .send({ passcode: 'qa-passcode-99' });
    expect(gateRes.status).toBe(200);
    const gateToken = gateRes.body.token;

    // 2. Hotel Search
    nodeFetchMock.mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes('/hotel-api/1.0/hotels')) {
        return makeFetchResponse(200, {
          auditData: { processTime: '95' },
          hotels: {
            total: 1,
            hotels: [
              {
                code: 101,
                name: 'Atlantis QA',
                currency: 'AED',
                destinationName: 'Dubai',
                rooms: [{ code: 'DLX', rates: [{ rateKey: 'RK_S1_101', net: '200.00', sellingRate: '240.00' }] }],
              },
            ],
          },
        });
      }
      if (u.includes('/hotel-content-api/1.0/hotels?')) {
        return makeFetchResponse(200, {
          hotels: [{ code: 101, images: [{ imageTypeCode: 'GEN', path: '10/101.jpg' }], facilities: [{ facilityCode: 20 }] }],
        });
      }
      if (u.includes('/hotel-content-api/1.0/hotels/101/details')) {
        return makeFetchResponse(200, {
          hotel: {
            code: 101,
            name: { content: 'Atlantis QA' },
            facilities: [
              { facilityCode: 20, facilityGroupCode: 60, description: { content: 'WiFi' }, indFee: false },
              { facilityCode: 260, facilityGroupCode: 60, description: { content: 'Spa' }, indFee: true },
            ],
            rooms: [],
            images: [],
          },
        });
      }
      if (u.includes('/hotel-api/1.0/checkrates')) {
        return makeFetchResponse(200, {
          hotel: {
            code: 101,
            name: 'Atlantis QA',
            currency: 'AED',
            checkIn: '2026-12-10',
            checkOut: '2026-12-12',
            rooms: [
              {
                code: 'DLX',
                rates: [
                  {
                    rateKey: 'RK_S1_101',
                    net: '200.00',
                    taxes: { taxes: [{ amount: '30.00', currency: 'AED', included: false, type: 'TOURISM_FEE' }] },
                  },
                ],
              },
            ],
          },
        });
      }
      if (u.includes('testpaymentapi.hbl.com')) {
        return makeFetchResponse(200, { IsSuccess: true, Data: { SESSION_ID: 'SESS_T4_S1' } });
      }
      return makeFetchResponse(404, {});
    });

    const searchRes = await request(app)
      .post('/api/hotels/search')
      .set({ 'X-Forwarded-For': nextTestIp(), 'x-site-access-token': gateToken })
      .send({
        stay: { checkIn: '2026-12-10', checkOut: '2026-12-12' },
        occupancies: [{ rooms: 1, adults: 2 }],
        destination: { code: 'DXB' },
      });
    expect(searchRes.status).toBe(200);
    const hotel = searchRes.body.data.hotels.hotels[0];
    expect(hotel.currency).toBe('PKR');
    expect(hotel.rooms[0].rates[0].net).toBeUndefined();

    // 3. Content Details
    const contentRes = await request(app)
      .get('/api/hotels/content/101')
      .set({ 'X-Forwarded-For': nextTestIp(), 'x-site-access-token': gateToken });
    expect(contentRes.status).toBe(200);
    expect(contentRes.body.data.paidFacilities).toHaveLength(1);
    expect(contentRes.body.data.freeFacilities).toHaveLength(1);

    // 4. CheckRate + Quote
    const checkRes = await request(app)
      .post('/api/hotels/checkrate')
      .set({ 'X-Forwarded-For': nextTestIp(), 'x-site-access-token': gateToken })
      .send({ rooms: [{ rateKey: 'RK_S1_101' }] });
    expect(checkRes.status).toBe(200);
    const { quoteId, quote } = checkRes.body;
    expect(quote.excludedTaxes).toHaveLength(1);

    // 5. Create Pending Booking (server-verified quote)
    const createBookingRes = await request(app)
      .post('/api/bookings/create')
      .set({ 'X-Forwarded-For': nextTestIp(), 'x-site-access-token': gateToken, Authorization: `Bearer ${userToken}` })
      .send({
        hotelName: 'Atlantis QA',
        roomName: 'Deluxe',
        location: 'Dubai',
        checkIn: '2026-12-10',
        checkOut: '2026-12-12',
        guests: 2,
        rateKey: 'RK_S1_101',
        quoteId,
        totalAmount: 1, // tampered client amount ignored in favor of Quote
      });
    expect(createBookingRes.status).toBe(201);
    expect(createBookingRes.body.data.booking.status).toBe('pending');
    expect(createBookingRes.body.data.booking.pricing.totalAmount).toBe(quote.totalPkr);
    const bookingId = createBookingRes.body.data.bookingId;

    // 6. Initiate HBLPay Payment
    const payInitRes = await request(app)
      .post('/api/payments/hblpay/initiate')
      .set({ 'X-Forwarded-For': nextTestIp(), 'x-site-access-token': gateToken, Authorization: `Bearer ${userToken}` })
      .send({
        bookingId,
        quoteId,
        rateKey: 'RK_S1_101',
        userData: {
          firstName: 'Ali',
          lastName: 'Khan',
          email: 'traveler@telitrip.test',
          phone: '+923001234567',
          address: '123 Clifton Road',
          city: 'Karachi',
          state: 'SD',
          country: 'PK',
        },
        bookingData: {
          hotelName: 'Atlantis QA',
          items: [{ name: 'Atlantis QA - Deluxe', quantity: 1, price: quote.totalPkr, rateKey: 'RK_S1_101', quoteId }],
        },
      });
    expect(payInitRes.status).toBe(200);
    expect(payInitRes.body.data.sessionId).toBe('SESS_T4_S1');
    expect(payInitRes.body.data.amount).toBe(quote.totalPkr);

    // 7. Webhook Completion (signed HMAC header)
    const whBody = { SESSION_ID: 'SESS_T4_S1', PAYMENT_STATUS: 'SUCCESS' };
    const sig = crypto.createHmac('sha256', process.env.HBL_WEBHOOK_SECRET).update(JSON.stringify(whBody)).digest('hex');
    const whRes = await request(app)
      .post('/api/payments/webhook')
      .set({ 'X-Forwarded-For': nextTestIp(), 'x-hbl-signature': sig })
      .send(whBody);
    expect(whRes.status).toBe(200);

    const updatedPay = await models.Payment.findOne({ sessionId: 'SESS_T4_S1' });
    expect(updatedPay.status).toBe('completed');

    // 8. Admin Certification Logs Audit Trail (redacted)
    const certRes = await request(app)
      .get('/api/admin/certification-logs')
      .set({ 'X-Forwarded-For': nextTestIp(), 'x-site-access-token': gateToken, Authorization: `Bearer ${adminToken}` });
    expect(certRes.status).toBe(200);
    expect(certRes.body.count).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(certRes.body.logs)).not.toContain('qa_hb_api_key_secret');
  });

  test('T4-S2: Multi-Item Hotel + Transfer + Activity Availability -> Checkout Initiation & Payment Status Isolation', async () => {
    setTestHblRsaKeys(true);
    const { token: userToken } = createUserJwt({ email: 'multi@telitrip.test' });
    const { token: otherToken } = createUserJwt({ email: 'other@telitrip.test' });

    nodeFetchMock.mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes('/hotel-api/1.0/checkrates')) {
        return makeFetchResponse(200, {
          hotel: {
            code: 202,
            name: 'Multi Hotel',
            currency: 'AED',
            rooms: [{ code: 'STD', rates: [{ rateKey: 'RK_MULTI_H', net: '100.00' }] }],
          },
        });
      }
      if (u.includes('opencagedata.com')) return defaultOpenCageResponse('Dubai');
      if (u.includes('/activity-api/3.0/activities/availability')) {
        return makeFetchResponse(200, {
          activities: [
            {
              code: 'ACT-M1',
              name: 'Burj Tour',
              modalities: [
                {
                  code: 'MOD-1',
                  name: 'Standard',
                  operationDates: [{ from: '2026-12-10', sessions: [{ time: '10:00', available: 5, totalAmount: { amount: 60, currency: 'EUR' } }] }],
                },
              ],
            },
          ],
        });
      }
      if (u.includes('testpaymentapi.hbl.com')) {
        return makeFetchResponse(200, { IsSuccess: true, Data: { SESSION_ID: 'SESS_MULTI_1' } });
      }
      return makeFetchResponse(404, {});
    });

    mockAxiosInstance.get.mockResolvedValueOnce({
      data: {
        search: { language: 'en' },
        services: [{ id: 1, rateKey: 'TRF_MULTI_1', vehicle: { name: 'Sedan', code: 'CR' }, price: { totalAmount: 40, currencyId: 'EUR' } }],
      },
    });

    const hotelCheck = await request(app)
      .post('/api/hotels/checkrate')
      .set(authedHeaders())
      .send({ rooms: [{ rateKey: 'RK_MULTI_H' }] });
    expect(hotelCheck.status).toBe(200);
    const hotelQuote = hotelCheck.body.quote;

    const trfSearch = await request(app)
      .post('/api/transfers/search')
      .set(authedHeaders())
      .send({ fromType: 'IATA', fromCode: 'DXB', toType: 'ATLAS', toCode: '202', outbound: '2026-12-10T10:00:00', adults: 2 });
    expect(trfSearch.status).toBe(200);

    const actAvail = await request(app)
      .post('/api/activities/availability')
      .set(authedHeaders())
      .send({ activityCode: 'ACT-M1', modalityCode: 'MOD-1', from: '2026-12-10', to: '2026-12-12', paxes: [{ age: 30 }, { age: 28 }] });
    expect(actAvail.status).toBe(200);
    expect(actAvail.body.data.availability[0].availableModalities[0].availableDates[0].slots[0].pricing.perPerson).toBe(30);

    const trfConv = await request(app).post('/api/currency/convert').send({ amount: 40, currency: 'EUR' });
    const actConv = await request(app).post('/api/currency/convert').send({ amount: 60, currency: 'EUR' });
    const combinedPkr = hotelQuote.totalPkr + Math.ceil(trfConv.body.data.totalPKR) + Math.ceil(actConv.body.data.totalPKR);

    const bookingRes = await request(app)
      .post('/api/bookings/create')
      .set(authedHeaders({ token: userToken }))
      .send({
        hotelName: 'Multi Trip Bundle',
        roomName: 'Standard + Transfer + Activity',
        location: 'Dubai',
        checkIn: '2026-12-10',
        checkOut: '2026-12-12',
        guests: 2,
        rateKey: 'BUNDLE_KEY',
        totalAmount: combinedPkr,
      });
    expect(bookingRes.status).toBe(201);

    const payRes = await request(app)
      .post('/api/payments/hblpay/initiate')
      .set(authedHeaders({ token: userToken }))
      .send({
        bookingId: bookingRes.body.data.bookingId,
        userData: {
          firstName: 'Zara',
          lastName: 'Ahmed',
          email: 'multi@telitrip.test',
          phone: '+923001234567',
          address: '45 Gulberg',
          city: 'Lahore',
          state: 'PB',
          country: 'PK',
        },
        bookingData: {
          items: [
            { name: 'Multi Hotel', quantity: 1, price: hotelQuote.totalPkr, category: 'Hotel' },
            { name: 'Sedan Transfer', quantity: 1, price: trfConv.body.data.totalPKR, category: 'Transfer' },
            { name: 'Burj Tour', quantity: 1, price: actConv.body.data.totalPKR, category: 'Activity' },
          ],
        },
      });
    expect(payRes.status).toBe(200);
    expect(payRes.body.data.amount).toBe(combinedPkr);

    const ownerVerify = await request(app)
      .get(`/api/payments/verify/payment/${payRes.body.data.paymentId}`)
      .set(authedHeaders({ token: userToken }));
    expect(ownerVerify.status).toBe(200);

    const otherVerify = await request(app)
      .get(`/api/payments/verify/payment/${payRes.body.data.paymentId}`)
      .set(authedHeaders({ token: otherToken }));
    expect(otherVerify.status).toBe(404);
  });

  test('T4-S3: CheckRate Sold-Out, Content 429 Retry Recovery, and HBX Price-Change Error Resilience', async () => {
    const { token: adminToken } = createAdminJwt();

    // 1. Sold-out checkrate -> 409 without creating Quote
    nodeFetchMock.mockResolvedValueOnce(
      makeFetchResponse(400, JSON.stringify({ error: { message: 'Insufficient allotment' } }))
    );
    const soldRes = await request(app)
      .post('/api/hotels/checkrate')
      .set(authedHeaders())
      .send({ rooms: [{ rateKey: 'RK_SOLD_S3' }] });
    expect([400, 409]).toContain(soldRes.status);
    expect(models.Quote.create).not.toHaveBeenCalled();

    // 2. Content 429 once -> recovers on retry -> 200
    const origSetTimeout = global.setTimeout;
    jest.spyOn(global, 'setTimeout').mockImplementation((fn, ms, ...args) =>
      origSetTimeout(fn, ms >= 500 ? 0 : ms, ...args)
    );
    nodeFetchMock
      .mockResolvedValueOnce(makeFetchResponse(429, { error: 'Rate limit' }))
      .mockResolvedValueOnce(
        makeFetchResponse(200, {
          hotel: { code: 202, name: { content: 'Recovered Hotel' }, facilities: [], rooms: [], images: [] },
        })
      );

    const contentRes = await request(app)
      .get('/api/hotels/content/202')
      .set(authedHeaders());
    expect(contentRes.status).toBe(200);
    expect(contentRes.body.data.name).toBe('Recovered Hotel');

    // 3. Alternate rate checkrate succeeds, then /hotels/book gets Price has changed -> 409
    nodeFetchMock.mockResolvedValueOnce(
      makeFetchResponse(200, {
        hotel: { code: 202, name: 'Recovered Hotel', currency: 'AED', rooms: [{ code: 'STD', rates: [{ rateKey: 'RK_ALT', net: '110.00' }] }] },
      })
    );
    const altCheck = await request(app)
      .post('/api/hotels/checkrate')
      .set(authedHeaders())
      .send({ rooms: [{ rateKey: 'RK_ALT' }] });
    expect(altCheck.status).toBe(200);

    nodeFetchMock.mockResolvedValueOnce(
      makeFetchResponse(400, JSON.stringify({ error: { message: 'Price has changed' } }))
    );
    const priceChangedBook = await request(app)
      .post('/api/hotels/book')
      .set(authedHeaders({ token: adminToken }))
      .send({ holder: { name: 'Ali', surname: 'Khan' }, rooms: [{ rateKey: 'RK_ALT' }] });
    expect([400, 409]).toContain(priceChangedBook.status);
    expect(priceChangedBook.body.error).toMatch(/price or availability has changed/i);
  });

  test('T4-S4: Admin Operations Lifecycle (Login -> Markups -> Coupons -> Currency -> Bookings/Users -> CSV Exports)', async () => {
    const bcrypt = require('bcryptjs');
    const hashedPassword = await bcrypt.hash('AdminPass123!', 10);
    await models.User.create({
      email: 'opsadmin@telitrip.test',
      password: hashedPassword,
      role: 'admin',
      status: 'active',
      fullname: { firstname: 'Ops', lastname: 'Admin' },
    });

    const loginRes = await request(app)
      .post('/users/login')
      .set(authedHeaders())
      .send({ email: 'opsadmin@telitrip.test', password: 'AdminPass123!' });
    expect(loginRes.status).toBe(200);
    const adminToken = loginRes.body.data.token;

    const markupRes = await request(app)
      .post('/api/markups')
      .set(authedHeaders({ token: adminToken }))
      .send({ name: 'Global 8%', ruleType: 'global', calculationType: 'percentage', markupValue: 8, priority: 1 });
    expect(markupRes.status).toBe(201);

    const couponRes = await request(app)
      .post('/api/coupons')
      .set(authedHeaders({ token: adminToken }))
      .send({ code: 'OPS10', discountType: 'percentage', discountValue: 10, validUntil: '2028-01-01T00:00:00Z' });
    expect(couponRes.status).toBe(201);

    const currRes = await request(app)
      .put('/api/currency/settings')
      .set(authedHeaders({ token: adminToken }))
      .send({ manualRates: { AED: 76.0 }, serviceChargePercentage: 1.5, commissionPercentage: 0 });
    expect(currRes.status).toBe(200);

    const { user: guest } = createUserJwt({ email: 'guest@ops.test', fullname: { firstname: 'Bilal', lastname: 'Raza' } });
    const bk = await models.Booking.create({
      bookingId: 'BK-OPS-1',
      user: guest._id,
      status: 'confirmed',
      hotelBooking: { hotelName: '=SUM(1+1)', hotelAddress: { city: 'Dubai' } },
      pricing: { totalAmount: 42000, currency: 'PKR' },
    });
    await models.Payment.create({
      paymentId: 'PAY-OPS-1',
      userId: guest._id,
      bookingId: bk._id,
      amount: 42000,
      paymentMethod: 'HBLPay',
      status: 'completed',
    });

    const bookingsList = await request(app)
      .get('/api/admin/bookings')
      .set(authedHeaders({ token: adminToken }));
    expect(bookingsList.status).toBe(200);
    expect(bookingsList.body.data.bookings).toHaveLength(1);

    const userDetail = await request(app)
      .get(`/api/admin/users/${guest._id}`)
      .set(authedHeaders({ token: adminToken }));
    expect(userDetail.status).toBe(200);
    expect(userDetail.body.data.stats.totalBookings).toBe(1);

    const exportBookings = await request(app)
      .get('/api/admin/reports/export?type=bookings&format=csv')
      .set(authedHeaders({ token: adminToken }));
    expect(exportBookings.status).toBe(200);
    expect(exportBookings.text).toContain("'=SUM(1+1)");
    expect(exportBookings.text).toContain('PKR 42000');

    const exportPayments = await request(app)
      .get('/api/admin/reports/export?type=payments&format=csv')
      .set(authedHeaders({ token: adminToken }));
    expect(exportPayments.status).toBe(200);
    expect(exportPayments.text).toContain('PKR 42000');
  });

  test('T4-S5: End-to-End R2 Security Penetration Sweep across Express Perimeter [APP_BUG_PENDING_M1/M2]', async () => {
    const { user, token: userToken } = createUserJwt();

    // 1. Site-Access Gate bypasses rejected + payment callbacks whitelisted
    const fakeGate = 'preview_' + Buffer.from(JSON.stringify({ p: 'telitrip2026', exp: Date.now() + 60000 })).toString('base64');
    expect((await request(app).get('/api/hotels/details/1').set('X-Forwarded-For', nextTestIp()).set('x-site-access-token', fakeGate)).status).toBe(403);
    expect((await request(app).get('/api/payments/success').set('X-Forwarded-For', nextTestIp())).status).toBe(302);

    // 2. CORS evil origin rejected
    const corsEvil = await request(app).get('/health').set('Origin', 'https://attacker.evil').set('X-Forwarded-For', nextTestIp());
    expect(corsEvil.headers['access-control-allow-origin']).toBeUndefined();

    // 3. Forged Google OAuth rejected
    const forgedOAuth = await request(app).post('/users/google-auth').set(authedHeaders()).send({ email: 'a@b.com', googleId: '123' });
    expect([400, 401]).toContain(forgedOAuth.status);

    // 4. NoSQLi & ReDoS handled safely
    expect((await request(app).post('/users/login').set(authedHeaders()).send({ email: { $gt: '' }, password: { $ne: '' } })).status).toBe(400);

    // 5. Unauthenticated HBL debug routes & cert logs download blocked
    expect((await request(app).get('/api/payments/diagnose-hbl').set(authedHeaders())).status).toBe(401);
    expect((await request(app).get('/api/admin/certification-logs/download').set(authedHeaders())).status).toBe(401);

    // 6. Self-refund blocked (403)
    await models.Payment.create({ paymentId: 'PAY_SWEEP_1', userId: user._id, sessionId: 'SESS_SWEEP_1', amount: 10000, status: 'completed' });
    expect((await request(app).post('/api/payments/PAY_SWEEP_1/refund').set(authedHeaders({ token: userToken })).send({ amount: 10000, reason: 'Sweep test' })).status).toBe(403);

    // 7. Unsigned webhook MUST be rejected (401) [APP_BUG_PENDING_M1/M2]
    const unsignedWh = await request(app)
      .post('/api/payments/webhook')
      .set('X-Forwarded-For', nextTestIp())
      .send({ SESSION_ID: 'SESS_SWEEP_1', PAYMENT_STATUS: 'SUCCESS' });
    expect(unsignedWh.status).toBe(401);
  });
});
