const express = require('express');
const router = express.Router();
const activitiesService = require('../services/activities.service');
const activityContentService = require('../services/activityContent.service');
const paymentModel = require('../models/payment.model');
const bookingModel = require('../models/booking.model');
const { cacheMiddleware } = require('../utils/cache');
const { authUser } = require('../middlewares/auth.middleware');
const { idempotencyGuard } = require('../middlewares/idempotency.middleware');
const { bookingVelocityLimiter } = require('../middlewares/bookingRateLimit.middleware');
const PricingEngine = require('../services/pricingEngine.service');
const currencyService = require('../services/currency.service');
const { evaluateBookingRisk, notifyHighValueOrAdminBooking, logRiskEvent } = require('../services/bookingRiskGuard.service');
const { getBookingPolicySettings, computeCustomerCancellationBracket } = require('../utils/bookingRules.util');

function applyActivityCancellationPolicy(rawPolicies = [], rateClass = '', bookingPolicy = null) {
  const normalized = (Array.isArray(rawPolicies) ? rawPolicies : [])
    .filter(Boolean)
    .map((cp) => ({
      ...cp,
      from: cp.from || cp.dateFrom || null,
      amount: cp.amount ?? cp.price ?? 0,
    }))
    .filter((cp) => cp.from);

  return computeCustomerCancellationBracket(normalized, rateClass, {
    bracketConfig: bookingPolicy,
  });
}

const IMAGE_SIZE_PRIORITY = ['XLARGE2', 'XLARGE', 'LARGE2', 'LARGE', 'BIG', 'MEDIUM', 'SMALL'];

function extractImagesFromContent(contentObj, limit = 6) {
  const rawImages = contentObj?.media?.images;
  if (!Array.isArray(rawImages) || rawImages.length === 0) return [];
  const seen = new Set();
  const result = [];
  for (const img of rawImages) {
    const urls = Array.isArray(img?.urls) ? img.urls.filter((u) => u?.resource) : [];
    if (urls.length === 0) continue;
    let best = null;
    for (const sz of IMAGE_SIZE_PRIORITY) {
      best = urls.find((u) => String(u.sizeType || '').toUpperCase() === sz);
      if (best) break;
    }
    const chosenUrl = (best || urls[0]).resource;
    if (chosenUrl && !seen.has(chosenUrl)) {
      seen.add(chosenUrl);
      result.push(chosenUrl);
      if (result.length >= limit) break;
    }
  }
  return result;
}

