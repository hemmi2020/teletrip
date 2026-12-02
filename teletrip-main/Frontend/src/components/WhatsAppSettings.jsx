import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { MessageCircle, Save, CheckCircle, AlertCircle } from 'lucide-react';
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

  if (loading) return <div className="p-6 text-sm text-gray-500">Loading WhatsApp settings...</div>;

  return (
    <form onSubmit={handleSave} className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 space-y-5 mt-6">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
          <MessageCircle className="w-5 h-5 text-[#25D366]" />
          Sitewide WhatsApp Support Widget
        </h3>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="w-4 h-4 accent-[#25D366]"
          />
          <span className="text-xs font-bold text-gray-700">{enabled ? 'Enabled' : 'Disabled'}</span>
        </label>
      </div>

      {status.text && (
        <div className={`p-3 rounded-lg flex items-center gap-2 text-xs font-medium ${status.type === 'success' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
          {status.type === 'success' ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          {status.text}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-gray-700 mb-1">WhatsApp Number (with country code)</label>
          <input
            type="text"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            placeholder="e.g. +923001234567"
            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#25D366]"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-gray-700 mb-1">WhatsApp Chat URL (wa.me, optional)</label>
          <input
            type="url"
            value={chatUrl}
            onChange={(e) => setChatUrl(e.target.value)}
            placeholder="e.g. https://wa.me/923001234567"
            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#25D366]"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-gray-700 mb-1">Widget Position</label>
          <select
            value={position}
            onChange={(e) => setPosition(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#25D366]"
          >
            <option value="bottom-right">Bottom Right</option>
            <option value="bottom-left">Bottom Left</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-bold text-gray-700 mb-1">Business Display Name</label>
          <input
            type="text"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#25D366]"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-gray-700 mb-1">Button / Greeting Text</label>
          <input
            type="text"
            value={greetingText}
            onChange={(e) => setGreetingText(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#25D366]"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-bold text-gray-700 mb-1">Default Pre-filled Message</label>
        <textarea
          rows={2}
          value={defaultMessage}
          onChange={(e) => setDefaultMessage(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#25D366]"
        />
      </div>

      <button
        type="submit"
        disabled={saving}
        className="px-4 py-2 bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-bold rounded-lg flex items-center gap-2 disabled:opacity-50"
      >
        <Save className="w-4 h-4" />
        {saving ? 'Saving...' : 'Save WhatsApp Settings'}
      </button>
    </form>
  );
};

export default WhatsAppSettings;
