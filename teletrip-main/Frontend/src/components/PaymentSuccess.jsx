import React, { useEffect, useState, useContext } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { UserDataContext, useCart } from './CartSystem';
import { getApiUrl } from '../utils/apiConfig';
import Header from './Header';
import Footer from './Footer';
import BookingVoucher from './BookingVoucher';
import {
  CheckCircle,
  XCircle,
  AlertCircle,
  Download,
  Home,
  Mail,
  Phone,
  Calendar,
  CreditCard,
  Receipt,
  ArrowRight,
  Share2,
  Printer,
  Copy,
  RefreshCw
} from 'lucide-react';

const PaymentSuccess = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  useContext(UserDataContext);
  const { clearCart } = useCart();
  
  const [paymentData, setPaymentData] = useState({});
  const [verifiedBooking, setVerifiedBooking] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const verifyPaymentWithBackend = async () => {
      setIsLoading(true);

      const urlPaymentId = searchParams.get('paymentId');
      const urlSessionId = searchParams.get('sessionId') || searchParams.get('GUID') || searchParams.get('transactionId') || searchParams.get('TRANSACTION_ID');
      const orderRef = searchParams.get('ORDER_REF_NUMBER') || searchParams.get('orderId') || searchParams.get('ref') || null;
      const responseCode = searchParams.get('RESPONSE_CODE') || searchParams.get('code') || null;
      const rawMessage = searchParams.get('RESPONSE_MESSAGE') || searchParams.get('message');
      let responseMessage = '';
      if (rawMessage) {
        try {
          responseMessage = decodeURIComponent(rawMessage);
        } catch {
          responseMessage = rawMessage;
        }
      }

      let storedPayment = null;
      try {
        storedPayment = JSON.parse(localStorage.getItem('currentPayment') || 'null');
      } catch {
        storedPayment = null;
      }

      const paymentId = urlPaymentId || storedPayment?.paymentId || null;
      const sessionId = urlSessionId || storedPayment?.sessionId || null;
      const token = localStorage.getItem('token');

      const baseFailure = (status, msg, serverRecord = null) => ({
        isSuccess: false,
        status,
        responseCode: responseCode || (status === 'completed' ? '0' : null),
        responseMessage: msg,
        orderRefNumber: serverRecord?.orderId || serverRecord?.orderRefNumber || orderRef || storedPayment?.bookingId || null,
        paymentType: serverRecord?.paymentMethod || searchParams.get('PAYMENT_TYPE') || 'Credit/Debit Card',
        cardMasked: searchParams.get('CARD_NUM_MASKED') || searchParams.get('card') || null,
        transactionId: serverRecord?.transactionId || serverRecord?.paymentId || paymentId || sessionId || null,
        amount: serverRecord?.amount !== undefined ? String(serverRecord.amount) : null,
        currency: serverRecord?.currency || 'PKR',
        discountedAmount: '0',
        discountCampaignId: '0',
        timestamp: serverRecord?.updatedAt || serverRecord?.createdAt || new Date().toISOString(),
        displayAmount: serverRecord?.amount !== undefined
          ? `${serverRecord.currency || 'PKR'} ${Number(serverRecord.amount).toLocaleString()}`
          : 'Unverified',
        paymentMethod: serverRecord?.paymentMethod || 'Credit/Debit Card'
      });

      if (!token) {
        if (!cancelled) {
          setPaymentData(baseFailure('verification_required', 'Authentication required to verify payment status. Please sign in to confirm your booking.'));
          setIsLoading(false);
        }
        return;
      }

      const apiUrl = getApiUrl();
      const headers = {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      };

      let verifiedRecord = null;
      let verifyFailedMessage = null;

      const endpoints = [];
      if (paymentId) {
        endpoints.push(`${apiUrl}/payments/verify/payment/${encodeURIComponent(paymentId)}`);
      }
      if (sessionId) {
        endpoints.push(`${apiUrl}/payments/verify/${encodeURIComponent(sessionId)}`);
      }

      for (const endpoint of endpoints) {
        try {
          const res = await fetch(endpoint, { headers });
          const json = await res.json().catch(() => ({}));
          if (res.ok && json?.success !== false && json?.data) {
            verifiedRecord = json.data;
            break;
          }
          if (res.status === 401 || res.status === 403) {
            verifyFailedMessage = json?.message || 'Session expired. Please sign in to verify your payment.';
            break;
          }
          if (json?.message) {
            verifyFailedMessage = json.message;
          }
        } catch {
          verifyFailedMessage = 'Unable to contact payment verification server.';
        }
      }

      if (!verifiedRecord && !verifyFailedMessage && orderRef) {
        try {
          const histRes = await fetch(`${apiUrl}/payments/history?limit=20`, { headers });
          const histJson = await histRes.json().catch(() => ({}));
          if (histRes.ok && histJson?.success !== false) {
            const list = Array.isArray(histJson?.data?.payments)
              ? histJson.data.payments
              : (Array.isArray(histJson?.data) ? histJson.data : []);
            verifiedRecord = list.find(
              (p) =>
                p.orderId === orderRef ||
                p.orderRefNumber === orderRef ||
                p.paymentId === orderRef ||
                p.paymentId === paymentId
            ) || null;
          }
        } catch {
          verifyFailedMessage = 'Unable to verify payment history.';
        }
      }

      if (cancelled) return;

      if (verifiedRecord && verifiedRecord.status === 'completed') {
        const serverAmount = verifiedRecord.amount ?? storedPayment?.amount ?? 0;
        const serverCurrency = verifiedRecord.currency || 'PKR';
        let bookingObj = verifiedRecord.booking || null;

        if (!bookingObj && verifiedRecord.bookingId) {
          try {
            const bRes = await fetch(`${apiUrl}/bookings/${encodeURIComponent(verifiedRecord.bookingId)}`, { headers });
            const bJson = await bRes.json().catch(() => ({}));
            if (bRes.ok && bJson?.success && bJson?.data) {
              bookingObj = bJson.data;
            }
          } catch {
            // Non-fatal fallback: receipt summary still renders
          }
        }

        if (!cancelled) {
          setVerifiedBooking(bookingObj);
        }

        setPaymentData({
          isSuccess: true,
          status: 'completed',
          responseCode: responseCode || '0',
          responseMessage: 'Payment verified and booking confirmed! Your Telitrip voucher is ready below.',
          orderRefNumber: bookingObj?.bookingReference || verifiedRecord.orderId || verifiedRecord.orderRefNumber || orderRef || verifiedRecord.paymentId,
          paymentType: verifiedRecord.paymentMethod || searchParams.get('PAYMENT_TYPE') || 'Credit/Debit Card',
          cardMasked: searchParams.get('CARD_NUM_MASKED') || searchParams.get('card') || null,
          transactionId: verifiedRecord.transactionId || verifiedRecord.paymentId || paymentId || sessionId,
          amount: String(serverAmount),
          currency: serverCurrency,
          discountedAmount: '0',
          discountCampaignId: '0',
          timestamp: verifiedRecord.completedAt || verifiedRecord.updatedAt || new Date().toISOString(),
          displayAmount: `${serverCurrency} ${Number(serverAmount).toLocaleString()}`,
          paymentMethod: verifiedRecord.paymentMethod || 'Credit/Debit Card'
        });
        clearCart();
        try {
          localStorage.removeItem('currentPayment');
        } catch {
          // ignore storage errors
        }
      } else {
        const currentStatus = verifiedRecord?.status || (responseCode && responseCode !== '0' && responseCode !== '100' ? 'failed' : 'pending');
        const msg = verifiedRecord?.status
          ? `Payment status is currently "${verifiedRecord.status}". Your cart has been preserved until payment is confirmed.`
          : (verifyFailedMessage || responseMessage || 'Payment could not be verified yet. Your cart has been preserved.');
        setPaymentData(baseFailure(currentStatus, msg, verifiedRecord));
      }

      setIsLoading(false);
    };

    verifyPaymentWithBackend();
    return () => {
      cancelled = true;
    };
  }, [searchParams, clearCart]);

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleGoHome = () => {
    navigate('/home');
  };

  const handleGoToDashboard = () => {
    navigate('/account');
  };

  const handleRetry = () => {
    navigate('/checkout');
  };

  const handleDownloadReceipt = () => {
    // Create a simple receipt text
    const receiptText = `
TELITRIP PAYMENT RECEIPT
========================
Transaction ID: ${paymentData.transactionId || 'N/A'}
Order Reference: ${paymentData.orderRefNumber || 'N/A'}
Amount: ${paymentData.displayAmount}
Payment Method: ${paymentData.paymentMethod}
Status: ${paymentData.status}
Date: ${new Date(paymentData.timestamp).toLocaleString()}
Response Code: ${paymentData.responseCode || 'N/A'}
`;

    const blob = new Blob([receiptText], { type: 'text/plain' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = `receipt-${paymentData.orderRefNumber || 'payment'}.txt`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <div className="container mx-auto px-4 py-8 pt-24">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
            <p className="mt-4 text-gray-600">Processing payment result...</p>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  // Determine display elements based on status (static Tailwind classes)
  const isSuccess = paymentData.isSuccess;
  const isFailed = !isSuccess && (paymentData.status === 'failed' || paymentData.status === 'cancelled' || paymentData.status === 'expired');
  const StatusIcon = isSuccess ? CheckCircle : (isFailed ? XCircle : AlertCircle);
  const iconWrapClass = isSuccess ? 'from-[#064e3b] via-[#065f46] to-[#047857]' : isFailed ? 'from-[#450a0a] via-[#7f1d1d] to-[#991b1b]' : 'from-[#451a03] via-[#92400e] to-[#b45309]';
  const badgeToneClass = isSuccess ? 'bg-white/15 border-white/25 text-emerald-100' : isFailed ? 'bg-white/15 border-white/25 text-rose-100' : 'bg-white/15 border-white/25 text-amber-100';
  const statusBadgeText = isSuccess ? 'Verified & Confirmed' : isFailed ? 'Payment Failed' : paymentData.status === 'verification_required' ? 'Sign In Required' : 'Pending Verification';
  const statusTitle = isSuccess ? 'Payment & Booking Confirmed!' :
                     isFailed ? 'Payment Failed' :
                     paymentData.status === 'verification_required' ? 'Verification Required' :
                     'Payment Verification Pending';

  return (
    <>
      <Header />
      <div className="pt-20 min-h-screen bg-slate-50 flex flex-col justify-between">
        <div className={`w-full mx-auto px-4 py-10 md:py-14 space-y-6 ${isSuccess && verifiedBooking ? 'max-w-5xl' : 'max-w-xl'}`}>
          {/* Full Telitrip Editorial Voucher when paid & booking loaded */}
          {isSuccess && verifiedBooking ? (
            <>
              <div className={`rounded-2xl bg-gradient-to-r ${iconWrapClass} px-6 py-6 text-white text-center shadow-xs`}>
                <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-bold uppercase tracking-wider mb-3 ${badgeToneClass}`}>
                  <StatusIcon className="w-3.5 h-3.5" />
                  <span>{statusBadgeText}</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                  {statusTitle}
                </h1>
                <p className="text-sm text-white/90 mt-2 max-w-xl mx-auto">
                  {paymentData.responseMessage}
                </p>
              </div>
              <BookingVoucher booking={verifiedBooking} embedded={true} />
            </>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              {/* Top Status Strip */}
              <div className={`bg-gradient-to-r ${iconWrapClass} px-6 py-7 text-white text-center`}>
                <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-bold uppercase tracking-wider mb-3 ${badgeToneClass}`}>
                  <StatusIcon className="w-3.5 h-3.5" />
                  <span>{statusBadgeText}</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                  {statusTitle}
                </h1>
                <p className="text-sm text-white/90 mt-2 max-w-md mx-auto leading-relaxed">
                  {paymentData.responseMessage}
                </p>
              </div>

              <div className="p-6 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Order Reference
                      </span>
                      {paymentData.orderRefNumber && (
                        <button
                          type="button"
                          onClick={() => copyToClipboard(paymentData.orderRefNumber)}
                          className="text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                          title="Copy order reference"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm font-bold font-mono text-slate-900 mt-1.5 break-all tabular-nums">
                      {paymentData.orderRefNumber || 'N/A'}
                    </p>
                    {copied && <span className="text-[10px] text-emerald-600 font-semibold">Copied!</span>}
                  </div>

                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 sm:text-right">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Amount
                    </span>
                    <p className="text-xl font-black text-slate-900 mt-1 tabular-nums">
                      {paymentData.displayAmount}
                    </p>
                    {paymentData.discountedAmount !== '0' && (
                      <p className="text-[11px] font-semibold text-emerald-600">
                        Discount: {paymentData.currency} {paymentData.discountedAmount}
                      </p>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <CreditCard className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <span className="text-slate-400 block font-medium">Payment Method</span>
                      <span className="font-bold text-slate-900 block mt-0.5">
                        {paymentData.paymentMethod}
                      </span>
                      {paymentData.cardMasked && (
                        <span className="text-[11px] font-mono text-slate-500 block">
                          {paymentData.cardMasked}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Calendar className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <span className="text-slate-400 block font-medium">Transaction Time</span>
                      <span className="font-bold text-slate-900 block mt-0.5 tabular-nums">
                        {new Date(paymentData.timestamp).toLocaleString()}
                      </span>
                    </div>
                  </div>
                  {paymentData.transactionId && (
                    <div className="sm:col-span-2 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <span className="text-slate-400 font-medium">Transaction ID</span>
                      <span className="font-mono font-semibold text-slate-900 break-all tabular-nums">
                        {paymentData.transactionId}
                      </span>
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  {isSuccess ? (
                    <>
                      <button
                        type="button"
                        onClick={handleGoToDashboard}
                        className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-[#2563eb] to-[#1d4ed8] hover:from-[#1d4ed8] hover:to-[#1e40af] text-white font-bold text-sm flex items-center justify-center gap-2 transition-transform active:scale-[0.98] cursor-pointer"
                      >
                        <Receipt className="w-4 h-4" />
                        <span>View My Bookings</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadReceipt}
                        className="flex-1 py-3 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        <span>Download Receipt</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={handleRetry}
                        className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-[#2563eb] to-[#1d4ed8] hover:from-[#1d4ed8] hover:to-[#1e40af] text-white font-bold text-sm flex items-center justify-center gap-2 transition-transform active:scale-[0.98] cursor-pointer"
                      >
                        <RefreshCw className="w-4 h-4" />
                        <span>Return to Checkout</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleGoToDashboard}
                        className="flex-1 py-3 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <Receipt className="w-4 h-4" />
                        <span>My Bookings</span>
                      </button>
                    </>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleGoHome}
                    className="py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Home className="w-3.5 h-3.5" />
                    <span>Home</span>
                  </button>
                  <a
                    href="https://wa.me/923000347881"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2.5 px-3 rounded-xl border border-emerald-200 bg-emerald-50/60 hover:bg-emerald-50 text-emerald-700 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>WhatsApp Support</span>
                  </a>
                </div>
              </div>

              <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-center gap-2 text-[11px] text-slate-500">
                <span>Need help? Contact Telitrip Support at +92 300 0347881</span>
              </div>
            </div>
          )}

          {/* Action bar below embedded voucher */}
          {isSuccess && verifiedBooking && (
            <div className="max-w-4xl mx-auto flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={handleGoToDashboard}
                className="flex-1 flex items-center justify-center gap-2 px-6 py-3 bg-gradient-to-r from-[#2563eb] to-[#1d4ed8] hover:from-[#1d4ed8] hover:to-[#1e40af] text-white rounded-xl transition-transform active:scale-[0.98] text-sm font-bold cursor-pointer"
              >
                <Receipt className="w-4 h-4" />
                <span>View My Bookings</span>
              </button>
              <button
                type="button"
                onClick={handleGoHome}
                className="flex-1 flex items-center justify-center gap-2 px-6 py-3 bg-white border border-slate-200 text-slate-800 rounded-xl hover:bg-slate-50 transition-colors text-sm font-bold cursor-pointer"
              >
                <Home className="w-4 h-4" />
                <span>Back to Home</span>
              </button>
            </div>
          )}
        </div>
        <Footer />
      </div>
    </>
  );
};

export default PaymentSuccess;