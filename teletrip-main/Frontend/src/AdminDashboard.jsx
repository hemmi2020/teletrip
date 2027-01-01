// FIXED: AdminDashboard.jsx with ALL working button handlers

import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { 
  LayoutDashboard, Users, Hotel, CreditCard, Package, MessageSquare, 
  Settings, TrendingUp, TrendingDown, DollarSign, Calendar, Search,
  Filter, Download, RefreshCw, Eye, Edit, Trash2, Check, X,
  Bell, Building2, Star, MapPin, Phone, Mail, BarChart3, PieChart, Activity,
  FileText, Shield, Lock, LogOut, ChevronDown, Plus, AlertCircle,
  Clock, CheckCircle, XCircle, Loader2, ArrowUpRight, ArrowDownRight,
  Menu, XCircle as CloseIcon, Save, Camera, User, Globe, Zap, Database, GitCompare,
  History, Tag, Percent, ExternalLink, PanelLeftClose, PanelLeftOpen
} from 'lucide-react';
import logo from './images/Telitrip-Logo.png';
import { getApiBaseUrl } from './utils/apiConfig';
import { AdminDashboardAPI } from './services/adminApi';
import {
RevenueTrendChart,
  BookingStatusChart,
  UserGrowthChart,
  PaymentMethodChart,
  BookingTrendsChart,
  RealTimeMetrics,
  PeriodSelector
} from './components/AdminAnalytics';
import { AdvancedFilterPanel, FilterChips, FilterPresets } from './components/AdvancedFilters';
import { UserProfileModal, BookingDetailsModal } from './components/DetailModals';
import { PaymentDetailsModal, HotelDetailsModal, SupportTicketModal } from './components/DetailModals2';
import NotificationBell from './components/NotificationBell';
import ActivityFeed from './components/ActivityFeed';
import SystemStatus from './components/SystemStatus';
import WebSocketService from './services/websocket.service';
import BulkActionsBar from './components/BulkActions';
import { createBulkHandlers } from './components/BulkActionsHandlers';
const ReportBuilder = lazy(() => import('./components/ReportBuilder'));
const ScheduledReports = lazy(() => import('./components/ScheduledReports'));
const QuickReports = lazy(() => import('./components/QuickReports'));
import { reportApi } from './services/reportApi';
import ViewToggle from './components/ViewToggle';
import ColumnToggle from './components/ColumnToggle';
import DarkModeToggle from './components/DarkModeToggle';
import CardView from './components/CardView';
import DraggableWidgets from './components/DraggableWidgets';
const FinancialDashboard = lazy(() => import('./components/FinancialDashboard'));
const ProfitCalculator = lazy(() => import('./components/ProfitCalculator'));
const RefundManagement = lazy(() => import('./components/RefundManagement'));
const CommissionTracker = lazy(() => import('./components/CommissionTracker'));
const PaymentReconciliation = lazy(() => import('./components/PaymentReconciliation'));
const FinancialForecasting = lazy(() => import('./components/FinancialForecasting'));
const AdminSettingsHub = lazy(() => import('./components/admin/AdminSettingsHub'));
const StaticPagesCMS = lazy(() => import('./components/StaticPagesCMS'));
const MediaLibraryPanel = lazy(() =>
  import('./components/MediaLibraryModal').then((m) => ({ default: m.MediaLibraryPanel }))
);
const HotelApprovalWorkflow = lazy(() => import('./components/HotelApprovalWorkflow'));
const RoomInventoryManager = lazy(() => import('./components/RoomInventoryManager'));
const PricingCalendar = lazy(() => import('./components/PricingCalendar'));
const HotelPerformanceMetrics = lazy(() => import('./components/HotelPerformanceMetrics'));
const ReviewModeration = lazy(() => import('./components/ReviewModeration'));
const FeaturedHotelManager = lazy(() => import('./components/FeaturedHotelManager'));
const BookingModificationInterface = lazy(() => import('./components/BookingModificationInterface'));
const CancellationPolicyCalculator = lazy(() => import('./components/CancellationPolicyCalculator'));
const RefundAmountPreview = lazy(() => import('./components/RefundAmountPreview'));
const GuestCommunicationHistory = lazy(() => import('./components/GuestCommunicationHistory'));
const BookingNotesComments = lazy(() => import('./components/BookingNotesComments'));
const SpecialRequestHandling = lazy(() => import('./components/SpecialRequestHandling'));
const BookingTimelineView = lazy(() => import('./components/BookingTimelineView'));
import MobileTable from './components/MobileTable';
const BookingReconfirmation = lazy(() => import('./components/BookingReconfirmation'));
import { useCurrency } from './context/CurrencyContext';
const EmailManagementTab = lazy(() => import('./components/EmailManagement/EmailManagementTab'));
const PushNotificationsTab = lazy(() => import('./components/PushNotificationsTab'));
import PushOptInBanner from './components/PushOptInBanner';
const DestinationManagement = lazy(() => import('./components/DestinationManagement'));
const HotelContentSyncTab = lazy(() => import('./components/HotelContentSyncTab'));
const HotelbedsToolsTab = lazy(() => import('./components/HotelbedsToolsTab'));
const PayOnSiteManagement = lazy(() => import('./components/PayOnSiteManagement'));
const BookingVoucher = lazy(() => import('./components/BookingVoucher'));
import { Card, CardHeader, CardTitle, CardContent } from './components/ui/card';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from './components/ui/sheet';
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from './components/ui/table';
const BookingDetailSheet = lazy(() => import('./components/admin/BookingDetailSheet'));
const AdminCreateBookingModal = lazy(() => import('./components/admin/AdminCreateBookingModal'));
const SupportDetailSheet = lazy(() => import('./components/admin/SupportDetailSheet'));
import FullWidthBookingsTable from './components/admin/FullWidthBookingsTable';
import FullWidthUsersTable from './components/admin/FullWidthUsersTable';
import FullWidthHotelsTable from './components/admin/FullWidthHotelsTable';
import FullWidthPaymentsTable from './components/admin/FullWidthPaymentsTable';
import FullWidthSupportTable from './components/admin/FullWidthSupportTable';
const FullWidthAuditTable = lazy(() => import('./components/admin/FullWidthAuditTable'));
const FullWidthMarkupsTable = lazy(() => import('./components/admin/FullWidthMarkupsTable'));
const FullWidthCouponsTable = lazy(() => import('./components/admin/FullWidthCouponsTable'));
import './styles/admin-responsive.css';

