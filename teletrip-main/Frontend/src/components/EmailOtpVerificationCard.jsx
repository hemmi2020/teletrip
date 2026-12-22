import React, { useState } from 'react';
import axios from 'axios';
import { MailCheck, Send, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { getApiBaseUrl } from '../utils/apiConfig';

const EmailOtpVerificationCard = ({ email, isVerified, onVerified }) => {
  const [step, setStep] = useState('idle'); // 'idle' | 'sent'
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  if (isVerified) {
    return (
      <div className="mt-4 flex items-center gap-2.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
        <span>Your email address ({email}) is verified. Pay-on-Site / free-cancellation bookings are unlocked.</span>
      </div>
    );
  }

  const handleSendOtp = async () => {
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const token = localStorage.getItem('token') || localStorage.getItem('adminToken');
      const res = await axios.post(
        `${getApiBaseUrl()}/users/send-email-otp`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setStep('sent');
      setSuccess(res.data?.message || `Verification code sent to ${email}`);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send verification code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('Please enter the 6-digit verification code from your email.');
      return;
    }
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const token = localStorage.getItem('token') || localStorage.getItem('adminToken');
      const res = await axios.post(
        `${getApiBaseUrl()}/users/verify-email-otp`,
        { otp: otp.trim() },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setSuccess(res.data?.message || 'Email verified successfully!');
      setOtp('');
      setStep('idle');
      if (onVerified) onVerified(res.data?.user);
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid or expired verification code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mt-4 p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <MailCheck className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-bold text-amber-900">Verify your email to unlock Pay-on-Site bookings</p>
            <p className="text-[11px] text-amber-800 mt-0.5">
              We&apos;ll send a 6-digit verification code to <strong>{email}</strong> (expires in 10 minutes).
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleSendOtp}
          disabled={loading}
          className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
        >
          {loading && step === 'idle' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          {step === 'sent' ? 'Resend Code' : 'Send OTP Code'}
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="flex items-center gap-2 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {step === 'sent' && (
        <form onSubmit={handleVerifyOtp} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            placeholder="Enter 6-digit OTP"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
            className="flex-1 px-3 py-2 text-sm font-mono tracking-[0.35em] text-center border border-amber-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
          <button
            type="submit"
            disabled={loading || otp.length !== 6}
            className="px-4 py-2 rounded-lg bg-[#042770] hover:bg-[#031d56] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            Verify Email
          </button>
        </form>
      )}
    </div>
  );
};

export default EmailOtpVerificationCard;
