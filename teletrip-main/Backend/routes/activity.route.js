const express = require('express');
const router = express.Router();
const activitiesService = require('../services/activities.service');
const activityContentService = require('../services/activityContent.service');
const paymentModel = require('../models/payment.model');
const bookingModel = require('../models/booking.model');
const { cacheMiddleware } = require('../utils/cache');
const { authUser } = require('../middlewares/auth.middleware');

// Search activities with validation
router.post('/search', async (req, res) => {
  try {
    const { destination, country, from, to, paxes = [{ age: 30 }], language = 'en', pagination } = req.body;

    // Validation
    if (!destination || !from || !to) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: destination, from, to'
      });
    }

    // Date validation
    const fromDate = new Date(from);
    const toDate = new Date(to);
    if (isNaN(fromDate) || isNaN(toDate)) {
      return res.status(400).json({ success: false, error: 'Invalid date format' });
    }
    if (toDate <= fromDate) {
      return res.status(400).json({ success: false, error: 'to date must be after from date' });
    }

    // Paxes validation
    if (!Array.isArray(paxes) || paxes.length === 0) {
      return res.status(400).json({ success: false, error: 'paxes must be a non-empty array' });
    }

    // Get coordinates using geocoding directly (avoid self-HTTP call)
    const fetch = (await import('node-fetch')).default;
    let lat, lon;

    // Try OpenCage first
    try {
      const opencageKey = process.env.GEOCODING_API_KEY;
      if (opencageKey) {
        const q = destination + (country ? ', ' + country : '');
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        try {
          const response = await fetch(
            `https://api.opencagedata.com/geocode/v1/json?q=${encodeURIComponent(q)}&key=${encodeURIComponent(opencageKey)}&limit=1`,
            { headers: { 'User-Agent': 'TeleTrip/1.0' }, signal: controller.signal }
          );
          if (response.ok) {
            const data = await response.json();
            if (data.results?.[0]) {
              lat = String(data.results[0].geometry.lat);
              lon = String(data.results[0].geometry.lng);
            }
          }
        } finally {
          clearTimeout(timeout);
        }
      }
    } catch (err) { console.warn('OpenCage geocode failed:', err.message); }

    // Fallback to Nominatim
    if (!lat || !lon) {
      try {
        const q = destination + (country ? ', ' + country : '');
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        try {
          const response = await fetch(
            `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=1`,
            { headers: { 'User-Agent': 'TeleTrip/1.0 (telitrip.com)' }, signal: controller.signal }
          );
          if (response.ok) {
            const data = await response.json();
            if (data?.[0]) { lat = data[0].lat; lon = data[0].lon; }
          }
        } finally {
          clearTimeout(timeout);
        }
      } catch (err) { console.warn('Nominatim geocode failed:', err.message); }
    }
    
    if (!lat || !lon) {
      throw new Error(`Unable to find coordinates for ${destination}`);
    }

    const result = await activitiesService.searchActivities({
      latitude: parseFloat(lat),
      longitude: parseFloat(lon),
      from,
      to,
      paxes,
      language,
      pagination
    });

    console.log('Search result sample:', JSON.stringify(result.activities?.[0], null, 2));

    // Debug: Log first activity structure
    if (result.activities && result.activities.length > 0) {
      console.log('Sample activity structure:', JSON.stringify(result.activities[0], null, 2));
    }
    
    const rawActivities = result.activities || [];
    const activities = [];
    const CONCURRENCY_LIMIT = 5;

    for (let i = 0; i < rawActivities.length; i += CONCURRENCY_LIMIT) {
      const batch = rawActivities.slice(i, i + CONCURRENCY_LIMIT);
      const enrichedBatch = await Promise.all(batch.map(async (activity) => {
      let images = [];
      let contentDescription = activity.content?.description || '';
      let summary = null;
      let activityType = activity.content?.activityFactsheetType;
      let contentSegmentationGroups = [];
      let contentScheduling = null;
      let contentSupplier = null;
      let contentVoucherType = null;
      let contentServices = [];

      try {
        const contentData = await activityContentService.getActivityContentSimple(language, activity.code);
        const content = contentData?.activitiesContent?.[0];
        
        if (content?.media?.images) {
          images = content.media.images
            .flatMap(img => img.urls?.map(u => u.resource) || [])
            .filter(Boolean)
            .slice(0, 5);
        }
        
        if (content?.description) contentDescription = content.description;
        if (content?.summary) summary = content.summary;
        if (content?.activityFactsheetType) activityType = content.activityFactsheetType;
        if (content?.segmentationGroups) contentSegmentationGroups = content.segmentationGroups;
        if (content?.scheduling) contentScheduling = content.scheduling;
        if (content?.supplier?.name) contentSupplier = content.supplier.name;
        if (content?.redeemInfo?.type) contentVoucherType = content.redeemInfo.type;
        // Extract services from feature groups or tags
        const svcTags = [];
        if (content?.featureGroups) {
          content.featureGroups.forEach(g => {
            (g.included || []).forEach(f => { if (f.description) svcTags.push(f.description); });
          });
        }
        if (content?.tags) content.tags.forEach(t => { if (t.name) svcTags.push(t.name); });
        contentServices = svcTags;
      } catch (err) {
        // Content API not available for this activity - use search data
      }

      let pricing = { amount: null, currency: 'EUR' };
      
      // Try amountsFrom first
      if (activity.amountsFrom?.length > 0) {
        const lowestPrice = activity.amountsFrom.reduce((min, curr) => 
          parseFloat(curr.amount || 0) < parseFloat(min.amount || Infinity) ? curr : min
        );
        if (lowestPrice.amount) {
          pricing = { amount: lowestPrice.amount, currency: lowestPrice.currency || 'EUR' };
        }
      }
      
      // Fallback to modalities pricing
      if (!pricing.amount && activity.modalities?.length > 0) {
        for (const modality of activity.modalities) {
          if (modality.amountsFrom?.length > 0) {
            const price = modality.amountsFrom[0];
            pricing = { amount: price.amount, currency: price.currency || 'EUR' };
            break;
          }
          if (modality.rates?.length > 0) {
            const rate = modality.rates[0];
            pricing = { amount: rate.totalAmount?.amount, currency: rate.totalAmount?.currency || 'EUR' };
            break;
          }
        }
      }

      return {
        code: activity.code,
        name: activity.name,
        description: contentDescription,
        summary,
        images: images.length > 0 ? images : ['https://images.pexels.com/photos/1659438/pexels-photo-1659438.jpeg'],
        pricing,
        country: activity.country?.name || country,
        destination: activity.destination?.name || destination,
        activityFactsheetType: activityType,
        segmentationGroups: contentSegmentationGroups,
        scheduling: contentScheduling,
        supplier: activity.supplier?.name || contentSupplier || null,
        voucherType: contentVoucherType || null,
        services: contentServices || [],
      };
    }));
      activities.push(...enrichedBatch);
    }
    
    res.json({ 
      success: true, 
      data: { 
        activities,
        total: result.total || activities.length,
        searchParams: { destination, country, from, to }
      }
    });
  } catch (error) {
    console.error('Activities search error:', error);
    const status = error.statusCode || error.status || (error.name === 'AbortError' ? 504 : 500);
    res.status(status).json({ success: false, error: error.message });
  }
});

