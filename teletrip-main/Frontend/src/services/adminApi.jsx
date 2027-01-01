// src/services/adminApi.jsx
// FIXED: Updated to use /api/admin instead of /api/v1/admin

import axios from 'axios';
import { getApiBaseUrl, attachSiteAccessInterceptor } from '../utils/apiConfig';

const API_BASE_URL = getApiBaseUrl();

// Create axios instance
const adminApi = attachSiteAccessInterceptor(axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  withCredentials: true,
}));

// Request interceptor
adminApi.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('adminToken');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    console.log('📤 Admin API Request:', (config.method || 'GET').toUpperCase(), config.url);
    return config;
  },
  (error) => {
    console.error('❌ Request Error:', error);
    return Promise.reject(error);
  }
);

// Response interceptor
adminApi.interceptors.response.use(
  (response) => {
    console.log('✅ Admin API Response:', response.config.url, response.status);
    return response;
  },
  (error) => {
    console.error('❌ Response Error:', error.response?.status, error.config?.url);
    if (error.response?.status === 401) {
      localStorage.removeItem('adminToken');
      localStorage.removeItem('adminData');
      window.location.href = '/admin/login';
    }
    return Promise.reject(error);
  }
);

// ========== ADMIN DASHBOARD API ==========
export const AdminDashboardAPI = {

  // ========== DASHBOARD OVERVIEW ==========
  getDashboardOverview: async (period = '30d') => {
    try {
      const response = await adminApi.get(`/api/admin/dashboard?period=${period}`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to load dashboard'
      };
    }
  },

  // ========== USER MANAGEMENT ==========
  getAllUsers: async (filters = {}) => {
    try {
      const params = new URLSearchParams(filters).toString();
      const response = await adminApi.get(`/api/admin/users?${params}`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to load users'
      };
    }
  },

  getUserDetails: async (userId) => {
    try {
      const response = await adminApi.get(`/api/admin/users/${userId}`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to load user details'
      };
    }
  },

  updateUserStatus: async (userId, statusData) => {
    try {
      const response = await adminApi.put(`/api/admin/users/${userId}/status`, statusData);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to update user status'
      };
    }
  },

  updateUser: async (userId, userData) => {
    try {
      const response = await adminApi.put(`/api/admin/users/${userId}`, userData);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to update user'
      };
    }
  },

  deleteUser: async (userId, reason) => {
    try {
      const response = await adminApi.delete(`/api/admin/users/${userId}`, {
        data: { reason }
      });
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to delete user'
      };
    }
  },

  // ========== BOOKING MANAGEMENT ==========
  getAllBookings: async (filters = {}) => {
    try {
      const params = new URLSearchParams(filters).toString();
      const response = await adminApi.get(`/api/admin/bookings?${params}`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to load bookings'
      };
    }
  },

  getBookingDetails: async (bookingId) => {
    try {
      const response = await adminApi.get(`/api/admin/bookings/${bookingId}`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to load booking details'
      };
    }
  },

  updateBookingStatus: async (bookingId, statusData) => {
    try {
      const response = await adminApi.put(`/api/admin/bookings/${bookingId}/status`, statusData);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to update booking status'
      };
    }
  },

  cancelBooking: async (bookingId) => {
    try {
      const response = await adminApi.put(`/api/admin/bookings/${bookingId}/cancel`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to cancel booking'
      };
    }
  },

  simulateBookingCancellation: async (bookingReference) => {
    try {
      const response = await adminApi.delete(`/api/hotels/bookings/${bookingReference}?cancellationFlag=SIMULATION`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return { 
        success: false, 
        error: error.response?.data?.details || error.response?.data?.error || error.message || 'Failed to simulate cancellation with Bedsonline' 
      };
    }
  },

  updateBookingCancellationOverride: async (bookingId, payload) => {
    try {
      const response = await adminApi.put(`/api/admin/bookings/${bookingId}/cancellation-override`, payload);
      return { success: true, data: response.data.data, message: response.data.message };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || error.response?.data?.error || 'Failed to update cancellation override'
      };
    }
  },

  getApitudeStatus: async () => {
    try {
      const response = await adminApi.get('/api/hotels/apitude-status');
      return { success: true, data: response.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.error || error.message || 'Failed to check Bedsonline APITUDE status'
      };
    }
  },

  generateVoucher: async (bookingId) => {
    try {
      const response = await adminApi.get(`/api/admin/bookings/${bookingId}/voucher`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to generate voucher'
      };
    }
  },

  sendBookingHcnEmail: async (bookingId, { hcn, customMessage, recipientEmail }) => {
    try {
      const response = await adminApi.post(`/api/admin/bookings/${bookingId}/send-hcn`, {
        hcn,
        customMessage,
        recipientEmail
      });
      return { success: true, data: response.data.data, message: response.data.message };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || error.response?.data?.error || 'Failed to send HCN email'
      };
    }
  },

  // ========== HOTEL MANAGEMENT ==========
  getAllHotels: async (filters = {}) => {
    try {
      const params = new URLSearchParams(filters).toString();
      const response = await adminApi.get(`/api/admin/hotels?${params}`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to load hotels'
      };
    }
  },

  getHotelDetails: async (hotelId) => {
    try {
      const response = await adminApi.get(`/api/admin/hotels/${hotelId}`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to load hotel details'
      };
    }
  },

  createHotel: async (hotelData) => {
    try {
      const response = await adminApi.post(`/api/admin/hotels`, hotelData);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to create hotel'
      };
    }
  },

  updateHotel: async (hotelId, hotelData) => {
    try {
      const response = await adminApi.put(`/api/admin/hotels/${hotelId}`, hotelData);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to update hotel'
      };
    }
  },

  updateHotelStatus: async (hotelId, statusData) => {
    try {
      const response = await adminApi.put(`/api/admin/hotels/${hotelId}/status`, statusData);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to update hotel status'
      };
    }
  },

  // ========== PAYMENT MANAGEMENT ==========
  getAllPayments: async (filters = {}) => {
    try {
      const params = new URLSearchParams(filters).toString();
      const response = await adminApi.get(`/api/admin/payments?${params}`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to load payments'
      };
    }
  },

  getPaymentDetails: async (paymentId) => {
    try {
      const response = await adminApi.get(`/api/admin/payments/${paymentId}`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to load payment details'
      };
    }
  },

  processRefund: async (paymentId, refundData) => {
    try {
      const response = await adminApi.post(`/api/admin/payments/${paymentId}/refund`, refundData);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to process refund'
      };
    }
  },

  getPayOnSiteBookings: async (filters = {}) => {
    try {
      const cleanFilters = { ...filters };
      delete cleanFilters.status;
      const filteredParams = Object.fromEntries(
        Object.entries(cleanFilters).filter(([, v]) => v !== '' && v != null)
      );
      const params = new URLSearchParams(filteredParams).toString();
      const response = await adminApi.get(`/api/admin/payments/pay-on-site${params ? `?${params}` : ''}`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to load pay-on-site bookings'
      };
    }
  },

  markPayOnSiteAsPaid: async (paymentId, body = {}) => {
    try {
      const response = await adminApi.put(`/api/admin/payments/${paymentId}/mark-paid`, body);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to mark payment as paid'
      };
    }
  },

  // ========== SUPPORT MANAGEMENT ==========
  getAllSupportTickets: async (filters = {}) => {
    try {
      const params = new URLSearchParams(filters).toString();
      const response = await adminApi.get(`/api/admin/support/tickets?${params}`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to load support tickets'
      };
    }
  },

  getSupportTicketDetails: async (ticketId) => {
    try {
      const response = await adminApi.get(`/api/admin/support/tickets/${ticketId}`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to load ticket details'
      };
    }
  },

  updateSupportTicket: async (ticketId, updateData) => {
    try {
      const response = await adminApi.put(`/api/admin/support/tickets/${ticketId}`, updateData);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to update ticket'
      };
    }
  },

  addTicketResponse: async (ticketId, responseData) => {
    try {
      const response = await adminApi.post(`/api/admin/support/tickets/${ticketId}/responses`, responseData);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to add response'
      };
    }
  },

  // ========== ADMIN BOOK-ON-BEHALF, QUICK USER & REASSIGN ==========
  getUsers: async (filters = {}) => {
    try {
      const params = new URLSearchParams(filters).toString();
      const response = await adminApi.get(`/api/admin/users?${params}`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to load users'
      };
    }
  },

  quickCreateUser: async (payload) => {
    try {
      const response = await adminApi.post('/api/admin/users/quick-create', payload);
      return { success: true, data: response.data.data, existed: response.data.existed };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to create customer account'
      };
    }
  },

  createManualBooking: async (payload) => {
    try {
      const response = await adminApi.post('/api/admin/bookings/manual', payload);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to create manual booking'
      };
    }
  },

  assignBookingUser: async (bookingId, payload) => {
    try {
      const response = await adminApi.patch(`/api/admin/bookings/${bookingId}/assign-user`, payload);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to reassign booking'
      };
    }
  },

  // ========== ANALYTICS ==========
  getAnalytics: async (filters = {}) => {
    try {
      const params = new URLSearchParams(filters).toString();
      const response = await adminApi.get(`/api/admin/analytics?${params}`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to load analytics'
      };
    }
  },

  exportData: async (type, format = 'excel') => {
    try {
      const response = await adminApi.get(`/api/admin/reports/export?type=${type}&format=${format}`, {
        responseType: 'blob'
      });
      return { success: true, data: response.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to export data'
      };
    }
  },

  // ========== SETTINGS ==========
  getSettings: async () => {
    try {
      const response = await adminApi.get(`/api/admin/settings`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to load settings'
      };
    }
  },

  updateSettings: async (settingsData) => {
    try {
      const response = await adminApi.put(`/api/admin/settings`, settingsData);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to update settings'
      };
    }
  },

  // ========== ACTIVITY LOGS ==========
  getActivityLogs: async (filters = {}) => {
    try {
      const params = new URLSearchParams(filters).toString();
      const response = await adminApi.get(`/api/admin/logs/activity?${params}`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to load activity logs'
      };
    }
  },

  // ========== CONTENT SYNC (Hotelbeds 90% mapping) ==========
  startHotelSync: async (batchSize = 100, force = false) => {
    try {
      const response = await adminApi.post('/api/admin/sync-hotels', { batchSize, force });
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to start sync'
      };
    }
  },

  resetHotelSync: async () => {
    try {
      const response = await adminApi.post('/api/admin/sync-hotels/reset');
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to reset sync'
      };
    }
  },

  getHotelSyncStatus: async () => {
    try {
      const response = await adminApi.get('/api/admin/sync-hotels/status');
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to get sync status'
      };
    }
  },

  getHotelSyncHistory: async (limit = 10) => {
    try {
      const response = await adminApi.get(`/api/admin/sync-hotels/history?limit=${limit}`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to get sync history'
      };
    }
  },

  // ========== HOTELBEDS RECONCILIATION & HCN ==========
  reconcileBookings: async (params = {}) => {
    try {
      const response = await adminApi.post('/api/admin/reconcile-bookings', params, { timeout: 60000 });
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to run reconciliation'
      };
    }
  },

  pollHCN: async (params = {}) => {
    try {
      const response = await adminApi.post('/api/admin/poll-hcn', params);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to poll HCN'
      };
    }
  },

  getHCNSummary: async () => {
    try {
      const response = await adminApi.get('/api/admin/hcn-summary');
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to get HCN summary'
      };
    }
  },

  // ========== SYNC SETTINGS ==========
  getSyncSettings: async () => {
    try {
      const response = await adminApi.get('/api/admin/sync-settings');
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to get sync settings'
      };
    }
  },

  updateSyncSettings: async (settings) => {
    try {
      const response = await adminApi.put('/api/admin/sync-settings', settings);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to update sync settings'
      };
    }
  },

  bulkUpdateUsers: async (userIds, action, data = {}) => {
    try {
      const response = await adminApi.post(`/api/admin/users/bulk/${action}`, {
        userIds,
        ...data
      });
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to perform bulk action'
      };
    }
  },

  bulkUpdateBookings: async (bookingIds, action, data = {}) => {
    try {
      const response = await adminApi.post(`/api/admin/bookings/bulk/${action}`, {
        bookingIds,
        ...data
      });
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to perform bulk action'
      };
    }
  },

  bulkUpdateHotels: async (hotelIds, action, data = {}) => {
    try {
      const response = await adminApi.post(`/api/admin/hotels/bulk/${action}`, {
        hotelIds,
        ...data
      });
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to perform bulk action'
      };
    }
  },

  bulkUpdateTickets: async (ticketIds, action, data = {}) => {
    try {
      const response = await adminApi.post(`/api/admin/support/tickets/bulk/${action}`, {
        ticketIds,
        ...data
      });
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to perform bulk action'
      };
    }
  },

  bulkExport: async (type, ids) => {
    try {
      const response = await adminApi.post(`/api/admin/export/bulk`, {
        type,
        ids
      }, {
        responseType: 'blob'
      });
      return { success: true, data: response.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to export data'
      };
    }
  },

  bulkEmail: async (type, ids, emailData) => {
    try {
      const response = await adminApi.post(`/api/admin/email/bulk`, {
        type,
        ids,
        subject: emailData.subject,
        message: emailData.message
      });
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to send bulk email'
      };
    }
  },

  // ========== AUDIT TRAIL ==========
  getAuditLogs: async (params = {}) => {
    try {
      const response = await adminApi.get('/api/admin/audit-logs', { params });
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to fetch audit logs'
      };
    }
  },

  exportAuditLogsCsv: async (params = {}) => {
    try {
      const response = await adminApi.get('/api/admin/audit-logs/export', {
        params,
        responseType: 'blob'
      });
      const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8;' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `telitrip-audit-logs-${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      return { success: true };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to export audit logs'
      };
    }
  },

  // ========== MARKUP & COMMISSION RULES ==========
  getMarkups: async (params = {}) => {
    try {
      const response = await adminApi.get('/api/markups', { params });
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to fetch markup rules'
      };
    }
  },

  createMarkup: async (data) => {
    try {
      const response = await adminApi.post('/api/markups', data);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to create markup rule'
      };
    }
  },

  updateMarkup: async (id, data) => {
    try {
      const response = await adminApi.put(`/api/markups/${id}`, data);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to update markup rule'
      };
    }
  },

  deleteMarkup: async (id) => {
    try {
      const response = await adminApi.delete(`/api/markups/${id}`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to delete markup rule'
      };
    }
  },

  toggleMarkup: async (id) => {
    try {
      const response = await adminApi.patch(`/api/markups/${id}/toggle`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to toggle markup rule'
      };
    }
  },

  // ========== PROMO CODES & COUPONS ==========
  getCoupons: async (params = {}) => {
    try {
      const response = await adminApi.get('/api/coupons', { params });
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to fetch coupons'
      };
    }
  },

  createCoupon: async (data) => {
    try {
      const response = await adminApi.post('/api/coupons', data);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to create coupon'
      };
    }
  },

  updateCoupon: async (id, data) => {
    try {
      const response = await adminApi.put(`/api/coupons/${id}`, data);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to update coupon'
      };
    }
  },

  deleteCoupon: async (id) => {
    try {
      const response = await adminApi.delete(`/api/coupons/${id}`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to delete coupon'
      };
    }
  },

  toggleCoupon: async (id) => {
    try {
      const response = await adminApi.patch(`/api/coupons/${id}/toggle`);
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Failed to toggle coupon'
      };
    }
  },

  validateCoupon: async (code, bookingAmount, destination) => {
    try {
      const response = await adminApi.post('/api/coupons/validate', {
        code,
        bookingAmount,
        destination
      });
      return { success: true, data: response.data.data };
    } catch (error) {
      return {
        success: false,
        error: error.response?.data?.message || 'Invalid coupon'
      };
    }
  },

  getSystemStatus: async () => {
    const response = await adminApi.get('/api/admin/system-status');
    return response.data;
  }
};

// ========== UTILITY FUNCTIONS ==========
export const formatCurrency = (amount, currency = 'PKR') => {
  return new Intl.NumberFormat('en-PK', {
    style: 'currency',
    currency: currency,
  }).format(amount);
};

export const formatDate = (date) => {
  return new Date(date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

export const formatDateTime = (date) => {
  return new Date(date).toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const handleApiError = (error) => {
  if (error.response) {
    return error.response.data?.message || 'An error occurred';
  } else if (error.request) {
    return 'No response from server';
  } else {
    return error.message || 'An error occurred';
  }
};

export default adminApi;
