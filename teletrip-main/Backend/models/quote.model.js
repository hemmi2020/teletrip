const mongoose = require('mongoose');

const excludedTaxSchema = new mongoose.Schema(
  {
    amount: { type: String },
    currency: { type: String },
    included: { type: Boolean, default: false },
    type: { type: String },
    subType: { type: String },
    description: { type: String },
  },
  { _id: false }
);

const quoteSchema = new mongoose.Schema({
  quoteId: { 
    type: String, 
    required: true, 
    unique: true, 
    index: true 
  },
  rateKey: { 
    type: String, 
    required: true, 
    index: true 
  },
  hotelbedsRateKey: { 
    type: String 
  },
  hotelCode: { 
    type: String 
  },
  hotelName: { 
    type: String 
  },
  checkIn: { 
    type: String 
  },
  checkOut: { 
    type: String 
  },
  displayCurrency: { 
    type: String, 
    default: 'PKR' 
  },
  totalPkr: { 
    type: Number, 
    required: true 
  },
  baseFarePkr: { 
    type: Number, 
    required: true 
  },
  taxesAndFeesPkr: { 
    type: Number, 
    default: 0 
  },
  excludedTaxes: [excludedTaxSchema],
  cancellationPolicies: [{
    amountPkr: Number,
    amount: Number,
    currency: String,
    from: String,
    isFullPenalty: Boolean
  }],
  hotelbedsCancellationDeadline: {
    type: Date
  },
  customerCancellationDeadline: {
    type: Date
  },
  cancellationBracket: {
    type: String
  },
  isFreeCancellation: {
    type: Boolean,
    default: false
  },
  rawSupplierCancellationPolicies: {
    type: Array,
    default: []
  },
  rooms: { 
    type: Array, 
    default: [] 
  },
  // Secure server-only audit fields (never sent to client)
  supplierCurrency: { 
    type: String, 
    default: 'AED' 
  },
  supplierNet: { 
    type: Number 
  },
  markupRuleApplied: { 
    type: Object 
  },
  exchangeRateUsed: { 
    type: Number 
  },
  fxSpreadBufferUsed: { 
    type: Number, 
    default: 1.02 
  },
  serviceChargePctUsed: { 
    type: Number 
  },
  expiresAt: { 
    type: Date, 
    required: true, 
    index: { expires: 0 } // MongoDB TTL index automatically cleans up expired quotes
  },
  createdAt: { 
    type: Date, 
    default: Date.now 
  }
});

module.exports = mongoose.model('Quote', quoteSchema);