// Get activity details with caching
router.get('/detail/:activityCode', cacheMiddleware, async (req, res) => {
  try {
    const { activityCode } = req.params;
    const { from, to, language = 'en' } = req.query;

    if (!from || !to) {
      return res.status(400).json({ success: false, error: 'Missing: from, to' });
    }

    let detailError = null;
    const [result, contentData] = await Promise.all([
      activitiesService.getActivityDetails(activityCode, from, to, language).catch((err) => {
        detailError = err;
        return null;
      }),
      activityContentService.getActivityContentSimple(language, activityCode).catch(() => null)
    ]);

    const isTransientDetailErr = Boolean(
      detailError && (
        detailError.statusCode === 429 ||
        detailError.statusCode === 503 ||
        detailError.statusCode === 504 ||
        detailError.statusCode >= 500 ||
        detailError.name === 'AbortError'
      )
    );

    if (!result && !contentData) {
      if (isTransientDetailErr) {
        const status = detailError.statusCode === 429
          ? 429
          : (detailError.name === 'AbortError' || detailError.statusCode === 504 ? 504 : 502);
        return res.status(status).json({ success: false, error: detailError.message || 'Activity supplier temporarily unavailable' });
      }
      return res.status(404).json({ success: false, error: 'Activity not available for selected dates' });
    }

    if (!result) {
      const content = contentData?.activitiesContent?.[0] || {};
      if (!isTransientDetailErr) {
        res.set('Cache-Control', 'public, max-age=3600');
      }
      return res.json({
        success: true,
        ...(isTransientDetailErr ? { partial: true } : {}),
        data: {
          code: activityCode,
          name: content.name || 'Activity',
          description: content.description || '',
          summary: content.summary,
          activityFactsheetType: content.activityFactsheetType,
          highlights: content.highligths,
          detailedInfo: content.detailedInfo,
          fullDescription: (content.featureGroups || []).map(g => ({
            title: g.groupCode,
            included: (g.included || []).map(f => f.description),
            excluded: (g.excluded || []).map(f => f.description)
          })),
          modalities: [],
          images: content.media?.images?.flatMap(img => img.urls?.map(u => u.resource) || []).filter(Boolean) || [],
          location: { startPoints: content.location?.startPoints, endPoints: content.location?.endPoints },
          guidingOptions: content.guidingOptions,
          redeemInfo: content.redeemInfo
        }
      });
    }
    
    const activity = result?.activity || {};
    const content = contentData?.activitiesContent?.[0] || {};
    
    let images = [];
    if (content.media?.images) {
      images = content.media.images
        .flatMap(img => img.urls?.map(u => u.resource) || [])
        .filter(Boolean);
    }
    if (images.length === 0) images = ['https://images.pexels.com/photos/1659438/pexels-photo-1659438.jpeg'];

    const structured = {
      code: activity.code,
      name: content.name || activity.name,
      description: content.description || '',
      summary: content.summary,
      activityFactsheetType: content.activityFactsheetType,
      highlights: content.highligths,
      detailedInfo: content.detailedInfo,
      
      fullDescription: (content.featureGroups || []).map(g => ({
        title: g.groupCode,
        included: (g.included || []).map(f => f.description),
        excluded: (g.excluded || []).map(f => f.description)
      })).filter(g => g.included.length > 0 || g.excluded.length > 0),
      
      // Modalities with rates
      modalities: (activity.modalities || []).length > 0 ? (activity.modalities || []).map(m => {
        // Get pricing from amountsFrom or rates
        let pricing = [];
        if (m.amountsFrom && Array.isArray(m.amountsFrom)) {
          pricing = m.amountsFrom.map(a => ({
            amount: a.amount,
            currency: a.currency || 'EUR',
            paxType: a.paxType
          }));
        } else if (m.rates && Array.isArray(m.rates)) {
          pricing = m.rates.map(r => ({
            rateKey: r.rateKey,
            amount: r.totalAmount?.amount,
            currency: r.totalAmount?.currency || 'EUR'
          }));
        }

        return {
          code: m.code,
          name: m.name,
          duration: m.duration?.value ? `${m.duration.value} ${m.duration.metric}` : null,
          pricing
        };
      }) : content.modalities ? [{
        code: 'default',
        name: 'Standard Option',
        duration: null,
        pricing: [{ amount: null, currency: 'EUR' }]
      }] : [],
      
      duration: content.scheduling?.duration?.hours ? `${content.scheduling.duration.hours} hours` : null,
      scheduling: content.scheduling,
      
      // Cancellation policies
      cancellationPolicies: activity.modalities?.[0]?.amountsFrom?.[0]?.cancellationPolicies || content.cancellationPolicies || [],
      
      location: {
        startPoints: content.location?.startPoints,
        endPoints: content.location?.endPoints
      },
      guidingOptions: content.guidingOptions,
      redeemInfo: content.redeemInfo,
      
      images
    };

    // Set cache headers (1 hour)
    res.set('Cache-Control', 'public, max-age=3600');
    res.json({ success: true, data: structured });
  } catch (error) {
    console.error('Activity details error:', error);
    const status = error.statusCode || error.status || (error.name === 'AbortError' ? 504 : 500);
    res.status(status).json({ success: false, error: error.message });
  }
});

