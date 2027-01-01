const multer = require('multer');
const path = require('path');
const fs = require('fs');

// Create uploads directory if it doesn't exist
const uploadsDir = path.join(__dirname, '../uploads');
const profilePicturesDir = path.join(uploadsDir, 'profile-pictures');

// Ensure directories exist
[uploadsDir, profilePicturesDir].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// Configure storage
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    // Determine destination based on field name
    let uploadPath = uploadsDir;
    
    if (file.fieldname === 'profilePicture') {
      uploadPath = profilePicturesDir;
    }
    
    cb(null, uploadPath);
  },
  filename: function (req, file, cb) {
    // Create unique filename with sanitized base name and lowercased extension
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const extension = path.extname(file.originalname).toLowerCase();
    const rawBaseName = path.basename(file.originalname, extension);
    const baseName = rawBaseName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'upload';
    
    cb(null, `${baseName}-${uniqueSuffix}${extension}`);
  }
});

// File filter for images
const imageFilter = (req, file, cb) => {
  // Check if file is an image
  if (file.mimetype.startsWith('image/')) {
    // Check file extension
    const allowedExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
    const fileExtension = path.extname(file.originalname).toLowerCase();
    
    if (allowedExtensions.includes(fileExtension)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only JPG, JPEG, PNG, GIF, and WebP images are allowed.'), false);
    }
  } else {
    cb(new Error('Only image files are allowed.'), false);
  }
};

// Configure multer
const upload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
    files: 1 // Maximum 1 file per request
  },
  fileFilter: imageFilter
});

// Error handling middleware for multer errors
const handleUploadError = (error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    switch (error.code) {
      case 'LIMIT_FILE_SIZE':
        return res.status(400).json({
          success: false,
          message: 'File too large. Maximum size is 5MB.',
          error: 'FILE_TOO_LARGE'
        });
      case 'LIMIT_FILE_COUNT':
        return res.status(400).json({
          success: false,
          message: 'Too many files. Maximum 1 file allowed.',
          error: 'TOO_MANY_FILES'
        });
      case 'LIMIT_UNEXPECTED_FILE':
        return res.status(400).json({
          success: false,
          message: 'Unexpected file field.',
          error: 'UNEXPECTED_FIELD'
        });
      default:
        return res.status(400).json({
          success: false,
          message: 'File upload error.',
          error: error.code
        });
    }
  }
  
  // Handle custom file filter errors
  const msg = error?.message || '';
  if (msg.includes('Only image files') || msg.includes('Invalid file type')) {
    return res.status(400).json({
      success: false,
      message: msg,
      error: 'INVALID_FILE_TYPE'
    });
  }
  
  // Pass other errors to default error handler
  next(error);
};

function hasValidImageMagicBytes(buffer, ext = '') {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return false;
  const e = String(ext || '').toLowerCase();
  if (e === '.jpg' || e === '.jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (e === '.png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
      buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
    );
  }
  if (e === '.gif') {
    return buffer.slice(0, 4).toString('ascii') === 'GIF8';
  }
  if (e === '.webp') {
    return (
      buffer.length >= 12 &&
      buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
      buffer.slice(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

const verifyUploadedImageMagicBytes = (req, res, next) => {
  if (!req.file || !req.file.path) return next();
  let fd;
  try {
    const ext = path.extname(req.file.originalname || req.file.path).toLowerCase();
    const header = Buffer.alloc(12);
    fd = fs.openSync(req.file.path, 'r');
    const bytesRead = fs.readSync(fd, header, 0, 12, 0);
    fs.closeSync(fd);
    fd = null;
    if (!hasValidImageMagicBytes(header.slice(0, bytesRead), ext)) {
      try { fs.unlinkSync(req.file.path); } catch {}
      return res.status(400).json({
        success: false,
        message: 'Invalid image binary signature.',
        error: 'INVALID_IMAGE_SIGNATURE'
      });
    }
    return next();
  } catch (err) {
    if (fd !== undefined && fd !== null) {
      try { fs.closeSync(fd); } catch {}
    }
    try { fs.unlinkSync(req.file.path); } catch {}
    return res.status(400).json({
      success: false,
      message: 'Failed to validate uploaded image.',
      error: 'INVALID_IMAGE_SIGNATURE'
    });
  }
};

// Export the configured multer instance and error handler
module.exports = upload;
module.exports.handleUploadError = handleUploadError;
module.exports.verifyUploadedImageMagicBytes = verifyUploadedImageMagicBytes;
module.exports.hasValidImageMagicBytes = hasValidImageMagicBytes;