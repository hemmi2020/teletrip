import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { ShieldCheck, Clock, MailCheck, Save, Loader2, Hotel, Play } from 'lucide-react';
import { getApiUrl } from '../utils/apiConfig';

const BookingPolicySettings = ({ showToast }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [runningNow, setRunningNow] = useState(false);
  const [settings, setSettings] = useState({
    defaultMaxUnpaidBookings: 2,
    defaultAutoCancelDays: 3,
    requireEmailVerificationForPayOnSite: true,
    sendPayOnSiteToHotelbeds: true,
  });

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
        const res = await axios.get(`${getApiUrl()}/admin/settings/booking-policy`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.data?.success && res.data.data) {
          setSettings(res.data.data);
        }
      } catch (err) {
        console.error('Failed to load booking policy settings:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchSettings();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
      const res = await axios.put(`${getApiUrl()}/admin/settings/booking-policy`, settings, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data?.success) {
        setSettings(res.data.data);
        showToast?.('Booking policy settings saved successfully', 'success');
      }
    } catch (err) {
      showToast?.(err.response?.data?.message || 'Failed to save booking policy settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRunAutoCancelNow = async () => {
    setRunningNow(true);
    try {
      const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
      const res = await axios.post(`${getApiUrl()}/admin/settings/booking-policy/run-auto-cancel`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      showToast?.(res.data?.message || 'Auto-cancel check completed', 'success');
    } catch (err) {
      showToast?.(err.response?.data?.message || 'Failed to run auto-cancel check', 'error');
    } finally {
      setRunningNow(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-6 flex items-center justify-center">
        <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-gray-900">Free Booking & Auto-Cancel Policy</h3>
            <p className="text-xs text-gray-500">
              Global defaults for Pay-on-Site / free-cancellation reservations. Non-refundable (NRF) bookings always require online payment.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRunAutoCancelNow}
            disabled={runningNow}
            className="px-3.5 py-2 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {runningNow ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            {runningNow ? 'Running...' : 'Run Check Now'}
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            {saving ? 'Saving...' : 'Save Policy'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
          <label className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <Clock className="w-4 h-4 text-blue-600" />
            Auto-Cancel Days Before Free-Cancellation Deadline
          </label>
          <input
            type="number"
            min="1"
            max="30"
            value={settings.defaultAutoCancelDays}
            onChange={(e) => setSettings({ ...settings, defaultAutoCancelDays: Math.max(1, Number(e.target.value) || 1) })}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          />
          <p className="text-[11px] text-slate-500">
            Unpaid free-cancellation bookings auto-cancel <strong>{settings.defaultAutoCancelDays} day{settings.defaultAutoCancelDays === 1 ? '' : 's'} before Hotelbeds&apos; last free cancellation date</strong> (falls back to booking date + {settings.defaultAutoCancelDays}d if no deadline is returned; minimum 15m safety buffer).
          </p>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
          <label className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            Default Max Unpaid Bookings per User
          </label>
          <input
            type="number"
            min="0"
            max="50"
            value={settings.defaultMaxUnpaidBookings}
            onChange={(e) => setSettings({ ...settings, defaultMaxUnpaidBookings: Math.max(0, Number(e.target.value) || 0) })}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          />
          <p className="text-[11px] text-slate-500">
            Can be overridden per user in <strong>Users → Manage → Edit Profile</strong>.
          </p>
        </div>

        <label className="flex items-start gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(settings.requireEmailVerificationForPayOnSite)}
            onChange={(e) => setSettings({ ...settings, requireEmailVerificationForPayOnSite: e.target.checked })}
            className="w-4 h-4 mt-0.5 text-blue-600 rounded"
          />
          <div>
            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <MailCheck className="w-4 h-4 text-emerald-600" />
              Require Email OTP Verification for Pay-on-Site
            </span>
            <p className="text-[11px] text-slate-500 mt-1">
              Unverified users must verify their email via a 6-digit OTP in their Dashboard before creating a free-cancellation Pay-on-Site reservation.
            </p>
          </div>
        </label>

        <label className="flex items-start gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(settings.sendPayOnSiteToHotelbeds)}
            onChange={(e) => setSettings({ ...settings, sendPayOnSiteToHotelbeds: e.target.checked })}
            className="w-4 h-4 mt-0.5 text-blue-600 rounded"
          />
          <div>
            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Hotel className="w-4 h-4 text-indigo-600" />
              Send Free-Cancellation Bookings to Hotelbeds Immediately
            </span>
            <p className="text-[11px] text-slate-500 mt-1">
              Confirms free-cancellation Pay-on-Site bookings with Hotelbeds right away and syncs Telitrip&apos;s booking number to the Hotelbeds reference.
            </p>
          </div>
        </label>
      </div>
    </div>
  );
};

export default BookingPolicySettings;
