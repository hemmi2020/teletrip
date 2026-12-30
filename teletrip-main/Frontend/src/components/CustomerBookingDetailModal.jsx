import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from './ui/dialog';
import {
  Copy,
  Check,
  MapPin,
  Calendar,
  User,
  CreditCard,
  Clock,
  CheckCircle,
  XCircle,
  Download,
  DollarSign,
  LifeBuoy,
  MessageSquare,
  Hotel,
  Compass,
  Car,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { getBookingSummary } from '../lib/bookingDisplay';
import { formatFullDate, formatFullDateTime } from '../utils/dateFormat';
import { formatCurrency } from '../services/dashboardApi';

const safeDate = (d) => {
  if (!d) return 'N/A';
  return formatFullDate(d) || String(d);
};

const STATUS_PILLS = {
  completed: 'bg-emerald-50 text-[#1F6A5B] border-emerald-200/80',
  confirmed: 'bg-blue-50 text-blue-700 border-blue-200/80',
  pending: 'bg-amber-50 text-[#9C621E] border-amber-200/80',
  cancelled: 'bg-red-50 text-[#B3453D] border-red-200/80',
  cancellation_requested: 'bg-orange-50 text-orange-700 border-orange-200/80',
  failed: 'bg-red-50 text-[#B3453D] border-red-200/80',
  refunded: 'bg-slate-100 text-slate-700 border-slate-200',
};

export const CustomerBookingDetailModal = ({
  booking,
  open,
  onOpenChange,
  onPayNow,
  onVoucher,
  onRequestCancelSupport,
  onOpenSupport,
  toPKR,
}) => {
  const [copiedRef, setCopiedRef] = useState(false);

  if (!booking) return null;

  const summary = getBookingSummary(booking);
  const isHotel = summary.type === 'hotel';
  const isActivity = summary.type === 'activity';
  const isTransfer = summary.type === 'transfer';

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
    return toPKR ? toPKR(amt, cur || bookingCurrency) : formatCurrency(amt || 0);
  };

  const isPaidBooking =
    booking.payment?.status === 'completed' ||
    booking.paymentStatus === 'paid' ||
    booking.paymentStatus === 'completed' ||
    ((booking.status === 'confirmed' || booking.status === 'completed') &&
      booking.payment?.status !== 'pending' &&
      booking.paymentStatus !== 'unpaid' &&
      booking.paymentStatus !== 'pending');

  const isInactive = ['cancelled', 'refunded', 'expired'].includes(booking.status);
  const isUnpaidLocked = !isPaidBooking && !isInactive;
  const canRequestCancel = !isInactive && booking.status !== 'completed';

  const primaryRoom = booking.hotelBooking?.rooms?.[0];
  const isNonRefundable = primaryRoom?.rateClass === 'NRF' || booking.rateClass === 'NRF';
  const cancellationPolicies = primaryRoom?.cancellationPolicies || [];
  const sortedPolicies = [...cancellationPolicies].sort((a, b) => new Date(a.from) - new Date(b.from));
  const customerDeadlineRaw =
    booking.customerCancellationDeadline ||
    (!isNonRefundable && sortedPolicies[0]?.from) ||
    null;
  const customerDeadlineMs = customerDeadlineRaw ? new Date(customerDeadlineRaw).getTime() : NaN;
  const hasFreeCancellation =
    !isNonRefundable &&
    booking.isFreeCancellation !== false &&
    Number.isFinite(customerDeadlineMs) &&
    Date.now() < customerDeadlineMs;

  const nightsCount = (() => {
    if (!isHotel) return null;
    if (booking.hotelBooking?.nights) return booking.hotelBooking.nights;
    const ci = booking.checkInDate || booking.hotelBooking?.checkIn;
    const co = booking.checkOutDate || booking.hotelBooking?.checkOut;
    if (!ci || !co) return null;
    const diff = Math.round((new Date(co) - new Date(ci)) / (1000 * 60 * 60 * 24));
    return diff > 0 ? diff : null;
  })();

  const displayRef =
    booking.bookingReference ||
    booking.hotelBooking?.confirmationNumber ||
    booking.transferBooking?.reference ||
    booking.activityBooking?.reference ||
    booking._id;

  const hcn =
    booking.hotelBooking?.hotelConfirmationNumber ||
    booking.backup?.hotelbedsBookingData?.booking?.hotel?.hotelConfirmationNumber ||
    null;

  const paymentMethodLabel = (() => {
    const raw = booking.payment?.method || booking.paymentMethod || (isUnpaidLocked ? 'pay_on_site' : '');
    if (!raw) return 'Online Payment';
    if (raw === 'pay_on_site') return 'Pay on Site / Later';
    if (String(raw).toLowerCase() === 'hblpay') return 'HBLPay';
    return String(raw).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  })();

  const paymentPill = isPaidBooking
    ? { label: 'Paid', cls: 'bg-emerald-50 text-[#1F6A5B] border-emerald-200/80' }
    : booking.status === 'refunded'
    ? { label: 'Refunded', cls: 'bg-slate-100 text-slate-700 border-slate-200' }
    : isInactive
    ? { label: 'Unpaid', cls: 'bg-slate-100 text-slate-500 border-slate-200' }
    : { label: 'Payment Due', cls: 'bg-amber-50 text-[#9C621E] border-amber-200/80' };

  const statusKey = String(booking.status || 'pending').toLowerCase();

  const handleCopyRef = () => {
    navigator.clipboard?.writeText(String(displayRef)).catch(() => {});
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 1800);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] sm:w-full max-w-4xl max-h-[90vh] overflow-hidden p-0 flex flex-col bg-white rounded-2xl border border-slate-200 shadow-2xl">
        {/* Top Modal Header (Admin CMS Sheet Pattern) */}
        <div className="px-4 sm:px-6 py-4 bg-slate-50/90 border-b border-slate-200 flex items-center justify-between gap-3 pr-12 flex-wrap shrink-0">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <button
              type="button"
              onClick={handleCopyRef}
              title="Copy booking reference"
              className="inline-flex items-center gap-1.5 text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-900 tabular-nums transition-colors cursor-pointer"
            >
              <span>{displayRef}</span>
              {copiedRef ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-slate-400" />
              )}
            </button>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border capitalize ${
                STATUS_PILLS[statusKey] || STATUS_PILLS.pending
              }`}
            >
              {statusKey.replace(/_/g, ' ')}
            </span>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${paymentPill.cls}`}
            >
              {paymentPill.label}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                isActivity
                  ? 'bg-purple-50 text-purple-700 border-purple-200'
                  : isTransfer
                  ? 'bg-cyan-50 text-cyan-700 border-cyan-200'
                  : 'bg-blue-50 text-blue-700 border-blue-200/80'
              }`}
            >
              {isActivity ? <Compass className="w-3 h-3" /> : isTransfer ? <Car className="w-3 h-3" /> : <Hotel className="w-3 h-3" />}
              {summary.typeLabel || 'Hotel'}
            </span>
          </div>

          <DialogTitle className="sr-only">Booking Details {displayRef}</DialogTitle>
          <DialogDescription className="sr-only">
            Complete reservation summary, payment status, cancellation policy, and support options.
          </DialogDescription>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Hero Property / Service Banner */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                {isUnpaidLocked ? 'Reserved Booking (Payment Pending)' : summary.title}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 flex items-center gap-1.5 mt-1">
                <MapPin className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                <span>
                  {isUnpaidLocked
                    ? 'Full property address & voucher unlock immediately after payment.'
                    : summary.location || summary.subtitle || 'Confirmed reservation'}
                </span>
              </p>
              {booking.createdAt && (
                <p className="text-[11px] text-slate-400 mt-1">
                  Booked on {safeDate(booking.createdAt)}
                </p>
              )}
            </div>
            <div className="sm:text-right shrink-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Total Amount</p>
              <p className="text-2xl font-extrabold text-slate-900 tabular-nums">
                {convertPKR(booking.totalAmount || booking.pricing?.totalAmount)}
              </p>
              <p className="text-[11px] text-slate-500">{paymentMethodLabel}</p>
            </div>
          </div>

          {/* Unpaid / Payment Required Banner */}
          {isUnpaidLocked && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-4 space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="text-xs sm:text-sm text-amber-950">
                    <p className="font-bold">Payment Required to Unlock Voucher &amp; Full Details</p>
                    <p className="text-amber-800 mt-0.5">
                      Your reservation is currently held. Complete payment before the deadline below to confirm and unlock your Telitrip voucher.
                    </p>
                  </div>
                </div>
                {onPayNow && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenChange(false);
                      onPayNow(booking);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shrink-0 cursor-pointer shadow-2xs"
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                    Pay Now
                  </button>
                )}
              </div>
              {booking.autoCancelAt && (
                <div className="pt-2 border-t border-amber-200/70 flex flex-wrap items-center justify-between gap-2 text-xs text-red-800 font-semibold">
                  <span className="flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    Payment &amp; free-cancellation deadline: {formatFullDateTime(booking.autoCancelAt)}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Cancelled Banner */}
          {booking.status === 'cancelled' && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs sm:text-sm text-red-900 space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <XCircle className="w-4 h-4 text-red-600" />
                Booking Cancelled
              </p>
              {booking.cancellationReason && <p>Reason: {booking.cancellationReason}</p>}
              {booking.cancelledAt && <p>Cancelled on: {safeDate(booking.cancelledAt)}</p>}
              {booking.refundAmount > 0 && (
                <p className="text-emerald-700 font-semibold">
                  Refund Amount: {convertPKR(booking.refundAmount)}
                </p>
              )}
            </div>
          )}

          {/* Core Info Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Dates & Service Details */}
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-blue-600" />
                {isHotel ? 'Stay Schedule' : isTransfer ? 'Transfer Schedule' : 'Experience Schedule'}
              </h3>
              {isHotel ? (
                <div className="grid grid-cols-2 gap-3 text-xs sm:text-sm">
                  <div>
                    <p className="text-[11px] text-slate-500">Check-in</p>
                    <p className="font-semibold text-slate-900">{safeDate(booking.checkInDate || booking.hotelBooking?.checkIn)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500">Check-out</p>
                    <p className="font-semibold text-slate-900">{safeDate(booking.checkOutDate || booking.hotelBooking?.checkOut)}</p>
                  </div>
                  {nightsCount && (
                    <div>
                      <p className="text-[11px] text-slate-500">Duration</p>
                      <p className="font-semibold text-slate-900">{nightsCount} Night{nightsCount > 1 ? 's' : ''}</p>
                    </div>
                  )}
                  <div>
                    <p className="text-[11px] text-slate-500">Rooms</p>
                    <p className="font-semibold text-slate-900">
                      {booking.hotelBooking?.rooms?.length || 1} Room{(booking.hotelBooking?.rooms?.length || 1) > 1 ? 's' : ''}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5 text-xs sm:text-sm">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">{isTransfer ? 'Pickup Date' : 'Date'}</span>
                    <span className="font-semibold text-slate-900">{safeDate(summary.startDate)}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">{isTransfer ? 'Passengers' : 'Travelers'}</span>
                    <span className="font-semibold text-slate-900">{summary.unitLabel}</span>
                  </div>
                  {summary.subtitle && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">{isTransfer ? 'Service' : 'Package'}</span>
                      <span className="font-semibold text-slate-900 text-right">{summary.subtitle}</span>
                    </div>
                  )}
                </div>
              )}

              {!isUnpaidLocked && hcn && (
                <div className="pt-2 border-t border-slate-200/70">
                  <p className="text-[11px] text-slate-500">Hotel Confirmation Number (HCN)</p>
                  <p className="text-xs font-mono font-bold text-[#1F6A5B] mt-0.5">{hcn}</p>
                </div>
              )}
            </div>

            {/* Primary Traveler & Payment */}
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-blue-600" />
                Traveler &amp; Payment
              </h3>
              {booking.guestInfo?.primaryGuest ? (
                <div className="space-y-1 text-xs sm:text-sm">
                  <p className="font-semibold text-slate-900">
                    {booking.guestInfo.primaryGuest.firstName} {booking.guestInfo.primaryGuest.lastName}
                  </p>
                  {booking.guestInfo.primaryGuest.email && (
                    <p className="text-slate-600 text-xs">{booking.guestInfo.primaryGuest.email}</p>
                  )}
                  {booking.guestInfo.primaryGuest.phone && (
                    <p className="text-slate-600 text-xs">{booking.guestInfo.primaryGuest.phone}</p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Primary account holder</p>
              )}

              <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between text-xs">
                <span className="text-slate-500 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-slate-400" />
                  {paymentMethodLabel}
                </span>
                <span className="font-bold text-slate-900 tabular-nums">
                  {convertPKR(booking.totalAmount || booking.pricing?.totalAmount)}
                </span>
              </div>
            </div>
          </div>

          {/* Room Breakdown (Paid Hotel Bookings) */}
          {!isUnpaidLocked && booking.hotelBooking?.rooms?.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Room &amp; Board Details
              </h3>
              <div className="space-y-2">
                {booking.hotelBooking.rooms.map((room, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs sm:text-sm bg-slate-50 rounded-xl px-4 py-3 border border-slate-200/70"
                  >
                    <span className="font-semibold text-slate-900">
                      {booking.hotelBooking.rooms.length > 1 ? `Room ${idx + 1}: ` : ''}
                      {room.roomName || 'Standard Room'}
                    </span>
                    <span className="text-slate-600 text-xs">
                      {room.adults || 0} Adult{(room.adults || 0) !== 1 ? 's' : ''}
                      {room.children > 0 ? `, ${room.children} Child${room.children !== 1 ? 'ren' : ''}` : ''} ·{' '}
                      {room.boardName || 'Room Only'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Cancellation Policy */}
          {!isUnpaidLocked && (
            <div
              className={`rounded-xl border p-4 text-xs sm:text-sm ${
                hasFreeCancellation
                  ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {hasFreeCancellation ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="font-bold">
                    {hasFreeCancellation ? 'Free Cancellation Available' : 'Non-Refundable Booking'}
                  </p>
                  <p className="text-xs mt-0.5">
                    {hasFreeCancellation
                      ? `Free cancellation until ${formatFullDateTime(customerDeadlineRaw)} (Non-Refundable thereafter). To request cancellation, please submit a support ticket below and our team will process it promptly.`
                      : 'This reservation is non-refundable. If you need assistance or have special circumstances, please open a support ticket below.'}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Action Bar */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-50/90 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {onOpenSupport && (
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  onOpenSupport(booking);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer"
              >
                <LifeBuoy className="w-3.5 h-3.5 text-blue-600" />
                Open Support Ticket
              </button>
            )}
            <a
              href={`https://wa.me/923001234567?text=${encodeURIComponent(
                `Hi Telitrip Support, I need help with booking ${displayRef} (${summary.title || 'Booking'}).`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              WhatsApp Help
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canRequestCancel && onRequestCancelSupport && (
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  onRequestCancelSupport(booking);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-rose-700 bg-white border border-rose-200 hover:bg-rose-50 cursor-pointer"
              >
                <XCircle className="w-3.5 h-3.5" />
                Request Cancellation
              </button>
            )}
            {isPaidBooking && onVoucher && (
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  onVoucher(booking);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 cursor-pointer shadow-2xs"
              >
                <Download className="w-3.5 h-3.5" />
                Download Voucher
              </button>
            )}
            {isUnpaidLocked && onPayNow && (
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  onPayNow(booking);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 cursor-pointer shadow-2xs"
              >
                <DollarSign className="w-3.5 h-3.5" />
                Pay Now
              </button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default CustomerBookingDetailModal;
