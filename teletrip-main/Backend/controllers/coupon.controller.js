const Coupon = require('../models/coupon.model');
const AdminActivity = require('../models/adminactivity.model');
const ApiResponse = require('../utils/response.util');
const { asyncErrorHandler } = require('../middlewares/errorHandler.middleware');
const { escapeRegex } = require('../utils/querySanitizer.util');

// GET all coupons (admin)
const getCoupons = asyncErrorHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(Math.max(1, parseInt(req.query.limit, 10) || 20), 100);
  const skip = (page - 1) * limit;

  const query = {};
  if (req.query.status === 'active') {
    query.isActive = true;
    query.validUntil = { $gte: new Date() };
  } else if (req.query.status === 'expired') {
    query.validUntil = { $lt: new Date() };
  } else if (req.query.status === 'inactive') {
    query.isActive = false;
  }

  if (req.query.search) {
    const safeSearch = escapeRegex(req.query.search);
    if (safeSearch) {
      const searchRegex = new RegExp(safeSearch, 'i');
      query.$or = [
        { code: searchRegex },
        { description: searchRegex }
      ];
    }
  }

  const [coupons, total] = await Promise.all([
    Coupon.find(query)
      .populate('createdBy', 'fullname email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Coupon.countDocuments(query)
  ]);

  return ApiResponse.success(res, {
    coupons,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1
    }
  }, 'Coupons retrieved successfully');
});

// POST create coupon (admin)
const createCoupon = asyncErrorHandler(async (req, res) => {
  const {
    code,
    description,
    discountType,
    discountValue,
    minBookingAmount,
    maxDiscountAmount,
    currency,
    validFrom,
    validUntil,
    usageLimit,
    applicableDestinations,
    conditionScope,
    applicableCities,
    applicableHotels,
    priceIncreasePercentage
  } = req.body;

  if (!code || discountValue === undefined || !validUntil) {
    return ApiResponse.badRequest(res, 'Code, discount value, and expiration date are required');
  }

  const parsedDiscountValue = Number(discountValue);
  if (!Number.isFinite(parsedDiscountValue) || parsedDiscountValue <= 0) {
    return ApiResponse.badRequest(res, 'Discount value must be a finite positive number');
  }

  const parsedPriceIncrease = priceIncreasePercentage !== undefined ? Number(priceIncreasePercentage) : 0;
  if (!Number.isFinite(parsedPriceIncrease) || parsedPriceIncrease < 0 || parsedPriceIncrease > 100) {
    return ApiResponse.badRequest(res, 'Conditional price increase percentage must be between 0 and 100');
  }

  const parsedValidUntil = new Date(validUntil);
  if (Number.isNaN(parsedValidUntil.getTime())) {
    return ApiResponse.badRequest(res, 'Valid expiration date is required');
  }

  const parsedValidFrom = validFrom ? new Date(validFrom) : new Date();
  if (Number.isNaN(parsedValidFrom.getTime())) {
    return ApiResponse.badRequest(res, 'Valid start date is required');
  }

  const cleanCode = code.trim().toUpperCase();
  const existing = await Coupon.findOne({ code: cleanCode });
  if (existing) {
    return ApiResponse.badRequest(res, `Coupon code '${cleanCode}' already exists`);
  }

  const coupon = await Coupon.create({
    code: cleanCode,
    description: description ? description.trim() : '',
    discountType: discountType || 'percentage',
    discountValue: parsedDiscountValue,
    minBookingAmount: minBookingAmount !== undefined ? Number(minBookingAmount) : 0,
    maxDiscountAmount: maxDiscountAmount ? Number(maxDiscountAmount) : null,
    currency: (currency || 'USD').toUpperCase(),
    validFrom: parsedValidFrom,
    validUntil: parsedValidUntil,
    usageLimit: usageLimit !== undefined ? Number(usageLimit) : 100,
    applicableDestinations: Array.isArray(applicableDestinations) ? applicableDestinations : [],
    conditionScope: ['all', 'city', 'hotel', 'custom'].includes(conditionScope) ? conditionScope : 'all',
    applicableCities: Array.isArray(applicableCities) ? applicableCities.map((c) => String(c).trim()).filter(Boolean) : [],
    applicableHotels: Array.isArray(applicableHotels) ? applicableHotels.map((h) => String(h).trim()).filter(Boolean) : [],
    priceIncreasePercentage: parsedPriceIncrease,
    createdBy: req.user?._id || req.user?.id
  });

  try {
    await AdminActivity.create({
      admin: req.user?._id || req.user?.id,
      action: 'coupon_created',
      target: 'coupon',
      targetId: coupon._id,
      details: { code: coupon.code, discountType: coupon.discountType, discountValue: coupon.discountValue },
      metadata: { newValues: coupon.toObject(), reason: 'Created new discount promo coupon' }
    });
  } catch (err) {
    console.error('[Coupon] Activity log error:', err.message);
  }

  return ApiResponse.created(res, coupon, 'Coupon created successfully');
});

