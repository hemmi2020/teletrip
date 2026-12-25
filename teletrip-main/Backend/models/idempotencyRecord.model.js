const mongoose = require('mongoose');

const idempotencyRecordSchema = new mongoose.Schema({
  key: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200
  },
  userId: {
    type: String,
    required: true
  },
  route: {
    type: String,
    required: true
  },
  status: {
    type: String,
    enum: ['in_progress', 'completed'],
    default: 'in_progress'
  },
  statusCode: {
    type: Number
  },
  responseBody: {
    type: mongoose.Schema.Types.Mixed
  },
  createdAt: {
    type: Date,
    default: Date.now,
    expires: 86400 // Auto-expire after 24 hours
  }
});

idempotencyRecordSchema.index({ key: 1, userId: 1, route: 1 }, { unique: true });

module.exports = mongoose.model('IdempotencyRecord', idempotencyRecordSchema);
