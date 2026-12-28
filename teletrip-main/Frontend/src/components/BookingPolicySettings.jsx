import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { ShieldCheck, Clock, MailCheck, Save, Loader2, Hotel, Play, Plus, Trash2, RotateCcw, CalendarRange } from 'lucide-react';
import { getApiUrl } from '../utils/apiConfig';

const DEFAULT_BRACKETS = [
  { key: 'within_7d', label: 'Within 7 Days', maxDays: 7, bufferBeforeSupplierDays: 2, minDaysFromNow: 1, maxDaysFromNow: 5 },
  { key: 'within_15d', label: 'Within 15 Days', maxDays: 15, bufferBeforeSupplierDays: 3, minDaysFromNow: 0, maxDaysFromNow: 12 },
  { key: 'within_30d', label: 'Within 30 Days', maxDays: 30, bufferBeforeSupplierDays: 10, minDaysFromNow: 12, maxDaysFromNow: 20 },
  { key: 'within_90d', label: 'Within 90 Days', maxDays: 90, bufferBeforeSupplierDays: 5, minDaysFromNow: 0, maxDaysFromNow: 85 },
  { key: 'within_180d', label: 'Within 180 Days', maxDays: 180, bufferBeforeSupplierDays: 5, minDaysFromNow: 0, maxDaysFromNow: 175 },
  { key: 'within_360d', label: 'Within 360 Days', maxDays: 360, bufferBeforeSupplierDays: 5, minDaysFromNow: 0, maxDaysFromNow: 190 },
];