// PUT update coupon (admin)
const updateCoupon = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const existing = await Coupon.findById(id);
  if (!existing) {
    return ApiResponse.notFound(res, 'Coupon not found');
  }

  const oldValues = existing.toObject();
  const updatable = [
    'description', 'discountType', 'discountValue', 'minBookingAmount',
    'maxDiscountAmount', 'currency', 'validFrom', 'validUntil',
    'usageLimit', 'applicableDestinations', 'isActive',
    'conditionScope', 'applicableCities', 'applicableHotels', 'priceIncreasePercentage'
  ];

  for (const field of updatable) {
    if (req.body[field] !== undefined) {
      if (field === 'validUntil' || field === 'validFrom') {
        const dt = new Date(req.body[field]);
        if (Number.isNaN(dt.getTime())) {
          return ApiResponse.badRequest(res, `Invalid date for ${field}`);
        }
        existing[field] = dt;
      } else if (field === 'discountValue') {
        const val = Number(req.body[field]);
        if (!Number.isFinite(val) || val <= 0) {
          return ApiResponse.badRequest(res, 'Discount value must be a finite positive number');
        }
        existing[field] = val;
      } else if (field === 'priceIncreasePercentage') {
        const inc = Number(req.body[field]);
        if (!Number.isFinite(inc) || inc < 0 || inc > 100) {
          return ApiResponse.badRequest(res, 'Conditional price increase percentage must be between 0 and 100');
        }
        existing[field] = inc;
      } else {
        existing[field] = req.body[field];
      }
    }
  }

  await existing.save();

  try {
    await AdminActivity.create({
      admin: req.user?._id || req.user?.id,
      action: 'coupon_updated',
      target: 'coupon',
      targetId: existing._id,
      metadata: { oldValues, newValues: existing.toObject(), reason: 'Updated promo coupon' }
    });
  } catch (err) {
    console.error('[Coupon] Activity log error:', err.message);
  }

  return ApiResponse.success(res, existing, 'Coupon updated successfully');
});

// DELETE coupon (admin)
const deleteCoupon = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const coupon = await Coupon.findByIdAndDelete(id);
  if (!coupon) {
    return ApiResponse.notFound(res, 'Coupon not found');
  }

  try {
    await AdminActivity.create({
      admin: req.user?._id || req.user?.id,
      action: 'coupon_deleted',
      target: 'coupon',
      targetId: coupon._id,
      metadata: { oldValues: coupon.toObject(), reason: 'Deleted promo coupon' }
    });
  } catch (err) {
    console.error('[Coupon] Activity log error:', err.message);
  }

  return ApiResponse.success(res, { deletedId: id }, 'Coupon deleted successfully');
});

// PATCH toggle coupon active state (admin)
const toggleCoupon = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  const coupon = await Coupon.findById(id);
  if (!coupon) {
    return ApiResponse.notFound(res, 'Coupon not found');
  }

  coupon.isActive = !coupon.isActive;
  await coupon.save();

  return ApiResponse.success(res, coupon, `Coupon ${coupon.isActive ? 'activated' : 'deactivated'}`);
});

