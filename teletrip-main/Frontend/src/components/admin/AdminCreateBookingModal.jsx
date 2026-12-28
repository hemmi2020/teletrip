import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription
} from '../ui/dialog';
import { AdminDashboardAPI } from '../../services/adminApi';
import { setOnBehalfUser, getOnBehalfDisplayName } from '../../utils/onBehalfSession';
import {
  Search, UserPlus, Globe, FilePlus2, CheckCircle2, Loader2, ArrowRight, User, X,
  Building2, Compass, Car, Package
} from 'lucide-react';

export const AdminCreateBookingModal = ({ open, onOpenChange, onCreated, showToast }) => {
  const navigate = useNavigate();
  const [mode, setMode] = useState('live'); // 'live' | 'manual'
  const [userSearch, setUserSearch] = useState('');
  const [userResults, setUserResults] = useState([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [selectedUser, setSelectedUser] = useState(null);
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [quickCreating, setQuickCreating] = useState(false);
  const [newUser, setNewUser] = useState({
    firstname: '',
    lastname: '',
    email: '',
    phone: '',
    sendWelcomeEmail: true,
  });

  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    bookingType: 'hotel',
    hotelName: '',
    destination: '',
    roomName: 'Standard Room',
    boardName: 'Room Only',
    checkIn: '',
    checkOut: '',
    adults: 2,
    children: 0,
    infants: 0,
    roomsCount: 1,
    totalAmountPKR: '',
    paymentStatus: 'unpaid',
    paymentMethod: 'pay_on_site',
    supplierReference: '',
    hotelConfirmationNumber: '',
    isFreeCancellation: false,
    cancellationDeadline: '',
    specialRequests: '',
    sendEmail: true,
    // Activity fields
    activityDate: '',
    modalityName: '',
    // Transfer fields
    vehicleName: '',
    transferType: 'PRIVATE',
    pickupLocation: '',
    dropoffLocation: '',
    pickupDate: '',
    pickupTime: '10:00',
  });

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(async () => {
      setSearchingUsers(true);
      try {
        const res = await AdminDashboardAPI.getUsers({ search: userSearch.trim(), limit: 8 });
        if (res?.success) {
          const docs = res.data?.docs || res.data?.users || res.data || [];
          setUserResults(Array.isArray(docs) ? docs : []);
        }
      } catch {
        // ignore search errors
      } finally {
        setSearchingUsers(false);
      }
    }, 280);
    return () => clearTimeout(timer);
  }, [userSearch, open]);

  const handleQuickCreateUser = async (e) => {
    e.preventDefault();
    if (!newUser.firstname.trim() || !newUser.email.trim()) {
      showToast?.('First name and email are required', 'error');
      return;
    }
    setQuickCreating(true);
    try {
      const res = await AdminDashboardAPI.quickCreateUser(newUser);
      if (res?.success && res.data) {
        setSelectedUser(res.data);
        setShowQuickCreate(false);
        showToast?.(
          res.existed ? 'Selected existing customer account' : 'Customer account created',
          'success'
        );
      } else {
        showToast?.(res?.error || 'Could not create customer account', 'error');
      }
    } finally {
      setQuickCreating(false);
    }
  };

  const handleLaunchLiveSearch = () => {
    if (!selectedUser) {
      showToast?.('Please select or create a customer first', 'error');
      return;
    }
    setOnBehalfUser(selectedUser);
    onOpenChange?.(false);
    navigate('/home');
  };

  const handleCreateManual = async (e) => {
    e.preventDefault();
    if (!selectedUser) {
      showToast?.('Please select or create a customer first', 'error');
      return;
    }
    const serviceTitle = form.bookingType === 'transfer'
      ? (form.vehicleName.trim() || form.hotelName.trim())
      : form.hotelName.trim();
    if (!serviceTitle || !form.totalAmountPKR || Number(form.totalAmountPKR) <= 0) {
      showToast?.('Enter a property/service name and valid PKR amount', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await AdminDashboardAPI.createManualBooking({
        userId: selectedUser._id,
        ...form,
        hotelName: serviceTitle,
        totalAmountPKR: Number(form.totalAmountPKR),
      });
      if (res?.success) {
        showToast?.(`Booking ${res.data?.bookingReference || ''} created for ${selectedUser.email}`, 'success');
        setForm((p) => ({
          ...p,
          hotelName: '',
          vehicleName: '',
          destination: '',
          modalityName: '',
          pickupLocation: '',
          dropoffLocation: '',
          totalAmountPKR: '',
          supplierReference: '',
          hotelConfirmationNumber: '',
          specialRequests: '',
        }));
        onCreated?.(res.data);
        onOpenChange?.(false);
      } else {
        showToast?.(res?.error || 'Failed to create manual booking', 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-0 rounded-2xl border border-slate-200/80 bg-white">
        <div className="p-5 sm:p-6 border-b border-slate-100">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900 tracking-tight">
              Create Booking on Behalf of Customer
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 mt-0.5">
              Select or quick-create a customer, then book live on the storefront or enter a manual/concierge reservation.
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Shared Customer Picker */}
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-blue-600" />
                1. Target Customer Account
              </span>
              <button
                type="button"
                onClick={() => setShowQuickCreate((prev) => !prev)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white border border-slate-200 hover:border-blue-300 text-blue-600 transition cursor-pointer"
              >
                <UserPlus className="w-3 h-3" />
                <span>{showQuickCreate ? 'Search Existing' : 'Quick-Create Customer'}</span>
              </button>
            </div>

            {selectedUser ? (
              <div className="flex items-center justify-between gap-3 bg-white border border-emerald-200 rounded-xl px-3.5 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-[#1F6A5B] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{getOnBehalfDisplayName(selectedUser)}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {selectedUser.email} {selectedUser.phone ? `· ${selectedUser.phone}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedUser(null)}
                  className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                  title="Change customer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : showQuickCreate ? (
              <form onSubmit={handleQuickCreateUser} className="space-y-3 bg-white border border-slate-200 rounded-xl p-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    placeholder="First name *"
                    value={newUser.firstname}
                    onChange={(e) => setNewUser((p) => ({ ...p, firstname: e.target.value }))}
                    className="px-3 py-2 text-xs rounded-xl"
                    required
                  />
                  <input
                    type="text"
                    placeholder="Last name"
                    value={newUser.lastname}
                    onChange={(e) => setNewUser((p) => ({ ...p, lastname: e.target.value }))}
                    className="px-3 py-2 text-xs rounded-xl"
                  />
                  <input
                    type="email"
                    placeholder="Email address *"
                    value={newUser.email}
                    onChange={(e) => setNewUser((p) => ({ ...p, email: e.target.value }))}
                    className="px-3 py-2 text-xs rounded-xl"
                    required
                  />
                  <input
                    type="text"
                    placeholder="Phone (+92...)"
                    value={newUser.phone}
                    onChange={(e) => setNewUser((p) => ({ ...p, phone: e.target.value }))}
                    className="px-3 py-2 text-xs rounded-xl"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newUser.sendWelcomeEmail}
                      onChange={(e) => setNewUser((p) => ({ ...p, sendWelcomeEmail: e.target.checked }))}
                    />
                    <span>Send welcome & login email</span>
                  </label>
                  <button
                    type="submit"
                    disabled={quickCreating}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold bg-[#0f172a] hover:bg-slate-800 text-white disabled:opacity-50 cursor-pointer"
                  >
                    {quickCreating && <Loader2 className="w-3 h-3 animate-spin" />}
                    <span>Create & Select</span>
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search customer by name, email, or phone..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-white"
                  />
                </div>
                <div className="max-h-40 overflow-y-auto bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
                  {searchingUsers ? (
                    <div className="p-3 text-center text-xs text-slate-400 flex items-center justify-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Searching...
                    </div>
                  ) : userResults.length === 0 ? (
                    <div className="p-3 text-center text-xs text-slate-400">
                      No matching customers. Use &quot;Quick-Create Customer&quot; above.
                    </div>
                  ) : (
                    userResults.map((u) => (
                      <button
                        key={u._id}
                        type="button"
                        onClick={() => setSelectedUser(u)}
                        className="w-full text-left px-3 py-2 hover:bg-blue-50/60 transition flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">{getOnBehalfDisplayName(u)}</p>
                          <p className="text-[11px] text-slate-500 truncate">{u.email}</p>
                        </div>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 shrink-0">
                          Select
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Mode Switcher */}
          <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-full border border-slate-200/70">
            <button
              type="button"
              onClick={() => setMode('live')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                mode === 'live' ? 'bg-[#0f172a] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Live Storefront Search</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('manual')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                mode === 'manual' ? 'bg-[#0f172a] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Manual / Concierge Entry</span>
            </button>
          </div>

          {mode === 'live' ? (
            <div className="rounded-2xl border border-blue-200/80 bg-blue-50/40 p-5 space-y-3">
              <h4 className="text-sm font-bold text-slate-900">Book live Hotelbeds inventory for this customer</h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                Opens the real Telitrip storefront with a persistent <strong>Booking on behalf of</strong> banner.
                Search Hotels, Activities, or Transfers normally — at Checkout you can choose <strong>Unpaid / Pay-Later</strong> (customer gets a Pay Now button in their dashboard) or <strong>Paid / Offline Confirmed</strong> (voucher issued immediately).
              </p>
              <button
                type="button"
                disabled={!selectedUser}
                onClick={handleLaunchLiveSearch}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 transition cursor-pointer"
              >
                <span>Launch Live Search for Customer</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <form onSubmit={handleCreateManual} className="space-y-4">
              {/* Visual Booking Type Selector */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  2. Service Type
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'hotel', label: 'Hotel', icon: Building2, active: 'bg-blue-50 border-blue-400 text-blue-700' },
                    { id: 'activity', label: 'Activity', icon: Compass, active: 'bg-purple-50 border-purple-400 text-purple-700' },
                    { id: 'transfer', label: 'Transfer', icon: Car, active: 'bg-cyan-50 border-cyan-400 text-cyan-700' },
                    { id: 'package', label: 'Package', icon: Package, active: 'bg-emerald-50 border-emerald-400 text-emerald-700' },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const selected = form.bookingType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, bookingType: opt.id }))}
                        className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors active:scale-[0.96] cursor-pointer ${
                          selected ? opt.active : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                {form.bookingType === 'transfer' ? (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Vehicle / Service Name *</label>
                    <input
                      type="text"
                      value={form.vehicleName}
                      onChange={(e) => setForm((p) => ({ ...p, vehicleName: e.target.value, hotelName: e.target.value }))}
                      placeholder="e.g. Private Sedan / Executive Van"
                      className="w-full px-3 py-2 text-xs rounded-xl"
                      required
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {form.bookingType === 'activity' ? 'Activity / Experience Name *' : 'Property / Service Name *'}
                    </label>
                    <input
                      type="text"
                      value={form.hotelName}
                      onChange={(e) => setForm((p) => ({ ...p, hotelName: e.target.value }))}
                      placeholder={form.bookingType === 'activity' ? 'e.g. Desert Safari Dubai' : 'e.g. Landmark Grand Hotel'}
                      className="w-full px-3 py-2 text-xs rounded-xl"
                      required
                    />
                  </div>
                )}

                {form.bookingType === 'activity' && (
                  <>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Destination / City</label>
                      <input
                        type="text"
                        value={form.destination}
                        onChange={(e) => setForm((p) => ({ ...p, destination: e.target.value }))}
                        placeholder="e.g. Dubai"
                        className="w-full px-3 py-2 text-xs rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Modality / Option Name</label>
                      <input
                        type="text"
                        value={form.modalityName}
                        onChange={(e) => setForm((p) => ({ ...p, modalityName: e.target.value }))}
                        placeholder="e.g. Evening Tour with BBQ Dinner"
                        className="w-full px-3 py-2 text-xs rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Activity Date</label>
                      <input
                        type="date"
                        value={form.activityDate}
                        onChange={(e) => setForm((p) => ({ ...p, activityDate: e.target.value }))}
                        className="w-full px-3 py-2 text-xs rounded-xl"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Adults</label>
                        <input
                          type="number"
                          min="1"
                          value={form.adults}
                          onChange={(e) => setForm((p) => ({ ...p, adults: Math.max(1, Number(e.target.value) || 1) }))}
                          className="w-full px-3 py-2 text-xs rounded-xl tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Children</label>
                        <input
                          type="number"
                          min="0"
                          value={form.children}
                          onChange={(e) => setForm((p) => ({ ...p, children: Math.max(0, Number(e.target.value) || 0) }))}
                          className="w-full px-3 py-2 text-xs rounded-xl tabular-nums"
                        />
                      </div>
                    </div>
                  </>
                )}

                {form.bookingType === 'transfer' && (
                  <>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Transfer Type</label>
                      <select
                        value={form.transferType}
                        onChange={(e) => setForm((p) => ({ ...p, transferType: e.target.value }))}
                        className="w-full px-3 py-2 text-xs rounded-xl"
                      >
                        <option value="PRIVATE">Private</option>
                        <option value="SHARED">Shared</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pickup Location</label>
                      <input
                        type="text"
                        value={form.pickupLocation}
                        onChange={(e) => setForm((p) => ({ ...p, pickupLocation: e.target.value }))}
                        placeholder="e.g. DXB Airport Terminal 3"
                        className="w-full px-3 py-2 text-xs rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Drop-off Location</label>
                      <input
                        type="text"
                        value={form.dropoffLocation}
                        onChange={(e) => setForm((p) => ({ ...p, dropoffLocation: e.target.value }))}
                        placeholder="e.g. Atlantis, The Palm"
                        className="w-full px-3 py-2 text-xs rounded-xl"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pickup Date</label>
                        <input
                          type="date"
                          value={form.pickupDate}
                          onChange={(e) => setForm((p) => ({ ...p, pickupDate: e.target.value }))}
                          className="w-full px-3 py-2 text-xs rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pickup Time</label>
                        <input
                          type="time"
                          value={form.pickupTime}
                          onChange={(e) => setForm((p) => ({ ...p, pickupTime: e.target.value }))}
                          className="w-full px-3 py-2 text-xs rounded-xl"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Adults</label>
                        <input
                          type="number"
                          min="1"
                          value={form.adults}
                          onChange={(e) => setForm((p) => ({ ...p, adults: Math.max(1, Number(e.target.value) || 1) }))}
                          className="w-full px-3 py-2 text-xs rounded-xl tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Children</label>
                        <input
                          type="number"
                          min="0"
                          value={form.children}
                          onChange={(e) => setForm((p) => ({ ...p, children: Math.max(0, Number(e.target.value) || 0) }))}
                          className="w-full px-3 py-2 text-xs rounded-xl tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Infants</label>
                        <input
                          type="number"
                          min="0"
                          value={form.infants}
                          onChange={(e) => setForm((p) => ({ ...p, infants: Math.max(0, Number(e.target.value) || 0) }))}
                          className="w-full px-3 py-2 text-xs rounded-xl tabular-nums"
                        />
                      </div>
                    </div>
                  </>
                )}

                {(form.bookingType === 'hotel' || form.bookingType === 'package') && (
                  <>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Destination / City</label>
                      <input
                        type="text"
                        value={form.destination}
                        onChange={(e) => setForm((p) => ({ ...p, destination: e.target.value }))}
                        placeholder="e.g. Dubai"
                        className="w-full px-3 py-2 text-xs rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Check-In Date</label>
                      <input
                        type="date"
                        value={form.checkIn}
                        onChange={(e) => setForm((p) => ({ ...p, checkIn: e.target.value }))}
                        className="w-full px-3 py-2 text-xs rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Check-Out Date</label>
                      <input
                        type="date"
                        value={form.checkOut}
                        onChange={(e) => setForm((p) => ({ ...p, checkOut: e.target.value }))}
                        className="w-full px-3 py-2 text-xs rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Room / Service Detail</label>
                      <input
                        type="text"
                        value={form.roomName}
                        onChange={(e) => setForm((p) => ({ ...p, roomName: e.target.value }))}
                        className="w-full px-3 py-2 text-xs rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Board Basis</label>
                      <input
                        type="text"
                        value={form.boardName}
                        onChange={(e) => setForm((p) => ({ ...p, boardName: e.target.value }))}
                        placeholder="Room Only / Bed & Breakfast"
                        className="w-full px-3 py-2 text-xs rounded-xl"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Adults</label>
                        <input
                          type="number"
                          min="1"
                          value={form.adults}
                          onChange={(e) => setForm((p) => ({ ...p, adults: Math.max(1, Number(e.target.value) || 1) }))}
                          className="w-full px-3 py-2 text-xs rounded-xl tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Children</label>
                        <input
                          type="number"
                          min="0"
                          value={form.children}
                          onChange={(e) => setForm((p) => ({ ...p, children: Math.max(0, Number(e.target.value) || 0) }))}
                          className="w-full px-3 py-2 text-xs rounded-xl tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">Rooms</label>
                        <input
                          type="number"
                          min="1"
                          value={form.roomsCount}
                          onChange={(e) => setForm((p) => ({ ...p, roomsCount: Math.max(1, Number(e.target.value) || 1) }))}
                          className="w-full px-3 py-2 text-xs rounded-xl tabular-nums"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">HCN (Admin Only)</label>
                      <input
                        type="text"
                        value={form.hotelConfirmationNumber}
                        onChange={(e) => setForm((p) => ({ ...p, hotelConfirmationNumber: e.target.value }))}
                        placeholder="Optional Hotel Confirmation No."
                        className="w-full px-3 py-2 text-xs rounded-xl"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Total Retail Price (PKR) *</label>
                  <input
                    type="number"
                    min="1"
                    value={form.totalAmountPKR}
                    onChange={(e) => setForm((p) => ({ ...p, totalAmountPKR: e.target.value }))}
                    placeholder="e.g. 85000"
                    className="w-full px-3 py-2 text-xs rounded-xl tabular-nums"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Supplier Reference</label>
                  <input
                    type="text"
                    value={form.supplierReference}
                    onChange={(e) => setForm((p) => ({ ...p, supplierReference: e.target.value }))}
                    placeholder="Optional (auto-generated if blank)"
                    className="w-full px-3 py-2 text-xs rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Payment Status</label>
                  <select
                    value={form.paymentStatus}
                    onChange={(e) => setForm((p) => ({ ...p, paymentStatus: e.target.value }))}
                    className="w-full px-3 py-2 text-xs rounded-xl"
                  >
                    <option value="unpaid">Unpaid / Pay-Later (Pay Now in Dashboard)</option>
                    <option value="paid">Paid / Offline Settled (Voucher Ready)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Cancellation Deadline</label>
                  <input
                    type="datetime-local"
                    value={form.cancellationDeadline}
                    onChange={(e) => setForm((p) => ({
                      ...p,
                      cancellationDeadline: e.target.value,
                      isFreeCancellation: Boolean(e.target.value)
                    }))}
                    className="w-full px-3 py-2 text-xs rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Special Requests / Notes</label>
                <textarea
                  rows={2}
                  value={form.specialRequests}
                  onChange={(e) => setForm((p) => ({ ...p, specialRequests: e.target.value }))}
                  className="w-full px-3 py-2 text-xs rounded-xl"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <div className="space-y-1">
                  <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.sendEmail}
                      onChange={(e) => setForm((p) => ({ ...p, sendEmail: e.target.checked }))}
                    />
                    <span>Email booking / payment link to customer</span>
                  </label>
                  {selectedUser && Number(form.totalAmountPKR) > 0 && (
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      Summary: <strong className="text-slate-800">PKR {Number(form.totalAmountPKR).toLocaleString()}</strong> &middot;{' '}
                      <span className={form.paymentStatus === 'paid' ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                        {form.paymentStatus === 'paid' ? 'Paid' : 'Unpaid'}
                      </span>{' '}
                      &middot; {selectedUser.email}
                    </p>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={submitting || !selectedUser}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full text-xs font-semibold bg-[#0f172a] hover:bg-slate-800 text-white disabled:opacity-50 cursor-pointer"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Create & Assign Booking</span>
                </button>
              </div>
              </div>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default AdminCreateBookingModal;