// Check availability with retry logic
router.post('/availability', async (req, res) => {
  try {
    const { activityCode, modalityCode, from, to, paxes = [{ age: 30 }] } = req.body;

    // Validation
    if (!activityCode || !from || !to) {
      return res.status(400).json({ success: false, error: 'Missing: activityCode, from, to' });
    }

    if (!Array.isArray(paxes) || paxes.length === 0) {
      return res.status(400).json({ success: false, error: 'paxes must be non-empty array' });
    }

    const result = await activitiesService.checkAvailability({
      activityCode,
      modalityCode,
      from,
      to,
      paxes
    });

    // Parse and format response
    const activities = result.activities || [];
    const formatted = activities.map(activity => {
      const modalities = activity.modalities || [];
      
      return {
        activityCode: activity.code,
        name: activity.name,
        availableModalities: modalities.map(modality => ({
          code: modality.code,
          name: modality.name,
          availableDates: modality.operationDates?.map(date => ({
            date: date.from,
            slots: date.sessions?.map(session => ({
              time: session.time,
              available: session.available,
              pricing: {
                total: session.totalAmount?.amount,
                perPerson: session.totalAmount?.amount / paxes.length,
                currency: session.totalAmount?.currency
              }
            })) || []
          })) || [],
          questions: modality.questions || []
        }))
      };
    });

    res.json({ 
      success: true, 
      data: { 
        availability: formatted,
        paxCount: paxes.length 
      }
    });
  } catch (error) {
    console.error('Availability check error:', error);
    
    // Retry on rate limit
    if (error.statusCode === 429 || String(error.message || '').includes('429')) {
      return res.status(429).json({ 
        success: false, 
        error: 'Rate limit exceeded. Please try again in a moment.',
        retryAfter: 5
      });
    }
    
    const status = error.statusCode || error.status || (error.name === 'AbortError' ? 504 : 500);
    res.status(status).json({ success: false, error: error.message });
  }
});

