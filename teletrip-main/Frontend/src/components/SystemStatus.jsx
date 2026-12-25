import React from 'react';
import { Wifi, WifiOff, Database, Server, Zap, AlertTriangle, CheckCircle } from 'lucide-react';

const SystemStatus = ({ status }) => {
  const getStatusStyle = (state) => {
    switch (state) {
      case 'online':
        return {
          pill: 'text-[#1F6A5B] bg-emerald-50 border-emerald-200/80',
          dot: 'bg-[#1F6A5B]',
          icon: 'text-[#1F6A5B]'
        };
      case 'warning':
        return {
          pill: 'text-[#9C621E] bg-amber-50 border-amber-200/80',
          dot: 'bg-[#9C621E]',
          icon: 'text-[#9C621E]'
        };
      case 'offline':
        return {
          pill: 'text-[#B3453D] bg-red-50 border-red-200/80',
          dot: 'bg-[#B3453D]',
          icon: 'text-[#B3453D]'
        };
      default:
        return {
          pill: 'text-slate-600 bg-slate-100 border-slate-200',
          dot: 'bg-slate-400',
          icon: 'text-slate-500'
        };
    }
  };

  const services = [
    { key: 'websocket', label: 'WebSocket', icon: Wifi, state: status.websocket },
    { key: 'database', label: 'Database', icon: Database, state: status.database },
    { key: 'api', label: 'API Server', icon: Server, state: status.api },
    { key: 'performance', label: 'Performance', icon: Zap, state: status.performance }
  ];

  const overall = getStatusStyle(status.overall);

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)] p-5 h-full flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2 mb-4">
          <h3 className="text-sm font-bold text-slate-900 tracking-tight">System Status</h3>
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border capitalize ${overall.pill}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${overall.dot}`} />
            {status.overall}
          </span>
        </div>

        <div className="space-y-2.5">
          {services.map(({ key, label, icon: Icon, state }) => {
            const style = getStatusStyle(state);
            return (
              <div key={key} className="flex items-center justify-between gap-2 py-1">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${style.icon}`} />
                  <span className="text-xs sm:text-sm font-medium text-slate-700 truncate">{label}</span>
                </div>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border capitalize shrink-0 ${style.pill}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
                  {state}
                </span>
              </div>
            );
          })}
          {status?.latency?.p95Ms !== undefined && (
            <div className="flex items-center justify-between gap-2 py-1 pt-2 border-t border-slate-100">
              <span className="text-xs sm:text-sm font-medium text-slate-700 truncate">API p95</span>
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border tabular-nums shrink-0 ${
                status.latency.p95Ms < 800
                  ? 'text-[#1F6A5B] bg-emerald-50 border-emerald-200/80'
                  : status.latency.p95Ms < 2000
                  ? 'text-[#9C621E] bg-amber-50 border-amber-200/80'
                  : 'text-[#B3453D] bg-red-50 border-red-200/80'
              }`}>
                {status.latency.p95Ms} ms
              </span>
            </div>
          )}
        </div>
      </div>

      {status.lastUpdate && (
        <div className="mt-4 pt-3 border-t border-slate-100">
          <p className="text-[11px] text-slate-400 tabular-nums">
            Last updated: {new Date(status.lastUpdate).toLocaleTimeString()}
          </p>
        </div>
      )}
    </div>
  );
};

export default SystemStatus;
