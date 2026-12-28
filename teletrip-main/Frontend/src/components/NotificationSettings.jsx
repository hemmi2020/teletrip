import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Bell, Mail, Smartphone, Shield, Users, Save, Loader2, Search } from 'lucide-react';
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
  const [eventQuery, setEventQuery] = useState('');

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

  const normalizedEventQuery = eventQuery.trim().toLowerCase();

  const renderSwitch = (checked, onToggle, label) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
        checked ? 'bg-blue-600' : 'bg-slate-300'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );

  const renderSection = (audience, title, subtitle, Icon, iconClass, events) => {
    const emailOnCount = events.filter((ev) => settings?.[audience]?.[ev.key]?.email !== false).length;
    const pushOnCount = events.filter((ev) => settings?.[audience]?.[ev.key]?.push !== false).length;
    const filteredEvents = normalizedEventQuery
      ? events.filter(
          (ev) =>
            ev.label.toLowerCase().includes(normalizedEventQuery) ||
            ev.desc.toLowerCase().includes(normalizedEventQuery)
        )
      : events;

    return (
      <div className="rounded-xl border border-slate-200/90 bg-slate-50/40 overflow-hidden">
        <div className="px-4 py-3.5 bg-white border-b border-slate-200 flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${iconClass}`}>
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-slate-900">{title}</h4>
                <p className="text-[11px] text-slate-500">{subtitle}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setAllForAudience(audience, events, true)}
                className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer transition-colors transition-transform active:scale-[0.96]"
              >
                Enable All
              </button>
              <button
                type="button"
                onClick={() => setAllForAudience(audience, events, false)}
                className="px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-slate-100 text-slate-600 border border-slate-200 hover:bg-slate-200 cursor-pointer transition-colors transition-transform active:scale-[0.96]"
              >
                Disable All
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500 tabular-nums">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 font-semibold text-slate-700">
              <Mail className="w-3 h-3 text-slate-500" />
              Email {emailOnCount}/{events.length}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 font-semibold text-slate-700">
              <Smartphone className="w-3 h-3 text-slate-500" />
              Push {pushOnCount}/{events.length}
            </span>
          </div>
        </div>

        <div className="divide-y divide-slate-200/70">
          {filteredEvents.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-slate-400 bg-white">
              No matching events for &ldquo;{eventQuery}&rdquo;.
            </div>
          ) : (
            filteredEvents.map((ev) => {
              const entry = settings?.[audience]?.[ev.key] || { email: true, push: true };
              const emailOn = entry.email !== false;
              const pushOn = entry.push !== false;
              return (
                <div
                  key={ev.key}
                  className="px-4 py-3 flex items-start sm:items-center justify-between gap-4 bg-white hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-900">{ev.label}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-snug text-pretty">{ev.desc}</p>
                  </div>
                  <div className="flex items-center gap-3.5 shrink-0 pt-0.5 sm:pt-0">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 select-none">
                      {renderSwitch(emailOn, () => toggle(audience, ev.key, 'email'), `${title} - ${ev.label} Email`)}
                      <span className="hidden sm:inline-flex items-center gap-1 text-slate-500">
                        <Mail className="w-3.5 h-3.5" />
                        Email
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 select-none">
                      {renderSwitch(pushOn, () => toggle(audience, ev.key, 'push'), `${title} - ${ev.label} Push`)}
                      <span className="hidden sm:inline-flex items-center gap-1 text-slate-500">
                        <Smartphone className="w-3.5 h-3.5" />
                        Push
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-12 flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 tracking-tight text-balance">Notification Controls (Admin &amp; Customer)</h3>
            <p className="text-xs text-slate-500 mt-0.5 text-pretty">
              Turn Email and Push notifications on or off individually for admins and customers.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 self-start sm:self-auto shrink-0 transition-colors transition-transform active:scale-[0.96]"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          {saving ? 'Saving...' : 'Save Preferences'}
        </button>
      </div>

      {/* Filter toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-xs">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={eventQuery}
            onChange={(e) => setEventQuery(e.target.value)}
            placeholder="Search events..."
            aria-label="Search notification events"
            className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 focus:bg-white transition-colors"
          />
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-500 sm:hidden">
          <span className="inline-flex items-center gap-1"><Mail className="w-3.5 h-3.5" /> 1st toggle: Email</span>
          <span className="inline-flex items-center gap-1"><Smartphone className="w-3.5 h-3.5" /> 2nd toggle: Push</span>
        </div>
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
