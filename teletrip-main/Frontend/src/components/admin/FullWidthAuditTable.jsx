import React, { useState, useEffect, useCallback } from 'react';
import {
  History, Search, RefreshCw, ArrowRight, Shield, Clock, Eye, X,
  ChevronLeft, ChevronRight, Download, Copy, Check
} from 'lucide-react';
import { AdminDashboardAPI, formatDateTime } from '../../services/adminApi';

const ENTITY_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'booking', label: 'Bookings' },
  { id: 'payment', label: 'Payments' },
  { id: 'user', label: 'Customers' },
  { id: 'settings', label: 'CMS Settings' },
  { id: 'page', label: 'Static Pages' },
  { id: 'media', label: 'Media' },
  { id: 'promo', label: 'Promotions' },
  { id: 'markup', label: 'Markups' },
  { id: 'coupon', label: 'Coupons' },
  { id: 'rbac', label: 'RBAC' },
  { id: 'support', label: 'Support' },
  { id: 'email', label: 'Email' },
  { id: 'push', label: 'Push' },
  { id: 'system', label: 'System' },
];

const ACTOR_FILTERS = [
  { id: 'all', label: 'All Actors' },
  { id: 'admin', label: 'Admin' },
  { id: 'customer', label: 'Customer' },
  { id: 'guest', label: 'Guest' },
  { id: 'system', label: 'System' },
];

const OUTCOME_FILTERS = [
  { id: 'all', label: 'All Outcomes' },
  { id: 'success', label: 'Success' },
  { id: 'failed', label: 'Failed' },
];

