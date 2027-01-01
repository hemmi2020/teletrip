const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');





// Admin Activity Log Model
const adminActivitySchema = new mongoose.Schema({
  admin: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'user',
    required: false
  },
  actorType: {
    type: String,
    enum: ['admin', 'customer', 'system', 'guest'],
    default: 'admin',
    index: true
  },
  actorEmail: {
    type: String,
    trim: true,
    index: true
  },
  actorRole: {
    type: String,
    trim: true
  },
  requestId: {
    type: String,
    trim: true,
    index: true
  },
  method: {
    type: String,
    trim: true
  },
  path: {
    type: String,
    trim: true
  },
  statusCode: {
    type: Number
  },
  outcome: {
    type: String,
    enum: ['success', 'failed'],
    default: 'success',
    index: true
  },
  durationMs: {
    type: Number
  },
  expiresAt: {
    type: Date,
    default: null
  },
  action: {
    type: String,
    required: true,
    trim: true
  },
  target: {
    type: String, // 'user', 'booking', 'payment', 'hotel', 'markup', 'coupon', 'cms', 'settings', 'page', 'media', 'promo', 'rbac', 'support', 'email', 'push', 'system'
    required: true,
    trim: true
  },
  targetId: mongoose.Schema.Types.ObjectId,
  details: mongoose.Schema.Types.Mixed,
  ipAddress: String,
  userAgent: String,
  metadata: {
    oldValues: mongoose.Schema.Types.Mixed,
    newValues: mongoose.Schema.Types.Mixed,
    reason: String
  }
}, {
  timestamps: true
});

adminActivitySchema.index({ createdAt: -1 });
adminActivitySchema.index({ target: 1, createdAt: -1 });
adminActivitySchema.index({ admin: 1, createdAt: -1 });
adminActivitySchema.index({ actorType: 1, createdAt: -1 });
adminActivitySchema.index({ outcome: 1, createdAt: -1 });
adminActivitySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const AdminActivity = mongoose.model('AdminActivity', adminActivitySchema);

module.exports = AdminActivity;