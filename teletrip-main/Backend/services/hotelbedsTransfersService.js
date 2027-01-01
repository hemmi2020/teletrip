const axios = require('axios');
const crypto = require('crypto');
const currencyService = require('./currency.service');

class HotelbedsTransfersService {
  constructor() {
    this._defaultApiKey = process.env.TRANSFERS_API_KEY || process.env.HOTELBEDS_API_KEY;
    this._defaultSecret = process.env.TRANSFERS_SECRET || process.env.HOTELBEDS_SECRET;

    this.client = axios.create({ baseURL: this.baseURL, timeout: 25000 });
    this.client.interceptors.request.use(config => {
      const { apiKey, secret } = this.assertCredentials();
      config.baseURL = this.baseURL;
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = crypto.createHash('sha256').update(apiKey + secret + timestamp).digest('hex');
      config.headers['Api-key'] = apiKey;
      config.headers['X-Signature'] = signature;
      config.headers['Accept'] = 'application/json';
      return config;
    });
  }

  assertCredentials() {
    const apiKey = process.env.TRANSFERS_API_KEY || process.env.HOTELBEDS_API_KEY;
    const secret = process.env.TRANSFERS_SECRET || process.env.HOTELBEDS_SECRET;
    if (!apiKey || !secret) {
      const err = new Error('Transfer service API credentials not configured');
      err.status = 503;
      throw err;
    }
    return { apiKey, secret };
  }

  get baseURL() {
    if (process.env.TRANSFERS_BASE_URL) {
      return process.env.TRANSFERS_BASE_URL.replace(/\/+$/, '');
    }
    const isLive = (process.env.HOTELBEDS_ENV || 'test').toLowerCase() === 'live';
    return isLive
      ? 'https://api.hotelbeds.com/transfer-api/1.0'
      : 'https://api.test.hotelbeds.com/transfer-api/1.0';
  }

  async searchTransfers(searchParams) {
    console.log('\n>>> HotelbedsTransfersService.searchTransfers called');
    console.log('Search Params:', JSON.stringify(searchParams, null, 2));
    
    try {
      const url = `/availability/${searchParams.language || 'en'}/from/${searchParams.fromType}/${searchParams.fromCode}/to/${searchParams.toType}/${searchParams.toCode}/${searchParams.outbound}${searchParams.inbound ? `/${searchParams.inbound}` : ''}/${searchParams.adults || 1}/${searchParams.children || 0}/${searchParams.infants || 0}`;
      
      console.log('Full API URL:', this.baseURL + url);
      console.log('Making GET request to Hotelbeds Transfers API...');
      
      const { data } = await this.client.get(url);
      
      console.log('API Response received successfully');
      const serviceCount = data.services?.length || 0;
      console.log('Services found:', serviceCount);

      if (serviceCount === 0) {
        return {
          search: data.search,
          transfers: []
        };
      }
      
      return {
        search: data.search,
        transfers: data.services?.map(service => ({
          id: service.id,
          rateKey: service.rateKey,
          direction: service.direction,
          transferType: service.transferType,
          vehicle: service.vehicle?.name,
          vehicleCode: service.vehicle?.code,
          category: service.category?.name,
          categoryCode: service.category?.code,
          pickupInformation: service.pickupInformation,
          mustCheckPickupTime: Boolean(service.pickupInformation?.pickup?.checkPickup?.mustCheckPickupTime),
          checkPickup: service.pickupInformation?.pickup?.checkPickup || null,
          extras: service.extras || [],
          price: { amount: service.price?.totalAmount, currency: service.price?.currencyId },
          minPaxCapacity: service.minPaxCapacity,
          maxPaxCapacity: service.maxPaxCapacity,
          vehiclesNumber: Number(service.vehiclesNumber) || 1,
          contentName: service.content?.name || null,
          content: service.content,
          cancellationPolicies: service.cancellationPolicies,
          images: service.content?.images?.map(img => img.url) || [],
          transferDetails: service.content?.transferDetailInfo || [],
          remarks: service.content?.transferRemarks || [],
          description: service.content?.description || service.content?.vehicle?.description || '',
          factsheetId: service.content?.factsheetId ?? service.factsheetId ?? null
        })) || []
      };
    } catch (error) {
      console.error('Hotelbeds Transfers API call failed:', error.message);
      throw error;
    }
  }

