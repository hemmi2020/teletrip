const mongoose = require('mongoose');

const mediaAssetSchema = new mongoose.Schema(
  {
    filename: { type: String, required: true, trim: true },
    originalName: { type: String, required: true, trim: true },
    mimeType: { type: String, required: true, trim: true },
    size: { type: Number, required: true, default: 0 },
    url: { type: String, required: true, trim: true },
    gridFsId: { type: mongoose.Schema.Types.ObjectId, required: true },
    folder: {
      type: String,
      enum: ['general', 'logos', 'hero', 'promos', 'pages'],
      default: 'general',
      index: true,
    },
    altText: { type: String, default: '', trim: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'user', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('MediaAsset', mediaAssetSchema);
