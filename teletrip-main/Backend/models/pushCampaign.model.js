const mongoose = require('mongoose');

const pushCampaignSchema = new mongoose.Schema(
  {
    audience: {
      type: String,
      enum: ['admins', 'customers', 'marketing', 'all', 'user'],
      required: true,
      index: true,
    },
    targetUser: {
      type: String,
      default: null,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      maxlength: 300,
    },
    url: {
      type: String,
      default: '/',
    },
    image: {
      type: String,
      default: null,
    },
    sent: { type: Number, default: 0 },
    failed: { type: Number, default: 0 },
    removed: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    skipped: { type: Boolean, default: false },
    sentBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'user',
      default: null,
    },
  },
  { timestamps: true }
);

pushCampaignSchema.index({ createdAt: -1 });

module.exports = mongoose.model('PushCampaign', pushCampaignSchema);
