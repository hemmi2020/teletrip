import React, { useState, useEffect } from 'react';
import { Bell, BellOff, Send, Users, Shield, RefreshCw, AlertCircle, CheckCircle2 } from 'lucide-react';
import { getApiUrl } from '../utils/apiConfig';
import {
  isPushSupported,
  getCurrentPushSubscription,
  subscribeToPush,
  unsubscribeFromPush,
} from '../utils/pushNotifications';

const PushNotificationsTab = ({ showToast }) => {
  const [stats, setStats] = useState({ total: 0, admins: 0, customers: 0, configured: false });
  const [loadingStats, setLoadingStats] = useState(true);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [sending, setSending] = useState(false);
  const [form, setForm] = useState({
    audience: 'admins',
    title: 'Telitrip Admin Alert',
    body: 'Push notifications are active on this device.',
    url: '/admin/dashboard',
  });

  const supported = isPushSupported();

  const loadStats = async () => {
    setLoadingStats(true);
    try {
      const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
      const res = await fetch(`${getApiUrl()}/push/admin/stats`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const json = await res.json();
      if (json?.success && json.data) {
        setStats(json.data);
      }
    } catch {
      showToast?.('Failed to load push stats', 'error');
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    loadStats();
    if (supported) {
      getCurrentPushSubscription()
        .then((sub) => setIsSubscribed(Boolean(sub)))
        .catch(() => {});
    }
  }, []);

  const handleToggleSubscription = async () => {
    setToggling(true);
    try {
      if (isSubscribed) {
        await unsubscribeFromPush();
        setIsSubscribed(false);
        showToast?.('Push notifications disabled on this device', 'success');
      } else {
        await subscribeToPush(localStorage.getItem('adminToken'));
        setIsSubscribed(true);
        showToast?.('Push notifications enabled on this device!', 'success');
      }
      await loadStats();
    } catch (err) {
      showToast?.(err?.message || 'Failed to update push subscription', 'error');
    } finally {
      setToggling(false);
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.body.trim()) {
      showToast?.('Title and message are required', 'error');
      return;
    }
    setSending(true);
    try {
      const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
      const res = await fetch(`${getApiUrl()}/push/admin/send`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (json?.success) {
        const d = json.data || {};
        if (d.skipped) {
          showToast?.('VAPID keys are not configured on the backend yet.', 'error');
        } else {
          showToast?.(`Sent: ${d.sent || 0}, Failed: ${d.failed || 0}, Expired removed: ${d.removed || 0}`, 'success');
        }
        await loadStats();
      } else {
        showToast?.(json?.message || 'Failed to send push notification', 'error');
      }
    } catch {
      showToast?.('Failed to send push notification', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="w-full space-y-6">
      {!loadingStats && !stats.configured && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3 text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong className="font-bold block">VAPID Keys Required on Backend</strong>
            <span>
              Set <code className="bg-amber-100 px-1 rounded">VAPID_PUBLIC_KEY</code>, <code className="bg-amber-100 px-1 rounded">VAPID_PRIVATE_KEY</code>, and <code className="bg-amber-100 px-1 rounded">VAPID_SUBJECT</code> in your Render environment variables to activate live push delivery.
            </span>
          </div>
        </div>
      )}

      {/* Stats Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Total Subscribers</span>
            <Bell className="w-5 h-5 text-blue-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">{stats.total}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Admin Devices</span>
            <Shield className="w-5 h-5 text-purple-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">{stats.admins}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Customer Devices</span>
            <Users className="w-5 h-5 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-2 tabular-nums">{stats.customers}</div>
        </div>
      </div>

      {/* This Device Opt-In */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${isSubscribed ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-500'}`}>
            {isSubscribed ? <CheckCircle2 size={20} /> : <Bell size={20} />}
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">Admin Browser Alerts</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {supported
                ? isSubscribed
                  ? 'This browser is subscribed to instant booking & payment alerts.'
                  : 'Enable push notifications on this device to receive real-time booking and failure alerts.'
                : 'Your browser does not support Web Push notifications.'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadStats}
            className="px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={13} className={loadingStats ? 'animate-spin' : ''} />
            Refresh
          </button>
          <button
            type="button"
            disabled={!supported || toggling}
            onClick={handleToggleSubscription}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
              isSubscribed
                ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            {isSubscribed ? <BellOff size={14} /> : <Bell size={14} />}
            {toggling ? 'Updating...' : isSubscribed ? 'Disable on This Device' : 'Enable on This Device'}
          </button>
        </div>
      </div>

      {/* Send / Broadcast Push Form */}
      <form onSubmit={handleSend} className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-5 sm:p-6 space-y-4">
        <div className="pb-3 border-b border-slate-100">
          <h3 className="text-sm font-extrabold text-slate-900">Send Push Notification</h3>
          <p className="text-xs text-slate-500 mt-0.5">Send a test alert to admins or broadcast updates to subscribed customers.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Audience</label>
            <select
              value={form.audience}
              onChange={(e) => setForm({ ...form, audience: e.target.value })}
              className="w-full border border-slate-200 bg-slate-50 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="admins">Admins Only</option>
              <option value="customers">Customers Only</option>
              <option value="all">All Subscribed Devices</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Click Target URL</label>
            <input
              type="text"
              value={form.url}
              onChange={(e) => setForm({ ...form, url: e.target.value })}
              placeholder="/admin/dashboard"
              className="w-full border border-slate-200 bg-slate-50 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Title</label>
          <input
            type="text"
            required
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="w-full border border-slate-200 bg-slate-50 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Message Body</label>
          <textarea
            rows={3}
            required
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })}
            className="w-full border border-slate-200 bg-slate-50 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={sending}
            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Send size={14} />
            {sending ? 'Sending...' : 'Send Push Notification'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default PushNotificationsTab;
