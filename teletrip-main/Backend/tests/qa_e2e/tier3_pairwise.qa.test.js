const request = require('supertest');
const crypto = require('crypto');
const {
  app,
  rel,
  models,
  nodeFetchMock,
  mockAxiosInstance,
  PricingEngine,
  makeFetchResponse,
  defaultOpenCageResponse,
  createUserJwt,
  createAdminJwt,
  createSiteAccessToken,
  authedHeaders,
  nextTestIp,
  resetSandboxState,
  setTestHblRsaKeys,
} = require('./_helpers/sandbox');

const certificationLogger = require(rel('services/certificationLogger'));

describe('Tier 3 — Pairwise Cross-Feature Interactions', () => {
  beforeEach(() => {
    resetSandboxState();
  });

  test('T3-01 (F8 + F4 + F1): Admin MarkupRule CRUD invalidates cache and recalculates Hotel Search & CheckRate PKR', async () => {
    const { token: adminToken } = createAdminJwt();

    const createRule = await request(app)
      .post('/api/markups')
      .set(authedHeaders({ token: adminToken }))
      .send({
        name: 'Dubai 15%',
        ruleType: 'destination',
        targetDestination: 'Dubai',
        calculationType: 'percentage',
        markupValue: 15,
        priority: 10,
      });
    expect(createRule.status).toBe(201);
    const ruleId = createRule.body.data._id;

    nodeFetchMock.mockImplementation(async (url) => {
      if (String(url).includes('/hotel-api/1.0/hotels')) {
        return makeFetchResponse(200, {
          hotels: {
            total: 1,
            hotels: [
              {
                code: 1001,
                name: 'Dubai Pairwise Hotel',
                currency: 'AED',
                destinationName: 'Dubai',
                rooms: [{ code: 'STD', rates: [{ rateKey: 'RK_T3_1', net: '100.00', sellingRate: '120.00' }] }],
              },
            ],
          },
        });
      }
      return makeFetchResponse(200, { hotels: [] });
    });

    const searchRes = await request(app)
      .post('/api/hotels/search')
      .set(authedHeaders())
      .send({
        stay: { checkIn: '2026-12-10', checkOut: '2026-12-12' },
        occupancies: [{ rooms: 1, adults: 2 }],
        destination: { code: 'DXB', name: 'Dubai' },
      });
    expect(searchRes.status).toBe(200);
    const hotel = searchRes.body.data.hotels.hotels[0];
    const expected15 = PricingEngine.calculatePkrPrice(100, { calculationType: 'percentage', markupValue: 15 }, 75.39, 1, 1.02).totalPkr;
    expect(hotel.minRatePkr).toBe(expected15);
    expect(hotel.rooms[0].rates[0].net).toBeUndefined();
    expect(hotel.rooms[0].rates[0].sellingRate).toBeUndefined();

    // Update markup to 25% -> cache invalidated immediately -> CheckRate uses 25%
    const updateRule = await request(app)
      .put(`/api/markups/${ruleId}`)
      .set(authedHeaders({ token: adminToken }))
      .send({ markupValue: 25 });
    expect(updateRule.status).toBe(200);

    nodeFetchMock.mockResolvedValueOnce(
      makeFetchResponse(200, {
        hotel: {
          code: 1001,
          name: 'Dubai Pairwise Hotel',
          currency: 'AED',
          destinationName: 'Dubai',
          rooms: [{ code: 'STD', rates: [{ rateKey: 'RK_T3_1', net: '100.00' }] }],
        },
      })
    );

    const checkRes = await request(app)
      .post('/api/hotels/checkrate')
      .set(authedHeaders())
      .send({ destination: { name: 'Dubai' }, rooms: [{ rateKey: 'RK_T3_1' }] });
    expect(checkRes.status).toBe(200);
    const expected25 = PricingEngine.calculatePkrPrice(100, { calculationType: 'percentage', markupValue: 25 }, 75.39, 1, 1.02).totalPkr;
    expect(checkRes.body.quote.totalPkr).toBe(expected25);
  });

  test('T3-02 (F8 + F4 + F9): Coupon validation + PricingEngine Quote + HBLPay initiation rejects tampered client amount', async () => {
    setTestHblRsaKeys(true);
    const { user, token: userToken } = createUserJwt();

    await models.Coupon.create({
      code: 'SAVE20',
      discountType: 'percentage',
      discountValue: 20,
      maxDiscountAmount: 4000,
      minBookingAmount: 10000,
      isActive: true,
      validFrom: new Date('2024-01-01'),
      validUntil: new Date('2028-01-01'),
    });

    const quote = await models.Quote.create({
      quoteId: 'QT_PAIRWISE_1',
      rateKey: 'RK_COUPON',
      totalPkr: 25000,
      baseFarePkr: 19500,
      taxesAndFeesPkr: 5500,
      displayCurrency: 'PKR',
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    });

    const booking = await models.Booking.create({
      user: user._id,
      status: 'pending',
      pricing: { basePrice: 25000, totalAmount: 25000, currency: 'PKR' },
    });

    const couponRes = await request(app)
      .post('/api/coupons/validate')
      .set(authedHeaders({ token: userToken }))
      .send({ code: 'SAVE20', bookingAmount: 25000 });
    expect(couponRes.status).toBe(200);
    expect(couponRes.body.data.finalAmount).toBe(21000);

    nodeFetchMock.mockResolvedValueOnce(
      makeFetchResponse(200, { IsSuccess: true, Data: { SESSION_ID: 'SESS_T3_COUPON' } })
    );

    const payRes = await request(app)
      .post('/api/payments/hblpay/initiate')
      .set(authedHeaders({ token: userToken }))
      .send({
        bookingId: booking._id,
        quoteId: quote.quoteId,
        rateKey: 'RK_COUPON',
        amount: 1,
        userData: {
          firstName: 'Ali',
          lastName: 'Khan',
          email: 'ali@test.com',
          phone: '+923001234567',
          address: '123 Street',
          city: 'Karachi',
          state: 'SD',
          country: 'PK',
        },
        bookingData: { items: [{ name: 'Hotel', quantity: 1, price: 1, rateKey: 'RK_COUPON' }] },
      });

    expect(payRes.status).toBe(200);
    expect(payRes.body.data.amount).toBe(25000);
    const savedPayment = await models.Payment.findOne({ paymentId: payRes.body.data.paymentId });
    expect(savedPayment.amount).toBe(25000);
  });

  test('T3-03 (F9 + F1): SiteAccessGate -> Verify -> CheckRate -> Unpaid /api/hotels/book blocked for user', async () => {
    const blocked = await request(app)
      .post('/api/hotels/checkrate')
      .set('X-Forwarded-For', nextTestIp())
      .send({ rooms: [{ rateKey: 'RK_GATE' }] });
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('SITE_ACCESS_REQUIRED');

    const verifyRes = await request(app)
      .post('/api/site-access/verify')
      .set('X-Forwarded-For', nextTestIp())
      .send({ passcode: 'qa-passcode-99' });
    expect(verifyRes.status).toBe(200);
    const gateToken = verifyRes.body.token;

    nodeFetchMock.mockResolvedValueOnce(
      makeFetchResponse(200, {
        hotel: {
          code: 1002,
          name: 'Gate Hotel',
          currency: 'AED',
          rooms: [{ code: 'STD', rates: [{ rateKey: 'RK_GATE', net: '120.00' }] }],
        },
      })
    );

    const checkRes = await request(app)
      .post('/api/hotels/checkrate')
      .set({ 'X-Forwarded-For': nextTestIp(), 'x-site-access-token': gateToken })
      .send({ rooms: [{ rateKey: 'RK_GATE' }] });
    expect(checkRes.status).toBe(200);
    expect(checkRes.body.quoteId).toMatch(/^QT_/);

    nodeFetchMock.mockClear();
    const { token: userToken } = createUserJwt();
    const bookRes = await request(app)
      .post('/api/hotels/book')
      .set({
        'X-Forwarded-For': nextTestIp(),
        'x-site-access-token': gateToken,
        Authorization: `Bearer ${userToken}`,
      })
      .send({ holder: { name: 'Ali', surname: 'Khan' }, rooms: [{ rateKey: 'RK_GATE' }] });
    expect(bookRes.status).toBe(403);
    expect(nodeFetchMock).not.toHaveBeenCalled();
  });

  test('T3-04 (F7 + F9): Activity detail non-caching of 404, search enrichment, and booking auth [APP_BUG_PENDING_M1/M2]', async () => {
    nodeFetchMock.mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes('opencagedata.com')) return defaultOpenCageResponse('Dubai');
      if (u.includes('/activity-api/3.0/activities') && !u.includes('details')) {
        return makeFetchResponse(200, {
          total: 1,
          activities: [{ code: 'ACT-T3-1', name: 'City Tour', amountsFrom: [{ amount: 50, currency: 'EUR' }] }],
        });
      }
      if (u.includes('/activity-content-api/3.0/activities/en/ACT-T3-1')) {
        return makeFetchResponse(200, { activitiesContent: [{ summary: 'Guided tour' }] });
      }
      return makeFetchResponse(404, {});
    });

    const searchRes = await request(app)
      .post('/api/activities/search')
      .set(authedHeaders())
      .send({ destination: 'Dubai', from: '2026-12-01', to: '2026-12-05', paxes: [{ age: 30 }] });
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.activities[0].summary).toBe('Guided tour');

    // Error non-caching check
    nodeFetchMock.mockResolvedValue(makeFetchResponse(404, 'Not found'));
    const errRes = await request(app)
      .get('/api/activities/detail/ACT-T3-ERR?from=2026-12-01&to=2026-12-05')
      .set(authedHeaders());
    expect(errRes.status).toBe(404);

    nodeFetchMock.mockResolvedValue(
      makeFetchResponse(200, { activity: { code: 'ACT-T3-ERR', name: 'Fixed', modalities: [] } })
    );
    const recoveredRes = await request(app)
      .get('/api/activities/detail/ACT-T3-ERR?from=2026-12-01&to=2026-12-05')
      .set(authedHeaders());
    // [APP_BUG_PENDING_M1/M2]: cacheMiddleware caches 404 responses
    expect(recoveredRes.status).toBe(200);

    // Unauthenticated booking check
    const unauthBook = await request(app)
      .post('/api/activities/booking')
      .set(authedHeaders())
      .send({
        activityCode: 'ACT-T3-1',
        modalityCode: 'MOD-1',
        from: '2026-12-01',
        to: '2026-12-05',
        holder: { name: 'Ali', surname: 'Khan', email: 'ali@test.com', phone: '+923001234567' },
      });
    // [APP_BUG_PENDING_M1/M2]: /api/activities/booking lacks authUser
    expect(unauthBook.status).toBe(401);
  });

  test('T3-05 (F6 + F4 + F9): Transfers error propagation and booking auth/IDOR vs cancellation [APP_BUG_PENDING_M1/M2]', async () => {
    const { token: tokenA } = createUserJwt({ email: 'trfa@test.com' });
    const { token: tokenB } = createUserJwt({ email: 'trfb@test.com' });

    const createRes = await request(app)
      .post('/api/transfers/bookings')
      .set(authedHeaders({ token: tokenA }))
      .send({
        holder: { name: 'Ali', surname: 'Khan', email: 'trfa@test.com', phone: '+923001234567' },
        transfers: [{ rateKey: 'TRF_T3', transferDetails: [{ date: '2026-12-01', time: '10:00' }] }],
      });
    expect(createRes.status).toBe(200);
    const ref = createRes.body.data.bookingReference;

    const listA = await request(app)
      .get('/api/transfers/bookings')
      .set(authedHeaders({ token: tokenA }));
    expect(listA.status).toBe(200);
    expect(listA.body.data.bookings).toHaveLength(1);

    const delA = await request(app)
      .delete(`/api/transfers/bookings/${ref}`)
      .set(authedHeaders({ token: tokenA }))
      .send({ reason: 'Cancel test' });
    expect(delA.status).toBe(200);

    const idorB = await request(app)
      .get(`/api/transfers/bookings/${ref}`)
      .set(authedHeaders({ token: tokenB }));
    // [APP_BUG_PENDING_M1/M2]: getBookingDetails lacks user ownership check
    expect([403, 404]).toContain(idorB.status);
  });

  test('T3-06 (F8 + F9 + F1): Certification log redaction, download RBAC, and authLimiter IP isolation', async () => {
    const { token: userToken } = createUserJwt();
    const { token: adminToken } = createAdminJwt();

    nodeFetchMock.mockResolvedValueOnce(
      makeFetchResponse(200, { hotels: { total: 0, hotels: [] } })
    );
    await request(app)
      .post('/api/hotels/search')
      .set(authedHeaders())
      .send({
        stay: { checkIn: '2026-12-10', checkOut: '2026-12-12' },
        occupancies: [{ rooms: 1, adults: 2 }],
        destination: { code: 'DXB' },
      });

    const unauthDl = await request(app).get('/api/admin/certification-logs/download').set(authedHeaders());
    expect(unauthDl.status).toBe(401);

    const userDl = await request(app)
      .get('/api/admin/certification-logs/download')
      .set(authedHeaders({ token: userToken }));
    expect(userDl.status).toBe(403);

    const adminDl = await request(app)
      .get('/api/admin/certification-logs/download')
      .set(authedHeaders({ token: adminToken }));
    expect(adminDl.status).toBe(200);
    expect(adminDl.text).not.toContain('qa_hb_api_key_secret');
    expect(adminDl.text).not.toContain('qa_hb_secret_value');

    // Exhaust authLimiter on IP_A
    const ipA = nextTestIp();
    const gateToken = createSiteAccessToken();
    for (let i = 0; i < 11; i++) {
      await request(app)
        .post('/users/login')
        .set({ 'X-Forwarded-For': ipA, 'x-site-access-token': gateToken })
        .send({ email: 'x@y.com', password: 'badpassword' });
    }

    // IP_B admin requests remain unaffected
    const adminCheck = await request(app)
      .get('/api/admin/certification-logs')
      .set(authedHeaders({ token: adminToken }));
    expect(adminCheck.status).toBe(200);
  });

  test('T3-07 (F8 + F9): Admin suspension and user passwordChangedAt immediately invalidate issued JWTs', async () => {
    const { user: adminUser, token: adminToken } = createAdminJwt();
    const { user: normalUser, token: userToken } = createUserJwt();

    const okAdmin = await request(app)
      .get('/api/admin/dashboard')
      .set(authedHeaders({ token: adminToken }));
    expect(okAdmin.status).toBe(200);

    // Suspend admin
    adminUser.status = 'suspended';
    const suspendedAdmin = await request(app)
      .get('/api/admin/dashboard')
      .set(authedHeaders({ token: adminToken }));
    expect(suspendedAdmin.status).toBe(403);

    // Move passwordChangedAt after JWT iat
    normalUser.passwordChangedAt = new Date(Date.now() + 5000);
    const staleUser = await request(app)
      .get('/users/profile')
      .set(authedHeaders({ token: userToken }));
    expect(staleUser.status).toBe(401);
  });

  test('T3-08 (F4 + F1): CurrencySettings.manualRates override drives both Hotel Search and /api/currency/convert', async () => {
    const { token: adminToken } = createAdminJwt();

    const putRes = await request(app)
      .put('/api/currency/settings')
      .set(authedHeaders({ token: adminToken }))
      .send({
        manualRates: { EUR: 320 },
        serviceChargePercentage: 2,
        commissionPercentage: 0,
      });
    expect(putRes.status).toBe(200);

    nodeFetchMock.mockImplementation(async (url) => {
      if (String(url).includes('/hotel-api/1.0/hotels')) {
        return makeFetchResponse(200, {
          hotels: {
            total: 1,
            hotels: [
              {
                code: 777,
                name: 'Paris Boutique',
                currency: 'EUR',
                rooms: [{ code: 'STD', rates: [{ rateKey: 'RK_EUR_T3', net: '100.00' }] }],
              },
            ],
          },
        });
      }
      return makeFetchResponse(200, { hotels: [] });
    });

    const searchRes = await request(app)
      .post('/api/hotels/search')
      .set(authedHeaders())
      .send({
        stay: { checkIn: '2026-12-10', checkOut: '2026-12-12' },
        occupancies: [{ rooms: 1, adults: 2 }],
        destination: { code: 'PAR' },
      });
    expect(searchRes.status).toBe(200);

    const convertRes = await request(app)
      .post('/api/currency/convert')
      .send({ amount: 100, currency: 'EUR', applyCommission: false });
    expect(convertRes.status).toBe(200);

    const expectedPkr = Math.ceil(100 * 1.02 * 320 * 1.02); // 33293
    expect(searchRes.body.data.hotels.hotels[0].minRatePkr).toBe(expectedPkr);
    expect(convertRes.body.data.totalPKR).toBe(expectedPkr);
  });
});
