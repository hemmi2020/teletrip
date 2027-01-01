const mongoose = require('mongoose');
const Destination = require('../models/destination.model');
const ApiResponse = require('../utils/response.util');
const { asyncErrorHandler } = require('../middlewares/errorHandler.middleware');
const { generateSlug } = require('../utils/slug.util');
const { pickAllowedFields } = require('../utils/querySanitizer.util');

const DESTINATION_ALLOWED_FIELDS = [
  'name', 'country', 'image', 'tag', 'description', 'isActive', 'order',
  'heroImage', 'gallery', 'longDescription', 'highlights', 'seo', 'isFeatured', 'continent',
  'promoType', 'promoTitle', 'promoSubtitle', 'promoBadge', 'ctaText', 'isSpotlight',
  'startingPrice', 'originalPrice', 'currency', 'couponCode', 'promoStartDate', 'promoEndDate',
  'showCountdown', 'bookingConfig'
];

// Build public schedule filter so scheduled future or expired promos auto-hide
const buildLiveFilter = (base = {}, includeExpired = false) => {
  if (includeExpired) return base;
  const now = new Date();
  return {
    ...base,
    $and: [
      { $or: [{ promoStartDate: null }, { promoStartDate: { $exists: false } }, { promoStartDate: { $lte: now } }] },
      { $or: [{ promoEndDate: null }, { promoEndDate: { $exists: false } }, { promoEndDate: { $gte: now } }] }
    ]
  };
};

// Public: Get all active destinations / live promotions
const getDestinations = asyncErrorHandler(async (req, res) => {
  const includeExpired = req.query.includeExpired === 'true';
  const filter = buildLiveFilter({ isActive: true }, includeExpired);
  if (req.query.promoType && ['hotel', 'activity', 'transfer'].includes(String(req.query.promoType).toLowerCase())) {
    filter.promoType = String(req.query.promoType).toLowerCase();
  }
  const destinations = await Destination.find(filter).sort({ isSpotlight: -1, order: 1, createdAt: -1 }).lean();
  return ApiResponse.success(res, destinations, 'Destinations retrieved');
});

// Public: Track click on a promotional deal card
const trackDestinationClick = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return ApiResponse.error(res, 'Invalid destination ID', 400);
  }
  await Destination.findByIdAndUpdate(id, {
    $inc: { clicks: 1 },
    $set: { lastClickedAt: new Date() }
  });
  return ApiResponse.success(res, { tracked: true }, 'Click tracked');
});

// Public: Get a single destination by slug
const getDestinationBySlug = asyncErrorHandler(async (req, res) => {
  const { slug } = req.params;
  const destination = await Destination.findOne({ slug }).lean();
  if (!destination) {
    return ApiResponse.error(res, 'Destination not found', 404);
  }
  return ApiResponse.success(res, destination, 'Destination retrieved');
});

// Public: Get featured destinations (isFeatured: true, isActive: true)
const getFeaturedDestinations = asyncErrorHandler(async (req, res) => {
  const filter = buildLiveFilter({ isFeatured: true, isActive: true }, req.query.includeExpired === 'true');
  const destinations = await Destination.find(filter).sort({ isSpotlight: -1, order: 1 }).lean();
  return ApiResponse.success(res, destinations, 'Featured destinations retrieved');
});

// Admin: Get all destinations (including inactive)
const adminGetDestinations = asyncErrorHandler(async (req, res) => {
  const destinations = await Destination.find().sort({ order: 1, createdAt: -1 }).lean();
  return ApiResponse.success(res, destinations, 'All destinations retrieved');
});

