import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Mail, Save, RefreshCw, AlertCircle, Send, Eye, EyeOff, CheckCircle2, Info, Loader2 } from 'lucide-react';
import { getApiUrl } from '../utils/apiConfig';

const EmailSettings = ({ showToast }) => {
  const [settings, setSettings] = useState({
    email_provider: 'smtp',
    api_key: '',
    smtp_host: '',
    smtp_port: 587,
    smtp_user: '',
    smtp_password: '',
    sender_name: '',
    sender_email: '',
    enable_tls: true
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
      const response = await axios.get(
        `${getApiUrl()}/admin/settings/email`,
        { headers: { 'Authorization': `Bearer ${token}` } }
      );

      if (response.data.success) {
        const data = response.data.data || {};
        setSettings(prev => ({
          email_provider: data.email_provider || prev.email_provider || 'smtp',
          api_key: data.api_key || prev.api_key || '',
          smtp_host: data.smtp_host || prev.smtp_host,
          smtp_port: data.smtp_port || prev.smtp_port,
          smtp_user: data.smtp_user || prev.smtp_user,
          smtp_password: data.smtp_password || prev.smtp_password,
          sender_name: data.sender_name || prev.sender_name,
          sender_email: data.sender_email || prev.sender_email,
          enable_tls: data.enable_tls !== undefined ? data.enable_tls : prev.enable_tls
        }));
      }
    } catch (error) {
      const errorMsg = error.response?.data?.message || 'Failed to load email settings';
      setMessage({ type: 'error', text: errorMsg });
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setMessage({ type: '', text: '' });

    try {
      const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
      const response = await axios.put(
        `${getApiUrl()}/admin/settings/email`,
        settings,
        { headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' } }
      );

      if (response.data.success) {
        setMessage({ type: 'success', text: 'Email settings saved successfully!' });
        if (showToast) showToast('Email settings saved successfully!', 'success');
        setTimeout(() => setMessage({ type: '', text: '' }), 3000);
      }
    } catch (error) {
      const errorMsg = error.response?.data?.message || 'Failed to save email settings';
      setMessage({ type: 'error', text: errorMsg });
      if (showToast) showToast(errorMsg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setMessage({ type: '', text: '' });

    try {
      const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
      await axios.put(
        `${getApiUrl()}/admin/settings/email`,
        settings,
        { headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' } }
      );

      const testRes = await axios.post(
        `${getApiUrl()}/v1/admin/email/test-smtp`,
        { to: settings.sender_email || undefined },
        { headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' } }
      );

      const sentTo = testRes.data?.data?.send?.to || settings.sender_email || 'your admin email';
      const successMsg = `SMTP connection verified and test email sent to ${sentTo}!`;
      setMessage({ type: 'success', text: successMsg });
      if (showToast) showToast(successMsg, 'success');
      setTimeout(() => setMessage({ type: '', text: '' }), 5000);
    } catch (error) {
      const errorMsg =
        error.response?.data?.data?.connection?.error ||
        error.response?.data?.data?.send?.error ||
        error.response?.data?.message ||
        'Failed to test SMTP connection';
      setMessage({ type: 'error', text: errorMsg });
      if (showToast) showToast(errorMsg, 'error');
    } finally {
      setTesting(false);
    }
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
            <Mail className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 tracking-tight text-balance">Email &amp; SMTP Delivery</h3>
            <p className="text-xs text-slate-500 mt-0.5 text-pretty">
              Configure your transactional email transport, sender identity, and run live connection tests.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testing}
            className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors transition-transform active:scale-[0.96]"
          >
            {testing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            {testing ? 'Testing...' : 'Test Connection'}
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition-colors transition-transform active:scale-[0.96]"
          >
            {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </div>

      {message.text && (
        <div
          className={`p-3.5 rounded-xl flex items-start gap-2.5 text-xs font-medium border ${
            message.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {/* Email Transport Provider & Credentials */}
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="email-provider" className="block text-xs font-bold text-slate-700 mb-1.5">
              Delivery Provider
            </label>
            <select
              id="email-provider"
              value={settings.email_provider}
              onChange={(e) => setSettings({ ...settings, email_provider: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
            >
              <option value="smtp">Custom SMTP Server</option>
              <option value="resend">Resend HTTPS API (Recommended for Render)</option>
              <option value="sendgrid">SendGrid HTTPS API (Port 443)</option>
            </select>
          </div>

          {settings.email_provider !== 'smtp' && (
            <div>
              <label htmlFor="email-api-key" className="block text-xs font-bold text-slate-700 mb-1.5">
                {settings.email_provider === 'resend' ? 'Resend API Key' : 'SendGrid API Key'}
              </label>
              <div className="relative">
                <input
                  id="email-api-key"
                  type={showPassword ? 'text' : 'password'}
                  value={settings.api_key}
                  onChange={(e) => setSettings({ ...settings, api_key: e.target.value })}
                  className="w-full px-3.5 py-2.5 pr-11 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
                  placeholder={settings.email_provider === 'resend' ? 're_xxxxxxxxx' : 'SG.xxxxxxxxx'}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide API key' : 'Show API key'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}
        </div>

        {settings.email_provider === 'smtp' && (
          <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="smtp-host" className="block text-xs font-bold text-slate-700 mb-1.5">
                  SMTP Host
                </label>
                <input
                  id="smtp-host"
                  type="text"
                  value={settings.smtp_host}
                  onChange={(e) => setSettings({ ...settings, smtp_host: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
                  placeholder="smtp.gmail.com"
                />
              </div>
              <div>
                <label htmlFor="smtp-port" className="block text-xs font-bold text-slate-700 mb-1.5">
                  SMTP Port
                </label>
                <input
                  id="smtp-port"
                  type="number"
                  value={settings.smtp_port}
                  onChange={(e) => setSettings({ ...settings, smtp_port: Number(e.target.value) })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
                  placeholder="587"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="smtp-user" className="block text-xs font-bold text-slate-700 mb-1.5">
                  SMTP User
                </label>
                <input
                  id="smtp-user"
                  type="text"
                  value={settings.smtp_user}
                  onChange={(e) => setSettings({ ...settings, smtp_user: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
                  placeholder="your-email@gmail.com"
                />
              </div>
              <div>
                <label htmlFor="smtp-password" className="block text-xs font-bold text-slate-700 mb-1.5">
                  SMTP Password
                </label>
                <div className="relative">
                  <input
                    id="smtp-password"
                    type={showPassword ? 'text' : 'password'}
                    value={settings.smtp_password}
                    onChange={(e) => setSettings({ ...settings, smtp_password: e.target.value })}
                    className="w-full px-3.5 py-2.5 pr-11 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide SMTP password' : 'Show SMTP password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Enable TLS Toggle (SMTP only) */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-200/70">
              <div>
                <p className="text-xs font-bold text-slate-800">Enable TLS Encryption</p>
                <p className="text-[11px] text-slate-500">Recommended for port 587 SMTP connections.</p>
              </div>
              <div className="flex items-center gap-2">
                <span className={`text-[10px] font-bold uppercase tracking-wide ${settings.enable_tls ? 'text-emerald-700' : 'text-slate-400'}`}>
                  {settings.enable_tls ? 'ON' : 'OFF'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(settings.enable_tls)}
                  onClick={() => setSettings({ ...settings, enable_tls: !settings.enable_tls })}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                    settings.enable_tls ? 'bg-blue-600' : 'bg-slate-300'
                  }`}
                  aria-label="Toggle TLS"
                >
                  <span
                    className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                      settings.enable_tls ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="sender-name" className="block text-xs font-bold text-slate-700 mb-1.5">
              Sender Name
            </label>
            <input
              id="sender-name"
              type="text"
              value={settings.sender_name}
              onChange={(e) => setSettings({ ...settings, sender_name: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
              placeholder="Telitrip"
            />
          </div>
          <div>
            <label htmlFor="sender-email" className="block text-xs font-bold text-slate-700 mb-1.5">
              Sender Email
            </label>
            <input
              id="sender-email"
              type="email"
              value={settings.sender_email}
              onChange={(e) => setSettings({ ...settings, sender_email: e.target.value })}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 transition-colors"
              placeholder="noreply@telitrip.com"
            />
          </div>
        </div>
      </div>

      {/* Configuration Guide Strip */}
      <div className="p-4 bg-slate-50 border border-slate-200/90 rounded-xl">
        <div className="flex items-start gap-2.5">
          <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-600 space-y-1">
            <p className="font-bold text-slate-800">Configuration Guide</p>
            <ul className="list-disc list-inside space-y-0.5 text-[11px] leading-relaxed">
              <li>For Gmail SMTP, generate and use an App Password instead of your account password.</li>
              <li>Port 587 is recommended for TLS; HTTPS providers (Resend / SendGrid) bypass outbound SMTP blocks.</li>
              <li>Changes take effect immediately for new emails. Use <strong>Test Connection</strong> to verify delivery.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EmailSettings;
