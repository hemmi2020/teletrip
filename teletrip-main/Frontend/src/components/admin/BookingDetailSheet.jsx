import React, { useState, useEffect } from 'react';
import {
  Dialog, DialogContent, DialogTitle, DialogDescription
} from '../ui/dialog';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { getBookingStatusConfig, getPaymentStatusConfig } from '../../lib/stateMachines';
import {
  getBookingReference,
  getSupplierReference,
  getBookingGuest,
  getEffectivePaymentStatus,
  getBookingPricing,
  getCancellationDeadline,
  getAutoCancelInfo,
  isBookingInactive as checkBookingInactive
} from '../../lib/bookingDisplay';
import { AdminDashboardAPI } from '../../services/adminApi';
import {
  User, Calendar, DollarSign, ShieldCheck, Clock, Copy, Check,
  AlertTriangle, FileText, CheckCircle2, Printer, Send, CreditCard,
  Loader2, LayoutGrid, Sliders, Mail, Code2
} from 'lucide-react';

const DEFAULT_HCN_MESSAGE =
  'Please show this Hotel Confirmation Number (HCN) at the hotel reception upon arrival to fast-track your check-in and ensure smooth entry.';

const DRAWER_TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutGrid },
  { id: 'actions', label: 'Payment & Actions', icon: Sliders },
  { id: 'hcn', label: 'HCN Email', icon: Mail },
  { id: 'raw', label: 'Raw JSON', icon: Code2 }
];

