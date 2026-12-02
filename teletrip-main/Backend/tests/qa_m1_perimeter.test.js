const request = require('supertest');
const harness = require('./helpers/m1TestHarness');

const {
  app,
  models,
  connectToDbMock,
  nodemailerMock,
  loggerMock,
  createChainableQuery,
  resetModelDefaults,
  makeJwt,
  makeSiteAccessToken,
  nextIp
} = harness;

const { isOriginAllowed, getAllowedOrigins } = require('../config/cors.config');
const sanitizeHtml = require('../utils/htmlSanitizer.util');
const { paymentFallbackHandler, globalErrorHandler, validateRequest } = require('../middlewares/errorHandler.middleware');
const Joi = require('joi');

describe('M1 Perimeter: CORS, Rate Limiting, XSS/Sanitizer, Redaction, Design-Lab, TLS & Secrets', () => {
  beforeEach(() => {
    resetModelDefaults();
    process.env.SITE_ACCESS_ENABLED = 'true';
    process.env.SITE_ACCESS_PASSCODE = 'TelitripQaPass2026';
  });

  afterAll(() => {
    expect(connectToDbMock).toHaveBeenCalledTimes(1);
    expect(require('mongoose').connection.readyState).toBe(0);
  });

  describe('M1: CORS & CORS_ORIGINS Allowlist', () => {
    it('allows https://www.telitrip.com and CORS_ORIGINS entries, rejects scheme-less and unknown origins', async () => {
      process.env.CORS_ORIGINS = 'https://staging.telitrip.com, https://partner.telitrip.com/';
      expect(getAllowedOrigins()).toContain('https://staging.telitrip.com');
      expect(getAllowedOrigins()).toContain('https://partner.telitrip.com');
      expect(isOriginAllowed('www.telitrip.com')).toBe(false);
      expect(isOriginAllowed('https://evil.example.com')).toBe(false);

      const goodCors = await request(app)
        .get('/health')
        .set('X-Forwarded-For', nextIp())
        .set('Origin', 'https://www.telitrip.com');
      expect(goodCors.headers['access-control-allow-origin']).toBe('https://www.telitrip.com');

      const badCors = await request(app)
        .get('/health')
        .set('X-Forwarded-For', nextIp())
        .set('Origin', 'https://evil.example.com');
      expect(badCors.status).toBe(200);
      expect(badCors.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('M3: Rate Limiting Across Auth, Site-Access & Geocode', () => {
    it('enforces 429 on POST /api/site-access/verify after 10 attempts per IP', async () => {
      const ip = nextIp();
      for (let i = 0; i < 10; i += 1) {
        const res = await request(app)
          .post('/api/site-access/verify')
          .set('X-Forwarded-For', ip)
          .send({ passcode: 'wrong' });
        expect(res.status).toBe(401);
      }
      const blocked = await request(app)
        .post('/api/site-access/verify')
        .set('X-Forwarded-For', ip)
        .send({ passcode: 'wrong' });
      expect(blocked.status).toBe(429);
    });

    it('enforces 429 on POST /users/google-auth and POST /users/forgot-password after 10 attempts per IP', async () => {
      const googleIp = nextIp();
      for (let i = 0; i < 10; i += 1) {
        const res = await request(app)
          .post('/users/google-auth')
          .set('X-Forwarded-For', googleIp)
          .set('x-site-access-token', makeSiteAccessToken())
          .send({});
        expect(res.status).toBe(400);
      }
      const googleBlocked = await request(app)
        .post('/users/google-auth')
        .set('X-Forwarded-For', googleIp)
        .set('x-site-access-token', makeSiteAccessToken())
        .send({});
      expect(googleBlocked.status).toBe(429);

      const forgotIp = nextIp();
      for (let i = 0; i < 10; i += 1) {
        const res = await request(app)
          .post('/users/forgot-password')
          .set('X-Forwarded-For', forgotIp)
          .set('x-site-access-token', makeSiteAccessToken())
          .send({ email: 'nobody@example.com' });
        expect(res.status).toBe(200);
      }
      const forgotBlocked = await request(app)
        .post('/users/forgot-password')
        .set('X-Forwarded-For', forgotIp)
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ email: 'nobody@example.com' });
      expect(forgotBlocked.status).toBe(429);
    });

    it('enforces 429 on /api/locations/address after 10 requests per minute per IP', async () => {
      const ip = nextIp();
      for (let i = 0; i < 10; i += 1) {
        const res = await request(app)
          .get('/api/locations/address')
          .set('X-Forwarded-For', ip)
          .set('x-site-access-token', makeSiteAccessToken());
        expect(res.status).not.toBe(429);
      }
      const blocked = await request(app)
        .get('/api/locations/address')
        .set('X-Forwarded-For', ip)
        .set('x-site-access-token', makeSiteAccessToken());
      expect(blocked.status).toBe(429);
    });
  });

  describe('H10: Reflected XSS (paymentFallbackHandler) & htmlSanitizer Hardening', () => {
    it('rejects XSS sessionId payloads in paymentFallbackHandler and safely encodes valid sessionIds', () => {
      const makeRes = () => {
        const res = { statusCode: 200, body: '' };
        res.status = (code) => {
          res.statusCode = code;
          return res;
        };
        res.send = (html) => {
          res.body = html;
          return res;
        };
        return res;
      };

      const badRes = makeRes();
      paymentFallbackHandler({ query: { sessionId: "';alert(1);//" } }, badRes, jest.fn());
      expect(badRes.statusCode).toBe(400);
      expect(badRes.body).not.toContain('alert(1)');

      const goodRes = makeRes();
      paymentFallbackHandler({ query: { sessionId: 'HBL_SESSION_123456' } }, goodRes, jest.fn());
      expect(goodRes.statusCode).toBe(200);
      expect(goodRes.body).toContain('HBL_SESSION_123456');
      expect(goodRes.body).toContain('const redirectUrl = "https://testpaymentapi.hbl.com');
    });

    it('sanitizeHtml neutralizes slash/no-space/backtick handlers, nested script, entity obfuscation, vbscript, data:text/html, and css expression', () => {
      expect(sanitizeHtml('<img/onerror=alert(1)>')).not.toMatch(/onerror/i);
      expect(sanitizeHtml('<img src="x"onerror="alert(1)">')).not.toMatch(/onerror/i);
      expect(sanitizeHtml('<img src=x onerror=`alert(1)`>')).not.toMatch(/onerror/i);
      expect(sanitizeHtml('<scr<script>ipt>alert(1)</scr</script>ipt>')).not.toMatch(/<script/i);
      expect(sanitizeHtml('<a href="java&#x09;script:alert(1)">x</a>')).toBe('<a href="">x</a>');
      expect(sanitizeHtml('<a href="vbscript:msgbox(1)">x</a>')).toBe('<a href="">x</a>');
      expect(sanitizeHtml('<iframe srcdoc="<script>alert(1)</script>"></iframe>')).toBe('');
      expect(sanitizeHtml('<img src="data:text/html,<script>alert(1)</script>">')).toBe('<img src="">');
      expect(sanitizeHtml('<div style="width: expression(alert(1))">hi</div>')).toBe('<div style="">hi</div>');
    });
  });

  describe('M8, M9, H11, C9-M1: Body Redaction, Design-Lab Lockdown, SMTP TLS & No Hardcoded HBX Creds', () => {
    it('redacts sensitive fields in globalErrorHandler and validateRequest', () => {
      const schema = Joi.object({ password: Joi.string().min(10).required() });
      const resObj = {
        statusCode: 200,
        status(c) {
          this.statusCode = c;
          return this;
        },
        json(payload) {
          this.payload = payload;
          return this;
        }
      };

      validateRequest(schema)(
        { url: '/test', method: 'POST', body: { password: '123', token: 'secret-tok' } },
        resObj,
        jest.fn()
      );
      expect(resObj.statusCode).toBe(400);
      expect(resObj.payload.errors.errors[0].value).toBe('[REDACTED]');
      const warnMeta = loggerMock.warn.mock.calls[0][1];
      expect(warnMeta.body.password).toBe('[REDACTED]');
      expect(warnMeta.body.token).toBe('[REDACTED]');

      const errResObj = {
        statusCode: 200,
        status(c) {
          this.statusCode = c;
          return this;
        },
        json(payload) {
          this.payload = payload;
          return this;
        }
      };
      globalErrorHandler(
        new Error('boom'),
        { method: 'POST', url: '/x', body: { password: 'p1', cardNumber: '4111', safe: 'ok' }, query: {}, params: {}, headers: {} },
        errResObj,
        jest.fn()
      );
      const errMeta = loggerMock.error.mock.calls[0][2];
      expect(errMeta.body.password).toBe('[REDACTED]');
      expect(errMeta.body.cardNumber).toBe('[REDACTED]');
      expect(errMeta.body.safe).toBe('ok');
    });

    it('Design Lab requires site-access token, admin on GET, auth on POST, and returns 404 in production unless enabled', async () => {
      const noSite = await request(app)
        .get('/api/design-lab/feedback')
        .set('X-Forwarded-For', nextIp());
      expect(noSite.status).toBe(403);

      const noAuthGet = await request(app)
        .get('/api/design-lab/feedback')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken());
      expect(noAuthGet.status).toBe(401);

      const userId = '507f1f77bcf86cd799439060';
      models.userModel.findById.mockImplementation(() =>
        createChainableQuery({ _id: userId, status: 'active', role: 'user', isPasswordChangedAfter: () => false })
      );
      const nonAdminGet = await request(app)
        .get('/api/design-lab/feedback')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(userId)}`);
      expect(nonAdminGet.status).toBe(403);

      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      delete process.env.DESIGN_LAB_ENABLED;
      const prodRes = await request(app)
        .get('/api/design-lab/feedback')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken());
      process.env.NODE_ENV = prevEnv;
      expect(prodRes.status).toBe(404);
    });

    it('email/notification transporters default tls.rejectUnauthorized to true and locations.controller has no hardcoded HBX keys', async () => {
      const fs = require('fs');
      const path = require('path');
      const locSrc = fs.readFileSync(path.resolve(__dirname, '../controllers/locations.controller.js'), 'utf8');
      expect(locSrc).not.toContain('f879ffbe1a15cfa78d4fc6770ec7c8e7');
      expect(locSrc).not.toContain('qLevQhmgdb');
      expect(locSrc).not.toContain('106700a0f2f1e2aa1d4c2b16daae70b2');
      expect(locSrc).not.toContain('018e478aa6');

      expect(nodemailerMock.createTransport).toHaveBeenCalled();
      for (const call of nodemailerMock.createTransport.mock.calls) {
        expect(call[0].tls.rejectUnauthorized).toBe(true);
        expect(call[0].tls.minVersion).toBe('TLSv1.2');
      }

      const locRes = await request(app)
        .get('/api/locations/transfers?search=Dubai')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken());
      expect(locRes.status).toBe(200);
      expect(locRes.body.success).toBe(true);
    });

    it('Site-Access requires SITE_ACCESS_SECRET strictly in prod, normalizes trailing slashes, and does not bypass HBL initiate/health endpoints', async () => {
      const { verifySiteAccessToken } = require('../middlewares/siteAccess.middleware');
      const prevEnv = process.env.NODE_ENV;
      const prevSiteSecret = process.env.SITE_ACCESS_SECRET;
      const prevJwtSecret = process.env.JWT_SECRET;

      try {
        process.env.NODE_ENV = 'production';
        delete process.env.SITE_ACCESS_SECRET;
        process.env.JWT_SECRET = 'some-jwt-secret-that-must-not-be-reused';
        const jwtSignedFake = makeSiteAccessToken();
        expect(verifySiteAccessToken(jwtSignedFake)).toBe(false);

        const verifyRes = await request(app)
          .post('/api/site-access/verify')
          .set('X-Forwarded-For', nextIp())
          .send({ passcode: 'TelitripQaPass2026' });
        expect(verifyRes.status).toBe(503);
      } finally {
        process.env.NODE_ENV = prevEnv;
        process.env.SITE_ACCESS_SECRET = prevSiteSecret;
        process.env.JWT_SECRET = prevJwtSecret;
      }

      for (const blockedPath of ['/api/payments/hblpay/initiate', '/api/payments/hbl-health-check', '/api/payments/hbl-quick-check']) {
        const res = await request(app)
          .post(blockedPath)
          .set('X-Forwarded-For', nextIp());
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('SITE_ACCESS_REQUIRED');
      }

      const trailingHealth = await request(app)
        .get('/health/')
        .set('X-Forwarded-For', nextIp());
      expect(trailingHealth.status).toBe(200);
    });

    it('CORS excludes localhost origins in production unless explicitly configured', () => {
      const prevEnv = process.env.NODE_ENV;
      const prevCors = process.env.CORS_ORIGINS;
      const prevFrontend = process.env.FRONTEND_URL;
      try {
        process.env.NODE_ENV = 'production';
        delete process.env.CORS_ORIGINS;
        delete process.env.FRONTEND_URL;
        const allowed = getAllowedOrigins();
        expect(allowed).not.toContain('http://localhost:3000');
        expect(allowed).not.toContain('http://localhost:5173');
        expect(allowed).toContain('https://www.telitrip.com');
      } finally {
        process.env.NODE_ENV = prevEnv;
        process.env.CORS_ORIGINS = prevCors;
        process.env.FRONTEND_URL = prevFrontend;
      }
    });

    it('logger.util formatLogEntry redacts sensitive metadata globally and errorHandler handles missing keyPattern & env HBL redirect', () => {
      const realLogger = jest.requireActual('../utils/logger.util');
      const { logEntry } = realLogger.formatLogEntry('INFO', 'Test message', {
        password: 'p1',
        token: 't1',
        apiKey: 'k1',
        cardNumber: '4111222233334444',
        safe: 'ok'
      });
      expect(logEntry.password).toBe('[REDACTED]');
      expect(logEntry.token).toBe('[REDACTED]');
      expect(logEntry.apiKey).toBe('[REDACTED]');
      expect(logEntry.cardNumber).toBe('[REDACTED]');
      expect(logEntry.safe).toBe('ok');

      const { cspErrorHandler } = require('../middlewares/errorHandler.middleware');
      const headers = {};
      const cspRes = {
        setHeader: (k, v) => { headers[k.toLowerCase()] = v; },
        removeHeader: (k) => { delete headers[k.toLowerCase()]; }
      };
      cspErrorHandler({}, cspRes, jest.fn());
      expect(headers['x-frame-options']).toBeUndefined();

      const dupRes = {
        statusCode: 200,
        status(c) { this.statusCode = c; return this; },
        json(p) { this.payload = p; return this; }
      };
      globalErrorHandler(
        Object.assign(new Error('dup'), { code: 11000 }),
        { method: 'POST', url: '/x', body: {}, query: {}, params: {}, headers: {} },
        dupRes,
        jest.fn()
      );
      expect(dupRes.statusCode).toBe(409);

      const prevEnv = process.env.NODE_ENV;
      const prevProdHbl = process.env.HBL_PRODUCTION_REDIRECT_URL;
      try {
        process.env.NODE_ENV = 'production';
        process.env.HBL_PRODUCTION_REDIRECT_URL = 'https://digitalbankingportal.hbl.com/HostedCheckout/Site/index.html#/checkout?data=';
        const prodFallbackRes = {
          statusCode: 200,
          body: '',
          status(c) { this.statusCode = c; return this; },
          send(html) { this.body = html; return this; }
        };
        paymentFallbackHandler({ query: { sessionId: 'HBL_PROD_123456' } }, prodFallbackRes, jest.fn());
        expect(prodFallbackRes.statusCode).toBe(200);
        expect(prodFallbackRes.body).toContain('https://digitalbankingportal.hbl.com/HostedCheckout/Site/index.html#/checkout?data=HBL_PROD_123456');
      } finally {
        process.env.NODE_ENV = prevEnv;
        process.env.HBL_PRODUCTION_REDIRECT_URL = prevProdHbl;
      }
    });

    it('htmlSanitizer handles > inside quoted attributes and Design Lab sanitizes comments[] & fails closed on DB error', async () => {
      const cleaned = sanitizeHtml('<img alt=">" href="javascript:alert(1)" onerror="alert(2)">');
      expect(cleaned).not.toMatch(/onerror/i);
      expect(cleaned).not.toMatch(/javascript:/i);

      const userId = '507f1f77bcf86cd799439061';
      models.userModel.findById.mockImplementation(() =>
        createChainableQuery({ _id: userId, status: 'active', role: 'user', isPasswordChangedAfter: () => false })
      );

      const postRes = await request(app)
        .post('/api/design-lab/feedback')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(userId)}`)
        .send({
          clientName: 'Reviewer',
          comments: [{ variant: 'v1', comment: 'Looks good', $where: 'evil', extraNested: { bad: true } }]
        });
      expect(postRes.status).toBe(201);
      const createdFeedback = models.designLabFeedbackModel.create.mock.calls[0][0];
      expect(createdFeedback.comments[0]).toEqual({ variant: 'v1', comment: 'Looks good' });
      expect(createdFeedback.comments[0].$where).toBeUndefined();

      models.designLabFeedbackModel.create.mockRejectedValueOnce(new Error('DB write failure'));
      const prevEnv = process.env.NODE_ENV;
      const prevEnabled = process.env.DESIGN_LAB_ENABLED;
      try {
        process.env.NODE_ENV = 'production';
        process.env.DESIGN_LAB_ENABLED = 'true';
        const failRes = await request(app)
          .post('/api/design-lab/feedback')
          .set('X-Forwarded-For', nextIp())
          .set('x-site-access-token', makeSiteAccessToken())
          .set('Authorization', `Bearer ${makeJwt(userId)}`)
          .send({ clientName: 'Reviewer', comments: ['ok'] });
        expect(failRes.status).toBe(500);
      } finally {
        process.env.NODE_ENV = prevEnv;
        process.env.DESIGN_LAB_ENABLED = prevEnabled;
      }
    });

    it('notificationService handles canonical Booking/User/SupportTicket schemas, swapped args, and avoids [object Object]', async () => {
      const notificationService = require('../services/notification.service');
      const emailService = require('../services/email.service');
      const templatedSpy = jest.spyOn(emailService, 'sendTemplatedEmail').mockResolvedValue({ success: true });

      const canonicalBooking = {
        _id: '507f1f77bcf86cd799439080',
        bookingReference: 'TT-CAN-1',
        user: { fullname: { firstname: 'Ali', lastname: 'Khan' }, email: 'ali@example.com' },
        hotelBooking: {
          hotelName: 'Pearl Continental',
          checkIn: '2026-12-01',
          checkOut: '2026-12-03',
          rooms: [{ adults: 2 }]
        },
        pricing: { totalAmount: 35000 },
        cancellation: { fee: 0, refundAmount: 35000 },
        status: 'confirmed'
      };

      await notificationService.sendBookingConfirmation('ali@example.com', canonicalBooking);
      await notificationService.sendBookingCancellation('ali@example.com', canonicalBooking);
      await notificationService.sendBookingStatusUpdate('ali@example.com', canonicalBooking);
      await notificationService.sendPayOnSiteConfirmation({
        user: { email: 'ali@example.com', fullname: { firstname: 'Ali', lastname: 'Khan' } },
        booking: canonicalBooking,
        payment: { amount: 35000, currency: 'PKR', paymentId: 'PAY-1' }
      });

      const posVars = templatedSpy.mock.calls.find(([slug]) => slug === 'pay_on_site_confirmation')[2];
      expect(posVars.userName).toBe('Ali Khan');
      expect(posVars.userName).not.toContain('[object Object]');

      const swappedNotif = await notificationService.sendBookingNotification('507f1f77bcf86cd799439011', 'bookingCreated', canonicalBooking);
      expect(swappedNotif.title).toBe('Booking Created');
      expect(swappedNotif.message).toContain('Pearl Continental');

      templatedSpy.mockRestore();
    });
  });
});