  async getTransferDetails(transferCode, searchId, language = 'en') {
    this.assertCredentials();
    try {
      const { data } = await this.client.get(
        `/routes/${encodeURIComponent(language)}/${encodeURIComponent(transferCode)}?searchId=${encodeURIComponent(searchId)}`
      );
      if (data && (data.code || data.vehicle || data.services || data.transfer)) {
        return data;
      }
      if (process.env.NODE_ENV === 'production') {
        const err = new Error('Transfer details unavailable from supplier');
        err.status = 502;
        throw err;
      }
      return {
        code: transferCode,
        vehicle: { code: transferCode, name: 'Test Transfer Vehicle' },
        services: ['Door-to-door service'],
        searchId,
        language
      };
    } catch (error) {
      if (!error.status) {
        error.status = error.response?.status || (error.code === 'ECONNABORTED' ? 504 : 502);
      }
      throw error;
    }
  }

  async checkAvailability(availabilityParams) {
    this.assertCredentials();
    try {
      const { data } = await this.client.post('/availability', availabilityParams);
      if (data && (data.available !== undefined || data.price || (Array.isArray(data.services) && data.services.length > 0))) {
        return data;
      }
      if (process.env.NODE_ENV === 'production') {
        const err = new Error('Unable to verify transfer availability from supplier');
        err.status = 502;
        throw err;
      }
      return {
        available: true,
        price: { amount: 45.50, currency: 'EUR' },
        vehicle: { code: 'CR', name: 'Standard Car' },
        services: ['Door-to-door service']
      };
    } catch (error) {
      if (!error.status) {
        error.status = error.response?.status || (error.code === 'ECONNABORTED' ? 504 : 502);
      }
      throw error;
    }
  }

  buildHbxBookingPayload(bookingData) {
    return {
      language: bookingData.language || 'en',
      holder: {
        name: bookingData.holder?.name,
        surname: bookingData.holder?.surname,
        email: bookingData.holder?.email,
        phone: bookingData.holder?.phone
      },
      transfers: (bookingData.transfers || []).map(t => ({
        rateKey: t.rateKey,
        transferDetails: (t.transferDetails || []).map(td => ({
          type: td.type || 'FLIGHT',
          direction: td.direction || 'ARRIVAL',
          code: td.code,
          ...(td.companyName ? { companyName: td.companyName } : {})
        })),
        ...(Array.isArray(t.extras) && t.extras.length > 0
          ? { extras: t.extras.map(ex => ({ code: ex.code || ex.type, units: Number(ex.units ?? ex.unit) || 1 })) }
          : {})
      })),
      ...(bookingData.remark ? { remark: String(bookingData.remark).slice(0, 500) } : {}),
      clientReference: bookingData.clientReference || `TRF_${Date.now()}`,
      welcomeMessage: bookingData.welcomeMessage || `Welcome ${bookingData.holder?.name || ''}`.trim()
    };
  }

