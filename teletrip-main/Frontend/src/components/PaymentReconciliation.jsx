import React, { useState } from 'react';
import { CheckCircle, XCircle, AlertCircle, ShieldCheck, RefreshCw } from 'lucide-react';
import { financialApi } from '../services/financialApi';

const PaymentReconciliation = ({ showToast }) => {
  const [reconciliation, setReconciliation] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleReconcile = async () => {
    setLoading(true);
    try {
      const data = await financialApi.reconcilePayments();
      setReconciliation(data);
      showToast?.('Reconciliation completed', 'success');
    } catch {
      showToast?.('Reconciliation failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const discrepancies = Array.isArray(reconciliation?.discrepancies) ? reconciliation.discrepancies : [];

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <ShieldCheck size={18} />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">Payment Gateway Reconciliation</h3>
            <p className="text-xs text-slate-500">Compare local payment records against HBLPay gateway settlements</p>
          </div>
        </div>
        <button
          onClick={handleReconcile}
          disabled={loading}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs transition cursor-pointer disabled:opacity-50 self-start sm:self-auto"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          {loading ? 'Reconciling...' : 'Run Reconciliation'}
        </button>
      </div>

      {!reconciliation ? (
        <div className="mt-4 text-center py-10 rounded-xl bg-slate-50/70 border border-dashed border-slate-200">
          <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-xs font-bold text-slate-600">No reconciliation run yet</p>
          <p className="text-[11px] text-slate-400 mt-0.5">Click &ldquo;Run Reconciliation&rdquo; to audit matched, unmatched, and pending transactions.</p>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/40 p-4">
              <div className="flex items-center gap-2 text-emerald-700 mb-1.5">
                <CheckCircle size={16} />
                <span className="text-[11px] font-bold uppercase tracking-wider">Matched</span>
              </div>
              <div className="text-2xl font-extrabold text-slate-900 tabular-nums">{reconciliation.matched || 0}</div>
              <div className="text-xs text-slate-600 mt-0.5 tabular-nums">PKR {(reconciliation.matchedAmount || 0).toLocaleString()}</div>
            </div>

            <div className="rounded-xl border border-rose-200/70 bg-rose-50/40 p-4">
              <div className="flex items-center gap-2 text-rose-700 mb-1.5">
                <XCircle size={16} />
                <span className="text-[11px] font-bold uppercase tracking-wider">Unmatched</span>
              </div>
              <div className="text-2xl font-extrabold text-slate-900 tabular-nums">{reconciliation.unmatched || 0}</div>
              <div className="text-xs text-slate-600 mt-0.5 tabular-nums">PKR {(reconciliation.unmatchedAmount || 0).toLocaleString()}</div>
            </div>

            <div className="rounded-xl border border-amber-200/70 bg-amber-50/40 p-4">
              <div className="flex items-center gap-2 text-amber-700 mb-1.5">
                <AlertCircle size={16} />
                <span className="text-[11px] font-bold uppercase tracking-wider">Pending</span>
              </div>
              <div className="text-2xl font-extrabold text-slate-900 tabular-nums">{reconciliation.pending || 0}</div>
              <div className="text-xs text-slate-600 mt-0.5 tabular-nums">PKR {(reconciliation.pendingAmount || 0).toLocaleString()}</div>
            </div>
          </div>

          {discrepancies.length > 0 && (
            <div className="pt-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-2">
                Discrepancies ({discrepancies.length})
              </h4>
              <div className="space-y-2">
                {discrepancies.map((disc, idx) => (
                  <div key={idx} className="rounded-lg border border-rose-200 border-l-4 border-l-rose-500 bg-rose-50/70 p-3 text-xs">
                    <div className="font-bold font-mono text-slate-900">Transaction #{disc.transactionId || 'N/A'}</div>
                    <div className="text-slate-600 mt-0.5">{disc.reason || 'Mismatch detected'}</div>
                    <div className="text-rose-700 font-bold mt-1 tabular-nums">Difference: PKR {(disc.difference || 0).toLocaleString()}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default PaymentReconciliation;