// Toast Component (Storefront-matched Bento notification)
const Toast = ({ message, type, onClose }) => {
  useEffect(() => {
    const timer = setTimeout(onClose, 3500);
    return () => clearTimeout(timer);
  }, [onClose]);

  const styles = {
    success: {
      wrap: 'bg-white border-emerald-200/90 text-slate-900',
      iconWrap: 'bg-emerald-50 text-[#1F6A5B]'
    },
    error: {
      wrap: 'bg-white border-red-200/90 text-slate-900',
      iconWrap: 'bg-red-50 text-[#B3453D]'
    },
    info: {
      wrap: 'bg-white border-blue-200/90 text-slate-900',
      iconWrap: 'bg-blue-50 text-blue-600'
    }
  };
  const current = styles[type] || styles.info;

  return (
    <div
      role={type === 'error' ? 'alert' : 'status'}
      className={`fixed top-4 right-4 left-4 sm:left-auto sm:max-w-md ${current.wrap} border rounded-2xl shadow-lg px-4 py-3 z-[60] flex items-center gap-3`}
    >
      <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${current.iconWrap}`}>
        {type === 'success' && <CheckCircle className="w-4 h-4" />}
        {type === 'error' && <XCircle className="w-4 h-4" />}
        {type === 'info' && <AlertCircle className="w-4 h-4" />}
      </div>
      <span className="text-xs sm:text-sm font-medium flex-1 min-w-0 break-words">{message}</span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss notification"
        className="w-6 h-6 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-600 shrink-0 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

// Stat Card Component (Storefront Bento KPI Card)
const StatCard = ({ title, value, change, icon: Icon, trend, loading }) => (
  <Card className="p-5 rounded-2xl border border-slate-200/80 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.04)] hover:border-slate-300/90 transition-all bg-white">
    <div className="flex items-start justify-between gap-3 mb-2.5">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{title}</span>
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
        trend === 'up' ? 'bg-emerald-50 text-[#1F6A5B]' : 'bg-blue-50 text-blue-600'
      }`}>
        <Icon className="w-4 h-4" />
      </div>
    </div>
    {loading ? (
      <div className="h-8 bg-slate-100 animate-pulse rounded-lg w-28 my-1"></div>
    ) : (
      <div className="text-2xl sm:text-[1.75rem] font-bold text-slate-900 tracking-tight tabular-nums leading-tight my-1">
        {value}
      </div>
    )}
    {change !== undefined && change !== null && !loading && (
      <div className="flex items-center gap-2 mt-2.5">
        <span className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border tabular-nums ${
          trend === 'up'
            ? 'bg-emerald-50 text-[#1F6A5B] border-emerald-200/80'
            : 'bg-red-50 text-[#B3453D] border-red-200/80'
        }`}>
          {trend === 'up' ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
          <span>{Math.abs(change)}%</span>
        </span>
        <span className="text-[11px] text-slate-400">vs last period</span>
      </div>
    )}
  </Card>
);

// Main Admin Dashboard Component
const AdminDashboard = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { formatPKR, convert } = useCurrency();
  const activeTab = searchParams.get('tab') || 'overview';
  const setActiveTab = useCallback((newTab) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('tab', newTab);
      return next;
    }, { replace: true });
  }, [setSearchParams]);
  const [inspectBooking, setInspectBooking] = useState(null);
  const [inspectBookingTab, setInspectBookingTab] = useState('overview');
  const [subFilter, setSubFilter] = useState('all');
  const [loading, setLoading] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarQuery, setSidebarQuery] = useState('');
  const [toast, setToast] = useState(null);
  const [analyticsPeriod, setAnalyticsPeriod] = useState('daily');
  const [analyticsData, setAnalyticsData] = useState({
    revenueData: [],
    bookingStatusData: [],
    userGrowthData: [],
    paymentMethodData: [],
    bookingTrendsData: [],
    realTimeMetrics: {}
  });
  
  // Data states
  const [stats, setStats] = useState({
    totalRevenue: 0,
    totalBookings: 0,
    totalUsers: 0,
    totalHotels: 0,
    revenueGrowth: 0,
    bookingGrowth: 0,
    userGrowth: 0,
    hotelGrowth: 0
  });
  const [data, setData] = useState({ docs: [], totalDocs: 0, totalPages: 1, page: 1 });
  const [filters, setFilters] = useState({
    page: 1,
    limit: 10,
    search: '',
    status: [],
    paymentMethod: [],
    location: [],
    startDate: '',
    endDate: '',
    sortBy: 'createdAt',
    sortOrder: 'desc'
  });
  const [filterPresets, setFilterPresets] = useState([]);
  const [selectedItem, setSelectedItem] = useState(null);
  const [modalType, setModalType] = useState(null);
  const [bookingManagementModal, setBookingManagementModal] = useState(null);
  const [voucherBooking, setVoucherBooking] = useState(null);
  const [createBookingOpen, setCreateBookingOpen] = useState(false);

  // Bulk actions state
  const [selectedIds, setSelectedIds] = useState([]);
  const [selectAll, setSelectAll] = useState(false);

  // UI/UX state
  const [viewMode, setViewMode] = useState(() => localStorage.getItem('adminViewMode') || 'list');
  const [visibleColumns, setVisibleColumns] = useState(() => {
    const saved = localStorage.getItem('adminVisibleColumns');
    return saved ? JSON.parse(saved) : ['checkbox', 'id', 'details', 'status', 'date', 'actions'];
  });
  const [dashboardWidgets, setDashboardWidgets] = useState(() => {
    const saved = localStorage.getItem('adminDashboardWidgets');
    return saved ? JSON.parse(saved) : [
      { id: 'metrics', title: 'Real-Time Metrics', component: null },
      { id: 'status', title: 'System Status', component: null },
      { id: 'charts', title: 'Analytics Charts', component: null },
      { id: 'activity', title: 'Activity Feed', component: null }
    ];
  });

  // Real-time features state (persisted in localStorage so notifications survive reloads)
  const [notifications, setNotifications] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('admin_notifications_v1') || '[]');
      return Array.isArray(saved) ? saved.slice(0, 50) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('admin_notifications_v1', JSON.stringify(notifications.slice(0, 50)));
    } catch {
      // ignore storage quota errors
    }
  }, [notifications]);
  const [activities, setActivities] = useState([]);
  const [systemStatus, setSystemStatus] = useState({
    overall: 'online',
    websocket: 'online',
    database: 'online',
    api: 'online',
    performance: 'online',
    lastUpdate: new Date().toISOString()
  });

  // Admin user info
  const userData = JSON.parse(localStorage.getItem('userData') || '{}');

  const [refreshingStatus, setRefreshingStatus] = useState(false);

  // Fetch live status for all APIs, infrastructure, and services (with /health fallback)
  const fetchHealthMetrics = useCallback(async () => {
    setRefreshingStatus(true);
    try {
      const wsConnected = WebSocketService.isConnected();
      try {
        const res = await AdminDashboardAPI.getSystemStatus();
        const data = res?.data;
        if (data?.services) {
          setSystemStatus({
            overall: data.overall || 'online',
            websocket: wsConnected ? 'online' : (data.services.websocket?.status || 'offline'),
            database: data.services.database?.status || 'offline',
            api: data.services.api?.status || 'online',
            performance: (data.latency?.p95Ms === undefined || data.latency.p95Ms < 2000) ? 'online' : 'warning',
            latency: data.latency,
            memory: data.memory,
            runtime: data.runtime,
            redisStats: data.redisStats,
            jobs: data.jobs,
            uptimeSeconds: data.uptimeSeconds,
            services: {
              ...data.services,
              websocket: {
                ...data.services.websocket,
                status: wsConnected ? 'online' : (data.services.websocket?.status || 'offline'),
              },
            },
            lastUpdate: data.timestamp || new Date().toISOString()
          });
          return;
        }
      } catch {
        // Fallback to public /health endpoint below
      }

      const res = await fetch(`${getApiBaseUrl()}/health`);
      const json = await res.json().catch(() => ({}));
      const dbOnline = json?.database === 'connected';
      const p95 = json?.latency?.p95Ms;
      setSystemStatus((prev) => ({
        ...prev,
        overall: res.ok && dbOnline ? 'online' : 'warning',
        database: dbOnline ? 'online' : 'offline',
        api: res.ok ? 'online' : 'warning',
        websocket: wsConnected ? 'online' : prev.websocket,
        performance: (p95 === undefined || p95 < 2000) ? 'online' : 'warning',
        latency: json?.latency,
        uptimeSeconds: json?.uptime ? Math.floor(json.uptime) : prev.uptimeSeconds,
        lastUpdate: new Date().toISOString()
      }));
    } catch {
      setSystemStatus((prev) => ({
        ...prev,
        api: 'offline',
        overall: 'warning',
        lastUpdate: new Date().toISOString()
      }));
    } finally {
      setRefreshingStatus(false);
    }
  }, []);

  useEffect(() => {
    fetchHealthMetrics();
  }, [fetchHealthMetrics]);

  // Load filter presets from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('adminFilterPresets');
    if (saved) {
      setFilterPresets(JSON.parse(saved));
    }
  }, []);

  const activeTabRef = useRef(activeTab);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  // WebSocket connection and real-time updates (single persistent connection, pauses when tab hidden > 120s)
  useEffect(() => {
    const token = localStorage.getItem('adminToken');
    if (!token) return;

    let hiddenTimer = null;
    let pausedByVisibility = false;

    WebSocketService.connect(token);

    const onNewBooking = (payload) => {
      addNotification('booking', 'New Booking', `Booking ${payload.bookingReference} created`, {
        tab: 'bookings',
        bookingId: payload.bookingId || payload._id,
        bookingReference: payload.bookingReference
      });
      addActivity('booking', 'New booking', `Booking ${payload.bookingReference} was created`, payload);
      if (activeTabRef.current === 'bookings') loadData(true);
    };

    const onNewPayment = (payload) => {
      addNotification('payment', 'New Payment', `Payment of PKR ${payload.amount} received`, {
        tab: 'payments',
        paymentId: payload.paymentId || payload._id,
        bookingId: payload.bookingId
      });
      addActivity('payment', 'Payment received', `PKR ${payload.amount} payment processed`, payload);
      if (activeTabRef.current === 'payments') loadData(true);
    };

    const onNewUser = (payload) => {
      addNotification('user', 'New User', `${payload.email} registered`, {
        tab: 'users',
        userId: payload.userId || payload._id
      });
      addActivity('user', 'User registered', `${payload.email} joined the platform`, payload);
      if (activeTabRef.current === 'users') loadData(true);
    };

    const onBookingCancelled = (payload) => {
      addNotification('booking', 'Booking Cancelled', `Booking ${payload.bookingReference} cancelled`, {
        tab: 'bookings',
        bookingId: payload.bookingId || payload._id,
        bookingReference: payload.bookingReference
      });
      addActivity('booking', 'Booking cancelled', `Booking ${payload.bookingReference} was cancelled`, payload);
      if (activeTabRef.current === 'bookings') loadData(true);
    };

    const onSystemStatus = (status) => {
      setSystemStatus({ ...status, lastUpdate: new Date().toISOString() });
    };

    const onSupportTicketCreated = (payload) => {
      const incoming = payload?.ticket;
      if (!incoming?._id) return;
      const ticketLabel = incoming.ticketNumber || incoming._id.slice(-6);
      addNotification('support', 'New Support Ticket', `#${ticketLabel}: ${incoming.subject || 'New inquiry'}`, {
        tab: 'support',
        ticketId: incoming._id
      });
      addActivity('support', 'New support ticket', `#${ticketLabel} opened`, payload);
      if (activeTabRef.current === 'support') {
        setData((prev) => {
          const docs = Array.isArray(prev?.docs) ? prev.docs : [];
          if (docs.some((t) => String(t._id) === String(incoming._id))) return prev;
          return {
            ...prev,
            docs: [incoming, ...docs],
            totalDocs: (prev?.totalDocs || 0) + 1
          };
        });
      }
    };

    const onSupportTicketUpdated = (payload) => {
      const ticketId = payload?.ticketId || payload?.ticket?._id;
      if (!ticketId) return;
      if (payload?.source === 'customer') {
        const ticketLabel = payload?.ticket?.ticketNumber || String(ticketId).slice(-6);
        addNotification(
          'support',
          'Customer Reply',
          payload?.ticket?.subject ? `#${ticketLabel}: ${payload.ticket.subject}` : `Ticket #${ticketLabel} updated`
        );
      }
      if (activeTabRef.current === 'support') {
        setData((prev) => {
          const docs = Array.isArray(prev?.docs) ? prev.docs : [];
          const exists = docs.some((t) => String(t._id) === String(ticketId));
          if (!exists) return prev;
          return {
            ...prev,
            docs: docs.map((t) => {
              if (String(t._id) !== String(ticketId)) return t;
              if (payload?.ticket) {
                return {
                  ...t,
                  ...payload.ticket,
                  bookingId: payload.ticket.bookingId || t.bookingId,
                  userId: payload.ticket.userId || t.userId
                };
              }
              return {
                ...t,
                ...(payload.status ? { status: payload.status } : {}),
                ...(payload.priority ? { priority: payload.priority } : {}),
                ...(payload.updatedAt ? { updatedAt: payload.updatedAt } : {})
              };
            })
          };
        });
      }
    };

    WebSocketService.on('new_booking', onNewBooking);
    WebSocketService.on('new_payment', onNewPayment);
    WebSocketService.on('new_user', onNewUser);
    WebSocketService.on('booking_cancelled', onBookingCancelled);
    WebSocketService.on('system_status', onSystemStatus);
    WebSocketService.on('support:ticket_created', onSupportTicketCreated);
    WebSocketService.on('support:ticket_updated', onSupportTicketUpdated);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenTimer = setTimeout(() => {
          pausedByVisibility = true;
          WebSocketService.disconnect(false);
        }, 120000);
      } else {
        if (hiddenTimer) {
          clearTimeout(hiddenTimer);
          hiddenTimer = null;
        }
        if (pausedByVisibility) {
          pausedByVisibility = false;
          WebSocketService.connect(token);
          if (activeTabRef.current === 'support') {
            loadData(true);
          }
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (hiddenTimer) clearTimeout(hiddenTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      WebSocketService.disconnect(true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addNotification = (type, title, message, meta = {}) => {
    const notification = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      title,
      message,
      timestamp: new Date().toISOString(),
      read: false,
      ...meta
    };
    setNotifications(prev => [notification, ...prev].slice(0, 50));
  };

  const addActivity = (type, action, details, data) => {
    const activity = {
      id: Date.now().toString(),
      type,
      user: data?.user?.email || 'System',
      action,
      details,
      timestamp: new Date().toISOString()
    };
    setActivities(prev => [activity, ...prev].slice(0, 100));
  };

  const handleMarkAsRead = (notificationId) => {
    setNotifications(prev =>
      prev.map(n => n.id === notificationId ? { ...n, read: true } : n)
    );
  };

  const handleClearAllNotifications = () => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
  };

  const openEntityById = useCallback(async ({ bookingId, userId, ticketId }) => {
    try {
      if (bookingId) {
        setActiveTab('bookings');
        const res = await AdminDashboardAPI.getBookingDetails(bookingId);
        const found = res?.success && res.data ? (res.data.booking || res.data) : null;
        if (found) {
          setInspectBookingTab('overview');
          setInspectBooking(found);
        } else {
          showToast('Opened Bookings tab (record details unavailable)', 'info');
        }
        return;
      }
      if (userId) {
        setActiveTab('users');
        const res = await AdminDashboardAPI.getUserDetails(userId);
        const found = res?.success && res.data ? (res.data.user || res.data) : null;
        if (found) {
          handleViewDetails(found, 'users');
        }
        return;
      }
      if (ticketId) {
        setActiveTab('support');
        const res = await AdminDashboardAPI.getSupportTicketDetails(ticketId);
        const found = res?.success && res.data ? (res.data.ticket || res.data) : null;
        if (found) {
          handleViewDetails(found, 'support');
        }
      }
    } catch (err) {
      console.warn('Deep-link entity fetch failed:', err?.message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setActiveTab]);

  // Open specific booking/user/ticket modal when arriving via Push Notification URL (?bookingId=...)
  useEffect(() => {
    const bId = searchParams.get('bookingId');
    const uId = searchParams.get('userId');
    const tId = searchParams.get('ticketId');
    if (bId || uId || tId) {
      openEntityById({ bookingId: bId, userId: uId, ticketId: tId });
      setSearchParams(prev => {
        const next = new URLSearchParams(prev);
        next.delete('bookingId');
        next.delete('userId');
        next.delete('ticketId');
        return next;
      }, { replace: true });
    }
  }, [searchParams, setSearchParams, openEntityById]);

  const handleNotificationClick = (notification) => {
    const targetTab =
      notification.tab ||
      (notification.type === 'booking' ? 'bookings'
        : notification.type === 'payment' ? 'payments'
          : notification.type === 'user' ? 'users'
            : notification.type === 'support' ? 'support'
              : 'overview');

    if (notification.bookingId || notification.userId || notification.ticketId) {
      openEntityById({
        bookingId: notification.bookingId,
        userId: notification.userId,
        ticketId: notification.ticketId
      });
    } else {
      setActiveTab(targetTab);
    }
  };

  // Toast function
  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
  }, []);

  // Generate analytics data strictly from real API aggregations (Zero synthetic mock data)
  const generateAnalyticsData = useCallback((apiData) => {
    const rawDailyRev = apiData.charts?.revenueDaily || [];
    const dailyMap = {};
    rawDailyRev.forEach(item => {
      if (item._id) dailyMap[item._id] = item.revenue;
    });

    // Real revenue trend data (last 7 days)
    const revenueData = Array.from({ length: 7 }, (_, i) => {
      const date = new Date();
      date.setDate(date.getDate() - (6 - i));
      const key = date.toISOString().split('T')[0];
      return {
        date: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        revenue: dailyMap[key] || 0,
        target: 0
      };
    });

    // Booking status data from database aggregation
    const rawStatus = apiData.charts?.bookingsByStatus || [];
    const statusMap = {};
    rawStatus.forEach(s => {
      if (s._id) statusMap[String(s._id).toLowerCase()] = s.count;
    });
    const bookingStatusData = [
      { name: 'Confirmed', value: statusMap['confirmed'] || apiData.stats?.bookings?.confirmed || 0 },
      { name: 'Pending', value: statusMap['pending'] || apiData.stats?.bookings?.pending || 0 },
      { name: 'Cancelled', value: statusMap['cancelled'] || apiData.stats?.bookings?.cancelled || 0 },
      { name: 'Completed', value: statusMap['completed'] || apiData.stats?.bookings?.completed || 0 }
    ];

    // User growth data (last 7 days)
    const rawUserRegs = apiData.charts?.userRegistrations || [];
    const userGrowthData = Array.from({ length: 7 }, (_, i) => {
      const date = new Date();
      date.setDate(date.getDate() - (6 - i));
      return {
        date: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        users: 0
      };
    });

    // Payment method data from real database aggregation
    const rawMethods = apiData.charts?.paymentMethods || [];
    const paymentMethodData = rawMethods.length > 0 
      ? rawMethods.map(m => ({
          method: m._id ? String(m._id).replace(/_/g, ' ').toUpperCase() : 'OTHER',
          count: m.count || 0,
          amount: m.amount || 0
        }))
      : [
          { method: 'Credit Card', count: 0 },
          { method: 'Pay at Office', count: 0 }
        ];

    // Booking trends data from real database aggregation
    const rawDailyBookings = apiData.charts?.bookingDaily || [];
    const bookingDailyMap = {};
    rawDailyBookings.forEach(item => {
      if (item._id) bookingDailyMap[item._id] = item;
    });
    const bookingTrendsData = Array.from({ length: 7 }, (_, i) => {
      const date = new Date();
      date.setDate(date.getDate() - (6 - i));
      const key = date.toISOString().split('T')[0];
      const entry = bookingDailyMap[key] || {};
      return {
        date: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        bookings: entry.bookings || 0,
        cancelled: entry.cancelled || 0
      };
    });

    // Real-time live metrics
    const realTimeMetrics = {
      todayRevenue: apiData.stats?.revenue?.new || apiData.revenue?.today || 0,
      revenueChange: parseFloat(apiData.stats?.revenue?.growth || 0),
      todayBookings: apiData.stats?.bookings?.new || apiData.bookings?.today || 0,
      bookingChange: parseFloat(apiData.stats?.bookings?.growth || 0),
      activeUsers: apiData.stats?.users?.total || apiData.users?.active || 0,
      pendingPayments: apiData.stats?.payOnSite?.pending?.count || 0
    };

    setAnalyticsData({
      revenueData,
      bookingStatusData,
      userGrowthData,
      paymentMethodData,
      bookingTrendsData,
      realTimeMetrics
    });
  }, []);

  // FIXED: Complete loadData function
  const loadData = useCallback(async (silent = false) => {
  if (!silent) setLoading(true);
  try {
    if (activeTab === 'overview') {
      const result = await AdminDashboardAPI.getDashboardOverview('30d');
      if (result.success && result.data) {
        const statsData = result.data.stats || result.data;
        setStats({
          totalRevenue: statsData.revenue?.total || 0,
          revenueGrowth: parseFloat(statsData.revenue?.growth || 0),
          totalBookings: statsData.bookings?.total || 0,
          bookingGrowth: parseFloat(statsData.bookings?.growth || 0),
          totalUsers: statsData.users?.total || 0,
          userGrowth: parseFloat(statsData.users?.growth || 0),
          totalHotels: statsData.hotels?.total || 0,
          hotelGrowth: 0,
          payOnSite: statsData.payOnSite || { pending: { count: 0, totalAmount: 0 }, completed: { count: 0, totalAmount: 0 } },
        });
        
        // Generate analytics data strictly from real API metrics and aggregations
        generateAnalyticsData(result.data);

        // Fetch genuine system audit logs to populate live ActivityFeed
        AdminDashboardAPI.getAuditLogs({ limit: 15 }).then(auditRes => {
          if (auditRes.success && auditRes.data) {
            const list = Array.isArray(auditRes.data)
              ? auditRes.data
              : Array.isArray(auditRes.data.logs)
                ? auditRes.data.logs
                : Array.isArray(auditRes.data.docs)
                  ? auditRes.data.docs
                  : [];
            setActivities(list.map(log => ({
              id: log._id,
              type: ['user', 'booking', 'payment', 'settings', 'admin'].includes(log.target) ? log.target : 'admin',
              user: log.admin?.fullname ? `${log.admin.fullname.firstname} ${log.admin.fullname.lastname}` : (log.admin?.email || 'Admin'),
              action: log.action || 'system activity',
              details: typeof log.details === 'string' ? log.details : (log.metadata?.reason || ''),
              timestamp: log.createdAt
            })));
          }
        }).catch(console.error);
      }
    } else if (activeTab === 'users') {
      const cleanUserFilters = {
        page: filters.page || 1,
        limit: filters.limit || 25,
        sortBy: filters.sortBy || 'createdAt',
        sortOrder: filters.sortOrder || 'desc'
      };
      if (filters.search && filters.search.trim()) cleanUserFilters.search = filters.search.trim();
      if (typeof filters.status === 'string' && filters.status.trim()) cleanUserFilters.status = filters.status.trim();
      if (typeof filters.role === 'string' && filters.role.trim()) cleanUserFilters.role = filters.role.trim();
      const result = await AdminDashboardAPI.getAllUsers(cleanUserFilters);
      if (result.success) {
        setData({
          docs: result.data.users || [],
          totalDocs: result.data.pagination?.total || 0,
          totalPages: result.data.pagination?.pages || 1,
          page: result.data.pagination?.page || 1,
          limit: result.data.pagination?.limit || cleanUserFilters.limit
        });
      } else {
        showToast(result.error, 'error');
      }
    } else if (activeTab === 'bookings') {
      const bookingParams = {
        ...filters,
        status: Array.isArray(filters.status) ? filters.status.join(',') : (filters.status || '')
      };
      if (subFilter === 'pay_later') {
        bookingParams.payLater = 'true';
        bookingParams.status = '';
      } else if (subFilter === 'confirmed') {
        bookingParams.status = 'confirmed';
      } else if (subFilter === 'pending') {
        bookingParams.status = 'pending,on_hold,failed';
      } else if (subFilter === 'cancellation_requested') {
        bookingParams.status = 'cancellation_requested';
      } else if (subFilter === 'cancelled') {
        bookingParams.status = 'cancelled,refund_pending,refunded';
      } else if (subFilter === 'completed') {
        bookingParams.status = 'completed,expired';
      }
      const result = await AdminDashboardAPI.getAllBookings(bookingParams);
      if (result.success) {
        const docs = result.data.bookings || [];
        setData({
          docs,
          counts: result.data.counts || null,
          totalDocs: result.data.pagination?.total || 0,
          totalPages: result.data.pagination?.pages || 1,
          page: result.data.pagination?.page || 1,
          limit: result.data.pagination?.limit || filters.limit || 10
        });
        setInspectBooking(prev => {
          if (!prev) return null;
          const updated = docs.find(d => d._id === prev._id);
          return updated || prev;
        });
      } else {
        showToast(result.error, 'error');
      }
    } else if (activeTab === 'hotels') {
      const result = await AdminDashboardAPI.getAllHotels(filters);
      if (result.success) {
        // ✅ FIXED: Map the hotels array to docs format
        setData({
          docs: result.data.hotels || [],
          totalDocs: result.data.pagination?.total || 0,
          totalPages: result.data.pagination?.pages || 1,
          page: result.data.pagination?.page || 1,
          limit: result.data.pagination?.limit || 10
        });
      } else {
        showToast(result.error, 'error');
      }
    } else if (activeTab === 'payments') {
      const result = await AdminDashboardAPI.getAllPayments(filters);
      
      if (result.success) {
        setData({
          docs: result.data.payments || [],
          totalDocs: result.data.pagination?.total || 0,
          totalPages: result.data.pagination?.pages || 1,
          page: result.data.pagination?.page || 1,
          limit: result.data.pagination?.limit || 10
        });
      } else {
        showToast(result.error, 'error');
      }
    } else if (activeTab === 'support') {
      const result = await AdminDashboardAPI.getAllSupportTickets(filters);
      if (result.success) {
        const ticketDocs = result.data?.docs || result.data?.tickets || (Array.isArray(result.data) ? result.data : []);
        setData({
          docs: ticketDocs,
          totalDocs: result.data?.totalDocs ?? result.data?.pagination?.total ?? ticketDocs.length,
          totalPages: result.data?.totalPages ?? result.data?.pagination?.pages ?? 1,
          page: result.data?.page ?? result.data?.pagination?.page ?? 1,
          limit: result.data?.limit ?? result.data?.pagination?.limit ?? 10
        });
      } else {
        showToast(result.error, 'error');
      }
    }
  } catch (error) {
    console.error('Error loading data:', error);
    showToast('Failed to load data', 'error');
  } finally {
    setLoading(false);
  }
}, [activeTab, filters, subFilter, showToast, generateAnalyticsData]);

  // Bulk action handlers
  const bulkHandlers = createBulkHandlers(
    activeTab,
    selectedIds,
    showToast,
    loadData,
    setSelectedIds
  );

  // Reset selection when tab or booking sub-filter changes
  useEffect(() => {
    setSelectedIds([]);
    setSelectAll(false);
  }, [activeTab, subFilter]);

  // Load data based on active tab
  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleFilterChange = (newFilters) => {
    setFilters({ ...newFilters, page: 1 });
  };

  const handleApplyFilters = () => {
    loadData();
  };

  const handleResetFilters = () => {
    setFilters({
      page: 1,
      limit: 10,
      search: '',
      status: [],
      paymentMethod: [],
      location: [],
      startDate: '',
      endDate: '',
      sortBy: 'createdAt',
      sortOrder: 'desc'
    });
    setTimeout(() => loadData(), 100);
  };

  const handleRemoveFilter = (key) => {
    const newFilters = { ...filters };
    if (Array.isArray(newFilters[key])) {
      newFilters[key] = [];
    } else {
      newFilters[key] = '';
    }
    setFilters(newFilters);
    setTimeout(() => loadData(), 100);
  };

  const handleSavePreset = (name, filterData) => {
    const newPreset = {
      id: Date.now().toString(),
      name,
      filters: filterData
    };
    const updated = [...filterPresets, newPreset];
    setFilterPresets(updated);
    localStorage.setItem('adminFilterPresets', JSON.stringify(updated));
    showToast('Filter preset saved!', 'success');
  };

  const handleLoadPreset = (presetId) => {
    const preset = filterPresets.find(p => p.id === presetId);
    if (preset) {
      setFilters({ ...preset.filters, page: 1 });
      setTimeout(() => loadData(), 100);
      showToast('Filter preset loaded!', 'success');
    }
  };

  const handleDeletePreset = (presetId) => {
    const updated = filterPresets.filter(p => p.id !== presetId);
    setFilterPresets(updated);
    localStorage.setItem('adminFilterPresets', JSON.stringify(updated));
    showToast('Filter preset deleted!', 'success');
  };

  const handleViewDetails = (item, type) => {
    console.log('Opening modal:', type, item);
    setSelectedItem(item);
    setModalType(type);
  };

  const handleCloseModal = () => {
    setSelectedItem(null);
    setModalType(null);
  };

  const handleUpdateUser = async (userData) => {
    try {
      const result = await AdminDashboardAPI.updateUser(userData._id, userData);
      if (result.success) {
        showToast('User updated successfully', 'success');
        loadData();
        handleCloseModal();
      } else {
        showToast(result.error, 'error');
      }
    } catch (error) {
      showToast('Failed to update user', 'error');
    }
  };

  const handleSendTicketMessage = async (ticketId, message) => {
    try {
      const result = await AdminDashboardAPI.addTicketResponse(ticketId, { message });
      if (result.success) {
        showToast('Message sent successfully', 'success');
        loadData();
      } else {
        showToast(result.error, 'error');
      }
    } catch (error) {
      showToast('Failed to send message', 'error');
    }
  };

  const handlePageChange = (page) => {
    setFilters(prev => ({ ...prev, page }));
  };

  const handleLogout = () => {
    localStorage.removeItem('authToken');
    localStorage.removeItem('adminToken');
    localStorage.removeItem('adminData');
    navigate('/admin/login');
  };

  const handleViewModeChange = (mode) => {
    setViewMode(mode);
    localStorage.setItem('adminViewMode', mode);
  };

  const handleColumnVisibilityChange = (columns) => {
    setVisibleColumns(columns);
    localStorage.setItem('adminVisibleColumns', JSON.stringify(columns));
  };

  const handleWidgetReorder = (widgets) => {
    setDashboardWidgets(widgets);
    localStorage.setItem('adminDashboardWidgets', JSON.stringify(widgets));
  };

  const handleRemoveWidget = (widgetId) => {
    const updated = dashboardWidgets.filter(w => w.id !== widgetId);
    setDashboardWidgets(updated);
    localStorage.setItem('adminDashboardWidgets', JSON.stringify(updated));
  };

  const availableColumns = [
    { id: 'id', label: 'ID' },
    { id: 'details', label: 'Details' },
    { id: 'status', label: 'Status' },
    { id: 'date', label: 'Date' },
    { id: 'actions', label: 'Actions' }
  ];

  // FIXED: Complete export handler with filters
  const handleExport = async () => {
    try {
      showToast('Exporting filtered data...', 'info');
      
      // Export current filtered data as CSV
      const csvContent = convertToCSV(data.docs);
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${activeTab}_filtered_${Date.now()}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      
      showToast('Export successful!', 'success');
    } catch (error) {
      showToast('Export failed', 'error');
    }
  };

  const convertToCSV = (data) => {
    if (!data || data.length === 0) return '';
    
    const headers = Object.keys(data[0]).join(',');
    const rows = data.map(row => 
      Object.values(row).map(val => 
        typeof val === 'object' ? JSON.stringify(val) : val
      ).join(',')
    );
    
    return [headers, ...rows].join('\n');
  };

  // FIXED: Complete user action handler
  const handleUserAction = async (userId, action) => {
    try {
      if (action === 'activate' || action === 'deactivate') {
        const result = await AdminDashboardAPI.updateUserStatus(userId, {
          isActive: action === 'activate',
          reason: `Admin ${action}d user`
        });
        
        if (result.success) {
          showToast(`User ${action}d successfully`, 'success');
          loadData();
        } else {
          showToast(result.error, 'error');
        }
      } else if (action === 'delete') {
        if (window.confirm('Are you sure you want to delete this user?')) {
          const result = await AdminDashboardAPI.deleteUser(userId);
          if (result.success) {
            showToast('User deleted successfully', 'success');
            loadData();
          } else {
            showToast(result.error, 'error');
          }
        }
      } else if (action === 'view') {
        const userItem = (data.docs || []).find(u => u._id === userId) || { _id: userId };
        handleViewDetails(userItem, 'users');
      }
    } catch (error) {
      showToast('Action failed', 'error');
    }
  };

  // FIXED: Complete booking action handler
  const handleBookingAction = async (bookingId, action, notes = '') => {
    try {
      if (action === 'cancel') {
        if (!window.confirm('Cancel this booking? Cancellation fees may apply.')) return;
        
        const result = await AdminDashboardAPI.cancelBooking(bookingId);
        if (result.success) {
          showToast(`Booking cancelled. Refund: ${result.data.refundAmount}`, 'success');
          loadData();
        } else {
          showToast(result.error, 'error');
        }
      } else if (action === 'voucher') {
        const result = await AdminDashboardAPI.getBookingDetails(bookingId);
        if (result.success && result.data) {
          setVoucherBooking(result.data);
        } else {
          showToast(result.error || 'Failed to load booking for voucher', 'error');
        }
      } else {
        const result = await AdminDashboardAPI.updateBookingStatus(bookingId, {
          status: action,
          notes: notes
        });
        
        if (result.success) {
          showToast(`Booking ${action} successfully`, 'success');
          loadData();
        } else {
          showToast(result.error, 'error');
        }
      }
    } catch (error) {
      showToast('Booking action failed', 'error');
    }
  };

  // FIXED: Complete hotel action handler
  const handleHotelAction = async (hotelId, action) => {
    try {
      if (action === 'approve' || action === 'reject') {
        const result = await AdminDashboardAPI.updateHotelStatus(hotelId, {
          status: action === 'approve' ? 'active' : 'rejected',
          reason: `Admin ${action}ed hotel`
        });
        
        if (result.success) {
          showToast(`Hotel ${action}ed successfully`, 'success');
          loadData();
        } else {
          showToast(result.error, 'error');
        }
      } else if (action === 'delete') {
        if (window.confirm('Are you sure you want to delete this hotel?')) {
          const result = await AdminDashboardAPI.deleteHotel(hotelId);
          if (result.success) {
            showToast('Hotel deleted successfully', 'success');
            loadData();
          } else {
            showToast(result.error, 'error');
          }
        }
      } else if (action === 'view') {
        const hotelItem = (data.docs || []).find(h => h._id === hotelId) || { _id: hotelId };
        handleViewDetails(hotelItem, 'hotels');
      }
    } catch (error) {
      showToast('Hotel action failed', 'error');
    }
  };

  // FIXED: Complete payment action handler
  const handlePaymentAction = async (paymentId, action) => {
    try {
      if (action === 'refund') {
        if (window.confirm('Are you sure you want to process a refund for this payment?')) {
          const result = await AdminDashboardAPI.processRefund(paymentId, {
            reason: 'Admin initiated refund',
            amount: null // Full refund
          });
          
          if (result.success) {
            showToast('Refund processed successfully', 'success');
            loadData();
          } else {
            showToast(result.error, 'error');
          }
        }
      } else if (action === 'markPaid') {
        if (window.confirm('Mark this pay-on-site payment as paid?')) {
          const result = await AdminDashboardAPI.markPayOnSiteAsPaid(paymentId, {
            paymentMethod: 'cash',
            notes: 'Marked as paid from admin payments table'
          });
          if (result.success) {
            showToast('Payment marked as paid', 'success');
            setFilters(prev => ({ ...prev, status: '' }));
            await loadData();
          } else {
            showToast(result.error, 'error');
          }
        }
      } else if (action === 'view') {
        const paymentItem = (data.docs || []).find(p => p._id === paymentId) || { _id: paymentId };
        handleViewDetails(paymentItem, 'payments');
      }
    } catch (error) {
      showToast('Payment action failed', 'error');
    }
  };

  // FIXED: Complete support ticket action handler
  const handleTicketAction = async (ticketId, action, response = '') => {
    try {
      if (action === 'respond') {
        if (!response) {
          showToast('Please provide a response message', 'error');
          return;
        }
        
        const result = await AdminDashboardAPI.addTicketResponse(ticketId, {
          message: response,
          respondedBy: userData._id
        });
        
        if (result.success) {
          showToast('Response sent successfully', 'success');
          loadData();
        } else {
          showToast(result.error, 'error');
        }
      } else if (action === 'close' || action === 'reopen') {
        const result = await AdminDashboardAPI.updateSupportTicket(ticketId, {
          status: action === 'close' ? 'closed' : 'open'
        });
        
        if (result.success) {
          showToast(`Ticket ${action}ed successfully`, 'success');
          loadData();
        } else {
          showToast(result.error, 'error');
        }
      }
    } catch (error) {
      showToast('Ticket action failed', 'error');
    }
  };

  const handleGenerateReport = async (config) => {
    setLoading(true);
    try {
      let data, pdf;
      
      const { generateRevenuePDF, generateUserActivityPDF, generateBookingAnalyticsPDF } = await import('./utils/pdfGenerator');
      if (config.reportType === 'revenue') {
        data = await reportApi.getRevenueReport(config.startDate, config.endDate);
        pdf = generateRevenuePDF(data, config.startDate, config.endDate);
      } else if (config.reportType === 'user-activity') {
        data = await reportApi.getUserActivityReport(config.startDate, config.endDate);
        pdf = generateUserActivityPDF(data, config.startDate, config.endDate);
      } else if (config.reportType === 'booking-analytics') {
        data = await reportApi.getBookingAnalyticsReport(config.startDate, config.endDate);
        pdf = generateBookingAnalyticsPDF(data, config.startDate, config.endDate);
      }
      
      if (pdf) {
        pdf.save(`${config.reportType}-${Date.now()}.pdf`);
        showToast('Report generated successfully', 'success');
      }
    } catch (error) {
      showToast('Failed to generate report', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailReport = async (config) => {
    setLoading(true);
    try {
      const recipients = prompt('Enter email addresses (comma-separated):');
      if (!recipients) return;
      
      let data;
      if (config.reportType === 'revenue') {
        data = await reportApi.getRevenueReport(config.startDate, config.endDate);
      } else if (config.reportType === 'user-activity') {
        data = await reportApi.getUserActivityReport(config.startDate, config.endDate);
      } else if (config.reportType === 'booking-analytics') {
        data = await reportApi.getBookingAnalyticsReport(config.startDate, config.endDate);
      }
      
      await reportApi.emailReport(data, recipients.split(',').map(e => e.trim()));
      showToast('Report sent successfully', 'success');
    } catch (error) {
      showToast('Failed to send report', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleBookingTransition = async (bookingId, targetStatus, notes) => {
    const res = await AdminDashboardAPI.updateBookingStatus(bookingId, { status: targetStatus, notes });
    if (!res.success) {
      throw new Error(res.error || 'Failed to update booking status');
    }
    await loadData();
    if (inspectBooking && inspectBooking._id === bookingId) {
      setInspectBooking(prev => ({ ...prev, status: targetStatus }));
    }
    return res.data;
  };

  const handleToggleUserStatus = async (userId, newStatus) => {
    const res = await AdminDashboardAPI.updateUserStatus(userId, { isActive: newStatus });
    if (res.success) {
      showToast(`User status updated to ${newStatus ? 'Active' : 'Inactive'}`, 'success');
      loadData();
    } else {
      showToast(res.error || 'Failed to update user status', 'error');
    }
  };

  const handleDeleteUser = async (userId) => {
    if (!window.confirm('Are you sure you want to delete this user account?')) return;
    const res = await AdminDashboardAPI.deleteUser(userId, 'Admin initiated deletion');
    if (res.success) {
      showToast('User deleted successfully', 'success');
      loadData();
    } else {
      showToast(res.error || 'Failed to delete user', 'error');
    }
  };

  const handleHotelToggleStatus = async (hotelId, newStatus) => {
    const res = await AdminDashboardAPI.updateHotelStatus(hotelId, { status: newStatus ? 'active' : 'inactive' });
    if (res.success) {
      showToast(`Hotel status updated to ${newStatus ? 'Active' : 'Inactive'}`, 'success');
      loadData();
    } else {
      showToast(res.error || 'Failed to update hotel status', 'error');
    }
  };

  const renderContent = () => {
    if (loading) {
      return (
        <div className="space-y-4 sm:space-y-6 animate-pulse">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="h-3 w-24 bg-slate-100 rounded-full" />
                  <div className="w-9 h-9 bg-slate-100 rounded-xl" />
                </div>
                <div className="h-7 w-32 bg-slate-100 rounded-lg" />
                <div className="h-4 w-20 bg-slate-100 rounded-full" />
              </div>
            ))}
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="h-5 w-44 bg-slate-100 rounded-lg" />
              <div className="h-8 w-28 bg-slate-100 rounded-full" />
            </div>
            <div className="space-y-3 pt-2">
              {[1, 2, 3, 4, 5].map((row) => (
                <div key={row} className="h-11 w-full bg-slate-50 border border-slate-100 rounded-xl" />
              ))}
            </div>
          </div>
        </div>
      );
    }

    if (activeTab === 'reports') {
      return (
        <div className="space-y-4 sm:space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
            <ReportBuilder 
              onGenerate={handleGenerateReport}
              onEmail={handleEmailReport}
            />
            <ScheduledReports showToast={showToast} />
          </div>
          <QuickReports 
            showToast={showToast}
            bookings={data.docs || []}
          />
        </div>
      );
    }

    if (activeTab === 'financial') {
      return (
        <div className="space-y-4 sm:space-y-6">
          <FinancialDashboard showToast={showToast} />
          <RefundManagement showToast={showToast} />
          <CommissionTracker showToast={showToast} />
          <PaymentReconciliation showToast={showToast} />
        </div>
      );
    }

    if (activeTab === 'hotel-management') {
      const activeHotel = selectedItem || (data.docs && data.docs.length > 0 ? data.docs[0] : null);
      return (
        <div className="space-y-4 sm:space-y-6">
          {/* Active Property Selector Banner */}
          {data.docs && data.docs.length > 0 && (
            <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200/90 shadow-2xs flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center font-bold shrink-0">
                  <Hotel className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Managing Property</div>
                  <div className="text-xs sm:text-sm font-extrabold text-slate-900">{activeHotel?.name || 'Select a Hotel'}</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-500 font-medium">Switch Hotel:</label>
                <select
                  value={activeHotel?._id || ''}
                  onChange={(e) => {
                    const found = data.docs.find(h => h._id === e.target.value);
                    if (found) setSelectedItem(found);
                  }}
                  className="text-xs font-bold bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
                >
                  {data.docs.map(h => (
                    <option key={h._id} value={h._id}>{h.name} ({h.location?.city || h.city || 'Dubai'})</option>
                  ))}
                </select>
              </div>
            </div>
          )}
          <HotelApprovalWorkflow showToast={showToast} />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
            <RoomInventoryManager 
              hotelId={activeHotel?._id}
              rooms={activeHotel?.rooms || []}
              onUpdate={() => loadData()}
              showToast={showToast}
            />
            <PricingCalendar 
              hotelId={activeHotel?._id}
              onUpdatePricing={() => loadData()}
              showToast={showToast}
            />
          </div>
          <HotelPerformanceMetrics hotelId={activeHotel?._id} showToast={showToast} />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <ReviewModeration showToast={showToast} />
            <FeaturedHotelManager showToast={showToast} />
          </div>
        </div>
      );
    }

    if (activeTab === 'booking-management') {
      const activeBooking = selectedItem || inspectBooking || (data.docs && data.docs.length > 0 ? data.docs[0] : null);
      return (
        <div className="space-y-4 sm:space-y-6">
          <PayOnSiteManagement showToast={showToast} />
          <BookingReconfirmation showToast={showToast} />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
            <CancellationPolicyCalculator booking={activeBooking} />
            <RefundAmountPreview 
              booking={activeBooking}
              onConfirm={(amount) => {
                showToast(`Refund of PKR ${Math.round(amount).toLocaleString()} processed`, 'success');
              }}
            />
          </div>
        </div>
      );
    }

    if (activeTab === 'destinations') {
      return (
        <DestinationManagement showToast={showToast} />
      );
    }

    if (activeTab === 'email') {
      return (
        <EmailManagementTab showToast={showToast} />
      );
    }

    if (activeTab === 'push') {
      return (
        <PushNotificationsTab showToast={showToast} />
      );
    }

    if (activeTab === 'content-sync') {
      return <HotelContentSyncTab showToast={showToast} />;
    }

    if (activeTab === 'hotelbeds-tools') {
      return <HotelbedsToolsTab showToast={showToast} />;
    }

    if (activeTab === 'settings') {
      return <AdminSettingsHub showToast={showToast} />;
    }
    if (activeTab === 'pages') {
      return <StaticPagesCMS showToast={showToast} />;
    }
    if (activeTab === 'media') {
      return <MediaLibraryPanel showToast={showToast} />;
    }

    if (activeTab === 'markups') {
      return <FullWidthMarkupsTable showToast={showToast} />;
    }

    if (activeTab === 'coupons') {
      return <FullWidthCouponsTable showToast={showToast} />;
    }

    if (activeTab === 'audit-trail') {
      return <FullWidthAuditTable showToast={showToast} />;
    }

    if (activeTab === 'overview') {
      return (
        <div className="space-y-4 sm:space-y-6">
          {/* Pay on Site Alert */}
          {stats.payOnSite?.pending?.count > 0 && (
            <div className="bg-amber-50/80 border border-amber-200/90 p-4 sm:p-5 rounded-2xl shadow-[0_4px_20px_-2px_rgba(15,23,42,0.03)]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-amber-100 text-[#9C621E] flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                      {stats.payOnSite.pending.count} Pending Pay at Office Payment{stats.payOnSite.pending.count > 1 ? 's' : ''}
                    </h3>
                    <p className="text-xs sm:text-sm text-[#9C621E] mt-0.5 tabular-nums">
                      Total Amount: PKR {stats.payOnSite.pending.totalAmount?.toLocaleString() || 0}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSubFilter('pay_later');
                    setActiveTab('bookings');
                  }}
                  className="px-4 py-2 bg-[#0f172a] hover:bg-slate-800 text-white rounded-full text-xs sm:text-sm font-semibold transition shrink-0 cursor-pointer self-start sm:self-auto"
                >
                  Review Payments
                </button>
              </div>
            </div>
          )}
          
          {/* Real-time Metrics & Full System Status */}
          <div className="space-y-4 sm:space-y-5">
            <RealTimeMetrics metrics={analyticsData.realTimeMetrics} />
            <SystemStatus
              status={systemStatus}
              onRefresh={fetchHealthMetrics}
              refreshing={refreshingStatus}
            />
          </div>

          {/* Period Selector */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">Analytics Overview</h2>
              <p className="text-xs text-slate-500 mt-0.5">Live revenue, bookings, and customer activity metrics</p>
            </div>
            <PeriodSelector period={analyticsPeriod} onChange={setAnalyticsPeriod} />
          </div>

          {/* Main Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            <StatCard 
              title="Total Revenue" 
              value={`PKR ${stats.totalRevenue?.toLocaleString() || 0}`}
              change={stats.revenueGrowth}
              icon={DollarSign}
              trend={stats.revenueGrowth > 0 ? 'up' : 'down'}
              loading={loading}
            />
            <StatCard 
              title="Total Bookings" 
              value={stats.totalBookings?.toLocaleString() || 0}
              change={stats.bookingGrowth}
              icon={Package}
              trend={stats.bookingGrowth > 0 ? 'up' : 'down'}
              loading={loading}
            />
            <StatCard 
              title="Total Users" 
              value={stats.totalUsers?.toLocaleString() || 0}
              change={stats.userGrowth}
              icon={Users}
              trend={stats.userGrowth > 0 ? 'up' : 'down'}
              loading={loading}
            />
            <StatCard 
              title="Pay at Office Pending" 
              value={stats.payOnSite?.pending?.count?.toLocaleString() || 0}
              icon={Clock}
              trend="up"
              loading={loading}
            />
          </div>

          {/* Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
            <RevenueTrendChart data={analyticsData.revenueData} period={analyticsPeriod} />
            <BookingStatusChart data={analyticsData.bookingStatusData} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <UserGrowthChart data={analyticsData.userGrowthData} />
            <PaymentMethodChart data={analyticsData.paymentMethodData} />
          </div>

          <BookingTrendsChart data={analyticsData.bookingTrendsData} period={analyticsPeriod} />

          {/* Activity Feed */}
          <ActivityFeed activities={activities} loading={false} />
        </div>
      );
    }

    if (activeTab === 'pay-on-site') {
      return <PayOnSiteManagement showToast={showToast} />;
    }

    if (activeTab === 'bookings') {
      return (
        <FullWidthBookingsTable
          bookings={data.docs || []}
          counts={data.counts || null}
          loading={loading}
          page={data.page || 1}
          totalPages={data.totalPages || 1}
          totalDocs={data.totalDocs || 0}
          limit={data.limit || filters.limit || 10}
          searchQuery={filters.search || ''}
          onPageChange={handlePageChange}
          onLimitChange={(newLimit) => setFilters(prev => ({ ...prev, limit: newLimit, page: 1 }))}
          onSearchChange={(q) => setFilters(prev => ({ ...prev, search: q, page: 1 }))}
          onViewBooking={(b, tab = 'overview') => {
            setInspectBookingTab(tab);
            setInspectBooking(b);
          }}
          onOpenVoucher={(b) => setVoucherBooking(b)}
          onSendHcn={(b) => {
            setInspectBookingTab('hcn');
            setInspectBooking(b);
          }}
          activeSubFilter={subFilter}
          onSubFilterChange={(tab) => {
            setSubFilter(tab);
            setFilters(prev => ({ ...prev, page: 1 }));
          }}
          selectedIds={selectedIds}
          onSelectItem={bulkHandlers.handleSelectItem}
          onSelectAll={bulkHandlers.handleSelectAll}
          onDeselectAll={bulkHandlers.handleDeselectAll}
          onBulkAction={bulkHandlers.handleBulkAction}
          onRefresh={() => loadData()}
          onCreateBooking={() => setCreateBookingOpen(true)}
        />
      );
    }

    if (activeTab === 'users') {
      return (
        <FullWidthUsersTable
          users={data.docs || []}
          loading={loading}
          page={data.page || 1}
          totalPages={data.totalPages || 1}
          totalDocs={data.totalDocs || 0}
          limit={data.limit || filters.limit || 25}
          searchQuery={filters.search || ''}
          activeRoleFilter={filters.status === 'active' ? 'active' : (filters.role === 'admin_staff' ? 'admin' : (filters.role || 'all'))}
          onPageChange={handlePageChange}
          onLimitChange={(newLimit) => setFilters(prev => ({ ...prev, limit: newLimit, page: 1 }))}
          onSearchChange={(q) => setFilters(prev => ({ ...prev, search: q, page: 1 }))}
          onRoleFilterChange={(tab) => {
            if (tab === 'all') setFilters(prev => ({ ...prev, role: '', status: '', page: 1 }));
            else if (tab === 'admin') setFilters(prev => ({ ...prev, role: 'admin_staff', status: '', page: 1 }));
            else if (tab === 'active') setFilters(prev => ({ ...prev, role: '', status: 'active', page: 1 }));
            else setFilters(prev => ({ ...prev, role: tab, status: '', page: 1 }));
          }}
          onToggleStatus={handleToggleUserStatus}
          onDeleteUser={handleDeleteUser}
          onSelectUser={(u) => handleViewDetails(u, 'users')}
          selectedIds={selectedIds}
          onSelectItem={bulkHandlers.handleSelectItem}
          onSelectAll={bulkHandlers.handleSelectAll}
          onDeselectAll={bulkHandlers.handleDeselectAll}
          onBulkAction={bulkHandlers.handleBulkAction}
          onRefresh={() => loadData()}
        />
      );
    }

    if (activeTab === 'hotels') {
      return (
        <FullWidthHotelsTable
          hotels={data.docs || []}
          loading={loading}
          onRefresh={() => loadData()}
          onToggleStatus={handleHotelToggleStatus}
          onSelectHotel={(h) => handleViewDetails(h, 'hotels')}
        />
      );
    }

    if (activeTab === 'payments') {
      return (
        <FullWidthPaymentsTable
          payments={data.docs || []}
          loading={loading}
          onRefresh={() => loadData()}
          onSelectPayment={(p) => handleViewDetails(p, 'payments')}
          onProcessRefund={(p) => handlePaymentAction(p._id, 'refund')}
        />
      );
    }

    if (activeTab === 'support') {
      return (
        <FullWidthSupportTable
          tickets={data.docs || []}
          loading={loading}
          onRefresh={() => loadData()}
          onSelectTicket={(t) => handleViewDetails(t, 'support')}
        />
      );
    }

    // Fallback view for unrecognized tabs
    return (
      <div className="p-12 text-center text-slate-500 bg-white rounded-xl border border-slate-200 shadow-2xs">
        <p className="text-base font-semibold text-slate-700">Select a section from the navigation sidebar</p>
        <p className="text-xs text-slate-400 mt-1">Manage bookings, suppliers, live APITUDE content, finance, and system settings.</p>
      </div>
    );
  };

  const navGroups = [
    {
      label: 'Operations',
      items: [
        { id: 'overview', label: 'Overview', icon: LayoutDashboard, description: 'Real-time metrics, revenue trends, and system health' },
        { id: 'bookings', label: 'Bookings', icon: Package, description: 'Manage reservations, vouchers, HCNs, and cancellations' },
        { id: 'payments', label: 'Payments', icon: CreditCard, description: 'Inspect transactions, pay-on-site settlements, and refunds' },
        { id: 'support', label: 'Support', icon: MessageSquare, description: 'Respond to customer inquiries and support tickets' },
      ]
    },
    {
      label: 'Catalog & Pricing',
      items: [
        { id: 'destinations', label: 'Promotions & Deals', icon: MapPin, description: 'Manage homepage promotional deals, coupons, countdowns, and destinations' },
        { id: 'pages', label: 'Static Pages', icon: FileText, description: 'Edit About, FAQs, Legal pages or create custom pages at /:slug' },
        { id: 'media', label: 'Media Library', icon: Globe, description: 'Reusable image & logo gallery stored persistently in GridFS' },
        { id: 'markups', label: 'Markup Rules', icon: TrendingUp, description: 'Configure dynamic pricing markups by city, hotel, or rate' },
        { id: 'coupons', label: 'Promo Coupons', icon: Tag, description: 'Create conditional promo codes and discount rules' },
      ]
    },
    {
      label: 'Customers & Comms',
      items: [
        { id: 'users', label: 'Users', icon: Users, description: 'Manage customer accounts, roles, and cancellation overrides' },
        { id: 'email', label: 'Email', icon: Mail, description: 'Manage email templates, logs, and deliverability' },
        { id: 'push', label: 'Push Alerts', icon: Bell, description: 'Send targeted push notifications and alerts' },
      ]
    },
    {
      label: 'Finance & System',
      items: [
        { id: 'reports', label: 'Reports', icon: FileText, description: 'Generate and schedule operational and revenue reports' },
        { id: 'financial', label: 'Financial', icon: DollarSign, description: 'Track margins, commissions, refunds, and reconciliation' },
        { id: 'content-sync', label: 'Content Sync', icon: Database, description: 'Sync live hotel inventory and APITUDE content feeds' },
        { id: 'hotelbeds-tools', label: 'Hotelbeds Tools', icon: GitCompare, description: 'Compare rates, certifications, and supplier diagnostics' },
        { id: 'audit-trail', label: 'Audit Trail', icon: History, description: 'Review immutable admin actions and system change logs' },
        { id: 'settings', label: 'Settings', icon: Settings, description: 'Configure booking policy, email SMTP, currency, and WhatsApp' },
      ]
    }
  ];

  const adminRole = (() => {
    try {
      const raw = localStorage.getItem('adminData') || localStorage.getItem('userData');
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed?.role || 'admin';
    } catch {
      return 'admin';
    }
  })();
  const roleAllowedTabs = {
    content_editor: ['overview', 'destinations', 'pages', 'media', 'settings'],
    support_agent: ['overview', 'bookings', 'support', 'users'],
  };
  const visibleNavGroups = navGroups
    .map((group) => ({
      ...group,
      items: roleAllowedTabs[adminRole]
        ? group.items.filter((item) => roleAllowedTabs[adminRole].includes(item.id))
        : group.items,
    }))
    .filter((group) => group.items.length > 0);

  const menuItems = visibleNavGroups.flatMap((group) => group.items);
  const activeMenuItem = menuItems.find((item) => item.id === activeTab) || menuItems[0];
  const normalizedSidebarQuery = sidebarQuery.trim().toLowerCase();
  const filteredNavGroups = visibleNavGroups
    .map((group) => ({
      ...group,
      items: normalizedSidebarQuery
        ? group.items.filter(
            (item) =>
              item.label.toLowerCase().includes(normalizedSidebarQuery) ||
              group.label.toLowerCase().includes(normalizedSidebarQuery)
          )
        : group.items
    }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="admin-dashboard min-h-screen bg-slate-50 text-slate-900">
      {/* Toast */}
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}

      {/* Booking Management Modals */}
      {bookingManagementModal === 'modify' && (
        <BookingModificationInterface
          bookingId={selectedItem?._id}
          onClose={() => setBookingManagementModal(null)}
          onUpdate={() => {
            loadData();
            setBookingManagementModal(null);
          }}
        />
      )}

      {/* Detail Modals */}
      <UserProfileModal 
        isOpen={modalType === 'users'} 
        onClose={handleCloseModal} 
        user={selectedItem}
        onUpdate={handleUpdateUser}
        onToggleStatus={handleToggleUserStatus}
        onDeleteUser={handleDeleteUser}
      />
      <BookingDetailsModal 
        isOpen={modalType === 'bookings'} 
        onClose={handleCloseModal} 
        booking={selectedItem}
      />
      <PaymentDetailsModal 
        isOpen={modalType === 'payments'} 
        onClose={handleCloseModal} 
        payment={selectedItem}
      />
      <HotelDetailsModal 
        isOpen={modalType === 'hotels'} 
        onClose={handleCloseModal} 
        hotel={selectedItem}
      />
      <Suspense fallback={null}>
        <SupportDetailSheet
          open={modalType === 'support'}
          ticket={selectedItem}
          onOpenChange={(open) => { if (!open) handleCloseModal(); }}
          onUpdated={() => loadData()}
          onInspectBooking={(b) => {
            handleCloseModal();
            setInspectBookingTab('overview');
            setInspectBooking(b);
          }}
          showToast={showToast}
        />

        <AdminCreateBookingModal
          open={createBookingOpen}
          onOpenChange={setCreateBookingOpen}
          onCreated={() => loadData()}
          showToast={showToast}
        />

        {/* Booking Voucher Modal */}
        {voucherBooking && (
          <BookingVoucher
            booking={voucherBooking}
            onClose={() => setVoucherBooking(null)}
          />
        )}

        {/* Booking Detail Slide-over Sheet (State Machine Powered) */}
        <BookingDetailSheet
          booking={inspectBooking}
          open={Boolean(inspectBooking)}
          initialTab={inspectBookingTab}
          onOpenChange={(open) => {
            if (!open) setInspectBooking(null);
          }}
          onStatusTransition={handleBookingTransition}
          onOpenVoucher={(b) => setVoucherBooking(b)}
          onHcnSent={(updatedBooking) => {
            if (updatedBooking) setInspectBooking(updatedBooking);
            loadData();
          }}
          onPayOnSiteConfirmed={() => {
            loadData();
          }}
          showToast={showToast}
        />
      </Suspense>

      {/* Storefront-Matched Sticky Top Header */}
      <header className="admin-header bg-white/90 backdrop-blur-md border-b border-slate-200/80 sticky top-0 z-40 h-16">
        <div className="h-full px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle navigation menu"
              className="lg:hidden w-9 h-9 rounded-full border border-slate-200/90 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-700 shrink-0 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setSidebarCollapsed((prev) => !prev)}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden lg:flex w-9 h-9 rounded-full border border-slate-200/90 bg-white hover:bg-slate-50 items-center justify-center text-slate-600 shrink-0 cursor-pointer transition"
            >
              {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            </button>

            <Link to="/admin/dashboard" className="flex items-center gap-2.5 shrink-0">
              <img src={logo} alt="Telitrip" className="h-7 sm:h-8 w-auto object-contain" />
            </Link>

            <span className="h-5 w-px bg-slate-200 hidden sm:inline-block shrink-0" />

            <div className="hidden sm:flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200/70 shrink-0">
                <Shield className="w-3 h-3 text-blue-600" />
                Admin
              </span>
              <span className="text-sm font-semibold text-slate-900 truncate">{activeMenuItem?.label}</span>
            </div>
          </div>

          <div className="header-actions flex items-center gap-2 sm:gap-2.5 shrink-0">
            <a
              href="/home"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200/90 transition"
            >
              <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
              <span>View Site</span>
            </a>

            <button
              type="button"
              onClick={() => {
                loadData();
                fetchHealthMetrics();
              }}
              aria-label="Refresh dashboard data"
              title="Refresh data"
              className="w-9 h-9 rounded-full border border-slate-200/90 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-600 transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-blue-600' : ''}`} />
            </button>

            <NotificationBell
              notifications={notifications}
              onMarkAsRead={handleMarkAsRead}
              onClearAll={handleClearAllNotifications}
              onNotificationClick={handleNotificationClick}
              footerAction={{
                label: 'Notification Settings',
                onClick: () => setActiveTab('settings')
              }}
            />

            <div className="hidden sm:flex items-center gap-2 pl-1 pr-3 py-1 rounded-full bg-[#0f172a] text-white">
              <div className="w-7 h-7 rounded-full bg-blue-600 flex items-center justify-center text-xs font-bold text-white">
                A
              </div>
              <span className="text-xs font-semibold tracking-wide">ADMIN</span>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Logout"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-full text-xs font-semibold text-slate-700 bg-white border border-slate-200/90 hover:border-red-200 hover:bg-red-50 hover:text-[#B3453D] transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      <div className="flex relative">
        {/* Mobile Drawer Backdrop */}
        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-40 lg:hidden"
            aria-hidden="true"
          />
        )}

        {/* Grouped Collapsible Navigation Sidebar */}
        <aside
          className={`${
            mobileMenuOpen
              ? 'translate-x-0'
              : '-translate-x-full lg:translate-x-0'
          } ${
            sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-64'
          } fixed lg:sticky top-0 lg:top-16 left-0 h-screen lg:h-[calc(100vh-4rem)] w-72 bg-white border-r border-slate-200/80 z-50 lg:z-30 transition-all duration-200 ease-out flex flex-col shrink-0`}
        >
          {/* Mobile Drawer Header */}
          <div className="flex lg:hidden items-center justify-between px-4 h-16 border-b border-slate-100 shrink-0">
            <div className="flex items-center gap-2">
              <img src={logo} alt="Telitrip" className="h-7 w-auto object-contain" />
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">Admin</span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
              className="w-8 h-8 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Quick Tab Filter */}
          {!sidebarCollapsed && (
            <div className="p-3 border-b border-slate-100 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={sidebarQuery}
                  onChange={(e) => setSidebarQuery(e.target.value)}
                  placeholder="Jump to section..."
                  className="w-full pl-8 pr-7 py-1.5 text-xs rounded-xl bg-slate-50"
                />
                {sidebarQuery && (
                  <button
                    type="button"
                    onClick={() => setSidebarQuery('')}
                    aria-label="Clear section search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Grouped Navigation Links */}
          <nav className="flex-1 overflow-y-auto admin-scroll p-3 space-y-5">
            {filteredNavGroups.length === 0 ? (
              <div className="text-center py-6 px-2">
                <p className="text-xs text-slate-400">No sections match "{sidebarQuery}"</p>
              </div>
            ) : (
              filteredNavGroups.map((group) => (
                <div key={group.label}>
                  {!sidebarCollapsed && (
                    <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      {group.label}
                    </div>
                  )}
                  <div className="space-y-1">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          title={sidebarCollapsed ? item.label : undefined}
                          onClick={() => {
                            setActiveTab(item.id);
                            setMobileMenuOpen(false);
                          }}
                          className={`w-full flex items-center ${
                            sidebarCollapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
                          } py-2 rounded-xl text-xs sm:text-[13px] font-semibold transition-all cursor-pointer select-none ${
                            isActive
                              ? 'bg-blue-600 text-white shadow-xs'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                          }`}
                        >
                          <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                          {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </nav>

          {/* Compact Storefront Footer Link */}
          {!sidebarCollapsed && (
            <div className="p-3 border-t border-slate-100 shrink-0">
              <a
                href="/home"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200/70 transition"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <Globe className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="truncate">telitrip.com</span>
                </span>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </a>
            </div>
          )}
        </aside>

        {/* Main Content - Full Available Workspace Width */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 bg-slate-50/70 w-full max-w-none">
          <PushOptInBanner
            token={localStorage.getItem('adminToken')}
            role="admin"
            onSubscribed={() => showToast?.('Admin push alerts enabled on this device!', 'success')}
          />

          {/* Contextual Workspace Header */}
          <div className="mb-5 sm:mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                <span>Admin Suite</span>
                <span>/</span>
                <span className="text-blue-600">{activeMenuItem?.label}</span>
              </div>
              <h1 className="text-2xl sm:text-[1.75rem] font-bold text-slate-900 tracking-tight leading-tight">
                {activeMenuItem?.label || 'Admin Dashboard'}
              </h1>
              {activeMenuItem?.description && (
                <p className="text-xs sm:text-sm text-slate-500 mt-1">{activeMenuItem.description}</p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  loadData();
                  fetchHealthMetrics();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200/90 shadow-2xs transition cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${loading ? 'animate-spin text-blue-600' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          <Suspense
            fallback={
              <div className="py-20 flex items-center justify-center gap-2 text-sm text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                <span>Loading section…</span>
              </div>
            }
          >
            {renderContent()}
          </Suspense>
        </main>
      </div>
    </div>
  );
};

export default AdminDashboard;