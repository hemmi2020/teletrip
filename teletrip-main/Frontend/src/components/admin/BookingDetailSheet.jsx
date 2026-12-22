import React, { useState, useEffect } from 'react';
import { 
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription 
} from '../ui/sheet';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { getBookingStatusConfig, getPaymentStatusConfig } from '../../lib/stateMachines';
import { AdminDashboardAPI } from '../../services/adminApi';
import { 
  Building2, User, Calendar, DollarSign, Clock, ShieldCheck, 
  AlertTriangle, FileText, ChevronDown, ChevronRight, CheckCircle2,
  ExternalLink, Printer, Send, CreditCard, Loader2, Check
} from 'lucide-react';

export const BookingDetailSheet = ({ 
  booking, 
  open, 
  onOpenChange, 
  onStatusTransition, 
  onOpenVoucher,
  onHcnSent,
  onPayOnSiteConfirmed,
  showToast 
}) => {
  const DEFAULT_HCN_MESSAGE = 'Please show this Hotel Confirmation Number (HCN) at the hotel reception upon arrival to fast-track your check-in and ensure smooth entry.';
  const [showRawJson, setShowRawJson] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [transitionError, setTransitionError] = useState('');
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

  useEffect(() => {
    if (!booking) return;
    setHcnInput(booking.hotelBooking?.hotelConfirmationNumber || '');
    setHcnRecipient(
      booking.guestInfo?.primaryGuest?.email ||
      booking.holder?.email ||
      booking.user?.email ||
      ''
    );
    setHcnMessage(DEFAULT_HCN_MESSAGE);
  }, [booking?._id, booking?.hotelBooking?.hotelConfirmationNumber]);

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
        recipientEmail: hcnRecipient.trim(),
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

  if (!booking) return null;

  const payOnSitePayment = booking.payOnSitePayment || null;
  const isPayOnSiteBooking = Boolean(payOnSitePayment) || booking.payment?.method === 'pay_on_site';
  const isBookingInactive = ['cancelled', 'expired', 'refunded'].includes(booking.status);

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
    const ref = booking.hotelBooking?.confirmationNumber;
    if (!ref) {
      showToast?.('This booking has not been confirmed on Hotelbeds yet.', 'error');
      return;
    }
    setSimulatingCancellation(true);
    setSimulationResult(null);
    try {
      const res = await AdminDashboardAPI.simulateBookingCancellation(ref);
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

  const statusConfig = getBookingStatusConfig(booking.status);
  const paymentConfig = getPaymentStatusConfig(booking.paymentDetails?.status || booking.paymentStatus);

  const hotelName = booking.hotelBooking?.hotel?.name || 
                    booking.hotelName || 
                    booking.backup?.hotelbedsBookingData?.booking?.hotel?.name || 
                    'Hotel Reservation';

  const roomName = booking.hotelBooking?.rooms?.[0]?.name || 
                   booking.roomType || 
                   'Standard Room';

  const checkIn = booking.hotelBooking?.checkIn || booking.checkIn;
  const checkOut = booking.hotelBooking?.checkOut || booking.checkOut;
  const guestName = booking.holder 
    ? `${booking.holder.name} ${booking.holder.surname}` 
    : (booking.user ? `${booking.user.fullname?.firstname || ''} ${booking.user.fullname?.lastname || ''}`.trim() : 'Guest');

  const guestEmail = booking.holder?.email || booking.user?.email || 'N/A';
  const guestPhone = booking.holder?.phone || booking.user?.phone || 'N/A';
  const pnr = booking.bookingReference || booking.bookingId || booking._id;
  const supplierRef = booking.hotelBooking?.reference || booking.supplierReference || 'N/A';

  const totalPKR = booking.currencyConversion?.totalPKR 
    ? Math.round(booking.currencyConversion.totalPKR) 
    : (booking.totalAmount || booking.pricing?.totalAmount || 0);

  const supplierNet = booking.hotelBooking?.totalNet || 
                      booking.backup?.hotelbedsBookingData?.booking?.totalNet || 
                      0;

  const supplierCurrency = (
    booking.backup?.hotelbedsBookingData?.booking?.currency ||
    (booking.hotelBooking?.currency && booking.hotelBooking.currency.toUpperCase() !== 'PKR' ? booking.hotelBooking.currency : null) ||
    (booking.currencyConversion?.fromCurrency && booking.currencyConversion.fromCurrency.toUpperCase() !== 'PKR' ? booking.currencyConversion.fromCurrency : null) ||
    booking.currencyConversion?.originalCurrency ||
    booking.hotelBooking?.currency ||
    'AED'
  ).toUpperCase();

  const cancellationPolicies = booking.hotelBooking?.rooms?.[0]?.cancellationPolicies || [];

  const handleActionClick = async (action) => {
    if (!window.confirm(`Are you sure you want to transition this booking to "${action.label}"?`)) {
      return;
    }

    try {
      setTransitioning(true);
      setTransitionError('');
      await onStatusTransition(booking._id, action.targetStatus, adminNote);
      if (showToast) showToast(`Booking status updated to ${action.targetStatus}`, 'success');
      setAdminNote('');
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || 'Transition failed';
      setTransitionError(msg);
      if (showToast) showToast(msg, 'error');
    } finally {
      setTransitioning(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-2xl overflow-y-auto p-0 flex flex-col bg-white">
        {/* Header */}
        <div className="p-6 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                  PNR: {pnr}
                </span>
                <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${statusConfig.badgeClass}`}>
                  {statusConfig.label}
                </span>
                <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${paymentConfig.badgeClass}`}>
                  Payment: {paymentConfig.label}
                </span>
              </div>
              <SheetTitle className="text-xl font-extrabold text-slate-900 tracking-tight">
                {hotelName}
              </SheetTitle>
              <SheetDescription className="text-xs text-slate-500 mt-0.5">
                Supplier Reference: <span className="font-mono font-semibold text-slate-700">{supplierRef}</span>
              </SheetDescription>
            </div>

            {onOpenVoucher && (
              <Button 
                variant="outline" 
                size="sm"
                onClick={() => onOpenVoucher(booking)}
                className="shrink-0 flex items-center gap-1.5 text-xs font-semibold"
              >
                <Printer className="w-3.5 h-3.5" />
                Voucher
              </Button>
            )}
          </div>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-6 flex-1 text-sm text-slate-700">
          {/* Guest Information */}
          <div className="rounded-xl border border-slate-200/90 p-4 bg-white shadow-2xs">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-blue-600" />
              Guest Contact Details
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-400 block">Lead Guest:</span>
                <span className="font-bold text-slate-900 text-sm">{guestName}</span>
              </div>
              <div>
                <span className="text-slate-400 block">Email Address:</span>
                <span className="font-semibold text-slate-900 truncate block">{guestEmail}</span>
              </div>
              <div>
                <span className="text-slate-400 block">Phone Number:</span>
                <span className="font-semibold text-slate-900">{guestPhone}</span>
              </div>
              <div>
                <span className="text-slate-400 block">Rooms / Guests:</span>
                <span className="font-semibold text-slate-900">
                  {booking.hotelBooking?.rooms?.length || 1} Room(s)
                </span>
              </div>
            </div>
          </div>

          {/* Stay & Room Details */}
          <div className="rounded-xl border border-slate-200/90 p-4 bg-white shadow-2xs">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-blue-600" />
              Reservation & Room Specs
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-400 block">Check-In Date:</span>
                <span className="font-bold text-slate-900">
                  {checkIn ? new Date(checkIn).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : 'N/A'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Check-Out Date:</span>
                <span className="font-bold text-slate-900">
                  {checkOut ? new Date(checkOut).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : 'N/A'}
                </span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-400 block">Room Category:</span>
                <span className="font-semibold text-slate-900">{roomName}</span>
              </div>
            </div>
          </div>

          {/* Financial Breakdown */}
          <div className="rounded-xl border border-slate-200/90 p-4 bg-white shadow-2xs">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
              <DollarSign className="w-3.5 h-3.5 text-blue-600" />
              Financial & Currency Accounting
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                <span className="text-slate-400 block text-[11px]">Customer Total:</span>
                <span className="text-base font-extrabold text-blue-700">
                  PKR {totalPKR.toLocaleString()}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                <span className="text-slate-400 block text-[11px]">Supplier Net Cost:</span>
                <span className="text-base font-bold text-slate-800">
                  {supplierCurrency} {supplierNet}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 col-span-2 sm:col-span-1">
                <span className="text-slate-400 block text-[11px]">Estimated Margin:</span>
                <span className="text-base font-bold text-emerald-600">
                  {totalPKR > 0 && supplierNet > 0 ? 'Verified' : 'Net Rate'}
                </span>
              </div>
            </div>
          </div>

          {/* Cancellation Deadlines & Hotelbeds Comparison */}
          <div className="rounded-xl border border-amber-200/90 p-4 bg-amber-50/30 shadow-2xs space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              Cancellation Deadlines &amp; Hotelbeds Comparison
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                <span className="text-slate-400 block text-[11px]">Real Hotelbeds Cancellation Deadline:</span>
                <span className="font-bold text-slate-900">
                  {(() => {
                    const dl =
                      booking.hotelbedsCancellationDeadline ||
                      booking.hotelBooking?.rooms?.[0]?.cancellationPolicies?.[0]?.from ||
                      booking.backup?.hotelbedsBookingData?.booking?.hotel?.rooms?.[0]?.rates?.[0]?.cancellationPolicies?.[0]?.from ||
                      null;
                    return dl ? new Date(dl).toLocaleString() : 'Not specified / NRF';
                  })()}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                <span className="text-slate-400 block text-[11px]">Telitrip Auto-Cancel Time:</span>
                <span className="font-bold text-red-700">
                  {booking.autoCancelAt ? new Date(booking.autoCancelAt).toLocaleString() : 'N/A (Paid or no timer)'}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                <span className="text-slate-400 block text-[11px]">Original Client Reference (TT):</span>
                <span className="font-mono font-semibold text-slate-800">
                  {booking.backup?.clientReference || booking.bookingReference || 'N/A'}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                <span className="text-slate-400 block text-[11px]">Expiry Warning Email &amp; Push:</span>
                <span className={`font-semibold ${booking.autoCancelWarningSentAt ? 'text-emerald-700' : 'text-slate-600'}`}>
                  {booking.autoCancelWarningSentAt
                    ? `Sent ${new Date(booking.autoCancelWarningSentAt).toLocaleString()}`
                    : 'Not sent yet'}
                </span>
              </div>
            </div>

            {booking.backup?.hotelbedsBookingData?.booking && (
              <div className="p-3 rounded-lg bg-white border border-slate-200 text-[11px] space-y-1.5">
                <div className="font-bold text-slate-800 uppercase tracking-wide text-[10px]">
                  Supplier Snapshot (Hotelbeds API)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-slate-700">
                  <div>
                    <span className="text-slate-400 block">HB Status:</span>
                    <span className="font-bold">{booking.backup.hotelbedsBookingData.booking.status || 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">HB Reference:</span>
                    <span className="font-mono font-bold text-blue-700">
                      {booking.backup.hotelbedsBookingData.booking.reference || 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">HB Total Net:</span>
                    <span className="font-bold">
                      {booking.backup.hotelbedsBookingData.booking.currency || supplierCurrency}{' '}
                      {booking.backup.hotelbedsBookingData.booking.totalNet || supplierNet}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Holder:</span>
                    <span className="font-semibold">
                      {booking.backup.hotelbedsBookingData.booking.holder?.name} {booking.backup.hotelbedsBookingData.booking.holder?.surname}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Hotel Code:</span>
                    <span className="font-mono font-semibold">
                      {booking.backup.hotelbedsBookingData.booking.hotel?.code || booking.hotelBooking?.hotelCode || 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Rate Class:</span>
                    <span className="font-semibold">
                      {booking.backup.hotelbedsBookingData.booking.hotel?.rooms?.[0]?.rates?.[0]?.rateClass ||
                        booking.hotelBooking?.rooms?.[0]?.rateClass || 'N/A'}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Hotel Confirmation Number (HCN) Personal Client Email */}
          <form onSubmit={handleSendHcn} className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-blue-900 flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5 text-blue-600" />
                  Personal Hotel Confirmation Number (HCN) Email
                </h4>
                <p className="text-[11px] text-blue-700 mt-0.5">
                  HCN is omitted from the public voucher and emailed personally to the client for fast-track hotel entry.
                </p>
              </div>
              {booking.hotelBooking?.hcnSentAt && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  <CheckCircle2 className="w-3 h-3" />
                  Sent {new Date(booking.hotelBooking.hcnSentAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  HCN (Hotel Confirmation Number) *
                </label>
                <input
                  type="text"
                  value={hcnInput}
                  onChange={(e) => setHcnInput(e.target.value)}
                  placeholder="e.g. HTL-982341"
                  className="w-full px-3 py-2 text-xs font-mono font-bold rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Client Email *
                </label>
                <input
                  type="email"
                  value={hcnRecipient}
                  onChange={(e) => setHcnRecipient(e.target.value)}
                  placeholder="client@example.com"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Personal Fast-Track Email Message
              </label>
              <textarea
                rows={2}
                value={hcnMessage}
                onChange={(e) => setHcnMessage(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              {booking.hotelBooking?.hotelConfirmationNumber ? (
                <span className="text-[11px] text-slate-600">
                  Saved HCN: <strong className="font-mono text-slate-900">{booking.hotelBooking.hotelConfirmationNumber}</strong>
                </span>
              ) : (
                <span className="text-[11px] text-slate-500">No HCN saved yet</span>
              )}
              <Button
                type="submit"
                size="sm"
                disabled={sendingHcn}
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 mr-1.5" />
                {sendingHcn
                  ? 'Sending Email...'
                  : booking.hotelBooking?.hcnSentAt
                    ? 'Update & Resend HCN Email'
                    : 'Send HCN Email'}
              </Button>
            </div>
          </form>

          {/* Cancellation Rules */}
          {cancellationPolicies.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-800 mb-2 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                Cancellation Deadlines & Penalties
              </h4>
              <div className="space-y-1.5 text-xs text-amber-900">
                {cancellationPolicies.map((p, idx) => (
                  <div key={idx} className="flex justify-between items-center py-1 border-b border-amber-200/60 last:border-0">
                    <span>From: {new Date(p.from).toLocaleString()}</span>
                    <span className="font-bold">Penalty: {supplierCurrency} {p.amount}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Bedsonline APITUDE Cancellation Simulation Engine (only for live Hotelbeds-confirmed active bookings) */}
          {Boolean(booking.hotelBooking?.confirmationNumber) && !isBookingInactive && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-indigo-600" />
                    Bedsonline APITUDE Cancellation Simulator
                  </h4>
                  <p className="text-[11px] text-indigo-700 mt-0.5">
                    Simulate real-time penalty charges and cancellation reference directly from Bedsonline without cancelling.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={simulatingCancellation}
                  onClick={handleSimulateCancellation}
                  className="bg-white border-indigo-300 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold shrink-0 cursor-pointer"
                >
                  {simulatingCancellation ? 'Simulating...' : 'Simulate Penalty'}
                </Button>
              </div>

              {simulationResult && (
                <div className="mt-3 p-3 bg-white rounded-lg border border-indigo-200 text-xs text-slate-800 space-y-1.5">
                  <div className="flex justify-between items-center font-bold text-slate-900 border-b pb-1.5">
                    <span>Simulation Status:</span>
                    <Badge variant="emerald">{simulationResult.booking?.status || 'SIMULATED'}</Badge>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Supplier Penalty Amount:</span>
                    <span className="font-bold text-red-600">
                      {simulationResult.booking?.cancellationAmount != null 
                        ? `${simulationResult.booking?.currency || 'EUR'} ${simulationResult.booking?.cancellationAmount}` 
                        : '0.00 (Free Cancellation)'}
                    </span>
                  </div>
                  {simulationResult.booking?.cancellationReference && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">Simulation Reference:</span>
                      <span className="font-mono text-slate-700">{simulationResult.booking.cancellationReference}</span>
                    </div>
                  )}
                  <p className="text-[10px] text-slate-500 pt-1 italic">
                    Simulation completed against Bedsonline live APITUDE. The booking remains ACTIVE until you trigger cancellation.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Pay on Site — Collect Payment & Confirm on Hotelbeds */}
          {isPayOnSiteBooking && (
            <div className={`rounded-xl border p-4 shadow-2xs space-y-3 ${
              isBookingInactive
                ? 'border-rose-200 bg-rose-50/60'
                : payOnSitePayment?.status === 'completed' || booking.payment?.status === 'completed'
                  ? 'border-emerald-200 bg-emerald-50/60'
                  : 'border-amber-200 bg-amber-50/60'
            }`}>
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-amber-600" />
                  Pay on Site / Pay Later
                </h4>
                <Badge variant={isBookingInactive ? 'destructive' : (payOnSitePayment?.status === 'completed' ? 'emerald' : 'secondary')}>
                  {isBookingInactive ? `Disabled (${booking.status})` : (payOnSitePayment?.status === 'completed' || booking.payment?.status === 'completed' ? 'Paid' : 'Payment Pending')}
                </Badge>
              </div>

              {isBookingInactive ? (
                <p className="text-xs text-rose-700 font-medium">
                  Pay-on-Site confirmation is disabled because this booking is already <strong>{booking.status}</strong>.
                </p>
              ) : (payOnSitePayment?.status === 'completed' || booking.payment?.status === 'completed') ? (
                <p className="text-xs text-emerald-700 font-medium flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  Payment received and confirmed.
                  {(payOnSitePayment?.metadata?.hotelbedsReference || booking.hotelBooking?.confirmationNumber) && (
                    <span className="font-mono font-bold">Ref: {payOnSitePayment?.metadata?.hotelbedsReference || booking.hotelBooking?.confirmationNumber}</span>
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
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Payment Method</label>
                      <select
                        value={payOnSiteMethod}
                        onChange={(e) => setPayOnSiteMethod(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                      >
                        <option value="cash">Cash</option>
                        <option value="card">Card (Swipe/Insert)</option>
                        <option value="bank_transfer">Bank Transfer</option>
                        <option value="easypaisa">Easypaisa</option>
                        <option value="jazzcash">JazzCash</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Receipt / Note (optional)</label>
                      <input
                        type="text"
                        value={payOnSiteNote}
                        onChange={(e) => setPayOnSiteNote(e.target.value)}
                        placeholder="e.g. Receipt #1234"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                  <Button
                    type="button"
                    disabled={confirmingPayOnSite || !payOnSitePayment?._id}
                    onClick={handleConfirmPayOnSite}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    {confirmingPayOnSite ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Confirming with Hotelbeds...
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        Mark Payment Received & Confirm on Hotelbeds
                      </>
                    )}
                  </Button>
                </>
              )}
            </div>
          )}

          {/* State Machine Transition Actions */}
          <div className="rounded-xl border border-slate-200/90 p-4 bg-slate-50/50 shadow-2xs">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 mb-2.5 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
              State Machine Status Transition Controls
            </h4>

            {transitionError && (
              <div className="mb-3 rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="font-medium">{transitionError}</span>
              </div>
            )}

            {statusConfig.actions.length === 0 ? (
              <p className="text-xs text-slate-400 italic">
                Booking is in terminal state ({statusConfig.label}). No further automatic transitions are permitted.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex gap-2 flex-wrap">
                  {statusConfig.actions.map(action => (
                    <Button
                      key={action.id}
                      variant={action.variant === 'destructive' ? 'destructive' : (action.variant === 'primary' ? 'default' : 'outline')}
                      size="sm"
                      disabled={transitioning}
                      onClick={() => handleActionClick(action)}
                      className="text-xs font-bold"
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
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white"
                />
              </div>
            )}
          </div>

          {/* Raw Hotelbeds Payload Inspector */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <button
              onClick={() => setShowRawJson(!showRawJson)}
              className="w-full flex items-center justify-between p-3.5 text-xs font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 transition"
            >
              <span className="flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-slate-500" />
                Raw Booking & Supplier JSON Payload
              </span>
              {showRawJson ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
            {showRawJson && (
              <div className="p-3 bg-slate-900 text-slate-100 max-h-72 overflow-auto text-xs font-mono">
                <pre>{JSON.stringify(booking, null, 2)}</pre>
              </div>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};
export default BookingDetailSheet;
