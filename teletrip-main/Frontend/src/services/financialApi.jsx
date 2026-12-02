import axios from 'axios';
import { getApiBaseUrl, attachSiteAccessInterceptor } from '../utils/apiConfig';

const API_URL = getApiBaseUrl();

const financialClient = attachSiteAccessInterceptor(
  axios.create({
    baseURL: API_URL,
  })
);

financialClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('adminToken');
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const financialApi = {
  getFinancialOverview: async (startDate, endDate) => {
    try {
      const response = await financialClient.get('/api/financial/overview', {
        params: { startDate, endDate }
      });
      return response.data.data;
    } catch (error) {
      console.error('Financial overview error:', error);
      return {
        totalRevenue: 0,
        netProfit: 0,
        profitMargin: 0,
        totalCommission: 0,
        commissionRate: 10,
        totalRefunds: 0,
        refundCount: 0,
        revenueGrowth: 0,
        revenueByCategory: [],
        taxableAmount: 0,
        taxRate: 17,
        taxAmount: 0
      };
    }
  },

  getRefunds: async (status) => {
    try {
      const response = await financialClient.get('/api/financial/refunds', {
        params: { status }
      });
      return response.data.data || [];
    } catch (error) {
      console.error('Refunds error:', error);
      return [];
    }
  },

  processRefund: async (refundId, action) => {
    const response = await financialClient.post(`/api/financial/refunds/${refundId}/${action}`, {});
    return response.data;
  },

  getCommissions: async () => {
    try {
      const response = await financialClient.get('/api/financial/commissions');
      return response.data.data || { commissions: [], summary: { total: 0, paid: 0, pending: 0 } };
    } catch (error) {
      console.error('Commissions error:', error);
      return { commissions: [], summary: { total: 0, paid: 0, pending: 0 } };
    }
  },

  reconcilePayments: async () => {
    try {
      const response = await financialClient.post('/api/financial/reconcile', {});
      return response.data.data;
    } catch (error) {
      console.error('Reconciliation error:', error);
      return {
        matched: 0,
        matchedAmount: 0,
        unmatched: 0,
        unmatchedAmount: 0,
        pending: 0,
        pendingAmount: 0,
        discrepancies: []
      };
    }
  },

  getForecast: async (period) => {
    try {
      const response = await financialClient.get('/api/financial/forecast', {
        params: { period }
      });
      return response.data.data;
    } catch (error) {
      console.error('Forecast error:', error);
      return {
        projectedRevenue: 0,
        revenueGrowth: 0,
        projectedProfit: 0,
        profitGrowth: 0,
        confidence: 0,
        chartData: []
      };
    }
  }
};
