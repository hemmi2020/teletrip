let Sentry = null;
let sentryInitialized = false;

function initSentry() {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn || !String(dsn).trim() || sentryInitialized) {
    return false;
  }

  try {
    Sentry = require('@sentry/node');
    Sentry.init({
      dsn: String(dsn).trim(),
      environment: process.env.NODE_ENV || 'production',
      tracesSampleRate: 0.1,
      beforeSend(event) {
        if (event.request?.headers) {
          delete event.request.headers.authorization;
          delete event.request.headers.cookie;
          delete event.request.headers['x-site-access-token'];
        }
        return event;
      }
    });
    sentryInitialized = true;
    console.log('[Sentry] Backend error monitoring initialized');
    return true;
  } catch (err) {
    console.warn('[Sentry] Initialization skipped:', err.message);
    Sentry = null;
    sentryInitialized = false;
    return false;
  }
}

function captureBackendException(error, context = {}) {
  if (!sentryInitialized || !Sentry || !error) return;
  try {
    Sentry.withScope((scope) => {
      if (context.requestId) scope.setTag('requestId', String(context.requestId));
      if (context.method) scope.setTag('method', String(context.method));
      if (context.path) scope.setTag('path', String(context.path));
      if (context.url) scope.setExtra('url', String(context.url));
      if (context.userId || context.userEmail || context.userRole) {
        scope.setUser({
          ...(context.userId ? { id: String(context.userId) } : {}),
          ...(context.userEmail ? { email: String(context.userEmail) } : {}),
          ...(context.userRole ? { role: String(context.userRole) } : {}),
        });
      }
      Sentry.captureException(error);
    });
  } catch {
    // Never let monitoring throw inside error handlers
  }
}

module.exports = {
  initSentry,
  captureBackendException
};
