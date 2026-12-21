import React, { useState, useEffect } from 'react';
import { Bell, X } from 'lucide-react';
import {
  isPushSupported,
  getCurrentPushSubscription,
  subscribeToPush,
} from '../utils/pushNotifications';

const PushOptInBanner = ({
  token = null,
  role = 'customer',
  variant = 'inline',
  allowGuest = false,
  onSubscribed,
}) => {
  const storageKey = `telitrip_push_banner_dismissed_${role}`;
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isPushSupported()) return;
    if (!allowGuest && !token) return;
    if (localStorage.getItem(storageKey) === '1') return;

    const permission = typeof Notification !== 'undefined' ? Notification.permission : 'default';
    if (permission === 'denied') return;

    let cancelled = false;
    let timer = null;

    getCurrentPushSubscription()
      .then((sub) => {
        if (cancelled) return;
        if (sub) {
          // Re-sync existing subscription to link userId after login if token is available
          if (token) {
            subscribeToPush(token, true).catch(() => {});
          }
          return;
        }
        if (permission === 'granted') {
          // Permission already granted in browser — silently subscribe without nagging
          subscribeToPush(token, true)
            .then(() => {
              if (!cancelled) onSubscribed?.();
            })
            .catch(() => {});
          return;
        }
        timer = setTimeout(() => {
          if (!cancelled) setVisible(true);
        }, variant === 'floating' ? 1500 : 0);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [token, storageKey, allowGuest, variant, onSubscribed]);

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

  if (variant === 'floating') {
    return (
      <div
        role="dialog"
        aria-label="Enable notifications"
        className="fixed bottom-[calc(140px+env(safe-area-inset-bottom,12px))] left-3 right-3 sm:left-4 sm:right-auto sm:max-w-sm md:bottom-5 md:left-5 z-[120] rounded-2xl border border-blue-200 bg-white/98 backdrop-blur-sm shadow-2xl p-3.5 sm:p-4 flex flex-col gap-2.5"
      >
        <div className="flex items-start gap-2.5 sm:gap-3">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Bell size={16} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[13px] sm:text-sm font-bold text-slate-900 leading-snug">
              Get instant booking &amp; deal alerts
            </p>
            <p className="text-[11px] sm:text-xs text-slate-600 mt-0.5 leading-relaxed">
              Real-time alerts for booking confirmations, cart hold reminders, and exclusive offers.
            </p>
            {error && <p className="text-[11px] text-rose-600 font-semibold mt-1">{error}</p>}
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss notification prompt"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X size={16} />
          </button>
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleDismiss}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            Not Now
          </button>
          <button
            type="button"
            onClick={handleEnable}
            disabled={loading}
            className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {loading ? 'Enabling...' : 'Enable Alerts'}
          </button>
        </div>
      </div>
    );
  }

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
