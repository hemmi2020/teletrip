const request = require('supertest');
const mongoose = require('mongoose');
const {
  app,
  rel,
  models,
  MarkupEngine,
  createUserJwt,
  createAdminJwt,
  createSuperAdminJwt,
  authedHeaders,
  resetSandboxState,
} = require('./_helpers/sandbox');

const certificationLogger = require(rel('services/certificationLogger'));

describe('F8 — Admin Login, RBAC, Markups, Coupons, Exports & Certification Logs', () => {
  beforeEach(() => {
    resetSandboxState();
  });

  // ==========================================================================
  // Tier 1: Functional & RBAC Coverage (6 cases)
  // ==========================================================================
  describe('Tier 1 — Functional & RBAC Coverage', () => {
    test('F8-T1-01: RBAC matrix enforces 401/403 across Admin Dashboard, BookingManagement, and SuperAdmin delete', async () => {
      const { token: userToken } = createUserJwt();
      const { token: adminToken } = createAdminJwt();
      const fakeId = new mongoose.Types.ObjectId().toString();

      const noAuth = await request(app)
        .get('/api/admin/dashboard')
        .set(authedHeaders());
      expect(noAuth.status).toBe(401);

      const userDash = await request(app)
        .get('/api/admin/dashboard')
        .set(authedHeaders({ token: userToken }));
      expect(userDash.status).toBe(403);

      const adminDash = await request(app)
        .get('/api/v1/admin/dashboard')
        .set(authedHeaders({ token: adminToken }));
      expect(adminDash.status).toBe(200);
      expect(adminDash.body.success).toBe(true);
      expect(adminDash.body.data.stats).toBeTruthy();

      const userModify = await request(app)
        .put(`/api/bookings/${fakeId}/modify`)
        .set(authedHeaders({ token: userToken }))
        .send({ reason: 'Unauthorized attempt' });
      expect(userModify.status).toBe(403);

      const regularAdminDelete = await request(app)
        .delete(`/api/admin/users/${fakeId}`)
        .set(authedHeaders({ token: adminToken }))
        .send({ reason: 'Role escalation check' });
      expect(regularAdminDelete.status).toBe(403);
    });

    test('F8-T1-02: Markups CRUD lifecycle updates DB, invalidates MarkupEngine cache, and logs AdminActivity', async () => {
      const { token: adminToken } = createAdminJwt();
      const invalidateSpy = jest.spyOn(MarkupEngine, 'invalidateCache');

      const createRes = await request(app)
        .post('/api/markups')
        .set(authedHeaders({ token: adminToken }))
        .send({
          name: 'Dubai Peak',
          ruleType: 'destination',
          targetDestination: 'Dubai',
          calculationType: 'percentage',
          markupValue: 12,
          priority: 10,
        });
      expect(createRes.status).toBe(201);
      expect(createRes.body.success).toBe(true);
      const ruleId = createRes.body.data._id;
      expect(invalidateSpy).toHaveBeenCalled();
      expect(models.AdminActivity.create).toHaveBeenCalled();

      const listRes = await request(app)
        .get('/api/v1/admin/markups?ruleType=destination&isActive=true')
        .set(authedHeaders({ token: adminToken }));
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.rules).toHaveLength(1);
      expect(listRes.body.data.pagination).toBeTruthy();

      const updateRes = await request(app)
        .put(`/api/markups/${ruleId}`)
        .set(authedHeaders({ token: adminToken }))
        .send({ markupValue: 15 });
      expect(updateRes.status).toBe(200);
      expect(updateRes.body.data.markupValue).toBe(15);

      const toggleRes = await request(app)
        .patch(`/api/markups/${ruleId}/toggle`)
        .set(authedHeaders({ token: adminToken }));
      expect(toggleRes.status).toBe(200);
      expect(toggleRes.body.data.isActive).toBe(false);

      const deleteRes = await request(app)
        .delete(`/api/markups/${ruleId}`)
        .set(authedHeaders({ token: adminToken }));
      expect(deleteRes.status).toBe(200);
      expect(String(deleteRes.body.data.deletedId)).toBe(String(ruleId));
    });

    test('F8-T1-03: Coupons CRUD lifecycle and public checkout POST /api/coupons/validate capping', async () => {
      const { token: adminToken } = createAdminJwt();
      const { token: userToken } = createUserJwt();

      const createRes = await request(app)
        .post('/api/coupons')
        .set(authedHeaders({ token: adminToken }))
        .send({
          code: 'summer20',
          discountType: 'percentage',
          discountValue: 20,
          maxDiscountAmount: 5000,
          minBookingAmount: 10000,
          validUntil: '2027-12-31T00:00:00Z',
        });
      expect(createRes.status).toBe(201);
      expect(createRes.body.data.code).toBe('SUMMER20');
      const couponId = createRes.body.data._id;

      const dupRes = await request(app)
        .post('/api/coupons')
        .set(authedHeaders({ token: adminToken }))
        .send({
          code: 'SUMMER20',
          discountType: 'percentage',
          discountValue: 10,
          validUntil: '2027-12-31T00:00:00Z',
        });
      expect(dupRes.status).toBe(400);

      const validateRes = await request(app)
        .post('/api/coupons/validate')
        .set(authedHeaders({ token: userToken }))
        .send({ code: 'summer20', bookingAmount: 40000 });
      expect(validateRes.status).toBe(200);
      expect(validateRes.body.data.discountAmount).toBe(5000);
      expect(validateRes.body.data.finalAmount).toBe(35000);

      await request(app)
        .patch(`/api/coupons/${couponId}/toggle`)
        .set(authedHeaders({ token: adminToken }));

      const inactiveRes = await request(app)
        .post('/api/coupons/validate')
        .set(authedHeaders({ token: userToken }))
        .send({ code: 'SUMMER20', bookingAmount: 40000 });
      expect(inactiveRes.status).toBe(400);
    });

    test('F8-T1-04: GET /api/admin/bookings filters by schema user field and populates user', async () => {
      const { token: adminToken } = createAdminJwt();
      const { user } = createUserJwt({ email: 'ali@bookings.test', fullname: { firstname: 'Ali', lastname: 'Khan' } });

      await models.Booking.create({
        bookingReference: 'HBK-123',
        user: user._id,
        status: 'confirmed',
        pricing: { totalAmount: 25000, currency: 'PKR' },
      });

      const res = await request(app)
        .get(`/api/admin/bookings?userId=${user._id}&status=confirmed`)
        .set(authedHeaders({ token: adminToken }));

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(models.Booking.find).toHaveBeenCalledWith(
        expect.objectContaining({
          user: user._id,
          status: 'confirmed',
        })
      );
      expect(res.body.data.bookings).toHaveLength(1);
      expect(res.body.data.bookings[0].user.email).toBe('ali@bookings.test');
    });

    test('F8-T1-05: GET /api/admin/users filters by schema status field and strips password projection', async () => {
      const { token: adminToken } = createAdminJwt();
      createUserJwt({ email: 'active@user.test', status: 'active', role: 'user', password: '$2a$10$secretpasswordhash' });

      const res = await request(app)
        .get('/api/admin/users?status=active&role=user')
        .set(authedHeaders({ token: adminToken }));

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(models.User.find).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'active', role: 'user' })
      );
      expect(res.body.data.users.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data.users[0].password).toBeUndefined();
    });

    test('F8-T1-06: GET /api/admin/reports/export exports payments CSV with headers and PKR amounts', async () => {
      const { token: adminToken } = createAdminJwt();
      const { user } = createUserJwt({ email: 'payer@test.com', fullname: { firstname: 'Sana', lastname: 'Tariq' } });
      const booking = await models.Booking.create({ bookingId: 'BK_EXP_1', user: user._id });
      await models.Payment.create({
        paymentId: 'PAY_EXP_1',
        transactionId: 'TXN_EXP_1',
        userId: user._id,
        bookingId: booking._id,
        amount: 45000,
        paymentMethod: 'HBLPay',
        status: 'completed',
      });

      const res = await request(app)
        .get('/api/admin/reports/export?type=payments&format=csv')
        .set(authedHeaders({ token: adminToken }));

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/text\/csv/);
      expect(res.headers['content-disposition']).toMatch(/attachment; filename="payments_export_/);
      expect(res.text).toContain('Transaction ID,User Name,Email,Booking ID,Amount,Payment Method,Status,Payment Date');
      expect(res.text).toContain('TXN_EXP_1');
      expect(res.text).toContain('PKR 45000');
    });
  });

  // ==========================================================================
  // Tier 2: Boundary, Schema-Parity & Security Edge Cases (7 cases)
  // ==========================================================================
  describe('Tier 2 — Boundary, Schema-Parity & Security Edge Cases', () => {
    test('F8-T2-01: GET/PUT/DELETE /api/admin/users/:userId use user & status schema fields and block deleting active-booking users', async () => {
      const { token: adminToken } = createAdminJwt();
      const { token: superAdminToken } = createSuperAdminJwt();
      const { user } = createUserJwt({ email: 'target@user.test', status: 'active' });

      await models.Booking.create({
        user: user._id,
        bookingReference: 'BK-ACTIVE-1',
        status: 'confirmed',
        pricing: { totalAmount: 30000, currency: 'PKR' },
      });

      const detailRes = await request(app)
        .get(`/api/admin/users/${user._id}`)
        .set(authedHeaders({ token: adminToken }));
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.data.stats.totalBookings).toBe(1);

      const statusRes = await request(app)
        .put(`/api/admin/users/${user._id}/status`)
        .set(authedHeaders({ token: adminToken }))
        .send({ isActive: false, reason: 'Fraud check' });
      expect(statusRes.status).toBe(200);
      expect(statusRes.body.data.status).toBe('inactive');

      const delActiveRes = await request(app)
        .delete(`/api/admin/users/${user._id}`)
        .set(authedHeaders({ token: superAdminToken }))
        .send({ reason: 'Cleanup attempt' });
      expect(delActiveRes.status).toBe(400);
      expect(delActiveRes.body.message).toMatch(/active bookings/i);
    });

    test('F8-T2-02: GET /api/admin/reports/export supports bookings & hotels and escapes CSV formula injection', async () => {
      const { token: adminToken } = createAdminJwt();
      const { user } = createUserJwt({
        email: 'sara@test.com',
        fullname: { firstname: 'Sara', lastname: 'Ali' },
      });

      await models.Booking.create({
        bookingId: 'BK-CSV-1',
        user: user._id,
        status: 'confirmed',
        hotelBooking: {
          hotelName: '=CMD|calc!A0',
          hotelAddress: { city: 'Lahore' },
          checkIn: new Date('2026-12-01'),
          checkOut: new Date('2026-12-03'),
        },
        pricing: { totalAmount: 30000, currency: 'PKR' },
      });

      await models.Hotel.create({
        name: 'Pearl Continental',
        location: { city: 'Lahore', area: 'Mall Road' },
        isActive: true,
        isDeleted: false,
      });

      const bkRes = await request(app)
        .get('/api/admin/reports/export?type=bookings&format=csv')
        .set(authedHeaders({ token: adminToken }));
      expect(bkRes.status).toBe(200);
      expect(bkRes.text).toContain('Sara Ali');
      expect(bkRes.text).toContain('sara@test.com');
      expect(bkRes.text).toContain("'=CMD|calc!A0");
      expect(bkRes.text).toContain('PKR 30000');

      const hotelRes = await request(app)
        .get('/api/admin/reports/export?type=hotels&format=csv')
        .set(authedHeaders({ token: adminToken }));
      expect(hotelRes.status).toBe(200);
      expect(hotelRes.text).toContain('Pearl Continental');
    });

    test('F8-T2-03: Suspended admin JWT is rejected with 403 across admin & bookingManagement routes', async () => {
      const { token: suspendedAdminToken } = createAdminJwt({ status: 'suspended' });
      const fakeId = new mongoose.Types.ObjectId().toString();

      const dashRes = await request(app)
        .get('/api/admin/dashboard')
        .set(authedHeaders({ token: suspendedAdminToken }));
      expect([401, 403]).toContain(dashRes.status);

      const modRes = await request(app)
        .put(`/api/bookings/${fakeId}/modify`)
        .set(authedHeaders({ token: suspendedAdminToken }))
        .send({ reason: 'Test' });
      expect([401, 403]).toContain(modRes.status);
    });

    test('F8-T2-04: GET /api/admin/certification-logs/download enforces admin RBAC and redacts HBX secrets & PII', async () => {
      await certificationLogger.addLog({
        step: 'BOOKING',
        request: {
          url: 'https://api-mtls.test.hotelbeds.com/hotel-api/1.0/bookings',
          headers: {
            'Api-key': 'qa_hb_api_key_secret',
            'X-Signature': 'deadbeef1234567890',
            Accept: 'application/json',
          },
          body: {
            holder: { name: 'John', surname: 'Doe', email: 'john@doe.com', phone: '+923001112223' },
          },
        },
        response: { status: 200, body: { booking: { reference: 'HBX-CERT-1' } } },
      });

      const unauth = await request(app)
        .get('/api/admin/certification-logs/download')
        .set(authedHeaders());
      expect(unauth.status).toBe(401);

      const { token: userToken } = createUserJwt();
      const nonAdmin = await request(app)
        .get('/api/admin/certification-logs/download')
        .set(authedHeaders({ token: userToken }));
      expect(nonAdmin.status).toBe(403);

      const { token: adminToken } = createAdminJwt();
      const adminRes = await request(app)
        .get('/api/admin/certification-logs/download')
        .set(authedHeaders({ token: adminToken }));
      expect(adminRes.status).toBe(200);
      expect(adminRes.headers['content-disposition']).toContain('hotelbeds_certification_logs.json');
      expect(adminRes.text).not.toContain('qa_hb_api_key_secret');
      expect(adminRes.text).not.toContain('deadbeef1234567890');
      expect(adminRes.text).toContain('[REDACTED]');
      expect(adminRes.text).toContain('HBX-CERT-1');
    });

    test('F8-T2-05: Admin, Markup, and Coupon search escape ReDoS/invalid regex and allowlist sortBy', async () => {
      const { token: adminToken } = createAdminJwt();

      const redosUsers = await request(app)
        .get('/api/admin/users?search=' + encodeURIComponent('((((a+)+)+)+)$'))
        .set(authedHeaders({ token: adminToken }));
      expect(redosUsers.status).toBe(200);

      const badMarkupSearch = await request(app)
        .get('/api/markups?search=' + encodeURIComponent('[unclosed'))
        .set(authedHeaders({ token: adminToken }));
      expect(badMarkupSearch.status).toBe(200);

      const badCouponSearch = await request(app)
        .get('/api/coupons?search=' + encodeURIComponent('[unclosed'))
        .set(authedHeaders({ token: adminToken }));
      expect(badCouponSearch.status).toBe(200);

      const badSortBookings = await request(app)
        .get('/api/admin/bookings?sortBy=__proto__')
        .set(authedHeaders({ token: adminToken }));
      expect(badSortBookings.status).toBe(200);
    });

    test('F8-T2-06: Coupon validation enforces expiry, usageLimit, minBookingAmount, and non-negative fixed cap', async () => {
      const { token: userToken } = createUserJwt();

      await models.Coupon.create({
        code: 'EXPIRED10',
        discountType: 'percentage',
        discountValue: 10,
        isActive: true,
        validFrom: new Date('2024-01-01'),
        validUntil: new Date('2024-12-31'),
      });
      const expRes = await request(app)
        .post('/api/coupons/validate')
        .set(authedHeaders({ token: userToken }))
        .send({ code: 'EXPIRED10', bookingAmount: 5000 });
      expect(expRes.status).toBe(400);

      await models.Coupon.create({
        code: 'MAXEDOUT',
        discountType: 'percentage',
        discountValue: 10,
        isActive: true,
        usageLimit: 5,
        usedCount: 5,
        validFrom: new Date('2024-01-01'),
        validUntil: new Date('2028-01-01'),
      });
      const limitRes = await request(app)
        .post('/api/coupons/validate')
        .set(authedHeaders({ token: userToken }))
        .send({ code: 'MAXEDOUT', bookingAmount: 5000 });
      expect(limitRes.status).toBe(400);

      await models.Coupon.create({
        code: 'MIN10K',
        discountType: 'fixed_amount',
        discountValue: 1000,
        minBookingAmount: 10000,
        isActive: true,
        validFrom: new Date('2024-01-01'),
        validUntil: new Date('2028-01-01'),
      });
      const minRes = await request(app)
        .post('/api/coupons/validate')
        .set(authedHeaders({ token: userToken }))
        .send({ code: 'MIN10K', bookingAmount: 5000 });
      expect(minRes.status).toBe(400);

      await models.Coupon.create({
        code: 'FIXED5K',
        discountType: 'fixed_amount',
        discountValue: 5000,
        minBookingAmount: 0,
        isActive: true,
        validFrom: new Date('2024-01-01'),
        validUntil: new Date('2028-01-01'),
      });
      const capRes = await request(app)
        .post('/api/coupons/validate')
        .set(authedHeaders({ token: userToken }))
        .send({ code: 'FIXED5K', bookingAmount: 3000 });
      expect(capRes.status).toBe(200);
      expect(capRes.body.data.discountAmount).toBe(3000);
      expect(capRes.body.data.finalAmount).toBe(0);
    });

    test('F8-T2-07: Blacklisted admin JWT is immediately revoked on subsequent requests', async () => {
      const { token: adminToken } = createAdminJwt();

      const logoutRes = await request(app)
        .post('/users/logout')
        .set(authedHeaders({ token: adminToken }));
      expect(logoutRes.status).toBe(200);

      const postLogout = await request(app)
        .get('/api/admin/dashboard')
        .set(authedHeaders({ token: adminToken }));
      expect(postLogout.status).toBe(401);
    });
  });
});
