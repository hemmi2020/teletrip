const mongoose = require('mongoose');

const destinationSchema = new mongoose.Schema({
  // Existing fields
  name: { type: String, required: true },
  country: { type: String, required: true },
  image: { type: String, required: true },
  tag: { type: String, default: '' },
  description: { type: String, default: '' },
  isActive: { type: Boolean, default: true },
  order: { type: Number, default: 0 },

  // Rich content fields
  slug: { type: String },
  heroImage: { type: String, default: '' },
  gallery: [{ type: String }],
  longDescription: { type: String, default: '' },
  highlights: [{ type: String }],
  seo: {
    metaTitle: { type: String, default: '' },
    metaDescription: { type: String, default: '' },
    ogImage: { type: String, default: '' },
  },
  isFeatured: { type: Boolean, default: false },
  continent: { type: String, default: '' },

  // Promotional & Deals Engine fields (100% backward-compatible)
  promoType: { type: String, enum: ['hotel', 'activity', 'transfer'], default: 'hotel' },
  promoTitle: { type: String, default: '' },
  promoSubtitle: { type: String, default: '' },
  promoBadge: { type: String, default: '' },
  ctaText: { type: String, default: 'Explore Deal' },
  isSpotlight: { type: Boolean, default: false },
  startingPrice: { type: Number, default: null },
  originalPrice: { type: Number, default: null },
  currency: { type: String, default: 'PKR' },
  couponCode: { type: String, default: '', uppercase: true, trim: true },
  promoStartDate: { type: Date, default: null },
  promoEndDate: { type: Date, default: null },
  showCountdown: { type: Boolean, default: true },
  bookingConfig: {
    targetScope: { type: String, enum: ['city', 'specific'], default: 'city' },
    destination: { type: String, default: '' },
    destinationCode: { type: String, default: '' },
    hotelCode: { type: String, default: '' },
    hotelName: { type: String, default: '' },
    activityCode: { type: String, default: '' },
    activityName: { type: String, default: '' },
    checkInOffsetDays: { type: Number, default: 7 },
    nights: { type: Number, default: 3 },
    checkIn: { type: String, default: '' },
    checkOut: { type: String, default: '' },
    adults: { type: Number, default: 2 },
    children: { type: Number, default: 0 },
    luxuryOnly: { type: Boolean, default: false },
    freeCancellationOnly: { type: Boolean, default: false },
    fromType: { type: String, default: 'IATA' },
    fromCode: { type: String, default: '' },
    fromName: { type: String, default: '' },
    toType: { type: String, default: 'ATLAS' },
    toCode: { type: String, default: '' },
    toName: { type: String, default: '' },
  },
  clicks: { type: Number, default: 0 },
  lastClickedAt: { type: Date, default: null },
}, { timestamps: true });

// Indexes for efficient queries
destinationSchema.index({ slug: 1 }, { unique: true, sparse: true });
destinationSchema.index({ isFeatured: 1, order: 1 });
destinationSchema.index({ isActive: 1, isSpotlight: -1, order: 1 });
destinationSchema.index({ continent: 1, isActive: 1 });

module.exports = mongoose.model('Destination', destinationSchema);
