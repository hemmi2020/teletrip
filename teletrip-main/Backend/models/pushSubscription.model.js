const mongoose = require('mongoose');

const pushSubscriptionSchema = new mongoose.Schema({
  endpoint: {
    type: String,
    required: true
  },
  endpointHash: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  keys: {
    p256dh: { type: String, required: true },
    auth: { type: String, required: true }
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'user',
    default: null,
    index: true
  },
  userRole: {
    type: String,
    enum: ['guest', 'user', 'agent', 'partner', 'admin', 'super_admin'],
    default: 'guest',
    index: true
  },
  userAgent: {
    type: String,
    default: null
  },
  marketingOptIn: {
    type: Boolean,
    default: true,
    index: true
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('PushSubscription', pushSubscriptionSchema);
