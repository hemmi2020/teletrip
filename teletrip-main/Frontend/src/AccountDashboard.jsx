import React, { useState, useContext, useEffect, useCallback, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import PushOptInBanner from './components/PushOptInBanner';
import EmailOtpVerificationCard from './components/EmailOtpVerificationCard';
import SavedTravelersCard from './components/SavedTravelersCard';
import {
  isPushSupported,
  getCurrentPushSubscription,
  subscribeToPush,
  unsubscribeFromPush,
  getPushPreferences,
  updateMarketingOptIn,
} from './utils/pushNotifications';
import {
  Activity,
  User,
  Package,
  CreditCard,
  Sliders,
  LifeBuoy,
  Shield,
  Mail,
  Phone,
  Calendar,
  MapPin,
  Home,
  Edit,
  Save,
  X,
  Eye,
  Download,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  TrendingUp,
  DollarSign,
  Hotel,
  RefreshCw,
  Plus,
  Trash2,
  Bell,
  MessageSquare,
  Camera,
  Loader2,
  Building2,
  Menu,
  ChevronRight,
  Lock,
  Globe,
  FileText,
  Send,
  ShieldCheck,
  Sparkles,
  Compass,
  Car,
  LogOut,
  ExternalLink,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Copy,
  Check,
} from 'lucide-react';
import { getBookingSummary } from './lib/bookingDisplay';
import { UserDataContext, AuthModal } from './components/CartSystem';
import Header from './components/Header';
import BookingVoucher from './components/BookingVoucher';
import NotificationBell from './components/NotificationBell';
import logo from './images/Telitrip-Logo.png';
import { DashboardAPIService, handleApiError, formatCurrency } from './services/dashboardApi';
import WebSocketService from './services/websocket.service';
import { formatFullDate, formatFullDateTime } from './utils/dateFormat';
import { getApiUrl } from './utils/apiConfig';

const safeFormatDate = (d) => {
  if (!d) return 'N/A';
  const res = formatFullDate(d);
  return res || String(d);
};

const LoadingSpinner = ({ text = '' }) => (
  <div className="flex flex-col justify-center items-center py-10 px-4">
    <Loader2 className="w-6 h-6 animate-spin text-blue-600 mb-2" />
    {text && <p className="text-xs sm:text-sm text-slate-500">{text}</p>}
  </div>
);

const ToastBanner = ({ type, message, onClose }) => {
  if (!message) return null;
  const isError = type === 'error';
  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={`fixed top-20 right-4 left-4 sm:left-auto sm:max-w-md z-[120] rounded-xl border p-3.5 shadow-lg flex items-start justify-between gap-3 ${
        isError
          ? 'bg-red-50 border-red-200 text-red-900'
          : 'bg-emerald-50 border-emerald-200 text-emerald-900'
      }`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        {isError ? (
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
        ) : (
          <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        )}
        <p className="text-xs sm:text-sm font-medium break-words">{message}</p>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss notification"
        className="text-slate-400 hover:text-slate-700 shrink-0 cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};

const ToggleSwitch = ({ checked, onChange, disabled, label, description, icon: Icon }) => (
  <div className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
    <div className="flex items-start gap-3 min-w-0">
      {Icon && (
        <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
          <Icon className="w-4 h-4" />
        </div>
      )}
      <div className="min-w-0">
        <h4 className="text-sm font-semibold text-slate-900">{label}</h4>
        {description && <p className="text-xs text-slate-500 mt-0.5">{description}</p>}
      </div>
    </div>
    <label className="relative inline-flex items-center cursor-pointer shrink-0">
      <input
        type="checkbox"
        className="sr-only peer"
        checked={Boolean(checked)}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-blue-300 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600 peer-disabled:opacity-50" />
    </label>
  </div>
);

const STATUS_BADGE_MAP = {
  completed: { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle, label: 'Completed' },
  confirmed: { cls: 'bg-blue-50 text-blue-700 border-blue-200', icon: CheckCircle, label: 'Confirmed' },
  pending: { cls: 'bg-amber-50 text-amber-800 border-amber-200', icon: Clock, label: 'Pending' },
  cancelled: { cls: 'bg-red-50 text-red-700 border-red-200', icon: XCircle, label: 'Cancelled' },
  failed: { cls: 'bg-red-50 text-red-700 border-red-200', icon: XCircle, label: 'Failed' },
  refunded: { cls: 'bg-slate-100 text-slate-700 border-slate-200', icon: RefreshCw, label: 'Refunded' },
  open: { cls: 'bg-blue-50 text-blue-700 border-blue-200', icon: Clock, label: 'Open' },
  in_progress: { cls: 'bg-amber-50 text-amber-800 border-amber-200', icon: Clock, label: 'In Progress' },
  resolved: { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle, label: 'Resolved' },
  closed: { cls: 'bg-slate-100 text-slate-600 border-slate-200', icon: CheckCircle, label: 'Closed' },
};

const StatusBadge = ({ status }) => {
  const key = String(status || 'pending').toLowerCase();
  const cfg = STATUS_BADGE_MAP[key] || STATUS_BADGE_MAP.pending;
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cfg.cls}`}>
      <Icon className="w-3 h-3" />
      <span>{cfg.label}</span>
    </span>
  );
};

// Backend already aggregates totalSpent & averageBookingValue in PKR
const DashboardStats = ({ stats, loading }) => {
  if (loading) return <LoadingSpinner text="Loading statistics..." />;

  const kpis = [
    {
      title: 'Total Bookings',
      value: stats?.bookings?.total || 0,
      sub: `${stats?.bookings?.pending || 0} pending`,
      icon: Package,
      iconCls: 'bg-blue-50 text-blue-600 border-blue-100',
    },
    {
      title: 'Active Bookings',
      value: stats?.bookings?.active || 0,
      sub: 'Confirmed stays & trips',
      icon: CheckCircle,
      iconCls: 'bg-emerald-50 text-emerald-600 border-emerald-100',
    },
    {
      title: 'Total Spent',
      value: formatCurrency(Math.round(stats?.financial?.totalSpent || 0)),
      sub: 'Excluding cancelled',
      icon: DollarSign,
      iconCls: 'bg-indigo-50 text-indigo-600 border-indigo-100',
    },
    {
      title: 'Avg. Booking Value',
      value: formatCurrency(Math.round(stats?.financial?.averageBookingValue || 0)),
      sub: 'Per reservation',
      icon: TrendingUp,
      iconCls: 'bg-amber-50 text-amber-600 border-amber-100',
    },
  ];

  return (
    <div className="grid grid-cols-1 xs:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      {kpis.map((item) => {
        const Icon = item.icon;
        return (
          <div
            key={item.title}
            className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)] flex items-start justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{item.title}</p>
              <p className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-1 tabular-nums truncate">
                {item.value}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">{item.sub}</p>
            </div>
            <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${item.iconCls}`}>
              <Icon className="w-5 h-5" />
            </div>
          </div>
        );
      })}
    </div>
  );
};

