import React, { useState, useEffect } from 'react';
import {
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell
} from '../ui/table';
import { Button } from '../ui/button';
import {
  Eye, FileText, Search, RefreshCw, Copy, Check, Send,
  Package, Clock, AlertTriangle, XCircle, ChevronLeft, ChevronRight, CreditCard, Plus, ArrowRightLeft,
  Building2, Compass, Car, Layers
} from 'lucide-react';
import { getBookingStatusConfig, getPaymentStatusConfig } from '../../lib/stateMachines';
import {
  getBookingReference,
  getBookingGuest,
  getBookingSummary,
  getEffectivePaymentStatus,
  getBookingPricing,
  getAutoCancelInfo,
  isBookingInactive,
  isPayLaterPending
} from '../../lib/bookingDisplay';
import BulkActionsBar from '../BulkActions';

const SUB_TABS = [
  { id: 'all', label: 'All Bookings' },
  { id: 'pay_later', label: 'Pay Later Pending' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'pending', label: 'Pending / Action Req.' },
  { id: 'cancellation_requested', label: 'Cancel Requests' },
  { id: 'cancelled', label: 'Cancellations & Refunds' },
  { id: 'completed', label: 'Completed' }
];

export const FullWidthBookingsTable = ({
  bookings = [],
  counts = null,
  loading = false,
  page = 1,
  totalPages = 1,
  totalDocs,
  limit = 20,
  searchQuery,
  onPageChange,
  onLimitChange,
  onSearchChange,
  onViewBooking,
  onOpenVoucher,
  onSendHcn,
  onRefresh,
  onCreateBooking,
  selectedIds = [],
  onSelectItem,
  onSelectAll,
  onDeselectAll,
  onBulkAction,
  activeSubFilter = 'all',
  onSubFilterChange
}) => {
  const [copiedId, setCopiedId] = useState(null);
  const [searchTerm, setSearchTerm] = useState(searchQuery || '');
  const [typeFilter, setTypeFilter] = useState('all'); // 'all' | 'hotel' | 'activity' | 'transfer'

  const isServerPaginated = typeof onPageChange === 'function';

  useEffect(() => {
    if (searchQuery !== undefined && searchQuery !== searchTerm) {
      setSearchTerm(searchQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  useEffect(() => {
    if (typeof onSearchChange !== 'function') return;
    const timer = setTimeout(() => {
      if (searchTerm !== (searchQuery || '')) {
        onSearchChange(searchTerm);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm, searchQuery, onSearchChange]);

  const handleCopy = (text, id) => {
    if (!text) return;
    navigator.clipboard.writeText(String(text));
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const typeCounts = {
    all: bookings.length,
    hotel: bookings.filter((b) => getBookingSummary(b).type === 'hotel').length,
    activity: bookings.filter((b) => getBookingSummary(b).type === 'activity').length,
    transfer: bookings.filter((b) => getBookingSummary(b).type === 'transfer').length,
  };

  const baseBookings = isServerPaginated
    ? bookings
    : bookings.filter((b) => {
        if (activeSubFilter === 'pay_later' && !isPayLaterPending(b)) return false;
        if (activeSubFilter === 'confirmed' && b.status !== 'confirmed') return false;
        if (activeSubFilter === 'pending' && !['pending', 'on_hold', 'failed'].includes(b.status)) return false;
        if (activeSubFilter === 'cancellation_requested' && b.status !== 'cancellation_requested') return false;
        if (activeSubFilter === 'cancelled' && !['cancelled', 'refund_pending', 'refunded'].includes(b.status)) return false;
        if (activeSubFilter === 'completed' && !['completed', 'expired'].includes(b.status)) return false;

        if (searchTerm.trim()) {
          const q = searchTerm.toLowerCase();
          const pnr = getBookingReference(b).toLowerCase();
          const guest = getBookingGuest(b);
          const s = getBookingSummary(b);
          const hotel = (b.hotelBooking?.hotel?.name || b.hotelName || '').toLowerCase();
          const hcn = (b.hotelBooking?.hotelConfirmationNumber || '').toLowerCase();
          return (
            pnr.includes(q) ||
            guest.name.toLowerCase().includes(q) ||
            guest.email.toLowerCase().includes(q) ||
            hotel.includes(q) ||
            hcn.includes(q) ||
            (s.title || '').toLowerCase().includes(q) ||
            (s.subtitle || '').toLowerCase().includes(q) ||
            (s.location || '').toLowerCase().includes(q)
          );
        }
        return true;
      });

  const filteredBookings =
    typeFilter === 'all'
      ? baseBookings
      : baseBookings.filter((b) => getBookingSummary(b).type === typeFilter);

  const getTabCount = (tabId) => {
    if (counts && counts[tabId] !== undefined) return counts[tabId];
    if (tabId === 'all') return totalDocs ?? bookings.length;
    if (tabId === 'pay_later') return bookings.filter(isPayLaterPending).length;
    if (tabId === 'confirmed') return bookings.filter((b) => b.status === 'confirmed').length;
    if (tabId === 'pending') return bookings.filter((b) => ['pending', 'on_hold', 'failed'].includes(b.status)).length;
    if (tabId === 'cancellation_requested') return bookings.filter((b) => b.status === 'cancellation_requested').length;
    if (tabId === 'cancelled') return bookings.filter((b) => ['cancelled', 'refund_pending', 'refunded'].includes(b.status)).length;
    if (tabId === 'completed') return bookings.filter((b) => ['completed', 'expired'].includes(b.status)).length;
    return 0;
  };

  const urgentCount =
    counts?.urgent_auto_cancel ??
    bookings.filter((b) => {
      const info = getAutoCancelInfo(b);
      return info?.isUrgent || info?.isOverdue;
    }).length;

  const allSelected =
    filteredBookings.length > 0 &&
    filteredBookings.every((b) => selectedIds.includes(b._id));

  const displayTotal = totalDocs ?? filteredBookings.length;
  const startItem = displayTotal === 0 ? 0 : (page - 1) * limit + 1;
  const endItem = Math.min(page * limit, displayTotal);

  const kpiCards = [
    {
      id: 'all',
      label: 'Total Bookings',
      value: getTabCount('all'),
      icon: Package,
      accent: 'text-blue-600 bg-blue-50 border-blue-100',
      activeRing: activeSubFilter === 'all' ? 'ring-2 ring-blue-500/30 border-blue-300' : 'border-slate-200/90 hover:border-slate-300'
    },
    {
      id: 'pay_later',
      label: 'Pay Later Pending',
      value: getTabCount('pay_later'),
      icon: CreditCard,
      accent: 'text-amber-600 bg-amber-50 border-amber-100',
      activeRing: activeSubFilter === 'pay_later' ? 'ring-2 ring-amber-500/30 border-amber-300' : 'border-slate-200/90 hover:border-slate-300'
    },
    {
      id: 'pending',
      label: 'Auto-Cancel < 24h',
      value: urgentCount,
      icon: Clock,
      accent: urgentCount > 0 ? 'text-rose-600 bg-rose-50 border-rose-100' : 'text-slate-500 bg-slate-50 border-slate-100',
      activeRing: 'border-slate-200/90 hover:border-slate-300',
      clickTarget: 'pay_later'
    },
    {
      id: 'cancellation_requested',
      label: 'Cancel Requests',
      value: getTabCount('cancellation_requested'),
      icon: AlertTriangle,
      accent: getTabCount('cancellation_requested') > 0 ? 'text-orange-600 bg-orange-50 border-orange-100' : 'text-slate-500 bg-slate-50 border-slate-100',
      activeRing: activeSubFilter === 'cancellation_requested' ? 'ring-2 ring-orange-500/30 border-orange-300' : 'border-slate-200/90 hover:border-slate-300'
    }
  ];

  return (
    <div className="w-full space-y-4">
      {/* Compact KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          const targetFilter = card.clickTarget || card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => onSubFilterChange && onSubFilterChange(targetFilter)}
              className={`text-left bg-white rounded-xl border p-3.5 shadow-2xs transition-colors cursor-pointer active:scale-[0.98] flex items-center justify-between gap-3 ${card.activeRing}`}
            >
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider truncate">
                  {card.label}
                </p>
                <p className="text-2xl font-extrabold text-slate-900 tabular-nums mt-0.5 leading-tight">
                  {card.value.toLocaleString()}
                </p>
              </div>
              <div className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${card.accent}`}>
                <Icon className="w-5 h-5" strokeWidth={1.75} />
              </div>
            </button>
          );
        })}
      </div>

      {/* Subtabs Bar, Type Filter & Search */}
      <div className="bg-white p-3 rounded-xl border border-slate-200/90 shadow-2xs space-y-2.5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 xl:pb-0 scrollbar-none">
            {SUB_TABS.map((tab) => {
              const isActive = activeSubFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSubFilterChange && onSubFilterChange(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors active:scale-[0.96] flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full tabular-nums ${
                      isActive ? 'bg-blue-700 text-white' : 'bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    {getTabCount(tab.id)}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 xl:w-72">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search PNR, HCN, guest, hotel, activity, transfer..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-colors"
              />
            </div>
            {onCreateBooking && (
              <Button
                size="sm"
                onClick={onCreateBooking}
                className="shrink-0 text-xs font-semibold h-8 bg-[#0f172a] hover:bg-slate-800 text-white rounded-full px-3.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                New Booking
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={onRefresh}
              disabled={loading}
              className="shrink-0 text-xs font-semibold h-8 cursor-pointer active:scale-[0.96] transition-transform"
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        </div>

        {/* Service Type Quick Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-slate-100">
          {[
            { id: 'all', label: 'All Types', icon: Layers, activeClass: 'bg-slate-900 text-white border-slate-900' },
            { id: 'hotel', label: 'Hotels', icon: Building2, activeClass: 'bg-blue-50 text-blue-700 border-blue-200' },
            { id: 'activity', label: 'Activities', icon: Compass, activeClass: 'bg-purple-50 text-purple-700 border-purple-200' },
            { id: 'transfer', label: 'Transfers', icon: Car, activeClass: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
          ].map((t) => {
            const Icon = t.icon;
            const isActive = typeFilter === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeFilter(t.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors active:scale-[0.96] cursor-pointer whitespace-nowrap ${
                  isActive
                    ? t.activeClass
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3 h-3 shrink-0" />
                <span>{t.label}</span>
                <span className={`text-[10px] px-1.5 rounded-full tabular-nums ${isActive ? 'bg-black/10' : 'bg-slate-100 text-slate-600'}`}>
                  {typeCounts[t.id]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bulk Actions Bar */}
      {selectedIds.length > 0 && onBulkAction && (
        <BulkActionsBar
          selectedIds={selectedIds}
          totalItems={displayTotal}
          onSelectAll={() => onSelectAll && onSelectAll(filteredBookings.map((b) => b._id))}
          onDeselectAll={() => onDeselectAll && onDeselectAll()}
          onBulkAction={onBulkAction}
          itemType="bookings"
        />
      )}

      {/* Main Full-Width Table */}
      <div className="w-full overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-2xs">
        <div className="overflow-x-auto w-full">
          <Table className="w-full min-w-[960px]">
            <TableHeader className="bg-slate-50/90 border-b border-slate-200">
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    aria-label="Select all visible bookings"
                    checked={allSelected}
                    onChange={(e) =>
                      onSelectAll &&
                      onSelectAll(e.target.checked ? filteredBookings.map((b) => b._id) : [])
                    }
                    className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500 cursor-pointer"
                  />
                </TableHead>
                <TableHead className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Reference / HCN
                </TableHead>
                <TableHead className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Guest
                </TableHead>
                <TableHead className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Booking &amp; Details
                </TableHead>
                <TableHead className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Dates
                </TableHead>
                <TableHead className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Amount
                </TableHead>
                <TableHead className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Status
                </TableHead>
                <TableHead className="px-4 py-3 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Payment
                </TableHead>
                <TableHead className="px-4 py-3 text-right text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>

            <TableBody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <TableRow key={`skeleton-${idx}`} className="hover:bg-transparent">
                    {Array.from({ length: 9 }).map((__, colIdx) => (
                      <TableCell key={colIdx} className="px-4 py-4">
                        <div className="h-4 bg-slate-100 rounded animate-pulse w-full max-w-[140px]" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : filteredBookings.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={9} className="text-center py-16 text-slate-400">
                    <div className="max-w-xs mx-auto text-center space-y-2">
                      <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 mx-auto flex items-center justify-center">
                        <XCircle className="w-5 h-5" />
                      </div>
                      <p className="text-sm font-semibold text-slate-700">No bookings match your filters</p>
                      <p className="text-xs text-slate-400">
                        Try clearing your search term or switching status/type filters.
                      </p>
                      {(typeFilter !== 'all' || searchTerm.trim()) && (
                        <button
                          type="button"
                          onClick={() => {
                            setTypeFilter('all');
                            setSearchTerm('');
                            if (typeof onSearchChange === 'function') onSearchChange('');
                          }}
                          className="mt-2 px-3 py-1.5 rounded-full text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        >
                          Clear Filters
                        </button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredBookings.map((b) => {
                  const statusConfig = getBookingStatusConfig(b.status);
                  const paymentStatus = getEffectivePaymentStatus(b);
                  const paymentConfig = getPaymentStatusConfig(paymentStatus);
                  const pnr = getBookingReference(b);
                  const guest = getBookingGuest(b);
                  const summary = getBookingSummary(b);
                  const pricing = getBookingPricing(b);
                  const inactive = isBookingInactive(b);
                  const payLater = isPayLaterPending(b);
                  const isPaid = paymentStatus === 'completed';
                  const autoCancel = getAutoCancelInfo(b);
                  const isSelected = selectedIds.includes(b._id);
                  const isHotel = summary.type === 'hotel';

                  const checkIn = summary.startDate;
                  const checkOut = summary.endDate;

                  return (
                    <TableRow
                      key={b._id}
                      className={`hover:bg-slate-50/80 transition-colors cursor-pointer ${
                        isSelected ? 'bg-blue-50/50' : ''
                      }`}
                      onClick={() => onViewBooking && onViewBooking(b)}
                    >
                      <TableCell className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={`Select booking ${pnr}`}
                          checked={isSelected}
                          onChange={() => onSelectItem && onSelectItem(b._id)}
                          className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500 cursor-pointer"
                        />
                      </TableCell>

                      <TableCell className="px-4 py-3 text-xs">
                        <div className="flex items-center gap-1.5 font-mono font-bold text-slate-900 tabular-nums">
                          <span>{pnr}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopy(pnr, b._id);
                            }}
                            className="p-1 hover:bg-slate-100 rounded text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                            title="Copy booking reference"
                          >
                            {copiedId === b._id ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1 mt-1">
                          {isHotel ? (
                            b.hotelBooking?.hotelConfirmationNumber ? (
                              <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold font-mono tabular-nums">
                                HCN: {b.hotelBooking.hotelConfirmationNumber}
                              </span>
                            ) : !inactive && isPaid ? (
                              <span className="inline-block text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-medium">
                                HCN Pending
                              </span>
                            ) : null
                          ) : (
                            <span className={`inline-block text-[10px] px-1.5 py-0.5 rounded font-bold border ${
                              summary.type === 'activity'
                                ? 'bg-purple-50 text-purple-700 border-purple-200'
                                : 'bg-cyan-50 text-cyan-700 border-cyan-200'
                            }`}>
                              {summary.typeLabel}
                            </span>
                          )}

                          {Array.isArray(b.transferHistory) && b.transferHistory.length > 0 && (
                            <span
                              title={`Transferred: ${b.transferHistory[b.transferHistory.length - 1].fromUserEmail || 'Previous owner'} → ${b.transferHistory[b.transferHistory.length - 1].toUserEmail || 'New owner'}`}
                              className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 font-semibold"
                            >
                              <ArrowRightLeft className="w-2.5 h-2.5" />
                              Transferred{b.transferHistory.length > 1 ? ` (${b.transferHistory.length})` : ''}
                            </span>
                          )}

                          {b.hideFromCustomerDashboard && (
                            <span
                              title="Unpaid non-refundable booking cancelled on payment gateway — hidden from customer, not sent to supplier"
                              className="inline-block text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 font-semibold"
                            >
                              Hidden (Unpaid NRF)
                            </span>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="px-4 py-3">
                        <span className="text-xs font-bold text-slate-900 block truncate max-w-[170px]">
                          {guest.name}
                        </span>
                        <span className="text-[11px] text-slate-400 block truncate max-w-[170px]">
                          {guest.email || 'No email'}
                        </span>
                      </TableCell>

                      <TableCell className="px-4 py-3 max-w-[230px]">
                        <div className="flex items-start gap-2 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 mt-0.5 ${
                              summary.type === 'activity'
                                ? 'bg-purple-50 text-purple-600'
                                : summary.type === 'transfer'
                                  ? 'bg-cyan-50 text-cyan-600'
                                  : 'bg-blue-50 text-blue-600'
                            }`}
                          >
                            {summary.type === 'activity' ? (
                              <Compass className="w-3.5 h-3.5" />
                            ) : summary.type === 'transfer' ? (
                              <Car className="w-3.5 h-3.5" />
                            ) : (
                              <Building2 className="w-3.5 h-3.5" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-slate-800 block truncate">
                              {summary.title}
                            </span>
                            <span className="text-[11px] text-slate-500 block truncate">
                              {summary.subtitle}
                            </span>
                          </div>
                        </div>
                      </TableCell>

                      <TableCell className="px-4 py-3 text-xs whitespace-nowrap tabular-nums">
                        <span className="font-semibold text-slate-700 block">
                          {checkIn
                            ? new Date(checkIn).toLocaleDateString(undefined, {
                                month: 'short',
                                day: 'numeric',
                                ...(checkOut ? {} : { year: 'numeric' })
                              })
                            : 'N/A'}
                          {checkOut
                            ? ` – ${new Date(checkOut).toLocaleDateString(undefined, {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric'
                              })}`
                            : ''}
                        </span>
                        {autoCancel && (
                          <span
                            className={`inline-flex items-center gap-1 mt-1 text-[10px] px-1.5 py-0.5 rounded font-semibold border ${
                              autoCancel.isOverdue || autoCancel.isUrgent
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            <Clock className="w-2.5 h-2.5" />
                            {autoCancel.label}
                          </span>
                        )}
                      </TableCell>

                      <TableCell className="px-4 py-3 text-xs whitespace-nowrap tabular-nums">
                        <span className="font-extrabold text-blue-700 block">
                          PKR {pricing.totalPKR.toLocaleString()}
                        </span>
                        {pricing.supplierNet > 0 && (
                          <span className="text-[10px] text-slate-400 block">
                            Net: {pricing.supplierCurrency} {pricing.supplierNet}
                          </span>
                        )}
                      </TableCell>

                      <TableCell className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold border inline-block ${statusConfig.badgeClass}`}
                        >
                          {statusConfig.label}
                        </span>
                      </TableCell>

                      <TableCell className="px-4 py-3 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={`text-[11px] px-2 py-0.5 rounded-full font-semibold border inline-block ${paymentConfig.badgeClass}`}
                          >
                            {paymentConfig.label}
                          </span>
                          {payLater && (
                            <span className="text-[10px] font-medium text-amber-700">
                              Pay on Site
                            </span>
                          )}
                        </div>
                      </TableCell>

                      <TableCell
                        className="px-4 py-3 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1.5">
                          {isHotel && !inactive && onSendHcn && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => onSendHcn(b, 'hcn')}
                              className="h-8 px-2.5 text-xs font-semibold text-blue-700 border-blue-200 hover:bg-blue-50 cursor-pointer active:scale-[0.96] transition-transform"
                              title="Send Hotel Confirmation Number (HCN) Email"
                            >
                              <Send className="w-3 h-3 mr-1" />
                              {b.hotelBooking?.hotelConfirmationNumber ? 'Resend' : 'HCN'}
                            </Button>
                          )}
                          {onOpenVoucher && (
                            <button
                              type="button"
                              disabled={!isPaid || inactive}
                              onClick={() => onOpenVoucher(b)}
                              className="h-8 w-8 inline-flex items-center justify-center text-slate-500 hover:text-blue-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-slate-500"
                              title={
                                inactive
                                  ? 'Voucher unavailable for cancelled/expired bookings'
                                  : isPaid
                                    ? 'Print Voucher'
                                    : 'Voucher available after payment is completed'
                              }
                            >
                              <FileText className="w-4 h-4" />
                            </button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onViewBooking && onViewBooking(b, 'overview')}
                            className="h-8 px-2.5 text-xs font-bold text-blue-600 hover:text-blue-700 hover:bg-blue-50 cursor-pointer active:scale-[0.96] transition-transform"
                          >
                            <Eye className="w-3.5 h-3.5 mr-1" />
                            Inspect
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination Footer (matching FullWidthUsersTable) */}
        {isServerPaginated && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 bg-slate-50/70 text-xs text-slate-600">
            <div className="flex items-center gap-3">
              <span className="tabular-nums">
                Showing <strong className="text-slate-900">{startItem}–{endItem}</strong> of{' '}
                <strong className="text-slate-900">{displayTotal}</strong> bookings
              </span>
              {typeof onLimitChange === 'function' && (
                <select
                  value={limit}
                  onChange={(e) => onLimitChange(Number(e.target.value))}
                  className="px-2 py-1 text-xs border border-slate-300 rounded-md bg-white outline-none cursor-pointer"
                >
                  <option value={10}>10 / page</option>
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                  <option value={100}>100 / page</option>
                </select>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1 || loading}
                onClick={() => onPageChange(page - 1)}
                className="h-7 px-2.5 text-xs font-semibold cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5 mr-1" />
                Prev
              </Button>
              <span className="px-2 font-semibold text-slate-700 tabular-nums">
                Page {page} of {Math.max(1, totalPages)}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages || loading}
                onClick={() => onPageChange(page + 1)}
                className="h-7 px-2.5 text-xs font-semibold cursor-pointer"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5 ml-1" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default FullWidthBookingsTable;
