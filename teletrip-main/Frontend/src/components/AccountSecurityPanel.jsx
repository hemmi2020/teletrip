import React, { useState } from 'react';
import axios from 'axios';
import { ShieldCheck, ShieldAlert, LogOut, Clock, Loader2, Copy, Check } from 'lucide-react';
import { getApiBaseUrl } from '../utils/apiConfig';

export default function AccountSecurityPanel({ profile, onProfileUpdated, onShowSuccess, onShowError }) {
  const [setupData, setSetupData] = useState(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [disableInput, setDisableInput] = useState({ password: '', code: '' });
  const [busy, setBusy] = useState('');
  const [copiedBackup, setCopiedBackup] = useState(false);

  const authHeaders = () => {
    const token = localStorage.getItem('token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const startSetup = async () => {
    setBusy('setup');
    try {
      const res = await axios.post(`${getApiBaseUrl()}/users/2fa/setup`, {}, { headers: authHeaders() });
      setSetupData(res.data?.data || null);
      setVerifyCode('');
    } catch (err) {
      onShowError?.(err.response?.data?.message || 'Failed to start 2FA setup');
    } finally {
      setBusy('');
    }
  };

  const activate2FA = async (e) => {
    e.preventDefault();
    setBusy('enable');
    try {
      await axios.post(`${getApiBaseUrl()}/users/2fa/enable`, { code: verifyCode.trim() }, { headers: authHeaders() });
      setSetupData(null);
      setVerifyCode('');
      onShowSuccess?.('Two-factor authentication is now enabled!');
      onProfileUpdated?.();
    } catch (err) {
      onShowError?.(err.response?.data?.message || 'Invalid 6-digit code');
    } finally {
      setBusy('');
    }
  };

  const handleDisable2FA = async (e) => {
    e.preventDefault();
    setBusy('disable');
    try {
      await axios.post(`${getApiBaseUrl()}/users/2fa/disable`, disableInput, { headers: authHeaders() });
      setDisableInput({ password: '', code: '' });
      onShowSuccess?.('Two-factor authentication disabled.');
      onProfileUpdated?.();
    } catch (err) {
      onShowError?.(err.response?.data?.message || 'Failed to disable 2FA');
    } finally {
      setBusy('');
    }
  };

  const handleRevokeAll = async () => {
    if (!window.confirm('Sign out of all devices including this one?')) return;
    setBusy('revoke');
    try {
      await axios.post(`${getApiBaseUrl()}/users/revoke-all-sessions`, {}, { headers: authHeaders() });
      localStorage.removeItem('token');
      localStorage.removeItem('userData');
      window.location.href = '/login';
    } catch (err) {
      onShowError?.(err.response?.data?.message || 'Failed to revoke sessions');
      setBusy('');
    }
  };

  const is2faOn = Boolean(profile?.twoFactorEnabled);
  const history = Array.isArray(profile?.loginHistory) ? profile.loginHistory : [];

  return (
    <div className="space-y-4">
      {/* TOTP 2FA */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${is2faOn ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-600'}`}>
              {is2faOn ? <ShieldCheck className="w-5 h-5" /> : <ShieldAlert className="w-5 h-5" />}
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">Two-Factor Authentication (Authenticator App)</h4>
              <p className="text-xs text-slate-500">
                Protect your account with Google Authenticator, Authy, or 1Password (TOTP).
              </p>
            </div>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${is2faOn ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
            {is2faOn ? 'Enabled' : 'Disabled'}
          </span>
        </div>

        {!is2faOn && !setupData && (
          <button
            type="button"
            disabled={busy === 'setup'}
            onClick={startSetup}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {busy === 'setup' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Enable 2FA
          </button>
        )}

        {setupData && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <div className="flex justify-center">
                <img src={setupData.qrCodeDataUrl} alt="2FA QR Code" className="w-44 h-44 rounded-xl border border-slate-200 bg-white p-2" />
              </div>
              <div className="space-y-2 text-xs">
                <div className="font-bold text-slate-900">1. Scan QR Code</div>
                <p className="text-slate-600">Or enter this secret key manually:</p>
                <div className="p-2 rounded-lg bg-white border border-slate-200 font-mono text-[11px] break-all">
                  {setupData.secret}
                </div>
                <form onSubmit={activate2FA} className="pt-2 space-y-2">
                  <label className="block font-bold text-slate-900">2. Enter 6-digit code to activate</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value)}
                      placeholder="123456"
                      className="flex-1 px-3 py-2 border border-slate-300 rounded-lg bg-white font-mono tracking-widest"
                    />
                    <button
                      type="submit"
                      disabled={busy === 'enable'}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer disabled:opacity-60"
                    >
                      Verify
                    </button>
                  </div>
                </form>
              </div>
            </div>

            {Array.isArray(setupData.backupCodes) && setupData.backupCodes.length > 0 && (
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-800">Save these one-time backup codes (shown once):</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(setupData.backupCodes.join('\n'));
                      setCopiedBackup(true);
                      setTimeout(() => setCopiedBackup(false), 1500);
                    }}
                    className="text-xs font-semibold text-blue-600 flex items-center gap-1 cursor-pointer"
                  >
                    {copiedBackup ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedBackup ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                  {setupData.backupCodes.map((c) => (
                    <span key={c} className="text-[11px] font-mono bg-white border border-slate-200 rounded px-2 py-1 text-center">
                      {c}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {is2faOn && (
          <form onSubmit={handleDisable2FA} className="pt-2 border-t border-slate-100 flex flex-wrap gap-2 items-center">
            <input
              type="password"
              placeholder="Current password (or enter code)"
              value={disableInput.password}
              onChange={(e) => setDisableInput({ ...disableInput, password: e.target.value })}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              placeholder="6-digit code"
              value={disableInput.code}
              onChange={(e) => setDisableInput({ ...disableInput, code: e.target.value })}
              className="w-32 px-3 py-1.5 text-xs border border-slate-300 rounded-lg font-mono"
            />
            <button
              type="submit"
              disabled={busy === 'disable'}
              className="px-3 py-1.5 text-xs font-bold rounded-lg bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 cursor-pointer"
            >
              Disable 2FA
            </button>
          </form>
        )}
      </div>

      {/* Active Sessions */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-bold text-slate-900">Active Devices & Sessions</h4>
          <p className="text-xs text-slate-500">Immediately revoke every login token across all phones, tablets, and browsers.</p>
        </div>
        <button
          type="button"
          disabled={busy === 'revoke'}
          onClick={handleRevokeAll}
          className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out All Devices
        </button>
      </div>

      {/* Recent Login Activity */}
      {history.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-500" />
            Recent Login Activity
          </h4>
          <div className="divide-y divide-slate-100 text-xs">
            {history.slice(0, 6).map((h, i) => (
              <div key={i} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-slate-800">{h.timestamp ? new Date(h.timestamp).toLocaleString() : '—'}</span>
                <span className="text-slate-500 font-mono">{h.ip || '—'} {h.location ? `· ${h.location}` : ''}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
