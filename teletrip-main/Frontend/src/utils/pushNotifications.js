import { getApiUrl } from './apiConfig';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export async function getCurrentPushSubscription() {
  if (!isPushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration('/sw.js');
  if (!reg) return null;
  return reg.pushManager.getSubscription();
}

export async function subscribeToPush(token = null, marketingOptIn = true) {
  if (!isPushSupported()) {
    throw new Error('Push notifications are not supported in this browser.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Notification permission was denied.');
  }

  const keyRes = await fetch(`${getApiUrl()}/push/public-key`);
  const keyData = await keyRes.json();
  if (!keyData?.publicKey) {
    throw new Error('Push notifications are not configured on the server yet (missing VAPID keys).');
  }

  const registration = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
    });
  }

  const authToken = token || localStorage.getItem('adminToken') || localStorage.getItem('token');
  const saveRes = await fetch(`${getApiUrl()}/push/subscribe`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    },
    body: JSON.stringify({ subscription: subscription.toJSON(), marketingOptIn }),
  });

  if (!saveRes.ok) {
    const err = await saveRes.json().catch(() => ({}));
    throw new Error(err.message || 'Failed to register push subscription.');
  }

  return subscription;
}

export async function getPushPreferences(token = null) {
  const authToken = token || localStorage.getItem('token') || localStorage.getItem('adminToken');
  if (!authToken) return { devices: 0, marketingOptIn: true };
  const res = await fetch(`${getApiUrl()}/push/preferences`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  if (!res.ok) return { devices: 0, marketingOptIn: true };
  const json = await res.json().catch(() => ({}));
  return json?.data || { devices: 0, marketingOptIn: true };
}

export async function updateMarketingOptIn(marketingOptIn, token = null) {
  const authToken = token || localStorage.getItem('token') || localStorage.getItem('adminToken');
  if (!authToken) throw new Error('Authentication required.');
  const res = await fetch(`${getApiUrl()}/push/preferences`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({ marketingOptIn: Boolean(marketingOptIn) }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Failed to update marketing push preference.');
  }
  const json = await res.json().catch(() => ({}));
  return json?.data || { marketingOptIn: Boolean(marketingOptIn) };
}

export async function unsubscribeFromPush() {
  if (!isPushSupported()) return false;
  const subscription = await getCurrentPushSubscription();
  if (!subscription) return true;

  await fetch(`${getApiUrl()}/push/unsubscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint: subscription.endpoint }),
  }).catch(() => {});

  return subscription.unsubscribe();
}