  async confirmBookingWithHotelbeds(booking, payment = null) {
    this.assertCredentials();
    try {
      const payload = booking?.backup?.hotelbedsBookingRequest || this.buildHbxBookingPayload({
        holder: booking?.transferBooking?.holder || booking?.guestInfo?.primaryGuest,
        transfers: (booking?.transferBooking?.transfers || []).map(t => ({
          rateKey: t.rateKey || booking?.transferBooking?.rateKey,
          transferDetails: [{
            type: 'PICKUP',
            date: t.pickupDate,
            time: t.pickupTime || '10:00'
          }]
        })),
        clientReference: booking?.transferBooking?.clientReference || booking?.bookingReference
      });
      const { data } = await this.client.post('/bookings', payload);
      const hbxBooking = data?.bookings?.[0] || data?.booking || data;
      const hbxRef = hbxBooking?.reference || null;
      if (process.env.NODE_ENV === 'production' && !hbxRef) {
        return { success: false, error: 'Missing Hotelbeds transfer booking reference', hotelbedsData: data };
      }
      return {
        success: true,
        hotelbedsReference: hbxRef || booking?.bookingReference,
        hotelbedsData: data
      };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.error?.message || error.message
      };
    }
  }

  async createBooking(bookingData) {
    this.assertCredentials();
    const Booking = require('../models/booking.model');
    const Payment = require('../models/payment.model');
    const hbxPayload = this.buildHbxBookingPayload(bookingData);

    // If paymentId is provided, verify completed Payment, lock atomically, verify amount & risk guard before calling HBX POST /bookings
    let verifiedPayment = null;
    if (bookingData.paymentId) {
      const { evaluateBookingRisk, notifyHighValueOrAdminBooking } = require('./bookingRiskGuard.service');
      verifiedPayment = await Payment.findOne({ paymentId: bookingData.paymentId, userId: bookingData.userId });
      if (!verifiedPayment) {
        const other = await Payment.findOne({ paymentId: bookingData.paymentId });
        const err = new Error(other ? 'Access denied for payment' : 'Payment not found');
        err.status = other ? 403 : 404;
        throw err;
      }
      if (verifiedPayment.status !== 'completed') {
        const err = new Error('Payment must be completed before confirming transfer booking');
        err.status = 402;
        throw err;
      }
      const paidType = String(verifiedPayment.bookingDetails?.bookingType || '').toLowerCase();
      if (paidType && paidType !== 'transfer') {
        const err = new Error('This payment belongs to a different service type');
        err.status = 403;
        throw err;
      }
      if (verifiedPayment.metadata?.hotelbedsReference) {
        const err = new Error('Transfer booking already confirmed for this payment');
        err.status = 409;
        throw err;
      }

      // Atomic lock to prevent concurrent payment reuse / double-booking race
      const claimed = await Payment.findOneAndUpdate(
        {
          _id: verifiedPayment._id,
          status: 'completed',
          'metadata.hotelbedsReference': { $exists: false },
          'metadata.supplierConfirmLock': { $ne: true }
        },
        { $set: { 'metadata.supplierConfirmLock': true, updatedAt: new Date() } },
        { new: true }
      );
      if (!claimed) {
        const err = new Error('Transfer booking confirmation already in progress or completed for this payment');
        err.status = 409;
        throw err;
      }
      verifiedPayment = claimed;
      const releaseLock = async () => {
        await Payment.updateOne(
          { _id: verifiedPayment._id, 'metadata.hotelbedsReference': { $exists: false } },
          { $set: { 'metadata.supplierConfirmLock': false, updatedAt: new Date() } }
        ).catch(() => {});
      };

      // Verify authoritative transfer price covers the paid amount
      let expectedPkr = 0;
      let expectedBasePkr = 0;
      try {
        const availCheck = await this.checkAvailability({
          rateKey: bookingData.transfers?.[0]?.rateKey,
          transfers: bookingData.transfers
        });
        const sAmt = Number(availCheck?.price?.amount ?? availCheck?.services?.[0]?.price?.totalAmount ?? 0);
        const sCur = (availCheck?.price?.currency || availCheck?.services?.[0]?.price?.currencyId || 'EUR').toUpperCase();
        if (Number.isFinite(sAmt) && sAmt > 0) {
          if (sCur === 'PKR') {
            expectedPkr = Math.ceil(sAmt);
            expectedBasePkr = expectedPkr;
          } else {
            const convCheck = await currencyService.convertCurrency(sAmt, sCur);
            if (convCheck?.totalPKR > 0) {
              expectedPkr = Number(convCheck.totalPKR);
              expectedBasePkr = Number(convCheck.basePKR || convCheck.totalPKR);
            }
          }
        }
      } catch { /* rely on risk check if transient */ }

      if (expectedPkr > 0 && Number(verifiedPayment.amount) < expectedPkr * 0.97) {
        await releaseLock();
        const err = new Error('Payment amount does not cover the requested transfer price');
        err.status = 402;
        throw err;
      }

      const risk = await evaluateBookingRisk({
        bookingType: 'transfer',
        userId: bookingData.userId,
        amountPkr: verifiedPayment.amount,
        supplierNetPkr: expectedBasePkr,
        paymentMethod: verifiedPayment.paymentMethod || 'hblpay',
        paymentAlreadyCaptured: true
      });
      if (!risk.allowed) {
        await releaseLock();
        const err = new Error(risk.reason);
        err.status = risk.statusCode || 503;
        throw err;
      }

      let hbxData;
      try {
        const resp = await this.client.post('/bookings', hbxPayload);
        hbxData = resp.data;
      } catch (error) {
        await releaseLock();
        error.status = error.response?.status || 502;
        throw error;
      }

      const hbxBooking = hbxData?.bookings?.[0] || hbxData?.booking || hbxData;
      const hbxRef = hbxBooking?.reference || `TRF_${Date.now()}_${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const supplierAmt = Number(hbxBooking?.totalAmount ?? hbxBooking?.price?.totalAmount ?? 0);
      const supplierCur = (hbxBooking?.currency || hbxBooking?.price?.currencyId || 'EUR').toUpperCase();

      let totalPkr = verifiedPayment.amount;
      let conv = null;
      if (supplierAmt > 0 && supplierCur !== 'PKR') {
        conv = await currencyService.convertCurrency(supplierAmt, supplierCur);
        if (conv?.totalPKR > 0) totalPkr = conv.totalPKR;
      }

      const booking = await Booking.create({
        bookingReference: hbxRef,
        user: bookingData.userId,
        bookingType: 'transfer',
        status: 'confirmed',
        confirmedAt: new Date(),
        currencyConversion: conv,
        transferBooking: {
          rateKey: bookingData.transfers[0].rateKey,
          holder: bookingData.holder,
          transfers: bookingData.transfers.map((t, idx) => {
            const hbxTr = hbxBooking?.transfers?.[idx] || {};
            return {
              vehicle: hbxTr.vehicle?.name || t.vehicle || 'Transfer Vehicle',
              category: hbxTr.category?.name || t.category || 'Standard',
              transferType: hbxTr.transferType || t.transferType || null,
              direction: hbxTr.direction || t.direction || null,
              vehiclesNumber: Number(hbxTr.vehiclesNumber || t.vehiclesNumber) || 1,
              extras: Array.isArray(hbxTr.extras) ? hbxTr.extras : (Array.isArray(t.extras) ? t.extras : []),
              pickupDate: new Date(hbxTr.pickupInformation?.date || t.transferDetails?.[0]?.date || Date.now()),
              pickupTime: hbxTr.pickupInformation?.time || t.transferDetails?.[0]?.time || '10:00',
              pickupInformation: hbxTr.pickupInformation || null,
              pickupLocation: t.pickupLocation || hbxTr.pickupInformation?.from || t.transferDetails?.[0]?.pickupInformation?.from || {},
              dropoffLocation: t.dropoffLocation || hbxTr.pickupInformation?.to || t.transferDetails?.[0]?.pickupInformation?.to || {},
              passengers: hbxTr.paxes || t.passengers || t.transferDetails?.[0]?.passengers || [],
              supplierName: hbxTr.supplierName || null,
              supplierPhoneNumber: hbxTr.supplierPhoneNumber || null,
              supplierEmergencyNumber: hbxTr.supplierEmergencyNumber || null,
              hbxEmergencyNumber: hbxTr.hbxEmergencyNumber || null,
              sourceMarketEmergencyNumber: hbxTr.sourceMarketEmergencyNumber || null,
              productInstructions: hbxTr.productInstructions || null,
              productInstructionsHtml: hbxTr.productInstructionsHtml || null,
              waitTime: hbxTr.waitTime || null,
              driverContactMessage: hbxTr.driverContactMessage || null,
              dataProtectionNoticeHtml: hbxTr.dataProtectionNoticeHtml || null
            };
          }),
          voucher: hbxBooking?.voucher || null,
          clientReference: hbxPayload.clientReference,
          confirmationNumber: hbxRef
        },
        pricing: {
          basePrice: totalPkr,
          totalAmount: totalPkr,
          currency: 'PKR'
        },
        payment: {
          status: 'completed',
          method: verifiedPayment.paymentMethod || 'HBLPay',
          paidAmount: verifiedPayment.amount,
          paymentDate: verifiedPayment.paidAt || new Date(),
          transactionId: verifiedPayment.transactionId
        },
        internal: {
          supplier: 'hotelbeds',
          supplierReference: hbxRef
        },
        backup: {
          hotelbedsBookingRequest: hbxPayload,
          hotelbedsBookingData: hbxData
        }
      });

      await verifiedPayment.updateOne({
        'metadata.hotelbedsReference': hbxRef,
        'metadata.hotelbedsBookingData': hbxData,
        'metadata.supplierConfirmLock': false,
        updatedAt: new Date()
      });

      setImmediate(() => {
        notifyHighValueOrAdminBooking({
          booking,
          amountPkr: totalPkr,
          via: 'transfers_api'
        }).catch(() => {});
      });

      return {
        _id: booking._id,
        booking,
        bookingReference: hbxRef,
        bookingId: booking.bookingId,
        status: 'CONFIRMED',
        holder: bookingData.holder,
        transfers: bookingData.transfers,
        totalAmount: totalPkr,
        currency: 'PKR'
      };
    }

    // Pre-payment flow (Checkout.jsx creates pending booking before HBLPay initiation):
    // Verify price server-side via checkAvailability -> currencyService, NEVER confirm with HBX yet or mark paid!
    const avail = await this.checkAvailability({
      rateKey: bookingData.transfers?.[0]?.rateKey,
      transfers: bookingData.transfers
    });
    const supplierAmt = Number(avail?.price?.amount ?? avail?.services?.[0]?.price?.totalAmount ?? 0);
    const supplierCur = (avail?.price?.currency || avail?.services?.[0]?.price?.currencyId || 'EUR').toUpperCase();

    if (!Number.isFinite(supplierAmt) || supplierAmt <= 0) {
      const err = new Error('Unable to verify transfer pricing from supplier');
      err.status = 502;
      throw err;
    }

    let totalPkr = Math.ceil(supplierAmt);
    let conv = null;
    if (supplierCur !== 'PKR') {
      conv = await currencyService.convertCurrency(supplierAmt, supplierCur);
      if (!conv || !Number.isFinite(conv.totalPKR) || conv.totalPKR <= 0) {
        const err = new Error('Unable to convert transfer price to PKR');
        err.status = 502;
        throw err;
      }
      totalPkr = conv.totalPKR;
    }

    const bookingReference = `TRF_${Date.now()}_${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const booking = await Booking.create({
      bookingReference,
      user: bookingData.userId,
      bookingType: 'transfer',
      status: 'pending',
      currencyConversion: conv,
      transferBooking: {
        rateKey: bookingData.transfers[0].rateKey,
        holder: bookingData.holder,
        transfers: bookingData.transfers.map(t => ({
          vehicle: t.vehicle || avail?.vehicle?.name || 'Transfer Vehicle',
          category: t.category || 'Standard',
          pickupDate: new Date(t.transferDetails?.[0]?.date || Date.now()),
          pickupTime: t.transferDetails?.[0]?.time || '10:00',
          pickupLocation: t.pickupLocation || t.transferDetails?.[0]?.pickupInformation?.from || {},
          dropoffLocation: t.dropoffLocation || t.transferDetails?.[0]?.pickupInformation?.to || {},
          passengers: t.passengers || t.transferDetails?.[0]?.passengers || []
        })),
        clientReference: hbxPayload.clientReference,
        confirmationNumber: null
      },
      pricing: {
        basePrice: totalPkr,
        totalAmount: totalPkr,
        currency: 'PKR'
      },
      payment: {
        status: 'pending',
        paidAmount: 0
      },
      backup: {
        hotelbedsBookingRequest: hbxPayload
      }
    });

    return {
      _id: booking._id,
      booking,
      bookingReference,
      bookingId: booking.bookingId,
      status: 'PENDING',
      holder: bookingData.holder,
      transfers: bookingData.transfers,
      totalAmount: totalPkr,
      currency: 'PKR'
    };
  }

  async getBookingList({ fromDate, toDate, language = 'en' }) {
    this.assertCredentials();
    const { data } = await this.client.get(`/bookings/${language}?fromDate=${encodeURIComponent(fromDate)}&toDate=${encodeURIComponent(toDate)}`);
    return data;
  }

  async getBookingDetails(bookingReference, userId, isAdmin = false) {
    const Booking = require('../models/booking.model');
    const booking = await Booking.findOne({ bookingReference, bookingType: 'transfer' });
    if (!booking) {
      const err = new Error('Booking not found');
      err.status = 404;
      throw err;
    }
    if (!isAdmin && (!userId || !booking.user || String(booking.user) !== String(userId))) {
      const err = new Error('Access denied');
      err.status = 403;
      throw err;
    }
    return booking;
  }

  async cancelBooking(bookingReference, userId, reason, isAdmin = false) {
    const Booking = require('../models/booking.model');
    const booking = await Booking.findOne({ bookingReference, bookingType: 'transfer' });

    if (!booking) {
      const err = new Error('Booking not found');
      err.status = 404;
      throw err;
    }
    if (!isAdmin && (!userId || !booking.user || String(booking.user) !== String(userId))) {
      const err = new Error('Access denied');
      err.status = 403;
      throw err;
    }
    if (!booking.canCancel) {
      const err = new Error('Booking cannot be cancelled');
      err.status = 400;
      throw err;
    }

    const hbxRef = booking.transferBooking?.confirmationNumber;
    if (hbxRef && !String(hbxRef).startsWith('MOCK-') && !String(hbxRef).startsWith('TRF_')) {
      this.assertCredentials();
      try {
        await this.client.delete(`/bookings/en/reference/${encodeURIComponent(hbxRef)}`);
      } catch (error) {
        error.status = error.response?.status || 502;
        throw error;
      }
    }

    await booking.cancelBooking(reason, userId);

    return {
      cancelled: true,
      refundAmount: booking.cancellation.refundAmount,
      cancellationFee: booking.cancellation.cancellationFee
    };
  }

  async getUserBookings(userId, filters = {}) {
    const Booking = require('../models/booking.model');
    const query = { user: userId, bookingType: 'transfer' };
    
    if (filters.status) query.status = filters.status;
    if (filters.startDate || filters.endDate) {
      query.createdAt = {};
      if (filters.startDate) query.createdAt.$gte = new Date(filters.startDate);
      if (filters.endDate) query.createdAt.$lte = new Date(filters.endDate);
    }
    
    const page = parseInt(filters.page) || 1;
    const limit = parseInt(filters.limit) || 10;
    
    const bookings = await Booking.find(query)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);
    
    const total = await Booking.countDocuments(query);
    
    return {
      bookings,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    };
  }

  get contentBaseURL() {
    if (process.env.TRANSFERS_CONTENT_BASE_URL) {
      return process.env.TRANSFERS_CONTENT_BASE_URL.replace(/\/+$/, '');
    }
    const isLive = !String(this.baseURL).includes('api.test.hotelbeds.com');
    return isLive
      ? 'https://api.hotelbeds.com/transfer-content-api/1.0'
      : 'https://api.test.hotelbeds.com/transfer-content-api/1.0';
  }

  get cacheBaseURL() {
    if (process.env.TRANSFERS_CACHE_BASE_URL) {
      return process.env.TRANSFERS_CACHE_BASE_URL.replace(/\/+$/, '');
    }
    const isLive = !String(this.baseURL).includes('api.test.hotelbeds.com');
    return isLive
      ? 'https://api.hotelbeds.com/transfer-cache-api/1.0'
      : 'https://api.test.hotelbeds.com/transfer-cache-api/1.0';
  }

  async getFactsheet(factsheetId, language = 'en') {
    const params = new URLSearchParams({ language });
    if (factsheetId != null) params.set('factsheetId', String(factsheetId));
    const { data } = await this.client.get(`${this.contentBaseURL}/factsheets?${params.toString()}`);
    return data;
  }

  async getResortPolygons() {
    const { data } = await this.client.get(`${this.contentBaseURL}/resorts/polygons`);
    return data;
  }

  async getHotelsByResortId(resortId, includeDetails = false) {
    const qs = includeDetails ? '?includeDetails=true' : '';
    const { data } = await this.client.get(`${this.contentBaseURL}/hotelsByResortId/${encodeURIComponent(resortId)}${qs}`);
    return data;
  }

  async getBulkResortHotels(offset = 1, limit = 100) {
    const { data } = await this.client.get(`${this.cacheBaseURL}/resorts/hotels?offset=${encodeURIComponent(offset)}&limit=${encodeURIComponent(limit)}`);
    return data;
  }

  async getRoutes({ type, code, language = 'en', offset = 1, limit = 1000, withTransfers = false } = {}) {
    const params = new URLSearchParams({ language, offset: String(offset), limit: String(limit), withTransfers: String(Boolean(withTransfers)) });
    if (type) params.set('type', String(type));
    if (code) params.set('code', String(code));
    const { data } = await this.client.get(`${this.contentBaseURL}/routes?${params.toString()}`);
    return data;
  }

  handleError(error) {
    console.error('Hotelbeds API Error:', {
      status: error.response?.status,
      data: error.response?.data,
      message: error.message
    });
    if (error.response) {
      return new Error(error.response.data?.message || error.response.data?.error?.message || error.response.statusText);
    }
    return error;
  }
}

module.exports = new HotelbedsTransfersService();
