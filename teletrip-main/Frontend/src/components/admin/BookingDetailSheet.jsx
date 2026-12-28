import React, { useState, useEffect, useRef } from 'react';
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
  getBookingSummary,
  getEffectivePaymentStatus,
  getBookingPricing,
  getCancellationDeadline,
  getCustomerCancellationDeadline,
  getAutoCancelInfo,
  isBookingInactive as checkBookingInactive
} from '../../lib/bookingDisplay';
import {
  formatFullDateTime,
  toPktDateTimeLocalInput,
  pktDateTimeLocalToIso
} from '../../utils/dateFormat';
import { AdminDashboardAPI } from '../../services/adminApi';
import {
  User, Calendar, DollarSign, ShieldCheck, Clock, Copy, Check,
  AlertTriangle, FileText, CheckCircle2, Printer, Send, CreditCard,
  Loader2, Code2, ChevronDown, ChevronRight, Building2, Compass, Car, MapPin, ArrowRight, History
} from 'lucide-react';

const DEFAULT_HCN_MESSAGE =
  'Please show this Hotel Confirmation Number (HCN) at the hotel reception upon arrival to fast-track your check-in and ensure smooth entry.';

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
  const hcnInputRef = useRef(null);
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'policy' | 'audit'
  const [showRawJson, setShowRawJson] = useState(false);
  const [showHcnMessage, setShowHcnMessage] = useState(false);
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
  const [overrideDeadlineLocal, setOverrideDeadlineLocal] = useState('');
  const [overrideIsFree, setOverrideIsFree] = useState(true);
  const [overrideSyncAutoCancel, setOverrideSyncAutoCancel] = useState(true);
  const [overrideNote, setOverrideNote] = useState('');
  const [savingOverride, setSavingOverride] = useState(false);
  const [reassignSearch, setReassignSearch] = useState('');
  const [reassignUsers, setReassignUsers] = useState([]);
  const [reassignTargetId, setReassignTargetId] = useState('');
  const [reassignNote, setReassignNote] = useState('');
  const [reassignEmail, setReassignEmail] = useState(true);
  const [reassigning, setReassigning] = useState(false);

  useEffect(() => {
    if (!open || !reassignSearch.trim()) {
      setReassignUsers([]);
      return;
    }
    const timer = setTimeout(async () => {
      const res = await AdminDashboardAPI.getUsers({ search: reassignSearch.trim(), limit: 6 });
      if (res?.success) {
        const docs = res.data?.docs || res.data?.users || res.data || [];
        setReassignUsers(Array.isArray(docs) ? docs : []);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [reassignSearch, open]);

  const handleReassignBooking = async () => {
    if (!booking?._id || !reassignTargetId) return;
    setReassigning(true);
    try {
      const res = await AdminDashboardAPI.assignBookingUser(booking._id, {
        userId: reassignTargetId,
        sendEmail: reassignEmail,
        note: reassignNote.trim()
      });
      if (res?.success) {
        showToast?.('Booking reassigned to customer successfully', 'success');
        setReassignSearch('');
        setReassignUsers([]);
        setReassignTargetId('');
        setReassignNote('');
        onHcnSent?.(res.data);
      } else {
        showToast?.(res?.error || 'Failed to reassign booking', 'error');
      }
    } finally {
      setReassigning(false);
    }
  };

  // Reset all transient state whenever the inspected booking changes
  useEffect(() => {
    if (!booking) return;
    const guest = getBookingGuest(booking);
    setHcnInput(booking.hotelBooking?.hotelConfirmationNumber || '');
    setHcnRecipient(guest.email || '');
    setHcnMessage(DEFAULT_HCN_MESSAGE);
    setTransitionError('');
    const custDl = getCustomerCancellationDeadline(booking);
    setOverrideDeadlineLocal(toPktDateTimeLocalInput(custDl));
    setOverrideIsFree(booking.isFreeCancellation !== false && Boolean(custDl));
    setOverrideSyncAutoCancel(true);
    setOverrideNote(booking.manualCancellationOverride?.note || '');
    setPendingAction(null);
    setAdminNote('');
    setSimulationResult(null);
    setPayOnSiteNote('');
    setCopiedRef(false);
    setCopiedJson(false);
    setActiveTab(initialTab === 'raw' ? 'audit' : 'overview');
    setShowRawJson(initialTab === 'raw');
    setShowHcnMessage(false);
    if (initialTab === 'hcn') {
      setTimeout(() => hcnInputRef.current?.focus(), 120);
    }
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
  const summary = getBookingSummary(booking);
  const isHotel = summary.type === 'hotel';
  const pricing = getBookingPricing(booking);
  const cancellationDeadline = getCancellationDeadline(booking);
  const customerDeadline = getCustomerCancellationDeadline(booking);
  const autoCancel = getAutoCancelInfo(booking);
  const hbBooking = booking.backup?.hotelbedsBookingData?.booking || null;
  const hbRoom = hbBooking?.hotel?.rooms?.[0] || null;
  const hbRate = hbRoom?.rates?.[0] || null;
  const rawSupplierPolicies =
    (Array.isArray(booking.rawSupplierCancellationPolicies) && booking.rawSupplierCancellationPolicies.length > 0
      ? booking.rawSupplierCancellationPolicies
      : hbRate?.cancellationPolicies) || [];

  const handleSaveCancellationOverride = async (clearOverride = false) => {
    if (!booking?._id) return;
    if (!clearOverride && overrideIsFree) {
      const iso = pktDateTimeLocalToIso(overrideDeadlineLocal);
      if (!iso) {
        showToast?.('Enter a valid date and time in PKT.', 'error');
        return;
      }
    }
    setSavingOverride(true);
    try {
      const payload = clearOverride
        ? { clearOverride: true, syncAutoCancel: overrideSyncAutoCancel }
        : {
            isFreeCancellation: overrideIsFree,
            customerCancellationDeadline: overrideIsFree ? pktDateTimeLocalToIso(overrideDeadlineLocal) : null,
            syncAutoCancel: overrideSyncAutoCancel,
            note: overrideNote.trim()
          };
      const res = await AdminDashboardAPI.updateBookingCancellationOverride(booking._id, payload);
      if (res.success) {
        showToast?.(res.message || 'Cancellation deadline updated', 'success');
        onHcnSent?.(res.data);
      } else {
        showToast?.(res.error || 'Failed to update cancellation override', 'error');
      }
    } catch (err) {
      showToast?.(err.message || 'Failed to update cancellation override', 'error');
    } finally {
      setSavingOverride(false);
    }
  };

  const hotelName =
    booking.hotelBooking?.hotel?.name ||
    booking.hotelName ||
    booking.backup?.hotelbedsBookingData?.booking?.hotel?.name ||
    'Hotel Reservation';

  const destination =
    booking.hotelBooking?.hotel?.destinationName ||
    booking.backup?.hotelbedsBookingData?.booking?.hotel?.destinationName ||
    booking.hotelBooking?.destination ||
    '';

  const roomName =
    hbRoom?.name ||
    booking.hotelBooking?.rooms?.[0]?.name ||
    booking.roomType ||
    'Standard Room';

  const boardName =
    hbRate?.boardName ||
    booking.hotelBooking?.rooms?.[0]?.rates?.[0]?.boardName ||
    '';

  const checkIn = booking.hotelBooking?.checkIn || booking.checkIn;
  const checkOut = booking.hotelBooking?.checkOut || booking.checkOut;
  const cancellationPolicies =
    (Array.isArray(booking.hotelBooking?.rooms?.[0]?.cancellationPolicies) &&
      booking.hotelBooking.rooms[0].cancellationPolicies.length > 0
      ? booking.hotelBooking.rooms[0].cancellationPolicies
      : hbRate?.cancellationPolicies) || [];

  const guestAdults =
    hbRate?.adults ??
    booking.hotelBooking?.rooms?.[0]?.adults ??
    booking.guestInfo?.adults ??
    null;
  const guestChildren =
    hbRate?.children ??
    booking.hotelBooking?.rooms?.[0]?.children ??
    booking.guestInfo?.children ??
    null;

  const formatTextValue = (val) => {
    if (!val) return '';
    if (typeof val === 'string') return val.trim();
    if (Array.isArray(val)) return val.map(formatTextValue).filter(Boolean).join(', ');
    if (typeof val === 'object') {
      return Object.entries(val)
        .filter(([, v]) => Boolean(v) && (typeof v !== 'object' || (Array.isArray(v) && v.length > 0)))
        .map(([k, v]) => {
          const label = k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
          const formatted = Array.isArray(v) ? v.filter(Boolean).join(', ') : String(v).trim();
          return formatted ? `${label}: ${formatted}` : '';
        })
        .filter(Boolean)
        .join('\n');
    }
    return String(val).trim();
  };

  const specialRequests = formatTextValue(
    booking.guestInfo?.specialRequests ||
    booking.specialRequests ||
    booking.hotelBooking?.remark ||
    hbBooking?.remark ||
    ''
  );
  const rateComments = formatTextValue(
    hbRate?.rateComments ||
    booking.hotelBooking?.rooms?.[0]?.rateComments ||
    ''
  );

  const paymentMethodLabel = (() => {
    const m = booking.payment?.method || booking.paymentMethod || (isPayOnSiteBooking ? 'pay_on_site' : '');
    if (!m) return null;
    if (m === 'pay_on_site') return 'Pay on Site / Later';
    if (m.toLowerCase() === 'hblpay') return 'HBLPay';
    return m.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  })();

  const userEmailVerified = Boolean(booking.user?.isEmailVerified || booking.user?.emailVerified);
  const userPayLaterBlocked = booking.user?.bookingRestrictions?.payOnSiteAllowed === false;

  const nights = (() => {
    if (!checkIn || !checkOut) return null;
    const diff = Math.round((new Date(checkOut) - new Date(checkIn)) / (1000 * 60 * 60 * 24));
    return diff > 0 ? diff : null;
  })();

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
      <DialogContent className="w-[95vw] sm:w-full max-w-5xl max-h-[92vh] overflow-hidden p-0 flex flex-col bg-white rounded-2xl border border-slate-200 shadow-2xl">
        {/* Sticky Command Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-slate-50/90 border-b border-slate-200 flex items-center justify-between gap-3 pr-12 flex-wrap shrink-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={handleCopyRef}
              className="inline-flex items-center gap-1.5 text-xs font-mono font-bold px-2.5 py-1 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-900 tabular-nums transition-colors cursor-pointer"
              title="Copy booking reference"
            >
              <span>{pnr}</span>
              {copiedRef ? (
                <Check className="w-3 h-3 text-emerald-600" />
              ) : (
                <Copy className="w-3 h-3 text-slate-400" />
              )}
            </button>
            <span
              className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold border ${statusConfig.badgeClass}`}
            >
              {statusConfig.label}
            </span>
            {!isHotel && (
              <span
                className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold border ${
                  summary.type === 'activity'
                    ? 'bg-purple-50 text-purple-700 border-purple-200'
                    : 'bg-cyan-50 text-cyan-700 border-cyan-200'
                }`}
              >
                {summary.typeLabel}
              </span>
            )}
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
                title="Time remaining until Telitrip automatically cancels this unpaid reservation"
              >
                <Clock className="w-3 h-3" />
                Auto-cancel: {autoCancel.label}
              </span>
            )}
            {paymentMethodLabel && (
              <span className="text-[11px] px-2 py-0.5 rounded-full font-medium bg-slate-100 text-slate-600 border border-slate-200">
                {paymentMethodLabel}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {onOpenVoucher && (
              <Button
                variant="outline"
                size="sm"
                disabled={!isPaid || inactive}
                onClick={() => onOpenVoucher(booking)}
                className="h-8 text-xs font-semibold cursor-pointer active:scale-[0.96] transition-transform disabled:opacity-45"
                title={
                  inactive
                    ? 'Voucher unavailable for cancelled/expired bookings'
                    : isPaid
                      ? 'Open printable voucher'
                      : 'Voucher unlocks once payment is completed'
                }
              >
                <Printer className="w-3.5 h-3.5 mr-1.5" />
                {isPaid && !inactive ? 'Voucher' : 'Voucher (Paid Only)'}
              </Button>
            )}
          </div>
        </div>

        {/* Split-Pane Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Left Column (8/12): Scannable Booking Details */}
          <div className="lg:col-span-8 min-w-0 p-4 sm:p-6 space-y-4 sm:space-y-5 lg:border-r border-slate-200">
            {booking.hideFromCustomerDashboard && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-amber-900">
                    Unpaid NRF &middot; Cancelled on Payment (Hidden from Customer, Not Sent to Supplier)
                  </p>
                  <p className="text-[11px] text-amber-800 mt-0.5">
                    Full property, guest, and pricing details are preserved here for admin review. No reservation was sent to Hotelbeds.
                    {booking.paymentCancelledAt && (
                      <span className="tabular-nums"> Cancelled {new Date(booking.paymentCancelledAt).toLocaleString()}.</span>
                    )}
                  </p>
                </div>
              </div>
            )}

            <div>
              <DialogTitle className="text-xl font-extrabold text-slate-900 tracking-tight">
                {summary.title}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>{[summary.location, summary.subtitle, isHotel ? boardName : ''].filter(Boolean).join(' · ')}</span>
                {booking.createdAt && (
                  <span className="text-slate-400 tabular-nums">
                    · Booked {new Date(booking.createdAt).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
              </DialogDescription>
            </div>

            {/* Clean 3-Tab Navigation */}
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/70 overflow-x-auto">
              {[
                { id: 'overview', label: 'Overview', icon: isHotel ? Building2 : summary.type === 'activity' ? Compass : Car },
                { id: 'policy', label: 'Supplier & Policy', icon: ShieldCheck },
                {
                  id: 'audit',
                  label: 'Ownership & Audit',
                  icon: History,
                  badge: Array.isArray(booking.transferHistory) && booking.transferHistory.length > 0
                    ? booking.transferHistory.length
                    : null
                }
              ].map((t) => {
                const Icon = t.icon;
                const isActive = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`flex-1 min-w-fit inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.label}</span>
                    {t.badge && (
                      <span className="text-[10px] px-1.5 py-0 rounded-full bg-purple-100 text-purple-700 font-bold tabular-nums">
                        {t.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* ── TAB 1: OVERVIEW ── */}
            {activeTab === 'overview' && (
              <div className="space-y-4">
                {/* Guest + Stay Side-by-Side */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-200 p-4 space-y-1.5 bg-white">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center justify-between gap-2 mb-2">
                      <span className="flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-blue-600" />
                        Lead Guest
                      </span>
                      {booking.user && (
                        <span className="flex items-center gap-1 flex-wrap">
                          {userEmailVerified && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Verified
                            </span>
                          )}
                          {userPayLaterBlocked && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                              Pay-Later Blocked
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-bold text-slate-900">{guest.name}</p>
                    <p className="text-xs text-slate-600 truncate">{guest.email || 'No email'}</p>
                    <p className="text-xs text-slate-600 tabular-nums">{guest.phone || 'No phone'}</p>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-4 space-y-1.5 bg-white">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5 mb-2">
                      <Calendar className="w-3.5 h-3.5 text-blue-600" />
                      {summary.scheduleTitle}
                    </div>
                    <p className="text-sm font-bold text-slate-900 tabular-nums">
                      {summary.startDate
                        ? new Date(summary.startDate).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            ...(summary.endDate ? {} : { year: 'numeric' })
                          })
                        : 'N/A'}
                      {summary.endDate
                        ? ` – ${new Date(summary.endDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
                        : ''}
                    </p>
                    <p className="text-xs text-slate-600 tabular-nums">
                      {isHotel && nights ? `${nights} night${nights > 1 ? 's' : ''} · ` : ''}
                      {summary.unitLabel}
                      {isHotel && guestAdults != null && ` · ${guestAdults} adult${guestAdults === 1 ? '' : 's'}`}
                      {isHotel && guestChildren > 0 && `, ${guestChildren} child${guestChildren === 1 ? '' : 'ren'}`}
                    </p>
                    {cancellationDeadline ? (
                      <p className="text-[11px] text-amber-700 font-semibold tabular-nums">
                        Supplier deadline: {formatFullDateTime(cancellationDeadline)}
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-400">Supplier deadline: Not specified / NRF</p>
                    )}
                  </div>
                </div>

                {/* Type-Specific Service Details Card */}
                {summary.type === 'transfer' && (
                  <div className="rounded-xl border border-cyan-200/80 bg-cyan-50/40 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-900 flex items-center gap-1.5">
                        <Car className="w-3.5 h-3.5 text-cyan-600" />
                        Transfer Route &amp; Vehicle
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-cyan-200 text-cyan-700">
                        {booking.transferBooking?.transfers?.[0]?.transferType || 'PRIVATE'}
                      </span>
                    </div>
                    {(() => {
                      const tr = booking.transferBooking?.transfers?.[0] || {};
                      const fromDesc = tr.pickupLocation?.description || summary.location || 'Pickup location';
                      const toDesc = tr.dropoffLocation?.description || 'Drop-off location';
                      return (
                        <div className="space-y-2.5">
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2 bg-white rounded-lg border border-cyan-200/70 p-3">
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <MapPin className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                              <div className="min-w-0">
                                <span className="text-[10px] uppercase font-semibold text-slate-400 block">Pickup</span>
                                <span className="text-xs font-bold text-slate-900 block truncate">{fromDesc}</span>
                              </div>
                            </div>
                            <ArrowRight className="w-4 h-4 text-cyan-400 hidden sm:block shrink-0" />
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <div className="min-w-0">
                                <span className="text-[10px] uppercase font-semibold text-slate-400 block">Drop-off</span>
                                <span className="text-xs font-bold text-slate-900 block truncate">{toDesc}</span>
                              </div>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                            <div className="bg-white rounded-lg border border-slate-200/80 p-2.5">
                              <span className="text-[10px] text-slate-400 uppercase block">Vehicle</span>
                              <strong className="text-slate-800">{tr.vehicle || summary.title}</strong>
                            </div>
                            <div className="bg-white rounded-lg border border-slate-200/80 p-2.5">
                              <span className="text-[10px] text-slate-400 uppercase block">Pickup Time</span>
                              <strong className="text-slate-800 tabular-nums">{tr.pickupTime || '10:00'}</strong>
                            </div>
                            <div className="bg-white rounded-lg border border-slate-200/80 p-2.5">
                              <span className="text-[10px] text-slate-400 uppercase block">Passengers</span>
                              <strong className="text-slate-800 tabular-nums">
                                {booking.guestInfo?.totalGuests?.adults ?? 1} AD
                                {(booking.guestInfo?.totalGuests?.children || 0) > 0 ? `, ${booking.guestInfo.totalGuests.children} CH` : ''}
                                {(booking.guestInfo?.totalGuests?.infants || 0) > 0 ? `, ${booking.guestInfo.totalGuests.infants} INF` : ''}
                              </strong>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {summary.type === 'activity' && (
                  <div className="rounded-xl border border-purple-200/80 bg-purple-50/40 p-4 space-y-3">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-purple-900 flex items-center gap-1.5">
                      <Compass className="w-3.5 h-3.5 text-purple-600" />
                      Activity &amp; Experience Details
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                      <div className="bg-white rounded-lg border border-purple-200/70 p-2.5">
                        <span className="text-[10px] text-slate-400 uppercase block">Option / Modality</span>
                        <strong className="text-slate-800">{booking.activityBooking?.modalityName || summary.subtitle || 'Standard Ticket'}</strong>
                      </div>
                      <div className="bg-white rounded-lg border border-purple-200/70 p-2.5">
                        <span className="text-[10px] text-slate-400 uppercase block">Destination</span>
                        <strong className="text-slate-800">{booking.activityBooking?.destination || summary.location || 'N/A'}</strong>
                      </div>
                      <div className="bg-white rounded-lg border border-purple-200/70 p-2.5">
                        <span className="text-[10px] text-slate-400 uppercase block">Participants</span>
                        <strong className="text-slate-800 tabular-nums">
                          {booking.guestInfo?.totalGuests?.adults ?? 1} Adult{(booking.guestInfo?.totalGuests?.adults ?? 1) === 1 ? '' : 's'}
                          {(booking.guestInfo?.totalGuests?.children || 0) > 0 ? `, ${booking.guestInfo.totalGuests.children} Child` : ''}
                        </strong>
                      </div>
                    </div>
                  </div>
                )}

                {isHotel && Array.isArray(booking.hotelBooking?.rooms) && booking.hotelBooking.rooms.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-blue-600" />
                      Room Breakdown ({booking.hotelBooking.rooms.length})
                    </span>
                    <div className="divide-y divide-slate-100">
                      {booking.hotelBooking.rooms.map((rm, idx) => (
                        <div key={idx} className="py-2 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900">{rm.roomName || `Room ${idx + 1}`}</p>
                            <p className="text-[11px] text-slate-500">
                              {rm.boardName || 'Room Only'} &middot; {rm.adults || 1} AD
                              {(rm.children || 0) > 0 ? `, ${rm.children} CH` : ''}
                            </p>
                          </div>
                          {rm.rateClass && (
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              String(rm.rateClass).toUpperCase() === 'NRF'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}>
                              {String(rm.rateClass).toUpperCase()}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(specialRequests || rateComments) && (
                  <div className="space-y-1.5 text-[11px]">
                    {specialRequests && (
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-0.5">
                          Guest Remarks / Special Requests
                        </span>
                        <p className="text-slate-700 whitespace-pre-line">{specialRequests}</p>
                      </div>
                    )}
                    {rateComments && (
                      <div className="p-3 rounded-xl bg-amber-50/50 border border-amber-200/80">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 block mb-0.5">
                          Hotelbeds Rate Comments &amp; Taxes
                        </span>
                        <p className="text-amber-900 whitespace-pre-line">{rateComments}</p>
                      </div>
                    )}
                  </div>
                )}

                {/* Financial Reconciliation */}
                <div className="rounded-xl border border-slate-200 p-4 bg-slate-50/50 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                      <DollarSign className="w-3.5 h-3.5 text-blue-600" />
                      Financial Reconciliation
                    </span>
                    {pricing.exchangeRate && (
                      <span className="text-[10px] font-mono bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-600 tabular-nums">
                        1 {pricing.supplierCurrency} = {pricing.exchangeRate.toFixed(2)} PKR
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="bg-white rounded-lg border border-slate-200 p-3 min-w-0">
                      <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                        Customer Total
                      </span>
                      <span className="text-base sm:text-lg font-extrabold text-blue-700 tabular-nums break-words">
                        PKR {pricing.totalPKR.toLocaleString()}
                      </span>
                    </div>
                    <div className="bg-white rounded-lg border border-slate-200 p-3 min-w-0">
                      <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                        Supplier Net
                      </span>
                      <span className="text-base sm:text-lg font-bold text-slate-800 tabular-nums break-words">
                        {pricing.supplierNet > 0
                          ? `${pricing.supplierCurrency} ${pricing.supplierNet}`
                          : '—'}
                      </span>
                    </div>
                    <div
                      className={`bg-white rounded-lg border p-3 min-w-0 ${
                        pricing.marginPKR == null
                          ? 'border-slate-200'
                          : pricing.marginPKR >= 0
                            ? 'border-emerald-200'
                            : 'border-rose-200'
                      }`}
                      title={pricing.marginPKR == null ? 'FX rate was not saved on this booking' : undefined}
                    >
                      <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                        Est. Margin
                      </span>
                      <span
                        className={`text-base sm:text-lg font-extrabold tabular-nums break-words ${
                          pricing.marginPKR == null
                            ? 'text-slate-400'
                            : pricing.marginPKR >= 0
                              ? 'text-emerald-700'
                              : 'text-rose-600'
                        }`}
                      >
                        {pricing.marginPKR != null
                          ? `${pricing.marginPKR >= 0 ? '+' : ''}PKR ${pricing.marginPKR.toLocaleString()}`
                          : 'FX N/A'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ── TAB 2: SUPPLIER & POLICY ── */}
            {activeTab === 'policy' && (
              <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-white">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  {isHotel ? 'Hotelbeds Supplier Snapshot & Deadlines' : 'Supplier Reference & Cancellation Deadlines'}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  {isHotel ? (
                    <>
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase">HB Status</span>
                        <strong className="text-emerald-700">{hbBooking?.status || 'N/A'}</strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase">Rate Class</span>
                        <strong className="text-slate-900">
                          {hbBooking?.hotel?.rooms?.[0]?.rates?.[0]?.rateClass ||
                            booking.hotelBooking?.rooms?.[0]?.rateClass ||
                            'N/A'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase">Hotel Code</span>
                        <strong className="font-mono tabular-nums text-slate-900">
                          {hbBooking?.hotel?.code || booking.hotelBooking?.hotelCode || 'N/A'}
                        </strong>
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase">Booking Type</span>
                        <strong className="text-slate-900">{summary.typeLabel}</strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase">Supplier Ref</span>
                        <strong className="font-mono tabular-nums text-slate-900">{supplierRef || 'Not issued'}</strong>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px] uppercase">Status</span>
                        <strong className="text-emerald-700">{statusConfig.label}</strong>
                      </div>
                    </>
                  )}
                  <div>
                    <span className="text-slate-400 block text-[10px] uppercase">Auto-Cancel</span>
                    <strong className="text-rose-700 tabular-nums">
                      {booking.autoCancelAt
                        ? new Date(booking.autoCancelAt).toLocaleString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit'
                          })
                        : 'N/A'}
                    </strong>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                  <span className="text-slate-500">
                    24h Warning:{' '}
                    <strong className={booking.autoCancelWarningSentAt ? 'text-emerald-700' : 'text-slate-700'}>
                      {booking.autoCancelWarningSentAt
                        ? new Date(booking.autoCancelWarningSentAt).toLocaleString()
                        : 'Not sent'}
                    </strong>
                  </span>
                  <span className="text-slate-500">
                    2h Final Reminder:{' '}
                    <strong className={booking.autoCancelUrgentWarningSentAt ? 'text-amber-700' : 'text-slate-700'}>
                      {booking.autoCancelUrgentWarningSentAt
                        ? new Date(booking.autoCancelUrgentWarningSentAt).toLocaleString()
                        : 'Not sent'}
                    </strong>
                  </span>
                  {hbBooking?.holder && (
                    <span className="text-slate-500">
                      Holder: <strong className="text-slate-800">{hbBooking.holder.name} {hbBooking.holder.surname}</strong>
                    </span>
                  )}
                  {isHotel && booking.hotelBooking?.hotelConfirmationNumber && (
                    <span className="text-slate-500">
                      HCN: <strong className="font-mono text-emerald-700">{booking.hotelBooking.hotelConfirmationNumber}</strong>
                      {booking.hotelBooking?.hcnSentAt && (
                        <span className="text-slate-400"> (sent {new Date(booking.hotelBooking.hcnSentAt).toLocaleDateString()})</span>
                      )}
                    </span>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {/* Left: Raw Supplier Deadline & Tiers */}
                    <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 space-y-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900 block">
                        Supplier Raw Policy (Admin Only)
                      </span>
                      <div className="text-[11px] text-slate-700">
                        <span className="text-slate-500">PKT:</span>{' '}
                        <strong className="tabular-nums">{cancellationDeadline ? formatFullDateTime(cancellationDeadline) : 'NRF / None'}</strong>
                      </div>
                      {cancellationDeadline && (
                        <div className="text-[10px] font-mono text-slate-500 break-all">
                          ISO: {String(cancellationDeadline)}
                        </div>
                      )}
                      {(rawSupplierPolicies.length > 0 ? rawSupplierPolicies : cancellationPolicies).length > 0 ? (
                        <div className="space-y-1 pt-1 border-t border-amber-200/60">
                          {(rawSupplierPolicies.length > 0 ? rawSupplierPolicies : cancellationPolicies).map((p, idx) => (
                            <div key={idx} className="flex justify-between gap-2 text-[11px] tabular-nums">
                              <span className="text-slate-600">From: {formatFullDateTime(p.from)}</span>
                              <span className="font-bold text-amber-900 shrink-0">
                                {(p.currency || pricing.supplierCurrency)} {p.amount}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-500">No supplier penalty schedule stored.</p>
                      )}
                    </div>

                    {/* Right: Customer-Shown Deadline & Manual Override */}
                    <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-blue-900">
                          Customer Shown Deadline
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-white border border-blue-200 text-[9px] font-bold text-blue-700">
                          {booking.manualCancellationOverride?.isOverridden
                            ? 'MANUAL OVERRIDE'
                            : (booking.cancellationBracket || 'AUTO BRACKET').replace(/_/g, ' ').toUpperCase()}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-700">
                        <strong className={customerDeadline && booking.isFreeCancellation !== false ? 'text-emerald-700 tabular-nums' : 'text-rose-700'}>
                          {customerDeadline && booking.isFreeCancellation !== false
                            ? `Free cancel until ${formatFullDateTime(customerDeadline)}`
                            : 'Shown as Non-Refundable'}
                        </strong>
                      </div>
                      {booking.autoCancelAt && (
                        <div className="text-[11px] text-rose-700 tabular-nums">
                          Unpaid Auto-Cancel: <strong>{formatFullDateTime(booking.autoCancelAt)}</strong>
                        </div>
                      )}

                      {/* Manual Override Controls */}
                      <div className="pt-2 border-t border-blue-200/60 space-y-2">
                        <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={overrideIsFree}
                            onChange={(e) => setOverrideIsFree(e.target.checked)}
                            className="rounded border-slate-300"
                          />
                          Free Cancellation Available to Customer
                        </label>
                        {overrideIsFree && (
                          <input
                            type="datetime-local"
                            value={overrideDeadlineLocal}
                            onChange={(e) => setOverrideDeadlineLocal(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-[11px] bg-white border border-slate-300 rounded-md"
                          />
                        )}
                        <input
                          type="text"
                          placeholder="Override reason / note (optional)"
                          value={overrideNote}
                          onChange={(e) => setOverrideNote(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-[11px] bg-white border border-slate-300 rounded-md"
                        />
                        <label className="flex items-center gap-2 text-[10px] text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={overrideSyncAutoCancel}
                            onChange={(e) => setOverrideSyncAutoCancel(e.target.checked)}
                            className="rounded border-slate-300"
                          />
                          Sync unpaid Auto-Cancel time to this deadline
                        </label>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            disabled={savingOverride}
                            onClick={() => handleSaveCancellationOverride(false)}
                            className="px-2.5 py-1 text-[11px] font-bold rounded-md bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer"
                          >
                            {savingOverride ? 'Saving...' : 'Save Override'}
                        </button>
                        {booking.manualCancellationOverride?.isOverridden && (
                          <button
                            type="button"
                            disabled={savingOverride}
                            onClick={() => handleSaveCancellationOverride(true)}
                            className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 disabled:opacity-50 cursor-pointer"
                          >
                            Reset to Bracket
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              </div>
            )}

            {/* ── TAB 3: OWNERSHIP & AUDIT ── */}
            {activeTab === 'audit' && (
              <div className="space-y-4">
                {/* Reassign Booking to Another Customer */}
                <div className="rounded-xl border border-slate-200 p-4 bg-slate-50/70 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-blue-600" />
                  Assign / Reassign Customer Account
                </h4>
                <div className="flex items-center gap-1.5">
                  {Array.isArray(booking.transferHistory) && booking.transferHistory.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">
                      Transferred ({booking.transferHistory.length})
                    </span>
                  )}
                  {booking.bookingSource && booking.bookingSource !== 'customer_web' && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                      {booking.bookingSource === 'admin_manual' ? 'Manual Concierge' : 'Admin on Behalf'}
                    </span>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={reassignSearch}
                  onChange={(e) => setReassignSearch(e.target.value)}
                  placeholder="Search user email or name..."
                  className="px-3 py-1.5 text-xs rounded-lg bg-white"
                />
                <select
                  value={reassignTargetId}
                  onChange={(e) => setReassignTargetId(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded-lg bg-white"
                >
                  <option value="">Select target user...</option>
                  {reassignUsers.map((u) => (
                    <option key={u._id} value={u._id}>
                      {`${u.fullname?.firstname || ''} ${u.fullname?.lastname || ''}`.trim() || u.email} ({u.email})
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                value={reassignNote}
                onChange={(e) => setReassignNote(e.target.value)}
                placeholder="Optional transfer note / reason (recorded in history)..."
                className="w-full px-3 py-1.5 text-xs rounded-lg bg-white"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reassignEmail}
                    onChange={(e) => setReassignEmail(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Notify new customer by email
                </label>
                <button
                  type="button"
                  disabled={!reassignTargetId || reassigning}
                  onClick={handleReassignBooking}
                  className="px-3 py-1.5 text-[11px] font-bold rounded-full bg-[#0f172a] hover:bg-slate-800 text-white disabled:opacity-50 cursor-pointer"
                >
                  {reassigning ? 'Reassigning...' : 'Reassign Booking'}
                </button>
              </div>

              {/* Transfer / Ownership History */}
              {Array.isArray(booking.transferHistory) && booking.transferHistory.length > 0 && (
                <div className="pt-3 border-t border-slate-200/80 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-purple-700">
                    Transfer / Ownership History
                  </p>
                  <div className="space-y-2">
                    {[...booking.transferHistory].reverse().map((entry, idx) => (
                      <div
                        key={`${entry.transferredAt || idx}-${idx}`}
                        className="rounded-lg border border-purple-200/70 bg-white px-3 py-2 text-[11px] space-y-0.5"
                      >
                        <div className="font-semibold text-slate-900 flex flex-wrap items-center gap-1">
                          <span>{entry.fromUserName || 'Previous Owner'}</span>
                          {entry.fromUserEmail && <span className="text-slate-400 font-normal">({entry.fromUserEmail})</span>}
                          <span className="text-purple-600 font-bold">&rarr;</span>
                          <span>{entry.toUserName || 'New Owner'}</span>
                          {entry.toUserEmail && <span className="text-slate-400 font-normal">({entry.toUserEmail})</span>}
                        </div>
                        <div className="text-[10px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                          <span>By: {entry.transferredByName || entry.transferredByEmail || 'Admin'}</span>
                          {entry.transferredAt && (
                            <span>&middot; {new Date(entry.transferredAt).toLocaleString()}</span>
                          )}
                          <span>&middot; {entry.notifiedCustomer ? 'Email sent' : 'No email'}</span>
                        </div>
                        {entry.note && (
                          <p className="text-[11px] text-slate-600 italic pt-0.5">&ldquo;{entry.note}&rdquo;</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Collapsible Raw JSON */}
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowRawJson(!showRawJson)}
                className="w-full flex items-center justify-between px-4 py-2.5 text-xs font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <Code2 className="w-3.5 h-3.5 text-slate-500" />
                  Raw Booking &amp; Supplier JSON Payload
                </span>
                {showRawJson ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </button>
              {showRawJson && (
                <div className="border-t border-slate-200">
                  <div className="flex justify-end px-3 py-1.5 bg-slate-900 border-b border-slate-800">
                    <button
                      type="button"
                      onClick={handleCopyJson}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
                    >
                      {copiedJson ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-400" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" /> Copy JSON
                        </>
                      )}
                    </button>
                  </div>
                  <div className="p-3 bg-slate-900 text-slate-100 max-h-64 overflow-auto text-[11px] font-mono">
                    <pre>{JSON.stringify(booking, null, 2)}</pre>
                  </div>
                </div>
              )}
            </div>

                {/* Booking Timeline */}
                {Array.isArray(booking.timeline) && booking.timeline.length > 0 && (
                  <div className="rounded-xl border border-slate-200 p-4 bg-white space-y-2.5">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-slate-500" />
                      Activity Timeline
                    </h4>
                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                      {[...booking.timeline].reverse().map((ev, idx) => (
                        <div key={ev.id || idx} className="flex items-start gap-2.5 text-xs border-l-2 border-slate-200 pl-3 py-0.5">
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-slate-800">{ev.event || 'Event'}</p>
                            {ev.description && (
                              <p className="text-[11px] text-slate-500 leading-snug">{ev.description}</p>
                            )}
                            {ev.timestamp && (
                              <p className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                                {new Date(ev.timestamp).toLocaleString()}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column (4/12): Permanent Ops Sidebar */}
          <div className="lg:col-span-4 min-w-0 bg-slate-50/70 p-4 sm:p-5 space-y-4 border-t lg:border-t-0 border-slate-200">
            {/* Collect Payment (Pay on Site / Pay Later) */}
            {isPayOnSiteBooking && (
              <div
                className={`rounded-xl border p-4 space-y-2.5 overflow-hidden ${
                  inactive
                    ? 'border-rose-200 bg-rose-50/60'
                    : isPaid
                      ? 'border-emerald-200 bg-emerald-50/60'
                      : 'border-amber-200 bg-amber-50/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                    <CreditCard className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    Collect Payment
                  </span>
                  <Badge variant={inactive ? 'destructive' : isPaid ? 'emerald' : 'secondary'} className="shrink-0">
                    {inactive ? booking.status : isPaid ? 'Paid' : 'Pending'}
                  </Badge>
                </div>

                {inactive ? (
                  <p className="text-[11px] text-rose-700">
                    Disabled because booking is <strong>{booking.status}</strong>.
                  </p>
                ) : isPaid ? (
                  <p className="text-[11px] text-emerald-700 font-medium flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    Payment received &amp; confirmed.
                  </p>
                ) : (
                  <>
                    {payOnSitePayment?.metadata?.hotelbedsError && (
                      <div className="rounded-lg bg-rose-50 border border-rose-200 p-2 text-[11px] text-rose-700">
                        {payOnSitePayment.metadata.hotelbedsError}
                      </div>
                    )}
                    <select
                      value={payOnSiteMethod}
                      onChange={(e) => setPayOnSiteMethod(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    >
                      <option value="cash">Cash</option>
                      <option value="card">Card (POS)</option>
                      <option value="bank_transfer">Bank Transfer</option>
                      <option value="easypaisa">Easypaisa</option>
                      <option value="jazzcash">JazzCash</option>
                    </select>
                    <input
                      type="text"
                      value={payOnSiteNote}
                      onChange={(e) => setPayOnSiteNote(e.target.value)}
                      placeholder="Receipt / Note (optional)"
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                    <Button
                      type="button"
                      disabled={confirmingPayOnSite || !payOnSitePayment?._id}
                      onClick={handleConfirmPayOnSite}
                      className="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold h-8 cursor-pointer active:scale-[0.98] transition-transform"
                    >
                      {confirmingPayOnSite ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                          Confirming...
                        </>
                      ) : (
                        'Mark Paid & Confirm'
                      )}
                    </Button>
                  </>
                )}
              </div>
            )}

            {/* Fast-Track HCN Email (Hotels only) */}
            {isHotel && (
            <form
              onSubmit={handleSendHcn}
              className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-blue-900">
                  <Send className="w-3.5 h-3.5 text-blue-600" />
                  Fast-Track HCN
                </span>
                {booking.hotelBooking?.hcnSentAt && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                    Sent
                  </span>
                )}
              </div>

              <input
                ref={hcnInputRef}
                type="text"
                disabled={inactive}
                value={hcnInput}
                onChange={(e) => setHcnInput(e.target.value)}
                placeholder="e.g. HTL-982341"
                className="w-full px-2.5 py-1.5 text-xs font-mono font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100"
              />
              <input
                type="email"
                disabled={inactive}
                value={hcnRecipient}
                onChange={(e) => setHcnRecipient(e.target.value)}
                placeholder="client@example.com"
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100"
              />

              <button
                type="button"
                onClick={() => setShowHcnMessage(!showHcnMessage)}
                className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer block"
              >
                {showHcnMessage ? 'Hide email message' : 'Customize email message'}
              </button>

              {showHcnMessage && (
                <textarea
                  rows={2}
                  disabled={inactive}
                  value={hcnMessage}
                  onChange={(e) => setHcnMessage(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100"
                />
              )}

              <Button
                type="submit"
                size="sm"
                disabled={sendingHcn || inactive}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold h-8 cursor-pointer active:scale-[0.98] transition-transform"
              >
                {sendingHcn
                  ? 'Sending...'
                  : booking.hotelBooking?.hcnSentAt
                    ? 'Resend HCN Email'
                    : 'Email HCN to Guest'}
              </Button>
            </form>
            )}

            {/* Supplier Simulator & Status Controls (Danger Zone) */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-slate-500" />
                Actions &amp; Danger Zone
              </div>

              {isHotel && Boolean(supplierRef) && !inactive && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={simulatingCancellation}
                  onClick={handleSimulateCancellation}
                  className="w-full border-indigo-200 text-indigo-700 bg-indigo-50/50 hover:bg-indigo-100 text-xs font-semibold h-8 cursor-pointer"
                >
                  {simulatingCancellation ? 'Simulating...' : 'Simulate Penalty (HBX)'}
                </Button>
              )}

              {simulationResult && (
                <div className="p-2.5 rounded-lg bg-indigo-50/50 border border-indigo-200 text-[11px] space-y-1">
                  <div className="flex justify-between font-bold text-slate-900">
                    <span>Penalty:</span>
                    <span className="text-rose-600 tabular-nums">
                      {simulationResult.booking?.cancellationAmount != null
                        ? `${simulationResult.booking?.currency || 'EUR'} ${simulationResult.booking?.cancellationAmount}`
                        : '0.00 (Free)'}
                    </span>
                  </div>
                  {simulationResult.booking?.cancellationReference && (
                    <div className="text-[10px] font-mono text-slate-600 truncate">
                      Sim Ref: {simulationResult.booking.cancellationReference}
                    </div>
                  )}
                </div>
              )}

              {transitionError && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 p-2 text-[11px] text-rose-700 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{transitionError}</span>
                </div>
              )}

              {statusConfig.actions.length === 0 ? (
                <p className="text-[11px] text-slate-400 italic">
                  Terminal state ({statusConfig.label}). No further transitions allowed.
                </p>
              ) : (
                <div className="space-y-2 pt-1">
                  {statusConfig.actions.map((action) => (
                    <Button
                      key={action.id}
                      type="button"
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
                      className="w-full text-xs font-bold h-8 cursor-pointer active:scale-[0.98] transition-transform"
                    >
                      {action.label}
                    </Button>
                  ))}

                  <input
                    type="text"
                    placeholder="Audit note / reason..."
                    value={adminNote}
                    onChange={(e) => setAdminNote(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />

                  {pendingAction && (
                    <div
                      className={`rounded-lg border p-2.5 space-y-2 text-[11px] ${
                        pendingAction.targetStatus === 'cancelled'
                          ? 'bg-rose-50 border-rose-200 text-rose-900'
                          : 'bg-blue-50 border-blue-200 text-blue-900'
                      }`}
                    >
                      <p className="font-bold">
                        Confirm &ldquo;{pendingAction.label}&rdquo;?
                      </p>
                      {pendingAction.targetStatus === 'cancelled' && (
                        <p className="leading-snug">
                          Cancels <strong className="font-mono">{supplierRef || pnr}</strong> on Hotelbeds first.
                        </p>
                      )}
                      <div className="flex gap-1.5 justify-end">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={transitioning}
                          onClick={() => setPendingAction(null)}
                          className="h-7 text-[11px] bg-white cursor-pointer"
                        >
                          Back
                        </Button>
                        <Button
                          type="button"
                          variant={pendingAction.targetStatus === 'cancelled' ? 'destructive' : 'default'}
                          size="sm"
                          disabled={transitioning}
                          onClick={() => executeTransition(pendingAction)}
                          className="h-7 text-[11px] font-bold cursor-pointer"
                        >
                          {transitioning ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            'Confirm'
                          )}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default BookingDetailSheet;
