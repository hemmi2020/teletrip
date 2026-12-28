import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { MessageCircle, Save, CheckCircle, AlertCircle, Loader2, Send } from 'lucide-react';
import { getApiUrl } from '../utils/apiConfig';

const WhatsAppSettings = ({ showToast }) => {
  const [enabled, setEnabled] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [chatUrl, setChatUrl] = useState('');
  const [businessName, setBusinessName] = useState('Telitrip Support');
  const [greetingText, setGreetingText] = useState('Chat with us on WhatsApp');
  const [defaultMessage, setDefaultMessage] = useState('Hello! I would like to inquire about a booking on Telitrip.');
  const [position, setPosition] = useState('bottom-right');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState({ type: '', text: '' });

  useEffect(() => {
    const fetchSettings = async () => {
      setLoading(true);
      try {
        const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
        const res = await axios.get(`${getApiUrl()}/admin/settings/whatsapp`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.data?.success && res.data?.data) {
          const d = res.data.data;
          setEnabled(Boolean(d.enabled));
          setPhoneNumber(d.phoneNumber || '');
          setChatUrl(d.chatUrl || '');
          setBusinessName(d.businessName || 'Telitrip Support');
          setGreetingText(d.greetingText || 'Chat with us on WhatsApp');
          setDefaultMessage(d.defaultMessage || '');
          setPosition(d.position || 'bottom-right');
        }
      } catch (_err) {
        // ignore
      } finally {
        setLoading(false);
      }
    };
    fetchSettings();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    if (enabled && !phoneNumber.trim() && !chatUrl.trim()) {
      setStatus({ type: 'error', text: 'Please enter a WhatsApp phone number or a wa.me chat URL.' });
      return;
    }
    setSaving(true);
    setStatus({ type: '', text: '' });
    try {
      const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
      const res = await axios.put(
        `${getApiUrl()}/admin/settings/whatsapp`,
        { enabled, phoneNumber, chatUrl, businessName, greetingText, defaultMessage, position },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data?.success) {
        setStatus({ type: 'success', text: 'WhatsApp widget settings saved successfully!' });
        if (showToast) showToast('WhatsApp settings saved!', 'success');
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to save WhatsApp settings';
      setStatus({ type: 'error', text: msg });
      if (showToast) showToast(msg, 'error');
    } finally {
      setSaving(false);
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
    <form
      onSubmit={handleSave}
      className="bg-white rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] border border-slate-200/90 p-5 sm:p-6 space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#25D366] flex items-center justify-center shrink-0">
            <MessageCircle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 tracking-tight text-balance">Sitewide WhatsApp Support Widget</h3>
            <p className="text-xs text-slate-500 mt-0.5 text-pretty">
              Floating chat button displayed across customer-facing pages.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <span className={`text-[11px] font-bold uppercase tracking-wide ${enabled ? 'text-emerald-700' : 'text-slate-400'}`}>
              {enabled ? 'Enabled' : 'Disabled'}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label="Enable WhatsApp Support Widget"
              onClick={() => setEnabled((prev) => !prev)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                enabled ? 'bg-[#25D366]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                  enabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-semibold rounded-xl inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer transition-colors transition-transform active:scale-[0.96]"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </div>

      {status.text && (
        <div
          className={`p-3.5 rounded-xl border flex items-center gap-2.5 text-xs font-medium ${
            status.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          {status.type === 'success' ? <CheckCircle className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{status.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        <div className="xl:col-span-2 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="wa-phone" className="block text-xs font-bold text-slate-700 mb-1.5">WhatsApp Number (with country code)</label>
              <input
                id="wa-phone"
                type="text"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="e.g. +923001234567"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#25D366]/30 focus:border-[#25D366] transition-colors"
              />
            </div>
            <div>
              <label htmlFor="wa-url" className="block text-xs font-bold text-slate-700 mb-1.5">WhatsApp Chat URL (wa.me, optional)</label>
              <input
                id="wa-url"
                type="url"
                value={chatUrl}
                onChange={(e) => setChatUrl(e.target.value)}
                placeholder="e.g. https://wa.me/923001234567"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#25D366]/30 focus:border-[#25D366] transition-colors"
              />
            </div>
            <div>
              <label htmlFor="wa-position" className="block text-xs font-bold text-slate-700 mb-1.5">Widget Position</label>
              <select
                id="wa-position"
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#25D366]/30 focus:border-[#25D366] transition-colors"
              >
                <option value="bottom-right">Bottom Right</option>
                <option value="bottom-left">Bottom Left</option>
              </select>
            </div>
            <div>
              <label htmlFor="wa-business" className="block text-xs font-bold text-slate-700 mb-1.5">Business Display Name</label>
              <input
                id="wa-business"
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#25D366]/30 focus:border-[#25D366] transition-colors"
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="wa-greeting" className="block text-xs font-bold text-slate-700 mb-1.5">Button / Greeting Text</label>
              <input
                id="wa-greeting"
                type="text"
                value={greetingText}
                onChange={(e) => setGreetingText(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#25D366]/30 focus:border-[#25D366] transition-colors"
              />
            </div>
          </div>

          <div>
            <label htmlFor="wa-message" className="block text-xs font-bold text-slate-700 mb-1.5">Default Pre-filled Message</label>
            <textarea
              id="wa-message"
              rows={3}
              value={defaultMessage}
              onChange={(e) => setDefaultMessage(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#25D366]/30 focus:border-[#25D366] transition-colors"
            />
          </div>
        </div>

        {/* Live Widget Preview */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Live Preview</span>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
              {position === 'bottom-left' ? 'Bottom Left' : 'Bottom Right'}
            </span>
          </div>

          <div className={`rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm transition-opacity ${enabled ? 'opacity-100' : 'opacity-60'}`}>
            <div className="bg-[#075E54] text-white px-3.5 py-2.5 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-[#25D366] flex items-center justify-center shrink-0">
                <MessageCircle className="w-4 h-4 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">{businessName || 'Telitrip Support'}</p>
                <p className="text-[10px] text-emerald-100">Typically replies in minutes</p>
              </div>
            </div>
            <div className="p-3 bg-[#ECE5DD]/55 space-y-2.5">
              <div className="bg-white rounded-lg rounded-tl-none px-3 py-2 shadow-sm text-[11px] text-slate-700 leading-snug text-pretty">
                {greetingText || 'Chat with us on WhatsApp'}
              </div>
              <div className="bg-white rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] text-slate-500 leading-snug text-pretty">
                {defaultMessage || 'Hello! I would like to inquire about a booking on Telitrip.'}
              </div>
              <div className="w-full py-2 px-3 bg-[#25D366] text-white text-[11px] font-bold rounded-lg flex items-center justify-center gap-1.5">
                <Send className="w-3 h-3" />
                Start WhatsApp Chat
              </div>
            </div>
          </div>

          {!enabled && (
            <p className="text-[11px] text-slate-500 text-center">Widget is currently hidden from visitors.</p>
          )}
        </div>
      </div>
    </form>
  );
};

export default WhatsAppSettings;
