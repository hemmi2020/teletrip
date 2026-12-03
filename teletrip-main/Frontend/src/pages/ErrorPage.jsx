import React from 'react';
import { Helmet } from 'react-helmet-async';
import { RefreshCw, Home, AlertTriangle } from 'lucide-react';
import { AnimatedIcon } from '../components/common/AnimatedIcon';

const ErrorPage = ({ error, resetError }) => {
  return (
    <>
      <Helmet><title>Something went wrong | Telitrip</title></Helmet>
      <div className="min-h-screen flex flex-col items-center justify-center relative overflow-hidden" style={{ background: '#0f172a' }}>
        <div className="relative z-10 text-center px-6 max-w-lg bg-white border border-slate-200 p-8 sm:p-10 rounded-3xl shadow-2xl">
          {/* Icon */}
          <div className="mb-6 flex justify-center">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full flex items-center justify-center bg-red-50">
              <AnimatedIcon name="danger" animation="pulse" size="xl" className="text-red-500" />
            </div>
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-3" style={{ letterSpacing: '-0.03em' }}>
            Something went wrong
          </h1>
          <p className="text-slate-600 text-[14px] sm:text-[15px] mb-4 leading-relaxed max-w-sm mx-auto">
            An unexpected error occurred. Don't worry — your data is safe.
          </p>

          {/* Error detail (collapsed) */}
          {error && (
            <details className="mb-6 text-left max-w-sm mx-auto">
              <summary className="text-slate-500 text-[12px] cursor-pointer hover:text-slate-800 transition-colors text-center font-medium">
                Technical details
              </summary>
              <pre className="mt-2 p-3 rounded-xl text-[11px] text-red-700 overflow-x-auto bg-red-50 border border-red-200 whitespace-pre-wrap break-words">
                {error?.message || error?.toString() || 'Unknown error'}
              </pre>
            </details>
          )}

          {/* Actions */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              onClick={() => {
                if (resetError) resetError();
                else window.location.reload();
              }}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full text-[13px] font-semibold text-white transition-all active:scale-95 cursor-pointer"
              style={{ background: 'linear-gradient(to right, #2563eb, #042770)', boxShadow: '0 4px 20px rgba(37,99,235,0.3)', minHeight: 'unset' }}
            >
              <RefreshCw className="w-4 h-4" /> Try Again
            </button>
            <button
              onClick={() => window.location.href = '/home'}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full text-[13px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-all active:scale-95 cursor-pointer"
              style={{ minHeight: 'unset' }}
            >
              <Home className="w-4 h-4" /> Go Home
            </button>
          </div>
        </div>

        {/* Bottom branding */}
        <div className="absolute bottom-6 sm:bottom-8 text-white/15 text-[11px] font-medium tracking-widest uppercase">
          TELITRIP
        </div>
      </div>
    </>
  );
};

export default ErrorPage;
