import React, { useState, useEffect, useRef } from 'react';
import { Bell, X, DollarSign, Package, Users, AlertCircle, MessageSquare, ArrowRight } from 'lucide-react';

const NotificationBell = ({
  notifications = [],
  onMarkAsRead,
  onClearAll,
  onNotificationClick,
  footerAction
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const dropdownRef = useRef(null);

  const isNotifRead = (n) => Boolean(n?.isRead ?? n?.read);

  useEffect(() => {
    setUnreadCount(notifications.filter((n) => !isNotifRead(n)).length);
  }, [notifications]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const getIcon = (type) => {
    switch (type) {
      case 'booking': return <Package className="w-4 h-4 text-blue-600" />;
      case 'payment': return <DollarSign className="w-4 h-4 text-[#1F6A5B]" />;
      case 'user': return <Users className="w-4 h-4 text-[#0f172a]" />;
      case 'support': return <MessageSquare className="w-4 h-4 text-indigo-600" />;
      default: return <AlertCircle className="w-4 h-4 text-slate-600" />;
    }
  };

  const getIconBg = (type) => {
    switch (type) {
      case 'booking': return 'bg-blue-50';
      case 'payment': return 'bg-emerald-50';
      case 'user': return 'bg-slate-100';
      case 'support': return 'bg-indigo-50';
      default: return 'bg-slate-100';
    }
  };

  const formatTime = (timestamp) => {
    if (!timestamp) return '';
    const now = new Date();
    const time = new Date(timestamp);
    if (Number.isNaN(time.getTime())) return '';
    const diff = Math.floor((now - time) / 1000);

    if (diff < 60) return 'Just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  };

  const handleItemClick = (notification) => {
    const id = notification.id || notification._id;
    if (!isNotifRead(notification) && id && onMarkAsRead) {
      onMarkAsRead(id);
    }
    if (onNotificationClick) {
      setIsOpen(false);
      onNotificationClick(notification);
    }
  };

  return (
    <div className="relative notification-bell" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-label="Notifications"
        className="relative w-9 h-9 rounded-full border border-slate-200/90 bg-white hover:bg-slate-50 flex items-center justify-center transition-colors cursor-pointer"
      >
        <Bell className="w-4 h-4 text-slate-700" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-[#B3453D] text-white text-[10px] font-bold rounded-full flex items-center justify-center tabular-nums ring-2 ring-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="notification-dropdown absolute right-0 mt-2 w-[calc(100vw-2rem)] sm:w-96 bg-white rounded-2xl shadow-xl border border-slate-200/80 z-50 max-h-[520px] overflow-hidden flex flex-col">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">Notifications</h3>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-600 tabular-nums">
                  {unreadCount} new
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && onClearAll && (
                <button
                  type="button"
                  onClick={onClearAll}
                  className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close notifications"
                className="w-7 h-7 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="overflow-y-auto flex-1">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-slate-500">
                <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-2.5">
                  <Bell className="w-5 h-5" />
                </div>
                <p className="text-sm font-semibold text-slate-700">All caught up</p>
                <p className="text-xs text-slate-400 mt-0.5">No notifications right now</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {notifications.map((notification) => {
                  const id = notification.id || notification._id;
                  const read = isNotifRead(notification);
                  return (
                    <button
                      type="button"
                      key={id}
                      className={`w-full text-left p-3.5 hover:bg-slate-50 transition-colors cursor-pointer ${
                        !read ? 'bg-blue-50/40' : ''
                      }`}
                      onClick={() => handleItemClick(notification)}
                    >
                      <div className="flex items-start gap-3">
                        <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${getIconBg(notification.type)}`}>
                          {getIcon(notification.type)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-slate-900 leading-snug">
                            {notification.title}
                          </p>
                          <p className="text-xs text-slate-600 mt-0.5 break-words">
                            {notification.message || notification.body || ''}
                          </p>
                          <div className="flex items-center justify-between gap-2 mt-1">
                            <p className="text-[11px] text-slate-400 tabular-nums">
                              {formatTime(notification.timestamp || notification.createdAt)}
                            </p>
                            {onNotificationClick && (
                              <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-blue-600">
                                View <ArrowRight className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                        </div>
                        {!read && (
                          <div className="w-2 h-2 bg-blue-600 rounded-full shrink-0 mt-2"></div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {footerAction && (
            <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50/70">
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  footerAction.onClick?.();
                }}
                className="w-full text-xs font-semibold text-blue-600 hover:text-blue-700 py-1 cursor-pointer"
              >
                {footerAction.label}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default NotificationBell;
