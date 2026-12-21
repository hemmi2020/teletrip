import React, { useState, useEffect } from 'react';
import { TrendingUp, RefreshCw, Inbox } from 'lucide-react';
import { financialApi } from '../services/financialApi';

const CommissionTracker = ({ showToast }) => {
  const [commissions, setCommissions] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadCommissions();
  }, []);

  const loadCommissions = async () => {
    setLoading(true);
    try {
      const data = await financialApi.getCommissions();
      const list = Array.isArray(data?.commissions)
        ? data.commissions
        : (Array.isArray(data) ? data : []);
      setCommissions(list);
      setSummary(data?.summary || null);
    } catch {
      showToast?.('Failed to load commissions', 'error');
      setCommissions([]);
    } finally {
      setLoading(false);
    }
  };

  const safeCommissions = Array.isArray(commissions) ? commissions : [];

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
            <TrendingUp size={18} />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">Commission Tracking</h3>
            <p className="text-xs text-slate-500">Platform markup earnings across confirmed Hotelbeds bookings</p>
          </div>
        </div>
        <button
          onClick={loadCommissions}
          disabled={loading}
          className="px-3 py-1.5 border border-slate-200 bg-white hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 self-start sm:self-auto"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
          <div className="rounded-xl border border-blue-200/70 bg-blue-50/50 p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Total Commission</div>
            <div className="text-lg font-extrabold text-slate-900 mt-1 tabular-nums">PKR {(summary.total || 0).toLocaleString()}</div>
          </div>
          <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/50 p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Realized / Paid</div>
            <div className="text-lg font-extrabold text-slate-900 mt-1 tabular-nums">PKR {(summary.paid || 0).toLocaleString()}</div>
          </div>
          <div className="rounded-xl border border-amber-200/70 bg-amber-50/50 p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Pending</div>
            <div className="text-lg font-extrabold text-slate-900 mt-1 tabular-nums">PKR {(summary.pending || 0).toLocaleString()}</div>
          </div>
        </div>
      )}

      <div className="mt-4">
        {loading ? (
          <div className="flex items-center justify-center py-10 text-xs font-semibold text-slate-500 gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
            Loading commission ledger...
          </div>
        ) : safeCommissions.length === 0 ? (
          <div className="text-center py-10 rounded-xl bg-slate-50/70 border border-dashed border-slate-200">
            <Inbox className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-xs font-bold text-slate-600">No commission records yet</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Earnings from confirmed bookings will populate automatically.</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200/80">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50/90">
                <tr>
                  <th className="px-4 py-2.5 text-left text-[11px] font-bold uppercase tracking-wider text-slate-500">Booking Ref</th>
                  <th className="px-4 py-2.5 text-right text-[11px] font-bold uppercase tracking-wider text-slate-500">Booking Amount</th>
                  <th className="px-4 py-2.5 text-right text-[11px] font-bold uppercase tracking-wider text-slate-500">Rate</th>
                  <th className="px-4 py-2.5 text-right text-[11px] font-bold uppercase tracking-wider text-slate-500">Commission</th>
                  <th className="px-4 py-2.5 text-center text-[11px] font-bold uppercase tracking-wider text-slate-500">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {safeCommissions.map((comm) => (
                  <tr key={comm._id || comm.id} className="hover:bg-slate-50/70 transition">
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900">{comm.bookingReference || comm.bookingId || 'N/A'}</td>
                    <td className="px-4 py-3 text-right text-slate-700 tabular-nums">PKR {(comm.amount || 0).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right text-slate-600 tabular-nums">{comm.rate || 0}%</td>
                    <td className="px-4 py-3 text-right font-extrabold text-slate-900 tabular-nums">PKR {(comm.commission || 0).toLocaleString()}</td>
                    <td className="px-4 py-3 text-center">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                        comm.status === 'paid'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}>
                        {comm.status || 'pending'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default CommissionTracker;
