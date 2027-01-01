const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();
const activityContentController = require('../controllers/activityContent.controller');

const SAFE_PARAM_RE = /^[A-Za-z0-9_-]{1,40}$/;

const activityContentLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: (req) => {
    const cfIp = req.headers?.['cf-connecting-ip'];
    if (cfIp && typeof cfIp === 'string') return cfIp.trim();
    const xff = req.headers?.['x-forwarded-for'];
    if (xff && typeof xff === 'string') return xff.split(',')[0].trim();
    return req.ip || req.socket?.remoteAddress || 'unknown';
  },
  validate: { trustProxy: false, xForwardedForHeader: false },
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many activity content requests. Please slow down.' }
});

function validateParams(names) {
  return (req, res, next) => {
    for (const name of names) {
      const val = req.params[name];
      if (val !== undefined && val !== '' && !SAFE_PARAM_RE.test(String(val))) {
        return res.status(400).json({ success: false, error: `Invalid ${name} format` });
      }
    }
    return next();
  };
}

router.use(activityContentLimiter);

router.get(
  '/activities/:language/:activityCode/:modalityCode?',
  validateParams(['language', 'activityCode', 'modalityCode']),
  activityContentController.getActivityContentSimple
);
router.post('/activities', activityContentController.getActivityContentMulti);
router.get('/countries/:language?', validateParams(['language']), activityContentController.getCountries);
router.get(
  '/destinations/:language/:countryCode',
  validateParams(['language', 'countryCode']),
  activityContentController.getDestinations
);
router.get('/currencies/:language?', validateParams(['language']), activityContentController.getCurrencies);
router.get('/languages', activityContentController.getLanguages);
router.get('/segments/:language?', validateParams(['language']), activityContentController.getSegments);

module.exports = router;
