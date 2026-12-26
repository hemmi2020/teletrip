import React from 'react';
import {
  Wifi,
  Database,
  Server,
  Zap,
  ShieldAlert,
  Layers,
  Building2,
  Car,
  Compass,
  MapPin,
  CreditCard,
  Mail,
  HardDrive,
  Bell,
  RefreshCw,
} from 'lucide-react';

const STATUS_STYLES = {
  online: {
    label: 'Online',
    pill: 'text-[#1F6A5B] bg-emerald-50 border-emerald-200/80',
    dot: 'bg-[#1F6A5B]',
    icon: 'text-[#1F6A5B]',
  },
  warning: {
    label: 'Degraded',
    pill: 'text-[#9C621E] bg-amber-50 border-amber-200/80',
    dot: 'bg-[#9C621E]',
    icon: 'text-[#9C621E]',
  },
  offline: {
    label: 'Offline',
    pill: 'text-[#B3453D] bg-red-50 border-red-200/80',
    dot: 'bg-[#B3453D]',
    icon: 'text-[#B3453D]',
  },
  unconfigured: {
    label: 'Not set',
    pill: 'text-slate-600 bg-slate-100 border-slate-200',
    dot: 'bg-slate-400',
    icon: 'text-slate-400',
  },
};

const getStatusStyle = (state) => STATUS_STYLES[state] || STATUS_STYLES.unconfigured;

const formatUptime = (seconds) => {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return null;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${seconds % 60}s`;
};

const SystemStatus = ({ status = {}, onRefresh, refreshing = false }) => {
  const s = status.services || {};
  const hasDetailed = Boolean(status.services);

  const normalizeItem = (key, label, icon, fallbackState) => {
    const item = s[key];
    if (item && typeof item === 'object') {
      return { key, label, icon, state: item.status || 'unconfigured', detail: item.detail || '' };
    }
    return { key, label, icon, state: fallbackState || 'unconfigured', detail: '' };
  };

  const groups = hasDetailed
    ? [
        {
          title: 'Infrastructure',
          items: [
            normalizeItem('api', 'API Server', Server, status.api),
            normalizeItem('database', 'MongoDB Database', Database, status.database),
            normalizeItem('redis', 'Redis Cache', Layers, 'unconfigured'),
            normalizeItem('websocket', 'WebSocket', Wifi, status.websocket),
            normalizeItem('sentry', 'Sentry', ShieldAlert, 'unconfigured'),
          ],
        },
        {
          title: 'Travel & Supplier APIs',
          items: [
            normalizeItem('hotelbedsHotels', 'Hotelbeds Hotels', Building2, 'unconfigured'),
            normalizeItem('hotelbedsTransfers', 'Hotelbeds Transfers', Car, 'unconfigured'),
            normalizeItem('hotelbedsActivities', 'Hotelbeds Activities', Compass, 'unconfigured'),
            normalizeItem('geocoding', 'Geocoding', MapPin, 'warning'),
          ],
        },
        {
          title: 'Payments & Services',
          items: [
            normalizeItem('hblpay', 'HBLPay Gateway', CreditCard, 'unconfigured'),
            normalizeItem('emailSmtp', 'Email / SMTP', Mail, 'unconfigured'),
            normalizeItem('mediaStorage', 'Media Storage', HardDrive, 'unconfigured'),
            normalizeItem('webPush', 'Web Push', Bell, 'unconfigured'),
          ],
        },
      ]
    : [
        {
          title: 'Core Services',
          items: [
            { key: 'websocket', label: 'WebSocket', icon: Wifi, state: status.websocket || 'online', detail: '' },
            { key: 'database', label: 'Database', icon: Database, state: status.database || 'online', detail: '' },
            { key: 'api', label: 'API Server', icon: Server, state: status.api || 'online', detail: '' },
            { key: 'performance', label: 'Performance', icon: Zap, state: status.performance || 'online', detail: '' },
          ],
        },
      ];

  const overall = getStatusStyle(status.overall || 'online');
  const p95 = status?.latency?.p95Ms;
  const memory = status?.memory;
  const uptimeText = formatUptime(status?.uptimeSeconds);

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900 tracking-tight">System Status</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Live infrastructure, supplier APIs, and integrated services
          </p>
        </div>
        <div className="flex items-center gap-2">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              title="Refresh system status"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold text-slate-600 bg-slate-50 border border-slate-200/80 hover:bg-slate-100 hover:text-slate-900 transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          )}
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${overall.pill}`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${overall.dot}`} />
            {overall.label}
          </span>
        </div>
      </div>

      <div className={`grid grid-cols-1 ${hasDetailed ? 'md:grid-cols-3' : ''} gap-4`}>
        {groups.map((group) => (
          <div
            key={group.title}
            className="rounded-xl border border-slate-100 bg-slate-50/40 p-3.5"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
              {group.title}
            </p>
            <div className="space-y-2">
              {group.items.map(({ key, label, icon: Icon, state, detail }) => {
                const style = getStatusStyle(state);
                return (
                  <div key={key} className="flex items-center justify-between gap-2 py-0.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon className={`w-4 h-4 shrink-0 ${style.icon}`} />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-800 truncate">{label}</p>
                        {detail && (
                          <p className="text-[10px] text-slate-400 truncate">{detail}</p>
                        )}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${style.pill}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} />
                      {style.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {p95 !== undefined && (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border tabular-nums ${
                p95 < 800
                  ? 'text-[#1F6A5B] bg-emerald-50 border-emerald-200/80'
                  : p95 < 2000
                  ? 'text-[#9C621E] bg-amber-50 border-amber-200/80'
                  : 'text-[#B3453D] bg-red-50 border-red-200/80'
              }`}
            >
              API p95: {p95} ms
            </span>
          )}
          {memory?.rssMb !== undefined && (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border tabular-nums ${
                memory.rssMb < 360
                  ? 'text-[#1F6A5B] bg-emerald-50 border-emerald-200/80'
                  : memory.rssMb < 430
                  ? 'text-[#9C621E] bg-amber-50 border-amber-200/80'
                  : 'text-[#B3453D] bg-red-50 border-red-200/80'
              }`}
            >
              RAM: {memory.rssMb} / {memory.limitMb || 512} MB
            </span>
          )}
          {uptimeText && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border text-slate-600 bg-slate-50 border-slate-200/80 tabular-nums">
              Uptime: {uptimeText}
            </span>
          )}
        </div>
        {status.lastUpdate && (
          <p className="text-[11px] text-slate-400 tabular-nums">
            Last updated: {new Date(status.lastUpdate).toLocaleTimeString()}
          </p>
        )}
      </div>
    </div>
  );
};

export default SystemStatus;
