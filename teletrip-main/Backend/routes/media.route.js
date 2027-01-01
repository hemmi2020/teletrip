const express = require('express');
const multer = require('multer');
const { Readable } = require('stream');
const mongoose = require('mongoose');
const MediaAsset = require('../models/mediaAsset.model');
const { requireAdmin } = require('../middlewares/auth.middleware');

const publicRouter = express.Router();
const adminRouter = express.Router();

const BUCKET_NAME = 'media_assets';

function getBucket() {
  const db = mongoose.connection?.db;
  if (!db) throw new Error('Database connection is not ready for media storage.');
  return new mongoose.mongo.GridFSBucket(db, { bucketName: BUCKET_NAME });
}

function escapeRegex(str) {
  return String(str || '').slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasValidMagicBytes(buffer, mimetype = '') {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return false;
  const mt = String(mimetype || '').toLowerCase();
  if (mt === 'image/jpeg' || mt === 'image/jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mt === 'image/png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
      buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
    );
  }
  if (mt === 'image/gif') {
    return buffer.slice(0, 4).toString('ascii') === 'GIF8';
  }
  if (mt === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
      buffer.slice(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mt === 'image/x-icon' || mt === 'image/vnd.microsoft.icon') {
    return buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0x01 && buffer[3] === 0x00;
  }
  if (mt === 'video/mp4') {
    return buffer.length >= 12 && buffer.slice(4, 8).toString('ascii') === 'ftyp';
  }
  return false;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = /^(image\/(jpeg|jpg|png|webp|gif|x-icon|vnd\.microsoft\.icon)|video\/mp4)$/i;
    if (allowed.test(file.mimetype)) cb(null, true);
    else cb(new Error('Unsupported file type. Upload PNG, JPG, WebP, GIF, ICO, or MP4 (SVG disabled for security).'));
  },
});

// ── PUBLIC STREAM ──────────────────────────────────────────────────────────
publicRouter.get('/:id', async (req, res) => {
  try {
    const id = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid media ID' });
    }
    const bucket = getBucket();
    const objectId = new mongoose.Types.ObjectId(id);
    const files = await bucket.find({ _id: objectId }).toArray();
    if (!files || files.length === 0) {
      return res.status(404).json({ success: false, message: 'Media not found' });
    }
    const fileDoc = files[0];
    const ct = fileDoc.contentType || 'application/octet-stream';
    res.setHeader('Content-Type', ct);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    if (/svg/i.test(ct)) {
      res.setHeader('Content-Disposition', 'attachment');
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    const stream = bucket.openDownloadStream(objectId);
    stream.on('error', () => {
      if (!res.headersSent) res.status(404).end();
    });
    stream.pipe(res);
  } catch (err) {
    if (!res.headersSent) res.status(500).json({ success: false, message: 'Failed to stream media' });
  }
});

// ── ADMIN ROUTES ───────────────────────────────────────────────────────────
adminRouter.use(...requireAdmin);

adminRouter.get('/', async (req, res) => {
  try {
    const query = {};
    const folder = String(req.query.folder || '').trim();
    const search = String(req.query.search || '').trim();
    if (folder && folder !== 'all') query.folder = folder;
    if (search) {
      const safeSearch = escapeRegex(search);
      query.$or = [
        { originalName: { $regex: safeSearch, $options: 'i' } },
        { altText: { $regex: safeSearch, $options: 'i' } },
      ];
    }
    const assets = await MediaAsset.find(query).sort({ createdAt: -1 }).limit(120).lean();
    res.json({ success: true, data: assets });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load media library' });
  }
});

adminRouter.post('/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file provided' });
    }
    if (!hasValidMagicBytes(req.file.buffer, req.file.mimetype)) {
      return res.status(400).json({ success: false, message: 'Unsupported or mismatched file binary signature' });
    }
    const folder = ['general', 'logos', 'hero', 'promos', 'pages'].includes(req.body?.folder)
      ? req.body.folder
      : 'general';
    const altText = String(req.body?.altText || '').trim();
    const safeName = String(req.file.originalname || 'asset')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 80);

    const bucket = getBucket();
    const gridFsId = await new Promise((resolve, reject) => {
      const uploadStream = bucket.openUploadStream(safeName, {
        contentType: req.file.mimetype,
        metadata: { originalName: req.file.originalname, folder, uploadedAt: new Date() },
      });
      uploadStream.on('error', reject);
      uploadStream.on('finish', () => resolve(uploadStream.id));
      Readable.from(req.file.buffer).pipe(uploadStream);
    });

    const asset = await MediaAsset.create({
      filename: safeName,
      originalName: req.file.originalname || safeName,
      mimeType: req.file.mimetype,
      size: req.file.size || req.file.buffer.length,
      url: `/api/media/${gridFsId}`,
      gridFsId,
      folder,
      altText,
      uploadedBy: req.user?._id || req.user?.id || null,
    });

    res.status(201).json({ success: true, data: asset, message: 'Uploaded to Media Library' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Upload failed' });
  }
});

adminRouter.delete('/:id', async (req, res) => {
  try {
    const asset = await MediaAsset.findById(req.params.id);
    if (!asset) {
      return res.status(404).json({ success: false, message: 'Asset not found' });
    }
    try {
      const bucket = getBucket();
      await bucket.delete(asset.gridFsId);
    } catch (_) {
      // Ignore if GridFS chunk already missing
    }
    await asset.deleteOne();
    res.json({ success: true, message: 'Asset deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to delete asset' });
  }
});

module.exports = { publicRouter, adminRouter, hasValidMagicBytes };
