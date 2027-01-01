// Telitrip Web Push Service Worker
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Telitrip',
    body: 'You have a new update from Telitrip.',
    url: '/',
    icon: '/images/Favicon.png',
    badge: '/images/Favicon.png',
    tag: 'telitrip-notification',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  const notificationOptions = {
    body: payload.body,
    icon: payload.icon,
    badge: payload.badge,
    tag: payload.tag,
    requireInteraction: Boolean(payload.requireInteraction),
    data: {
      url: payload.url || '/',
      actionUrls: Array.isArray(payload.actions)
        ? payload.actions.reduce((acc, a) => {
            if (a && a.action && a.url) acc[a.action] = a.url;
            return acc;
          }, {})
        : {},
      ...(payload.data || {}),
    },
  };

  if (payload.image) {
    notificationOptions.image = payload.image;
  }

  if (Array.isArray(payload.actions) && payload.actions.length > 0) {
    notificationOptions.actions = payload.actions.slice(0, 2).map((a) => ({
      action: a.action,
      title: a.title,
    }));
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, notificationOptions)
  );
});

function toSafeSameOriginUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '/';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '/';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (parsed.origin === self.location.origin && (parsed.protocol === 'https:' || parsed.protocol === 'http:')) {
      return parsed.href;
    }
  } catch {
    // fallback below
  }
  return '/';
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const actionUrls = event.notification.data?.actionUrls || {};
  const rawTargetUrl = (event.action && actionUrls[event.action]) || event.notification.data?.url || '/';
  const targetUrl = toSafeSameOriginUrl(rawTargetUrl);

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client && client.url.includes(self.location.origin)) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
