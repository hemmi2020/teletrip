const STORAGE_KEY = 'telitrip_on_behalf_user';

export function getOnBehalfUser() {
  try {
    if (!localStorage.getItem('adminToken')) return null;
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed._id ? parsed : null;
  } catch {
    return null;
  }
}

export function setOnBehalfUser(user) {
  try {
    if (!user || !user._id) return;
    sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        _id: user._id,
        email: user.email || '',
        fullname: user.fullname || { firstname: '', lastname: '' },
        phone: user.phone || '',
      })
    );
    window.dispatchEvent(new CustomEvent('onBehalfChanged'));
  } catch {
    // ignore storage errors
  }
}

export function clearOnBehalfUser() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
    window.dispatchEvent(new CustomEvent('onBehalfChanged'));
  } catch {
    // ignore storage errors
  }
}

export function getOnBehalfDisplayName(user) {
  if (!user) return '';
  const name = `${user.fullname?.firstname || ''} ${user.fullname?.lastname || ''}`.trim();
  return name || user.email || 'Customer';
}
