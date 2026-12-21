import React, { useState, useEffect } from 'react';
import { RefreshCw, Check, X, RotateCcw, Inbox } from 'lucide-react';
import { financialApi } from '../services/financialApi';

const RefundManagement = ({ showToast }) => {
  const [refunds, setRefunds] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('pending');

  useEffect(() => {
    loadRefunds();
  }, [filter]);

  const loadRefunds = async () => {
    setLoading(true);
    try {
      const data = await financialApi.getRefunds(filter);
      const list = Array.isArray(data)
        ? data
        : (Array.isArray(data?.refunds) ? data.refunds : (Array.isArray(data?.data) ? data.data : []));
      setRefunds(list);
    } catch {
      showToast?.('Failed to load refunds', 'error');
      setRefunds([]);
    } finally {
      setLoading(false);
    }
  };

  const handleRefund = async (refundId, action) => {
    try {
      await financialApi.processRefund(refundId, action);
      showToast?.(`Refund ${action === 'approve' ? 'approved' : 'rejected'}`, 'success');
      loadRefunds();
    } catch {
      showToast?.('Failed to process refund', 'error');
    }
  };

  const safeRefunds = Array.isArray(refunds) ? refunds : [];

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <RotateCcw size={18} />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">Refund Management</h3>
            <p className="text-xs text-slate-500">Review and approve or reject customer refund requests</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="border border-slate-200 bg-slate-50 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
          >
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="all">All</option>
          </select>
          <button
            onClick={loadRefunds}
            disabled={loading}
            className="px-3 py-1.5 border border-slate-200 bg-white hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {loading ? (
          <div className="flex items-center justify-center py-10 text-xs font-semibold text-slate-500 gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
            Loading refund requests...
          </div>
        ) : safeRefunds.length === 0 ? (
          <div className="text-center py-10 rounded-xl bg-slate-50/70 border border-dashed border-slate-200">
            <Inbox className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-xs font-bold text-slate-600">No {filter === 'all' ? '' : `${filter} `}refunds found</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Refund requests submitted by guests will appear here.</p>
          </div>
        ) : (
          safeRefunds.map((refund) => {
            const refundId = refund._id || refund.id;
            const statusClass = refund.status === 'approved'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : refund.status === 'rejected'
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : 'bg-amber-50 text-amber-700 border-amber-200';
            return (
              <div
                key={refundId}
                className="rounded-xl border border-slate-200/80 bg-slate-50/40 hover:bg-slate-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-extrabold font-mono text-slate-900">
                      Ref: {refund.bookingReference || refund.bookingId || 'N/A'}
                    </span>
                    <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${statusClass}`}>
                      {refund.status || 'pending'}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-slate-700 mt-1">{refund.userName || 'Guest'}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Reason: {refund.reason || 'Not specified'}</div>
                </div>
                <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                  <div className="text-base font-extrabold text-slate-900 tabular-nums">
                    PKR {(refund.amount || 0).toLocaleString()}
                  </div>
                  {refund.status === 'pending' && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleRefund(refundId, 'approve')}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 transition cursor-pointer"
                      >
                        <Check size={13} />
                        Approve
                      </button>
                      <button
                        onClick={() => handleRefund(refundId, 'reject')}
                        className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 transition cursor-pointer"
                      >
                        <X size={13} />
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default RefundManagement;
