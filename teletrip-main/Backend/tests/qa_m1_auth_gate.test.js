const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const harness = require('./helpers/m1TestHarness');

const {
  app,
  models,
  connectToDbMock,
  nodeFetchMock,
  createChainableQuery,
  resetModelDefaults,
  makeJwt,
  makeSiteAccessToken,
  nextIp
} = harness;

const emailService = require('../services/email.service');
const { clearGoogleJwksCache } = require('../utils/googleAuth.util');

describe('M1 Auth, Google OAuth, Password Flows, User Queries & Site-Access Gate', () => {
  let rsaPrivateKey;
  let rsaPublicJwk;

  beforeAll(() => {
    const pair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    rsaPrivateKey = pair.privateKey;
    rsaPublicJwk = pair.publicKey.export({ format: 'jwk' });
  });

  beforeEach(() => {
    resetModelDefaults();
    clearGoogleJwksCache();
    process.env.SITE_ACCESS_ENABLED = 'true';
    process.env.SITE_ACCESS_PASSCODE = 'TelitripQaPass2026';
    process.env.GOOGLE_CLIENT_ID = 'qa-m1-google-client.apps.googleusercontent.com';
  });

  afterAll(() => {
    expect(connectToDbMock).toHaveBeenCalledTimes(1);
    expect(require('mongoose').connection.readyState).toBe(0);
  });

  function signGoogleToken(claims = {}, headerOverrides = {}) {
    const { aud, iss, ...restClaims } = claims;
    const payload = {
      sub: 'google-sub-123',
      email: 'alice@example.com',
      email_verified: true,
      name: 'Alice',
      picture: 'https://example.com/alice.png',
      ...restClaims
    };
    return jwt.sign(payload, rsaPrivateKey, {
      algorithm: 'RS256',
      keyid: headerOverrides.kid || 'qa-kid-1',
      audience: aud !== undefined ? aud : (process.env.GOOGLE_CLIENT_ID || 'qa-m1-google-client.apps.googleusercontent.com'),
      issuer: iss !== undefined ? iss : 'https://accounts.google.com',
      expiresIn: '10m'
    });
  }

  function mockGoogleJwks(kid = 'qa-kid-1') {
    nodeFetchMock.mockResolvedValue({
      ok: true,
      headers: { get: () => 'public, max-age=3600' },
      json: async () => ({
        keys: [{ ...rsaPublicJwk, kid, alg: 'RS256', use: 'sig', kty: 'RSA' }]
      })
    });
  }

  describe('C3 & M2: Site-Access Preview Gate & Payment Whitelist', () => {
    it('rejects unsigned preview_ and fallback_ tokens with 403', async () => {
      const fakePreview = 'preview_' + Buffer.from(JSON.stringify({ p: 'telitrip2026', exp: Date.now() + 60000 })).toString('base64');
      const fakeFallback = 'fallback_' + Buffer.from(JSON.stringify({ p: 'telitrip2026', exp: Date.now() + 60000 })).toString('base64');

      const res1 = await request(app)
        .get('/api/user/profile')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', fakePreview);
      expect(res1.status).toBe(403);
      expect(res1.body.code).toBe('SITE_ACCESS_REQUIRED');

      const res2 = await request(app)
        .get('/api/user/profile')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', fakeFallback);
      expect(res2.status).toBe(403);
    });

    it('POST /api/site-access/verify rejects hardcoded default when SITE_ACCESS_PASSCODE differs, and issues HttpOnly signed cookie on match', async () => {
      const ip = nextIp();
      const badRes = await request(app)
        .post('/api/site-access/verify')
        .set('X-Forwarded-For', ip)
        .send({ passcode: 'telitrip2026' });
      expect(badRes.status).toBe(401);

      const goodRes = await request(app)
        .post('/api/site-access/verify')
        .set('X-Forwarded-For', ip)
        .send({ passcode: 'TelitripQaPass2026' });
      expect(goodRes.status).toBe(200);
      expect(goodRes.body.success).toBe(true);
      expect(typeof goodRes.body.token).toBe('string');
      expect(goodRes.body.token.split('.').length).toBe(2);

      const setCookie = goodRes.headers['set-cookie'] || [];
      expect(setCookie.some((c) => c.startsWith('telitrip_site_access=') && /HttpOnly/i.test(c))).toBe(true);
    });

    it('fails closed with 503 if SITE_ACCESS_PASSCODE is unset', async () => {
      const prev = process.env.SITE_ACCESS_PASSCODE;
      delete process.env.SITE_ACCESS_PASSCODE;
      const res = await request(app)
        .post('/api/site-access/verify')
        .set('X-Forwarded-For', nextIp())
        .send({ passcode: 'telitrip2026' });
      process.env.SITE_ACCESS_PASSCODE = prev;
      expect(res.status).toBe(503);
    });

    it('does NOT let Authorization: Bearer <user_jwt> shadow a valid telitrip_site_access cookie', async () => {
      const siteToken = makeSiteAccessToken();
      const userId = '507f1f77bcf86cd799439011';
      const userJwt = makeJwt(userId);
      models.userModel.findById.mockImplementation(() =>
        createChainableQuery({
          _id: userId,
          email: 'u@example.com',
          status: 'active',
          role: 'user',
          fullname: { firstname: 'Test', lastname: 'User' },
          isPasswordChangedAfter: () => false
        })
      );

      const res = await request(app)
        .get('/users/profile')
        .set('X-Forwarded-For', nextIp())
        .set('Authorization', `Bearer ${userJwt}`)
        .set('Cookie', [`telitrip_site_access=${siteToken}`]);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('whitelists /api/payments/success, /api/payments/cancel, and /api/payments/cancelled from siteAccessGuard', async () => {
      for (const path of ['/api/payments/success', '/api/payments/cancel', '/api/payments/cancelled']) {
        const res = await request(app)
          .get(path)
          .set('X-Forwarded-For', nextIp());
        expect(res.status).not.toBe(403);
        expect(res.body?.code).not.toBe('SITE_ACCESS_REQUIRED');
      }
    });
  });

  describe('C1: POST /users/google-auth Cryptographic Verification & Account Binding', () => {
    it('rejects raw { email, googleId } payload without credential/idToken (400)', async () => {
      const res = await request(app)
        .post('/users/google-auth')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ email: 'attacker@example.com', googleId: '12345' });

      expect(res.status).toBe(400);
    });

    it('fails closed (503) if GOOGLE_CLIENT_ID is unset', async () => {
      const prev = process.env.GOOGLE_CLIENT_ID;
      delete process.env.GOOGLE_CLIENT_ID;
      const token = signGoogleToken();
      const res = await request(app)
        .post('/users/google-auth')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ credential: token });
      process.env.GOOGLE_CLIENT_ID = prev;
      expect(res.status).toBe(503);
    });

    it('rejects wrong audience and unverified email', async () => {
      mockGoogleJwks();
      const badAudToken = signGoogleToken({ aud: 'wrong-client.apps.googleusercontent.com' });
      const resAud = await request(app)
        .post('/users/google-auth')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ credential: badAudToken });
      expect(resAud.status).toBe(401);

      const unverifiedToken = signGoogleToken({ email_verified: false });
      const resUnv = await request(app)
        .post('/users/google-auth')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ credential: unverifiedToken });
      expect(resUnv.status).toBe(403);
    });

    it('refuses googleId mismatch, inactive user, and admin auto-linking', async () => {
      mockGoogleJwks();
      const token = signGoogleToken({ sub: 'new-google-sub', email: 'victim@example.com' });

      models.userModel.findOne.mockImplementationOnce(() =>
        createChainableQuery({
          _id: '507f1f77bcf86cd799439021',
          email: 'victim@example.com',
          googleId: 'existing-other-sub',
          status: 'active',
          role: 'user'
        })
      );
      const mismatchRes = await request(app)
        .post('/users/google-auth')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ credential: token });
      expect(mismatchRes.status).toBe(403);

      models.userModel.findOne.mockImplementationOnce(() =>
        createChainableQuery({
          _id: '507f1f77bcf86cd799439022',
          email: 'victim@example.com',
          status: 'suspended',
          role: 'user'
        })
      );
      const inactiveRes = await request(app)
        .post('/users/google-auth')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ credential: token });
      expect(inactiveRes.status).toBe(403);

      models.userModel.findOne.mockImplementationOnce(() =>
        createChainableQuery({
          _id: '507f1f77bcf86cd799439023',
          email: 'victim@example.com',
          status: 'active',
          role: 'admin'
        })
      );
      const adminRes = await request(app)
        .post('/users/google-auth')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ credential: token });
      expect(adminRes.status).toBe(403);
    });

    it('creates user on valid RS256 token with single-word name fallback lastname="User" and isEmailVerified=true', async () => {
      mockGoogleJwks();
      const token = signGoogleToken({ sub: 'sub-ok-1', email: 'madonna@example.com', name: 'Madonna' });
      models.userModel.findOne.mockImplementationOnce(() => createChainableQuery(null));
      models.userModel.create.mockImplementationOnce(async (doc) => ({
        ...doc,
        _id: '507f1f77bcf86cd799439030',
        generateAuthToken: () => makeJwt('507f1f77bcf86cd799439030')
      }));

      const res = await request(app)
        .post('/users/google-auth')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ credential: token });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.token).toBeTruthy();
      expect(models.userModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          googleId: 'sub-ok-1',
          email: 'madonna@example.com',
          isEmailVerified: true,
          status: 'active',
          fullname: { firstname: 'Madonna', lastname: 'User' }
        })
      );
    });

    it('binds googleId onto an existing active non-admin user without leaking error details', async () => {
      mockGoogleJwks();
      const token = signGoogleToken({ sub: 'sub-bind-1', email: 'existing@example.com' });
      const existingUser = {
        _id: '507f1f77bcf86cd799439031',
        email: 'existing@example.com',
        role: 'user',
        status: 'active',
        fullname: { firstname: 'Existing', lastname: 'User' },
        profilePicture: null,
        save: jest.fn(async () => {}),
        generateAuthToken: () => makeJwt('507f1f77bcf86cd799439031')
      };
      models.userModel.findOne.mockImplementationOnce(() => createChainableQuery(existingUser));

      const res = await request(app)
        .post('/users/google-auth')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ credential: token });

      expect(res.status).toBe(200);
      expect(existingUser.googleId).toBe('sub-bind-1');
      expect(existingUser.isEmailVerified).toBe(true);
      expect(existingUser.save).toHaveBeenCalledTimes(1);
      expect(res.body.user.role).toBe('user');
      const setCookies = res.headers['set-cookie'] || [];
      expect(setCookies.some((c) => c.startsWith('token=') && /HttpOnly/i.test(c))).toBe(true);
    });
  });

  describe('C9-M1, H5, M7, L2: Login Redaction, Password Reset/Change, Status & Logout', () => {
    it('does not log plaintext password or bcrypt hash during login attempts or validation errors', async () => {
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
      const secretPass = 'SuperSecretPass!99';
      const fakeHash = '$2a$12$fakehashvaluefakehashvaluefakeha';

      models.userModel.findOne.mockImplementationOnce(() =>
        createChainableQuery({
          _id: '507f1f77bcf86cd799439040',
          email: 'user@example.com',
          password: fakeHash,
          status: 'active',
          role: 'user',
          comparePassword: jest.fn(async () => false)
        })
      );

      await request(app)
        .post('/users/login')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ email: 'user@example.com', password: secretPass });

      const validationRes = await request(app)
        .post('/users/login')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ email: 'not-an-email', password: '123' });

      const allLogged = logSpy.mock.calls.flat().map(String).join(' ');
      logSpy.mockRestore();

      expect(allLogged).not.toContain(secretPass);
      expect(allLogged).not.toContain(fakeHash);
      expect(validationRes.status).toBe(400);
      const pwErr = (validationRes.body.errors || []).find((e) => e.field === 'password');
      if (pwErr) {
        expect(pwErr.value).toBe('[REDACTED]');
      }
    });

    it('rejects inactive user and guards Google-only user (!user.password) in loginUser', async () => {
      models.userModel.findOne.mockImplementationOnce(() =>
        createChainableQuery({
          _id: '507f1f77bcf86cd799439041',
          email: 'banned@example.com',
          password: 'hash',
          status: 'banned'
        })
      );
      const bannedRes = await request(app)
        .post('/users/login')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ email: 'banned@example.com', password: 'password123' });
      expect(bannedRes.status).toBe(403);

      models.userModel.findOne.mockImplementationOnce(() =>
        createChainableQuery({
          _id: '507f1f77bcf86cd799439042',
          email: 'googleonly@example.com',
          password: null,
          googleId: 'g-1',
          status: 'active'
        })
      );
      const googleOnlyRes = await request(app)
        .post('/users/login')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ email: 'googleonly@example.com', password: 'password123' });
      expect(googleOnlyRes.status).toBe(401);
    });

    it('forgotPassword uses passwordResetToken/passwordResetExpires, returns uniform message, and rolls back on emailResult.success===false', async () => {
      const ip = nextIp();
      const resMissing = await request(app)
        .post('/users/forgot-password')
        .set('X-Forwarded-For', ip)
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ email: 'nobody@example.com' });
      expect(resMissing.status).toBe(200);

      const mockUser = {
        _id: '507f1f77bcf86cd799439043',
        email: 'alice@example.com',
        status: 'active',
        generatePasswordResetToken: jest.fn(function () {
          this.passwordResetToken = 'hashed-tok';
          this.passwordResetExpires = Date.now() + 600000;
          return 'raw-tok';
        }),
        save: jest.fn(async () => {})
      };
      models.userModel.findOne.mockImplementationOnce(() => createChainableQuery(mockUser));
      const sendSpy = jest.spyOn(emailService, 'sendPasswordResetEmail').mockResolvedValueOnce({ success: false, error: 'SMTP down' });

      const resFail = await request(app)
        .post('/users/forgot-password')
        .set('X-Forwarded-For', ip)
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ email: 'alice@example.com' });
      expect(resFail.status).toBe(500);
      expect(mockUser.passwordResetToken).toBeUndefined();
      expect(mockUser.passwordResetExpires).toBeUndefined();
      expect(mockUser.save).toHaveBeenCalledTimes(2);

      models.userModel.findOne.mockImplementationOnce(() => createChainableQuery(mockUser));
      sendSpy.mockResolvedValueOnce({ success: true });
      const resOk = await request(app)
        .post('/users/forgot-password')
        .set('X-Forwarded-For', ip)
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ email: 'alice@example.com' });
      sendSpy.mockRestore();

      expect(resOk.status).toBe(200);
      expect(resOk.body.message).toBe(resMissing.body.message);
    });

    it('resetPassword queries passwordResetToken/passwordResetExpires and single-hashes password via user.save()', async () => {
      const rawToken = 'reset-abc-123';
      const hashed = crypto.createHash('sha256').update(rawToken).digest('hex');
      const mockUser = {
        _id: '507f1f77bcf86cd799439044',
        email: 'bob@example.com',
        status: 'active',
        password: 'old',
        passwordResetToken: hashed,
        passwordResetExpires: Date.now() + 60000,
        save: jest.fn(async () => {})
      };
      models.userModel.findOne.mockImplementationOnce(() => createChainableQuery(mockUser));

      const res = await request(app)
        .post(`/users/reset-password/${rawToken}`)
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ password: 'NewPassword123', confirmPassword: 'NewPassword123' });

      expect(res.status).toBe(200);
      expect(models.userModel.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          passwordResetToken: hashed,
          passwordResetExpires: expect.objectContaining({ $gt: expect.any(Number) })
        })
      );
      expect(mockUser.password).toBe('NewPassword123');
      expect(mockUser.passwordResetToken).toBeUndefined();
      expect(mockUser.save).toHaveBeenCalledTimes(1);
    });

    it('changePassword enforces currentPassword even when user has googleId if password exists', async () => {
      const userId = '507f1f77bcf86cd799439045';
      const token = makeJwt(userId);
      const userDoc = {
        _id: userId,
        email: 'linked@example.com',
        googleId: 'g-linked',
        password: '$2a$12$existinghash',
        status: 'active',
        role: 'user',
        comparePassword: jest.fn(async () => false),
        isPasswordChangedAfter: () => false,
        save: jest.fn(async () => {})
      };
      models.userModel.findById.mockImplementation(() => createChainableQuery(userDoc));

      const res = await request(app)
        .post('/users/change-password')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`)
        .send({ newPassword: 'NewPassword123' });

      expect(res.status).toBe(400);
      expect(userDoc.save).not.toHaveBeenCalled();
    });

    it('authUser rejects inactive users (403) and tokens issued before password change (401)', async () => {
      const userId = '507f1f77bcf86cd799439046';
      const token = makeJwt(userId);

      models.userModel.findById.mockImplementationOnce(() =>
        createChainableQuery({ _id: userId, status: 'suspended', role: 'user' })
      );
      const resInactive = await request(app)
        .get('/users/profile')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`);
      expect(resInactive.status).toBe(403);

      models.userModel.findById.mockImplementationOnce(() =>
        createChainableQuery({
          _id: userId,
          status: 'active',
          role: 'user',
          isPasswordChangedAfter: () => true
        })
      );
      const resChanged = await request(app)
        .get('/users/profile')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`);
      expect(resChanged.status).toBe(401);

      models.userModel.findById.mockImplementationOnce(() =>
        createChainableQuery({
          _id: userId,
          status: 'active',
          isDeleted: true,
          role: 'user',
          isPasswordChangedAfter: () => false
        })
      );
      const resDeleted = await request(app)
        .get('/users/profile')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`);
      expect(resDeleted.status).toBe(403);
    });

    it('loginUser tracks failed login attempts and resets them on success', async () => {
      const userWithLock = {
        _id: '507f1f77bcf86cd799439048',
        email: 'lock@example.com',
        password: 'hash',
        status: 'active',
        role: 'user',
        failedLoginAttempts: 2,
        comparePassword: jest.fn(async () => false),
        incrementFailedLogins: jest.fn(async () => {}),
        resetFailedLogins: jest.fn(async () => {}),
        generateAuthToken: () => makeJwt('507f1f77bcf86cd799439048')
      };
      models.userModel.findOne.mockImplementationOnce(() => createChainableQuery(userWithLock));

      const failRes = await request(app)
        .post('/users/login')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ email: 'lock@example.com', password: 'wrongpassword' });
      expect(failRes.status).toBe(401);
      expect(userWithLock.incrementFailedLogins).toHaveBeenCalledTimes(1);

      userWithLock.comparePassword.mockResolvedValueOnce(true);
      models.userModel.findOne.mockImplementationOnce(() => createChainableQuery(userWithLock));
      const okRes = await request(app)
        .post('/users/login')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ email: 'lock@example.com', password: 'rightpassword' });
      expect(okRes.status).toBe(200);
      expect(userWithLock.resetFailedLogins).toHaveBeenCalledTimes(1);
    });

    it('logoutUser blacklists & clears both token and adminToken and tolerates duplicate 11000', async () => {
      const userId = '507f1f77bcf86cd799439047';
      const tok1 = makeJwt(userId);
      const tok2 = makeJwt(userId, { role: 'admin' });
      models.userModel.findById.mockImplementation(() =>
        createChainableQuery({ _id: userId, status: 'active', role: 'admin', isPasswordChangedAfter: () => false })
      );
      models.blacklistTokenModel.create
        .mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 11000 }))
        .mockResolvedValueOnce({});

      const res = await request(app)
        .post('/users/logout')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Cookie', [`token=${tok1}`, `adminToken=${tok2}`]);

      expect(res.status).toBe(200);
      expect(models.blacklistTokenModel.create).toHaveBeenCalledTimes(2);
      const cookies = res.headers['set-cookie'] || [];
      expect(cookies.some((c) => c.startsWith('token=;'))).toBe(true);
      expect(cookies.some((c) => c.startsWith('adminToken=;'))).toBe(true);
    });
  });

  describe('H6 & M6: User Booking Queries, Schema Contracts & Dashboard Hardening', () => {
    it('verifies real Mongoose userSchema & bookingSchema paths match M1 fixes', () => {
      const RealUser = jest.requireActual('../models/user.model');
      const RealBooking = jest.requireActual('../models/booking.model');

      expect(RealUser.schema.path('passwordResetToken')).toBeDefined();
      expect(RealUser.schema.path('passwordResetExpires')).toBeDefined();
      expect(RealUser.schema.path('isEmailVerified')).toBeDefined();
      expect(RealUser.schema.path('isDeleted')).toBeDefined();
      expect(RealUser.schema.path('status')).toBeDefined();

      expect(RealBooking.schema.path('user')).toBeDefined();
      expect(RealBooking.schema.path('userId')).toBeUndefined();
      expect(RealBooking.schema.path('pricing.totalAmount')).toBeDefined();
    });

    it('GET /users/bookings queries { user: userId } and GET /users/bookings/:bookingId avoids CastError on non-ObjectId', async () => {
      const userId = '507f1f77bcf86cd799439050';
      const token = makeJwt(userId);
      models.userModel.findById.mockImplementation(() =>
        createChainableQuery({ _id: userId, status: 'active', role: 'user', isPasswordChangedAfter: () => false })
      );

      const listRes = await request(app)
        .get('/users/bookings?status=confirmed&page=1&limit=10')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`);
      expect(listRes.status).toBe(200);
      expect(models.bookingModel.find).toHaveBeenCalledWith({ user: userId, status: 'confirmed' });

      const detailRes = await request(app)
        .get('/users/bookings/TT-NON-OBJECTID-123')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`);
      expect(detailRes.status).toBe(404);
      const findOneQuery = models.bookingModel.findOne.mock.calls[0][0];
      expect(findOneQuery.user).toBe(userId);
      expect(findOneQuery.$or.some((cond) => Object.prototype.hasOwnProperty.call(cond, '_id'))).toBe(false);
    });

    it('DELETE /users/account checks active bookings via user + [pending, confirmed, on_hold]', async () => {
      const userId = '507f1f77bcf86cd799439051';
      const token = makeJwt(userId);
      models.userModel.findById.mockImplementation(() =>
        createChainableQuery({
          _id: userId,
          status: 'active',
          role: 'user',
          password: 'hash',
          comparePassword: jest.fn(async () => true),
          isPasswordChangedAfter: () => false
        })
      );
      models.bookingModel.findOne.mockImplementationOnce(() =>
        createChainableQuery({ _id: '507f1f77bcf86cd799439052', status: 'on_hold' })
      );

      const res = await request(app)
        .delete('/users/account')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`)
        .send({ password: 'ValidPassword123' });

      expect(res.status).toBe(400);
      expect(models.bookingModel.findOne).toHaveBeenCalledWith({
        user: userId,
        status: { $in: ['pending', 'confirmed', 'on_hold'] }
      });
    });

    it('userdashboard searchHotels escapes ReDoS regex & rejects invalid coords; updatePreferences preserves favoriteHotels', async () => {
      const userId = '507f1f77bcf86cd799439053';
      const token = makeJwt(userId);
      models.userModel.findById.mockImplementation(() =>
        createChainableQuery({ _id: userId, status: 'active', role: 'user', isPasswordChangedAfter: () => false })
      );

      const badCoordRes = await request(app)
        .get('/api/user/hotels/search?location=abc,xyz')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`);
      expect(badCoordRes.status).toBe(400);

      const regexRes = await request(app)
        .get('/api/user/hotels/search?location=(a%2B)%2B$')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`);
      expect(regexRes.status).toBe(200);
      const paginateCriteria = models.hotelModel.paginate.mock.calls[0][0];
      expect(paginateCriteria.$or[0]['location.city'].$regex).toBe('\\(a\\+\\)\\+\\$');

      models.userModel.findByIdAndUpdate.mockImplementationOnce(() =>
        createChainableQuery({ _id: userId, preferences: { currency: 'USD', favoriteHotels: ['h1'] } })
      );
      const prefRes = await request(app)
        .put('/api/user/preferences')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`)
        .send({ currency: 'USD', favoriteHotels: ['hijacked'] });
      expect(prefRes.status).toBe(200);
      const updateArg = models.userModel.findByIdAndUpdate.mock.calls[0][1];
      expect(updateArg.$set['preferences.currency']).toBe('USD');
      expect(updateArg.$set.preferences).toBeUndefined();
    });

    it('userdashboard getPaymentHistory rejects invalid dateFrom (400) and does not leak error.message on 500', async () => {
      const userId = '507f1f77bcf86cd799439054';
      const token = makeJwt(userId);
      models.userModel.findById.mockImplementation(() =>
        createChainableQuery({ _id: userId, status: 'active', role: 'user', isPasswordChangedAfter: () => false })
      );

      const badDateRes = await request(app)
        .get('/api/user/payments?dateFrom=not-a-date')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`);
      expect(badDateRes.status).toBe(400);

      models.paymentModel.find.mockImplementationOnce(() => {
        throw new Error('sensitive-atlas-connection-string');
      });
      const errRes = await request(app)
        .get('/api/user/payments')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`);
      expect(errRes.status).toBe(500);
      expect(JSON.stringify(errRes.body)).not.toContain('sensitive-atlas-connection-string');
    });

    it('userdashboard getProfile strips reset/verification/2FA fields, updateProfile blocks email overwrite, and test-queries is admin/non-prod gated', async () => {
      const userId = '507f1f77bcf86cd799439055';
      const token = makeJwt(userId);
      models.userModel.findById.mockImplementation(() =>
        createChainableQuery({
          _id: userId,
          email: 'safe@example.com',
          status: 'active',
          role: 'user',
          passwordResetToken: 'secret-reset-tok',
          passwordResetExpires: new Date(),
          emailVerificationToken: 'secret-email-tok',
          phoneVerificationCode: '123456',
          twoFactorSecret: 'SECRET_2FA',
          twoFactorBackupCodes: ['CODE1'],
          isPasswordChangedAfter: () => false,
          toObject: function () { return { ...this }; }
        })
      );

      const profileRes = await request(app)
        .get('/api/user/profile')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`);
      expect(profileRes.status).toBe(200);
      expect(profileRes.body.data.passwordResetToken).toBeUndefined();
      expect(profileRes.body.data.twoFactorSecret).toBeUndefined();
      expect(profileRes.body.data.twoFactorBackupCodes).toBeUndefined();
      expect(profileRes.body.data.emailVerificationToken).toBeUndefined();
      expect(profileRes.body.data.phoneVerificationCode).toBeUndefined();

      models.userModel.findByIdAndUpdate.mockImplementationOnce(() =>
        createChainableQuery({ _id: userId, email: 'safe@example.com', fullname: { firstname: 'Safe' } })
      );
      const updRes = await request(app)
        .put('/api/user/profile')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`)
        .send({ firstName: 'Updated', email: 'hijack@attacker.com' });
      expect(updRes.status).toBe(200);
      const setPayload = models.userModel.findByIdAndUpdate.mock.calls[0][1].$set;
      expect(setPayload.email).toBeUndefined();

      const testQueriesUserRes = await request(app)
        .get('/api/user/test-queries')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`);
      expect(testQueriesUserRes.status).toBe(403);
    });

    it('createBooking enforces positive amount and room rate floor; createSupportTicket populates userId; payment queries avoid StrictPopulateError', async () => {
      const userId = '507f1f77bcf86cd799439056';
      const hotelId = '507f1f77bcf86cd799439057';
      const token = makeJwt(userId);
      models.userModel.findById.mockImplementation(() =>
        createChainableQuery({
          _id: userId,
          email: 'booker@example.com',
          status: 'active',
          role: 'user',
          fullname: { firstname: 'Booker', lastname: 'One' },
          isPasswordChangedAfter: () => false
        })
      );
      models.hotelModel.findById.mockImplementation(() =>
        createChainableQuery({
          _id: hotelId,
          name: 'Grand Hotel',
          rooms: [{ basePrice: 10000, isAvailable: true }]
        })
      );

      const zeroRes = await request(app)
        .post('/api/user/bookings')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`)
        .send({
          hotelId,
          checkInDate: '2026-12-10',
          checkOutDate: '2026-12-12',
          guests: 2,
          rooms: 1,
          totalAmount: 0
        });
      expect(zeroRes.status).toBe(400);

      const underpricedRes = await request(app)
        .post('/api/user/bookings')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`)
        .send({
          hotelId,
          checkInDate: '2026-12-10',
          checkOutDate: '2026-12-12',
          guests: 2,
          rooms: 1,
          totalAmount: 500
        });
      expect(underpricedRes.status).toBe(400);

      const ticketRes = await request(app)
        .post('/api/user/support/tickets')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`)
        .send({
          subject: 'Need invoice copy',
          description: 'Please send me the invoice for my recent stay.',
          category: 'booking',
          priority: 'medium'
        });
      expect(ticketRes.status).toBe(201);
      const createdTicket = models.supportTicketModel.mock.results[0].value;
      expect(createdTicket.populate).toHaveBeenCalledWith(
        expect.objectContaining({ path: 'userId', select: 'fullname email' })
      );

      await request(app)
        .get('/users/payments')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`);
      const userPayChain = models.paymentModel.find.mock.results[0].value;
      expect(userPayChain.populate).not.toHaveBeenCalled();

      await request(app)
        .get('/api/user/payments/pending')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`);
      const pendingPayChain = models.paymentModel.find.mock.results[1].value;
      expect(pendingPayChain.populate).not.toHaveBeenCalled();
    });

    it('cancelBooking stores refund.amount and refund.reason matching payment.model.js without prematurely setting payment.status=refunded', async () => {
      const userId = '507f1f77bcf86cd799439058';
      const bookingId = '507f1f77bcf86cd799439059';
      const token = makeJwt(userId);
      models.userModel.findById.mockImplementation(() =>
        createChainableQuery({
          _id: userId,
          email: 'canceller@example.com',
          status: 'active',
          role: 'user',
          fullname: { firstname: 'Cancel', lastname: 'User' },
          isPasswordChangedAfter: () => false
        })
      );
      const bookingDoc = {
        _id: bookingId,
        user: userId,
        status: 'confirmed',
        pricing: { totalAmount: 15000 },
        payment: { status: 'completed', method: 'hbl_account' },
        save: jest.fn(async () => {})
      };
      models.bookingModel.findOne.mockImplementationOnce(() => createChainableQuery(bookingDoc));

      const cancelRes = await request(app)
        .put(`/users/bookings/${bookingId}/cancel`)
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${token}`)
        .send({ reason: 'Plans changed' });

      expect(cancelRes.status).toBe(200);
      expect(models.paymentModel).toHaveBeenCalledWith(
        expect.objectContaining({
          refund: expect.objectContaining({
            amount: 15000,
            reason: 'Plans changed',
            refundStatus: 'pending'
          })
        })
      );
      expect(bookingDoc.payment.status).toBe('completed');
    });
  });
});
