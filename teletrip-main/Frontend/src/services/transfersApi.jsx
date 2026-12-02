import axios from 'axios';
import { getApiBaseUrl, attachSiteAccessInterceptor } from '../utils/apiConfig';

const API_URL = getApiBaseUrl();

const transfersApi = attachSiteAccessInterceptor(axios.create({
  baseURL: `${API_URL}/api/transfers`,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
}));

transfersApi.interceptors.request.use((config) => {
  try {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // ignore storage errors
  }
  return config;
});

export const searchTransfers = async (searchParams) => {
  const response = await transfersApi.post('/search', searchParams);
  return response.data;
};

export const checkAvailability = async (availabilityParams) => {
  const response = await transfersApi.post('/availability', availabilityParams);
  return response.data;
};

export const createBooking = async (bookingData) => {
  const response = await transfersApi.post('/bookings', bookingData);
  return response.data;
};

export const getBookingDetails = async (bookingReference) => {
  const response = await transfersApi.get(`/bookings/${bookingReference}`);
  return response.data;
};

export const cancelBooking = async (bookingReference) => {
  const response = await transfersApi.delete(`/bookings/${bookingReference}`);
  return response.data;
};

export default transfersApi;
