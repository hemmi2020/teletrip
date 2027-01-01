const mongoose = require('mongoose');

const faqItemSchema = new mongoose.Schema(
  {
    question: { type: String, required: true, trim: true },
    answer: { type: String, required: true, trim: true },
  },
  { _id: false }
);

const staticPageSchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    },
    title: { type: String, required: true, trim: true },
    subtitle: { type: String, default: '', trim: true },
    heroImage: { type: String, default: '', trim: true },
    contentHtml: { type: String, default: '' },
    faqItems: { type: [faqItemSchema], default: [] },
    status: {
      type: String,
      enum: ['draft', 'published'],
      default: 'published',
      index: true,
    },
    isSystemPage: { type: Boolean, default: false },
    seo: {
      metaTitle: { type: String, default: '', trim: true },
      metaDescription: { type: String, default: '', trim: true },
      ogImage: { type: String, default: '', trim: true },
      noindex: { type: Boolean, default: false },
    },
    showInHeader: { type: Boolean, default: false },
    showInFooter: { type: Boolean, default: false },
    footerColumn: { type: String, default: 'Quick Links', trim: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'user', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('StaticPage', staticPageSchema);