const BookingPolicySettings = ({ showToast }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [runningNow, setRunningNow] = useState(false);
  const [settings, setSettings] = useState({
    defaultMaxUnpaidBookings: 2,
    defaultAutoCancelDays: 3,
    requireEmailVerificationForPayOnSite: true,
    sendPayOnSiteToHotelbeds: true,
    nrfCutoffHours: 72,
    safetyBufferHours: 24,
    overMaxCapDays: 190,
    cancellationBrackets: DEFAULT_BRACKETS,
  });

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
        const res = await axios.get(`${getApiUrl()}/admin/settings/booking-policy`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.data?.success && res.data.data) {
          const d = res.data.data;
          setSettings({
            ...d,
            nrfCutoffHours: d.nrfCutoffHours ?? 72,
            safetyBufferHours: d.safetyBufferHours ?? 24,
            overMaxCapDays: d.overMaxCapDays ?? 190,
            cancellationBrackets: Array.isArray(d.cancellationBrackets) && d.cancellationBrackets.length > 0
              ? d.cancellationBrackets
              : DEFAULT_BRACKETS,
          });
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
        showToast?.('Booking policy & cancellation brackets saved', 'success');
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

  const updateBracket = (idx, field, value) => {
    setSettings((prev) => {
      const next = [...(prev.cancellationBrackets || [])];
      next[idx] = {
        ...next[idx],
        [field]: field === 'label' || field === 'key' ? value : Math.max(0, Number(value) || 0),
      };
      return { ...prev, cancellationBrackets: next };
    });
  };

  const addBracket = () => {
    setSettings((prev) => {
      const list = prev.cancellationBrackets || [];
      const lastMax = list.length > 0 ? Number(list[list.length - 1].maxDays) || 30 : 7;
      const nextMax = lastMax + 30;
      return {
        ...prev,
        cancellationBrackets: [
          ...list,
          {
            key: `within_${nextMax}d`,
            label: `Within ${nextMax} Days`,
            maxDays: nextMax,
            bufferBeforeSupplierDays: 5,
            minDaysFromNow: 0,
            maxDaysFromNow: Math.max(1, nextMax - 5),
          },
        ],
      };
    });
  };

  const removeBracket = (idx) => {
    setSettings((prev) => ({
      ...prev,
      cancellationBrackets: (prev.cancellationBrackets || []).filter((_, i) => i !== idx),
    }));
  };

  const resetBrackets = () => {
    setSettings((prev) => ({
      ...prev,
      nrfCutoffHours: 72,
      safetyBufferHours: 24,
      overMaxCapDays: 190,
      cancellationBrackets: DEFAULT_BRACKETS.map((b) => ({ ...b })),
    }));
  };

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-6 flex items-center justify-center">
        <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-gray-900">Free Booking, Auto-Cancel &amp; Date Brackets</h3>
            <p className="text-xs text-gray-500">
              Global defaults for Pay-on-Site / free-cancellation reservations and dynamic customer cancellation date brackets.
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

      {/* Dynamic Cancellation Date Brackets */}
      <div className="pt-4 border-t border-slate-200 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <CalendarRange className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">Free Cancellation Date Brackets</h4>
              <p className="text-[11px] text-slate-500">
                Configure how customer-facing deadlines are computed from Hotelbeds&apos; earliest cancellation deadline.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetBrackets}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Defaults
            </button>
            <button
              type="button"
              onClick={addBracket}
              className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Add Bracket
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
            <label className="block text-[11px] font-bold text-slate-700 mb-1">NRF Cutoff (Hours)</label>
            <input
              type="number"
              min="1"
              value={settings.nrfCutoffHours}
              onChange={(e) => setSettings({ ...settings, nrfCutoffHours: Math.max(1, Number(e.target.value) || 72) })}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md tabular-nums"
            />
            <p className="text-[10px] text-slate-500 mt-1">Deadlines within this window show as NRF.</p>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Safety Buffer Before Supplier (Hours)</label>
            <input
              type="number"
              min="1"
              value={settings.safetyBufferHours}
              onChange={(e) => setSettings({ ...settings, safetyBufferHours: Math.max(1, Number(e.target.value) || 24) })}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md tabular-nums"
            />
            <p className="text-[10px] text-slate-500 mt-1">Minimum gap kept before Hotelbeds cutoff.</p>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
            <label className="block text-[11px] font-bold text-slate-700 mb-1">Over-Max Cap (Days from Today)</label>
            <input
              type="number"
              min="1"
              value={settings.overMaxCapDays}
              onChange={(e) => setSettings({ ...settings, overMaxCapDays: Math.max(1, Number(e.target.value) || 190) })}
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md tabular-nums"
            />
            <p className="text-[10px] text-slate-500 mt-1">Max free-cancel window for distant bookings.</p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-xs min-w-[640px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px]">
              <tr>
                <th className="text-left px-3 py-2 font-bold">Label</th>
                <th className="text-left px-3 py-2 font-bold">Supplier Window (≤ Days)</th>
                <th className="text-left px-3 py-2 font-bold">Buffer Before Supplier (Days)</th>
                <th className="text-left px-3 py-2 font-bold">Min Days From Now</th>
                <th className="text-left px-3 py-2 font-bold">Max Days From Now</th>
                <th className="text-right px-3 py-2 font-bold w-12"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {(settings.cancellationBrackets || []).map((b, idx) => (
                <tr key={idx}>
                  <td className="px-3 py-2">
                    <input
                      type="text"
                      value={b.label}
                      onChange={(e) => updateBracket(idx, 'label', e.target.value)}
                      className="w-full px-2 py-1 text-xs border border-slate-200 rounded"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min="1"
                      value={b.maxDays}
                      onChange={(e) => updateBracket(idx, 'maxDays', e.target.value)}
                      className="w-24 px-2 py-1 text-xs border border-slate-200 rounded tabular-nums"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min="0"
                      value={b.bufferBeforeSupplierDays}
                      onChange={(e) => updateBracket(idx, 'bufferBeforeSupplierDays', e.target.value)}
                      className="w-24 px-2 py-1 text-xs border border-slate-200 rounded tabular-nums"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min="0"
                      value={b.minDaysFromNow}
                      onChange={(e) => updateBracket(idx, 'minDaysFromNow', e.target.value)}
                      className="w-24 px-2 py-1 text-xs border border-slate-200 rounded tabular-nums"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min="0"
                      value={b.maxDaysFromNow}
                      onChange={(e) => updateBracket(idx, 'maxDaysFromNow', e.target.value)}
                      className="w-24 px-2 py-1 text-xs border border-slate-200 rounded tabular-nums"
                    />
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      disabled={(settings.cancellationBrackets || []).length <= 1}
                      onClick={() => removeBracket(idx)}
                      className="p-1 text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                      title="Remove bracket"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default BookingPolicySettings;
