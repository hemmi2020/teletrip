import React, { useEffect } from 'react';
import {
  AlertTriangle,
  Clock,
  AlertCircle,
  CreditCard,
  CalendarCheck,
  Headphones,
  Search,
  X,
  ArrowRight,
} from 'lucide-react';

const classifyCheckoutError = (message = '') => {
  const msg = String(message || '');

  if (/maximum limit of \d+ unpaid|unpaid bookings? per account/i.test(msg)) {
    return {
      key: 'unpaid_limit',
      badge: 'Account Policy',
      title: 'Unpaid Booking Limit Reached',
      subtitle: 'Accounts are limited to 2 active unpaid reservations at a time.',
      Icon: AlertTriangle,
      iconBg: 'bg-amber-50 border-amber-200 text-amber-600',
      calloutBg: 'bg-amber-50/80 border-amber-200 text-amber-950',
      steps: [
        {
          title: 'Pay Online Instantly',
          description:
            'Switch to online card payment (HBLPay). Online-paid bookings have no account limit and issue your voucher immediately.',
        },
        {
          title: 'Settle Existing Reservations',
          description:
            'Review and complete payment for one of your pending unpaid bookings in My Bookings to free up a reservation slot.',
        },
        {
          title: 'Contact Support',
          description:
            'Reach out to our support team if you need assistance cancelling or managing your existing unpaid reservations.',
        },
      ],
    };
  }

  if (/expired|quote|rate validation|no longer available|search stays again/i.test(msg)) {
    return {
      key: 'expired_rate',
      badge: 'Live Pricing Notice',
      title: 'Room Rate Needs Refresh',
      subtitle: 'Hotel and supplier rates update in real time and your selected rate could not be locked.',
      Icon: Clock,
      iconBg: 'bg-orange-50 border-orange-200 text-orange-600',
      calloutBg: 'bg-orange-50/80 border-orange-200 text-orange-950',
      steps: [
        {
          title: 'Live Supplier Inventory Changed',
          description:
            'Room rates and quotes are time-sensitive and expire when supplier inventory or pricing updates.',
        },
        {
          title: 'Search Again for Updated Rates',
          description:
            'Return to hotel search to select the latest available room rate for your dates.',
        },
        {
          title: 'Complete Checkout Quickly',
          description:
            'Once you pick an updated room, your guest and contact details can be re-entered in seconds.',
        },
      ],
    };
  }

  if (/validation failed|required|invalid.*(email|phone|name)/i.test(msg)) {
    return {
      key: 'validation',
      badge: 'Input Check',
      title: 'Please Check Your Details',
      subtitle: 'Some required guest or contact details need attention before we can proceed.',
      Icon: AlertCircle,
      iconBg: 'bg-red-50 border-red-200 text-red-600',
      calloutBg: 'bg-red-50/80 border-red-200 text-red-950',
      steps: [
        {
          title: 'Verify Required Guest & Billing Fields',
          description:
            'Ensure first name, last name, street address, and city are accurately filled in as shown on your travel ID.',
        },
        {
          title: 'Check Email & Phone Format',
          description:
            'Confirm your email address and mobile number contain no typos or unsupported characters.',
        },
        {
          title: 'Resubmit Your Booking',
          description:
            'Close this dialog, review the highlighted form fields, and submit your reservation again.',
        },
      ],
    };
  }

  return {
    key: 'general',
    badge: 'Booking Notice',
    title: 'Unable to Complete Booking',
    subtitle: 'We encountered an issue while processing your reservation request.',
    Icon: AlertCircle,
    iconBg: 'bg-red-50 border-red-200 text-red-600',
    calloutBg: 'bg-red-50/80 border-red-200 text-red-950',
    steps: [
      {
        title: 'Verify Details & Retry',
        description:
          'Confirm your guest information and payment selection, then try submitting your booking again.',
      },
      {
        title: 'Consider Online Payment',
        description:
          'If you selected Pay on Site, switching to instant online card payment (HBLPay) confirms your booking directly.',
      },
      {
        title: 'Contact Support If It Persists',
        description:
          'Share your hotel name, check-in dates, and this message with our support team for immediate help.',
      },
    ],
  };
};

