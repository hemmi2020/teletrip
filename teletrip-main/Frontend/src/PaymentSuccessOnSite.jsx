import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Clock, Calendar, CreditCard, Home, FileText,
  Lock, ArrowRight, ShieldCheck, Copy, Check, MessageCircle
} from 'lucide-react';
import Header from './components/Header';
import Footer from './components/Footer';

const PaymentSuccessOnSite = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const bookingData = location.state || {};

  const {
    bookingId,
    bookingReference,
    amount,
    currency = 'PKR',
    bookingDetails = {},
    bookingType = 'hotel'
  } = bookingData;

  const isTransfer = bookingType === 'transfer';
  const isActivity = bookingType === 'activity';

  const fmtLongDate = (d) => {
    if (!d) return 'N/A';
    const parsed = new Date(d);
    if (isNaN(parsed.getTime())) return String(d);
    return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  };

  const [copied, setCopied] = useState(false);
  const displayRef = bookingReference || bookingDetails.bookingReference || bookingId || 'Pending';
  const checkoutBookingTarget = bookingId || bookingReference;
  const checkInDate = bookingDetails.checkIn || bookingDetails.pickupDate;
  const checkOutDate = bookingDetails.checkOut || bookingDetails.pickupDate;

  const handleCopyRef = () => {
    if (!displayRef || displayRef === 'Pending') return;
    navigator.clipboard.writeText(String(displayRef)).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <>
      <Header />
      <div className="pt-20 min-h-screen bg-slate-50 flex flex-col justify-between">
        <div className="max-w-xl w-full mx-auto px-4 py-10 md:py-16">
          {/* Reserved Card */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            {/* Top Status Strip */}
            <div className="bg-gradient-to-r from-[#0f172a] to-[#1e3a8a] px-6 py-6 text-white text-center">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[11px] font-bold uppercase tracking-wider mb-3">
                <Clock className="w-3.5 h-3.5" />
                <span>Reserved · Payment Required</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                {isTransfer ? 'Transfer Reserved' : isActivity ? 'Activity Reserved' : 'Booking Reserved'}
              </h1>
              <p className="text-sm text-blue-100 mt-2 max-w-md mx-auto leading-relaxed">
                Your booking has been reserved. Please complete your payment to unlock full booking details and your Telitrip voucher.
              </p>
            </div>

            <div className="p-6 space-y-5">
              {/* Booking Reference & Amount Due */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Booking Reference
                    </span>
                    {displayRef !== 'Pending' && (
                      <button
                        type="button"
                        onClick={handleCopyRef}
                        className="text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                        title="Copy booking reference"
                      >
                        {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    )}
                  </div>
                  <p className="text-lg font-extrabold font-mono text-slate-900 mt-1 break-all tabular-nums">
                    {displayRef}
                  </p>
                </div>

                <div className="rounded-xl bg-blue-50/70 border border-blue-200 p-4 sm:text-right">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 block">
                    Amount Due
                  </span>
                  <p className="text-xl font-black text-blue-700 mt-1 tabular-nums">
                    {amount ? `${currency} ${Number(amount).toLocaleString()}` : 'Pending Verification'}
                  </p>
                </div>
              </div>

              {/* Dates */}
              <div className="rounded-xl border border-slate-200 p-4 bg-white">
                <div className="grid grid-cols-2 gap-4 items-center">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {isTransfer ? 'Pickup Date' : isActivity ? 'Start Date' : 'Check-in'}
                    </span>
                    <p className="text-sm font-bold text-slate-900 mt-1">{fmtLongDate(checkInDate)}</p>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1 justify-end">
                      <Calendar className="w-3 h-3" />
                      {isTransfer ? 'End Date' : isActivity ? 'End Date' : 'Check-out'}
                    </span>
                    <p className="text-sm font-bold text-slate-900 mt-1">{fmtLongDate(checkOutDate)}</p>
                  </div>
                </div>
              </div>

              {/* Voucher Lock Notice */}
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3">
                <div className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center shrink-0 mt-0.5">
                  <Lock className="w-4 h-4 text-amber-700" />
                </div>
                <div className="text-xs text-amber-900 leading-relaxed">
                  <strong className="block font-bold mb-0.5">Voucher & Full Details Locked Until Payment</strong>
                  <span>
                    Property details, room confirmation, and your official Telitrip voucher will unlock immediately once online payment is completed. Your room and rate are locked until your payment deadline.
                  </span>
                </div>
              </div>

              {/* Primary Pay Now CTA */}
              {checkoutBookingTarget && (
                <button
                  type="button"
                  onClick={() => navigate(`/checkout?bookingId=${encodeURIComponent(checkoutBookingTarget)}`)}
                  className="w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-[#2563eb] to-[#1d4ed8] hover:from-[#1d4ed8] hover:to-[#1e40af] text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" />
                  <span>Pay Now to Get Voucher & Details</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              {/* Secondary Links */}
              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => navigate('/account')}
                  className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>View My Bookings</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/home')}
                  className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Home className="w-3.5 h-3.5" />
                  <span>Back to Home</span>
                </button>
              </div>
            </div>

            <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-center gap-3 text-[11px] text-slate-500 flex-wrap">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                Need help? +92 300 0347881
              </span>
              <a
                href="https://wa.me/923000347881"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp Support
              </a>
            </div>
          </div>
        </div>
        <Footer />
      </div>
    </>
  );
};

export default PaymentSuccessOnSite;