// Create booking (requires verified payment for non-admin users, persists Booking in MongoDB)
router.post('/booking', authUser, async (req, res) => {
  try {
    const { activityCode, modalityCode, from, to, paxes, holder, clientReference, paymentId, bookingId } = req.body;

    if (!activityCode || !modalityCode || !from || !to || !holder || !holder.name || !holder.surname || !holder.email || !holder.phone) {
      return res.status(400).json({ success: false, error: 'Missing required activity booking or holder fields' });
    }
    if (!Array.isArray(paxes) || paxes.length === 0) {
      return res.status(400).json({ success: false, error: 'paxes must be a non-empty array' });
    }

    const isAdmin = req.user?.role === 'admin' || req.user?.role === 'super_admin';
    let verifiedPayment = null;
    let existingBooking = null;

    if (!isAdmin) {
      if (!paymentId && !bookingId) {
        return res.status(402).json({ success: false, error: 'Verified paymentId or paid bookingId is required' });
      }

      if (paymentId) {
        verifiedPayment = await paymentModel.findOne({ paymentId, userId: req.user._id });
        if (!verifiedPayment) {
          const otherPayment = await paymentModel.findOne({ paymentId });
          if (otherPayment) {
            return res.status(403).json({ success: false, error: 'Access denied for this payment' });
          }
          return res.status(404).json({ success: false, error: 'Payment not found' });
        }
        if (verifiedPayment.status !== 'completed') {
          return res.status(402).json({ success: false, error: 'Payment must be completed before activity booking' });
        }
        if (verifiedPayment.metadata?.hotelbedsReference) {
          return res.status(409).json({ success: false, error: 'Activity booking already confirmed for this payment' });
        }
      }

      if (bookingId) {
        existingBooking = await bookingModel.findOne({ _id: bookingId, user: req.user._id });
        if (!existingBooking) {
          const otherBooking = await bookingModel.findOne({ _id: bookingId });
          if (otherBooking) {
            return res.status(403).json({ success: false, error: 'Access denied for this booking' });
          }
          return res.status(404).json({ success: false, error: 'Booking not found' });
        }
        if (existingBooking.status === 'confirmed' || existingBooking.activityBooking?.confirmationNumber) {
          return res.status(409).json({ success: false, error: 'Activity booking already confirmed' });
        }
        if (!verifiedPayment) {
          verifiedPayment = await paymentModel.findOne({
            bookingId: existingBooking._id,
            userId: req.user._id,
            status: 'completed'
          });
        }
        if (existingBooking.payment?.status !== 'completed' && (!verifiedPayment || verifiedPayment.status !== 'completed')) {
          return res.status(402).json({ success: false, error: 'Payment must be completed before activity booking' });
        }
      }
    }

    const sanitizedPayload = {
      activityCode,
      modalityCode,
      from,
      to,
      paxes,
      holder: {
        name: holder.name,
        surname: holder.surname,
        email: holder.email,
        phone: holder.phone
      },
      clientReference: clientReference || `ACT_${Date.now()}`
    };

    const data = await activitiesService.createBooking(sanitizedPayload);
    const hbxRef = data?.booking?.reference || data?.reference || sanitizedPayload.clientReference;
    const confirmedAt = new Date();

    const activitySubdoc = {
      holder: sanitizedPayload.holder,
      activities: [{
        code: activityCode,
        modality: modalityCode,
        modalityCode,
        from,
        to,
        date: new Date(from),
        paxes
      }],
      clientReference: sanitizedPayload.clientReference,
      confirmationNumber: hbxRef,
      voucher: data?.booking?.voucher || data?.voucher || null,
      cancellationPolicies: data?.booking?.activities?.[0]?.cancellationPolicies || []
    };

    let savedBooking;
    if (existingBooking) {
      savedBooking = await bookingModel.findByIdAndUpdate(existingBooking._id, {
        bookingType: 'activity',
        bookingReference: hbxRef,
        status: 'confirmed',
        confirmedAt,
        activityBooking: activitySubdoc,
        'internal.supplier': 'hotelbeds',
        'internal.supplierReference': hbxRef,
        'backup.hotelbedsBookingData': data,
        updatedAt: confirmedAt
      }, { new: true });
    } else {
      const amount = verifiedPayment?.amount || 0;
      savedBooking = await bookingModel.create({
        user: req.user._id,
        bookingType: 'activity',
        bookingReference: hbxRef,
        status: 'confirmed',
        confirmedAt,
        pricing: {
          basePrice: amount,
          totalAmount: amount,
          currency: verifiedPayment?.currency || 'PKR'
        },
        payment: verifiedPayment ? {
          status: 'completed',
          method: verifiedPayment.paymentMethod || 'HBLPay',
          paidAmount: verifiedPayment.amount,
          paymentDate: verifiedPayment.paidAt || confirmedAt,
          transactionId: verifiedPayment.transactionId
        } : {
          status: 'completed',
          paidAmount: 0,
          paymentDate: confirmedAt
        },
        activityBooking: activitySubdoc,
        guestInfo: {
          primaryGuest: {
            firstName: holder.name,
            lastName: holder.surname,
            email: holder.email,
            phone: holder.phone
          },
          totalGuests: { adults: paxes.length, children: 0, infants: 0 }
        },
        travelDates: {
          departureDate: new Date(from),
          returnDate: new Date(to),
          duration: 1
        },
        internal: {
          supplier: 'hotelbeds',
          supplierReference: hbxRef
        },
        backup: {
          hotelbedsBookingData: data
        }
      });
    }

    if (verifiedPayment) {
      await verifiedPayment.updateOne({
        'metadata.hotelbedsReference': hbxRef,
        'metadata.hotelbedsBookingData': data,
        updatedAt: confirmedAt
      });
    }

    res.json({ success: true, data: { ...data, bookingId: savedBooking?._id, bookingReference: hbxRef } });
  } catch (error) {
    const status = error.statusCode || error.status || (error.name === 'AbortError' ? 504 : 500);
    res.status(status).json({ success: false, error: error.message });
  }
});

// Get booking (fail-closed MongoDB ownership check)
router.get('/booking/:bookingReference', authUser, async (req, res) => {
  try {
    const { bookingReference } = req.params;
    const isAdmin = req.user?.role === 'admin' || req.user?.role === 'super_admin';

    if (!isAdmin) {
      const localBooking = await bookingModel.findOne({
        $or: [
          { bookingReference },
          { 'activityBooking.confirmationNumber': bookingReference },
          { 'internal.supplierReference': bookingReference }
        ],
        bookingType: 'activity'
      });

      if (!localBooking) {
        return res.status(404).json({ success: false, error: 'Activity booking not found' });
      }
      if (!localBooking.user || String(localBooking.user) !== String(req.user?._id)) {
        return res.status(403).json({ success: false, error: 'Access denied' });
      }
    }

    const data = await activitiesService.getBooking(bookingReference);
    res.json({ success: true, data });
  } catch (error) {
    const status = error.statusCode || error.status || (error.name === 'AbortError' ? 504 : 500);
    res.status(status).json({ success: false, error: error.message });
  }
});

module.exports = router;
