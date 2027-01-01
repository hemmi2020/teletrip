const { Readable } = require('stream');
const mongoose = require('mongoose');

const BUCKET_NAME = 'hero_media';

function isCloudinaryReady() {
  return (
    String(process.env.CLOUDINARY_ENABLED || '').toLowerCase() === 'true' &&
    Boolean(process.env.CLOUDINARY_CLOUD_NAME) &&
    Boolean(process.env.CLOUDINARY_API_KEY) &&
    Boolean(process.env.CLOUDINARY_API_SECRET)
  );
}

function getBucket() {
  const db = mongoose.connection?.db;
  if (!db) {
    throw new Error('Database connection is not ready for media storage.');
  }
  return new mongoose.mongo.GridFSBucket(db, { bucketName: BUCKET_NAME });
}

async function uploadToCloudinary(file) {
  const cloudinary = require('cloudinary').v2;
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });

  const isVideo = file.mimetype.startsWith('video/');
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: 'telitrip/hero',
        resource_type: isVideo ? 'video' : 'image',
      },
      (error, result) => {
        if (error) return reject(error);
        return resolve({
          url: result.secure_url,
          mediaType: isVideo ? 'video' : 'image',
          storage: 'cloudinary',
        });
      }
    );
    Readable.from(file.buffer).pipe(uploadStream);
  });
}

async function uploadToGridFS(file) {
  const bucket = getBucket();
  const isVideo = file.mimetype.startsWith('video/');
  const safeName = String(file.originalname || 'hero-media')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 80);

  return new Promise((resolve, reject) => {
    const uploadStream = bucket.openUploadStream(safeName, {
      contentType: file.mimetype || (isVideo ? 'video/mp4' : 'image/jpeg'),
      metadata: {
        originalName: file.originalname || safeName,
        mediaType: isVideo ? 'video' : 'image',
        size: file.size || file.buffer.length,
        uploadedAt: new Date(),
      },
    });
    uploadStream.on('error', reject);
    uploadStream.on('finish', () => {
      resolve({
        url: `/api/settings/hero/media/${uploadStream.id}`,
        mediaType: isVideo ? 'video' : 'image',
        storage: 'gridfs',
      });
    });
    Readable.from(file.buffer).pipe(uploadStream);
  });
}

async function saveHeroMedia(file) {
  if (!file || !file.buffer) {
    throw new Error('No media file buffer received.');
  }

  let uploadFile = file;
  if (file.mimetype === 'image/jpeg' || file.mimetype === 'image/png') {
    try {
      const sharp = require('sharp');
      const webpBuffer = await sharp(file.buffer)
        .resize({ width: 1920, withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
      const baseName = String(file.originalname || 'hero-media').replace(/\.(jpe?g|png)$/i, '');
      uploadFile = {
        ...file,
        buffer: webpBuffer,
        mimetype: 'image/webp',
        size: webpBuffer.length,
        originalname: `${baseName}.webp`,
      };
    } catch (sharpErr) {
      console.warn('[HERO-MEDIA] WebP conversion skipped:', sharpErr.message);
    }
  }

  if (isCloudinaryReady()) {
    try {
      return await uploadToCloudinary(uploadFile);
    } catch (err) {
      console.warn('[HERO-MEDIA] Cloudinary upload failed, falling back to MongoDB GridFS:', err.message);
    }
  }
  return uploadToGridFS(uploadFile);
}

async function streamHeroMedia(req, res, id) {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ success: false, message: 'Invalid media ID' });
  }

  try {
    const bucket = getBucket();
    const objectId = new mongoose.Types.ObjectId(id);
    const files = await bucket.find({ _id: objectId }).toArray();
    if (!files || files.length === 0) {
      return res.status(404).json({ success: false, message: 'Hero media not found' });
    }

    const fileDoc = files[0];
    const totalLength = fileDoc.length;
    const contentType = fileDoc.contentType || fileDoc.metadata?.contentType || 'application/octet-stream';

    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Type', contentType);

    const range = req.headers.range;
    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : totalLength - 1;

      if (Number.isNaN(start) || start >= totalLength || end >= totalLength || start > end) {
        res.setHeader('Content-Range', `bytes */${totalLength}`);
        return res.status(416).end();
      }

      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalLength}`);
      res.setHeader('Content-Length', chunkSize);

      const stream = bucket.openDownloadStream(objectId, { start, end: end + 1 });
      stream.on('error', () => {
        if (!res.headersSent) res.status(500).end();
      });
      return stream.pipe(res);
    }

    res.setHeader('Content-Length', totalLength);
    const stream = bucket.openDownloadStream(objectId);
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end();
    });
    return stream.pipe(res);
  } catch (err) {
    console.error('[HERO-MEDIA] Stream error:', err.message);
    if (!res.headersSent) {
      return res.status(500).json({ success: false, message: 'Failed to stream hero media' });
    }
    return res.end();
  }
}

module.exports = {
  saveHeroMedia,
  streamHeroMedia,
  isCloudinaryReady,
};
