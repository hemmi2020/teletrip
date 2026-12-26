import * as Sentry from '@sentry/react';

let initialized = false;

export function initFrontendSentry() {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn || !String(dsn).trim() || initialized) {
    return false;
  }

  try {
    Sentry.init({
      dsn: String(dsn).trim(),
      environment: import.meta.env.MODE || 'production',
      tracesSampleRate: 0.1,
      beforeSend(event) {
        if (event.request?.headers) {
          delete event.request.headers.authorization;
          delete event.request.headers.Authorization;
        }
        return event;
      },
    });
    initialized = true;
    return true;
  } catch (err) {
    console.warn('[Sentry] Frontend initialization skipped:', err?.message);
    return false;
  }
}

export function captureFrontendException(error, errorInfo) {
  if (!initialized || !error) return;
  try {
    Sentry.captureException(error, {
      extra: errorInfo ? { componentStack: errorInfo.componentStack } : undefined,
    });
  } catch {
    // Never break ErrorBoundary rendering
  }
}
