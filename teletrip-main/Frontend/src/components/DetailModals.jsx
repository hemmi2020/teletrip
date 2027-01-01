import React, { useState, useEffect } from 'react';
import { 
  X, User, Mail, Phone, MapPin, Calendar, Package, CreditCard, 
  Hotel, MessageSquare, Edit, Save, Download, Clock, CheckCircle,
  XCircle, AlertCircle, FileText, Image, Star, DollarSign, Loader2
} from 'lucide-react';
import { AdminDashboardAPI } from '../services/adminApi';
import { useCurrency } from '../context/CurrencyContext';
import axios from 'axios';
import { getApiUrl } from '../utils/apiConfig';

// Modal Wrapper Component
const Modal = ({ isOpen, onClose, title, children, size = 'lg' }) => {
  if (!isOpen) return null;

  const sizeClasses = {
    sm: 'max-w-md',
    md: 'max-w-2xl',
    lg: 'max-w-4xl',
    xl: 'max-w-6xl'
  };

  return (
    <div className="fixed inset-0 z-[9999] overflow-y-auto">
      <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
        <div className="fixed inset-0 transition-opacity bg-gray-500 bg-opacity-75 z-[9998]" onClick={onClose} />
        
        <div className={`inline-block align-bottom bg-white rounded-lg text-left overflow-hidden shadow-xl transform transition-all sm:my-8 sm:align-middle ${sizeClasses[size]} w-full relative z-[9999]`}>
          <div className="bg-white px-6 py-4 border-b border-gray-200 flex items-center justify-between">
            <h3 className="text-xl font-semibold text-gray-900">{title}</h3>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
              <X className="w-6 h-6" />
            </button>
          </div>
          <div className="bg-white px-6 py-4 max-h-[70vh] overflow-y-auto">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
};

// User Profile Modal
export const UserProfileModal = ({ isOpen, onClose, user, onUpdate, onToggleStatus, onDeleteUser }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpFeedback, setOtpFeedback] = useState('');
  const [secBusy, setSecBusy] = useState('');
  const [secFeedback, setSecFeedback] = useState('');
  const [formData, setFormData] = useState({});
  const [userDetails, setUserDetails] = useState(null);
  const [userBookings, setUserBookings] = useState([]);
  const [loadingBookings, setLoadingBookings] = useState(false);

  const buildInitialForm = (u) => ({
    _id: u?._id,
    firstname: u?.fullname?.firstname || '',
    lastname: u?.fullname?.lastname || '',
    email: u?.email || '',
    phone: u?.phone || '',
    role: u?.role || 'user',
    status: u?.status || (u?.isActive === false ? 'inactive' : 'active'),
    isEmailVerified: Boolean(u?.isEmailVerified),
    gender: u?.gender || '',
    dateOfBirth: u?.dateOfBirth ? String(u.dateOfBirth).slice(0, 10) : '',
    loyaltyPoints: u?.loyaltyPoints ?? 0,
    address: {
      street: u?.address?.street || '',
      city: u?.address?.city || '',
      state: u?.address?.state || '',
      country: u?.address?.country || '',
      postalCode: u?.address?.postalCode || '',
    },
    bookingRestrictions: {
      payOnSiteAllowed: u?.bookingRestrictions?.payOnSiteAllowed !== false,
      maxUnpaidBookings: u?.bookingRestrictions?.maxUnpaidBookings ?? '',
      autoCancelDaysOverride: u?.bookingRestrictions?.autoCancelDaysOverride ?? '',
      restrictionNote: u?.bookingRestrictions?.restrictionNote || '',
    },
    newPassword: '',
  });

  useEffect(() => {
    if (isOpen && user?._id) {
      setIsEditing(false);
      setUserDetails(user);
      setFormData(buildInitialForm(user));
      fetchUserDetailsAndBookings();
    }
  }, [isOpen, user?._id]);

  const fetchUserDetailsAndBookings = async () => {
    setLoadingBookings(true);
    try {
      const [detailsRes, bookingsRes] = await Promise.all([
        AdminDashboardAPI.getUserDetails(user._id).catch(() => null),
        AdminDashboardAPI.getAllBookings({ userId: user._id }).catch(() => null),
      ]);
      if (detailsRes?.success && detailsRes.data) {
        setUserDetails(detailsRes.data);
        setFormData(buildInitialForm(detailsRes.data));
      }
      if (bookingsRes?.success) {
        const bookings = bookingsRes.data?.bookings || [];
        setUserBookings(bookings.slice(0, 5));
      }
    } finally {
      setLoadingBookings(false);
    }
  };

  if (!user) return null;

  const activeUser = userDetails || user;
  const isActive = activeUser.isActive !== false && activeUser.status !== 'inactive';
  const totalBookings = activeUser.stats?.totalBookings ?? userBookings.length ?? 0;
  const totalSpent = activeUser.stats?.totalSpent ?? userBookings.reduce((sum, b) => sum + (b.totalAmount || 0), 0);

  const handleSave = async () => {
    if (!onUpdate) return;
    setSaving(true);
    try {
      await onUpdate({
        _id: activeUser._id,
        fullname: { firstname: formData.firstname, lastname: formData.lastname },
        email: formData.email,
        phone: formData.phone,
        role: formData.role,
        status: formData.status,
        isEmailVerified: formData.isEmailVerified,
        gender: formData.gender || undefined,
        dateOfBirth: formData.dateOfBirth || null,
        loyaltyPoints: Number(formData.loyaltyPoints) || 0,
        address: formData.address,
        bookingRestrictions: {
          payOnSiteAllowed: Boolean(formData.bookingRestrictions?.payOnSiteAllowed),
          maxUnpaidBookings: formData.bookingRestrictions?.maxUnpaidBookings === '' ? null : Number(formData.bookingRestrictions.maxUnpaidBookings),
          autoCancelDaysOverride: formData.bookingRestrictions?.autoCancelDaysOverride === '' ? null : Number(formData.bookingRestrictions.autoCancelDaysOverride),
          restrictionNote: formData.bookingRestrictions?.restrictionNote || '',
        },
        ...(formData.newPassword?.trim() ? { newPassword: formData.newPassword.trim() } : {}),
      });
      setIsEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleSendOtp = async () => {
    setSendingOtp(true);
    setOtpFeedback('');
    try {
      const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
      const res = await axios.post(`${getApiUrl()}/admin/users/${activeUser._id}/send-verification-otp`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setOtpFeedback(res.data?.message || 'Verification OTP sent!');
    } catch (err) {
      setOtpFeedback(err.response?.data?.message || 'Failed to send verification OTP.');
    } finally {
      setSendingOtp(false);
    }
  };

  const runSecurityAction = async (endpoint, confirmMsg) => {
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    setSecBusy(endpoint);
    setSecFeedback('');
    try {
      const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
      const res = await axios.post(`${getApiUrl()}/admin/users/${activeUser._id}/${endpoint}`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setSecFeedback(res.data?.message || 'Action completed.');
      await fetchUserDetailsAndBookings();
    } catch (err) {
      setSecFeedback(err.response?.data?.message || 'Security action failed.');
    } finally {
      setSecBusy('');
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="User Profile & Management" size="xl">
      <div className="space-y-6">
        {/* Header Section */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-5 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl border border-blue-100">
          <div className="w-16 h-16 bg-blue-600 rounded-full flex items-center justify-center text-white text-2xl font-bold shrink-0">
            {(activeUser.fullname?.firstname?.[0] || activeUser.email?.[0] || 'U').toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-xl font-bold text-gray-900 truncate">
              {activeUser.fullname?.firstname || 'N/A'} {activeUser.fullname?.lastname || ''}
            </h2>
            <p className="text-sm text-gray-600 truncate">{activeUser.email}</p>
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                isActive ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
              }`}>
                {isActive ? 'Active' : 'Inactive'}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 uppercase">
                {(activeUser.role || 'user').replace('_', ' ')}
              </span>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                activeUser.isEmailVerified ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
              }`}>
                {activeUser.isEmailVerified ? 'Email Verified' : 'Email Unverified'}
              </span>
              <span className="text-xs text-gray-500">
                Joined {activeUser.createdAt ? new Date(activeUser.createdAt).toLocaleDateString() : 'N/A'}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isEditing ? (
              <>
                <button
                  type="button"
                  onClick={() => setIsEditing(true)}
                  className="px-3.5 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit className="w-3.5 h-3.5" />
                  Edit Profile
                </button>
                {onToggleStatus && (
                  <button
                    type="button"
                    onClick={() => { onToggleStatus(activeUser._id, !isActive); onClose(); }}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                      isActive
                        ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                    }`}
                  >
                    {isActive ? 'Deactivate' : 'Activate'}
                  </button>
                )}
                {onDeleteUser && (
                  <button
                    type="button"
                    onClick={() => { onDeleteUser(activeUser._id); onClose(); }}
                    className="px-3.5 py-2 bg-red-50 text-red-700 border border-red-200 text-xs font-semibold rounded-lg hover:bg-red-100 cursor-pointer"
                  >
                    Delete
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => { setIsEditing(false); setFormData(buildInitialForm(activeUser)); }}
                  className="px-3.5 py-2 bg-gray-100 text-gray-700 text-xs font-semibold rounded-lg hover:bg-gray-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="px-3.5 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg hover:bg-blue-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Account Security & Login Activity Panel */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Account Security & Sessions</h4>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
              {activeUser.isLocked && (
                <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                  Locked ({activeUser.failedLoginAttempts || 0} fails)
                </span>
              )}
              <span className={`px-2 py-0.5 rounded-full ${activeUser.twoFactorEnabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
                2FA: {activeUser.twoFactorEnabled ? 'Enabled' : 'Off'}
              </span>
              {activeUser.lastLoginAt && (
                <span className="text-slate-500 font-medium">
                  Last login: {new Date(activeUser.lastLoginAt).toLocaleString()}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={Boolean(secBusy)}
              onClick={() => runSecurityAction('send-password-reset')}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 cursor-pointer disabled:opacity-60"
            >
              Send Password Reset Link
            </button>
            {(activeUser.isLocked || (activeUser.failedLoginAttempts || 0) > 0) && (
              <button
                type="button"
                disabled={Boolean(secBusy)}
                onClick={() => runSecurityAction('unlock')}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-amber-100 text-amber-800 border border-amber-300 hover:bg-amber-200 cursor-pointer disabled:opacity-60"
              >
                Unlock Account
              </button>
            )}
            <button
              type="button"
              disabled={Boolean(secBusy)}
              onClick={() => runSecurityAction('revoke-sessions', 'Force logout this user from all devices?')}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-black cursor-pointer disabled:opacity-60"
            >
              Force Logout All Devices
            </button>
            {activeUser.twoFactorEnabled && (
              <button
                type="button"
                disabled={Boolean(secBusy)}
                onClick={() => runSecurityAction('disable-2fa', 'Reset/disable 2FA for this user?')}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 cursor-pointer disabled:opacity-60"
              >
                Reset 2FA
              </button>
            )}
          </div>

          {secFeedback && (
            <div className="text-xs px-3 py-2 rounded-lg bg-blue-50 text-blue-800 border border-blue-200">
              {secFeedback}
            </div>
          )}

          {Array.isArray(activeUser.loginHistory) && activeUser.loginHistory.length > 0 && (
            <div className="pt-2 border-t border-slate-200">
              <div className="text-[11px] font-bold text-slate-600 mb-1.5">Recent Login History</div>
              <div className="max-h-32 overflow-y-auto divide-y divide-slate-200/60 text-[11px]">
                {activeUser.loginHistory.slice(0, 6).map((h, i) => (
                  <div key={i} className="py-1 flex flex-wrap justify-between gap-2 text-slate-600">
                    <span>{h.timestamp ? new Date(h.timestamp).toLocaleString() : '—'}</span>
                    <span className="font-mono text-slate-500">{h.ip || '—'} {h.location ? `· ${h.location}` : ''}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Account & Personal Information */}
        {isEditing ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-gray-50 rounded-xl border border-gray-200">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">First Name</label>
              <input type="text" value={formData.firstname} onChange={(e) => setFormData({ ...formData, firstname: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-lg bg-white" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Last Name</label>
              <input type="text" value={formData.lastname} onChange={(e) => setFormData({ ...formData, lastname: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-lg bg-white" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Email</label>
              <input type="email" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-lg bg-white" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Phone</label>
              <input type="tel" value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-lg bg-white" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Role</label>
              <select value={formData.role} onChange={(e) => setFormData({ ...formData, role: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-lg bg-white">
                <option value="user">Customer (user)</option>
                <option value="agent">Agent</option>
                <option value="partner">Partner</option>
                <option value="support_agent">Support Agent</option>
                <option value="content_editor">Content Editor</option>
                <option value="admin">Admin</option>
                <option value="super_admin">Super Admin</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Account Status</label>
              <select value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-lg bg-white">
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Gender</label>
              <select value={formData.gender} onChange={(e) => setFormData({ ...formData, gender: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-lg bg-white">
                <option value="">Not specified</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Date of Birth</label>
              <input type="date" value={formData.dateOfBirth} onChange={(e) => setFormData({ ...formData, dateOfBirth: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-lg bg-white" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Loyalty Points</label>
              <input type="number" min="0" value={formData.loyaltyPoints} onChange={(e) => setFormData({ ...formData, loyaltyPoints: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-lg bg-white" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Reset Password (optional, min 8 chars w/ letter + number)</label>
              <input type="password" minLength={8} placeholder="Leave blank to keep current" value={formData.newPassword} onChange={(e) => setFormData({ ...formData, newPassword: e.target.value })} className="w-full px-3 py-2 text-sm border rounded-lg bg-white" />
            </div>
            <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <input type="text" placeholder="Street Address" value={formData.address.street} onChange={(e) => setFormData({ ...formData, address: { ...formData.address, street: e.target.value } })} className="px-3 py-2 text-sm border rounded-lg bg-white" />
              <input type="text" placeholder="City" value={formData.address.city} onChange={(e) => setFormData({ ...formData, address: { ...formData.address, city: e.target.value } })} className="px-3 py-2 text-sm border rounded-lg bg-white" />
              <input type="text" placeholder="State / Province" value={formData.address.state} onChange={(e) => setFormData({ ...formData, address: { ...formData.address, state: e.target.value } })} className="px-3 py-2 text-sm border rounded-lg bg-white" />
              <input type="text" placeholder="Country" value={formData.address.country} onChange={(e) => setFormData({ ...formData, address: { ...formData.address, country: e.target.value } })} className="px-3 py-2 text-sm border rounded-lg bg-white" />
            </div>
            <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <input
                  id="user-email-verified"
                  type="checkbox"
                  checked={formData.isEmailVerified}
                  onChange={(e) => setFormData({ ...formData, isEmailVerified: e.target.checked })}
                  className="w-4 h-4 text-blue-600 rounded"
                />
                <label htmlFor="user-email-verified" className="text-sm font-medium text-gray-700 cursor-pointer">
                  Mark email as verified
                </label>
              </div>
              {!formData.isEmailVerified && (
                <button
                  type="button"
                  onClick={handleSendOtp}
                  disabled={sendingOtp}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer disabled:opacity-60"
                >
                  {sendingOtp ? 'Sending OTP...' : 'Send Verification OTP Email'}
                </button>
              )}
            </div>
            {otpFeedback && (
              <div className="md:col-span-2 text-xs px-3 py-2 rounded-lg bg-blue-50 text-blue-800 border border-blue-200">
                {otpFeedback}
              </div>
            )}

            {/* Free Booking / Pay-on-Site Restrictions */}
            <div className="md:col-span-2 mt-2 p-4 rounded-xl bg-white border border-blue-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-blue-800">
                  Free Booking / Pay-on-Site Restrictions
                </h4>
                <label className="flex items-center gap-2 text-xs font-semibold text-gray-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(formData.bookingRestrictions?.payOnSiteAllowed)}
                    onChange={(e) => setFormData({
                      ...formData,
                      bookingRestrictions: { ...formData.bookingRestrictions, payOnSiteAllowed: e.target.checked }
                    })}
                    className="w-4 h-4 text-blue-600 rounded"
                  />
                  Allow Pay-on-Site Bookings
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                    Max Unpaid Bookings (blank = global default)
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="Global default"
                    value={formData.bookingRestrictions?.maxUnpaidBookings ?? ''}
                    onChange={(e) => setFormData({
                      ...formData,
                      bookingRestrictions: { ...formData.bookingRestrictions, maxUnpaidBookings: e.target.value }
                    })}
                    className="w-full px-3 py-1.5 text-sm border rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                    Custom Cancellation Buffer — Days Before Supplier Deadline
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Blank = Auto Date Brackets"
                    value={formData.bookingRestrictions?.autoCancelDaysOverride ?? ''}
                    onChange={(e) => setFormData({
                      ...formData,
                      bookingRestrictions: { ...formData.bookingRestrictions, autoCancelDaysOverride: e.target.value }
                    })}
                    className="w-full px-3 py-1.5 text-sm border rounded-lg bg-white"
                  />
                  <p className="text-[10px] text-gray-500 mt-1">
                    Overrides automatic Free Cancellation Date Brackets for this user (H − X days). Leave blank to use automatic brackets.
                  </p>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                  Restriction Note (shown if Pay-on-Site is blocked)
                </label>
                <input
                  type="text"
                  placeholder="Optional reason shown to the user"
                  value={formData.bookingRestrictions?.restrictionNote || ''}
                  onChange={(e) => setFormData({
                    ...formData,
                    bookingRestrictions: { ...formData.bookingRestrictions, restrictionNote: e.target.value }
                  })}
                  className="w-full px-3 py-1.5 text-sm border rounded-lg bg-white"
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-3">
              <h3 className="text-base font-semibold text-gray-900">Personal Information</h3>
              <div className="space-y-2.5 text-sm text-gray-700">
                <div className="flex items-center gap-3">
                  <Phone className="w-4 h-4 text-gray-400" />
                  <span>{activeUser.phone || 'Not provided'}</span>
                </div>
                <div className="flex items-center gap-3">
                  <Calendar className="w-4 h-4 text-gray-400" />
                  <span>{activeUser.dateOfBirth ? new Date(activeUser.dateOfBirth).toLocaleDateString() : 'Not provided'}</span>
                </div>
                <div className="flex items-center gap-3">
                  <User className="w-4 h-4 text-gray-400" />
                  <span className="capitalize">{activeUser.gender || 'Not specified'}</span>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-base font-semibold text-gray-900">Address</h3>
              <div className="flex items-start gap-3 text-sm text-gray-700">
                <MapPin className="w-4 h-4 text-gray-400 mt-0.5" />
                <div>
                  <p>{activeUser.address?.street || 'No street address'}</p>
                  <p>{activeUser.address?.city || 'N/A'}, {activeUser.address?.state || 'N/A'}</p>
                  <p>{activeUser.address?.country || 'N/A'} {activeUser.address?.postalCode ? `- ${activeUser.address.postalCode}` : ''}</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Booking History */}
        <div>
          <h3 className="text-base font-semibold text-gray-900 mb-3">Recent Bookings</h3>
          <div className="space-y-2.5">
            {loadingBookings ? (
              <div className="flex justify-center py-6">
                <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
              </div>
            ) : userBookings.length > 0 ? (
              userBookings.map((booking, index) => (
                <div key={booking._id || index} className="flex items-center justify-between p-3.5 bg-gray-50 rounded-lg">
                  <div className="flex items-center gap-3">
                    <Package className="w-5 h-5 text-blue-600" />
                    <div>
                      <p className="font-medium text-sm">
                        {booking.hotelBooking?.hotelName || booking.hotelName || booking.hotelId?.name || 'Booking'}
                      </p>
                      <p className="text-xs text-gray-500">
                        {booking.createdAt ? new Date(booking.createdAt).toLocaleDateString() : 'N/A'} • Ref: {booking.bookingReference || booking._id?.slice(-8) || 'N/A'}
                      </p>
                    </div>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                    booking.status === 'completed' || booking.status === 'confirmed' ? 
                      'bg-green-100 text-green-800' : 
                    booking.status === 'pending' ? 
                      'bg-yellow-100 text-yellow-800' : 
                      'bg-red-100 text-red-800'
                  }`}>
                    {booking.status || 'pending'}
                  </span>
                </div>
              ))
            ) : (
              <p className="text-gray-500 text-sm text-center py-6 bg-gray-50 rounded-lg">No bookings yet</p>
            )}
          </div>
        </div>

        {/* Statistics */}
        <div className="grid grid-cols-3 gap-4">
          <div className="p-4 bg-blue-50 rounded-lg">
            <p className="text-xs text-gray-600">Total Bookings</p>
            <p className="text-2xl font-bold text-blue-600">{totalBookings}</p>
          </div>
          <div className="p-4 bg-green-50 rounded-lg">
            <p className="text-xs text-gray-600">Total Spent</p>
            <p className="text-2xl font-bold text-green-600">PKR {Number(totalSpent || 0).toLocaleString()}</p>
          </div>
          <div className="p-4 bg-purple-50 rounded-lg">
            <p className="text-xs text-gray-600">Loyalty Points</p>
            <p className="text-2xl font-bold text-purple-600">{activeUser.loyaltyPoints || 0}</p>
          </div>
        </div>
      </div>
    </Modal>
  );
};

// Booking Details Modal
export const BookingDetailsModal = ({ isOpen, onClose, booking }) => {
  const { formatPKR } = useCurrency();
  if (!booking) return null;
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

  const nights = booking.nights || booking.travelDates?.duration || booking.hotelBooking?.rooms?.[0]?.nights || 1;
  
  const bookingData = {
    ...booking,
    bookingReference: booking.bookingReference || booking._id?.slice(-8) || 'N/A',
    createdAt: booking.createdAt || new Date(),
    status: booking.status || 'pending',
    hotelBooking: booking.hotelBooking || {},
    guestInfo: booking.guestInfo || { primaryGuest: {} },
    checkInDate: booking.checkInDate || booking.travelDates?.departureDate || booking.hotelBooking?.checkIn || booking.hotelBooking?.rooms?.[0]?.checkIn,
    checkOutDate: booking.checkOutDate || booking.travelDates?.returnDate || booking.hotelBooking?.checkOut || booking.hotelBooking?.rooms?.[0]?.checkOut,
    nights: nights,
    guests: booking.guests || booking.guestInfo?.totalGuests?.adults || booking.hotelBooking?.rooms?.[0]?.adults || 1,
    totalAmount: booking.totalAmount || booking.pricing?.totalAmount || 0
  };

  const timeline = [
    { status: 'created', label: 'Booking Created', date: bookingData.createdAt, completed: true },
    { status: 'confirmed', label: 'Confirmed', date: bookingData.confirmedAt, completed: bookingData.status !== 'pending' },
    { status: 'checkin', label: 'Check-in', date: bookingData.checkInDate, completed: bookingData.status === 'completed' },
    { status: 'checkout', label: 'Check-out', date: bookingData.checkOutDate, completed: bookingData.status === 'completed' }
  ];

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Booking Details" size="xl">
      <div className="space-y-6">
        {/* Booking Header */}
        <div className="p-6 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-lg">
          <div className="flex items-start justify-between">
            <div>
              <h2 className="text-2xl font-bold text-gray-900">
                {bookingData.hotelBooking?.hotelName || bookingData.hotelBooking?.rooms?.[0]?.hotelName || 'Booking'}
              </h2>
              <p className="text-gray-600">Booking Reference: {bookingData.bookingReference} • {bookingData.nights} Night(s)</p>
              <p className="text-sm text-gray-500 mt-1">
                Created on {new Date(bookingData.createdAt).toLocaleString()}
              </p>
            </div>
            <span className={`px-4 py-2 rounded-full text-sm font-medium ${
              bookingData.status === 'confirmed' ? 'bg-green-100 text-green-800' :
              bookingData.status === 'pending' ? 'bg-yellow-100 text-yellow-800' :
              bookingData.status === 'cancelled' ? 'bg-red-100 text-red-800' :
              'bg-gray-100 text-gray-800'
            }`}>
              {bookingData.status}
            </span>
          </div>
        </div>

        {/* Timeline */}
        <div>
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Booking Timeline</h3>
          <div className="relative">
            {timeline.map((item, index) => (
              <div key={index} className="flex items-start gap-4 mb-6 last:mb-0">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                  item.completed ? 'bg-green-100' : 'bg-gray-100'
                }`}>
                  {item.completed ? (
                    <CheckCircle className="w-5 h-5 text-green-600" />
                  ) : (
                    <Clock className="w-5 h-5 text-gray-400" />
                  )}
                </div>
                <div className="flex-1">
                  <p className="font-medium text-gray-900">{item.label}</p>
                  <p className="text-sm text-gray-500">
                    {item.date ? new Date(item.date).toLocaleString() : 'Pending'}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Guest Information */}
        <div className="grid grid-cols-2 gap-6">
          <div>
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Guest Information</h3>
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <User className="w-5 h-5 text-gray-400" />
                <span>{bookingData.guestInfo?.primaryGuest?.firstName || 'N/A'} {bookingData.guestInfo?.primaryGuest?.lastName || ''}</span>
              </div>
              <div className="flex items-center gap-3">
                <Mail className="w-5 h-5 text-gray-400" />
                <span>{bookingData.guestInfo?.primaryGuest?.email || 'N/A'}</span>
              </div>
              <div className="flex items-center gap-3">
                <Phone className="w-5 h-5 text-gray-400" />
                <span>{bookingData.guestInfo?.primaryGuest?.phone || 'N/A'}</span>
              </div>
            </div>
          </div>

          <div>
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Booking Details</h3>
            <div className="space-y-3">
              <div className="flex justify-between">
                <span className="text-gray-600">Check-in:</span>
                <span className="font-medium">{bookingData.checkInDate ? new Date(bookingData.checkInDate).toLocaleDateString() : 'N/A'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Check-out:</span>
                <span className="font-medium">{bookingData.checkOutDate ? new Date(bookingData.checkOutDate).toLocaleDateString() : 'N/A'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Nights:</span>
                <span className="font-medium">{bookingData.nights}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Guests:</span>
                <span className="font-medium">{bookingData.guests}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Room Details */}
        <div>
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Room Details</h3>
          {bookingData.hotelBooking?.rooms?.map((room, index) => {
            const roomAmount = parseFloat(room.net || room.netPrice || room.sellingPrice || 0);
            return (
              <div key={index} className="p-4 bg-gray-50 rounded-lg mb-3">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="font-medium text-gray-900">{room.roomName}</p>
                    <p className="text-sm text-gray-600">{room.boardName}</p>
                    <p className="text-sm text-gray-500 mt-1">
                      {room.adults} Adult(s) {room.children > 0 && `• ${room.children} Child(ren)`}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-bold text-blue-600">
                      {formatPKR ? formatPKR(roomAmount, bookingCurrency, false) : `${bookingCurrency} ${roomAmount.toFixed(2)}`}
                    </p>
                    {bookingCurrency !== 'PKR' && roomAmount > 0 && (
                      <p className="text-xs text-gray-400">({bookingCurrency} {roomAmount.toFixed(2)})</p>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Payment Information */}
        <div className="p-6 bg-gray-50 rounded-lg">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Payment Information</h3>
          <div className="space-y-2">
            <div className="flex justify-between">
              <span className="text-gray-600">Payment Method:</span>
              <span className="font-medium">
                {bookingData.hotelBooking?.rooms?.[0]?.paymentType === 'AT_WEB' ? 'Credit Card' : 'Pay at Office'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Payment Status:</span>
              <span className={`font-medium ${
                bookingData.status === 'confirmed' ? 'text-green-600' : 'text-yellow-600'
              }`}>
                {bookingData.status === 'confirmed' ? 'Paid' : 'Pending'}
              </span>
            </div>
            <div className="flex justify-between text-lg font-bold pt-2 border-t">
              <span>Total Amount:</span>
              <span className="text-blue-600">
                {booking.currencyConversion?.totalPKR
                  ? `PKR ${Math.round(booking.currencyConversion.totalPKR).toLocaleString('en-PK')}`
                  : (formatPKR ? formatPKR(bookingData.totalAmount, bookingCurrency, true) : `PKR ${bookingData.totalAmount?.toLocaleString()}`)}
                {bookingCurrency !== 'PKR' && (
                  <span className="text-sm text-gray-500 font-normal ml-2">({bookingCurrency} {Number(booking.currencyConversion?.originalAmount || bookingData.totalAmount || 0).toFixed(2)})</span>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-3">
          <button className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center justify-center gap-2">
            <Download className="w-4 h-4" />
            Download Voucher
          </button>
          <button className="flex-1 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 flex items-center justify-center gap-2">
            <Mail className="w-4 h-4" />
            Send Email
          </button>
        </div>
      </div>
    </Modal>
  );
};
