import React, { useState, useEffect } from 'react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription
} from '../ui/dialog';
import { AdminDashboardAPI } from '../../services/adminApi';
import WebSocketService from '../../services/websocket.service';
import { formatFullDateTime } from '../../utils/dateFormat';
import {
  MessageSquare, Send, Lock, ExternalLink, Loader2, User, Building2, Clock
} from 'lucide-react';

const STATUS_BADGE = {
  open: 'bg-amber-50 text-[#9C621E] border-amber-200/80',
  in_progress: 'bg-blue-50 text-blue-600 border-blue-200/80',
  resolved: 'bg-emerald-50 text-[#1F6A5B] border-emerald-200/80',
  closed: 'bg-slate-100 text-slate-600 border-slate-200',
};

const CANNED_REPLIES = [
  {
    label: 'HCN / Voucher',
    text: 'Thank you for contacting Telitrip Support. Your booking voucher is available in your dashboard, and we have requested your Hotel Confirmation Number (HCN) from the property. We will share it as soon as it is confirmed.',
  },
  {
    label: 'Payment Received',
    text: 'We confirm that your payment has been received and your reservation is now active. You can download your PDF voucher directly from My Bookings in your dashboard.',
  },
  {
    label: 'Checking Supplier',
    text: 'We have escalated your request to our supplier operations team and will update you here as soon as we receive confirmation.',
  },
  {
    label: 'Cancel Policy',
    text: 'We have reviewed your cancellation policy. Please note that free cancellation deadlines are displayed in PKT in your booking summary. Let us know if you would like us to proceed.',
  },
];

