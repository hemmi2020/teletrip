import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Bell, Mail, Smartphone, Shield, Users, Save, Loader2 } from 'lucide-react';
import { getApiUrl } from '../utils/apiConfig';

const ADMIN_EVENTS = [
  { key: 'newBooking', label: 'New Booking Created', desc: 'When a hotel, activity, or transfer reservation is placed' },
  { key: 'bookingCancellation', label: 'Booking Cancelled', desc: 'When a customer or admin cancels a reservation' },
  { key: 'paymentReceived', label: 'Payment Received', desc: 'When HBLPay or Pay-on-Site payment is completed' },
  { key: 'paymentFailed', label: 'Payment Failed', desc: 'When a payment gateway charge fails or is declined' },
  { key: 'onHoldUrgent', label: 'Urgent On-Hold Booking', desc: 'Payment captured but supplier confirmation failed' },
  { key: 'autoCancelWarning', label: 'Unpaid Expiry Warning', desc: '24h / 2h warnings before an unpaid booking auto-cancels' },
  { key: 'newUserSignup', label: 'New User Registered', desc: 'When a new customer account is created' },
  { key: 'supportTicket', label: 'New Support Ticket', desc: 'When a customer opens a support inquiry' },
  { key: 'contactInquiry', label: 'Website Contact Form', desc: 'When someone submits the Contact Us page form' },
];

const CUSTOMER_EVENTS = [
  { key: 'bookingConfirmation', label: 'Booking Confirmation', desc: 'Paid hotel, activity, or transfer confirmation' },
  { key: 'reservedBooking', label: 'Pay-Later Reservation', desc: 'Unpaid reservation confirmation with payment deadline' },
  { key: 'bookingCancellation', label: 'Booking Cancellation', desc: 'When a booking is cancelled or expired' },
  { key: 'bookingStatusUpdate', label: 'Booking Status Update', desc: 'Changes to booking status (confirmed, modified, etc.)' },
  { key: 'hotelHcn', label: 'Fast-Track HCN Email', desc: 'Private hotel confirmation number for reception check-in' },
  { key: 'paymentReceipt', label: 'Payment Receipt', desc: 'Confirmation receipt after successful payment' },
  { key: 'paymentFailed', label: 'Payment Failure Alert', desc: 'Alert when a payment attempt fails' },
  { key: 'refundConfirmation', label: 'Refund Confirmation', desc: 'When a refund is processed' },
  { key: 'autoCancelWarning', label: 'Unpaid Auto-Cancel Warning', desc: '24h and 2h reminders before automatic cancellation' },
  { key: 'checkinReminder', label: 'Check-In Reminder', desc: 'Pre-arrival reminder before travel date' },
  { key: 'feedbackRequest', label: 'Post-Stay Feedback Request', desc: 'Review invitation after check-out' },
  { key: 'supportTicketReply', label: 'Support Ticket Reply', desc: 'When an admin replies to a customer ticket' },
  { key: 'accountSecurity', label: 'Account & Security Alerts', desc: 'Welcome, suspension, reactivation notifications' },
];

const NotificationSettings = ({ showToast }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState({ admin: {}, customer: {} });

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
        const res = await axios.get(`${getApiUrl()}/admin/settings/notifications`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.data?.success && res.data.data) {
          setSettings(res.data.data);
        }
      } catch (err) {
        console.error('Failed to load notification settings:', err);
        showToast?.('Failed to load notification settings', 'error');
      } finally {
        setLoading(false);
      }
    };
    fetchSettings();
  }, [showToast]);

  const toggle = (audience, key, channel) => {
    setSettings((prev) => ({
      ...prev,
      [audience]: {
        ...prev[audience],
        [key]: {
          email: prev[audience]?.[key]?.email ?? true,
          push: prev[audience]?.[key]?.push ?? true,
          [channel]: !(prev[audience]?.[key]?.[channel] ?? true),
        },
      },
    }));
  };

  const setAllForAudience = (audience, events, enabled) => {
    setSettings((prev) => {
      const nextAudience = { ...prev[audience] };
      events.forEach((ev) => {
        nextAudience[ev.key] = { email: enabled, push: enabled };
      });
      return { ...prev, [audience]: nextAudience };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
      const res = await axios.put(`${getApiUrl()}/admin/settings/notifications`, settings, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.data?.success) {
        setSettings(res.data.data);
        showToast?.('Notification preferences saved successfully', 'success');
      }
    } catch (err) {
      showToast?.(err.response?.data?.message || 'Failed to save notification settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const renderSection = (audience, title, subtitle, Icon, iconClass, events) => (
    <div className="rounded-xl border border-slate-200 bg-slate-50/50 overflow-hidden">
      <div className="px-4 py-3 bg-white border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${iconClass}`}>
            <Icon className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-900">{title}</h4>
            <p className="text-[11px] text-slate-500">{subtitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setAllForAudience(audience, events, true)}
            className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
          >
            Enable All
          </button>
          <button
            type="button"
            onClick={() => setAllForAudience(audience, events, false)}
            className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-200 cursor-pointer"
          >
            Disable All
          </button>
        </div>
      </div>

      <div className="divide-y divide-slate-200/70">
        {events.map((ev) => {
          const entry = settings?.[audience]?.[ev.key] || { email: true, push: true };
          return (
            <div
              key={ev.key}
              className="px-4 py-2.5 flex items-center justify-between gap-3 bg-white hover:bg-slate-50/70 transition-colors"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 truncate">{ev.label}</p>
                <p className="text-[11px] text-slate-500 truncate">{ev.desc}</p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={entry.email !== false}
                    onChange={() => toggle(audience, ev.key, 'email')}
                    className="w-3.5 h-3.5 rounded text-blue-600 cursor-pointer"
                  />
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  <span className="hidden sm:inline">Email</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={entry.push !== false}
                    onChange={() => toggle(audience, ev.key, 'push')}
                    className="w-3.5 h-3.5 rounded text-blue-600 cursor-pointer"
                  />
                  <Smartphone className="w-3.5 h-3.5 text-slate-400" />
                  <span className="hidden sm:inline">Push</span>
                </label>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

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
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-gray-900">Notification Controls (Admin &amp; Customer)</h3>
            <p className="text-xs text-gray-500">
              Turn Email and Push notifications on or off individually for admins and customers.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 self-start sm:self-auto"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          {saving ? 'Saving...' : 'Save Preferences'}
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {renderSection(
          'admin',
          'Admin Notifications',
          'Alerts delivered to admin email and admin browser push',
          Shield,
          'bg-blue-50 text-blue-600',
          ADMIN_EVENTS
        )}
        {renderSection(
          'customer',
          'Customer Notifications',
          'Emails and browser push delivered to travelers',
          Users,
          'bg-emerald-50 text-emerald-600',
          CUSTOMER_EVENTS
        )}
      </div>
    </div>
  );
};

export default NotificationSettings;