/**
 * Centered booking error dialog displaying the server error notice alongside a structured action plan.
 */
const CheckoutErrorModal = ({
  isOpen,
  message,
  paymentMethod,
  onClose,
  onSwitchToOnlinePayment,
  onViewBookings,
  onSearchAgain,
  onContactSupport,
}) => {
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !message) return null;

  const scenario = classifyCheckoutError(message);
  const { Icon } = scenario;
  const isPayOnSite = paymentMethod === 'pay_on_site' || paymentMethod === 'pay_later';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-error-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose?.();
        }
      }}
      className="fixed inset-0 z-[999] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 pt-6 pb-4 border-b border-slate-100 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${scenario.iconBg}`}>
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                {scenario.badge}
              </span>
              <h3 id="checkout-error-modal-title" className="text-lg font-extrabold text-slate-900 leading-snug">
                {scenario.title}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">{scenario.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5">
          {/* Exact server error callout */}
          <div className={`rounded-xl border px-4 py-3 text-xs sm:text-sm font-medium leading-relaxed ${scenario.calloutBg}`}>
            {message}
          </div>

          {/* Recommended Action Plan */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
              Recommended Action Plan
            </h4>
            <ol className="space-y-2.5">
              {scenario.steps.map((step, index) => (
                <li
                  key={step.title}
                  className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3"
                >
                  <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900">{step.title}</div>
                    <p className="text-[11px] sm:text-xs text-slate-600 leading-relaxed mt-0.5">
                      {step.description}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex flex-col gap-2.5">
          {scenario.key === 'unpaid_limit' && (
            <>
              <button
                type="button"
                onClick={onSwitchToOnlinePayment}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2563eb] to-[#042770] hover:from-[#1d4ed8] hover:to-[#031d56] text-white text-sm font-bold py-3 px-4 transition-all cursor-pointer shadow-sm"
              >
                <CreditCard className="w-4 h-4" />
                <span>Switch to Online Payment</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onViewBookings}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold py-2.5 px-3 transition-colors cursor-pointer"
                >
                  <CalendarCheck className="w-4 h-4 text-slate-600" />
                  <span>View My Bookings</span>
                </button>
                <button
                  type="button"
                  onClick={onContactSupport}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold py-2.5 px-3 transition-colors cursor-pointer"
                >
                  <Headphones className="w-4 h-4 text-slate-600" />
                  <span>Contact Support</span>
                </button>
              </div>
            </>
          )}

          {scenario.key === 'expired_rate' && (
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={onSearchAgain}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2563eb] to-[#042770] hover:from-[#1d4ed8] hover:to-[#031d56] text-white text-sm font-bold py-3 px-4 transition-all cursor-pointer shadow-sm"
              >
                <Search className="w-4 h-4" />
                <span>Search Stays Again</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="sm:w-auto inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold py-2.5 px-4 transition-colors cursor-pointer"
              >
                Close &amp; Review
              </button>
            </div>
          )}

          {scenario.key === 'validation' && (
            <button
              type="button"
              onClick={onClose}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2563eb] to-[#042770] hover:from-[#1d4ed8] hover:to-[#031d56] text-white text-sm font-bold py-3 px-4 transition-all cursor-pointer shadow-sm"
            >
              <span>Review Form Details</span>
            </button>
          )}

          {scenario.key === 'general' && (
            <>
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2563eb] to-[#042770] hover:from-[#1d4ed8] hover:to-[#031d56] text-white text-sm font-bold py-3 px-4 transition-all cursor-pointer shadow-sm"
                >
                  <span>Try Again</span>
                </button>
                {isPayOnSite && (
                  <button
                    type="button"
                    onClick={onSwitchToOnlinePayment}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold py-2.5 px-3 transition-colors cursor-pointer"
                  >
                    <CreditCard className="w-4 h-4 text-blue-600" />
                    <span>Switch to Online Payment</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={onContactSupport}
                className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 py-1 cursor-pointer"
              >
                <Headphones className="w-3.5 h-3.5" />
                <span>Contact Support</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default CheckoutErrorModal;
