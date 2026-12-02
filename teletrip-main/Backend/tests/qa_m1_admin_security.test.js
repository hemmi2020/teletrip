const request = require('supertest');
const harness = require('./helpers/m1TestHarness');

const {
  app,
  models,
  connectToDbMock,
  createChainableQuery,
  resetModelDefaults,
  makeJwt,
  makeSiteAccessToken,
  nextIp
} = harness;

const certificationLogger = require('../services/certificationLogger');
const exportService = require('../services/export.service');

describe('M1 Admin Security, Certification Logs, Export, Bulk Actions, Coupon/Markup/Reports/Financial', () => {
  const adminId = '507f1f77bcf86cd799439001';
  const regularUserId = '507f1f77bcf86cd799439002';
  const targetUserId = '507f1f77bcf86cd799439003';
  const hotelId = '507f1f77bcf86cd799439004';
  const bookingId = '507f1f77bcf86cd799439005';
  const paymentId = '507f1f77bcf86cd799439006';

  beforeEach(() => {
    resetModelDefaults();
    process.env.SITE_ACCESS_ENABLED = 'true';
  });

  afterAll(() => {
    expect(connectToDbMock).toHaveBeenCalledTimes(1);
    expect(require('mongoose').connection.readyState).toBe(0);
  });

  function mockAuthRole(role = 'admin', userId = adminId) {
    models.userModel.findById.mockImplementation((id) => {
      if (String(id) === String(userId)) {
        return createChainableQuery({
          _id: userId,
          id: userId,
          email: `${role}@telitrip.com`,
          status: 'active',
          role,
          fullname: { firstname: 'Admin', lastname: 'User' },
          isPasswordChangedAfter: () => false
        });
      }
      return createChainableQuery(null);
    });
  }

  describe('C2: Certification Logs Auth & Redaction', () => {
    it('GET /api/admin/certification-logs/download rejects unauthenticated (401) and non-admin (403) callers', async () => {
      const noAuth = await request(app)
        .get('/api/admin/certification-logs/download')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken());
      expect(noAuth.status).toBe(401);

      mockAuthRole('user', regularUserId);
      const nonAdmin = await request(app)
        .get('/api/admin/certification-logs/download')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(regularUserId)}`);
      expect(nonAdmin.status).toBe(403);
    });

    it('certificationLogger redacts Api-key, X-Signature, and guest PII while preserving audit_certification_logs.js fields', async () => {
      await certificationLogger.addLog({
        step: 'BOOKING',
        request: {
          url: 'https://api.test.hotelbeds.com/hotel-api/1.0/bookings',
          headers: {
            'Api-key': 'SECRET-API-KEY-123',
            'X-Signature': 'SECRET-SIG-XYZ',
            Accept: 'application/json'
          },
          body: {
            source: 'live-api',
            holder: { name: 'John', surname: 'Doe', email: 'john@doe.com', phone: '12345678' },
            rooms: [{ rateKey: 'RK1', paxes: [{ roomId: 1, type: 'AD', age: 30, name: 'John', surname: 'Doe' }] }]
          }
        },
        response: {
          status: 200,
          body: { booking: { reference: 'HBX-999-1', cancellationReference: 'CAN-1' } }
        }
      });

      const createdEntry = models.certificationLogModel.create.mock.calls[0][0];
      expect(createdEntry.request.headers['Api-key']).toBe('[REDACTED]');
      expect(createdEntry.request.headers['X-Signature']).toBe('[REDACTED]');
      expect(createdEntry.request.headers.Accept).toBe('application/json');
      expect(createdEntry.request.body.source).toBe('live-api');
      expect(createdEntry.request.body.holder.name).toBe('[REDACTED]');
      expect(createdEntry.request.body.rooms[0].paxes[0].age).toBe(30);
      expect(createdEntry.request.body.rooms[0].paxes[0].name).toBe('[REDACTED]');
      expect(createdEntry.response.body.booking.reference).toBe('HBX-999-1');

      mockAuthRole('admin');
      models.certificationLogModel.find.mockImplementationOnce(() => createChainableQuery([createdEntry]));
      const res = await request(app)
        .get('/api/admin/certification-logs/download')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`);

      expect(res.status).toBe(200);
      expect(res.text).not.toContain('SECRET-API-KEY-123');
      expect(res.text).not.toContain('SECRET-SIG-XYZ');
      expect(res.text).toContain('HBX-999-1');
    });
  });

  describe('H9: Admin Broken Endpoints, Schemas, Export & Bulk Actions', () => {
    it('GET /api/admin/reports/export supports hotels export and escapes CSV formula injection', async () => {
      mockAuthRole('admin');
      models.hotelModel.find.mockImplementationOnce(() =>
        createChainableQuery([
          {
            name: '=cmd|"/C calc"!A0',
            location: { city: 'Lahore', country: 'Pakistan' },
            contactInfo: { email: 'h@example.com', phone: '+923001234567' },
            rating: 5,
            isActive: true,
            isFeatured: false,
            createdAt: new Date('2026-01-01T00:00:00Z')
          }
        ])
      );

      const res = await request(app)
        .get('/api/admin/reports/export?type=hotels&format=csv')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.text).toContain(`"'=cmd|""/C calc""!A0"`);
    });

    it('exportService.generateSummaryReport uses user.status="active" and pricing.totalAmount', async () => {
      models.userModel.aggregate.mockResolvedValueOnce([{ totalUsers: 5, activeUsers: 4 }]);
      models.bookingModel.aggregate.mockResolvedValueOnce([{ totalBookings: 2, totalRevenue: 25000 }]);
      models.paymentModel.aggregate.mockResolvedValueOnce([{ totalPayments: 2, totalPaid: 25000 }]);

      const result = await exportService.generateSummaryReport('csv');
      expect(result.data).toContain('PKR 25000');
      const userAggPipeline = models.userModel.aggregate.mock.calls[0][0];
      expect(JSON.stringify(userAggPipeline)).toContain('$status');
      const bookingAggPipeline = models.bookingModel.aggregate.mock.calls[0][0];
      expect(JSON.stringify(bookingAggPipeline)).toContain('$pricing.totalAmount');
    });

    it('GET /api/admin/users/:userId avoids TDZ ReferenceError and queries Booking with { user } and Payment with ObjectId', async () => {
      models.userModel.findById.mockImplementation((id) => {
        if (String(id) === adminId) {
          return createChainableQuery({
            _id: adminId,
            status: 'active',
            role: 'admin',
            isPasswordChangedAfter: () => false
          });
        }
        if (String(id) === targetUserId) {
          return createChainableQuery({
            _id: targetUserId,
            email: 'target@example.com',
            status: 'active',
            toObject: () => ({ _id: targetUserId, email: 'target@example.com', status: 'active' })
          });
        }
        return createChainableQuery(null);
      });

      const res = await request(app)
        .get(`/api/admin/users/${targetUserId}`)
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`);

      expect(res.status).toBe(200);
      expect(models.bookingModel.countDocuments).toHaveBeenCalledWith({ user: targetUserId });
      const paymentAggMatch = models.paymentModel.aggregate.mock.calls[0][0][0].$match;
      expect(paymentAggMatch.userId).toBeInstanceOf(require('mongoose').Types.ObjectId);
    });

    it('PUT /users/:userId/status and PUT /hotels/:hotelId/status support both { isActive } and { status } payloads', async () => {
      mockAuthRole('admin');
      models.userModel.findByIdAndUpdate.mockImplementationOnce(() =>
        createChainableQuery({ _id: targetUserId, email: 't@example.com', status: 'inactive' })
      );

      const userStatusRes = await request(app)
        .put(`/api/admin/users/${targetUserId}/status`)
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`)
        .send({ isActive: false, reason: 'Policy check' });
      expect(userStatusRes.status).toBe(200);
      expect(models.userModel.findByIdAndUpdate).toHaveBeenCalledWith(
        targetUserId,
        expect.objectContaining({ status: 'inactive' }),
        expect.any(Object)
      );

      models.hotelModel.findByIdAndUpdate.mockImplementationOnce(() =>
        createChainableQuery({ _id: hotelId, name: 'Pearl', isActive: false })
      );
      const hotelStatusRes = await request(app)
        .put(`/api/admin/hotels/${hotelId}/status`)
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`)
        .send({ status: 'rejected', reason: 'Incomplete' });
      expect(hotelStatusRes.status).toBe(200);
      expect(models.hotelModel.findByIdAndUpdate).toHaveBeenCalledWith(
        hotelId,
        expect.objectContaining({ isActive: false }),
        expect.any(Object)
      );
    });

    it('bulkUpdateUsers, bulkUpdateHotels, and bulkExport enforce schema fields, MongoId validation, projection, and CSV escaping', async () => {
      mockAuthRole('admin');

      const badBulk = await request(app)
        .post('/api/admin/users/bulk/activate')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`)
        .send({ userIds: ['not-a-mongo-id'] });
      expect(badBulk.status).toBe(400);

      await request(app)
        .post('/api/admin/users/bulk/deactivate')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`)
        .send({ userIds: [targetUserId] });
      expect(models.userModel.updateMany).toHaveBeenCalledWith(
        { _id: { $in: [targetUserId] } },
        expect.objectContaining({ status: 'inactive' })
      );

      const userExportQuery = createChainableQuery([
        { _id: targetUserId, email: '=evil()', status: 'active' }
      ]);
      models.userModel.find.mockImplementationOnce(() => userExportQuery);

      const exportRes = await request(app)
        .post('/api/admin/export/bulk')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`)
        .send({ type: 'users', ids: [targetUserId] });
      expect(exportRes.status).toBe(200);
      expect(userExportQuery.select).toHaveBeenCalledWith(expect.stringContaining('-password'));
      expect(exportRes.text).toContain(`"'=evil()"`);
    });

    it('DELETE /api/admin/users/:userId enforces active-booking guard with { user } and soft-deletes using schema fields', async () => {
      mockAuthRole('super_admin');
      models.bookingModel.countDocuments.mockResolvedValueOnce(1);

      const blockedRes = await request(app)
        .delete(`/api/admin/users/${targetUserId}`)
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`)
        .send({ reason: 'Cleanup' });
      expect(blockedRes.status).toBe(400);
      expect(models.bookingModel.countDocuments).toHaveBeenCalledWith({
        user: targetUserId,
        status: { $in: ['pending', 'confirmed', 'on_hold'] }
      });

      models.bookingModel.countDocuments.mockResolvedValueOnce(0);
      models.userModel.findById.mockImplementation((id) => {
        if (String(id) === adminId) {
          return createChainableQuery({ _id: adminId, status: 'active', role: 'super_admin', isPasswordChangedAfter: () => false });
        }
        return createChainableQuery({ _id: targetUserId, status: 'active', role: 'user' });
      });

      const okRes = await request(app)
        .delete(`/api/admin/users/${targetUserId}`)
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`)
        .send({ reason: 'Account closure' });
      expect(okRes.status).toBe(200);
      expect(models.userModel.findByIdAndUpdate).toHaveBeenCalledWith(
        targetUserId,
        expect.objectContaining({ status: 'inactive', isDeleted: true })
      );
    });
  });

  describe('M6: ReDoS Escaping, Mass Assignment, Coupon/Markup/Reports/Financial Validation', () => {
    it('escapes regex metacharacters and allowlists sortBy on admin listings', async () => {
      mockAuthRole('admin');
      const res = await request(app)
        .get('/api/admin/users?search=(.*)%2B&sortBy=$where&sortOrder=asc')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`);
      expect(res.status).toBe(200);
      const queryArg = models.userModel.find.mock.calls[0][0];
      expect(queryArg.$or[0]['fullname.firstname'].$regex).toBe('\\(\\.\\*\\)\\+');
      const chain = models.userModel.find.mock.results[0].value;
      expect(chain.sort).toHaveBeenCalledWith({ createdAt: 1 });

      const badDateUsers = await request(app)
        .get('/api/admin/users?dateFrom=invalid-date')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`);
      expect(badDateUsers.status).toBe(400);
    });

    it('rejects invalid MongoId / negative values on coupon & markup routes while keeping POST /api/coupons/validate accessible', async () => {
      mockAuthRole('admin');
      const badCoupon = await request(app)
        .delete('/api/coupons/invalid-id')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`);
      expect(badCoupon.status).toBe(400);

      const badMarkup = await request(app)
        .post('/api/markups')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`)
        .send({ name: 'Test', markupValue: -5 });
      expect(badMarkup.status).toBe(400);

      models.couponModel.findOne.mockImplementationOnce(() =>
        createChainableQuery({
          code: 'SAVE10',
          isActive: true,
          discountType: 'percentage',
          discountValue: 10,
          currency: 'PKR',
          validFrom: new Date(Date.now() - 60000),
          validUntil: new Date(Date.now() + 60000)
        })
      );
      const validateRes = await request(app)
        .post('/api/coupons/validate')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .send({ code: 'SAVE10', bookingAmount: 1000 });
      expect(validateRes.status).toBe(200);
      expect(validateRes.body.data.finalAmount).toBe(900);
    });

    it('reports & financial routes guard Invalid Date, use pricing.totalAmount, user.status=active, and refund.refundStatus', async () => {
      mockAuthRole('admin');
      const badDateRes = await request(app)
        .get('/api/reports/revenue?startDate=not-a-date')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`);
      expect(badDateRes.status).toBe(400);

      models.bookingModel.find.mockImplementationOnce(() =>
        createChainableQuery([
          { _id: bookingId, bookingType: 'hotel', pricing: { totalAmount: 12000 }, status: 'confirmed' }
        ])
      );
      const revRes = await request(app)
        .get('/api/reports/revenue')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`);
      expect(revRes.status).toBe(200);
      expect(revRes.body.data.totalRevenue).toBe(12000);

      await request(app)
        .get('/api/reports/user-activity')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`);
      expect(models.userModel.countDocuments).toHaveBeenCalledWith({
        status: 'active',
        isDeleted: { $ne: true }
      });

      const badRefundAction = await request(app)
        .post(`/api/financial/refunds/${paymentId}/invalidAction`)
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`);
      expect(badRefundAction.status).toBe(400);

      models.paymentModel.findByIdAndUpdate.mockImplementationOnce(() => createChainableQuery(null));
      const notFoundRefund = await request(app)
        .post(`/api/financial/refunds/${paymentId}/approve`)
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`);
      expect(notFoundRefund.status).toBe(404);
      expect(models.paymentModel.findByIdAndUpdate).toHaveBeenCalledWith(
        paymentId,
        expect.objectContaining({
          $set: expect.objectContaining({ 'refund.refundStatus': 'processed' })
        }),
        { new: true }
      );
    });

    it('markPayOnSiteAsPaid writes booking.payment.status="completed" and invokes sendPaymentConfirmation; SupportTicket uses userId & sends assignment/response notifications', async () => {
      mockAuthRole('admin');
      const notificationService = require('../services/notification.service');
      const emailService = require('../services/email.service');
      const payConfSpy = jest.spyOn(notificationService, 'sendPaymentConfirmation');
      const assignSpy = jest.spyOn(notificationService, 'sendTicketAssignmentNotification');
      const respSpy = jest.spyOn(notificationService, 'sendTicketResponseNotification');
      const templatedSpy = jest.spyOn(emailService, 'sendTemplatedEmail').mockResolvedValue({ success: true });

      const paymentDoc = {
        _id: paymentId,
        paymentId: 'PAY_POS_1',
        bookingId,
        amount: 25000,
        currency: 'PKR',
        paymentMethod: 'pay_on_site',
        status: 'pending',
        isDeleted: false,
        metadata: {},
        updateOne: jest.fn(async () => ({ modifiedCount: 1 })),
        toObject: function () { return { ...this }; }
      };
      models.paymentModel.findOne.mockImplementationOnce(() => createChainableQuery(paymentDoc));
      models.bookingModel.findById.mockImplementationOnce(() =>
        createChainableQuery({
          _id: bookingId,
          bookingReference: 'TT-POS-1',
          user: { email: 'guest@example.com', fullname: { firstname: 'Ali', lastname: 'Khan' } },
          hotelBooking: { hotelName: 'Pearl' }
        })
      );

      const markPaidRes = await request(app)
        .put(`/api/admin/payments/${paymentId}/mark-paid`)
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`)
        .send({ transactionId: 'TXN_CASH_1' });

      expect(markPaidRes.status).toBe(200);
      expect(models.bookingModel.findByIdAndUpdate).toHaveBeenCalledWith(
        bookingId,
        expect.objectContaining({
          status: 'confirmed',
          'payment.status': 'completed',
          'payment.paidAmount': 25000
        })
      );
      expect(payConfSpy).toHaveBeenCalledTimes(1);

      const ticketId = '507f1f77bcf86cd799439070';
      const assigneeId = '507f1f77bcf86cd799439071';
      models.supportTicketModel.findById.mockImplementationOnce(() =>
        createChainableQuery({
          _id: ticketId,
          ticketNumber: 'TK-100',
          assignedTo: null
        })
      );
      models.supportTicketModel.findByIdAndUpdate.mockImplementationOnce(() =>
        createChainableQuery({
          _id: ticketId,
          ticketNumber: 'TK-100',
          subject: 'Help',
          priority: 'high',
          category: 'booking',
          userId: { fullname: { firstname: 'Sara', lastname: 'Ali' }, email: 'sara@example.com' },
          assignedTo: { _id: assigneeId, fullname: { firstname: 'Agent', lastname: 'One' }, email: 'agent@telitrip.com' }
        })
      );

      const assignRes = await request(app)
        .put(`/api/admin/support/tickets/${ticketId}`)
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`)
        .send({ assignedTo: assigneeId, status: 'in_progress' });

      expect(assignRes.status).toBe(200);
      expect(assignSpy).toHaveBeenCalledTimes(1);
      const updPopulateCalls = models.supportTicketModel.findByIdAndUpdate.mock.results[0].value.populate.mock.calls;
      expect(JSON.stringify(updPopulateCalls)).toContain('userId');

      const ticketDoc = {
        _id: ticketId,
        ticketNumber: 'TK-100',
        subject: 'Help',
        userId: { fullname: { firstname: 'Sara', lastname: 'Ali' }, email: 'sara@example.com' },
        responses: [],
        save: jest.fn(async () => {}),
        populate: jest.fn(async function () { return this; })
      };
      models.supportTicketModel.findById.mockImplementationOnce(() => createChainableQuery(ticketDoc));

      const respRes = await request(app)
        .post(`/api/admin/support/tickets/${ticketId}/responses`)
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`)
        .send({ message: 'We have resolved your issue.', isInternal: false });

      expect(respRes.status).toBe(200);
      expect(respSpy).toHaveBeenCalledTimes(1);
      expect(ticketDoc.populate).toHaveBeenCalledWith(
        expect.arrayContaining([expect.objectContaining({ path: 'userId', select: 'fullname email' })])
      );

      const RealSupportTicket = jest.requireActual('../models/supportticket.model');
      expect(RealSupportTicket.schema.path('userId').options.ref).toBe('user');
      expect(RealSupportTicket.schema.path('bookingId').options.ref).toBe('booking');

      payConfSpy.mockRestore();
      assignSpy.mockRestore();
      respSpy.mockRestore();
      templatedSpy.mockRestore();
    });

    it('getHotelDetails queries hotelBooking.hotelId & Review.hotelId; getAllPayments filters paymentMethod; financial/export avoid Payment.populate("bookingId")', async () => {
      mockAuthRole('admin');
      models.hotelModel.findById.mockImplementationOnce(() =>
        createChainableQuery({ _id: hotelId, name: 'Test Hotel', toObject: () => ({ _id: hotelId, name: 'Test Hotel' }) })
      );

      const hotelRes = await request(app)
        .get(`/api/admin/hotels/${hotelId}`)
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`);
      expect(hotelRes.status).toBe(200);
      expect(models.bookingModel.countDocuments).toHaveBeenCalledWith({ 'hotelBooking.hotelId': String(hotelId) });
      expect(models.reviewModel.countDocuments).toHaveBeenCalledWith({ hotelId });

      await request(app)
        .get('/api/admin/payments?method=pay_on_site')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`);
      expect(models.paymentModel.find).toHaveBeenCalledWith(expect.objectContaining({ paymentMethod: 'pay_on_site' }));

      models.paymentModel.find.mockImplementationOnce(() =>
        createChainableQuery([
          {
            _id: paymentId,
            bookingId,
            amount: 10000,
            status: 'refunded',
            userId: { fullname: { firstname: 'Ali', lastname: 'Khan' } },
            refund: { amount: 9000, reason: 'Cancelled early', refundStatus: 'pending' }
          }
        ])
      );
      models.bookingModel.find.mockImplementationOnce(() =>
        createChainableQuery([{ _id: bookingId, bookingReference: 'TT-REF-9000' }])
      );

      const refundsRes = await request(app)
        .get('/api/financial/refunds')
        .set('X-Forwarded-For', nextIp())
        .set('x-site-access-token', makeSiteAccessToken())
        .set('Authorization', `Bearer ${makeJwt(adminId)}`);
      expect(refundsRes.status).toBe(200);
      expect(refundsRes.body.data[0].amount).toBe(9000);
      expect(refundsRes.body.data[0].reason).toBe('Cancelled early');
      expect(refundsRes.body.data[0].bookingId).toBe('TT-REF-9000');

      const expPayChain = createChainableQuery([]);
      models.paymentModel.find.mockImplementationOnce(() => expPayChain);
      await exportService.exportPayments('csv');
      const expPopCalls = expPayChain.populate.mock.calls.map((c) => c[0]);
      expect(expPopCalls).not.toContain('bookingId');
    });
  });
});