// Search activities with validation
router.post('/search', authUser, async (req, res) => {
  try {
    const { destination, destinationCode, country, from, to, paxes = [{ age: 30 }], language = 'en', pagination, keywords } = req.body;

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
      // Allow 3-letter IATA/HBX destination code or known city without geocoding
      lat = '0';
      lon = '0';
    }

    const result = await activitiesService.searchActivities({
      destination,
      destinationCode,
      keywords,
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
      const inlineContent = activity.content || {};
      let images = extractImagesFromContent(inlineContent, 5);
      let contentDescription = inlineContent.description || '';
      let summary = inlineContent.summary || null;
      let activityType = inlineContent.activityFactsheetType;
      let contentSegmentationGroups = inlineContent.segmentationGroups || [];
      let contentScheduling = inlineContent.scheduling || null;
      let contentSupplier = inlineContent.supplier?.name || null;
      let contentVoucherType = inlineContent.redeemInfo?.type || null;
      const inlineSvcTags = [];
      if (inlineContent.featureGroups) {
        inlineContent.featureGroups.forEach(g => {
          (g.included || []).forEach(f => { if (f.description) inlineSvcTags.push(f.description); });
        });
      }
      if (inlineContent.tags) inlineContent.tags.forEach(t => { if (t.name) inlineSvcTags.push(t.name); });
      let contentServices = inlineSvcTags;

      if (images.length === 0 || !contentDescription) {
        try {
          const contentData = await activityContentService.getActivityContentSimple(language, activity.code);
          const content = contentData?.activitiesContent?.[0];
          
          if (images.length === 0 && content?.media?.images) {
            images = extractImagesFromContent(content, 5);
          }
          
          if (!contentDescription && content?.description) contentDescription = content.description;
          if (!summary && content?.summary) summary = content.summary;
          if (!activityType && content?.activityFactsheetType) activityType = content.activityFactsheetType;
          if (!contentSegmentationGroups.length && content?.segmentationGroups) contentSegmentationGroups = content.segmentationGroups;
          if (!contentScheduling && content?.scheduling) contentScheduling = content.scheduling;
          if (!contentSupplier && content?.supplier?.name) contentSupplier = content.supplier.name;
          if (!contentVoucherType && content?.redeemInfo?.type) contentVoucherType = content.redeemInfo.type;
          if (!contentServices.length) {
            const svcTags = [];
            if (content?.featureGroups) {
              content.featureGroups.forEach(g => {
                (g.included || []).forEach(f => { if (f.description) svcTags.push(f.description); });
              });
            }
            if (content?.tags) content.tags.forEach(t => { if (t.name) svcTags.push(t.name); });
            contentServices = svcTags;
          }
        } catch (err) {
          // Content API not available for this activity - use inline search data
        }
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
        images: images,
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
    const { from, to, language = 'en', paxes } = req.query;
    let parsedPaxes = [{ age: 30 }];
    if (paxes) {
      try {
        parsedPaxes = typeof paxes === 'string' ? JSON.parse(paxes) : paxes;
      } catch {
        parsedPaxes = [{ age: 30 }];
      }
    }

    if (!from || !to) {
      return res.status(400).json({ success: false, error: 'Missing: from, to' });
    }

    let detailError = null;
    const [result, contentData] = await Promise.all([
      activitiesService.getActivityDetails(activityCode, from, to, language, parsedPaxes).catch((err) => {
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
    const externalContent = contentData?.activitiesContent?.[0] || {};
    const content = { ...(activity.content || {}), ...externalContent };
    
    let images = extractImagesFromContent(externalContent, 10);
    if (images.length === 0) {
      images = extractImagesFromContent(activity.content, 10);
    }
    // Return only real Hotelbeds images without hardcoded stock fallback

    const bookingPolicy = await getBookingPolicySettings();
    const rawDetailPolicies = activity.modalities?.[0]?.amountsFrom?.[0]?.cancellationPolicies || content.cancellationPolicies || [];
    const topBracket = applyActivityCancellationPolicy(rawDetailPolicies, '', bookingPolicy);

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
      
      currency: activity.currency || result?.currency || 'EUR',
      // Modalities with full rates, sessions, languages, questions & cancellation policies
      modalities: (activity.modalities || []).length > 0 ? (activity.modalities || []).map(m => {
        let pricing = [];
        if (m.amountsFrom && Array.isArray(m.amountsFrom)) {
          pricing = m.amountsFrom.map(a => ({
            amount: a.amount,
            currency: a.currency || activity.currency || 'EUR',
            paxType: a.paxType,
            mandatoryApplyAmount: a.mandatoryApplyAmount,
            boxOfficeAmount: a.boxOfficeAmount
          }));
        } else if (m.rates && Array.isArray(m.rates)) {
          pricing = m.rates.map(r => ({
            rateKey: r.rateKey || r.rateDetails?.[0]?.rateKey,
            amount: r.totalAmount?.amount || r.rateDetails?.[0]?.totalAmount?.amount,
            currency: r.totalAmount?.currency || r.rateDetails?.[0]?.totalAmount?.currency || activity.currency || 'EUR'
          }));
        }

        // Flatten rateDetails across rates so Frontend can pick session + language + exact rateKey
        const rateDetails = (m.rates || []).flatMap(r =>
          (r.rateDetails || []).map(rd => {
            const rdBracket = applyActivityCancellationPolicy(
              rd.cancellationPolicies || r.cancellationPolicies || [],
              r.rateClass || '',
              bookingPolicy
            );
            return {
              rateKey: rd.rateKey || r.rateKey,
              rateCode: r.rateCode,
              rateClass: rdBracket.effectiveRateClass,
              isFreeCancellation: rdBracket.isFreeCancellation,
              isNrf: rdBracket.isNrf,
              customerCancellationDeadline: rdBracket.customerDeadline ? rdBracket.customerDeadline.toISOString() : null,
              name: r.name,
              operationDates: rd.operationDates || [],
              sessions: rd.sessions || [],
              languages: rd.languages || [],
              totalAmount: rd.totalAmount || r.totalAmount || null,
              paxAmounts: rd.paxAmounts || [],
              cancellationPolicies: rdBracket.customerPolicies
            };
          })
        );

        const modBracket = applyActivityCancellationPolicy(
          m.cancellationPolicies || m.rates?.[0]?.rateDetails?.[0]?.cancellationPolicies || [],
          m.rates?.[0]?.rateClass || '',
          bookingPolicy
        );

        return {
          code: m.code,
          name: m.name,
          duration: m.duration?.value ? `${m.duration.value} ${m.duration.metric}` : null,
          pricing,
          rates: m.rates || [],
          rateDetails,
          questions: m.questions || [],
          comments: m.comments || [],
          rateClass: modBracket.effectiveRateClass,
          isFreeCancellation: modBracket.isFreeCancellation,
          isNrf: modBracket.isNrf,
          customerCancellationDeadline: modBracket.customerDeadline ? modBracket.customerDeadline.toISOString() : null,
          cancellationPolicies: modBracket.customerPolicies,
          supplierInformation: m.supplierInformation || null
        };
      }) : content.modalities ? [{
        code: 'default',
        name: 'Standard Option',
        duration: null,
        pricing: [{ amount: null, currency: 'EUR' }],
        rateDetails: [],
        questions: [],
        comments: [],
        rateClass: 'NRF',
        isFreeCancellation: false,
        isNrf: true,
        customerCancellationDeadline: null,
        cancellationPolicies: []
      }] : [],
      
      duration: content.scheduling?.duration?.hours ? `${content.scheduling.duration.hours} hours` : null,
      scheduling: content.scheduling,
      
      // Cancellation policies (CMS NRF cutoff & date brackets applied)
      rateClass: topBracket.effectiveRateClass,
      isFreeCancellation: topBracket.isFreeCancellation,
      isNrf: topBracket.isNrf,
      customerCancellationDeadline: topBracket.customerDeadline ? topBracket.customerDeadline.toISOString() : null,
      cancellationPolicies: topBracket.customerPolicies,
      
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
router.post('/availability', authUser, async (req, res) => {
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
router.post('/booking', authUser, bookingVelocityLimiter, idempotencyGuard, async (req, res) => {
  let lockedPaymentId = null;
  try {
    const { activityCode, modalityCode, rateKey, from, to, paxes, holder, answers, activities, language = 'en', clientReference, paymentId, bookingId, quoteId } = req.body;

    if ((!rateKey && (!activityCode || !modalityCode)) || !from || !to || !holder || !holder.name || !holder.surname) {
      return res.status(400).json({ success: false, error: 'Missing required activity booking (rateKey or activityCode+modalityCode), dates, or holder fields' });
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
        const paidType = String(verifiedPayment.bookingDetails?.bookingType || '').toLowerCase();
        if (paidType && paidType !== 'activity') {
          return res.status(403).json({ success: false, error: 'This payment belongs to a different service type' });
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

      // Atomic lock to prevent concurrent payment reuse / double-booking race
      if (verifiedPayment) {
        const claimed = await paymentModel.findOneAndUpdate(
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
          return res.status(409).json({ success: false, error: 'Activity booking confirmation already in progress or completed for this payment' });
        }
        verifiedPayment = claimed;
        lockedPaymentId = claimed._id;
      }

      // Verify authoritative activity price covers the paid amount (prevents cheap-payment reuse)
      let expectedPkr = 0;
      let supplierNetPkr = 0;
      if (quoteId || rateKey) {
        const qv = await PricingEngine.getVerifiedAmount(quoteId || null, rateKey);
        if (qv?.valid && qv.amountPkr > 0) {
          expectedPkr = Number(qv.amountPkr);
          supplierNetPkr = Number(qv.quote?.supplierNetPkr || 0);
        }
      }
      if (!expectedPkr && activityCode) {
        try {
          const avail = await activitiesService.checkAvailability({ activityCode, modalityCode, from, to, paxes });
          const firstMod = avail?.activities?.[0]?.modalities?.find(m => !modalityCode || m.code === modalityCode) || avail?.activities?.[0]?.modalities?.[0];
          const rawAmt = Number(firstMod?.operationDates?.[0]?.sessions?.[0]?.totalAmount?.amount ?? firstMod?.rates?.[0]?.totalAmount?.amount ?? 0);
          const rawCur = String(firstMod?.operationDates?.[0]?.sessions?.[0]?.totalAmount?.currency || firstMod?.rates?.[0]?.totalAmount?.currency || 'EUR').toUpperCase();
          if (rawAmt > 0) {
            if (rawCur === 'PKR') {
              expectedPkr = rawAmt;
              supplierNetPkr = rawAmt;
            } else {
              const conv = await currencyService.convertCurrency(rawAmt, rawCur);
              if (conv?.totalPKR > 0) {
                expectedPkr = Number(conv.totalPKR);
                supplierNetPkr = Number(conv.basePKR || conv.totalPKR);
              }
            }
          }
        } catch { /* ignore transient lookup */ }
      }
      if (verifiedPayment && expectedPkr > 0 && Number(verifiedPayment.amount) < expectedPkr * 0.97) {
        await paymentModel.updateOne({ _id: lockedPaymentId }, { $set: { 'metadata.supplierConfirmLock': false, updatedAt: new Date() } }).catch(() => {});
        lockedPaymentId = null;
        return res.status(402).json({ success: false, error: 'Payment amount does not cover the requested activity price' });
      }

      const risk = await evaluateBookingRisk({
        bookingType: 'activity',
        userId: req.user._id,
        amountPkr: verifiedPayment?.amount || expectedPkr || 0,
        supplierNetPkr,
        paymentMethod: verifiedPayment?.paymentMethod || 'hblpay',
        paymentAlreadyCaptured: true,
        actorUser: req.user
      });
      if (!risk.allowed) {
        if (lockedPaymentId) {
          await paymentModel.updateOne({ _id: lockedPaymentId }, { $set: { 'metadata.supplierConfirmLock': false, updatedAt: new Date() } }).catch(() => {});
          lockedPaymentId = null;
        }
        return res.status(risk.statusCode || 503).json({ success: false, code: risk.code, error: risk.reason });
      }
    } else {
      // Admin direct call: still enforce kill-switch and audit log
      const adminRisk = await evaluateBookingRisk({
        bookingType: 'activity',
        userId: req.user._id,
        amountPkr: 0,
        paymentMethod: 'admin_direct',
        isAdminOnBehalf: true,
        actorUser: req.user
      });
      if (!adminRisk.allowed) {
        return res.status(adminRisk.statusCode || 503).json({ success: false, code: adminRisk.code, error: adminRisk.reason });
      }
    }

    const sanitizedPayload = {
      activityCode,
      modalityCode,
      rateKey,
      from,
      to,
      paxes,
      answers,
      activities,
      language,
      holder: {
        name: holder.name,
        surname: holder.surname,
        email: holder.email,
        phone: holder.phone
      },
      clientReference: clientReference || `ACT_${Date.now()}`
    };

    const data = await activitiesService.confirmBooking(sanitizedPayload);
    const hbxRef = data?.booking?.reference || data?.reference || sanitizedPayload.clientReference;
    const confirmedAt = new Date();
    const firstAct = data?.booking?.activities?.[0] || {};
    const vouchers = firstAct.vouchers || data?.booking?.vouchers || [];

    const activitySubdoc = {
      holder: sanitizedPayload.holder,
      activities: [{
        code: activityCode || firstAct.code,
        name: firstAct.name || '',
        modality: firstAct.modality?.name || modalityCode,
        modalityCode: modalityCode || firstAct.modality?.code,
        rateKey,
        from,
        to,
        date: new Date(from),
        paxes,
        vouchers,
        supplier: firstAct.supplier || null,
        comments: firstAct.comments || [],
        questions: firstAct.questions || []
      }],
      clientReference: sanitizedPayload.clientReference,
      confirmationNumber: hbxRef,
      voucher: data?.booking?.voucher || data?.voucher || vouchers?.[0]?.url || null,
      vouchers,
      cancellationPolicies: firstAct.cancellationPolicies || []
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
        'metadata.supplierConfirmLock': false,
        updatedAt: confirmedAt
      });
      lockedPaymentId = null;
    }

    setImmediate(() => {
      if (isAdmin) {
        logRiskEvent('admin_direct_activity_booking', {
          userId: req.user._id,
          targetId: savedBooking?._id,
          description: `Admin direct activity booking ${hbxRef}`,
          metadata: { hbxRef, activityCode, modalityCode }
        });
      }
      notifyHighValueOrAdminBooking({
        booking: savedBooking,
        amountPkr: verifiedPayment?.amount || 0,
        isAdminOnBehalf: isAdmin,
        actorUser: req.user,
        via: 'activities_api'
      }).catch(() => {});
    });

    res.json({ success: true, data: { ...data, bookingId: savedBooking?._id, bookingReference: hbxRef } });
  } catch (error) {
    if (lockedPaymentId) {
      await paymentModel.updateOne(
        { _id: lockedPaymentId, 'metadata.hotelbedsReference': { $exists: false } },
        { $set: { 'metadata.supplierConfirmLock': false, updatedAt: new Date() } }
      ).catch(() => {});
    }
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

    const data = await activitiesService.getBooking(bookingReference, req.query.language || 'en');
    res.json({ success: true, data });
  } catch (error) {
    const status = error.statusCode || error.status || (error.name === 'AbortError' ? 504 : 500);
    res.status(status).json({ success: false, error: error.message });
  }
});

// Pre-confirm activity booking (2-step flow step 1)
router.post('/booking/preconfirm', authUser, async (req, res) => {
  try {
    const data = await activitiesService.preConfirmBooking(req.body);
    res.json({ success: true, data });
  } catch (error) {
    const status = error.statusCode || error.status || 500;
    res.status(status).json({ success: false, error: error.message });
  }
});

// Re-confirm activity booking (2-step flow step 2)
router.post('/booking/reconfirm', authUser, async (req, res) => {
  try {
    const data = await activitiesService.reConfirmBooking(req.body);
    res.json({ success: true, data });
  } catch (error) {
    const status = error.statusCode || error.status || 500;
    res.status(status).json({ success: false, error: error.message });
  }
});

// Cancel activity booking (DELETE /api/activities/booking/:bookingReference)
router.delete('/booking/:bookingReference', authUser, async (req, res) => {
  try {
    const { bookingReference } = req.params;
    const language = req.query.language || 'en';
    const isAdmin = req.user?.role === 'admin' || req.user?.role === 'super_admin';

    const localBooking = await bookingModel.findOne({
      $or: [
        { bookingReference },
        { 'activityBooking.confirmationNumber': bookingReference },
        { 'internal.supplierReference': bookingReference }
      ],
      bookingType: 'activity'
    });

    if (!isAdmin) {
      if (!localBooking) {
        return res.status(404).json({ success: false, error: 'Activity booking not found' });
      }
      if (!localBooking.user || String(localBooking.user) !== String(req.user?._id)) {
        return res.status(403).json({ success: false, error: 'Access denied' });
      }
    }

    const data = await activitiesService.cancelBooking(bookingReference, language);

    if (localBooking) {
      localBooking.status = 'cancelled';
      await localBooking.save();
    }

    res.json({ success: true, data });
  } catch (error) {
    const status = error.statusCode || error.status || 500;
    res.status(status).json({ success: false, error: error.message });
  }
});

// List activity bookings (Admin only)
router.get('/bookings/list', authUser, async (req, res) => {
  try {
    const isAdmin = req.user?.role === 'admin' || req.user?.role === 'super_admin';
    if (!isAdmin) {
      return res.status(403).json({ success: false, error: 'Admin access required' });
    }
    const { from, to, start = 1, end = 20, language = 'en' } = req.query;
    if (!from || !to) {
      return res.status(400).json({ success: false, error: 'Missing required query params: from, to' });
    }
    const data = await activitiesService.getBookingList({ from, to, start, end, language });
    res.json({ success: true, data });
  } catch (error) {
    const status = error.statusCode || error.status || 500;
    res.status(status).json({ success: false, error: error.message });
  }
});

module.exports = router;