export const BookingDetailSheet = ({
  booking,
  open,
  initialTab = 'overview',
  onOpenChange,
  onStatusTransition,
  onOpenVoucher,
  onHcnSent,
  onPayOnSiteConfirmed,
  showToast
}) => {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [copiedRef, setCopiedRef] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [transitionError, setTransitionError] = useState('');
  const [pendingAction, setPendingAction] = useState(null);
  const [adminNote, setAdminNote] = useState('');
  const [simulatingCancellation, setSimulatingCancellation] = useState(false);
  const [simulationResult, setSimulationResult] = useState(null);
  const [hcnInput, setHcnInput] = useState('');
  const [hcnRecipient, setHcnRecipient] = useState('');
  const [hcnMessage, setHcnMessage] = useState(DEFAULT_HCN_MESSAGE);
  const [sendingHcn, setSendingHcn] = useState(false);
  const [confirmingPayOnSite, setConfirmingPayOnSite] = useState(false);
  const [payOnSiteMethod, setPayOnSiteMethod] = useState('cash');
  const [payOnSiteNote, setPayOnSiteNote] = useState('');

  // Reset all transient state whenever the inspected booking changes
  useEffect(() => {
    if (!booking) return;
    const guest = getBookingGuest(booking);
    setHcnInput(booking.hotelBooking?.hotelConfirmationNumber || '');
    setHcnRecipient(guest.email || '');
    setHcnMessage(DEFAULT_HCN_MESSAGE);
    setTransitionError('');
    setPendingAction(null);
    setAdminNote('');
    setSimulationResult(null);
    setPayOnSiteNote('');
    setCopiedRef(false);
    setCopiedJson(false);
    setActiveTab(initialTab || 'overview');
  }, [booking?._id, initialTab]);

  // Keep HCN synced if parent updates it after sending
  useEffect(() => {
    if (booking?.hotelBooking?.hotelConfirmationNumber) {
      setHcnInput(booking.hotelBooking.hotelConfirmationNumber);
    }
  }, [booking?.hotelBooking?.hotelConfirmationNumber]);

  if (!booking) return null;

  const payOnSitePayment = booking.payOnSitePayment || null;
  const isPayOnSiteBooking =
    Boolean(payOnSitePayment) || booking.payment?.method === 'pay_on_site';
  const inactive = checkBookingInactive(booking);
  const paymentStatus = getEffectivePaymentStatus(booking);
  const isPaid = paymentStatus === 'completed';

  const statusConfig = getBookingStatusConfig(booking.status);
  const paymentConfig = getPaymentStatusConfig(paymentStatus);
  const pnr = getBookingReference(booking);
  const supplierRef = getSupplierReference(booking);
  const guest = getBookingGuest(booking);
  const pricing = getBookingPricing(booking);
  const cancellationDeadline = getCancellationDeadline(booking);
  const autoCancel = getAutoCancelInfo(booking);

  const hotelName =
    booking.hotelBooking?.hotel?.name ||
    booking.hotelName ||
    booking.backup?.hotelbedsBookingData?.booking?.hotel?.name ||
    'Hotel Reservation';

  const roomName =
    booking.hotelBooking?.rooms?.[0]?.name ||
    booking.roomType ||
    'Standard Room';

  const checkIn = booking.hotelBooking?.checkIn || booking.checkIn;
  const checkOut = booking.hotelBooking?.checkOut || booking.checkOut;
  const cancellationPolicies = booking.hotelBooking?.rooms?.[0]?.cancellationPolicies || [];
  const hbBooking = booking.backup?.hotelbedsBookingData?.booking || null;

  const handleCopyRef = () => {
    navigator.clipboard.writeText(String(pnr));
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 1800);
  };

  const handleCopyJson = () => {
    navigator.clipboard.writeText(JSON.stringify(booking, null, 2));
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 1800);
  };

  const handleSendHcn = async (e) => {
    e?.preventDefault();
    if (!hcnInput.trim()) {
      showToast?.('Please enter a Hotel Confirmation Number (HCN)', 'error');
      return;
    }
    if (!hcnRecipient.trim()) {
      showToast?.('Recipient email address is required', 'error');
      return;
    }
    setSendingHcn(true);
    try {
      const res = await AdminDashboardAPI.sendBookingHcnEmail(booking._id, {
        hcn: hcnInput.trim(),
        customMessage: hcnMessage.trim(),
        recipientEmail: hcnRecipient.trim()
      });
      if (res.success) {
        showToast?.(res.message || `HCN email sent to ${hcnRecipient.trim()}`, 'success');
        onHcnSent?.(res.data?.booking);
      } else {
        showToast?.(res.error || 'Failed to send HCN email', 'error');
      }
    } catch (err) {
      showToast?.(err?.message || 'Failed to send HCN email', 'error');
    } finally {
      setSendingHcn(false);
    }
  };

  const handleConfirmPayOnSite = async () => {
    if (!payOnSitePayment?._id) {
      showToast?.('No linked Pay-on-Site payment record found for this booking.', 'error');
      return;
    }
    setConfirmingPayOnSite(true);
    try {
      const res = await AdminDashboardAPI.markPayOnSiteAsPaid(payOnSitePayment._id, {
        paymentMethod: payOnSiteMethod,
        notes: payOnSiteNote
      });
      if (res.success) {
        const ref = res.data?.hotelbedsReference;
        showToast?.(
          ref
            ? `Payment confirmed! Hotelbeds Ref: ${ref}`
            : 'Pay-on-Site payment marked as paid successfully.',
          'success'
        );
        setPayOnSiteNote('');
        onPayOnSiteConfirmed?.(res.data);
      } else {
        showToast?.(res.error || 'Failed to confirm Pay-on-Site payment.', 'error');
      }
    } catch (err) {
      showToast?.(err?.message || 'Failed to confirm Pay-on-Site payment.', 'error');
    } finally {
      setConfirmingPayOnSite(false);
    }
  };

  const handleSimulateCancellation = async () => {
    if (!supplierRef) {
      showToast?.('This booking has not been confirmed on Hotelbeds yet.', 'error');
      return;
    }
    setSimulatingCancellation(true);
    setSimulationResult(null);
    try {
      const res = await AdminDashboardAPI.simulateBookingCancellation(supplierRef);
      if (res.success && res.data) {
        setSimulationResult(res.data);
        showToast?.('Bedsonline cancellation simulation retrieved successfully', 'success');
      } else {
        showToast?.(res.error || 'Failed to simulate cancellation', 'error');
      }
    } catch (err) {
      showToast?.(err.message || 'Simulation error', 'error');
    } finally {
      setSimulatingCancellation(false);
    }
  };

  const executeTransition = async (action) => {
    try {
      setTransitioning(true);
      setTransitionError('');
      await onStatusTransition(booking._id, action.targetStatus, adminNote);
      showToast?.(`Booking status updated to ${action.targetStatus}`, 'success');
      setAdminNote('');
      setPendingAction(null);
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || 'Transition failed';
      setTransitionError(msg);
      showToast?.(msg, 'error');
    } finally {
      setTransitioning(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-full max-w-3xl max-h-[90vh] overflow-hidden p-0 flex flex-col bg-white rounded-2xl border border-slate-200 shadow-2xl"
      >
        {/* Sticky Header */}
        <div className="p-5 pb-0 border-b border-slate-200 bg-slate-50/80 shrink-0">
          <div className="flex items-start justify-between gap-4 pr-8">
            <div className="min-w-0">
              <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={handleCopyRef}
                  className="inline-flex items-center gap-1.5 text-xs font-mono font-bold px-2 py-0.5 rounded bg-slate-200/80 hover:bg-slate-200 text-slate-900 tabular-nums transition-colors cursor-pointer"
                  title="Copy booking reference"
                >
                  <span>{pnr}</span>
                  {copiedRef ? (
                    <Check className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <Copy className="w-3 h-3 text-slate-500" />
                  )}
                </button>
                <span
                  className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold border ${statusConfig.badgeClass}`}
                >
                  {statusConfig.label}
                </span>
                <span
                  className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold border ${paymentConfig.badgeClass}`}
                >
                  Payment: {paymentConfig.label}
                </span>
                {autoCancel && (
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-semibold border tabular-nums ${
                      autoCancel.isOverdue || autoCancel.isUrgent
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}
                  >
                    <Clock className="w-3 h-3" />
                    {autoCancel.label}
                  </span>
                )}
              </div>
              <DialogTitle className="text-lg font-extrabold text-slate-900 tracking-tight truncate">
                {hotelName}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500 mt-0.5 truncate">
                {guest.name}
                {guest.email ? ` • ${guest.email}` : ''}
              </DialogDescription>
            </div>

            {onOpenVoucher && (
              <Button
                variant="outline"
                size="sm"
                disabled={!isPaid || inactive}
                onClick={() => onOpenVoucher(booking)}
                className="shrink-0 flex items-center gap-1.5 text-xs font-semibold cursor-pointer active:scale-[0.96] transition-transform disabled:opacity-45"
                title={
                  inactive
                    ? 'Voucher unavailable for cancelled/expired bookings'
                    : isPaid
                      ? 'Open printable voucher'
                      : 'Voucher unlocks once payment is completed'
                }
              >
                <Printer className="w-3.5 h-3.5" />
                Voucher
              </Button>
            )}
          </div>

          {/* Drawer Tabs */}
          <div className="flex items-center gap-1 mt-4 overflow-x-auto scrollbar-none">
            {DRAWER_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'border-blue-600 text-blue-600 bg-white/70 rounded-t-lg'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                  {tab.id === 'hcn' && booking.hotelBooking?.hotelConfirmationNumber && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Tab Content */}
        <div className="p-5 space-y-5 flex-1 overflow-y-auto text-sm text-slate-700">
          {activeTab === 'overview' && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Guest Information */}
              <div className="rounded-xl border border-slate-200/90 p-4 bg-white shadow-2xs">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-blue-600" />
                  Guest Contact Details
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400 block">Lead Guest</span>
                    <span className="font-bold text-slate-900 text-sm">{guest.name}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Email Address</span>
                    <span className="font-semibold text-slate-900 truncate block">
                      {guest.email || 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Phone Number</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {guest.phone || 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Rooms</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {booking.hotelBooking?.rooms?.length || 1} Room(s)
                    </span>
                  </div>
                </div>
              </div>

              {/* Stay & Room Details */}
              <div className="rounded-xl border border-slate-200/90 p-4 bg-white shadow-2xs">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-blue-600" />
                  Reservation &amp; Room Specs
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400 block">Check-In</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {checkIn
                        ? new Date(checkIn).toLocaleDateString(undefined, {
                            weekday: 'short',
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric'
                          })
                        : 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Check-Out</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {checkOut
                        ? new Date(checkOut).toLocaleDateString(undefined, {
                            weekday: 'short',
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric'
                          })
                        : 'N/A'}
                    </span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-slate-400 block">Room Category</span>
                    <span className="font-semibold text-slate-900">{roomName}</span>
                  </div>
                </div>
              </div>
              </div>

              {/* Financial Breakdown */}
              <div className="rounded-xl border border-slate-200/90 p-4 bg-white shadow-2xs">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <DollarSign className="w-3.5 h-3.5 text-blue-600" />
                    Financial &amp; Currency Reconciliation
                  </h4>
                  {pricing.exchangeRate && (
                    <span className="text-[10px] font-mono font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded tabular-nums">
                      1 {pricing.supplierCurrency} = {pricing.exchangeRate.toFixed(2)} PKR
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <span className="text-slate-400 block text-[11px]">Customer Total</span>
                    <span className="text-base font-extrabold text-blue-700 tabular-nums">
                      PKR {pricing.totalPKR.toLocaleString()}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                    <span className="text-slate-400 block text-[11px]">Supplier Net Cost</span>
                    <span className="text-base font-bold text-slate-800 tabular-nums">
                      {pricing.supplierNet > 0
                        ? `${pricing.supplierCurrency} ${pricing.supplierNet}`
                        : '—'}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 col-span-2 sm:col-span-1">
                    <span className="text-slate-400 block text-[11px]">Estimated Margin</span>
                    <span
                      className={`text-base font-bold tabular-nums ${
                        pricing.marginPKR == null
                          ? 'text-slate-500'
                          : pricing.marginPKR >= 0
                            ? 'text-emerald-600'
                            : 'text-rose-600'
                      }`}
                    >
                      {pricing.marginPKR != null
                        ? `PKR ${pricing.marginPKR.toLocaleString()}`
                        : '—'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Unified Cancellation Deadlines & Hotelbeds Snapshot */}
              <div className="rounded-xl border border-amber-200/90 p-4 bg-amber-50/30 shadow-2xs space-y-3">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  Cancellation Deadlines &amp; Hotelbeds Snapshot
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[11px]">Real Hotelbeds Deadline</span>
                    <span className="font-bold text-slate-900 tabular-nums">
                      {cancellationDeadline
                        ? new Date(cancellationDeadline).toLocaleString()
                        : 'Not specified / NRF'}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[11px]">Telitrip Auto-Cancel</span>
                    <span className="font-bold text-rose-700 tabular-nums">
                      {booking.autoCancelAt
                        ? new Date(booking.autoCancelAt).toLocaleString()
                        : 'N/A (Paid or no timer)'}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white border border-slate-200 sm:col-span-2">
                    <span className="text-slate-400 block text-[11px]">Expiry Warning Email &amp; Push</span>
                    <span
                      className={`font-semibold tabular-nums ${
                        booking.autoCancelWarningSentAt ? 'text-emerald-700' : 'text-slate-600'
                      }`}
                    >
                      {booking.autoCancelWarningSentAt
                        ? `Sent ${new Date(booking.autoCancelWarningSentAt).toLocaleString()}`
                        : 'Not sent yet'}
                    </span>
                  </div>
                </div>

                {cancellationPolicies.length > 0 && (
                  <div className="p-3 rounded-lg bg-white border border-amber-200/80 space-y-1.5 text-xs">
                    <div className="font-bold text-amber-900 uppercase tracking-wide text-[10px]">
                      Penalty Schedule
                    </div>
                    {cancellationPolicies.map((p, idx) => (
                      <div
                        key={idx}
                        className="flex justify-between items-center py-1 border-b border-amber-100 last:border-0 tabular-nums"
                      >
                        <span className="text-slate-600">From: {new Date(p.from).toLocaleString()}</span>
                        <span className="font-bold text-amber-900">
                          {pricing.supplierCurrency} {p.amount}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {hbBooking && (
                  <div className="p-3 rounded-lg bg-white border border-slate-200 text-[11px] space-y-2">
                    <div className="font-bold text-slate-800 uppercase tracking-wide text-[10px]">
                      Supplier Snapshot (Hotelbeds API)
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-slate-700">
                      <div>
                        <span className="text-slate-400 block">HB Status</span>
                        <span className="font-bold">{hbBooking.status || 'N/A'}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">HB Reference</span>
                        <span className="font-mono font-bold text-blue-700 tabular-nums">
                          {hbBooking.reference || 'N/A'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">HB Total Net</span>
                        <span className="font-bold tabular-nums">
                          {hbBooking.currency || pricing.supplierCurrency}{' '}
                          {hbBooking.totalNet || pricing.supplierNet}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Holder</span>
                        <span className="font-semibold">
                          {hbBooking.holder?.name} {hbBooking.holder?.surname}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Hotel Code</span>
                        <span className="font-mono font-semibold tabular-nums">
                          {hbBooking.hotel?.code || booking.hotelBooking?.hotelCode || 'N/A'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Rate Class</span>
                        <span className="font-semibold">
                          {hbBooking.hotel?.rooms?.[0]?.rates?.[0]?.rateClass ||
                            booking.hotelBooking?.rooms?.[0]?.rateClass ||
                            'N/A'}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {activeTab === 'actions' && (
            <>
              {/* Pay on Site — Collect Payment & Confirm on Hotelbeds */}
              {isPayOnSiteBooking && (
                <div
                  className={`rounded-xl border p-4 shadow-2xs space-y-3 ${
                    inactive
                      ? 'border-rose-200 bg-rose-50/60'
                      : isPaid
                        ? 'border-emerald-200 bg-emerald-50/60'
                        : 'border-amber-200 bg-amber-50/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                      <CreditCard className="w-3.5 h-3.5 text-amber-600" />
                      Pay on Site / Pay Later
                    </h4>
                    <Badge
                      variant={
                        inactive ? 'destructive' : isPaid ? 'emerald' : 'secondary'
                      }
                    >
                      {inactive
                        ? `Disabled (${booking.status})`
                        : isPaid
                          ? 'Paid'
                          : 'Payment Pending'}
                    </Badge>
                  </div>

                  {inactive ? (
                    <p className="text-xs text-rose-700 font-medium">
                      Pay-on-Site confirmation is disabled because this booking is already{' '}
                      <strong>{booking.status}</strong>.
                    </p>
                  ) : isPaid ? (
                    <p className="text-xs text-emerald-700 font-medium flex items-center gap-1.5 flex-wrap">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Payment received and confirmed.</span>
                      {supplierRef && (
                        <span className="font-mono font-bold tabular-nums">Ref: {supplierRef}</span>
                      )}
                    </p>
                  ) : (
                    <>
                      {payOnSitePayment?.metadata?.hotelbedsError && (
                        <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                          <div>
                            <span className="font-bold block">Last Hotelbeds Confirmation Failed</span>
                            <span>{payOnSitePayment.metadata.hotelbedsError}</span>
                          </div>
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Payment Method
                          </label>
                          <select
                            value={payOnSiteMethod}
                            onChange={(e) => setPayOnSiteMethod(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
                          >
                            <option value="cash">Cash</option>
                            <option value="card">Card (Swipe/Insert)</option>
                            <option value="bank_transfer">Bank Transfer</option>
                            <option value="easypaisa">Easypaisa</option>
                            <option value="jazzcash">JazzCash</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Receipt / Note (optional)
                          </label>
                          <input
                            type="text"
                            value={payOnSiteNote}
                            onChange={(e) => setPayOnSiteNote(e.target.value)}
                            placeholder="e.g. Receipt #1234"
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
                          />
                        </div>
                      </div>
                      <Button
                        type="button"
                        disabled={confirmingPayOnSite || !payOnSitePayment?._id}
                        onClick={handleConfirmPayOnSite}
                        className="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-transform"
                      >
                        {confirmingPayOnSite ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Confirming with Hotelbeds...
                          </>
                        ) : (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            Mark Payment Received &amp; Confirm on Hotelbeds
                          </>
                        )}
                      </Button>
                    </>
                  )}
                </div>
              )}

              {/* Bedsonline APITUDE Cancellation Simulator */}
              {Boolean(supplierRef) && !inactive && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-900 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-indigo-600" />
                        Bedsonline Cancellation Simulator
                      </h4>
                      <p className="text-[11px] text-indigo-700 mt-0.5">
                        Preview live penalty charges from Hotelbeds without cancelling the reservation.
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={simulatingCancellation}
                      onClick={handleSimulateCancellation}
                      className="bg-white border-indigo-300 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold shrink-0 cursor-pointer active:scale-[0.96] transition-transform"
                    >
                      {simulatingCancellation ? 'Simulating...' : 'Simulate Penalty'}
                    </Button>
                  </div>

                  {simulationResult && (
                    <div className="p-3 bg-white rounded-lg border border-indigo-200 text-xs text-slate-800 space-y-1.5">
                      <div className="flex justify-between items-center font-bold text-slate-900 border-b pb-1.5">
                        <span>Simulation Status</span>
                        <Badge variant="emerald">
                          {simulationResult.booking?.status || 'SIMULATED'}
                        </Badge>
                      </div>
                      <div className="flex justify-between tabular-nums">
                        <span className="text-slate-500">Supplier Penalty</span>
                        <span className="font-bold text-rose-600">
                          {simulationResult.booking?.cancellationAmount != null
                            ? `${simulationResult.booking?.currency || 'EUR'} ${simulationResult.booking?.cancellationAmount}`
                            : '0.00 (Free Cancellation)'}
                        </span>
                      </div>
                      {simulationResult.booking?.cancellationReference && (
                        <div className="flex justify-between">
                          <span className="text-slate-500">Simulation Ref</span>
                          <span className="font-mono text-slate-700 tabular-nums">
                            {simulationResult.booking.cancellationReference}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* State Machine Transition Controls with Inline Confirmation */}
              <div className="rounded-xl border border-slate-200/90 p-4 bg-slate-50/50 shadow-2xs space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                  Status Transition Controls
                </h4>

                {transitionError && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="font-medium">{transitionError}</span>
                  </div>
                )}

                {statusConfig.actions.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">
                    Booking is in terminal state ({statusConfig.label}). No further transitions are permitted.
                  </p>
                ) : (
                  <>
                    <div className="flex gap-2 flex-wrap">
                      {statusConfig.actions.map((action) => (
                        <Button
                          key={action.id}
                          variant={
                            action.variant === 'destructive'
                              ? 'destructive'
                              : action.variant === 'primary'
                                ? 'default'
                                : 'outline'
                          }
                          size="sm"
                          disabled={transitioning}
                          onClick={() => {
                            setTransitionError('');
                            setPendingAction(action);
                          }}
                          className="text-xs font-bold cursor-pointer active:scale-[0.96] transition-transform"
                        >
                          {action.label}
                        </Button>
                      ))}
                    </div>

                    <input
                      type="text"
                      placeholder="Optional transition reason / admin audit note..."
                      value={adminNote}
                      onChange={(e) => setAdminNote(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 bg-white"
                    />

                    {/* Inline Confirmation Panel (replaces window.confirm) */}
                    {pendingAction && (
                      <div
                        className={`rounded-xl border p-3.5 space-y-2.5 text-xs ${
                          pendingAction.targetStatus === 'cancelled'
                            ? 'bg-rose-50 border-rose-200 text-rose-900'
                            : 'bg-blue-50 border-blue-200 text-blue-900'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <p className="font-bold">
                              Confirm transition to &ldquo;{pendingAction.label}&rdquo;?
                            </p>
                            {pendingAction.targetStatus === 'cancelled' ? (
                              <p className="text-[11px] leading-relaxed">
                                This will cancel reference{' '}
                                <strong className="font-mono">{supplierRef || pnr}</strong> directly
                                on Hotelbeds first. Local status only updates if Hotelbeds confirms
                                (or reports it already cancelled).
                              </p>
                            ) : (
                              <p className="text-[11px]">
                                The booking status will update to{' '}
                                <strong>{pendingAction.targetStatus}</strong> and be recorded in the
                                audit trail.
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={transitioning}
                            onClick={() => setPendingAction(null)}
                            className="h-7 text-xs bg-white cursor-pointer"
                          >
                            Back
                          </Button>
                          <Button
                            type="button"
                            variant={
                              pendingAction.targetStatus === 'cancelled' ? 'destructive' : 'default'
                            }
                            size="sm"
                            disabled={transitioning}
                            onClick={() => executeTransition(pendingAction)}
                            className="h-7 text-xs font-bold cursor-pointer"
                          >
                            {transitioning ? (
                              <>
                                <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                                Processing...
                              </>
                            ) : (
                              `Yes, ${pendingAction.label}`
                            )}
                          </Button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}

          {activeTab === 'hcn' && (
            <form
              onSubmit={handleSendHcn}
              className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900 flex items-center gap-1.5">
                    <Send className="w-3.5 h-3.5 text-blue-600" />
                    Personal Hotel Confirmation Number (HCN) Email
                  </h4>
                  <p className="text-[11px] text-blue-700 mt-0.5">
                    HCN is kept off the public voucher and emailed privately to the guest for
                    fast-track check-in.
                  </p>
                </div>
                {booking.hotelBooking?.hcnSentAt && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 tabular-nums">
                    <CheckCircle2 className="w-3 h-3" />
                    Sent{' '}
                    {new Date(booking.hotelBooking.hcnSentAt).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric'
                    })}
                  </span>
                )}
              </div>

              {inactive && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700 font-medium">
                  Sending HCN emails is disabled for <strong>{booking.status}</strong> bookings.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    HCN (Hotel Confirmation Number) *
                  </label>
                  <input
                    type="text"
                    disabled={inactive}
                    value={hcnInput}
                    onChange={(e) => setHcnInput(e.target.value)}
                    placeholder="e.g. HTL-982341"
                    className="w-full px-3 py-2 text-xs font-mono font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Client Email *
                  </label>
                  <input
                    type="email"
                    disabled={inactive}
                    value={hcnRecipient}
                    onChange={(e) => setHcnRecipient(e.target.value)}
                    placeholder="client@example.com"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Personal Fast-Track Email Message
                </label>
                <textarea
                  rows={3}
                  disabled={inactive}
                  value={hcnMessage}
                  onChange={(e) => setHcnMessage(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                {booking.hotelBooking?.hotelConfirmationNumber ? (
                  <span className="text-[11px] text-slate-600 tabular-nums">
                    Saved HCN:{' '}
                    <strong className="font-mono text-slate-900">
                      {booking.hotelBooking.hotelConfirmationNumber}
                    </strong>
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-500">No HCN saved yet</span>
                )}
                <Button
                  type="submit"
                  size="sm"
                  disabled={sendingHcn || inactive}
                  className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer active:scale-[0.96] transition-transform"
                >
                  <Send className="w-3.5 h-3.5 mr-1.5" />
                  {sendingHcn
                    ? 'Sending...'
                    : booking.hotelBooking?.hcnSentAt
                      ? 'Update & Resend HCN'
                      : 'Send HCN Email'}
                </Button>
              </div>
            </form>
          )}

          {activeTab === 'raw' && (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-50 border-b border-slate-200">
                <span className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <FileText className="w-3.5 h-3.5 text-slate-500" />
                  Raw Booking &amp; Supplier JSON Payload
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCopyJson}
                  className="h-7 px-2.5 text-xs font-semibold cursor-pointer"
                >
                  {copiedJson ? (
                    <>
                      <Check className="w-3 h-3 mr-1 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3 mr-1" />
                      Copy JSON
                    </>
                  )}
                </Button>
              </div>
              <div className="p-3 bg-slate-900 text-slate-100 max-h-[65vh] overflow-auto text-xs font-mono">
                <pre>{JSON.stringify(booking, null, 2)}</pre>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default BookingDetailSheet;