// POST validate coupon (Storefront Checkout validation)
const validateCoupon = asyncErrorHandler(async (req, res) => {
  const { code, bookingAmount, destination, city, hotelName, hotelCode } = req.body;

  if (!code) {
    return ApiResponse.badRequest(res, 'Coupon code is required');
  }

  const cleanCode = code.trim().toUpperCase();
  const coupon = await Coupon.findOne({ code: cleanCode });

  if (!coupon) {
    return ApiResponse.badRequest(res, 'Invalid coupon code');
  }

  if (!coupon.isActive) {
    return ApiResponse.badRequest(res, 'This coupon is no longer active');
  }

  const now = new Date();
  if (coupon.validFrom && now < new Date(coupon.validFrom)) {
    return ApiResponse.badRequest(res, 'This coupon is not yet valid');
  }

  if (coupon.validUntil && now > new Date(coupon.validUntil)) {
    return ApiResponse.badRequest(res, 'This coupon has expired');
  }

  if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) {
    return ApiResponse.badRequest(res, 'This coupon has reached its maximum usage limit');
  }

  // Conditional city / hotel / destination matching
  const targetCities = [
    ...(Array.isArray(coupon.applicableCities) ? coupon.applicableCities : []),
    ...(Array.isArray(coupon.applicableDestinations) ? coupon.applicableDestinations : [])
  ].map((s) => String(s).trim().toLowerCase()).filter(Boolean);
  const targetHotels = (Array.isArray(coupon.applicableHotels) ? coupon.applicableHotels : [])
    .map((s) => String(s).trim().toLowerCase()).filter(Boolean);

  const hasConditionalTargets = coupon.conditionScope !== 'all' || targetCities.length > 0 || targetHotels.length > 0;
  let conditionMatched = true;
  if (hasConditionalTargets && (targetCities.length > 0 || targetHotels.length > 0)) {
    const cityHaystack = [city, destination].filter(Boolean).join(' ').toLowerCase();
    const hotelHaystack = [hotelName, hotelCode].filter(Boolean).join(' ').toLowerCase();
    const matchesCity = targetCities.some((c) => cityHaystack.includes(c) || c.includes(cityHaystack && cityHaystack.split(',')[0].trim()));
    const matchesHotel = targetHotels.some((h) => hotelHaystack.includes(h));
    conditionMatched = matchesCity || matchesHotel;
    if (!conditionMatched) {
      return ApiResponse.badRequest(res, 'This promo code is not valid for the selected city or hotel.');
    }
  }

  const amount = Number(bookingAmount) || 0;
  if (coupon.minBookingAmount && amount < coupon.minBookingAmount) {
    return ApiResponse.badRequest(res, `Minimum booking amount of ${coupon.currency} ${coupon.minBookingAmount} required for this coupon`);
  }

  // Apply conditional price increase percentage (mirrors Dummy Crossout Discount % logic)
  const increasePct = Number(coupon.priceIncreasePercentage) || 0;
  const adjustedBaseAmount = increasePct > 0
    ? Math.round(amount * (1 + increasePct / 100) * 100) / 100
    : amount;

  // Calculate discount on adjusted base amount
  let discountAmount = 0;
  if (coupon.discountType === 'percentage') {
    discountAmount = (adjustedBaseAmount * coupon.discountValue) / 100;
    if (coupon.maxDiscountAmount && discountAmount > coupon.maxDiscountAmount) {
      discountAmount = coupon.maxDiscountAmount;
    }
  } else {
    // fixed amount
    discountAmount = Math.min(coupon.discountValue, adjustedBaseAmount);
  }

  discountAmount = Math.round(discountAmount * 100) / 100;
  const finalAmount = Math.max(0, Math.round((adjustedBaseAmount - discountAmount) * 100) / 100);

  return ApiResponse.success(res, {
    valid: true,
    code: coupon.code,
    description: coupon.description,
    discountType: coupon.discountType,
    discountValue: coupon.discountValue,
    priceIncreasePercentage: increasePct,
    adjustedBaseAmount,
    discountAmount,
    originalAmount: amount,
    finalAmount,
    currency: coupon.currency
  }, 'Coupon applied successfully!');
});

module.exports = {
  getCoupons,
  createCoupon,
  updateCoupon,
  deleteCoupon,
  toggleCoupon,
  validateCoupon
};