// Admin: Create destination
const createDestination = asyncErrorHandler(async (req, res) => {
  const {
    name, country, image, tag, description, isActive, order,
    heroImage, gallery, longDescription, highlights, seo,
    isFeatured, continent,
    promoType, promoTitle, promoSubtitle, promoBadge, ctaText,
    isSpotlight, startingPrice, originalPrice, currency,
    couponCode, promoStartDate, promoEndDate, showCountdown, bookingConfig
  } = req.body;

  if (!name || !country || !image) {
    return ApiResponse.error(res, 'Name, country, and image are required', 400);
  }

  // Auto-generate slug from name + country
  const slug = generateSlug(name, country);

  // Check for slug uniqueness
  const existingDestination = await Destination.findOne({ slug }).lean();
  if (existingDestination) {
    return ApiResponse.error(res, 'A destination with this slug already exists', 409);
  }

  const destination = await Destination.create({
    name, country, image, tag, description, isActive, order,
    slug, heroImage, gallery, longDescription, highlights, seo,
    isFeatured, continent,
    promoType: ['hotel', 'activity', 'transfer'].includes(promoType) ? promoType : 'hotel',
    promoTitle: promoTitle || '',
    promoSubtitle: promoSubtitle || '',
    promoBadge: promoBadge || '',
    ctaText: ctaText || 'Explore Deal',
    isSpotlight: Boolean(isSpotlight),
    startingPrice: startingPrice !== '' && startingPrice != null ? Number(startingPrice) : null,
    originalPrice: originalPrice !== '' && originalPrice != null ? Number(originalPrice) : null,
    currency: currency || 'PKR',
    couponCode: String(couponCode || '').trim().toUpperCase(),
    promoStartDate: promoStartDate ? new Date(promoStartDate) : null,
    promoEndDate: promoEndDate ? new Date(promoEndDate) : null,
    showCountdown: showCountdown !== false,
    bookingConfig: bookingConfig && typeof bookingConfig === 'object' ? bookingConfig : {}
  });

  return ApiResponse.success(res, destination, 'Destination created', 201);
});

// Admin: Update destination
const updateDestination = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  // Validate ObjectId format
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return ApiResponse.error(res, 'Invalid destination ID', 400);
  }

  const existingDestination = await Destination.findById(id);
  if (!existingDestination) {
    return ApiResponse.error(res, 'Destination not found', 404);
  }

  const updateData = pickAllowedFields(req.body, DESTINATION_ALLOWED_FIELDS);
  if ('couponCode' in updateData) updateData.couponCode = String(updateData.couponCode || '').trim().toUpperCase();
  if ('startingPrice' in updateData) updateData.startingPrice = updateData.startingPrice !== '' && updateData.startingPrice != null ? Number(updateData.startingPrice) : null;
  if ('originalPrice' in updateData) updateData.originalPrice = updateData.originalPrice !== '' && updateData.originalPrice != null ? Number(updateData.originalPrice) : null;
  if ('promoStartDate' in updateData) updateData.promoStartDate = updateData.promoStartDate ? new Date(updateData.promoStartDate) : null;
  if ('promoEndDate' in updateData) updateData.promoEndDate = updateData.promoEndDate ? new Date(updateData.promoEndDate) : null;
  if ('promoType' in updateData && !['hotel', 'activity', 'transfer'].includes(updateData.promoType)) {
    updateData.promoType = 'hotel';
  }

  // Regenerate slug if name or country changed
  const nameChanged = updateData.name && updateData.name !== existingDestination.name;
  const countryChanged = updateData.country && updateData.country !== existingDestination.country;

  if (nameChanged || countryChanged) {
    const newName = updateData.name || existingDestination.name;
    const newCountry = updateData.country || existingDestination.country;
    const newSlug = generateSlug(newName, newCountry);

    // Check slug uniqueness (exclude current document)
    const duplicateSlug = await Destination.findOne({ slug: newSlug, _id: { $ne: id } }).lean();
    if (duplicateSlug) {
      return ApiResponse.error(res, 'A destination with this slug already exists', 409);
    }

    updateData.slug = newSlug;
  }

  const destination = await Destination.findByIdAndUpdate(id, updateData, { new: true, runValidators: true });
  return ApiResponse.success(res, destination, 'Destination updated');
});

// Admin: Reorder destinations (bulk update order values)
const reorderDestinations = asyncErrorHandler(async (req, res) => {
  const { orders } = req.body;

  if (!Array.isArray(orders) || orders.length === 0) {
    return ApiResponse.error(res, 'Orders array is required', 400);
  }

  const bulkOps = orders.map(({ id, order }) => ({
    updateOne: {
      filter: { _id: id },
      update: { $set: { order } }
    }
  }));

  await Destination.bulkWrite(bulkOps);
  return ApiResponse.success(res, null, 'Destinations reordered');
});

// Admin: Delete destination
const deleteDestination = asyncErrorHandler(async (req, res) => {
  const { id } = req.params;

  // Validate ObjectId format
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return ApiResponse.error(res, 'Invalid destination ID', 400);
  }

  const destination = await Destination.findByIdAndDelete(id);
  if (!destination) return ApiResponse.error(res, 'Destination not found', 404);
  return ApiResponse.success(res, null, 'Destination deleted');
});

module.exports = {
  getDestinations,
  getDestinationBySlug,
  getFeaturedDestinations,
  trackDestinationClick,
  adminGetDestinations,
  createDestination,
  updateDestination,
  deleteDestination,
  reorderDestinations
};
