import React from 'react';
import { Activity, User, Package, DollarSign, Settings, Shield, Clock } from 'lucide-react';

const ActivityFeed = ({ activities, loading }) => {
  const safeActivities = Array.isArray(activities) ? activities : [];
  const getIcon = (type) => {
    switch (type) {
      case 'user': return <User className="w-4 h-4" />;
      case 'booking': return <Package className="w-4 h-4" />;
      case 'payment': return <DollarSign className="w-4 h-4" />;
      case 'settings': return <Settings className="w-4 h-4" />;
      case 'admin': return <Shield className="w-4 h-4" />;
      default: return <Activity className="w-4 h-4" />;
    }
  };

  const getColor = (type) => {
    switch (type) {
      case 'user': return 'bg-slate-100 text-[#0f172a]';
      case 'booking': return 'bg-blue-50 text-blue-600';
      case 'payment': return 'bg-emerald-50 text-[#1F6A5B]';
      case 'settings': return 'bg-amber-50 text-[#9C621E]';
      case 'admin': return 'bg-red-50 text-[#B3453D]';
      default: return 'bg-slate-100 text-slate-600';
    }
  };

  const formatTime = (timestamp) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = Math.floor((now - date) / 1000);

    if (diff < 60) return 'Just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)] p-6">
        <div className="animate-pulse space-y-4">
          {[1, 2, 3, 4, 5].map(i => (
            <div key={i} className="flex items-start gap-3">
              <div className="w-9 h-9 bg-slate-100 rounded-xl shrink-0"></div>
              <div className="flex-1 space-y-2">
                <div className="h-3.5 bg-slate-100 rounded w-3/4"></div>
                <div className="h-3 bg-slate-100 rounded w-1/2"></div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)] overflow-hidden">
      <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 tracking-tight leading-tight">Activity Feed</h3>
            <p className="text-xs text-slate-500">Latest bookings, payments, and admin events</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-[#1F6A5B] border border-emerald-200/80 shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-[#1F6A5B] animate-pulse" />
          Live
        </span>
      </div>

      <div className="p-5 sm:p-6 max-h-[520px] overflow-y-auto">
        {safeActivities.length === 0 ? (
          <div className="text-center py-10 text-slate-500">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <Activity className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-700">No recent activity</p>
            <p className="text-xs text-slate-400 mt-1">New operational events will appear here automatically.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {safeActivities.map((activity, index) => (
              <div key={activity.id || index} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${getColor(activity.type)}`}>
                  {getIcon(activity.type)}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-slate-800 leading-snug">
                    <span className="font-semibold text-slate-900">{activity.user}</span>
                    {' '}{activity.action}
                  </p>
                  {activity.details && (
                    <p className="text-xs text-slate-500 mt-0.5 break-words">{activity.details}</p>
                  )}
                  <div className="flex items-center gap-1.5 mt-1">
                    <Clock className="w-3 h-3 text-slate-400" />
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {formatTime(activity.timestamp)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default ActivityFeed;
