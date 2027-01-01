import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  ShieldAlert,
  Save,
  Loader2,
  RefreshCw,
  Send,
  Lock,
  AlertTriangle,
  CheckCircle2,
  Mail,
  Activity,
  Power,
  DollarSign,
} from 'lucide-react';
import { getApiUrl } from '../utils/apiConfig';

const ROLE_OPTIONS = [
  { id: 'super_admin', label: 'Super Admin' },
  { id: 'admin', label: 'Admin' },
  { id: 'support_agent', label: 'Support Agent' },
  { id: 'content_editor', label: 'Content Editor' },
];

const formatPkr = (val) => `PKR ${Math.round(Number(val) || 0).toLocaleString('en-PK')}`;

const ApiRiskGuardSettings = ({ showToast }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sendingSummary, setSendingSummary] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [settings, setSettings] = useState({
    freezeAllSupplierBookings: false,
    freezeHotels: false,
    freezeActivities: false,
    freezeTransfers: false,
    freezeReason: '',
    globalDailySpendCapPkr: 5000000,
    globalHourlySpendCapPkr: 1500000,
    perUserDailySpendCapPkr: 1000000,
    perUserMaxBookingsPerHour: 5,
    perUserMaxBookingsPerDay: 12,
    payOnSiteMaxSingleBookingPkr: 350000,
    payOnSiteMaxTotalUnpaidPkr: 600000,
    globalMaxActiveUnpaidPkr: 3000000,
    highValueAlertThresholdPkr: 300000,
    enforceNegativeMarginGuard: true,
    maxAllowedLossPercent: 2,
    requireAdmin2FA: false,
    dailySummaryEnabled: true,
    dailySummaryTimePkt: '09:00',
    dailySummaryIncludeHbxReconciliation: true,
    dailySummaryRecipientRoles: ['super_admin', 'admin'],
    dailySummaryExtraEmails: [],
    alertRecipientRoles: ['super_admin', 'admin'],
    alertExtraEmails: [],
  });
  const [dailyExtraText, setDailyExtraText] = useState('');
  const [alertExtraText, setAlertExtraText] = useState('');
  const [liveMetrics, setLiveMetrics] = useState(null);
  const [resolvedDaily, setResolvedDaily] = useState([]);
  const [resolvedAlerts, setResolvedAlerts] = useState([]);
  const [currentUserHas2FA, setCurrentUserHas2FA] = useState(false);
  const [lastSummaryResult, setLastSummaryResult] = useState(null);

  const getHeaders = () => {
    const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
    return { Authorization: `Bearer ${token}` };
  };

  const applyPayload = (data) => {
    if (!data) return;
    if (data.settings) {
      setSettings(data.settings);
      setDailyExtraText((data.settings.dailySummaryExtraEmails || []).join(', '));
      setAlertExtraText((data.settings.alertExtraEmails || []).join(', '));
    }
    setLiveMetrics(data.liveMetrics || null);
    setResolvedDaily(data.resolvedDailyRecipients || []);
    setResolvedAlerts(data.resolvedAlertRecipients || []);
    setCurrentUserHas2FA(Boolean(data.currentUserTwoFactorEnabled));
  };

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const res = await axios.get(`${getApiUrl()}/admin/settings/risk-guard`, { headers: getHeaders() });
      if (res.data?.success) applyPayload(res.data.data);
    } catch (err) {
      showToast?.(err.response?.data?.message || 'Failed to load API security settings', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload = {
        ...settings,
        dailySummaryExtraEmails: dailyExtraText,
        alertExtraEmails: alertExtraText,
      };
      const res = await axios.put(`${getApiUrl()}/admin/settings/risk-guard`, payload, { headers: getHeaders() });
      if (res.data?.success) {
        applyPayload(res.data.data);
        showToast?.('API Security & Risk Guard settings saved', 'success');
      }
    } catch (err) {
      showToast?.(err.response?.data?.message || 'Failed to save API security settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSendDailySummaryNow = async () => {
    setSendingSummary(true);
    setLastSummaryResult(null);
    try {
      const res = await axios.post(`${getApiUrl()}/admin/settings/risk-guard/run-daily-summary`, {}, { headers: getHeaders() });
      if (res.data?.success) {
        setLastSummaryResult(res.data.data);
        showToast?.(res.data.message || 'Daily summary sent', 'success');
      }
    } catch (err) {
      showToast?.(err.response?.data?.message || 'Failed to send daily summary', 'error');
    } finally {
      setSendingSummary(false);
    }
  };

  const toggleRole = (field, roleId) => {
    setSettings((prev) => {
      const curr = Array.isArray(prev[field]) ? prev[field] : [];
      const exists = curr.includes(roleId);
      const next = exists ? curr.filter((r) => r !== roleId) : [...curr, roleId];
      if (next.length === 0) return prev;
      return { ...prev, [field]: next };
    });
  };

  const pct = (value, cap) => {
    if (!cap || cap <= 0) return 0;
    return Math.min(100, Math.round(((Number(value) || 0) / Number(cap)) * 100));
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/90 p-10 flex items-center justify-center gap-2 text-slate-500 text-sm">
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading API Security &amp; Risk Guard...
      </div>
    );
  }

  const dailyPct = pct(liveMetrics?.dailySpendPkr, settings.globalDailySpendCapPkr);
  const hourlyPct = pct(liveMetrics?.hourlySpendPkr, settings.globalHourlySpendCapPkr);
  const unpaidPct = pct(liveMetrics?.activeUnpaidPkr, settings.globalMaxActiveUnpaidPkr);
  const urgentExceptions = (liveMetrics?.cancellationFailedCount || 0) + (liveMetrics?.onHoldCount || 0);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Supplier API Security &amp; Risk Guard</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Hard circuit breakers for high-credit Hotelbeds APIs (Hotels, Activities &amp; Transfers), mandatory 2FA, and dynamic daily reconciliation.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 transition cursor-pointer disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save Changes
          </button>
        </div>
      </div>

      {/* Live Spend & Exposure Monitor */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
            <span>24h Spend vs Daily Cap</span>
            <DollarSign className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <div className="text-lg font-bold text-slate-900 mt-1">{formatPkr(liveMetrics?.dailySpendPkr)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {liveMetrics?.dailyConfirmedCount || 0} confirmed • Cap: {settings.globalDailySpendCapPkr > 0 ? formatPkr(settings.globalDailySpendCapPkr) : 'Unlimited'}
          </div>
          {settings.globalDailySpendCapPkr > 0 && (
            <div className="mt-2.5 h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div className={`h-full rounded-full ${dailyPct >= 85 ? 'bg-rose-500' : dailyPct >= 60 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${dailyPct}%` }} />
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
            <span>1h Spend vs Hourly Cap</span>
            <Activity className="w-3.5 h-3.5 text-slate-400" />
          </div>
          <div className="text-lg font-bold text-slate-900 mt-1">{formatPkr(liveMetrics?.hourlySpendPkr)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {liveMetrics?.hourlyConfirmedCount || 0} confirmed • Cap: {settings.globalHourlySpendCapPkr > 0 ? formatPkr(settings.globalHourlySpendCapPkr) : 'Unlimited'}
          </div>
          {settings.globalHourlySpendCapPkr > 0 && (
            <div className="mt-2.5 h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div className={`h-full rounded-full ${hourlyPct >= 85 ? 'bg-rose-500' : hourlyPct >= 60 ? 'bg-amber-500' : 'bg-blue-500'}`} style={{ width: `${hourlyPct}%` }} />
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-500">
            <span>Active Unpaid Exposure</span>
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
          </div>
          <div className="text-lg font-bold text-slate-900 mt-1">{formatPkr(liveMetrics?.activeUnpaidPkr)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {liveMetrics?.activeUnpaidCount || 0} unpaid • Cap: {settings.globalMaxActiveUnpaidPkr > 0 ? formatPkr(settings.globalMaxActiveUnpaidPkr) : 'Unlimited'}
          </div>
          {settings.globalMaxActiveUnpaidPkr > 0 && (
            <div className="mt-2.5 h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div className={`h-full rounded-full ${unpaidPct >= 85 ? 'bg-rose-500' : unpaidPct >= 60 ? 'bg-amber-500' : 'bg-indigo-500'}`} style={{ width: `${unpaidPct}%` }} />
            </div>
          )}
        </div>

        <div className={`rounded-2xl border p-4 ${urgentExceptions > 0 ? 'bg-rose-50 border-rose-200' : 'bg-emerald-50/70 border-emerald-200'}`}>
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase text-slate-600">
            <span>Urgent Exceptions</span>
            {urgentExceptions > 0 ? <AlertTriangle className="w-3.5 h-3.5 text-rose-600" /> : <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
          </div>
          <div className={`text-lg font-bold mt-1 ${urgentExceptions > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{urgentExceptions}</div>
          <div className="text-[11px] text-slate-600 mt-0.5">
            Failed auto-cancel: <strong>{liveMetrics?.cancellationFailedCount || 0}</strong> • On-hold: <strong>{liveMetrics?.onHoldCount || 0}</strong> • Blocked (24h): <strong>{liveMetrics?.blocked24hCount || 0}</strong>
          </div>
        </div>
      </div>

      {/* Emergency Supplier Kill-Switch */}
      <div className={`rounded-2xl border p-5 space-y-4 transition-colors ${settings.freezeAllSupplierBookings ? 'bg-rose-50 border-rose-300' : 'bg-white border-slate-200/90'}`}>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${settings.freezeAllSupplierBookings ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
              <Power className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Emergency Supplier Kill-Switch</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Immediately halt outbound Hotelbeds booking confirmations while keeping search, vouchers &amp; cancellations online.
              </p>
            </div>
          </div>
          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <span className={`text-xs font-bold ${settings.freezeAllSupplierBookings ? 'text-rose-700' : 'text-slate-600'}`}>
              {settings.freezeAllSupplierBookings ? 'FROZEN (ALL BLOCKED)' : 'Active (Normal)'}
            </span>
            <input
              type="checkbox"
              checked={settings.freezeAllSupplierBookings}
              onChange={(e) => setSettings((p) => ({ ...p, freezeAllSupplierBookings: e.target.checked }))}
              className="w-4 h-4 accent-rose-600 cursor-pointer"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { key: 'freezeHotels', label: 'Freeze Hotels Only' },
            { key: 'freezeActivities', label: 'Freeze Activities Only' },
            { key: 'freezeTransfers', label: 'Freeze Transfers Only' },
          ].map(({ key, label }) => (
            <label key={key} className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 cursor-pointer">
              <span>{label}</span>
              <input
                type="checkbox"
                checked={Boolean(settings[key])}
                onChange={(e) => setSettings((p) => ({ ...p, [key]: e.target.checked }))}
                className="w-4 h-4 accent-rose-600 cursor-pointer"
              />
            </label>
          ))}
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Custom Pause Message (shown to customers if frozen)</label>
          <input
            type="text"
            value={settings.freezeReason || ''}
            onChange={(e) => setSettings((p) => ({ ...p, freezeReason: e.target.value }))}
            placeholder="Bookings are temporarily paused for security maintenance. Please try again shortly."
            className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
        </div>
      </div>

      {/* Financial Spend Caps, Velocity & Margin Guard */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Financial Spend Caps, Velocity &amp; Margin Guard</h3>
          <p className="text-xs text-slate-500 mt-0.5">Set any numeric cap to <strong>0</strong> to disable that specific limit.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {[
            { key: 'globalDailySpendCapPkr', label: 'Global Daily Spend Cap (PKR)' },
            { key: 'globalHourlySpendCapPkr', label: 'Global Hourly Spend Cap (PKR)' },
            { key: 'perUserDailySpendCapPkr', label: 'Per-User Daily Spend Cap (PKR)' },
            { key: 'payOnSiteMaxSingleBookingPkr', label: 'Pay-on-Site Single Booking Cap (PKR)' },
            { key: 'payOnSiteMaxTotalUnpaidPkr', label: 'Pay-on-Site User Total Unpaid Cap (PKR)' },
            { key: 'globalMaxActiveUnpaidPkr', label: 'Global Active Unpaid Cap (PKR)' },
            { key: 'perUserMaxBookingsPerHour', label: 'Max Bookings / User / Hour' },
            { key: 'perUserMaxBookingsPerDay', label: 'Max Bookings / User / Day' },
            { key: 'highValueAlertThresholdPkr', label: 'High-Value Alert Threshold (PKR)' },
          ].map(({ key, label }) => (
            <div key={key}>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">{label}</label>
              <input
                type="number"
                min="0"
                value={settings[key]}
                onChange={(e) => setSettings((p) => ({ ...p, [key]: Math.max(0, Number(e.target.value) || 0) }))}
                className="w-full px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
          ))}
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(settings.enforceNegativeMarginGuard)}
              onChange={(e) => setSettings((p) => ({ ...p, enforceNegativeMarginGuard: e.target.checked }))}
              className="w-4 h-4 mt-0.5 accent-blue-600 cursor-pointer"
            />
            <span>
              <span className="block text-xs font-semibold text-slate-800">Negative-Margin / FX-Sanity Guard</span>
              <span className="block text-[11px] text-slate-500">Block supplier confirmations if customer PKR total falls below wholesale supplier net.</span>
            </span>
          </label>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-semibold text-slate-600">Max Allowed Loss %</span>
            <input
              type="number"
              min="0"
              max="50"
              step="0.5"
              value={settings.maxAllowedLossPercent}
              onChange={(e) => setSettings((p) => ({ ...p, maxAllowedLossPercent: Math.max(0, Math.min(50, Number(e.target.value) || 0)) }))}
              className="w-20 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200"
            />
          </div>
        </div>
      </div>

      {/* Mandatory Admin 2FA */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Mandatory Admin 2FA Enforcement</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Require active 2FA (Authenticator App) for all <code className="text-[11px]">admin</code> and <code className="text-[11px]">super_admin</code> accounts to access admin APIs.
              </p>
            </div>
          </div>
          <label className={`inline-flex items-center gap-2 select-none ${!currentUserHas2FA && !settings.requireAdmin2FA ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
            <span className="text-xs font-semibold text-slate-700">
              {settings.requireAdmin2FA ? 'Required' : 'Optional'}
            </span>
            <input
              type="checkbox"
              checked={Boolean(settings.requireAdmin2FA)}
              disabled={!currentUserHas2FA && !settings.requireAdmin2FA}
              onChange={(e) => setSettings((p) => ({ ...p, requireAdmin2FA: e.target.checked }))}
              className="w-4 h-4 accent-indigo-600 cursor-pointer disabled:cursor-not-allowed"
            />
          </label>
        </div>

        {!currentUserHas2FA && (
          <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
            Enable 2FA on your own account first (in <strong>Account → Security</strong>) before turning on Mandatory Admin 2FA so you do not lock yourself out.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {(liveMetrics?.adminTwoFactorStatus || []).map((a) => (
            <div key={a._id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/60">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800 truncate">{a.name}</p>
                <p className="text-[11px] text-slate-500 truncate">{a.email} • {a.role}</p>
              </div>
              <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${a.twoFactorEnabled ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                {a.twoFactorEnabled ? '2FA ON' : 'MISSING'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Dynamic Daily Summary & HBX Reconciliation */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Dynamic Daily Summary &amp; HBX Reconciliation</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Automatically emails active admin accounts every day with 24h bookings, unpaid credit exposure, blocked attempts, and Hotelbeds vs DB shadow-booking checks.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSendDailySummaryNow}
            disabled={sendingSummary}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 transition cursor-pointer shrink-0 disabled:opacity-60"
          >
            {sendingSummary ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Send Daily Summary Now
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <label className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer">
            <span>Enable Daily Summary</span>
            <input
              type="checkbox"
              checked={Boolean(settings.dailySummaryEnabled)}
              onChange={(e) => setSettings((p) => ({ ...p, dailySummaryEnabled: e.target.checked }))}
              className="w-4 h-4 accent-blue-600 cursor-pointer"
            />
          </label>
          <div className="flex items-center justify-between px-3.5 py-2 rounded-xl border border-slate-200">
            <span className="text-xs font-semibold text-slate-700">Send Time (PKT)</span>
            <input
              type="time"
              value={settings.dailySummaryTimePkt || '09:00'}
              onChange={(e) => setSettings((p) => ({ ...p, dailySummaryTimePkt: e.target.value }))}
              className="text-xs font-medium text-slate-800 focus:outline-none"
            />
          </div>
          <label className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer">
            <span>Include HBX Reconciliation</span>
            <input
              type="checkbox"
              checked={Boolean(settings.dailySummaryIncludeHbxReconciliation)}
              onChange={(e) => setSettings((p) => ({ ...p, dailySummaryIncludeHbxReconciliation: e.target.checked }))}
              className="w-4 h-4 accent-blue-600 cursor-pointer"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5">
            <p className="text-xs font-bold text-slate-800">Daily Summary Recipients (Dynamic by Role)</p>
            <div className="flex flex-wrap gap-2">
              {ROLE_OPTIONS.map((role) => (
                <label key={role.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={(settings.dailySummaryRecipientRoles || []).includes(role.id)}
                    onChange={() => toggleRole('dailySummaryRecipientRoles', role.id)}
                    className="accent-blue-600"
                  />
                  {role.label}
                </label>
              ))}
            </div>
            <input
              type="text"
              value={dailyExtraText}
              onChange={(e) => setDailyExtraText(e.target.value)}
              placeholder="Optional extra CC emails (comma separated)"
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              <span className="text-[10px] font-semibold uppercase text-slate-400 w-full">Resolved Now ({resolvedDaily.length}):</span>
              {resolvedDaily.map((email) => (
                <span key={email} className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/70 text-[11px] font-medium">
                  {email}
                </span>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5">
            <p className="text-xs font-bold text-slate-800">Real-Time Critical Alert Recipients (Dynamic)</p>
            <div className="flex flex-wrap gap-2">
              {ROLE_OPTIONS.map((role) => (
                <label key={role.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={(settings.alertRecipientRoles || []).includes(role.id)}
                    onChange={() => toggleRole('alertRecipientRoles', role.id)}
                    className="accent-rose-600"
                  />
                  {role.label}
                </label>
              ))}
            </div>
            <input
              type="text"
              value={alertExtraText}
              onChange={(e) => setAlertExtraText(e.target.value)}
              placeholder="Optional extra alert emails (comma separated)"
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              <span className="text-[10px] font-semibold uppercase text-slate-400 w-full">Resolved Now ({resolvedAlerts.length}):</span>
              {resolvedAlerts.map((email) => (
                <span key={email} className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200/70 text-[11px] font-medium">
                  {email}
                </span>
              ))}
            </div>
          </div>
        </div>

        {lastSummaryResult && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
            <div className="font-bold">Summary delivered to {(lastSummaryResult.sentTo || []).join(', ') || 'no recipients'}</div>
            <div>
              24h Confirmed: <strong>{lastSummaryResult.metrics?.confirmed24hCount || 0}</strong> ({formatPkr(lastSummaryResult.metrics?.confirmed24hPkr)}) • Active Unpaid: <strong>{formatPkr(lastSummaryResult.metrics?.activeUnpaidPkr)}</strong>
              {lastSummaryResult.reconciliation ? (
                <> • Shadow HBX Bookings: <strong>{lastSummaryResult.reconciliation.shadowHbxBookings?.length || 0}</strong></>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ApiRiskGuardSettings;
