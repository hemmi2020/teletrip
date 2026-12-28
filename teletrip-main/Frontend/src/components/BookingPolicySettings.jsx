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
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-12 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 tracking-tight text-balance">Free Booking, Auto-Cancel &amp; Date Brackets</h3>
            <p className="text-xs text-slate-500 mt-0.5 text-pretty">
              Global defaults for Pay-on-Site / free-cancellation reservations and dynamic customer cancellation date brackets.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRunAutoCancelNow}
            disabled={runningNow}
            className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors transition-transform active:scale-[0.96]"
          >
            {runningNow ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            {runningNow ? 'Running...' : 'Run Check Now'}
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition-colors transition-transform active:scale-[0.96]"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            {saving ? 'Saving...' : 'Save Policy'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-2.5">
          <label htmlFor="policy-auto-cancel-days" className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <Clock className="w-4 h-4 text-blue-600 shrink-0" />
            Auto-Cancel Days Before Deadline
          </label>
          <div className="relative">
            <input
              id="policy-auto-cancel-days"
              type="number"
              min="1"
              max="30"
              value={settings.defaultAutoCancelDays}
              onChange={(e) => setSettings({ ...settings, defaultAutoCancelDays: Math.max(1, Number(e.target.value) || 1) })}
              className="w-full pl-3.5 pr-14 py-2.5 text-sm font-semibold border border-slate-300 rounded-lg bg-white text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400 pointer-events-none">
              days
            </span>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed text-pretty">
            Unpaid free-cancellation bookings auto-cancel <strong className="text-slate-700 tabular-nums">{settings.defaultAutoCancelDays} day{settings.defaultAutoCancelDays === 1 ? '' : 's'} before Hotelbeds&apos; last free cancellation date</strong> (falls back to booking date + {settings.defaultAutoCancelDays}d if no deadline is returned; minimum 15m safety buffer).
          </p>
        </div>

        <div className="p-4 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-2.5">
          <label htmlFor="policy-max-unpaid" className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
            Default Max Unpaid Bookings per User
          </label>
          <div className="relative">
            <input
              id="policy-max-unpaid"
              type="number"
              min="0"
              max="50"
              value={settings.defaultMaxUnpaidBookings}
              onChange={(e) => setSettings({ ...settings, defaultMaxUnpaidBookings: Math.max(0, Number(e.target.value) || 0) })}
              className="w-full pl-3.5 pr-20 py-2.5 text-sm font-semibold border border-slate-300 rounded-lg bg-white text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400 pointer-events-none">
              bookings
            </span>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed text-pretty">
            Can be overridden per user in <strong className="text-slate-700">Users → Manage → Edit Profile</strong>.
          </p>
        </div>

        <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-slate-50/80 border border-slate-200/80">
          <div className="min-w-0">
            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <MailCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              Require Email OTP Verification for Pay-on-Site
            </span>
            <p className="text-[11px] text-slate-500 mt-1 leading-relaxed text-pretty">
              Unverified users must verify their email via a 6-digit OTP in their Dashboard before creating a free-cancellation Pay-on-Site reservation.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 pt-0.5">
            <span className={`text-[10px] font-bold uppercase tracking-wide ${settings.requireEmailVerificationForPayOnSite ? 'text-emerald-700' : 'text-slate-400'}`}>
              {settings.requireEmailVerificationForPayOnSite ? 'ON' : 'OFF'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(settings.requireEmailVerificationForPayOnSite)}
              aria-label="Require Email OTP Verification for Pay-on-Site"
              onClick={() => setSettings({ ...settings, requireEmailVerificationForPayOnSite: !settings.requireEmailVerificationForPayOnSite })}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                settings.requireEmailVerificationForPayOnSite ? 'bg-blue-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                  settings.requireEmailVerificationForPayOnSite ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>

        <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-slate-50/80 border border-slate-200/80">
          <div className="min-w-0">
            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <Hotel className="w-4 h-4 text-indigo-600 shrink-0" />
              Send Free-Cancellation Bookings to Hotelbeds Immediately
            </span>
            <p className="text-[11px] text-slate-500 mt-1 leading-relaxed text-pretty">
              Confirms free-cancellation Pay-on-Site bookings with Hotelbeds right away and syncs Telitrip&apos;s booking number to the Hotelbeds reference.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 pt-0.5">
            <span className={`text-[10px] font-bold uppercase tracking-wide ${settings.sendPayOnSiteToHotelbeds ? 'text-emerald-700' : 'text-slate-400'}`}>
              {settings.sendPayOnSiteToHotelbeds ? 'ON' : 'OFF'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(settings.sendPayOnSiteToHotelbeds)}
              aria-label="Send Free-Cancellation Bookings to Hotelbeds Immediately"
              onClick={() => setSettings({ ...settings, sendPayOnSiteToHotelbeds: !settings.sendPayOnSiteToHotelbeds })}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                settings.sendPayOnSiteToHotelbeds ? 'bg-blue-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                  settings.sendPayOnSiteToHotelbeds ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Dynamic Cancellation Date Brackets */}
      <div className="pt-5 border-t border-slate-200/80 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <CalendarRange className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">Free Cancellation Date Brackets</h4>
              <p className="text-[11px] text-slate-500">
                Configure how customer-facing deadlines are computed from Hotelbeds&apos; earliest cancellation deadline.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={resetBrackets}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors transition-transform active:scale-[0.96]"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Defaults
            </button>
            <button
              type="button"
              onClick={addBracket}
              className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors transition-transform active:scale-[0.96]"
            >
              <Plus className="w-3 h-3" />
              Add Bracket
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
            <label htmlFor="policy-nrf-cutoff" className="block text-[11px] font-bold text-slate-700 mb-1.5">NRF Cutoff</label>
            <div className="relative">
              <input
                id="policy-nrf-cutoff"
                type="number"
                min="1"
                value={settings.nrfCutoffHours}
                onChange={(e) => setSettings({ ...settings, nrfCutoffHours: Math.max(1, Number(e.target.value) || 72) })}
                className="w-full pl-2.5 pr-10 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-slate-400 pointer-events-none">hrs</span>
            </div>
            <p className="text-[10px] text-slate-500 mt-1.5">Deadlines within this window show as NRF.</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
            <label htmlFor="policy-safety-buffer" className="block text-[11px] font-bold text-slate-700 mb-1.5">Safety Buffer Before Supplier</label>
            <div className="relative">
              <input
                id="policy-safety-buffer"
                type="number"
                min="1"
                value={settings.safetyBufferHours}
                onChange={(e) => setSettings({ ...settings, safetyBufferHours: Math.max(1, Number(e.target.value) || 24) })}
                className="w-full pl-2.5 pr-10 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-slate-400 pointer-events-none">hrs</span>
            </div>
            <p className="text-[10px] text-slate-500 mt-1.5">Minimum gap kept before Hotelbeds cutoff.</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
            <label htmlFor="policy-over-max-cap" className="block text-[11px] font-bold text-slate-700 mb-1.5">Over-Max Cap (from Today)</label>
            <div className="relative">
              <input
                id="policy-over-max-cap"
                type="number"
                min="1"
                value={settings.overMaxCapDays}
                onChange={(e) => setSettings({ ...settings, overMaxCapDays: Math.max(1, Number(e.target.value) || 190) })}
                className="w-full pl-2.5 pr-12 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-slate-400 pointer-events-none">days</span>
            </div>
            <p className="text-[10px] text-slate-500 mt-1.5">Max free-cancel window for distant bookings.</p>
          </div>
        </div>

        <div className="px-3.5 py-2.5 rounded-xl bg-indigo-50/60 border border-indigo-200/70 text-[11px] text-indigo-800 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-bold uppercase tracking-wide text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700">Formula</span>
          <span>
            Customer deadline = <strong>Supplier deadline &minus; Buffer</strong>, clamped to <strong>[Min, Max] days from today</strong>.
          </span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-xs min-w-[640px]">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] tracking-wide">
              <tr>
                <th className="text-left px-3 py-2.5 font-bold">Label</th>
                <th className="text-left px-3 py-2.5 font-bold">Supplier Window (&le; Days)</th>
                <th className="text-left px-3 py-2.5 font-bold">Buffer Before Supplier (Days)</th>
                <th className="text-left px-3 py-2.5 font-bold">Min Days From Now</th>
                <th className="text-left px-3 py-2.5 font-bold">Max Days From Now</th>
                <th className="text-right px-3 py-2.5 font-bold w-12"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {(settings.cancellationBrackets || []).map((b, idx) => (
                <tr key={idx} className="hover:bg-slate-50/60 transition-colors">
                  <td className="px-3 py-2">
                    <input
                      type="text"
                      value={b.label}
                      onChange={(e) => updateBracket(idx, 'label', e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min="1"
                      value={b.maxDays}
                      onChange={(e) => updateBracket(idx, 'maxDays', e.target.value)}
                      className="w-24 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min="0"
                      value={b.bufferBeforeSupplierDays}
                      onChange={(e) => updateBracket(idx, 'bufferBeforeSupplierDays', e.target.value)}
                      className="w-24 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min="0"
                      value={b.minDaysFromNow}
                      onChange={(e) => updateBracket(idx, 'minDaysFromNow', e.target.value)}
                      className="w-24 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min="0"
                      value={b.maxDaysFromNow}
                      onChange={(e) => updateBracket(idx, 'maxDaysFromNow', e.target.value)}
                      className="w-24 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                    />
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      disabled={(settings.cancellationBrackets || []).length <= 1}
                      onClick={() => removeBracket(idx)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer transition-colors"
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
