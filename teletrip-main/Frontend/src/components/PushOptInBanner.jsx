import React, { useState, useEffect } from 'react';
import { Bell, X } from 'lucide-react';
import {
  isPushSupported,
  getCurrentPushSubscription,
  subscribeToPush,
} from '../utils/pushNotifications';

const PushOptInBanner = ({ token = null, role = 'customer', onSubscribed }) => {
  const storageKey = `telitrip_push_banner_dismissed_${role}`;
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token || !isPushSupported()) return;
    if (localStorage.getItem(storageKey) === '1') return;
    if (typeof Notification !== 'undefined' && Notification.permission === 'denied') return;

    let cancelled = false;
    getCurrentPushSubscription()
      .then((sub) => {
        if (!cancelled && !sub) {
          setVisible(true);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [token, storageKey]);

  const handleDismiss = () => {
    localStorage.setItem(storageKey, '1');
    setVisible(false);
  };

  const handleEnable = async () => {
    setLoading(true);
    setError('');
    try {
      await subscribeToPush(token, true);
      setVisible(false);
      onSubscribed?.();
    } catch (err) {
      setError(err?.message || 'Could not enable notifications.');
    } finally {
      setLoading(false);
    }
  };

  if (!visible) return null;

  return (
    <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50/90 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 mt-0.5">
          <Bell size={16} />
        </div>
        <div>
          <p className="text-xs font-bold text-slate-900">
            {role === 'admin'
              ? 'Enable instant admin push alerts'
              : 'Stay updated on your bookings & deals'}
          </p>
          <p className="text-[11px] text-slate-600 mt-0.5">
            {role === 'admin'
              ? 'Get real-time browser notifications for new bookings, cancellations, payment failures, support tickets, and new signups.'
              : 'Receive instant browser alerts for booking confirmations, payment deadlines, support replies, and exclusive offers.'}
          </p>
          {error && <p className="text-[11px] text-rose-600 font-semibold mt-1">{error}</p>}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
        <button
          type="button"
          onClick={handleEnable}
          disabled={loading}
          className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          {loading ? 'Enabling...' : 'Enable Alerts'}
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss notification prompt"
          className="p-1.5 rounded-lg text-slate-500 hover:bg-blue-100 cursor-pointer"
        >
          <X size={15} />
        </button>
      </div>
    </div>
  );
};

export default PushOptInBanner;