export default function FullWidthAuditTable({ showToast }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedEntity, setSelectedEntity] = useState('all');
  const [actorType, setActorType] = useState('all');
  const [outcome, setOutcome] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, pages: 1, limit: 20 });
  const [selectedLog, setSelectedLog] = useState(null);
  const [copiedReqId, setCopiedReqId] = useState(false);

  const buildParams = useCallback(() => ({
    target: selectedEntity !== 'all' ? selectedEntity : undefined,
    actorType: actorType !== 'all' ? actorType : undefined,
    outcome: outcome !== 'all' ? outcome : undefined,
    startDate: startDate || undefined,
    endDate: endDate || undefined,
    search: search.trim() || undefined,
  }), [selectedEntity, actorType, outcome, startDate, endDate, search]);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const result = await AdminDashboardAPI.getAuditLogs({
        page,
        limit: 20,
        ...buildParams(),
      });
      if (result.success && result.data) {
        setLogs(result.data.logs || []);
        setPagination(result.data.pagination || { total: 0, pages: 1, limit: 20 });
      } else {
        showToast?.(result.error || 'Failed to fetch audit logs', 'error');
      }
    } catch {
      showToast?.('Error loading audit logs', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, buildParams, showToast]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const handleExport = async () => {
    setExporting(true);
    const res = await AdminDashboardAPI.exportAuditLogsCsv(buildParams());
    setExporting(false);
    if (res.success) {
      showToast?.('Audit logs CSV exported!', 'success');
    } else {
      showToast?.(res.error || 'CSV export failed', 'error');
    }
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    fetchLogs();
  };

  const handleCopyReqId = (reqId) => {
    if (!reqId) return;
    navigator.clipboard?.writeText(reqId);
    setCopiedReqId(true);
    setTimeout(() => setCopiedReqId(false), 1500);
  };

  const getActionBadge = (action = '') => {
    if (action.includes('created') || action.includes('added') || action.includes('register')) {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    if (action.includes('cancelled') || action.includes('deleted') || action.includes('blocked')) {
      return 'bg-red-50 text-red-700 border-red-200';
    }
    if (action.includes('refund')) {
      return 'bg-purple-50 text-purple-700 border-purple-200';
    }
    if (action.includes('updated') || action.includes('transition')) {
      return 'bg-blue-50 text-blue-700 border-blue-200';
    }
    return 'bg-gray-100 text-gray-700 border-gray-200';
  };

  const getActorBadge = (type) => {
    if (type === 'admin') return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    if (type === 'customer') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (type === 'guest') return 'bg-amber-50 text-amber-700 border-amber-200';
    return 'bg-slate-100 text-slate-600 border-slate-200';
  };

  return (
    <div className="w-full space-y-4">
      {/* Header & Controls */}
      <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
              <History className="w-5 h-5 text-indigo-600" />
              Unified Audit Trail (Customer & CMS)
            </h2>
            <p className="text-sm text-gray-500 mt-1">
              Full ledger of customer bookings/auth, admin CMS edits, RBAC changes, and request-correlated API mutations.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleExport}
              disabled={exporting}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5" />
              {exporting ? 'Exporting…' : 'Export CSV'}
            </button>
            <button
              onClick={fetchLogs}
              disabled={loading}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Filter Row: Actor, Outcome, Dates, Search */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-3 border-t border-gray-100">
          <select
            value={actorType}
            onChange={(e) => { setActorType(e.target.value); setPage(1); }}
            className="px-3 py-1.5 text-xs font-medium bg-gray-50 border border-gray-300 rounded-lg"
          >
            {ACTOR_FILTERS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
          <select
            value={outcome}
            onChange={(e) => { setOutcome(e.target.value); setPage(1); }}
            className="px-3 py-1.5 text-xs font-medium bg-gray-50 border border-gray-300 rounded-lg"
          >
            {OUTCOME_FILTERS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
          <input
            type="date"
            value={startDate}
            onChange={(e) => { setStartDate(e.target.value); setPage(1); }}
            className="px-3 py-1.5 text-xs bg-gray-50 border border-gray-300 rounded-lg"
            title="Start Date"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => { setEndDate(e.target.value); setPage(1); }}
            className="px-3 py-1.5 text-xs bg-gray-50 border border-gray-300 rounded-lg"
            title="End Date"
          />
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Email, action, requestId…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-gray-50 border border-gray-300 rounded-lg focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </form>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {ENTITY_FILTERS.map((f) => (
            <button
              key={f.id}
              onClick={() => { setSelectedEntity(f.id); setPage(1); }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition cursor-pointer ${
                selectedEntity === f.id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 uppercase tracking-wider font-semibold">
              <tr>
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Request ID</th>
                <th className="py-3 px-4 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-gray-700">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-gray-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-500" />
                    Loading audit trail...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-gray-400">
                    <History className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                    No audit log entries found matching criteria.
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const type = log.actorType || (log.admin ? 'admin' : 'system');
                  const displayEmail = log.actorEmail || log.admin?.email || log.ipAddress || 'Internal';
                  const displayName = log.admin?.fullname?.firstname
                    ? `${log.admin.fullname.firstname} ${log.admin.fullname.lastname || ''}`.trim()
                    : log.actorType === 'customer'
                    ? 'Customer'
                    : log.actorType === 'guest'
                    ? 'Guest'
                    : 'System';
                  const isFailed = log.outcome === 'failed' || (log.statusCode && log.statusCode >= 400);

                  return (
                    <tr key={log._id} className="hover:bg-gray-50/80 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap text-gray-500">
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-gray-400" />
                          <span>{formatDateTime(log.createdAt)}</span>
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-1.5">
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase border ${getActorBadge(type)}`}>
                              {type}
                            </span>
                            <span className="font-semibold text-gray-900">{displayName}</span>
                          </div>
                          <span className="text-[11px] text-gray-400">{displayEmail}</span>
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${getActionBadge(log.action)}`}>
                          {log.action}
                        </span>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-gray-800 capitalize">{log.target}</span>
                          {log.targetId && (
                            <span className="text-[10px] font-mono text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                              {String(log.targetId).slice(-6)}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                          isFailed ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'
                        }`}>
                          {log.statusCode ? `${log.statusCode}` : (log.outcome || 'OK')}
                          {log.durationMs ? ` · ${log.durationMs}ms` : ''}
                        </span>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        {log.requestId ? (
                          <span className="text-[10px] font-mono text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                            {log.requestId.slice(0, 8)}
                          </span>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap text-right">
                        <button
                          onClick={() => setSelectedLog(log)}
                          className="p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition cursor-pointer"
                          title="Inspect Record"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {pagination.pages > 1 && (
          <div className="p-4 bg-gray-50 border-t border-gray-200 flex items-center justify-between text-xs text-gray-500">
            <div>
              Showing page <span className="font-semibold text-gray-800">{page}</span> of{' '}
              <span className="font-semibold text-gray-800">{pagination.pages}</span> ({pagination.total} total entries)
            </div>
            <div className="flex items-center gap-1">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                disabled={page >= pagination.pages}
                onClick={() => setPage((p) => p + 1)}
                className="px-2.5 py-1.5 bg-white border border-gray-300 rounded-lg hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Log Detail Inspector Modal */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[88vh] flex flex-col shadow-2xl border border-gray-200 overflow-hidden">
            <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-gray-50">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-indigo-600" />
                <h3 className="font-bold text-gray-900 text-base">Audit Log Record Details</h3>
              </div>
              <button
                onClick={() => setSelectedLog(null)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-200 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-gray-50 p-4 rounded-xl border border-gray-200">
                <div>
                  <span className="text-gray-400 block text-[10px] uppercase font-semibold">Action</span>
                  <span className="font-semibold text-gray-900 text-sm">{selectedLog.action}</span>
                </div>
                <div>
                  <span className="text-gray-400 block text-[10px] uppercase font-semibold">Category / Target ID</span>
                  <span className="font-semibold text-gray-900 text-sm capitalize">{selectedLog.target} ({selectedLog.targetId || 'N/A'})</span>
                </div>
                <div>
                  <span className="text-gray-400 block text-[10px] uppercase font-semibold">Actor</span>
                  <span className="font-medium text-gray-800">
                    {selectedLog.actorType || 'admin'} · {selectedLog.actorEmail || selectedLog.admin?.email || 'system'}
                    {selectedLog.actorRole ? ` (${selectedLog.actorRole})` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-gray-400 block text-[10px] uppercase font-semibold">Date & Time</span>
                  <span className="font-medium text-gray-800">{formatDateTime(selectedLog.createdAt)}</span>
                </div>
                <div>
                  <span className="text-gray-400 block text-[10px] uppercase font-semibold">HTTP Request</span>
                  <span className="font-mono text-gray-800">
                    {selectedLog.method || '—'} {selectedLog.path || '—'} {selectedLog.statusCode ? `(${selectedLog.statusCode})` : ''}
                    {selectedLog.durationMs ? ` · ${selectedLog.durationMs}ms` : ''}
                  </span>
                </div>
                <div>
                  <span className="text-gray-400 block text-[10px] uppercase font-semibold">Request ID (Correlates w/ Render & Sentry)</span>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className="font-mono text-gray-800 truncate">{selectedLog.requestId || 'N/A'}</span>
                    {selectedLog.requestId && (
                      <button
                        type="button"
                        onClick={() => handleCopyReqId(selectedLog.requestId)}
                        className="p-1 rounded hover:bg-gray-200 text-gray-500 cursor-pointer"
                        title="Copy Request ID"
                      >
                        {copiedReqId ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                      </button>
                    )}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-gray-400 block text-[10px] uppercase font-semibold">IP / User-Agent</span>
                  <span className="text-gray-600 break-all">{selectedLog.ipAddress || '—'} · {selectedLog.userAgent || '—'}</span>
                </div>
              </div>

              {selectedLog.metadata?.reason && (
                <div>
                  <span className="text-gray-500 font-semibold block mb-1">Reason / Note:</span>
                  <div className="p-3 bg-indigo-50/50 rounded-lg border border-indigo-100 text-indigo-900">
                    {selectedLog.metadata.reason}
                  </div>
                </div>
              )}

              {(selectedLog.metadata?.oldValues || selectedLog.metadata?.newValues) ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <span className="text-gray-500 font-semibold block mb-1">Before (oldValues)</span>
                    <pre className="p-3 bg-slate-900 text-rose-200 rounded-xl overflow-x-auto text-[11px] font-mono max-h-72 border border-slate-800">
                      {JSON.stringify(selectedLog.metadata?.oldValues || {}, null, 2)}
                    </pre>
                  </div>
                  <div>
                    <span className="text-gray-500 font-semibold block mb-1">After (newValues / body)</span>
                    <pre className="p-3 bg-slate-900 text-emerald-200 rounded-xl overflow-x-auto text-[11px] font-mono max-h-72 border border-slate-800">
                      {JSON.stringify(selectedLog.metadata?.newValues || {}, null, 2)}
                    </pre>
                  </div>
                </div>
              ) : (
                <div>
                  <span className="text-gray-500 font-semibold block mb-1">Details Payload (JSON):</span>
                  <pre className="p-4 bg-slate-900 text-slate-100 rounded-xl overflow-x-auto text-[11px] font-mono border border-slate-800">
                    {JSON.stringify(selectedLog.details || {}, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-gray-100 bg-gray-50 flex justify-end">
              <button
                onClick={() => setSelectedLog(null)}
                className="px-4 py-2 bg-gray-900 text-white rounded-lg font-medium hover:bg-black transition cursor-pointer"
              >
                Close Record
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