export const SupportDetailSheet = ({
  open,
  ticket,
  onOpenChange,
  onUpdated,
  onInspectBooking,
  showToast
}) => {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(false);
  const [staffList, setStaffList] = useState([]);
  const [replyText, setReplyText] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [sending, setSending] = useState(false);
  const [updatingMeta, setUpdatingMeta] = useState(false);
  const [wsLive, setWsLive] = useState(() => WebSocketService.isConnected());

  useEffect(() => {
    if (!open || !ticket?._id) return;
    const targetId = String(ticket._id);

    const handleConnect = () => setWsLive(true);
    const handleDisconnect = () => setWsLive(false);
    const handleTicketUpdated = (payload) => {
      const updatedId = String(payload?.ticketId || payload?.ticket?._id || '');
      if (updatedId !== targetId) return;
      setDetail((prev) => {
        const base = prev || ticket;
        if (payload?.ticket) {
          return {
            ...base,
            ...payload.ticket,
            bookingId:
              (payload.ticket.bookingId && typeof payload.ticket.bookingId === 'object')
                ? payload.ticket.bookingId
                : (base?.bookingId || payload.ticket.bookingId),
            userId:
              (payload.ticket.userId && typeof payload.ticket.userId === 'object')
                ? payload.ticket.userId
                : (base?.userId || payload.ticket.userId),
          };
        }
        return {
          ...base,
          ...(payload.status ? { status: payload.status } : {}),
          ...(payload.priority ? { priority: payload.priority } : {}),
          ...(payload.updatedAt ? { updatedAt: payload.updatedAt } : {}),
        };
      });
    };

    setWsLive(WebSocketService.isConnected());
    WebSocketService.on('connect', handleConnect);
    WebSocketService.on('disconnect', handleDisconnect);
    WebSocketService.on('support:ticket_updated', handleTicketUpdated);

    return () => {
      WebSocketService.off('connect', handleConnect);
      WebSocketService.off('disconnect', handleDisconnect);
      WebSocketService.off('support:ticket_updated', handleTicketUpdated);
    };
  }, [open, ticket]);

  useEffect(() => {
    if (!open || !ticket?._id) return;
    setDetail(ticket);
    setReplyText('');
    setIsInternal(false);

    let active = true;
    setLoading(true);
    Promise.all([
      AdminDashboardAPI.getSupportTicketDetails(ticket._id),
      AdminDashboardAPI.getUsers({ role: 'admin_staff', limit: 50 })
    ])
      .then(([detailRes, staffRes]) => {
        if (!active) return;
        if (detailRes?.success && detailRes.data) setDetail(detailRes.data);
        if (staffRes?.success) {
          const docs = staffRes.data?.docs || staffRes.data?.users || staffRes.data || [];
          setStaffList(Array.isArray(docs) ? docs : []);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [open, ticket]);

  const activeTicket = detail || ticket;
  if (!activeTicket) return null;

  const handleMetaUpdate = async (patch) => {
    setUpdatingMeta(true);
    try {
      const res = await AdminDashboardAPI.updateSupportTicket(activeTicket._id, patch);
      if (res?.success) {
        setDetail((prev) => ({ ...(prev || activeTicket), ...res.data, bookingId: prev?.bookingId || res.data?.bookingId, responses: prev?.responses || res.data?.responses }));
        showToast?.('Ticket updated', 'success');
        onUpdated?.();
      } else {
        showToast?.(res?.error || 'Failed to update ticket', 'error');
      }
    } finally {
      setUpdatingMeta(false);
    }
  };

  const handleSendReply = async (e) => {
    e.preventDefault();
    const clean = replyText.trim();
    if (!clean) return;
    setSending(true);
    try {
      const res = await AdminDashboardAPI.addTicketResponse(activeTicket._id, {
        message: clean,
        isInternal,
      });
      if (res?.success && res.data) {
        setDetail((prev) => ({ ...(prev || activeTicket), ...res.data, bookingId: prev?.bookingId || res.data?.bookingId }));
        setReplyText('');
        showToast?.(isInternal ? 'Internal staff note saved' : 'Reply sent to customer', 'success');
        onUpdated?.();
      } else {
        showToast?.(res?.error || 'Failed to send reply', 'error');
      }
    } finally {
      setSending(false);
    }
  };

  const linkedBooking = activeTicket.bookingId && typeof activeTicket.bookingId === 'object'
    ? activeTicket.bookingId
    : null;
  const statusKey = String(activeTicket.status || 'open').toLowerCase();
  const responses = Array.isArray(activeTicket.responses) ? activeTicket.responses : [];
  const customerName = `${activeTicket.userId?.fullname?.firstname || ''} ${activeTicket.userId?.fullname?.lastname || ''}`.trim() || activeTicket.userId?.email || 'Customer';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col p-0 rounded-2xl border border-slate-200/80 bg-white overflow-hidden">
        {/* Header */}
        <div className="p-5 border-b border-slate-100 shrink-0">
          <DialogHeader>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 tabular-nums">
                #{activeTicket.ticketNumber || activeTicket._id?.slice(-6)}
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border capitalize ${STATUS_BADGE[statusKey] || STATUS_BADGE.open}`}>
                {statusKey.replace('_', ' ')}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 capitalize">
                {activeTicket.category || 'general'}
              </span>
              {wsLive && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-[#1F6A5B] border border-emerald-200/80">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#1F6A5B] animate-pulse" />
                  Live
                </span>
              )}
            </div>
            <DialogTitle className="text-base sm:text-lg font-bold text-slate-900 tracking-tight pr-6">
              {activeTicket.subject}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 flex flex-wrap items-center gap-2 mt-1">
              <span className="inline-flex items-center gap-1"><User className="w-3.5 h-3.5" /> {customerName} ({activeTicket.userId?.email || '—'})</span>
              <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {formatFullDateTime(activeTicket.createdAt)}</span>
            </DialogDescription>
          </DialogHeader>

          {/* Controls Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-4">
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Status</label>
              <select
                value={activeTicket.status || 'open'}
                disabled={updatingMeta}
                onChange={(e) => handleMetaUpdate({ status: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs rounded-xl bg-slate-50"
              >
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Priority</label>
              <select
                value={activeTicket.priority || 'medium'}
                disabled={updatingMeta}
                onChange={(e) => handleMetaUpdate({ priority: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs rounded-xl bg-slate-50"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Assigned Staff</label>
              <select
                value={activeTicket.assignedTo?._id || activeTicket.assignedTo || ''}
                disabled={updatingMeta}
                onChange={(e) => e.target.value && handleMetaUpdate({ assignedTo: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs rounded-xl bg-slate-50"
              >
                <option value="">Unassigned</option>
                {staffList.map((staff) => (
                  <option key={staff._id} value={staff._id}>
                    {`${staff.fullname?.firstname || ''} ${staff.fullname?.lastname || ''}`.trim() || staff.email}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Thread Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/70">
          {linkedBooking && (
            <div className="bg-white border border-blue-200/80 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">
                    {linkedBooking.bookingReference} · {linkedBooking.hotelBooking?.hotelName || 'Booking'}
                  </p>
                  <p className="text-[11px] text-slate-500 capitalize">
                    Status: {linkedBooking.status || 'pending'} · PKR {Math.round(linkedBooking.pricing?.totalAmount || 0).toLocaleString()}
                  </p>
                </div>
              </div>
              {onInspectBooking && (
                <button
                  type="button"
                  onClick={() => onInspectBooking(linkedBooking)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-[#0f172a] hover:bg-slate-800 text-white cursor-pointer"
                >
                  <span>Inspect Booking</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>
          )}

          {/* Original Customer Message */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-4">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-xs font-bold text-slate-900">{customerName}</span>
              <span className="text-[11px] text-slate-400">{formatFullDateTime(activeTicket.createdAt)}</span>
            </div>
            <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
              {activeTicket.description}
            </p>
          </div>

          {loading ? (
            <div className="py-6 flex items-center justify-center text-xs text-slate-400 gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" /> Loading full thread...
            </div>
          ) : responses.length === 0 ? (
            <div className="text-center py-6 text-xs text-slate-400">
              <MessageSquare className="w-6 h-6 mx-auto mb-1.5 text-slate-300" />
              No replies yet. Send a public reply or internal note below.
            </div>
          ) : (
            responses.map((resp, idx) => {
              const internal = Boolean(resp.isInternal);
              const sender = resp.userId;
              const isStaff = ['admin', 'super_admin'].includes(sender?.role);
              const senderName = `${sender?.fullname?.firstname || ''} ${sender?.fullname?.lastname || ''}`.trim() || sender?.email || (isStaff ? 'Support Staff' : 'Customer');
              return (
                <div
                  key={resp._id || idx}
                  className={`rounded-2xl border p-4 ${
                    internal
                      ? 'bg-amber-50/80 border-amber-200'
                      : isStaff
                      ? 'bg-blue-50/50 border-blue-200/80 ml-0 sm:ml-6'
                      : 'bg-white border-slate-200/80 mr-0 sm:mr-6'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">{senderName}</span>
                      {internal ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-[#9C621E]">
                          <Lock className="w-2.5 h-2.5" /> Internal Note (Hidden from customer)
                        </span>
                      ) : isStaff ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-100 text-blue-700">
                          Telitrip Staff
                        </span>
                      ) : null}
                    </div>
                    <span className="text-[11px] text-slate-400">{formatFullDateTime(resp.createdAt)}</span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                    {resp.message}
                  </p>
                </div>
              );
            })
          )}
        </div>

        {/* Composer */}
        <form onSubmit={handleSendReply} className="p-4 border-t border-slate-200 bg-white space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-full">
              <button
                type="button"
                onClick={() => setIsInternal(false)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                  !isInternal ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Public Reply
              </button>
              <button
                type="button"
                onClick={() => setIsInternal(true)}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                  isInternal ? 'bg-[#9C621E] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Lock className="w-3 h-3" /> Internal Note
              </button>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {CANNED_REPLIES.map((c) => (
                <button
                  key={c.label}
                  type="button"
                  onClick={() => setReplyText(c.text)}
                  className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-600 whitespace-nowrap cursor-pointer"
                >
                  + {c.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder={isInternal ? 'Add a private note for staff only...' : 'Write a reply visible to the customer...'}
              className="flex-1 px-3.5 py-2 text-xs sm:text-sm rounded-xl resize-none"
            />
            <button
              type="submit"
              disabled={sending || !replyText.trim()}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-semibold text-white disabled:opacity-50 shrink-0 cursor-pointer ${
                isInternal ? 'bg-[#9C621E] hover:bg-amber-800' : 'bg-[#0f172a] hover:bg-slate-800'
              }`}
            >
              {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>{isInternal ? 'Save Note' : 'Send Reply'}</span>
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default SupportDetailSheet;
