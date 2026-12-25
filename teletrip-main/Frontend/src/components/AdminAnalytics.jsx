import React, { useState, useEffect } from 'react';
import {
  LineChart, Line, AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from 'recharts';
import { Calendar, TrendingUp, DollarSign, Users, Package, CreditCard } from 'lucide-react';

// Chart color palette aligned with Telitrip storefront tokens
const COLORS = {
  primary: '#2563eb',
  success: '#1F6A5B',
  warning: '#9C621E',
  danger: '#B3453D',
  ink: '#0f172a',
  slate: '#64748b'
};

const PIE_COLORS = ['#2563eb', '#1F6A5B', '#0f172a', '#9C621E', '#B3453D', '#64748b'];

// Custom Tooltip Component
const CustomTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-white px-3.5 py-2.5 border border-slate-200/90 rounded-xl shadow-md">
        <p className="text-xs font-semibold text-slate-900 mb-1">{label}</p>
        {payload.map((entry, index) => (
          <p key={index} className="text-xs font-medium tabular-nums flex items-center gap-1.5" style={{ color: entry.color }}>
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
            <span className="text-slate-600">{entry.name}:</span>
            <span className="font-semibold text-slate-900">
              {typeof entry.value === 'number' ? entry.value.toLocaleString() : entry.value}
            </span>
          </p>
        ))}
      </div>
    );
  }
  return null;
};

// Revenue Trend Chart
export const RevenueTrendChart = ({ data, period = 'daily' }) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)] p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3 mb-5">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">Revenue Trend</h3>
          <p className="text-xs text-slate-500 mt-0.5 capitalize">{period} revenue vs target</p>
        </div>
        <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
          <DollarSign className="w-5 h-5" />
        </div>
      </div>
      <ResponsiveContainer width="100%" height={290}>
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
          <XAxis dataKey="date" stroke="#64748b" tickLine={false} axisLine={false} style={{ fontSize: '12px' }} />
          <YAxis stroke="#64748b" tickLine={false} axisLine={false} style={{ fontSize: '12px' }} />
          <Tooltip content={<CustomTooltip />} />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Line 
            type="monotone" 
            dataKey="revenue" 
            stroke={COLORS.primary} 
            strokeWidth={2.5}
            dot={{ fill: COLORS.primary, r: 3.5, strokeWidth: 0 }}
            activeDot={{ r: 6, strokeWidth: 0 }}
            name="Revenue (PKR)"
          />
          <Line 
            type="monotone" 
            dataKey="target" 
            stroke={COLORS.success} 
            strokeWidth={2}
            strokeDasharray="5 5"
            dot={false}
            name="Target (PKR)"
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

// Booking Status Pie Chart
export const BookingStatusChart = ({ data }) => {
  const safeData = Array.isArray(data) ? data : [];
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)] p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3 mb-5">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">Booking Status</h3>
          <p className="text-xs text-slate-500 mt-0.5">Distribution by current status</p>
        </div>
        <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#1F6A5B] flex items-center justify-center shrink-0">
          <Package className="w-5 h-5" />
        </div>
      </div>
      <ResponsiveContainer width="100%" height={260}>
        <PieChart>
          <Pie
            data={safeData}
            cx="50%"
            cy="50%"
            innerRadius={56}
            outerRadius={92}
            paddingAngle={2}
            labelLine={false}
            dataKey="value"
          >
            {safeData.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} stroke="#ffffff" strokeWidth={2} />
            ))}
          </Pie>
          <Tooltip content={<CustomTooltip />} />
        </PieChart>
      </ResponsiveContainer>
      <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {safeData.map((item, index) => (
          <div key={index} className="flex items-center gap-2 min-w-0">
            <div 
              className="w-2.5 h-2.5 rounded-full shrink-0" 
              style={{ backgroundColor: PIE_COLORS[index % PIE_COLORS.length] }}
            />
            <span className="text-xs text-slate-600 truncate">
              {item.name}: <span className="font-semibold text-slate-900 tabular-nums">{item.value}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

// User Growth Area Chart
export const UserGrowthChart = ({ data }) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)] p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3 mb-5">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">User Growth</h3>
          <p className="text-xs text-slate-500 mt-0.5">New customer registrations</p>
        </div>
        <div className="w-10 h-10 rounded-xl bg-slate-100 text-[#0f172a] flex items-center justify-center shrink-0">
          <Users className="w-5 h-5" />
        </div>
      </div>
      <ResponsiveContainer width="100%" height={290}>
        <AreaChart data={data}>
          <defs>
            <linearGradient id="colorUsers" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={COLORS.ink} stopOpacity={0.18}/>
              <stop offset="95%" stopColor={COLORS.ink} stopOpacity={0}/>
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
          <XAxis dataKey="date" stroke="#64748b" tickLine={false} axisLine={false} style={{ fontSize: '12px' }} />
          <YAxis stroke="#64748b" tickLine={false} axisLine={false} style={{ fontSize: '12px' }} />
          <Tooltip content={<CustomTooltip />} />
          <Area 
            type="monotone" 
            dataKey="users" 
            stroke={COLORS.ink} 
            strokeWidth={2}
            fillOpacity={1} 
            fill="url(#colorUsers)"
            name="New Users"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

// Payment Method Distribution Chart
export const PaymentMethodChart = ({ data }) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)] p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3 mb-5">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">Payment Methods</h3>
          <p className="text-xs text-slate-500 mt-0.5">Transaction share by payment method</p>
        </div>
        <div className="w-10 h-10 rounded-xl bg-amber-50 text-[#9C621E] flex items-center justify-center shrink-0">
          <CreditCard className="w-5 h-5" />
        </div>
      </div>
      <ResponsiveContainer width="100%" height={290}>
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
          <XAxis dataKey="method" stroke="#64748b" tickLine={false} axisLine={false} style={{ fontSize: '12px' }} />
          <YAxis stroke="#64748b" tickLine={false} axisLine={false} style={{ fontSize: '12px' }} />
          <Tooltip content={<CustomTooltip />} />
          <Bar dataKey="count" fill={COLORS.warning} name="Transactions" radius={[8, 8, 0, 0]} maxBarSize={56} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

