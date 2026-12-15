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
  const iconWrapClass = isSuccess ? 'bg-emerald-100' : isFailed ? 'bg-red-100' : 'bg-amber-100';
  const iconClass = isSuccess ? 'text-emerald-600' : isFailed ? 'text-red-600' : 'text-amber-600';
  const headerBarClass = isSuccess ? 'bg-emerald-50 border-emerald-200' : isFailed ? 'bg-red-50 border-red-200' : 'bg-amber-50 border-amber-200';
  const badgeClass = isSuccess ? 'bg-emerald-100 text-emerald-800' : isFailed ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800';
  const statusTitle = isSuccess ? 'Payment & Booking Confirmed!' :
                     isFailed ? 'Payment Failed' :
                     paymentData.status === 'verification_required' ? 'Verification Required' :
                     'Payment Verification Pending';

  return (
    <div className="min-h-screen bg-slate-50">
      <Header />
      
      <div className="container mx-auto px-4 py-8 pt-24 space-y-6">
        {/* Status Header */}
        <div className="text-center mb-4">
          <div className={`inline-flex items-center justify-center w-14 h-14 ${iconWrapClass} rounded-2xl mb-3`}>
            <StatusIcon className={`w-7 h-7 ${iconClass}`} />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mb-1.5">
            {statusTitle}
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl mx-auto">
            {paymentData.responseMessage}
          </p>
        </div>

        {/* Full Telitrip Editorial Voucher when paid & booking loaded */}
        {isSuccess && verifiedBooking && (
          <BookingVoucher booking={verifiedBooking} embedded={true} />
        )}

        {/* Payment Details Card (shown always for failed/pending, or compact transaction card when paid without booking record) */}
        {(!isSuccess || !verifiedBooking) && (
        <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          {/* Header */}
          <div className={`px-6 py-4 border-b ${headerBarClass}`}>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Transaction Details
              </h2>
              <span className={`px-3 py-1 rounded-full text-xs font-bold ${badgeClass}`}>
                Code: {paymentData.responseCode || 'N/A'}
              </span>
            </div>
          </div>

          {/* Details Grid */}
          <div className="p-6 space-y-4">
            {/* Row 1: Order & Transaction ID */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex items-start space-x-3">
                <Receipt className="w-5 h-5 text-gray-400 mt-1" />
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-500">Order Number</p>
                  <p className="text-lg font-mono text-gray-900 break-all">
                    {paymentData.orderRefNumber || 'N/A'}
                  </p>
                  {paymentData.orderRefNumber && (
                    <button
                      onClick={() => copyToClipboard(paymentData.orderRefNumber)}
                      className="mt-1 text-xs text-blue-600 hover:text-blue-800 flex items-center"
                    >
                      <Copy className="w-3 h-3 mr-1" />
                      {copied ? 'Copied!' : 'Copy'}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-start space-x-3">
                <CreditCard className="w-5 h-5 text-gray-400 mt-1" />
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-500">Transaction ID</p>
                  <p className="text-lg font-mono text-gray-900 break-all">
                    {paymentData.transactionId || 'N/A'}
                  </p>
                </div>
              </div>
            </div>

            {/* Row 2: Payment Method & Amount */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t">
              <div className="flex items-start space-x-3">
                <CreditCard className="w-5 h-5 text-gray-400 mt-1" />
                <div>
                  <p className="text-sm font-medium text-gray-500">Payment Method</p>
                  <p className="text-lg text-gray-900">
                    {paymentData.paymentMethod}
                  </p>
                  {paymentData.cardMasked && (
                    <p className="text-sm text-gray-500">
                      {paymentData.cardMasked}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-start space-x-3">
                <div className="w-5 h-5 text-gray-400 mt-1 flex items-center justify-center text-sm font-bold">₨</div>
                <div>
                  <p className="text-sm font-medium text-gray-500">Amount</p>
                  <p className="text-lg font-bold text-gray-900">
                    {paymentData.displayAmount}
                  </p>
                  {paymentData.discountedAmount !== '0' && (
                    <p className="text-sm text-green-600">
                      Discount: {paymentData.currency} {paymentData.discountedAmount}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Row 3: Timestamp */}
            <div className="pt-4 border-t">
              <div className="flex items-start space-x-3">
                <Calendar className="w-5 h-5 text-gray-400 mt-1" />
                <div>
                  <p className="text-sm font-medium text-gray-500">Transaction Time</p>
                  <p className="text-lg text-gray-900">
                    {new Date(paymentData.timestamp).toLocaleString()}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
        )}

        {/* Action Buttons */}
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row gap-3 pt-2">
          <button
            onClick={handleGoHome}
            className="flex-1 flex items-center justify-center space-x-2 px-6 py-3 bg-slate-900 text-white rounded-xl hover:bg-slate-800 transition-colors text-sm font-bold cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Go to Home</span>
          </button>

          {isSuccess && (
            <>
              <button
                onClick={handleGoToDashboard}
                className="flex-1 flex items-center justify-center space-x-2 px-6 py-3 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors text-sm font-bold cursor-pointer"
              >
                <Receipt className="w-4 h-4" />
                <span>View My Bookings</span>
              </button>
              {!verifiedBooking && (
                <button
                  onClick={handleDownloadReceipt}
                  className="flex-1 flex items-center justify-center space-x-2 px-6 py-3 bg-slate-600 text-white rounded-xl hover:bg-slate-700 transition-colors text-sm font-bold cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Receipt</span>
                </button>
              )}
            </>
          )}

          {!isSuccess && (
            <button
              onClick={handleRetry}
              className="flex-1 flex items-center justify-center space-x-2 px-6 py-3 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors text-sm font-bold cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Return to Checkout</span>
            </button>
          )}
        </div>

        {/* Debug Info (only show in development) */}
        {import.meta.env.MODE === 'development' && (
          <div className="max-w-2xl mx-auto mt-8 bg-gray-100 rounded-lg p-4">
            <h3 className="font-semibold text-gray-800 mb-2">Debug Information</h3>
            <pre className="text-xs text-gray-600 overflow-auto">
              {JSON.stringify(paymentData, null, 2)}
            </pre>
          </div>
        )}
      </div>
      
      <Footer />
    </div>
  );
};

export default PaymentSuccess;