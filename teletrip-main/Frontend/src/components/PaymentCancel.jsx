import React, { useEffect, useState, useContext } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { UserDataContext } from './CartSystem';
import Header from './Header';
import Footer from './Footer';
import {
  XCircle,
  CreditCard,
  Clock,
  Eye,
  EyeOff,
  Copy,
  Check,
  Home,
  RefreshCw,
  FileText,
  ShieldCheck,
  MessageCircle
} from 'lucide-react';

const WHATSAPP_SUPPORT_URL = 'https://wa.me/923000347881';

const PaymentCancel = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  useContext(UserDataContext);

  const [cancelData, setCancelData] = useState({
    responseCode: null,
    responseMessage: '',
    orderRefNumber: '',
    paymentType: '',
    cardMasked: '',
    discountedAmount: '0',
    discountCampaignId: '0',
    guid: '',
    amount: '0',
    currency: 'PKR',
    transactionId: '',
    status: 'cancelled',
    timestamp: null,
    reason: null,
    storedBookingId: null
  });

  const [showDetails, setShowDetails] = useState(false);
  const [copiedField, setCopiedField] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let storedPayment = null;
    try {
      storedPayment = JSON.parse(localStorage.getItem('currentPayment') || 'null');
    } catch {
      storedPayment = null;
    }

    let rawMessage = searchParams.get('RESPONSE_MESSAGE') || searchParams.get('message') || '';
    if (rawMessage) {
      try {
        rawMessage = decodeURIComponent(rawMessage.replace(/\+/g, ' '));
      } catch {
        // Keep raw value if decoding fails
      }
    }

    setCancelData({
      responseCode: searchParams.get('RESPONSE_CODE') || searchParams.get('code'),
      responseMessage: rawMessage,
      orderRefNumber: searchParams.get('ORDER_REF_NUMBER') || searchParams.get('order') || '',
      paymentType: searchParams.get('PAYMENT_TYPE') || '',
      cardMasked: searchParams.get('CARD_NUM_MASKED') || '',
      discountedAmount: searchParams.get('DISCOUNTED_AMOUNT') || '0',
      discountCampaignId: searchParams.get('DISCOUNT_CAMPAIGN_ID') || '0',
      guid: searchParams.get('GUID') || '',
      amount: searchParams.get('amount') || searchParams.get('AMOUNT') || '0',
      currency: (searchParams.get('currency') || 'PKR').toUpperCase(),
      transactionId: searchParams.get('transactionId') || searchParams.get('TRANSACTION_ID') || '',
      status: (searchParams.get('status') || 'cancelled').toLowerCase(),
      timestamp: searchParams.get('timestamp') || Date.now(),
      reason: searchParams.get('reason'),
      storedBookingId: storedPayment?.bookingId || null
    });
    setIsLoading(false);
  }, [searchParams]);

  const handleCopy = (text, field) => {
    if (!text) return;
    navigator.clipboard.writeText(String(text)).then(() => {
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    });
  };

  const formatAmount = (amount, currency) => {
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) return 'N/A';
    return `${currency} ${num.toLocaleString()}`;
  };

  const formatDateTime = (timestamp) => {
    if (!timestamp) return 'N/A';
    const date = new Date(parseInt(timestamp, 10) || timestamp);
    if (Number.isNaN(date.getTime())) return 'N/A';
    return date.toLocaleString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const getShortSummary = () => {
    const reasonMap = {
      user_cancelled: 'You cancelled the checkout before payment was completed. No charge was made to your card.',
      session_expired: 'Your payment session expired before completion. No charge was made to your card.',
      no_data: 'We did not receive a completed payment response from the gateway. No charge was made.',
      decrypt_failed: 'We could not verify the gateway response. Please retry your payment or check My Bookings.',
      server_error: 'A temporary issue interrupted the payment process. No charge was made to your card.'
    };
    return (
      reasonMap[cancelData.reason] ||
      'No charge was made to your card. You can retry your payment anytime or view your reservation in My Bookings.'
    );
  };

  const isFailed = cancelData.status === 'failed';
  const heading = isFailed ? 'Payment Not Completed' : 'Payment Cancelled';
  const badgeLabel = isFailed ? 'Failed · Not Charged' : 'Cancelled · Not Charged';

  const handleRetryPayment = () => {
    if (cancelData.storedBookingId) {
      navigate(`/checkout?bookingId=${encodeURIComponent(cancelData.storedBookingId)}`);
      return;
    }
    navigate('/checkout');
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <Header />
        <div className="flex-1 flex items-center justify-center pt-20">
          <div className="text-center space-y-3">
            <div className="w-10 h-10 border-2 border-slate-200 border-t-rose-600 rounded-full animate-spin mx-auto" />
            <p className="text-sm text-slate-600 font-medium">Loading payment status...</p>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <>
      <Header />
      <div className="pt-20 min-h-screen bg-slate-50 flex flex-col justify-between">
        <div className="max-w-xl w-full mx-auto px-4 py-10 md:py-16">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            {/* Top Status Strip */}
            <div className="bg-gradient-to-r from-[#450a0a] via-[#7f1d1d] to-[#991b1b] px-6 py-7 text-white text-center">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/25 text-rose-100 text-[11px] font-bold uppercase tracking-wider mb-3">
                <XCircle className="w-3.5 h-3.5" />
                <span>{badgeLabel}</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                {heading}
              </h1>
              <p className="text-sm text-rose-100/90 mt-2 max-w-md mx-auto leading-relaxed">
                {getShortSummary()}
              </p>
            </div>

            <div className="p-6 space-y-5">
              {/* Order Reference & Amount */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Order Reference
                    </span>
                    {cancelData.orderRefNumber && (
                      <button
                        type="button"
                        onClick={() => handleCopy(cancelData.orderRefNumber, 'order')}
                        className="text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                        title="Copy order reference"
                      >
                        {copiedField === 'order' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm font-bold font-mono text-slate-900 mt-1.5 break-all tabular-nums">
                    {cancelData.orderRefNumber || 'N/A'}
                  </p>
                </div>

                <div className="rounded-xl bg-rose-50/60 border border-rose-200/80 p-4 sm:text-right">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600 block">
                    Amount (Not Charged)
                  </span>
                  <p className="text-xl font-black text-rose-700 mt-1 tabular-nums">
                    {formatAmount(cancelData.amount, cancelData.currency)}
                  </p>
                </div>
              </div>

              {/* Metadata Grid */}
              <div className="rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="flex items-start gap-2.5 min-w-0">
                  <CreditCard className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-slate-400 block font-medium">Payment Method</span>
                    <span className="font-bold text-slate-900 block mt-0.5">
                      {cancelData.paymentType || 'Credit / Debit Card'}
                    </span>
                    {cancelData.cardMasked && (
                      <span className="text-[11px] font-mono text-slate-500 block">
                        {cancelData.cardMasked}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-start gap-2.5 min-w-0">
                  <Clock className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-slate-400 block font-medium">Time</span>
                    <span className="font-bold text-slate-900 block mt-0.5 tabular-nums">
                      {formatDateTime(cancelData.timestamp)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Collapsible Technical Details (includes raw HBLPay message) */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowDetails(!showDetails)}
                  className="w-full px-4 py-3 bg-slate-50 hover:bg-slate-100 transition-colors flex items-center justify-between text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    {showDetails ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {showDetails ? 'Hide Technical Details' : 'Show Technical Details'}
                  </span>
                  {cancelData.responseCode && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold tabular-nums">
                      Code {cancelData.responseCode}
                    </span>
                  )}
                </button>

                {showDetails && (
                  <div className="p-4 bg-white border-t border-slate-200 space-y-2.5 text-xs">
                    {cancelData.responseMessage && (
                      <div className="p-3 rounded-lg bg-slate-50 border border-slate-100 text-slate-700 leading-relaxed whitespace-pre-line">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                          Gateway Message
                        </span>
                        {cancelData.responseMessage}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                      <div className="flex justify-between gap-2 py-1 border-b border-slate-100 sm:border-0">
                        <span className="text-slate-500">Transaction ID</span>
                        <span className="font-mono text-slate-900 break-all">
                          {cancelData.transactionId || cancelData.guid || 'N/A'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2 py-1">
                        <span className="text-slate-500">Response Code</span>
                        <span className="font-mono text-slate-900 tabular-nums">
                          {cancelData.responseCode || 'N/A'}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(JSON.stringify(cancelData, null, 2), 'all')}
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer pt-1"
                    >
                      {copiedField === 'all' ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          Copied details
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Copy technical details
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* Primary Retry CTA */}
              <button
                type="button"
                onClick={handleRetryPayment}
                className="w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-[#2563eb] to-[#1d4ed8] hover:from-[#1d4ed8] hover:to-[#1e40af] text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-transform active:scale-[0.98] cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Retry Payment</span>
              </button>

              {/* Secondary Links */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => navigate('/account')}
                  className="py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>My Bookings</span>
                </button>
                <a
                  href={WHATSAPP_SUPPORT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2.5 px-3 rounded-xl border border-emerald-200 bg-emerald-50/60 hover:bg-emerald-50 text-emerald-700 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Support</span>
                </a>
                <button
                  type="button"
                  onClick={() => navigate('/home')}
                  className="py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Home className="w-3.5 h-3.5" />
                  <span>Home</span>
                </button>
              </div>
            </div>

            <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-center gap-2 text-[11px] text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
              <span>Need help? Contact Telitrip Support at +92 300 0347881</span>
            </div>
          </div>
        </div>
        <Footer />
      </div>
    </>
  );
};

export default PaymentCancel;
