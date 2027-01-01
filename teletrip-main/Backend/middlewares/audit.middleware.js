const mongoose = require('mongoose');
const { recordAuditEvent } = require('../services/auditLogger.service');

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const ADMIN_ROLES = new Set(['admin', 'super_admin', 'content_editor', 'support_agent']);

const SKIP_PATH_RE = /\/(search|search-auth|availability|checkrate|rates|validate|health|click|webhook-ping|design-lab)(\/|$|\?)/i;

function classifyRequest(method, cleanPath) {
  const p = cleanPath.toLowerCase();
  const verb =
    method === 'POST' ? 'created' :
    method === 'DELETE' ? 'deleted' :
    'updated';

  if (p.includes('/settings/site')) return { target: 'settings', action: `cms.site_settings.${verb}` };
  if (p.includes('/settings/hero')) return { target: 'settings', action: `cms.hero_settings.${verb}` };
  if (p.includes('/settings/announcement')) return { target: 'settings', action: `cms.announcement.${verb}` };
  if (p.includes('/settings/booking-policy')) return { target: 'settings', action: `cms.booking_policy.${verb}` };
  if (p.includes('/settings/notifications')) return { target: 'settings', action: `cms.notifications.${verb}` };
  if (p.includes('/settings/whatsapp')) return { target: 'settings', action: `cms.whatsapp.${verb}` };
  if (p.includes('/settings/')) return { target: 'settings', action: `cms.settings.${verb}` };
  if (p.includes('/admin/team')) return { target: 'rbac', action: `rbac.role_${verb}` };
  if (p.includes('/admin/pages') || p.includes('/api/pages')) return { target: 'page', action: `page.${verb}` };
  if (p.includes('/admin/media') || p.includes('/api/media')) return { target: 'media', action: `media.${verb}` };
  if (p.includes('/destinations')) return { target: 'promo', action: `promo.${verb}` };
  if (p.includes('/markups')) return { target: 'markup', action: `markup.${verb}` };
  if (p.includes('/coupons')) return { target: 'coupon', action: `coupon.${verb}` };
  if (p.includes('/push')) return { target: 'push', action: `push.${verb}` };
  if (p.includes('/email')) return { target: 'email', action: `email.${verb}` };
  if (p.includes('/contact') || p.includes('/support')) return { target: 'support', action: `support.${verb}` };
  if (p.includes('/payments') && p.includes('refund')) return { target: 'payment', action: 'payment.refund' };
  if (p.includes('/payments') && p.includes('initiate')) return { target: 'payment', action: 'payment.initiated' };
  if (p.includes('/payments') && p.includes('pay-on-site')) return { target: 'booking', action: 'booking.pay_on_site_created' };
  if (p.includes('/payments')) return { target: 'payment', action: `payment.${verb}` };
  if (p.includes('/bookings') && p.includes('cancel')) return { target: 'booking', action: 'booking.cancelled' };
  if (p.includes('/bookings') && p.includes('transfer')) return { target: 'booking', action: 'booking.transferred' };
  if (p.includes('/bookings')) return { target: 'booking', action: `booking.${verb}` };
  if (p.includes('/transfers/book')) return { target: 'booking', action: 'transfer_booking.created' };
  if (p.includes('/activities/book')) return { target: 'booking', action: 'activity_booking.created' };
  if (p.includes('/users/login')) return { target: 'user', action: 'auth.login' };
  if (p.includes('/users/register') || p.includes('/users/signup')) return { target: 'user', action: 'auth.register' };
  if (p.includes('/users/logout')) return { target: 'user', action: 'auth.logout' };
  if (p.includes('/users') || p.includes('/user/')) return { target: 'user', action: `user.${verb}` };
  if (p.includes('/currency')) return { target: 'settings', action: `currency.${verb}` };
  if (p.includes('/hotels')) return { target: 'hotel', action: `hotel.${verb}` };
  return { target: 'system', action: `api.${method.toLowerCase()}` };
}

function extractTargetId(cleanPath) {
  const match = cleanPath.match(/\/([a-f\d]{24})(?:\/|$)/i);
  if (match && mongoose.Types.ObjectId.isValid(match[1])) {
    return match[1];
  }
  return undefined;
}

function autoAuditMiddleware(req, res, next) {
  if (!WRITE_METHODS.has(req.method)) return next();
  const cleanPath = (req.originalUrl || req.url || '').split('?')[0];
  if (SKIP_PATH_RE.test(cleanPath)) return next();

  const startNs = process.hrtime.bigint();
  res.on('finish', () => {
    try {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      const { target, action } = classifyRequest(req.method, cleanPath);
      const user = req.user || null;
      const role = user?.role || null;
      let actorType = 'guest';
      if (user) {
        actorType = ADMIN_ROLES.has(role) ? 'admin' : 'customer';
      }

      const ipHeader = req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'];
      const ipAddress = typeof ipHeader === 'string'
        ? ipHeader.split(',')[0].trim()
        : (req.ip || req.socket?.remoteAddress || '');

      recordAuditEvent({
        admin: user?._id || user?.id || undefined,
        actorType,
        actorEmail: user?.email || (typeof req.body?.email === 'string' ? req.body.email : undefined),
        actorRole: role || undefined,
        requestId: req.id,
        method: req.method,
        path: cleanPath,
        statusCode: res.statusCode,
        outcome: res.statusCode >= 400 ? 'failed' : 'success',
        durationMs,
        target,
        targetId: extractTargetId(cleanPath),
        action,
        ipAddress,
        userAgent: req.headers['user-agent'],
        metadata: {
          newValues: req.body && Object.keys(req.body).length > 0 ? req.body : undefined,
          reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
        },
      });
    } catch {
      // Never throw inside finish listener
    }
  });

  next();
}

module.exports = {
  autoAuditMiddleware,
  classifyRequest,
};