const ProfileForm = ({ profile, onSave, onCancel, loading }) => {
  const [formData, setFormData] = useState({
    firstName: profile.fullname?.firstname || profile.firstName || '',
    lastName: profile.fullname?.lastname || profile.lastName || '',
    email: profile.email || '',
    phone: profile.phone || '',
    dateOfBirth: profile.dateOfBirth ? String(profile.dateOfBirth).split('T')[0] : '',
    gender: profile.gender || '',
    nationality: profile.nationality || '',
    address: {
      street: profile.address?.street || '',
      city: profile.address?.city || '',
      state: profile.address?.state || '',
      zipCode: profile.address?.postalCode || profile.address?.zipCode || '',
      country: profile.address?.country || 'PK',
    },
    emergencyContact: {
      name: profile.emergencyContact?.name || '',
      relationship: profile.emergencyContact?.relationship || '',
      phone: profile.emergencyContact?.phone || '',
      email: profile.emergencyContact?.email || '',
    },
  });

  const [validationErrors, setValidationErrors] = useState({});

  const handleInputChange = (field, value) => {
    if (field.includes('.')) {
      const [parent, child] = field.split('.');
      setFormData((prev) => ({
        ...prev,
        [parent]: { ...prev[parent], [child]: value },
      }));
    } else {
      setFormData((prev) => ({ ...prev, [field]: value }));
    }

    if (validationErrors[field]) {
      setValidationErrors((prev) => ({ ...prev, [field]: undefined }));
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const errors = {};
    if (!formData.firstName?.trim()) errors.firstName = 'First name is required';
    if (!formData.lastName?.trim()) errors.lastName = 'Last name is required';
    if (!formData.email?.trim()) {
      errors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
      errors.email = 'Please enter a valid email address';
    }
    if (formData.phone && formData.phone.trim() && !/^\+?[\d\s\-()]{7,20}$/.test(formData.phone.trim())) {
      errors.phone = 'Please enter a valid phone number (7–20 digits)';
    }
    if (
      formData.emergencyContact.email &&
      formData.emergencyContact.email.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.emergencyContact.email.trim())
    ) {
      errors['emergencyContact.email'] = 'Please enter a valid emergency contact email';
    }

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return;
    }

    setValidationErrors({});
    onSave(formData);
  };

  const inputCls = (err) =>
    `w-full px-3 py-2 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 ${
      err ? 'border-red-300' : 'border-slate-300'
    }`;

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">First Name *</label>
          <input
            type="text"
            value={formData.firstName}
            onChange={(e) => handleInputChange('firstName', e.target.value)}
            className={inputCls(validationErrors.firstName)}
          />
          {validationErrors.firstName && <p className="text-red-600 text-xs mt-1">{validationErrors.firstName}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Last Name *</label>
          <input
            type="text"
            value={formData.lastName}
            onChange={(e) => handleInputChange('lastName', e.target.value)}
            className={inputCls(validationErrors.lastName)}
          />
          {validationErrors.lastName && <p className="text-red-600 text-xs mt-1">{validationErrors.lastName}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address *</label>
          <input
            type="email"
            value={formData.email}
            onChange={(e) => handleInputChange('email', e.target.value)}
            className={inputCls(validationErrors.email)}
          />
          {validationErrors.email && <p className="text-red-600 text-xs mt-1">{validationErrors.email}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Mobile Phone</label>
          <input
            type="tel"
            value={formData.phone}
            onChange={(e) => handleInputChange('phone', e.target.value)}
            placeholder="+92 300 1234567"
            className={inputCls(validationErrors.phone)}
          />
          {validationErrors.phone && <p className="text-red-600 text-xs mt-1">{validationErrors.phone}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Date of Birth</label>
          <input
            type="date"
            value={formData.dateOfBirth}
            onChange={(e) => handleInputChange('dateOfBirth', e.target.value)}
            className={inputCls(false)}
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Gender</label>
          <select
            value={formData.gender}
            onChange={(e) => handleInputChange('gender', e.target.value)}
            className={inputCls(false)}
          >
            <option value="">Select Gender</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="other">Other</option>
            <option value="prefer_not_to_say">Prefer not to say</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">Nationality</label>
          <input
            type="text"
            value={formData.nationality}
            onChange={(e) => handleInputChange('nationality', e.target.value)}
            className={inputCls(false)}
            placeholder="e.g., Pakistani, Emirati, British"
          />
        </div>
      </div>

      {/* Saved Checkout Address */}
      <div className="pt-5 border-t border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900">Saved Checkout &amp; Billing Address</h4>
            <p className="text-xs text-slate-500">Automatically pre-filled whenever you check out.</p>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
            <Sparkles className="w-3 h-3" /> Auto-fills Checkout
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Street Address</label>
            <input
              type="text"
              value={formData.address.street}
              onChange={(e) => handleInputChange('address.street', e.target.value)}
              placeholder="House / Street / Sector"
              className={inputCls(false)}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">City</label>
            <input
              type="text"
              value={formData.address.city}
              onChange={(e) => handleInputChange('address.city', e.target.value)}
              placeholder="e.g., Karachi, Lahore, Islamabad"
              className={inputCls(false)}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">State / Province Code</label>
            <input
              type="text"
              value={formData.address.state}
              onChange={(e) => handleInputChange('address.state', e.target.value)}
              placeholder="e.g., SD, PB, KP"
              className={inputCls(false)}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">ZIP / Postal Code</label>
            <input
              type="text"
              value={formData.address.zipCode}
              onChange={(e) => handleInputChange('address.zipCode', e.target.value)}
              className={inputCls(false)}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Country Code</label>
            <input
              type="text"
              value={formData.address.country}
              onChange={(e) => handleInputChange('address.country', e.target.value)}
              placeholder="PK"
              className={inputCls(false)}
            />
          </div>
        </div>
      </div>

      {/* Emergency Contact */}
      <div className="pt-5 border-t border-slate-200">
        <h4 className="text-sm font-bold text-slate-900 mb-3">Emergency Contact</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Contact Name</label>
            <input
              type="text"
              value={formData.emergencyContact.name}
              onChange={(e) => handleInputChange('emergencyContact.name', e.target.value)}
              className={inputCls(false)}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Relationship</label>
            <input
              type="text"
              value={formData.emergencyContact.relationship}
              onChange={(e) => handleInputChange('emergencyContact.relationship', e.target.value)}
              placeholder="e.g., Spouse, Parent, Sibling"
              className={inputCls(false)}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Phone</label>
            <input
              type="tel"
              value={formData.emergencyContact.phone}
              onChange={(e) => handleInputChange('emergencyContact.phone', e.target.value)}
              className={inputCls(false)}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email</label>
            <input
              type="email"
              value={formData.emergencyContact.email}
              onChange={(e) => handleInputChange('emergencyContact.email', e.target.value)}
              className={inputCls(validationErrors['emergencyContact.email'])}
            />
            {validationErrors['emergencyContact.email'] && (
              <p className="text-red-600 text-xs mt-1">{validationErrors['emergencyContact.email']}</p>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-3 pt-2">
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white text-sm font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{loading ? 'Saving...' : 'Save Changes'}</span>
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={loading}
          className="inline-flex items-center gap-2 px-5 py-2.5 border border-slate-300 text-slate-700 text-sm font-semibold rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
        >
          <X className="w-4 h-4" />
          <span>Cancel</span>
        </button>
      </div>
    </form>
  );
};

const BookingCard = ({ booking, onCancelRequest, onPayNow, onVoucher, onOpenSupport, toPKR }) => {
  const bookingCurrency = (
    booking.currencyConversion?.originalCurrency ||
    booking.currencyConversion?.fromCurrency ||
    booking.hotelBooking?.currency ||
    booking.pricing?.currency ||
    booking.backup?.hotelbedsBookingData?.booking?.hotel?.currency ||
    booking.backup?.hotelbedsBookingData?.booking?.currency ||
    booking.currency ||
    'AED'
  ).toUpperCase();

  const convertPKR = (amt, cur) => {
    if (
      booking.currencyConversion?.totalPKR &&
      (!amt || amt === (booking.pricing?.totalAmount || booking.totalAmount))
    ) {
      return formatCurrency(Math.round(booking.currencyConversion.totalPKR));
    }
    return toPKR ? toPKR(amt, cur || bookingCurrency) : formatCurrency(amt);
  };

  const [activityName, setActivityName] = useState(null);
  const [showDetails, setShowDetails] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);

  const handleCopyRef = () => {
    const refText = booking.bookingReference || booking._id;
    if (!refText) return;
    navigator.clipboard?.writeText(String(refText)).catch(() => {});
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 1800);
  };

  useEffect(() => {
    if (booking.bookingReference?.startsWith('A')) {
      fetch(`${getApiUrl()}/bookings/reference/${booking.bookingReference}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      })
        .then((res) => res.json())
        .then((data) => {
          const name = data?.data?.backup?.originalBookingData?.activities?.[0]?.name;
          if (name) setActivityName(name);
        })
        .catch(() => {});
    }
  }, [booking.bookingReference]);

  const isPaidBooking =
    booking.payment?.status === 'completed' ||
    booking.paymentStatus === 'paid' ||
    booking.paymentStatus === 'completed' ||
    ((booking.status === 'confirmed' || booking.status === 'completed') &&
      booking.payment?.status !== 'pending' &&
      booking.paymentStatus !== 'unpaid' &&
      booking.paymentStatus !== 'pending');
  const isUnpaidLocked = !isPaidBooking && !['cancelled', 'refunded', 'expired'].includes(booking.status);

  const canCancel = (booking.status === 'confirmed' || booking.status === 'pending') && booking.status !== 'cancelled';
  const primaryRoom = booking.hotelBooking?.rooms?.[0];
  const isNonRefundableBooking = primaryRoom?.rateClass === 'NRF' || booking.rateClass === 'NRF';
  const cancellationPolicies = primaryRoom?.cancellationPolicies || [];
  const hasRefundPolicy = !isNonRefundableBooking && cancellationPolicies.length > 0;

  const sortedPolicies = [...cancellationPolicies].sort((a, b) => new Date(a.from) - new Date(b.from));
  const earliestPolicy = sortedPolicies[0];
  const now = new Date();
  const customerDeadlineRaw =
    booking.customerCancellationDeadline ||
    (!isNonRefundableBooking && earliestPolicy?.from) ||
    null;
  const customerDeadlineMs = customerDeadlineRaw ? new Date(customerDeadlineRaw).getTime() : NaN;
  const isBeforeDeadline =
    !isNonRefundableBooking &&
    booking.isFreeCancellation !== false &&
    Number.isFinite(customerDeadlineMs) &&
    now.getTime() < customerDeadlineMs;
  const freeCancellation = isBeforeDeadline ? { from: customerDeadlineRaw } : null;
  const refundAmount = isBeforeDeadline ? (booking.pricing?.totalAmount || booking.totalAmount || 0) : 0;
  const canSelfCancel = canCancel && (!isPaidBooking || Boolean(freeCancellation));

  const summary = getBookingSummary(booking);
  const isHotelBooking = summary.type === 'hotel';
  const isActivityBooking = summary.type === 'activity';
  const isTransferBooking = summary.type === 'transfer';

  const nightsCount = (() => {
    if (!isHotelBooking) return null;
    if (booking.hotelBooking?.nights) return booking.hotelBooking.nights;
    const ci = booking.checkInDate || booking.hotelBooking?.checkIn;
    const co = booking.checkOutDate || booking.hotelBooking?.checkOut;
    if (!ci || !co) return null;
    const diff = Math.round((new Date(co) - new Date(ci)) / (1000 * 60 * 60 * 24));
    return diff > 0 ? diff : null;
  })();

  const paymentPill = isPaidBooking
    ? { label: 'Paid', cls: 'bg-emerald-50 text-[#1F6A5B] border-emerald-200/80' }
    : booking.status === 'refunded'
    ? { label: 'Refunded', cls: 'bg-slate-100 text-slate-700 border-slate-200' }
    : booking.status === 'cancelled' || booking.status === 'expired'
    ? { label: 'Unpaid', cls: 'bg-slate-100 text-slate-500 border-slate-200' }
    : { label: 'Payment Due', cls: 'bg-amber-50 text-[#9C621E] border-amber-200/80' };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)] hover:border-slate-300/90 transition-colors">
      <div className="p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 mb-4">
          <div className="flex items-start gap-3 sm:gap-4 min-w-0">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl overflow-hidden bg-slate-100 border border-slate-200/80 shrink-0">
              {!isUnpaidLocked && isHotelBooking && (booking.hotelId?.images?.[0] || booking.hotelBooking?.images?.[0]) ? (
                <img
                  src={booking.hotelId?.images?.[0] || booking.hotelBooking.images[0]}
                  alt={summary.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  {isActivityBooking ? (
                    <Compass className="w-5 h-5 text-purple-600" />
                  ) : isTransferBooking ? (
                    <Car className="w-5 h-5 text-cyan-600" />
                  ) : (
                    <Hotel className="w-5 h-5 text-slate-400" />
                  )}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                  {isUnpaidLocked
                    ? 'Reserved Booking (Payment Pending)'
                    : isActivityBooking
                      ? (activityName || summary.title)
                      : summary.title}
                </h3>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                  isActivityBooking
                    ? 'bg-purple-50 text-purple-700 border-purple-200'
                    : isTransferBooking
                    ? 'bg-cyan-50 text-cyan-700 border-cyan-200'
                    : 'bg-blue-50 text-blue-700 border-blue-200/80'
                }`}>
                  {summary.typeLabel || 'Hotel'}
                </span>
                {nightsCount && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200/80 tabular-nums">
                    {nightsCount} night{nightsCount > 1 ? 's' : ''}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-500 flex items-center gap-1 mt-0.5 truncate">
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {isUnpaidLocked
                    ? 'Booking details & voucher unlock after payment'
                    : (summary.location || summary.subtitle || 'Location')}
                </span>
              </p>
              <div className="flex items-center gap-2 flex-wrap mt-1.5">
                <button
                  type="button"
                  onClick={handleCopyRef}
                  title="Copy booking reference"
                  className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 px-2 py-0.5 rounded-md cursor-pointer transition-colors"
                >
                  <span>Ref: {booking.bookingReference}</span>
                  {copiedRef ? (
                    <Check className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <Copy className="w-3 h-3 text-slate-400" />
                  )}
                </button>
                {booking.createdAt && (
                  <span className="text-[11px] text-slate-400">
                    Booked {safeFormatDate(booking.createdAt)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 flex-wrap justify-end">
              <StatusBadge status={booking.status} />
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${paymentPill.cls}`}>
                {paymentPill.label}
              </span>
            </div>
            <p className="text-base sm:text-lg font-extrabold text-slate-900 tabular-nums">
              {convertPKR(booking.totalAmount || booking.pricing?.totalAmount)}
            </p>
          </div>
        </div>

        {booking.status === 'cancelled' && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-4 text-xs text-red-800 space-y-0.5">
            <p className="font-semibold">Booking Cancelled</p>
            {booking.cancellationReason && <p>Reason: {booking.cancellationReason}</p>}
            {booking.cancelledAt && <p>Cancelled on: {safeFormatDate(booking.cancelledAt)}</p>}
            {booking.refundAmount > 0 && <p className="text-emerald-700 font-semibold">Refund: {convertPKR(booking.refundAmount)}</p>}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 text-xs sm:text-sm bg-slate-50 rounded-lg p-3 border border-slate-100">
          {isActivityBooking ? (
            <>
              <div>
                <p className="text-slate-500 text-xs">Date</p>
                <p className="font-semibold text-slate-900">{safeFormatDate(summary.startDate)}</p>
              </div>
              <div>
                <p className="text-slate-500 text-xs">Package</p>
                <p className="font-semibold text-slate-900 truncate">{summary.subtitle}</p>
              </div>
              <div>
                <p className="text-slate-500 text-xs">Travelers</p>
                <p className="font-semibold text-slate-900">{summary.unitLabel}</p>
              </div>
              <div>
                <p className="text-slate-500 text-xs">Type</p>
                <p className="font-semibold text-purple-700">Activity</p>
              </div>
            </>
          ) : isTransferBooking ? (
            <>
              <div>
                <p className="text-slate-500 text-xs">Pickup Date</p>
                <p className="font-semibold text-slate-900">{safeFormatDate(summary.startDate)}</p>
              </div>
              <div>
                <p className="text-slate-500 text-xs">Route</p>
                <p className="font-semibold text-slate-900 truncate">{summary.location || 'Transfer'}</p>
              </div>
              <div>
                <p className="text-slate-500 text-xs">Passengers</p>
                <p className="font-semibold text-slate-900">{summary.unitLabel}</p>
              </div>
              <div>
                <p className="text-slate-500 text-xs">Vehicle</p>
                <p className="font-semibold text-slate-900 truncate">{summary.title}</p>
              </div>
            </>
          ) : (
            <>
              <div>
                <p className="text-slate-500 text-xs">Check-in</p>
                <p className="font-semibold text-slate-900">{safeFormatDate(booking.checkInDate || booking.hotelBooking?.checkIn)}</p>
              </div>
              <div>
                <p className="text-slate-500 text-xs">Check-out</p>
                <p className="font-semibold text-slate-900">{safeFormatDate(booking.checkOutDate || booking.hotelBooking?.checkOut)}</p>
              </div>
              {!isUnpaidLocked && (
                <>
                  <div>
                    <p className="text-slate-500 text-xs">Travelers</p>
                    <p className="font-semibold text-slate-900">
                      {(() => {
                        const rooms = booking.hotelBooking?.rooms || [];
                        const totalAdults =
                          rooms.reduce((sum, r) => sum + (r.adults || 0), 0) ||
                          booking.guestInfo?.totalGuests?.adults ||
                          booking.guests ||
                          1;
                        const totalChildren =
                          rooms.reduce((sum, r) => sum + (r.children || 0), 0) ||
                          booking.guestInfo?.totalGuests?.children ||
                          0;
                        return `${totalAdults} Adult${totalAdults !== 1 ? 's' : ''}${
                          totalChildren > 0 ? `, ${totalChildren} Child${totalChildren !== 1 ? 'ren' : ''}` : ''
                        }`;
                      })()}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500 text-xs">Rooms</p>
                    <p className="font-semibold text-slate-900">
                      {booking.hotelBooking?.rooms?.length || 1} Room{(booking.hotelBooking?.rooms?.length || 1) > 1 ? 's' : ''}
                    </p>
                  </div>
                </>
              )}
            </>
          )}
        </div>

        {isUnpaidLocked ? (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3.5 mb-4 text-xs text-amber-900">
            <strong className="block mb-0.5">Payment Required</strong>
            Your booking has been reserved. Complete payment to unlock full booking details and download your Telitrip voucher.
          </div>
        ) : (
          <>
            {booking.hotelBooking?.rooms?.length > 0 && (
              <div className="mb-4 space-y-1.5">
                {booking.hotelBooking.rooms.map((room, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs sm:text-sm bg-slate-50 rounded-lg px-3 py-2 border border-slate-100"
                  >
                    <span className="text-slate-800 font-semibold">
                      {booking.hotelBooking.rooms.length > 1 ? `Room ${idx + 1}: ` : ''}
                      {room.roomName || 'Standard Room'}
                    </span>
                    <span className="text-slate-500 text-xs">
                      {room.adults || 0} Adult{(room.adults || 0) !== 1 ? 's' : ''}
                      {room.children > 0 ? `, ${room.children} Child${room.children !== 1 ? 'ren' : ''}` : ''} ·{' '}
                      {room.boardName || 'Room Only'}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {booking.guestInfo?.primaryGuest && (
              <div className="bg-slate-50 rounded-lg p-3.5 mb-4 border border-slate-100">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" /> Primary Traveler
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs sm:text-sm">
                  <div className="truncate">
                    <span className="text-slate-500">Name:</span>{' '}
                    <span className="font-medium text-slate-900">
                      {booking.guestInfo.primaryGuest.firstName} {booking.guestInfo.primaryGuest.lastName}
                    </span>
                  </div>
                  <div className="truncate">
                    <span className="text-slate-500">Email:</span>{' '}
                    <span className="font-medium text-slate-900">{booking.guestInfo.primaryGuest.email}</span>
                  </div>
                  {booking.guestInfo.primaryGuest.phone && (
                    <div className="truncate">
                      <span className="text-slate-500">Phone:</span>{' '}
                      <span className="font-medium text-slate-900">{booking.guestInfo.primaryGuest.phone}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {freeCancellation ? (
              <div className="border rounded-lg p-3 mb-4 bg-emerald-50 border-emerald-200">
                <p className="text-xs flex items-center text-emerald-800 font-medium">
                  <CheckCircle className="w-3.5 h-3.5 mr-1.5 shrink-0 text-emerald-600" />
                  <span>
                    Free cancellation until {formatFullDateTime(freeCancellation.from)}
                    {refundAmount > 0 && ` • Full refund: ${convertPKR(refundAmount)}`}
                    {' '}(Non-Refundable thereafter)
                  </span>
                </p>
              </div>
            ) : (
              <div className="border rounded-lg p-3 mb-4 bg-red-50 border-red-200">
                <p className="text-xs flex items-center justify-between flex-wrap gap-2 text-red-800 font-semibold">
                  <span className="flex items-center">
                    <XCircle className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                    <span>Non-Refundable Booking</span>
                  </span>
                  <Link to="/contact" className="underline text-[11px] font-bold text-red-900">
                    Need help? Contact Support
                  </Link>
                </p>
              </div>
            )}
          </>
        )}

        {/* Auto-cancel deadline for unpaid bookings (never expose raw supplier deadline) */}
        {isUnpaidLocked && booking.autoCancelAt && (
          <div className="mb-3 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 space-y-1">
            {(() => {
              const msLeft = new Date(booking.autoCancelAt).getTime() - Date.now();
              const isExpired = msLeft <= 0;
              const days = Math.floor(msLeft / (1000 * 60 * 60 * 24));
              const hours = Math.floor((msLeft % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
              const mins = Math.floor((msLeft % (1000 * 60 * 60)) / (1000 * 60));
              const countdownText = isExpired
                ? 'Deadline passed'
                : days > 0
                  ? `${days}d ${hours}h left to pay`
                  : `${hours}h ${mins}m left to pay`;
              return (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <Clock className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    <span>
                      Payment &amp; free-cancellation deadline:{' '}
                      {formatFullDateTime(booking.autoCancelAt)}
                    </span>
                  </p>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${isExpired ? 'bg-red-200 text-red-900' : 'bg-red-600 text-white'}`}>
                    {countdownText}
                  </span>
                </div>
              );
            })()}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2.5">
          {!isUnpaidLocked ? (
            <button
              type="button"
              onClick={() => setShowDetails(!showDetails)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 font-medium cursor-pointer"
            >
              <Eye className="w-4 h-4" />
              <span>{showDetails ? 'Hide Details' : 'View Details'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled
              title="Complete payment to unlock full details, voucher, and other options"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm text-slate-400 border border-slate-200 bg-slate-50 rounded-lg font-medium cursor-not-allowed opacity-70"
            >
              <Eye className="w-4 h-4" />
              <span>Details Locked</span>
            </button>
          )}
          {isPaidBooking && onVoucher ? (
            <button
              type="button"
              onClick={() => onVoucher(booking)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm text-blue-700 border border-blue-300 bg-blue-50/50 rounded-lg hover:bg-blue-50 font-semibold cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Voucher</span>
            </button>
          ) : isUnpaidLocked ? (
            <button
              type="button"
              disabled
              title="Voucher is available only after payment is completed"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm text-slate-400 border border-slate-200 bg-slate-50 rounded-lg font-medium cursor-not-allowed opacity-70"
            >
              <Download className="w-4 h-4" />
              <span>Voucher (Paid Only)</span>
            </button>
          ) : null}
          {isUnpaidLocked && (
            <button
              type="button"
              onClick={() => onPayNow(booking)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-semibold cursor-pointer shadow-sm"
            >
              <DollarSign className="w-4 h-4" />
              <span>Pay Now</span>
            </button>
          )}
          {canSelfCancel && (
            <button
              type="button"
              onClick={() => onCancelRequest(booking)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm border rounded-lg font-medium cursor-pointer text-rose-600 border-rose-200 hover:bg-rose-50"
            >
              <XCircle className="w-4 h-4" />
              <span>
                {!isPaidBooking ? 'Cancel Reservation' : 'Cancel & Full Refund'}
              </span>
            </button>
          )}
          {onOpenSupport && (
            <button
              type="button"
              onClick={() => onOpenSupport(booking)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm text-slate-700 border border-slate-200 bg-white hover:bg-slate-50 rounded-lg font-medium cursor-pointer"
            >
              <LifeBuoy className="w-3.5 h-3.5 text-blue-600" />
              <span>Support Ticket</span>
            </button>
          )}
          <a
            href={`https://wa.me/923001234567?text=${encodeURIComponent(`Hi Telitrip Support, I need help with booking ${booking.bookingReference || booking._id} (${booking.hotelBooking?.hotelName || summary.title || 'Booking'}).`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm text-emerald-700 border border-emerald-200 bg-emerald-50/60 hover:bg-emerald-50 rounded-lg font-medium"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>WhatsApp</span>
          </a>
        </div>

        {showDetails && !isUnpaidLocked && (
          <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs sm:text-sm">
            {/* Property / Service & Confirmation */}
            <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/70 space-y-1">
              <h5 className="font-bold text-slate-900 mb-1.5">
                {isActivityBooking
                  ? 'Experience & Confirmation'
                  : isTransferBooking
                  ? 'Transfer & Confirmation'
                  : 'Hotel & Confirmation'}
              </h5>
              <p className="text-slate-800 font-semibold">
                {isActivityBooking
                  ? (activityName || summary.title)
                  : isTransferBooking
                  ? summary.title
                  : (booking.hotelBooking?.hotelName || 'Hotel Booking')}
              </p>
              {(booking.hotelBooking?.hotelAddress?.fullAddress || booking.hotelBooking?.hotelAddress?.city) && (
                <p className="text-slate-600 text-xs">
                  {booking.hotelBooking?.hotelAddress?.fullAddress || [booking.hotelBooking?.hotelAddress?.street, booking.hotelBooking?.hotelAddress?.city, booking.hotelBooking?.hotelAddress?.country].filter(Boolean).join(', ')}
                </p>
              )}
              {booking.hotelBooking?.hotelPhone && (
                <p className="text-slate-600 text-xs">Phone: {booking.hotelBooking.hotelPhone}</p>
              )}
              <p className="text-slate-700 text-xs pt-1">
                Booking Reference:{' '}
                <span className="font-mono font-bold text-slate-900">
                  {booking.hotelBooking?.confirmationNumber ||
                    booking.backup?.hotelbedsBookingData?.booking?.reference ||
                    booking.transferBooking?.reference ||
                    booking.activityBooking?.reference ||
                    booking.bookingReference}
                </span>
              </p>
              {booking.backup?.hotelbedsBookingData?.booking?.hotel?.hotelConfirmationNumber && (
                <p className="text-emerald-700 text-xs font-semibold">
                  Hotel Confirmation (HCN): {booking.backup.hotelbedsBookingData.booking.hotel.hotelConfirmationNumber}
                </p>
              )}
            </div>

            {/* Guest & Stay */}
            <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200/70 space-y-1">
              <h5 className="font-bold text-slate-900 mb-1.5">Guest &amp; Stay Details</h5>
              <p className="text-slate-800 font-semibold">
                {booking.guestInfo?.primaryGuest?.firstName} {booking.guestInfo?.primaryGuest?.lastName}
              </p>
              {booking.guestInfo?.primaryGuest?.email && (
                <p className="text-slate-600 text-xs">{booking.guestInfo.primaryGuest.email}</p>
              )}
              {booking.guestInfo?.primaryGuest?.phone && (
                <p className="text-slate-600 text-xs">{booking.guestInfo.primaryGuest.phone}</p>
              )}
              <p className="text-slate-700 text-xs pt-1">
                {isHotelBooking ? (
                  <>
                    Check-in:{' '}
                    <span className="font-semibold">
                      {safeFormatDate(booking.checkInDate || booking.hotelBooking?.checkIn)}
                    </span>
                    {' • '}Check-out:{' '}
                    <span className="font-semibold">
                      {safeFormatDate(booking.checkOutDate || booking.hotelBooking?.checkOut)}
                    </span>
                  </>
                ) : (
                  <>
                    {isTransferBooking ? 'Pickup Date: ' : 'Experience Date: '}
                    <span className="font-semibold">{safeFormatDate(summary.startDate)}</span>
                  </>
                )}
              </p>
              <p className="text-slate-700 text-xs">
                {isHotelBooking ? (
                  <>
                    Duration: <span className="font-semibold">{booking.hotelBooking?.nights || booking.travelDates?.duration || 1} Night(s)</span>
                  </>
                ) : (
                  <>
                    {isTransferBooking ? 'Route: ' : 'Package: '}
                    <span className="font-semibold">{isTransferBooking ? (summary.location || summary.subtitle) : summary.subtitle}</span>
                  </>
                )}
              </p>
              {booking.hotelBooking?.remark && (
                <p className="text-slate-600 text-xs pt-1 italic">Note: {booking.hotelBooking.remark}</p>
              )}
            </div>

            {/* Rooms */}
            {booking.hotelBooking?.rooms?.map((room, idx) => (
              <div key={idx} className="bg-slate-50 rounded-lg p-3.5 border border-slate-200/70">
                <h5 className="font-bold text-slate-900 mb-1">Room {idx + 1}: {room.roomName}</h5>
                <p className="text-slate-600 text-xs">Board: {room.boardName || 'Room Only'}</p>
                {room.rateClass && (
                  <p className="text-slate-600 text-xs">Rate Type: {room.rateClass === 'NRF' ? 'Non-Refundable' : 'Refundable'}</p>
                )}
                <p className="text-slate-900 font-semibold text-xs mt-1">
                  {room.adults} Adult(s){room.children > 0 && ` • ${room.children} Child(ren)`}
                </p>
                {room.rateComments && (
                  <p className="text-[11px] text-slate-500 mt-1.5 border-t border-slate-200 pt-1.5">{room.rateComments}</p>
                )}
              </div>
            ))}

            {/* Payment & Cancellation */}
            <div className="bg-slate-50 rounded-lg p-3.5 border border-slate-200/70 space-y-1">
              <h5 className="font-bold text-slate-900 mb-1.5">Payment &amp; Policy</h5>
              <p className="text-slate-700 text-xs">
                Method: <span className="font-semibold">{booking.payment?.method === 'pay_on_site' ? 'Pay on Site' : 'Online Payment (Card / HBL)'}</span>
              </p>
              <p className="text-slate-700 text-xs">
                Payment Status:{' '}
                <span className="font-semibold text-emerald-700">
                  {isPaidBooking ? 'Paid' : booking.status === 'pending' ? 'Awaiting Payment' : booking.status}
                </span>
              </p>
              <p className="text-slate-700 text-xs">
                Total Paid: <span className="font-bold text-slate-900">{convertPKR(booking.pricing?.totalAmount || booking.totalAmount || 0)}</span>
              </p>
              {freeCancellation ? (
                <p className="text-slate-600 text-xs pt-1">
                  Free cancellation until:{' '}
                  <span className="font-semibold text-emerald-700">{formatFullDateTime(freeCancellation.from)}</span>
                </p>
              ) : (
                <p className="text-red-700 text-xs pt-1 font-semibold">
                  Cancellation Policy: Non-Refundable
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const AccountDashboard = () => {
  const navigate = useNavigate();
  const { user, setUser } = useContext(UserDataContext);

  const [activeTab, setActiveTab] = useState('overview');
  const [avatarError, setAvatarError] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingTypeFilter, setBookingTypeFilter] = useState('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Live data states
  const [dashboardStats, setDashboardStats] = useState({});
  const [travelInsights, setTravelInsights] = useState(null);
  const [profile, setProfile] = useState({});
  const [bookings, setBookings] = useState({ docs: [], totalDocs: 0, totalPages: 1 });
  const [payments, setPayments] = useState({ docs: [], totalDocs: 0, totalPages: 1 });
  const [pendingPayments, setPendingPayments] = useState([]);
  const [preferences, setPreferences] = useState({});
  const [pushState, setPushState] = useState({ subscribed: false, marketingOptIn: true, updating: false });
  const [notifications, setNotifications] = useState([]);
  const [supportTickets, setSupportTickets] = useState({ docs: [], totalDocs: 0, totalPages: 1 });
  const [pkrRate, setPkrRate] = useState(null);

  // Forms & UI modals
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [ticketForm, setTicketForm] = useState({
    subject: '',
    category: 'booking',
    priority: 'medium',
    bookingId: '',
    description: '',
  });
  const [submittingTicket, setSubmittingTicket] = useState(false);
  const [selectedSupportTicket, setSelectedSupportTicket] = useState(null);
  const [loadingTicketThread, setLoadingTicketThread] = useState(false);
  const [ticketReplyText, setTicketReplyText] = useState('');
  const [sendingTicketReply, setSendingTicketReply] = useState(false);
  const [updatingTicketStatus, setUpdatingTicketStatus] = useState(false);
  const [supportLive, setSupportLive] = useState(false);
  const selectedTicketIdRef = useRef(null);

  useEffect(() => {
    selectedTicketIdRef.current = selectedSupportTicket?._id ? String(selectedSupportTicket._id) : null;
  }, [selectedSupportTicket?._id]);

  // Resource-controlled real-time Support socket: connects ONLY while on the Support tab, pauses when tab hidden > 30s
  useEffect(() => {
    if (activeTab !== 'support') {
      setSupportLive(false);
      return;
    }

    const token = localStorage.getItem('token');
    if (!token) return;

    let hiddenTimer = null;
    let pausedByVisibility = false;

    WebSocketService.connect(token);
    setSupportLive(WebSocketService.isConnected());

    const onConnect = () => setSupportLive(true);
    const onDisconnect = () => setSupportLive(false);

    const onTicketCreated = (payload) => {
      const incoming = payload?.ticket;
      if (!incoming?._id) return;
      setSupportTickets((prev) => {
        const docs = Array.isArray(prev?.docs) ? prev.docs : [];
        if (docs.some((t) => String(t._id) === String(incoming._id))) return prev;
        return {
          ...prev,
          docs: [incoming, ...docs],
          totalDocs: (prev?.totalDocs || 0) + 1
        };
      });
    };

    const onTicketUpdated = (payload) => {
      const ticketId = String(payload?.ticketId || payload?.ticket?._id || '');
      if (!ticketId) return;

      setSupportTickets((prev) => {
        const docs = Array.isArray(prev?.docs) ? prev.docs : [];
        const exists = docs.some((t) => String(t._id) === ticketId);
        if (!exists) return prev;
        return {
          ...prev,
          docs: docs.map((t) => {
            if (String(t._id) !== ticketId) return t;
            if (payload?.ticket) {
              return {
                ...t,
                ...payload.ticket,
                bookingId:
                  (payload.ticket.bookingId && typeof payload.ticket.bookingId === 'object')
                    ? payload.ticket.bookingId
                    : (t.bookingId || payload.ticket.bookingId)
              };
            }
            return {
              ...t,
              ...(payload.status ? { status: payload.status } : {}),
              ...(payload.priority ? { priority: payload.priority } : {}),
              ...(payload.updatedAt ? { updatedAt: payload.updatedAt } : {})
            };
          })
        };
      });

      if (selectedTicketIdRef.current === ticketId) {
        setSelectedSupportTicket((prev) => {
          if (!prev || String(prev._id) !== ticketId) return prev;
          if (payload?.ticket) {
            return {
              ...prev,
              ...payload.ticket,
              bookingId:
                (payload.ticket.bookingId && typeof payload.ticket.bookingId === 'object')
                  ? payload.ticket.bookingId
                  : (prev.bookingId || payload.ticket.bookingId)
            };
          }
          return {
            ...prev,
            ...(payload.status ? { status: payload.status } : {}),
            ...(payload.priority ? { priority: payload.priority } : {}),
            ...(payload.updatedAt ? { updatedAt: payload.updatedAt } : {})
          };
        });
      }
    };

    WebSocketService.on('connect', onConnect);
    WebSocketService.on('disconnect', onDisconnect);
    WebSocketService.on('support:ticket_created', onTicketCreated);
    WebSocketService.on('support:ticket_updated', onTicketUpdated);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenTimer = setTimeout(() => {
          pausedByVisibility = true;
          setSupportLive(false);
          WebSocketService.disconnect(false);
        }, 30000);
      } else {
        if (hiddenTimer) {
          clearTimeout(hiddenTimer);
          hiddenTimer = null;
        }
        if (pausedByVisibility) {
          pausedByVisibility = false;
          WebSocketService.connect(token);
          const openId = selectedTicketIdRef.current;
          if (openId) {
            DashboardAPIService.getSupportTicketDetails(openId)
              .then((res) => {
                if (res?.success && res.data && selectedTicketIdRef.current === openId) {
                  setSelectedSupportTicket(res.data);
                }
              })
              .catch(() => {});
          }
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (hiddenTimer) clearTimeout(hiddenTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      WebSocketService.disconnect(true);
      setSupportLive(false);
    };
  }, [activeTab]);

  // Gentle 20s fallback poll ONLY when WebSocket is disconnected while a ticket thread is open & visible
  useEffect(() => {
    if (activeTab !== 'support' || !selectedSupportTicket?._id || supportLive) return;
    const openId = String(selectedSupportTicket._id);

    const interval = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      DashboardAPIService.getSupportTicketDetails(openId)
        .then((res) => {
          if (res?.success && res.data && selectedTicketIdRef.current === openId) {
            setSelectedSupportTicket(res.data);
          }
        })
        .catch(() => {});
    }, 20000);

    return () => clearInterval(interval);
  }, [activeTab, selectedSupportTicket?._id, supportLive]);

  const openSupportTicketThread = async (ticket) => {
    setSelectedSupportTicket(ticket);
    setTicketReplyText('');
    setLoadingTicketThread(true);
    try {
      const res = await DashboardAPIService.getSupportTicketDetails(ticket._id);
      if (res.success && res.data) {
        setSelectedSupportTicket(res.data);
      }
    } finally {
      setLoadingTicketThread(false);
    }
  };

  const handleReplyToSupportTicket = async (e) => {
    e.preventDefault();
    if (!selectedSupportTicket?._id || !ticketReplyText.trim()) return;
    setSendingTicketReply(true);
    try {
      const res = await DashboardAPIService.replyToSupportTicket(selectedSupportTicket._id, ticketReplyText.trim());
      if (res.success && res.data) {
        setSelectedSupportTicket(res.data);
        setTicketReplyText('');
        showToastSuccess('Reply sent to Telitrip Support.');
        loadTabData('support');
      } else {
        setError(res.error || 'Failed to send reply');
      }
    } finally {
      setSendingTicketReply(false);
    }
  };

  const handleToggleSupportTicketStatus = async (nextStatus) => {
    if (!selectedSupportTicket?._id) return;
    setUpdatingTicketStatus(true);
    try {
      const res = await DashboardAPIService.updateSupportTicketStatus(selectedSupportTicket._id, nextStatus);
      if (res.success) {
        setSelectedSupportTicket((prev) => (prev ? { ...prev, status: nextStatus } : prev));
        showToastSuccess(nextStatus === 'closed' ? 'Ticket closed.' : 'Ticket reopened.');
        loadTabData('support');
      } else {
        setError(res.error || 'Failed to update ticket status');
      }
    } finally {
      setUpdatingTicketStatus(false);
    }
  };

  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');

  const [bookingFilters, setBookingFilters] = useState({
    page: 1,
    limit: 10,
    status: '',
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });
  const [paymentFilters, setPaymentFilters] = useState({
    page: 1,
    limit: 10,
    status: '',
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });

  const [receiptPayment, setReceiptPayment] = useState(null);
  const [voucherBooking, setVoucherBooking] = useState(null);

  const showToastSuccess = useCallback((msg) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(''), 3500);
  }, []);

  const syncStoredUser = useCallback(
    (profileData) => {
      if (!profileData) return;
      try {
        localStorage.setItem('userData', JSON.stringify(profileData));
      } catch {
        // ignore storage errors
      }
      if (typeof setUser === 'function') {
        setUser(profileData);
      }
    },
    [setUser]
  );

  const makeApiCall = useCallback(
    async (apiCall, successMessage = '') => {
      setLoading(true);
      setError('');
      try {
        const result = await apiCall();
        if (result.success) {
          if (successMessage) showToastSuccess(successMessage);
          return result.data;
        }
        throw new Error(result.error);
      } catch (err) {
        const msg = handleApiError(err);
        setError(msg);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [showToastSuccess]
  );

  useEffect(() => {
    if (!user?.email) return;
    fetch(`${getApiUrl()}/currency/rate`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success) {
          const r = data.data;
          setPkrRate({
            rates: r.rates || { AED: 75.39, EUR: 309.84, USD: 276.69 },
            rate: r.rates?.AED || r.exchangeRate || 75.39,
            commission: r.commissionPercentage || 0,
            txFee: r.serviceChargePercentage ?? r.transactionFeePercentage ?? 1,
          });
        }
      })
      .catch(() => {});
  }, [user]);

  const toPKR = useCallback(
    (amount, currency = 'AED') => {
      if (!amount) return formatCurrency(0);
      const cur = (currency || 'AED').toUpperCase();
      if (cur === 'PKR') return formatCurrency(Math.round(amount));
      const rate =
        pkrRate?.rates?.[cur] ||
        (cur === 'AED' ? 75.39 : cur === 'EUR' ? 309.84 : cur === 'USD' ? 276.69 : pkrRate?.rate || 75.39);
      const comm = pkrRate?.commission || 0;
      const fee = pkrRate?.txFee || 1;
      const base = amount * (1 + comm / 100) * rate;
      return formatCurrency(Math.round(base + (base * fee) / 100));
    },
    [pkrRate]
  );

  const loadTabData = useCallback(
    async (tab, customFilters = null) => {
      try {
        switch (tab) {
          case 'overview': {
            const [overviewRes, profileRes, insightsRes] = await Promise.all([
              DashboardAPIService.getDashboardOverview(),
              DashboardAPIService.getProfile(),
              DashboardAPIService.getTravelInsights(new Date().getFullYear()),
            ]);
            if (overviewRes.success) setDashboardStats(overviewRes.data || {});
            else setError(overviewRes.error || 'Failed to load dashboard overview');
            if (profileRes.success && profileRes.data) {
              setProfile(profileRes.data);
              syncStoredUser(profileRes.data);
            }
            if (insightsRes.success) setTravelInsights(insightsRes.data || null);
            break;
          }
          case 'profile': {
            const profileRes = await makeApiCall(() => DashboardAPIService.getProfile());
            setProfile(profileRes || {});
            syncStoredUser(profileRes);
            break;
          }
          case 'bookings': {
            const res = await makeApiCall(() => DashboardAPIService.getBookings(customFilters || bookingFilters));
            setBookings(res || { docs: [], totalDocs: 0, totalPages: 1 });
            break;
          }
          case 'payments': {
            const [payRes, pendingRes] = await Promise.all([
              makeApiCall(() => DashboardAPIService.getPaymentHistory(customFilters || paymentFilters)),
              DashboardAPIService.getPendingPayments().catch(() => ({ success: false, data: {} })),
            ]);
            setPayments(payRes || { docs: [], totalDocs: 0, totalPages: 1 });
            setPendingPayments(pendingRes?.data?.payments || pendingRes?.data?.docs || []);
            break;
          }
          case 'preferences': {
            const [prefRes, notifRes] = await Promise.all([
              makeApiCall(() => DashboardAPIService.getPreferences()),
              DashboardAPIService.getNotifications({ page: 1, limit: 20 }),
            ]);
            setPreferences(prefRes || {});
            setNotifications(notifRes?.data?.docs || []);
            if (isPushSupported()) {
              Promise.all([
                getCurrentPushSubscription().catch(() => null),
                getPushPreferences(localStorage.getItem('token')).catch(() => ({ marketingOptIn: true })),
              ]).then(([sub, pushPrefs]) => {
                setPushState((prev) => ({
                  ...prev,
                  subscribed: Boolean(sub),
                  marketingOptIn: pushPrefs?.marketingOptIn !== false,
                }));
              });
            }
            break;
          }
          case 'support': {
            const [ticketsRes, bookingsRes] = await Promise.all([
              makeApiCall(() => DashboardAPIService.getMySupportTickets({ page: 1, limit: 20 })),
              DashboardAPIService.getBookings({ page: 1, limit: 20 }),
            ]);
            setSupportTickets(ticketsRes || { docs: [], totalDocs: 0, totalPages: 1 });
            if (bookingsRes.success && bookingsRes.data) {
              setBookings(bookingsRes.data);
            }
            break;
          }
          case 'security': {
            const [profileRes, prefRes] = await Promise.all([
              makeApiCall(() => DashboardAPIService.getProfile()),
              DashboardAPIService.getPreferences(),
            ]);
            setProfile(profileRes || {});
            if (prefRes.success && prefRes.data) setPreferences(prefRes.data);
            break;
          }
          default:
            break;
        }
      } catch {
        // Error already displayed via makeApiCall
      }
    },
    [bookingFilters, paymentFilters, makeApiCall, syncStoredUser]
  );

  useEffect(() => {
    if (user?.email) {
      loadTabData(activeTab);
    }
  }, [activeTab, user?.email]);

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    setMobileMenuOpen(false);
    setError('');
  };

  const handleUpdateProfile = async (profileData) => {
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const response = await DashboardAPIService.updateProfile(profileData);
      if (response.success) {
        const updated = response.data || {};
        setProfile(updated);
        syncStoredUser(updated);
        setIsEditingProfile(false);
        showToastSuccess('Profile and saved checkout details updated.');
      } else {
        setError(response.error || 'Failed to update profile');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Failed to update profile');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdatePassword = async (e) => {
    e.preventDefault();
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setError("New passwords don't match");
      return;
    }
    if (passwordForm.newPassword.length < 6) {
      setError('Password must be at least 6 characters long');
      return;
    }
    try {
      const msg =
        profile.googleId && !profile.hasPassword
          ? 'Password set successfully!'
          : 'Password changed successfully!';
      await makeApiCall(
        () =>
          DashboardAPIService.updatePassword({
            currentPassword: passwordForm.currentPassword,
            newPassword: passwordForm.newPassword,
          }),
        msg
      );
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      loadTabData('security');
    } catch {
      // handled in makeApiCall
    }
  };

  const handleFileUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('File size must be less than 5MB');
      return;
    }
    if (!file.type.startsWith('image/')) {
      setError('Please select an image file');
      return;
    }
    try {
      const res = await makeApiCall(
        () => DashboardAPIService.uploadProfilePicture(file),
        'Profile picture updated!'
      );
      if (res?.profilePicture) {
        const nextProfile = { ...profile, profilePicture: res.profilePicture };
        setProfile(nextProfile);
        syncStoredUser(nextProfile);
      }
    } catch {
      // handled
    }
  };

  const handlePreferencePatch = async (patchPayload, successMsg = 'Preferences saved') => {
    setSavingPreferences(true);
    setError('');
    try {
      const res = await DashboardAPIService.updatePreferences(patchPayload);
      if (res.success) {
        setPreferences(res.data || {});
        showToastSuccess(successMsg);
      } else {
        setError(res.error || 'Failed to update preferences');
      }
    } catch (err) {
      setError(err.message || 'Failed to update preferences');
    } finally {
      setSavingPreferences(false);
    }
  };

  const handleMarkNotificationRead = async (notificationId) => {
    const res = await DashboardAPIService.markNotificationAsRead(notificationId);
    if (res.success) {
      setNotifications((prev) =>
        prev.map((n) => (n._id === notificationId ? { ...n, isRead: true, read: true } : n))
      );
    } else {
      setError(res.error || 'Failed to mark notification as read');
    }
  };

  const handleMarkAllRead = async () => {
    const res = await DashboardAPIService.markAllNotificationsAsRead();
    if (res.success) {
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true, read: true })));
      showToastSuccess('All notifications marked as read');
    } else {
      setError(res.error || 'Failed to update notifications');
    }
  };

  const confirmCancelBooking = async () => {
    if (!cancelTarget?._id) return;
    setLoading(true);
    setError('');
    try {
      const result = await DashboardAPIService.cancelBooking(
        cancelTarget._id,
        cancelReason.trim() || 'User requested cancellation'
      );
      if (result.success) {
        setCancelTarget(null);
        setCancelReason('');
        showToastSuccess('Booking cancelled successfully.');
        await loadTabData('bookings');
      } else {
        setError(result.error || 'Failed to cancel booking');
      }
    } finally {
      setLoading(false);
    }
  };

  const handlePayNow = (booking) => {
    const targetId = booking?._id || booking?.bookingId || booking?.bookingReference;
    if (!targetId) {
      setError('Unable to locate booking ID for payment.');
      return;
    }
    navigate(`/checkout?bookingId=${encodeURIComponent(targetId)}`);
  };

  const handleCreateTicket = async (e) => {
    e.preventDefault();
    if (ticketForm.subject.trim().length < 5) {
      setError('Ticket subject must be at least 5 characters');
      return;
    }
    if (ticketForm.description.trim().length < 10) {
      setError('Description must be at least 10 characters');
      return;
    }
    setSubmittingTicket(true);
    setError('');
    try {
      const payload = {
        subject: ticketForm.subject.trim(),
        category: ticketForm.category,
        priority: ticketForm.priority,
        description: ticketForm.description.trim(),
        ...(ticketForm.bookingId ? { bookingId: ticketForm.bookingId } : {}),
      };
      const res = await DashboardAPIService.createSupportTicket(payload);
      if (res.success) {
        setTicketForm({ subject: '', category: 'booking', priority: 'medium', bookingId: '', description: '' });
        showToastSuccess('Support ticket submitted. Our team will respond shortly.');
        loadTabData('support');
      } else {
        setError(res.error || 'Failed to submit support ticket');
      }
    } finally {
      setSubmittingTicket(false);
    }
  };

  const confirmDeleteAccount = async (e) => {
    e.preventDefault();
    const needsPassword = !profile.googleId || profile.hasPassword;
    if (needsPassword && !deletePassword) {
      setError('Please enter your password to confirm account deletion.');
      return;
    }
    try {
      await makeApiCall(
        () => DashboardAPIService.deleteAccount(deletePassword),
        'Account deactivated. Logging out...'
      );
      setShowDeleteModal(false);
      setTimeout(() => {
        localStorage.removeItem('token');
        localStorage.removeItem('userData');
        if (typeof setUser === 'function') setUser(null);
        navigate('/home');
      }, 1500);
    } catch {
      // error displayed via makeApiCall
    }
  };

  if (!user || !user.email) {
    return (
      <div className="min-h-screen bg-slate-50">
        <Header />
        <AuthModal
          isOpen={true}
          onClose={() => navigate('/home')}
          onAuthSuccess={() => window.location.reload()}
          defaultTab="login"
          returnUrl="/account"
        />
      </div>
    );
  }

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('userData');
    if (typeof setUser === 'function') setUser(null);
    navigate('/home');
  };

  const handleOpenSupportForBooking = (booking) => {
    const ref = booking?.bookingReference || '';
    const title = booking?.hotelBooking?.hotelName || getBookingSummary(booking)?.title || 'Booking';
    setTicketForm((prev) => ({
      ...prev,
      category: 'booking',
      bookingId: booking?._id || '',
      subject: ref ? `Assistance with booking ${ref} (${title})` : prev.subject,
    }));
    setSelectedSupportTicket(null);
    handleTabChange('support');
  };

  const navGroups = [
    {
      label: 'MY TRAVEL',
      items: [
        { id: 'overview', label: 'Overview', description: 'Your upcoming stays, trip summary, and account activity', icon: Activity },
        { id: 'bookings', label: 'My Bookings', description: 'Manage reservations, complete pending payments, and download vouchers', icon: Package },
        { id: 'payments', label: 'Payments & Receipts', description: 'View payment history, pending office settlements, and printable receipts', icon: CreditCard },
      ],
    },
    {
      label: 'ACCOUNT & SUPPORT',
      items: [
        { id: 'profile', label: 'Profile & Checkout Info', description: 'Personal details, saved travelers, and checkout auto-fill address', icon: User },
        { id: 'preferences', label: 'Preferences & Alerts', description: 'Currency, push notifications, and email communication settings', icon: Sliders },
        { id: 'support', label: 'Support & Help', description: 'Live 2-way support desk linked directly to your bookings', icon: LifeBuoy },
        { id: 'security', label: 'Security & Privacy', description: 'Email verification, password management, and data export', icon: Shield },
      ],
    },
  ];
  const navItems = navGroups.flatMap((g) => g.items);
  const activeNavItem = navItems.find((item) => item.id === activeTab) || navItems[0];

  const displayFirstName = profile?.fullname?.firstname || profile?.firstName || user?.fullname?.firstname || '';
  const displayLastName = profile?.fullname?.lastname || profile?.lastName || user?.fullname?.lastname || '';
  const displayName = `${displayFirstName} ${displayLastName}`.trim() || user?.email || 'Traveler';
  const avatarLetter = displayName.charAt(0).toUpperCase();

  const checkoutMissingFields = [
    !profile?.phone && 'Phone',
    !profile?.address?.street && 'Street Address',
    !profile?.address?.city && 'City',
  ].filter(Boolean);

  const unreadNotifCount = notifications.filter((n) => !(n.isRead ?? n.read)).length;

  return (
    <div className="min-h-screen bg-slate-50/70 flex flex-col">
      <ToastBanner type="success" message={success} onClose={() => setSuccess('')} />
      <ToastBanner type="error" message={error} onClose={() => setError('')} />

      {/* Admin-CMS-Matched Sticky Top Header */}
      <header className="bg-white/95 backdrop-blur-md border-b border-slate-200/80 sticky top-0 z-40 h-16">
        <div className="h-full px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle dashboard menu"
              className="lg:hidden w-9 h-9 rounded-full border border-slate-200/90 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-700 shrink-0 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden lg:flex w-9 h-9 rounded-full border border-slate-200/90 bg-white hover:bg-slate-50 items-center justify-center text-slate-600 shrink-0 cursor-pointer transition"
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>

            <Link to="/home" className="flex items-center gap-2.5 shrink-0">
              <img src={logo} alt="Telitrip" className="h-7 sm:h-8 w-auto object-contain" />
            </Link>

            <span className="h-5 w-px bg-slate-200 hidden sm:inline-block shrink-0" />

            <div className="hidden sm:flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200/70 shrink-0">
                <User className="w-3 h-3 text-blue-600" />
                Account
              </span>
              <span className="text-sm font-semibold text-slate-900 truncate">{activeNavItem?.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <Link
              to="/home"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200/90 transition"
            >
              <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
              <span>Explore Site</span>
            </Link>

            <button
              type="button"
              onClick={() => navigate('/home')}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 sm:py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-full transition-colors cursor-pointer shadow-2xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">New Booking</span>
            </button>

            <button
              type="button"
              onClick={() => loadTabData(activeTab)}
              aria-label="Refresh dashboard data"
              title="Refresh data"
              className="w-9 h-9 rounded-full border border-slate-200/90 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-600 transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-600' : ''}`} />
            </button>

            <NotificationBell
              notifications={(Array.isArray(notifications) ? notifications : []).map((n) => ({
                ...n,
                id: n._id || n.id,
                read: Boolean(n.isRead ?? n.read),
                timestamp: n.createdAt || n.timestamp,
                message: n.message || n.body || '',
              }))}
              onMarkAsRead={handleMarkNotificationRead}
              onClearAll={handleMarkAllRead}
              onNotificationClick={(n) => {
                const t = String(n.type || '').toLowerCase();
                if (t.includes('booking') || t.includes('cancel') || t.includes('hcn') || n.data?.bookingId) {
                  handleTabChange('bookings');
                } else if (t.includes('payment') || t.includes('refund')) {
                  handleTabChange('payments');
                } else if (t.includes('support') || t.includes('ticket')) {
                  handleTabChange('support');
                } else {
                  handleTabChange('preferences');
                }
              }}
              footerAction={{
                label: 'Notification Preferences',
                onClick: () => handleTabChange('preferences'),
              }}
            />

            <div className="hidden sm:flex items-center gap-2 pl-1 pr-3 py-1 rounded-full bg-[#0f172a] text-white">
              <div className="relative">
                <div className="w-7 h-7 rounded-full bg-blue-600 flex items-center justify-center text-xs font-bold text-white overflow-hidden">
                  {profile?.profilePicture && !avatarError ? (
                    <img
                      src={profile.profilePicture}
                      alt=""
                      onError={() => setAvatarError(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>{avatarLetter}</span>
                  )}
                </div>
                <label
                  title="Upload profile picture"
                  className="absolute -bottom-1 -right-1 bg-white text-slate-700 rounded-full p-0.5 cursor-pointer hover:bg-blue-50 border border-slate-200 shadow-2xs"
                >
                  <Camera className="w-2.5 h-2.5" />
                  <input type="file" className="hidden" accept="image/*" onChange={handleFileUpload} />
                </label>
              </div>
              <span className="text-xs font-semibold tracking-wide max-w-[110px] truncate uppercase">
                {displayFirstName || displayName}
              </span>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Logout"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-full text-xs font-semibold text-slate-700 bg-white border border-slate-200/90 hover:border-red-200 hover:bg-red-50 hover:text-[#B3453D] transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      <div className="flex relative flex-1">
        {/* Mobile Drawer Backdrop */}
        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-40 lg:hidden"
            aria-hidden="true"
          />
        )}

        {/* Grouped Collapsible Navigation Sidebar (Admin CMS Pattern) */}
        <aside
          className={`${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          } ${
            sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-64'
          } fixed lg:sticky top-0 lg:top-16 left-0 h-screen lg:h-[calc(100vh-4rem)] w-72 bg-white border-r border-slate-200/80 z-50 lg:z-30 transition-all duration-200 ease-out flex flex-col shrink-0`}
        >
          {/* Mobile Drawer Header */}
          <div className="flex lg:hidden items-center justify-between px-4 h-16 border-b border-slate-100 shrink-0">
            <div className="flex items-center gap-2">
              <img src={logo} alt="Telitrip" className="h-7 w-auto object-contain" />
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">
                Account
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
              className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto p-3 space-y-5">
            {navGroups.map((group) => (
              <div key={group.label}>
                {!sidebarCollapsed && (
                  <p className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {group.label}
                  </p>
                )}
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={sidebarCollapsed ? item.label : undefined}
                        onClick={() => handleTabChange(item.id)}
                        className={`w-full flex items-center ${
                          sidebarCollapsed ? 'lg:justify-center px-2' : 'justify-between px-3'
                        } gap-2.5 py-2.5 rounded-xl text-xs sm:text-[13px] font-semibold transition-all cursor-pointer select-none ${
                          isActive
                            ? 'bg-blue-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                          {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                        </span>
                        {!sidebarCollapsed && item.id === 'preferences' && unreadNotifCount > 0 && (
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-bold rounded-full ${
                              isActive ? 'bg-white/20 text-white' : 'bg-blue-600 text-white'
                            }`}
                          >
                            {unreadNotifCount}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {/* Compact Member Footer Card */}
          {!sidebarCollapsed && (
            <div className="p-3 border-t border-slate-100 shrink-0">
              <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
                <p className="text-xs font-bold text-slate-900 truncate">{displayName}</p>
                <p className="text-[11px] text-slate-500 truncate">{user?.email || profile?.email}</p>
                <button
                  type="button"
                  onClick={() => handleTabChange('security')}
                  className={`mt-2 inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-full border cursor-pointer transition-colors ${
                    profile?.isEmailVerified
                      ? 'bg-emerald-50 text-[#1F6A5B] border-emerald-200/80'
                      : 'bg-amber-50 text-[#9C621E] border-amber-200/80 hover:bg-amber-100'
                  }`}
                >
                  {profile?.isEmailVerified ? '✓ Email Verified' : 'Verify Email →'}
                </button>
              </div>
            </div>
          )}
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 w-full max-w-none">
          <PushOptInBanner
            token={localStorage.getItem('token')}
            role="customer"
            onSubscribed={() => {
              setPushState((prev) => ({ ...prev, subscribed: true, marketingOptIn: true }));
              showToastSuccess('Browser push alerts enabled on this device.');
            }}
          />

          {/* Admin-CMS-Style Page Header Strip */}
          <div className="mb-5 sm:mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                <span>My Account</span>
                <span>/</span>
                <span className="text-blue-600">{activeNavItem?.label}</span>
              </div>
              <h1 className="text-2xl sm:text-[1.75rem] font-bold text-slate-900 tracking-tight leading-tight">
                {activeTab === 'overview' ? `Welcome back, ${displayFirstName || displayName}` : activeNavItem?.label}
              </h1>
              {activeNavItem?.description && (
                <p className="text-xs sm:text-sm text-slate-500 mt-1">{activeNavItem.description}</p>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              {(() => {
                const unpaidCount = dashboardStats?.pendingPayOnSite?.count || 0;
                const payOnSiteBlocked = profile?.bookingRestrictions?.payOnSiteAllowed === false;
                const unpaidLimit = profile?.bookingRestrictions?.maxUnpaidBookings ?? 2;
                if (payOnSiteBlocked) {
                  return (
                    <button
                      type="button"
                      onClick={() => handleTabChange('bookings')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold cursor-pointer hover:bg-rose-100"
                    >
                      Pay-on-Site Restricted
                    </button>
                  );
                }
                if (unpaidCount > 0) {
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setBookingFilters((prev) => ({ ...prev, status: 'pending', page: 1 }));
                        handleTabChange('bookings');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-50 text-[#9C621E] border border-amber-200 text-xs font-semibold cursor-pointer hover:bg-amber-100"
                    >
                      Unpaid: {unpaidCount}/{unpaidLimit}
                    </button>
                  );
                }
                return null;
              })()}
              <button
                type="button"
                onClick={() => loadTabData(activeTab)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200/90 shadow-2xs transition cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${loading ? 'animate-spin text-blue-600' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* OVERVIEW TAB */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* Checkout Auto-Fill Readiness Banner */}
                {checkoutMissingFields.length > 0 && (
                  <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <Sparkles className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">Save Your Details for Faster Checkout</h3>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Add your {checkoutMissingFields.join(', ')} in Profile &amp; Checkout Info so booking forms auto-fill automatically.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab('profile');
                        setIsEditingProfile(true);
                      }}
                      className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg shrink-0 cursor-pointer"
                    >
                      Complete Profile
                    </button>
                  </div>
                )}

                {/* Pending Pay-on-Site Alert */}
                {dashboardStats.pendingPayOnSite?.count > 0 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <h3 className="text-sm font-bold text-amber-950">
                          {dashboardStats.pendingPayOnSite.count} Booking
                          {dashboardStats.pendingPayOnSite.count > 1 ? 's' : ''} Awaiting Payment
                        </h3>
                        <p className="text-xs text-amber-800 mt-0.5">
                          Complete payment online or at the Telitrip office to unlock your hotel details and voucher.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setBookingFilters((prev) => ({ ...prev, status: 'pending', page: 1 }));
                        handleTabChange('bookings');
                      }}
                      className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg shrink-0 cursor-pointer"
                    >
                      Review Unpaid
                    </button>
                  </div>
                )}

                {/* Next Upcoming Trip Spotlight Card */}
                {(() => {
                  const nowMs = Date.now();
                  const upcoming = (bookings.docs || [])
                    .filter((b) => {
                      if (['cancelled', 'refunded', 'expired'].includes(b.status)) return false;
                      const ci = b.hotelBooking?.checkIn || b.checkIn;
                      return ci && new Date(ci).getTime() >= nowMs - 24 * 60 * 60 * 1000;
                    })
                    .sort((a, b) => new Date(a.hotelBooking?.checkIn || a.checkIn) - new Date(b.hotelBooking?.checkIn || b.checkIn))[0];
                  if (!upcoming) return null;
                  const ciDate = new Date(upcoming.hotelBooking?.checkIn || upcoming.checkIn);
                  const daysAway = Math.max(0, Math.ceil((ciDate.getTime() - nowMs) / (1000 * 60 * 60 * 24)));
                  const isPaid = upcoming.payment?.status === 'completed' || upcoming.payment?.status === 'paid' || upcoming.paymentStatus === 'paid';
                  return (
                    <div className="bg-gradient-to-r from-[#042770] to-[#1d4ed8] text-white rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full bg-white/20 text-white">
                            Next Upcoming Trip
                          </span>
                          <span className="text-[11px] font-semibold text-blue-100">
                            {daysAway === 0 ? 'Check-in Today' : `In ${daysAway} day${daysAway === 1 ? '' : 's'}`}
                          </span>
                        </div>
                        <h3 className="text-base sm:text-lg font-extrabold truncate">
                          {upcoming.hotelBooking?.hotelName || upcoming.hotelName || 'Hotel Stay'}
                        </h3>
                        <p className="text-xs text-blue-100">
                          Ref: <span className="font-mono font-semibold text-white">{upcoming.bookingReference}</span>
                          {' · '}
                          Check-in {ciDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {!isPaid ? (
                          <button
                            type="button"
                            onClick={() => handlePayNow(upcoming)}
                            className="px-4 py-2 rounded-lg bg-white text-[#042770] hover:bg-blue-50 text-xs font-bold cursor-pointer"
                          >
                            Pay Now
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setVoucherBooking(upcoming)}
                            className="px-4 py-2 rounded-lg bg-white text-[#042770] hover:bg-blue-50 text-xs font-bold cursor-pointer"
                          >
                            View Voucher
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                <DashboardStats stats={dashboardStats} loading={loading} />

                {/* Quick Action Tiles */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('/home')}
                    className="bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-4 text-left transition-colors cursor-pointer"
                  >
                    <Plus className="w-5 h-5 text-blue-600 mb-2" />
                    <div className="text-sm font-bold text-slate-900">Book a Trip</div>
                    <div className="text-xs text-slate-500">Hotels, transfers &amp; activities</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTabChange('bookings')}
                    className="bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-4 text-left transition-colors cursor-pointer"
                  >
                    <Package className="w-5 h-5 text-emerald-600 mb-2" />
                    <div className="text-sm font-bold text-slate-900">My Trips</div>
                    <div className="text-xs text-slate-500">Vouchers &amp; reservations</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTabChange('profile')}
                    className="bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-4 text-left transition-colors cursor-pointer"
                  >
                    <User className="w-5 h-5 text-indigo-600 mb-2" />
                    <div className="text-sm font-bold text-slate-900">Saved Checkout Info</div>
                    <div className="text-xs text-slate-500">Billing address &amp; contacts</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTabChange('support')}
                    className="bg-white border border-slate-200 hover:border-blue-300 rounded-xl p-4 text-left transition-colors cursor-pointer"
                  >
                    <LifeBuoy className="w-5 h-5 text-amber-600 mb-2" />
                    <div className="text-sm font-bold text-slate-900">Support Desk</div>
                    <div className="text-xs text-slate-500">Open tickets &amp; help</div>
                  </button>
                </div>

                {/* Live Travel Insights Strip */}
                {travelInsights?.summary && (travelInsights.summary.totalNights > 0 || travelInsights.topDestinations?.length > 0) && (
                  <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-sm font-bold text-slate-900">
                        {travelInsights.year} Travel Summary
                      </h3>
                      <span className="text-xs text-slate-500">Live account activity</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                      <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                        <p className="text-xs text-slate-500">Total Nights</p>
                        <p className="text-lg font-extrabold text-slate-900 tabular-nums">
                          {travelInsights.summary.totalNights || 0} nights
                        </p>
                      </div>
                      <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                        <p className="text-xs text-slate-500">Avg. Stay Duration</p>
                        <p className="text-lg font-extrabold text-slate-900 tabular-nums">
                          {Math.round((travelInsights.summary.averageStayDuration || 0) * 10) / 10} nights
                        </p>
                      </div>
                      <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                        <p className="text-xs text-slate-500">Top Destinations</p>
                        <p className="text-sm font-semibold text-slate-900 truncate mt-1">
                          {travelInsights.topDestinations?.length > 0
                            ? travelInsights.topDestinations.map((d) => `${d._id} (${d.visits})`).join(', ')
                            : 'No city history yet'}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Recent Bookings & Recent Payments */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-base font-bold text-slate-900">Recent Bookings</h3>
                      <button
                        type="button"
                        onClick={() => handleTabChange('bookings')}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <span>View all</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {dashboardStats.upcoming?.length > 0 ? (
                      <div className="space-y-3">
                        {dashboardStats.upcoming.slice(0, 4).map((booking, index) => {
                          const unpaid =
                            !(
                              booking.payment?.status === 'completed' ||
                              booking.paymentStatus === 'paid' ||
                              booking.paymentStatus === 'completed'
                            ) && !['cancelled', 'refunded', 'expired'].includes(booking.status);
                          return (
                            <div
                              key={booking._id || index}
                              className="flex items-center justify-between gap-3 border-l-4 border-blue-600 pl-3 py-2 bg-slate-50/70 rounded-r-lg pr-3"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900 truncate">
                                  {unpaid
                                    ? 'Reserved Booking (Payment Pending)'
                                    : booking.hotelBooking?.hotelName || booking.hotelId?.name || 'Booking'}
                                </p>
                                <p className="text-xs text-slate-500">
                                  {safeFormatDate(booking.checkInDate || booking.hotelBooking?.checkIn)} –{' '}
                                  {safeFormatDate(booking.checkOutDate || booking.hotelBooking?.checkOut)}
                                </p>
                              </div>
                              <div className="text-right shrink-0 space-y-1">
                                <p className="text-xs sm:text-sm font-bold text-slate-900 tabular-nums">
                                  {formatCurrency(Math.round(booking.pricing?.totalAmount || booking.totalAmount || 0))}
                                </p>
                                <StatusBadge status={booking.status} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-center py-8">
                        <Calendar className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                        <p className="text-xs sm:text-sm text-slate-500">No bookings yet</p>
                      </div>
                    )}
                  </div>

                  <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-base font-bold text-slate-900">Recent Payments</h3>
                      <button
                        type="button"
                        onClick={() => handleTabChange('payments')}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <span>View all</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {dashboardStats.payments?.length > 0 ? (
                      <div className="space-y-3">
                        {dashboardStats.payments.slice(0, 4).map((payment, index) => (
                          <div
                            key={payment._id || index}
                            className="flex items-center justify-between gap-3 p-3 rounded-lg bg-slate-50/70 border border-slate-100"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-slate-900 tabular-nums">
                                {toPKR(payment.amount, payment.currency || payment.currencyConversion?.originalCurrency || 'PKR')}
                              </p>
                              <p className="text-xs text-slate-500">{safeFormatDate(payment.createdAt)}</p>
                            </div>
                            <StatusBadge status={payment.status} />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-8">
                        <CreditCard className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                        <p className="text-xs sm:text-sm text-slate-500">No payments recorded yet</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* BOOKINGS TAB */}
            {activeTab === 'bookings' && (() => {
              const allDocs = bookings.docs || [];
              const visibleDocs = allDocs
                .filter((b) => {
                  const summary = getBookingSummary(b);
                  if (bookingTypeFilter !== 'all' && summary.type !== bookingTypeFilter) return false;
                  if (bookingSearch.trim()) {
                    const q = bookingSearch.toLowerCase();
                    const hay = [
                      b.bookingReference,
                      summary.title,
                      summary.location,
                      summary.subtitle,
                      b.hotelBooking?.hotelName,
                      b.hotelBooking?.confirmationNumber,
                      b.backup?.hotelbedsBookingData?.booking?.hotel?.hotelConfirmationNumber,
                    ]
                      .filter(Boolean)
                      .join(' ')
                      .toLowerCase();
                    if (!hay.includes(q)) return false;
                  }
                  return true;
                })
                .sort((a, b) => {
                  if (bookingFilters.status === 'pending' && a.autoCancelAt && b.autoCancelAt) {
                    return new Date(a.autoCancelAt) - new Date(b.autoCancelAt);
                  }
                  return 0;
                });

              const totalCount = dashboardStats?.bookings?.total ?? bookings.totalDocs ?? allDocs.length;
              const confirmedCount = dashboardStats?.bookings?.active ?? allDocs.filter((b) => b.status === 'confirmed').length;
              const unpaidCount = dashboardStats?.pendingPayOnSite?.count ?? dashboardStats?.bookings?.pending ?? allDocs.filter((b) => b.status === 'pending').length;
              const cancelledCount = dashboardStats?.bookings?.cancelled ?? allDocs.filter((b) => ['cancelled', 'refunded', 'expired'].includes(b.status)).length;

              const bookingKpis = [
                { id: '', label: 'Total Bookings', value: totalCount, icon: Package, accent: 'text-blue-600 bg-blue-50 border-blue-100' },
                { id: 'confirmed', label: 'Confirmed', value: confirmedCount, icon: CheckCircle, accent: 'text-emerald-600 bg-emerald-50 border-emerald-100' },
                { id: 'pending', label: 'Awaiting Payment', value: unpaidCount, icon: Clock, accent: unpaidCount > 0 ? 'text-amber-600 bg-amber-50 border-amber-100' : 'text-slate-500 bg-slate-50 border-slate-100' },
                { id: 'cancelled', label: 'Cancelled', value: cancelledCount, icon: XCircle, accent: 'text-rose-600 bg-rose-50 border-rose-100' },
              ];

              return (
              <div className="space-y-4 sm:space-y-5">
                {/* Admin-CMS-Style Interactive KPI Strip */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {bookingKpis.map((card) => {
                    const Icon = card.icon;
                    const active = (bookingFilters.status || '') === card.id;
                    return (
                      <button
                        key={card.label}
                        type="button"
                        onClick={() => {
                          const next = { ...bookingFilters, status: card.id, page: 1 };
                          setBookingFilters(next);
                          loadTabData('bookings', next);
                        }}
                        className={`text-left bg-white rounded-2xl border p-4 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)] transition-all cursor-pointer flex items-center justify-between gap-3 ${
                          active
                            ? 'ring-2 ring-blue-500/25 border-blue-300'
                            : 'border-slate-200/80 hover:border-slate-300'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider truncate">
                            {card.label}
                          </p>
                          <p className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5 leading-tight">
                            {Number(card.value || 0).toLocaleString()}
                          </p>
                        </div>
                        <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${card.accent}`}>
                          <Icon className="w-5 h-5" />
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Admin-CMS-Style Filter & Search Toolbar */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)] p-3 space-y-3">
                  <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 xl:pb-0" style={{ scrollbarWidth: 'none' }}>
                      {[
                        { id: '', label: 'All Bookings' },
                        { id: 'pending', label: 'Unpaid / Pending' },
                        { id: 'confirmed', label: 'Confirmed' },
                        { id: 'completed', label: 'Completed' },
                        { id: 'cancelled', label: 'Cancelled' },
                      ].map((pill) => {
                        const active = (bookingFilters.status || '') === pill.id;
                        return (
                          <button
                            key={pill.id || 'all'}
                            type="button"
                            onClick={() => {
                              const next = { ...bookingFilters, status: pill.id, page: 1 };
                              setBookingFilters(next);
                              loadTabData('bookings', next);
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                              active
                                ? 'bg-blue-600 text-white shadow-2xs'
                                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                            }`}
                          >
                            {pill.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 sm:w-64">
                        <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={bookingSearch}
                          onChange={(e) => setBookingSearch(e.target.value)}
                          placeholder="Search ref, hotel, city, HCN..."
                          className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-colors"
                        />
                      </div>
                      <div className="flex items-center gap-1 bg-slate-50 p-1 rounded-lg border border-slate-200/80">
                        {[
                          { id: 'all', label: 'All' },
                          { id: 'hotel', label: 'Hotels' },
                          { id: 'transfer', label: 'Transfers' },
                          { id: 'activity', label: 'Activities' },
                        ].map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setBookingTypeFilter(t.id)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                              bookingTypeFilter === t.id
                                ? 'bg-white text-slate-900 shadow-2xs'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {loading && <LoadingSpinner text="Loading bookings..." />}

                {!loading && visibleDocs.length > 0 ? (
                  <div className="space-y-4">
                    {visibleDocs.map((booking) => (
                      <BookingCard
                        key={booking._id}
                        booking={booking}
                        onCancelRequest={(b) => {
                          setCancelTarget(b);
                          setCancelReason('');
                        }}
                        onPayNow={handlePayNow}
                        onVoucher={setVoucherBooking}
                        onOpenSupport={handleOpenSupportForBooking}
                        toPKR={toPKR}
                      />
                    ))}

                    {bookings.totalPages > 1 && (
                      <div className="flex justify-center items-center gap-2 pt-4">
                        <button
                          type="button"
                          onClick={() => {
                            const next = { ...bookingFilters, page: bookingFilters.page - 1 };
                            setBookingFilters(next);
                            loadTabData('bookings', next);
                          }}
                          disabled={bookingFilters.page === 1}
                          className="px-3.5 py-1.5 text-xs font-semibold rounded-full bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                        >
                          Previous
                        </button>
                        <span className="px-3 py-1.5 text-xs font-semibold text-slate-600 tabular-nums">
                          Page {bookingFilters.page} of {bookings.totalPages}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = { ...bookingFilters, page: bookingFilters.page + 1 };
                            setBookingFilters(next);
                            loadTabData('bookings', next);
                          }}
                          disabled={bookingFilters.page >= bookings.totalPages}
                          className="px-3.5 py-1.5 text-xs font-semibold rounded-full bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                        >
                          Next
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  !loading && (
                    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)] p-10 text-center">
                      <Package className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                      <h3 className="text-base font-bold text-slate-900">
                        {bookingSearch || bookingTypeFilter !== 'all' ? 'No matching bookings' : 'No bookings found'}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-500 mt-1 mb-4">
                        {bookingSearch || bookingTypeFilter !== 'all'
                          ? 'Try clearing your search or switching booking type filters.'
                          : 'Start searching hotels, transfers, or activities to plan your next trip.'}
                      </p>
                      {bookingSearch || bookingTypeFilter !== 'all' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setBookingSearch('');
                            setBookingTypeFilter('all');
                          }}
                          className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-full cursor-pointer"
                        >
                          Clear Filters
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => navigate('/home')}
                          className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-full cursor-pointer"
                        >
                          Explore Stays
                        </button>
                      )}
                    </div>
                  )
                )}
              </div>
              );
            })()}

            {/* PAYMENTS TAB */}
            {activeTab === 'payments' && (
              <div className="space-y-6">
                {pendingPayments.length > 0 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2">
                        <Clock className="w-5 h-5 text-amber-600" />
                        <h3 className="text-sm sm:text-base font-bold text-amber-950">Pending Payments (Pay at Office)</h3>
                      </div>
                      <span className="bg-amber-100 text-amber-900 text-xs font-bold px-2.5 py-0.5 rounded-full">
                        {pendingPayments.length} pending
                      </span>
                    </div>
                    <div className="space-y-3">
                      {pendingPayments.map((payment) => (
                        <div
                          key={payment._id}
                          className="bg-white rounded-lg p-4 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2">
                              <Building2 className="w-4 h-4 text-slate-500 shrink-0" />
                              <span className="text-sm font-bold text-slate-900 truncate">
                                Reserved Booking ({payment.bookingId?.bookingReference || payment.paymentId})
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                              <span>
                                Ref: <strong className="font-mono">{payment.bookingId?.bookingReference || 'N/A'}</strong>
                              </span>
                              <span>Payment ID: {payment.paymentId}</span>
                              <span>
                                Amount:{' '}
                                <strong className="text-amber-800">
                                  {toPKR(payment.amount, payment.currency || payment.currencyConversion?.originalCurrency || 'PKR')}
                                </strong>
                              </span>
                            </div>
                          </div>
                          {payment.bookingId?._id && (
                            <button
                              type="button"
                              onClick={() => navigate(`/checkout?bookingId=${encodeURIComponent(payment.bookingId._id)}`)}
                              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg shrink-0 cursor-pointer"
                            >
                              Pay Online Now
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg sm:text-xl font-bold text-slate-900">Payment History</h2>
                    <p className="text-xs text-slate-500">View completed transactions and printable receipts</p>
                  </div>
                  <div className="flex gap-2">
                    <select
                      value={paymentFilters.status}
                      onChange={(e) => {
                        const next = { ...paymentFilters, status: e.target.value, page: 1 };
                        setPaymentFilters(next);
                        loadTabData('payments', next);
                      }}
                      className="flex-1 sm:flex-none px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">All Payments</option>
                      <option value="completed">Completed</option>
                      <option value="pending">Pending</option>
                      <option value="failed">Failed</option>
                      <option value="refunded">Refunded</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => loadTabData('payments', paymentFilters)}
                      disabled={loading}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold text-blue-600 bg-white border border-blue-200 rounded-lg hover:bg-blue-50 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                      <span className="hidden sm:inline">Refresh</span>
                    </button>
                  </div>
                </div>

                {loading && <LoadingSpinner text="Loading payment history..." />}

                {!loading && payments.docs?.length > 0 ? (
                  <>
                    {/* Mobile Cards */}
                    <div className="sm:hidden space-y-3">
                      {payments.docs.map((payment) => (
                        <div key={payment._id} className="bg-white rounded-xl border border-slate-200 p-4 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-mono text-slate-700 truncate">
                              {payment.transactionId || payment._id.slice(-8)}
                            </span>
                            <StatusBadge status={payment.status} />
                          </div>
                          <div className="flex items-center justify-between text-sm">
                            <span className="text-xs text-slate-500">
                              Ref: {payment.bookingId?.bookingReference || 'N/A'}
                            </span>
                            <span className="font-bold text-slate-900 tabular-nums">
                              {toPKR(payment.amount, payment.currency || payment.currencyConversion?.originalCurrency || 'PKR')}
                            </span>
                          </div>
                          <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-500">
                            <span>{safeFormatDate(payment.createdAt)}</span>
                            <button
                              type="button"
                              onClick={() => setReceiptPayment(payment)}
                              className="text-blue-600 font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" /> Receipt
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden sm:block bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
                      <div className="overflow-x-auto">
                        <table className="min-w-full divide-y divide-slate-200">
                          <thead className="bg-slate-50">
                            <tr>
                              <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">Payment ID</th>
                              <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">Booking Ref</th>
                              <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">Date</th>
                              <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">Amount</th>
                              <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">Method</th>
                              <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">Status</th>
                              <th className="px-5 py-3 text-right text-xs font-bold text-slate-500 uppercase">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-sm">
                            {payments.docs.map((payment) => (
                              <tr key={payment._id} className="hover:bg-slate-50/70">
                                <td className="px-5 py-3.5 font-mono text-xs text-slate-800">
                                  {payment.transactionId || payment._id.slice(-8)}
                                </td>
                                <td className="px-5 py-3.5 text-slate-800">
                                  {payment.bookingId?.bookingReference || 'N/A'}
                                </td>
                                <td className="px-5 py-3.5 text-slate-500">{safeFormatDate(payment.createdAt)}</td>
                                <td className="px-5 py-3.5 font-bold text-slate-900 tabular-nums">
                                  {toPKR(payment.amount, payment.currency || payment.currencyConversion?.originalCurrency || 'PKR')}
                                </td>
                                <td className="px-5 py-3.5 text-slate-600 capitalize">
                                  {String(payment.paymentMethod || 'Card').replace(/_/g, ' ')}
                                </td>
                                <td className="px-5 py-3.5">
                                  <StatusBadge status={payment.status} />
                                </td>
                                <td className="px-5 py-3.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => setReceiptPayment(payment)}
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" /> Receipt
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {payments.totalPages > 1 && (
                      <div className="flex items-center justify-between bg-white rounded-xl border border-slate-200 px-4 py-3 text-xs sm:text-sm">
                        <span className="text-slate-600">
                          Page {paymentFilters.page} of {payments.totalPages} ({payments.totalDocs} total)
                        </span>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const next = { ...paymentFilters, page: paymentFilters.page - 1 };
                              setPaymentFilters(next);
                              loadTabData('payments', next);
                            }}
                            disabled={paymentFilters.page === 1}
                            className="px-3 py-1 rounded-lg border border-slate-300 disabled:opacity-50 cursor-pointer"
                          >
                            Previous
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const next = { ...paymentFilters, page: paymentFilters.page + 1 };
                              setPaymentFilters(next);
                              loadTabData('payments', next);
                            }}
                            disabled={paymentFilters.page >= payments.totalPages}
                            className="px-3 py-1 rounded-lg border border-slate-300 disabled:opacity-50 cursor-pointer"
                          >
                            Next
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  !loading && (
                    <div className="bg-white rounded-xl border border-slate-200 p-10 text-center">
                      <CreditCard className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                      <h3 className="text-base font-bold text-slate-900">No payments found</h3>
                      <p className="text-xs sm:text-sm text-slate-500 mt-1">
                        Your completed and pending payment transactions will appear here.
                      </p>
                    </div>
                  )
                )}
              </div>
            )}

            {/* PROFILE & CHECKOUT INFO TAB */}
            {activeTab === 'profile' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg sm:text-xl font-bold text-slate-900">Profile &amp; Saved Checkout Details</h2>
                    <p className="text-xs text-slate-500">
                      Saved traveler information, billing address &amp; emergency contact auto-fill during checkout
                    </p>
                  </div>
                  {!isEditingProfile && (
                    <button
                      type="button"
                      onClick={() => setIsEditingProfile(true)}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
                    >
                      <Edit className="w-4 h-4" />
                      <span>Edit Details</span>
                    </button>
                  )}
                </div>

                {isEditingProfile ? (
                  <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-2xs">
                    <ProfileForm
                      profile={profile}
                      onSave={handleUpdateProfile}
                      onCancel={() => setIsEditingProfile(false)}
                      loading={loading}
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
                      <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500 mb-4">
                        Traveler Information
                      </h3>
                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                        <div>
                          <dt className="text-xs text-slate-500">Full Name</dt>
                          <dd className="font-semibold text-slate-900 mt-0.5">{displayName}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">Email Address</dt>
                          <dd className="font-semibold text-slate-900 mt-0.5 break-all">
                            {profile?.email || 'Not provided'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">Mobile Phone</dt>
                          <dd className="font-semibold text-slate-900 mt-0.5">{profile?.phone || 'Not provided'}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">Date of Birth</dt>
                          <dd className="font-semibold text-slate-900 mt-0.5">
                            {profile?.dateOfBirth ? safeFormatDate(profile.dateOfBirth) : 'Not provided'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">Gender</dt>
                          <dd className="font-semibold text-slate-900 mt-0.5 capitalize">
                            {profile?.gender ? String(profile.gender).replace(/_/g, ' ') : 'Not provided'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">Nationality</dt>
                          <dd className="font-semibold text-slate-900 mt-0.5">{profile?.nationality || 'Not provided'}</dd>
                        </div>
                      </dl>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
                      <div className="flex items-center justify-between gap-2 mb-4">
                        <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                          Saved Checkout Address
                        </h3>
                        <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                          Auto-fill enabled
                        </span>
                      </div>
                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                        <div className="sm:col-span-2">
                          <dt className="text-xs text-slate-500">Street Address</dt>
                          <dd className="font-semibold text-slate-900 mt-0.5">
                            {profile?.address?.street || 'Not saved yet'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">City</dt>
                          <dd className="font-semibold text-slate-900 mt-0.5">
                            {profile?.address?.city || 'Not saved yet'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">State / Province</dt>
                          <dd className="font-semibold text-slate-900 mt-0.5">
                            {profile?.address?.state || 'Not saved yet'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">Postal Code</dt>
                          <dd className="font-semibold text-slate-900 mt-0.5">
                            {profile?.address?.postalCode || 'Not saved yet'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">Country</dt>
                          <dd className="font-semibold text-slate-900 mt-0.5">
                            {profile?.address?.country || 'Not saved yet'}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs lg:col-span-2">
                      <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500 mb-4">
                        Emergency Contact
                      </h3>
                      <dl className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-sm">
                        <div>
                          <dt className="text-xs text-slate-500">Name</dt>
                          <dd className="font-semibold text-slate-900 mt-0.5">
                            {profile?.emergencyContact?.name || 'Not provided'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">Relationship</dt>
                          <dd className="font-semibold text-slate-900 mt-0.5">
                            {profile?.emergencyContact?.relationship || 'Not provided'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">Phone</dt>
                          <dd className="font-semibold text-slate-900 mt-0.5">
                            {profile?.emergencyContact?.phone || 'Not provided'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">Email</dt>
                          <dd className="font-semibold text-slate-900 mt-0.5 break-all">
                            {profile?.emergencyContact?.email || 'Not provided'}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </div>
                )}

                <SavedTravelersCard />
              </div>
            )}

            {/* PREFERENCES & NOTIFICATIONS TAB */}
            {activeTab === 'preferences' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900">Preferences &amp; Notifications</h2>
                  <p className="text-xs text-slate-500">
                    All settings sync directly to your customer profile in real time
                  </p>
                </div>

                {/* Live Notification Channel Settings */}
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
                  <h3 className="text-sm font-bold text-slate-900 mb-3">Notification Channels</h3>
                  <div className="divide-y divide-slate-100">
                    <ToggleSwitch
                      icon={Mail}
                      label="Email Notifications"
                      description="Receive booking confirmations, vouchers, and HCN notices via email"
                      checked={preferences?.notifications?.email ?? true}
                      disabled={savingPreferences}
                      onChange={(val) => handlePreferencePatch({ notifications: { email: val } }, 'Email preference updated')}
                    />
                    <ToggleSwitch
                      icon={Package}
                      label="Booking Status Updates"
                      description="Get instant alerts when reservations are confirmed or updated"
                      checked={preferences?.notifications?.bookingUpdates ?? true}
                      disabled={savingPreferences}
                      onChange={(val) =>
                        handlePreferencePatch({ notifications: { bookingUpdates: val } }, 'Booking alert preference updated')
                      }
                    />
                    <ToggleSwitch
                      icon={CreditCard}
                      label="Payment Alerts"
                      description="Receipts, payment confirmations, and refund notifications"
                      checked={preferences?.notifications?.paymentAlerts ?? true}
                      disabled={savingPreferences}
                      onChange={(val) =>
                        handlePreferencePatch({ notifications: { paymentAlerts: val } }, 'Payment alert preference updated')
                      }
                    />
                    <ToggleSwitch
                      icon={Phone}
                      label="SMS Notifications"
                      description="Receive check-in reminders and urgent travel alerts via SMS"
                      checked={preferences?.notifications?.sms ?? true}
                      disabled={savingPreferences}
                      onChange={(val) => handlePreferencePatch({ notifications: { sms: val } }, 'SMS preference updated')}
                    />
                    <ToggleSwitch
                      icon={Bell}
                      label="Marketing & Deals"
                      description="Seasonal promotions, member promo codes, and curated offers"
                      checked={preferences?.notifications?.marketing ?? false}
                      disabled={savingPreferences}
                      onChange={(val) =>
                        handlePreferencePatch({ notifications: { marketing: val } }, 'Marketing preference updated')
                      }
                    />
                  </div>
                </div>

                {/* Browser Push Notification Settings */}
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
                  <h3 className="text-sm font-bold text-slate-900 mb-1">Browser Push Notifications</h3>
                  <p className="text-xs text-slate-500 mb-3">
                    {isPushSupported()
                      ? 'Receive real-time alerts directly in your browser even when Telitrip is closed.'
                      : 'Web Push notifications are not supported in this browser.'}
                  </p>
                  <div className="divide-y divide-slate-100">
                    <ToggleSwitch
                      icon={Bell}
                      label="Transactional Push Alerts (This Device)"
                      description="Booking confirmations, pay-later deadlines, cancellations, refunds, and support replies"
                      checked={pushState.subscribed}
                      disabled={!isPushSupported() || pushState.updating}
                      onChange={async (val) => {
                        setPushState((prev) => ({ ...prev, updating: true }));
                        setError('');
                        try {
                          if (val) {
                            await subscribeToPush(localStorage.getItem('token'), pushState.marketingOptIn);
                            setPushState((prev) => ({ ...prev, subscribed: true }));
                            showToastSuccess('Browser push alerts enabled on this device.');
                          } else {
                            await unsubscribeFromPush();
                            setPushState((prev) => ({ ...prev, subscribed: false }));
                            showToastSuccess('Browser push alerts disabled on this device.');
                          }
                        } catch (err) {
                          setError(err?.message || 'Failed to update push notification setting.');
                        } finally {
                          setPushState((prev) => ({ ...prev, updating: false }));
                        }
                      }}
                    />
                    <ToggleSwitch
                      icon={Bell}
                      label="Marketing Push Offers"
                      description="Opt in or out of promotional push campaigns, seasonal deals, and travel offers"
                      checked={pushState.marketingOptIn}
                      disabled={!isPushSupported() || pushState.updating}
                      onChange={async (val) => {
                        setPushState((prev) => ({ ...prev, updating: true }));
                        setError('');
                        try {
                          await updateMarketingOptIn(val, localStorage.getItem('token'));
                          setPushState((prev) => ({ ...prev, marketingOptIn: val }));
                          showToastSuccess(val ? 'Subscribed to marketing push offers.' : 'Unsubscribed from marketing push offers.');
                        } catch (err) {
                          setError(err?.message || 'Failed to update marketing push preference.');
                        } finally {
                          setPushState((prev) => ({ ...prev, updating: false }));
                        }
                      }}
                    />
                  </div>
                </div>

                {/* Travel & Room Preferences */}
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
                  <h3 className="text-sm font-bold text-slate-900 mb-4">Travel, Currency &amp; Room Preferences</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">Preferred Currency</label>
                      <select
                        value={preferences?.currency || 'PKR'}
                        disabled={savingPreferences}
                        onChange={(e) => handlePreferencePatch({ currency: e.target.value }, 'Currency preference saved')}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="PKR">PKR (Pakistani Rupee)</option>
                        <option value="USD">USD (US Dollar)</option>
                        <option value="EUR">EUR (Euro)</option>
                        <option value="GBP">GBP (British Pound)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">Preferred Language</label>
                      <select
                        value={preferences?.language || 'en'}
                        disabled={savingPreferences}
                        onChange={(e) => handlePreferencePatch({ language: e.target.value }, 'Language preference saved')}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="en">English</option>
                        <option value="ur">Urdu</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">Timezone</label>
                      <select
                        value={preferences?.timezone || 'Asia/Karachi'}
                        disabled={savingPreferences}
                        onChange={(e) => handlePreferencePatch({ timezone: e.target.value }, 'Timezone saved')}
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="Asia/Karachi">Asia/Karachi (PKT)</option>
                        <option value="Asia/Dubai">Asia/Dubai (GST)</option>
                        <option value="Europe/London">Europe/London (GMT/BST)</option>
                        <option value="UTC">UTC</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">Bed Preference</label>
                      <select
                        value={preferences?.travelPreferences?.roomPreferences?.bedType || 'double'}
                        disabled={savingPreferences}
                        onChange={(e) =>
                          handlePreferencePatch({ roomPreferences: { bedType: e.target.value } }, 'Bed preference saved')
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="single">Single</option>
                        <option value="double">Double</option>
                        <option value="twin">Twin</option>
                        <option value="king">King</option>
                        <option value="queen">Queen</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">Smoking Preference</label>
                      <select
                        value={preferences?.travelPreferences?.roomPreferences?.smokingPreference || 'non_smoking'}
                        disabled={savingPreferences}
                        onChange={(e) =>
                          handlePreferencePatch(
                            { roomPreferences: { smokingPreference: e.target.value } },
                            'Smoking preference saved'
                          )
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="non_smoking">Non-Smoking</option>
                        <option value="smoking">Smoking</option>
                        <option value="no_preference">No Preference</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">Floor &amp; View</label>
                      <select
                        value={preferences?.travelPreferences?.roomPreferences?.floorPreference || 'no_preference'}
                        disabled={savingPreferences}
                        onChange={(e) =>
                          handlePreferencePatch(
                            { roomPreferences: { floorPreference: e.target.value } },
                            'Floor preference saved'
                          )
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="no_preference">No Floor Preference</option>
                        <option value="high">High Floor</option>
                        <option value="low">Low Floor</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">Meal Preference</label>
                      <select
                        value={preferences?.travelPreferences?.mealPreference || 'none'}
                        disabled={savingPreferences}
                        onChange={(e) =>
                          handlePreferencePatch(
                            { travelPreferences: { mealPreference: e.target.value } },
                            'Meal preference saved'
                          )
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="none">No Preference</option>
                        <option value="halal">Halal</option>
                        <option value="vegetarian">Vegetarian</option>
                        <option value="vegan">Vegan</option>
                        <option value="kosher">Kosher</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">Stay Type</label>
                      <select
                        value={preferences?.travelPreferences?.accommodationType || 'any'}
                        disabled={savingPreferences}
                        onChange={(e) =>
                          handlePreferencePatch(
                            { travelPreferences: { accommodationType: e.target.value } },
                            'Accommodation preference saved'
                          )
                        }
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="any">Any Accommodation</option>
                        <option value="hotel">Hotel</option>
                        <option value="resort">Resort</option>
                        <option value="apartment">Apartment</option>
                        <option value="hostel">Hostel</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Live Notifications Inbox */}
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <h3 className="text-sm font-bold text-slate-900">Notifications Inbox</h3>
                    {unreadNotifCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
                      >
                        Mark all as read ({unreadNotifCount})
                      </button>
                    )}
                  </div>

                  {notifications.length > 0 ? (
                    <div className="space-y-3">
                      {notifications.map((notification, idx) => {
                        const isRead = notification.isRead ?? notification.read;
                        return (
                          <div
                            key={notification._id || idx}
                            className={`flex items-start justify-between gap-3 p-3.5 rounded-lg border ${
                              isRead ? 'bg-slate-50/70 border-slate-100' : 'bg-blue-50/40 border-blue-200'
                            }`}
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <span
                                className={`w-2 h-2 rounded-full mt-2 shrink-0 ${
                                  isRead ? 'bg-slate-300' : 'bg-blue-600'
                                }`}
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900">{notification.title}</p>
                                <p className="text-xs text-slate-600 mt-0.5">{notification.message}</p>
                                <p className="text-[11px] text-slate-400 mt-1">{safeFormatDate(notification.createdAt)}</p>
                              </div>
                            </div>
                            {!isRead && notification._id && (
                              <button
                                type="button"
                                onClick={() => handleMarkNotificationRead(notification._id)}
                                className="text-xs font-semibold text-blue-600 hover:text-blue-800 shrink-0 cursor-pointer"
                              >
                                Mark read
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-center py-8">
                      <Bell className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                      <p className="text-xs sm:text-sm text-slate-500">You&apos;re all caught up — no notifications yet.</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SUPPORT & HELP TAB */}
            {activeTab === 'support' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900">Support &amp; Help Center</h2>
                  <p className="text-xs text-slate-500">Create a live support ticket linked to your bookings or browse policies</p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* New Support Ticket Form */}
                  <form
                    onSubmit={handleCreateTicket}
                    className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4"
                  >
                    <h3 className="text-sm font-bold text-slate-900">Create Support Ticket</h3>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">Subject *</label>
                      <input
                        type="text"
                        required
                        minLength={5}
                        value={ticketForm.subject}
                        onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })}
                        placeholder="Brief summary of your request"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">Category</label>
                        <select
                          value={ticketForm.category}
                          onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value })}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        >
                          <option value="booking">Booking Issue</option>
                          <option value="payment">Payment / Billing</option>
                          <option value="technical">Technical</option>
                          <option value="complaint">Complaint</option>
                          <option value="general">General Inquiry</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">Priority</label>
                        <select
                          value={ticketForm.priority}
                          onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value })}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        >
                          <option value="low">Low</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                          <option value="urgent">Urgent</option>
                        </select>
                      </div>
                    </div>
                    {bookings.docs?.length > 0 && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Related Booking (Optional)
                        </label>
                        <select
                          value={ticketForm.bookingId}
                          onChange={(e) => setTicketForm({ ...ticketForm, bookingId: e.target.value })}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        >
                          <option value="">None / General Account</option>
                          {bookings.docs.map((b) => (
                            <option key={b._id} value={b._id}>
                              {b.bookingReference} — {b.hotelBooking?.hotelName || 'Reservation'}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">Description *</label>
                      <textarea
                        rows={4}
                        required
                        minLength={10}
                        value={ticketForm.description}
                        onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })}
                        placeholder="Describe how our team can help..."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 resize-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submittingTicket}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                      <span>{submittingTicket ? 'Submitting...' : 'Submit Ticket'}</span>
                    </button>
                  </form>

                  {/* Ticket History & 2-Way Conversation Thread */}
                  <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs flex flex-col">
                    {selectedSupportTicket ? (
                      <div className="flex flex-col h-full space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => setSelectedSupportTicket(null)}
                              className="text-xs font-semibold text-blue-600 hover:text-blue-700 mb-1 cursor-pointer"
                            >
                              ← Back to all tickets
                            </button>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-mono font-bold text-slate-500">
                                {selectedSupportTicket.ticketNumber || selectedSupportTicket._id.slice(-8)}
                              </span>
                              <StatusBadge status={selectedSupportTicket.status} />
                              {supportLive && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-[#1F6A5B] border border-emerald-200/80">
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#1F6A5B] animate-pulse" />
                                  Live
                                </span>
                              )}
                            </div>
                            <h3 className="text-sm font-bold text-slate-900 mt-1">{selectedSupportTicket.subject}</h3>
                            {selectedSupportTicket.bookingId?.bookingReference && (
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                Linked Booking: <strong>{selectedSupportTicket.bookingId.bookingReference}</strong>
                                {selectedSupportTicket.bookingId?.hotelBooking?.hotelName
                                  ? ` — ${selectedSupportTicket.bookingId.hotelBooking.hotelName}`
                                  : ''}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={updatingTicketStatus}
                            onClick={() =>
                              handleToggleSupportTicketStatus(
                                selectedSupportTicket.status === 'closed' ? 'open' : 'closed'
                              )
                            }
                            className="px-3 py-1.5 rounded-full text-xs font-semibold border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 disabled:opacity-50 cursor-pointer shrink-0"
                          >
                            {selectedSupportTicket.status === 'closed' ? 'Reopen Ticket' : 'Close Ticket'}
                          </button>
                        </div>

                        <div className="flex-1 space-y-2.5 max-h-[320px] overflow-y-auto pr-1">
                          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                            <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                              <span className="font-bold text-slate-800">You</span>
                              <span>{safeFormatDate(selectedSupportTicket.createdAt)}</span>
                            </div>
                            <p className="text-xs text-slate-700 whitespace-pre-wrap">{selectedSupportTicket.description}</p>
                          </div>

                          {loadingTicketThread ? (
                            <LoadingSpinner text="Loading replies..." />
                          ) : (
                            (selectedSupportTicket.responses || []).map((resp, idx) => {
                              const isStaff = ['admin', 'super_admin'].includes(resp.userId?.role);
                              return (
                                <div
                                  key={resp._id || idx}
                                  className={`p-3 rounded-xl border ${
                                    isStaff
                                      ? 'bg-blue-50/70 border-blue-200'
                                      : 'bg-slate-50 border-slate-200'
                                  }`}
                                >
                                  <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                                    <span className="font-bold text-slate-800">
                                      {isStaff ? 'Telitrip Support' : 'You'}
                                    </span>
                                    <span>{safeFormatDate(resp.createdAt)}</span>
                                  </div>
                                  <p className="text-xs text-slate-700 whitespace-pre-wrap">{resp.message}</p>
                                </div>
                              );
                            })
                          )}
                        </div>

                        <form onSubmit={handleReplyToSupportTicket} className="pt-2 border-t border-slate-100 flex items-end gap-2">
                          <textarea
                            rows={2}
                            value={ticketReplyText}
                            onChange={(e) => setTicketReplyText(e.target.value)}
                            placeholder="Write your reply..."
                            className="flex-1 px-3 py-2 text-xs rounded-xl resize-none"
                          />
                          <button
                            type="submit"
                            disabled={sendingTicketReply || !ticketReplyText.trim()}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer shrink-0"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>{sendingTicketReply ? 'Sending...' : 'Reply'}</span>
                          </button>
                        </form>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between mb-4">
                          <h3 className="text-sm font-bold text-slate-900">Your Support Tickets</h3>
                          <button
                            type="button"
                            onClick={() => loadTabData('support')}
                            className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                          >
                            Refresh
                          </button>
                        </div>
                        {supportTickets.docs?.length > 0 ? (
                          <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                            {supportTickets.docs.map((ticket) => (
                              <button
                                key={ticket._id}
                                type="button"
                                onClick={() => openSupportTicketThread(ticket)}
                                className="w-full text-left p-3.5 rounded-lg border border-slate-200 bg-slate-50/60 hover:bg-blue-50/40 hover:border-blue-200 transition space-y-1.5 cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-mono font-bold text-slate-600">
                                    {ticket.ticketNumber || ticket._id.slice(-8)}
                                  </span>
                                  <StatusBadge status={ticket.status} />
                                </div>
                                <p className="text-sm font-bold text-slate-900">{ticket.subject}</p>
                                <p className="text-xs text-slate-600 line-clamp-2">{ticket.description}</p>
                                <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                                  <span className="capitalize">
                                    {ticket.category} · {ticket.priority} priority
                                    {ticket.responses?.length > 0 ? ` · ${ticket.responses.length} repl${ticket.responses.length === 1 ? 'y' : 'ies'}` : ''}
                                  </span>
                                  <span className="text-blue-600 font-semibold">Open Thread →</span>
                                </div>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="text-center py-10">
                            <LifeBuoy className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                            <p className="text-xs sm:text-sm text-slate-500">No support tickets submitted yet.</p>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Help & Policy Links */}
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
                  <h3 className="text-sm font-bold text-slate-900 mb-3">Quick Help &amp; Policies</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <Link
                      to="/faqs"
                      className="flex items-center gap-3 p-3.5 border border-slate-200 rounded-xl hover:bg-slate-50"
                    >
                      <LifeBuoy className="w-5 h-5 text-blue-600 shrink-0" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900">FAQs</p>
                        <p className="text-xs text-slate-500">Common questions</p>
                      </div>
                    </Link>
                    <Link
                      to="/contact"
                      className="flex items-center gap-3 p-3.5 border border-slate-200 rounded-xl hover:bg-slate-50"
                    >
                      <Phone className="w-5 h-5 text-emerald-600 shrink-0" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900">Contact Us</p>
                        <p className="text-xs text-slate-500">Direct phone &amp; office</p>
                      </div>
                    </Link>
                    <Link
                      to="/cancellation-policy"
                      className="flex items-center gap-3 p-3.5 border border-slate-200 rounded-xl hover:bg-slate-50"
                    >
                      <FileText className="w-5 h-5 text-amber-600 shrink-0" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900">Cancellations</p>
                        <p className="text-xs text-slate-500">Refunds &amp; deadlines</p>
                      </div>
                    </Link>
                    <Link
                      to="/terms"
                      className="flex items-center gap-3 p-3.5 border border-slate-200 rounded-xl hover:bg-slate-50"
                    >
                      <ShieldCheck className="w-5 h-5 text-slate-700 shrink-0" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900">Terms &amp; Privacy</p>
                        <p className="text-xs text-slate-500">Customer agreements</p>
                      </div>
                    </Link>
                  </div>
                </div>
              </div>
            )}

            {/* SECURITY & PRIVACY TAB */}
            {activeTab === 'security' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900">Security, Privacy &amp; Data</h2>
                  <p className="text-xs text-slate-500">
                    Manage your password, account verification status, privacy controls, and data exports
                  </p>
                </div>

                {/* Live Account Security Status */}
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs">
                  <h3 className="text-sm font-bold text-slate-900 mb-4">Account Verification &amp; Activity</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs sm:text-sm">
                    <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                      <p className="text-slate-500 text-xs">Email Status</p>
                      <p className={`font-bold mt-1 ${profile?.isEmailVerified ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {profile?.isEmailVerified ? 'Verified' : 'Unverified'}
                      </p>
                    </div>
                    <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                      <p className="text-slate-500 text-xs">Sign-In Method</p>
                      <p className="font-bold text-slate-900 mt-1">
                        {profile?.googleId
                          ? profile?.hasPassword
                            ? 'Google + Password'
                            : 'Google Sign-In'
                          : 'Email & Password'}
                      </p>
                    </div>
                    <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                      <p className="text-slate-500 text-xs">Last Login</p>
                      <p className="font-semibold text-slate-900 mt-1">
                        {profile?.lastLogin ? safeFormatDate(profile.lastLogin) : 'Current session'}
                      </p>
                    </div>
                    <div className="bg-slate-50 rounded-lg p-3 border border-slate-100">
                      <p className="text-slate-500 text-xs">Member Since</p>
                      <p className="font-semibold text-slate-900 mt-1">
                        {profile?.createdAt ? safeFormatDate(profile.createdAt) : 'Active Member'}
                      </p>
                    </div>
                  </div>
                  <EmailOtpVerificationCard
                    email={profile?.email || user?.email}
                    isVerified={Boolean(profile?.isEmailVerified)}
                    onVerified={(updatedUser) => {
                      if (updatedUser) {
                        setProfile(prev => ({ ...prev, ...updatedUser, isEmailVerified: true }));
                        if (setUser) setUser(prev => ({ ...prev, ...updatedUser, isEmailVerified: true }));
                        try {
                          const existing = JSON.parse(localStorage.getItem('userData') || '{}');
                          localStorage.setItem('userData', JSON.stringify({ ...existing, isEmailVerified: true }));
                        } catch { /* ignore */ }
                      } else {
                        setProfile(prev => ({ ...prev, isEmailVerified: true }));
                      }
                    }}
                  />
                </div>

                {/* Change / Set Password */}
                <form
                  onSubmit={handleUpdatePassword}
                  className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4"
                >
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {profile.googleId && !profile.hasPassword ? 'Set Backup Password' : 'Change Password'}
                    </h3>
                    {profile.googleId && !profile.hasPassword && (
                      <p className="text-xs text-slate-500 mt-0.5">
                        Add a password to enable email + password sign-in alongside Google Sign-In.
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {(!profile.googleId || profile.hasPassword) && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">Current Password *</label>
                        <input
                          type="password"
                          value={passwordForm.currentPassword}
                          onChange={(e) => setPasswordForm({ ...passwordForm, currentPassword: e.target.value })}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                          required
                        />
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">New Password *</label>
                      <input
                        type="password"
                        value={passwordForm.newPassword}
                        onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                        placeholder="Min. 6 characters"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">Confirm Password *</label>
                      <input
                        type="password"
                        value={passwordForm.confirmPassword}
                        onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        required
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    <span>
                      {loading
                        ? 'Updating...'
                        : profile.googleId && !profile.hasPassword
                          ? 'Set Password'
                          : 'Update Password'}
                    </span>
                  </button>
                </form>

                {/* Live Privacy Settings */}
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
                  <h3 className="text-sm font-bold text-slate-900">Privacy Controls</h3>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Profile Visibility</label>
                    <select
                      value={preferences?.privacy?.profileVisibility || 'private'}
                      disabled={savingPreferences}
                      onChange={(e) =>
                        handlePreferencePatch({ privacy: { profileVisibility: e.target.value } }, 'Privacy updated')
                      }
                      className="w-full sm:w-64 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="private">Private (Only You &amp; Support)</option>
                      <option value="friends">Travel Companions</option>
                      <option value="public">Public Reviews Profile</option>
                    </select>
                  </div>
                  <div className="divide-y divide-slate-100">
                    <ToggleSwitch
                      icon={Globe}
                      label="Personalized Travel Recommendations"
                      description="Tailor destination suggestions based on your travel preferences"
                      checked={preferences?.privacy?.allowDataSharing ?? false}
                      disabled={savingPreferences}
                      onChange={(val) =>
                        handlePreferencePatch({ privacy: { allowDataSharing: val } }, 'Privacy preference updated')
                      }
                    />
                  </div>
                </div>

                {/* Data Export & Account Deletion */}
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
                  <h3 className="text-sm font-bold text-slate-900">Account Data &amp; Ownership</h3>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border border-slate-200 rounded-xl">
                    <div className="flex items-start gap-3">
                      <Download className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-sm font-bold text-slate-900">Download My Data (JSON)</h4>
                        <p className="text-xs text-slate-500">
                          Export your profile, preferences, bookings, payments, and support history
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        makeApiCall(() => DashboardAPIService.downloadUserData(), 'Your account export download started.')
                      }
                      disabled={loading}
                      className="px-4 py-2 text-xs sm:text-sm font-semibold text-blue-600 border border-blue-300 rounded-lg hover:bg-blue-50 shrink-0 cursor-pointer"
                    >
                      Download JSON
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border border-red-200 bg-red-50/70 rounded-xl">
                    <div className="flex items-start gap-3">
                      <Trash2 className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-sm font-bold text-red-900">Delete Account</h4>
                        <p className="text-xs text-red-700">
                          Permanently deactivate your account and personal profile data
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDeletePassword('');
                        setShowDeleteModal(true);
                      }}
                      className="px-4 py-2 text-xs sm:text-sm font-semibold text-red-700 bg-white border border-red-300 rounded-lg hover:bg-red-100 shrink-0 cursor-pointer"
                    >
                      Delete Account
                    </button>
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>

      {/* Cancel Booking Confirmation Modal */}
      {cancelTarget && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setCancelTarget(null)}
          className="fixed inset-0 z-[150] bg-slate-950/60 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Cancel Reservation</h3>
                <p className="text-xs text-slate-500 mt-0.5">Ref: {cancelTarget.bookingReference}</p>
              </div>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              Please let us know why you are cancelling this booking. Applicable refund policies will apply automatically.
            </p>
            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
            <textarea
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Reason for cancellation (optional)"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 resize-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Keep Booking
              </button>
              <button
                type="button"
                onClick={confirmCancelBooking}
                disabled={loading}
                className="px-4 py-2 text-xs sm:text-sm font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {loading ? 'Cancelling...' : 'Confirm Cancellation'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Account Confirmation Modal */}
      {showDeleteModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setShowDeleteModal(false)}
          className="fixed inset-0 z-[150] bg-slate-950/60 flex items-center justify-center p-4"
        >
          <form
            onSubmit={confirmDeleteAccount}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-base font-bold text-red-900">Confirm Account Deletion</h3>
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              This will permanently deactivate your account. You will be signed out immediately.
            </p>
            {(!profile.googleId || profile.hasPassword) && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Enter Password *</label>
                <input
                  type="password"
                  required
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-red-500"
                />
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2 text-xs sm:text-sm font-semibold bg-red-600 hover:bg-red-700 text-white rounded-lg disabled:opacity-50 cursor-pointer"
              >
                {loading ? 'Deleting...' : 'Delete My Account'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Payment Receipt Modal */}
      {receiptPayment && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[150] flex items-center justify-center p-4 bg-slate-950/60"
          onClick={() => setReceiptPayment(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Payment Receipt</h3>
              <button
                type="button"
                onClick={() => setReceiptPayment(null)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-6 py-5 space-y-4">
              <div className="text-center">
                <img src={logo} alt="Telitrip" className="h-8 mx-auto mb-1 opacity-85" />
                <p className="text-xs text-slate-400">Official Payment Receipt</p>
              </div>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Transaction ID</span>
                  <span className="font-mono text-slate-900 truncate">
                    {receiptPayment.transactionId || receiptPayment._id?.slice(-8)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Booking Ref</span>
                  <span className="text-slate-900">{receiptPayment.bookingId?.bookingReference || 'N/A'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Date</span>
                  <span className="text-slate-900">{safeFormatDate(receiptPayment.createdAt)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Method</span>
                  <span className="text-slate-900 capitalize">
                    {String(receiptPayment.paymentMethod || 'Card').replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Status</span>
                  <StatusBadge status={receiptPayment.status} />
                </div>
                <div className="border-t border-slate-200 pt-3 mt-2 flex justify-between items-center">
                  <span className="text-slate-700 font-semibold">Amount</span>
                  <span className="text-lg font-extrabold text-slate-900 tabular-nums">
                    {toPKR(receiptPayment.amount, receiptPayment.currency || receiptPayment.currencyConversion?.originalCurrency || 'PKR')}
                  </span>
                </div>
              </div>
            </div>
            <div className="px-6 pb-5">
              <button
                type="button"
                onClick={() => window.print()}
                className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold cursor-pointer"
              >
                Print Receipt
              </button>
            </div>
          </div>
        </div>
      )}

      {voucherBooking && <BookingVoucher booking={voucherBooking} onClose={() => setVoucherBooking(null)} />}
    </div>
  );
};

export default AccountDashboard;
