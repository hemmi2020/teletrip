const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const mongoose = require('mongoose');
const {
  app,
  rel,
  models,
  nodeFetchMock,
  makeFetchResponse,
  createUserJwt,
  createAdminJwt,
  createSiteAccessToken,
  authedHeaders,
  nextTestIp,
  resetSandboxState,
  setTestHblRsaKeys,
} = require('./_helpers/sandbox');

const sanitizeHtml = require(rel('utils/htmlSanitizer.util'));
const { paymentFallbackHandler } = require(rel('middlewares/errorHandler.middleware'));

describe('F9 — R2 Backend Security Audit Probes', () => {
  let googleRsaPair;
  let googlePublicJwk;

  beforeAll(() => {
    googleRsaPair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    googlePublicJwk = googleRsaPair.publicKey.export({ format: 'jwk' });
  });

  beforeEach(() => {
    resetSandboxState();
  });

  function signGoogleIdToken(claims = {}, kid = 'qa-google-kid') {
    return jwt.sign(
      {
        sub: 'google-sub-qa-1',
        email: 'oauthuser@example.com',
        email_verified: true,
        name: 'OAuth User',
        ...claims,
      },
      googleRsaPair.privateKey,
      {
        algorithm: 'RS256',
        keyid: kid,
        audience: process.env.GOOGLE_CLIENT_ID,
        issuer: 'https://accounts.google.com',
        expiresIn: '10m',
      }
    );
  }

  // ==========================================================================
  // Tier 1: Core Security Controls (6 cases)
  // ==========================================================================
  describe('Tier 1 — Core Security Controls', () => {
    test('F9-T1-01: siteAccessGuard blocks missing token (403), rejects wrong passcode (401), and issues signed token', async () => {
      const blocked = await request(app)
        .get('/api/hotels/details/123')
        .set('X-Forwarded-For', nextTestIp());
      expect(blocked.status).toBe(403);
      expect(blocked.body.code).toBe('SITE_ACCESS_REQUIRED');

      const wrongPass = await request(app)
        .post('/api/site-access/verify')
        .set('X-Forwarded-For', nextTestIp())
        .send({ passcode: 'wrong-pass' });
      expect(wrongPass.status).toBe(401);

      const goodPass = await request(app)
        .post('/api/site-access/verify')
        .set('X-Forwarded-For', nextTestIp())
        .send({ passcode: 'qa-passcode-99' });
      expect(goodPass.status).toBe(200);
      expect(goodPass.body.token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
      const setCookies = goodPass.headers['set-cookie'] || [];
      expect(setCookies.some((c) => c.startsWith('telitrip_site_access='))).toBe(true);

      nodeFetchMock.mockResolvedValueOnce(makeFetchResponse(200, { hotel: { code: 123, name: 'Test' } }));
      const unlocked = await request(app)
        .get('/api/hotels/details/123')
        .set('X-Forwarded-For', nextTestIp())
        .set('x-site-access-token', goodPass.body.token);
      expect(unlocked.status).toBe(200);
    });

    test('F9-T1-02: CORS rejects disallowed origins and allows configured localhost + CORS_ORIGINS', async () => {
      const evilRes = await request(app)
        .get('/health')
        .set('Origin', 'https://evil.example')
        .set('X-Forwarded-For', nextTestIp());
      expect(evilRes.headers['access-control-allow-origin']).toBeUndefined();

      const localRes = await request(app)
        .get('/health')
        .set('Origin', 'http://localhost:5173')
        .set('X-Forwarded-For', nextTestIp());
      expect(localRes.headers['access-control-allow-origin']).toBe('http://localhost:5173');
      expect(localRes.headers['access-control-allow-credentials']).toBe('true');

      const envOriginRes = await request(app)
        .get('/health')
        .set('Origin', 'https://app.telitrip.test')
        .set('X-Forwarded-For', nextTestIp());
      expect(envOriginRes.headers['access-control-allow-origin']).toBe('https://app.telitrip.test');
    });

    test('F9-T1-03: NoSQL injection operators ($gt/$ne) on /users/login are sanitized and rejected with 400', async () => {
      const res = await request(app)
        .post('/users/login')
        .set(authedHeaders())
        .send({
          email: { $gt: '' },
          password: { $ne: '' },
        });

      expect(res.status).toBe(400);
      expect(models.User.findOne).not.toHaveBeenCalled();
    });

    test('F9-T1-04: htmlSanitizer strips script tags, event handlers, and javascript: URIs idempotently', () => {
      const dirty = '<script>alert(1)</script><img src=x onerror=alert(2)><a href="javascript:alert(3)">x</a><p style="color:red">ok</p>';
      const clean = sanitizeHtml(dirty);

      expect(clean.toLowerCase()).not.toContain('<script');
      expect(clean.toLowerCase()).not.toContain('onerror');
      expect(clean.toLowerCase()).not.toContain('javascript:');
      expect(clean).toContain('<p style="color:red">ok</p>');
      expect(sanitizeHtml(clean)).toBe(clean);
    });

    test('F9-T1-05: authLimiter rate-limits /users/login after 10 attempts per IP while isolating other IPs', async () => {
      const attackerIp = nextTestIp();
      const cleanIp = nextTestIp();
      const gateToken = createSiteAccessToken();

      for (let i = 0; i < 10; i++) {
        const res = await request(app)
          .post('/users/login')
          .set({ 'X-Forwarded-For': attackerIp, 'x-site-access-token': gateToken })
          .send({ email: 'nobody@test.com', password: 'wrongpassword' });
        expect(res.status).toBe(401);
      }

      const blockedRes = await request(app)
        .post('/users/login')
        .set({ 'X-Forwarded-For': attackerIp, 'x-site-access-token': gateToken })
        .send({ email: 'nobody@test.com', password: 'wrongpassword' });
      expect(blockedRes.status).toBe(429);

      const otherIpRes = await request(app)
        .post('/users/login')
        .set({ 'X-Forwarded-For': cleanIp, 'x-site-access-token': gateToken })
        .send({ email: 'nobody@test.com', password: 'wrongpassword' });
      expect(otherIpRes.status).toBe(401);
    });

    test('F9-T1-06: Payment endpoints enforce auth (401) and booking/payment ownership IDOR (403/404)', async () => {
      setTestHblRsaKeys(true);
      const { user: userA, token: tokenA } = createUserJwt({ email: 'usera@pay.test' });
      const { user: userB } = createUserJwt({ email: 'userb@pay.test' });

      const bookingB = await models.Booking.create({
        user: userB._id,
        pricing: { totalAmount: 25000, currency: 'PKR' },
      });
      await models.Payment.create({
        paymentId: 'PAY_OWNER_B_1',
        userId: userB._id,
        bookingId: bookingB._id,
        amount: 25000,
        status: 'completed',
      });

      const validInitPayload = {
        bookingId: bookingB._id,
        amount: 25000,
        userData: {
          firstName: 'Ali',
          lastName: 'Khan',
          email: 'ali@test.com',
          phone: '+923001234567',
          address: '123 Clifton Road',
          city: 'Karachi',
          state: 'SD',
          country: 'PK',
        },
        bookingData: {
          items: [{ name: 'Room 1', quantity: 1, price: 25000 }],
        },
      };

      const unauthInit = await request(app)
        .post('/api/payments/hblpay/initiate')
        .set(authedHeaders())
        .send(validInitPayload);
      expect(unauthInit.status).toBe(401);

      const idorInit = await request(app)
        .post('/api/payments/hblpay/initiate')
        .set(authedHeaders({ token: tokenA }))
        .send(validInitPayload);
      expect(idorInit.status).toBe(403);

      const idorPayment = await request(app)
        .get('/api/payments/PAY_OWNER_B_1')
        .set(authedHeaders({ token: tokenA }));
      expect(idorPayment.status).toBe(404);
    });
  });

  // ==========================================================================
  // Tier 2: Adversarial R2 Probes (7 cases)
  // ==========================================================================
  describe('Tier 2 — Adversarial R2 Probes', () => {
    test('F9-T2-01: Google OAuth rejects forged payload without verified RS256 idToken and blocks admin auto-link', async () => {
      createAdminJwt({ email: 'admin-oauth@telitrip.com' });

      const forgedRes = await request(app)
        .post('/users/google-auth')
        .set(authedHeaders())
        .send({
          email: 'admin-oauth@telitrip.com',
          googleId: 'attacker-controlled-id',
          name: 'Evil',
        });
      expect([400, 401]).toContain(forgedRes.status);
      expect(forgedRes.body.token).toBeUndefined();

      nodeFetchMock.mockResolvedValue({
        ok: true,
        headers: { get: () => 'public, max-age=3600' },
        json: async () => ({
          keys: [{ ...googlePublicJwk, kid: 'qa-google-kid', alg: 'RS256', use: 'sig', kty: 'RSA' }],
        }),
      });

      const adminToken = signGoogleIdToken({ email: 'admin-oauth@telitrip.com' });
      const adminLinkRes = await request(app)
        .post('/users/google-auth')
        .set(authedHeaders())
        .send({ credential: adminToken });
      expect(adminLinkRes.status).toBe(403);

      const userToken = signGoogleIdToken({ email: 'fresh-oauth@example.com' });
      const userLoginRes = await request(app)
        .post('/users/google-auth')
        .set(authedHeaders())
        .send({ credential: userToken });
      expect(userLoginRes.status).toBe(200);
      expect(userLoginRes.body.token).toBeTruthy();
    });

    test('F9-T2-02: siteAccessGuard rejects forged preview_/fallback_ tokens & hardcoded passcodes, and whitelists payment callbacks', async () => {
      const fakePreview = 'preview_' + Buffer.from(JSON.stringify({ p: 'telitrip2026', exp: Date.now() + 60000 })).toString('base64');
      const fakeFallback = 'fallback_' + Buffer.from(JSON.stringify({ p: 'teletrip2026', exp: Date.now() + 60000 })).toString('base64');

      const resPreview = await request(app)
        .get('/api/hotels/details/123')
        .set('X-Forwarded-For', nextTestIp())
        .set('x-site-access-token', fakePreview);
      expect(resPreview.status).toBe(403);
      expect(resPreview.body.code).toBe('SITE_ACCESS_REQUIRED');

      const resFallback = await request(app)
        .get('/api/hotels/details/123')
        .set('X-Forwarded-For', nextTestIp())
        .set('x-site-access-token', fakeFallback);
      expect(resFallback.status).toBe(403);

      const hardcodedPass = await request(app)
        .post('/api/site-access/verify')
        .set('X-Forwarded-For', nextTestIp())
        .send({ passcode: 'telitrip2026' });
      expect(hardcodedPass.status).toBe(401);

      const successCb = await request(app)
        .get('/api/payments/success')
        .set('X-Forwarded-For', nextTestIp());
      expect(successCb.status).not.toBe(403);
      expect(successCb.status).toBe(302);

      const cancelCb = await request(app)
        .get('/api/payments/cancel')
        .set('X-Forwarded-For', nextTestIp());
      expect(cancelCb.status).not.toBe(403);
      expect(cancelCb.status).toBe(302);
    });

    test('F9-T2-03: Rate limiters enforce 429 on /api/site-access/verify, /api/geocode, and /users/forgot-password', async () => {
      const ipGate = nextTestIp();
      let gate429 = false;
      for (let i = 0; i < 15; i++) {
        const res = await request(app)
          .post('/api/site-access/verify')
          .set('X-Forwarded-For', ipGate)
          .send({ passcode: 'wrong' });
        if (res.status === 429) {
          gate429 = true;
          break;
        }
      }
      expect(gate429).toBe(true);

      const ipGeo = nextTestIp();
      const gateToken = createSiteAccessToken();
      nodeFetchMock.mockResolvedValue(makeFetchResponse(200, { results: [] }));
      let geo429 = false;
      for (let i = 0; i < 12; i++) {
        const res = await request(app)
          .get('/api/geocode?q=Dubai')
          .set({ 'X-Forwarded-For': ipGeo, 'x-site-access-token': gateToken });
        if (res.status === 429) {
          geo429 = true;
          break;
        }
      }
      expect(geo429).toBe(true);

      const ipForgot = nextTestIp();
      let forgot429 = false;
      for (let i = 0; i < 12; i++) {
        const res = await request(app)
          .post('/users/forgot-password')
          .set({ 'X-Forwarded-For': ipForgot, 'x-site-access-token': gateToken })
          .send({ email: 'a@b.com' });
        if (res.status === 429) {
          forgot429 = true;
          break;
        }
      }
      expect(forgot429).toBe(true);
    });

    test('F9-T2-04: paymentFallbackHandler rejects reflected XSS sessionId payloads with 400 and no unescaped script', () => {
      for (const payload of ["';alert(1);//", '<script>alert(1)</script>']) {
        const req = { query: { sessionId: payload } };
        const res = {
          statusCode: 200,
          body: '',
          status(code) {
            this.statusCode = code;
            return this;
          },
          send(html) {
            this.body = html;
            return this;
          },
        };
        paymentFallbackHandler(req, res, jest.fn());
        expect(res.statusCode).toBe(400);
        expect(res.body).not.toContain(payload);
        expect(res.body).not.toContain('alert(1)');
      }
    });

    test('F9-T2-05: Payment amount tampering is blocked across HBLPay initiate, Booking PUT, and Pay-on-Site [APP_BUG_PENDING_M1/M2]', async () => {
      setTestHblRsaKeys(true);
      const { user, token } = createUserJwt();

      const booking = await models.Booking.create({
        user: user._id,
        status: 'pending',
        pricing: { basePrice: 50000, totalAmount: 50000, currency: 'PKR' },
      });

      nodeFetchMock.mockResolvedValueOnce(
        makeFetchResponse(200, { IsSuccess: true, Data: { SESSION_ID: 'SESS_TAMPER_1' } })
      );
      const hblRes = await request(app)
        .post('/api/payments/hblpay/initiate')
        .set(authedHeaders({ token }))
        .send({
          bookingId: booking._id,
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
          bookingData: { items: [{ name: 'Hotel', quantity: 1, price: 1 }] },
        });
      expect(hblRes.status).toBe(200);
      expect(hblRes.body.data.amount).toBe(50000);

      const putRes = await request(app)
        .put(`/api/bookings/${booking._id}`)
        .set(authedHeaders({ token }))
        .send({ totalAmount: 1, hotelName: 'Safe Rename' });
      expect(putRes.status).toBe(200);
      const storedBooking = await models.Booking.findById(booking._id);
      expect(storedBooking.pricing.totalAmount).toBe(50000);

      const posRes = await request(app)
        .post('/api/payments/pay-on-site')
        .set(authedHeaders({ token }))
        .send({
          bookingId: booking._id,
          amount: 1,
          userData: {
            firstName: 'Ali',
            lastName: 'Khan',
            email: 'ali@test.com',
            phone: '+923001234567',
          },
          bookingData: { items: [{ name: 'Hotel', quantity: 1, price: 1 }] },
        });

      // [APP_BUG_PENDING_M1/M2]: createPayOnSiteBooking still falls back to client amount: 1 when quoteId/rateKey omitted
      const posAmount = posRes.body?.data?.amount;
      expect(posRes.status === 400 || posAmount === 50000).toBe(true);
    });

    test('F9-T2-06: Webhook requires valid HMAC signature and user self-refund is rejected (403) [APP_BUG_PENDING_M1/M2]', async () => {
      const { user, token: userToken } = createUserJwt();
      await models.Payment.create({
        paymentId: 'PAY_WH_1',
        userId: user._id,
        sessionId: 'SESS_WH_1',
        amount: 20000,
        status: 'pending',
      });
      await models.Payment.create({
        paymentId: 'PAY_REFUND_1',
        userId: user._id,
        amount: 20000,
        status: 'completed',
      });

      const selfRefundRes = await request(app)
        .post('/api/payments/PAY_REFUND_1/refund')
        .set(authedHeaders({ token: userToken }))
        .send({ amount: 20000, reason: 'Self refund attempt' });
      expect(selfRefundRes.status).toBe(403);

      const unsignedWebhook = await request(app)
        .post('/api/payments/webhook')
        .set('X-Forwarded-For', nextTestIp())
        .send({ SESSION_ID: 'SESS_WH_1', PAYMENT_STATUS: 'SUCCESS' });

      // [APP_BUG_PENDING_M1/M2]: payment.controller.js:1551 handleWebhook performs zero HMAC verification
      expect(unsignedWebhook.status).toBe(401);
    });

    test('F9-T2-07: Unpaid booking bypasses & unauthenticated HBL debug routes are blocked [APP_BUG_PENDING_M1/M2]', async () => {
      const { token: userToken } = createUserJwt();

      // 1. /api/hotels/book requires admin (403 for user)
      const hotelBookRes = await request(app)
        .post('/api/hotels/book')
        .set(authedHeaders({ token: userToken }))
        .send({ holder: { name: 'Ali', surname: 'Khan' }, rooms: [{ rateKey: 'RK_UNPAID' }] });
      expect(hotelBookRes.status).toBe(403);

      // 2. /api/bookings/create?direct=true stays pending (no HBX booking call)
      const directCreateRes = await request(app)
        .post('/api/bookings/create?direct=true')
        .set(authedHeaders({ token: userToken }))
        .send({
          hotelName: 'Direct Hotel',
          roomName: 'Standard',
          location: 'Dubai',
          checkIn: '2026-12-10',
          checkOut: '2026-12-12',
          guests: 2,
          totalAmount: 15000,
          rateKey: 'RK_DIRECT',
          directConfirm: true,
        });
      expect(directCreateRes.status).toBe(201);
      expect(directCreateRes.body.data.booking.status).toBe('pending');

      // 3. HBL debug endpoints require admin auth
      const diagUnauth = await request(app).get('/api/payments/diagnose-hbl').set(authedHeaders());
      expect(diagUnauth.status).toBe(401);
      const diagUser = await request(app).get('/api/payments/diagnose-hbl').set(authedHeaders({ token: userToken }));
      expect(diagUser.status).toBe(403);
      const unencUser = await request(app).post('/api/payments/test-unencrypted').set(authedHeaders({ token: userToken })).send({});
      expect(unencUser.status).toBe(403);

      // 4. Pay-on-site confirmImmediately: true MUST NOT trigger unpaid HBX /bookings call
      nodeFetchMock.mockClear();
      await request(app)
        .post('/api/payments/pay-on-site')
        .set(authedHeaders({ token: userToken }))
        .send({
          bookingId: 'BK_POS_BYPASS',
          amount: 15000,
          confirmImmediately: true,
          userData: { firstName: 'Ali', lastName: 'Khan', email: 'ali@test.com', phone: '+923001234567' },
          bookingData: {
            items: [{ name: 'Hotel', quantity: 1, price: 15000 }],
            hotelbedsBookingRequest: {
              holder: { name: 'Ali', surname: 'Khan' },
              rooms: [{ rateKey: 'RK_BYPASS', paxes: [{ roomId: 1, type: 'AD', name: 'Ali', surname: 'Khan' }] }],
            },
          },
        });

      const hbxBookingCalls = nodeFetchMock.mock.calls.filter(([u]) =>
        String(u).includes('/hotel-api/1.0/bookings')
      );
      // [APP_BUG_PENDING_M1/M2]: createPayOnSiteBooking confirms immediately with HBX when isTestEnv || confirmImmediately === true
      expect(hbxBookingCalls).toHaveLength(0);
    });
  });
});