// Booking Trends Chart (Daily/Weekly/Monthly)
export const BookingTrendsChart = ({ data, period }) => {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)] p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3 mb-5">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">Booking Trends</h3>
          <p className="text-xs text-slate-500 mt-0.5 capitalize">{period} confirmed vs cancelled volume</p>
        </div>
        <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#1F6A5B] flex items-center justify-center shrink-0">
          <TrendingUp className="w-5 h-5" />
        </div>
      </div>
      <ResponsiveContainer width="100%" height={290}>
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
          <XAxis dataKey="date" stroke="#64748b" tickLine={false} axisLine={false} style={{ fontSize: '12px' }} />
          <YAxis stroke="#64748b" tickLine={false} axisLine={false} style={{ fontSize: '12px' }} />
          <Tooltip content={<CustomTooltip />} />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Bar dataKey="bookings" fill={COLORS.primary} name="Bookings" radius={[8, 8, 0, 0]} maxBarSize={42} />
          <Bar dataKey="cancelled" fill={COLORS.danger} name="Cancelled" radius={[8, 8, 0, 0]} maxBarSize={42} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

// Real-time Metrics Dashboard
export const RealTimeMetrics = ({ metrics }) => {
  const safeMetrics = metrics || {};
  const revChange = Number(safeMetrics.revenueChange || 0);
  const bookChange = Number(safeMetrics.bookingChange || 0);

  const cards = [
    {
      label: "Today's Revenue",
      value: `PKR ${Number(safeMetrics.todayRevenue || 0).toLocaleString()}`,
      meta: `${revChange > 0 ? '+' : ''}${revChange}% vs yesterday`,
      metaClass: revChange >= 0
        ? 'bg-emerald-50 text-[#1F6A5B] border-emerald-200/80'
        : 'bg-red-50 text-[#B3453D] border-red-200/80',
      icon: DollarSign,
      iconClass: 'bg-blue-50 text-blue-600'
    },
    {
      label: "Today's Bookings",
      value: Number(safeMetrics.todayBookings || 0).toLocaleString(),
      meta: `${bookChange > 0 ? '+' : ''}${bookChange}% vs yesterday`,
      metaClass: bookChange >= 0
        ? 'bg-emerald-50 text-[#1F6A5B] border-emerald-200/80'
        : 'bg-red-50 text-[#B3453D] border-red-200/80',
      icon: Package,
      iconClass: 'bg-emerald-50 text-[#1F6A5B]'
    },
    {
      label: 'Active Users',
      value: Number(safeMetrics.activeUsers || 0).toLocaleString(),
      meta: 'Online now',
      metaClass: 'bg-slate-100 text-slate-600 border-slate-200/80',
      icon: Users,
      iconClass: 'bg-slate-100 text-[#0f172a]'
    },
    {
      label: 'Pending Payments',
      value: Number(safeMetrics.pendingPayments || 0).toLocaleString(),
      meta: 'Awaiting confirmation',
      metaClass: 'bg-amber-50 text-[#9C621E] border-amber-200/80',
      icon: CreditCard,
      iconClass: 'bg-amber-50 text-[#9C621E]'
    }
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 h-full">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)] p-5 flex flex-col justify-between transition-all hover:border-slate-300/90"
          >
            <div className="flex items-start justify-between gap-2 mb-3">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{card.label}</span>
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${card.iconClass}`}>
                <Icon className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl sm:text-[1.75rem] font-bold text-slate-900 tracking-tight tabular-nums leading-tight">
              {card.value}
            </p>
            <div className="mt-3">
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border tabular-nums ${card.metaClass}`}>
                {card.meta}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
};

// Period Selector Component
export const PeriodSelector = ({ period, onChange }) => {
  const periods = [
    { value: 'daily', label: 'Daily' },
    { value: 'weekly', label: 'Weekly' },
    { value: 'monthly', label: 'Monthly' }
  ];

  return (
    <div className="inline-flex items-center gap-1 bg-slate-100 rounded-full p-1 border border-slate-200/70">
      {periods.map((p) => (
        <button
          key={p.value}
          type="button"
          onClick={() => onChange(p.value)}
          className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
            period === p.value
              ? 'bg-[#0f172a] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
};

export default {
  RevenueTrendChart,
  BookingStatusChart,
  UserGrowthChart,
  PaymentMethodChart,
  BookingTrendsChart,
  RealTimeMetrics,
  PeriodSelector
};
