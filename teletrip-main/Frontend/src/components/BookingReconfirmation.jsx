import React, { useState } from 'react';
import { RefreshCw, CheckCircle, Clock, Calendar, Search } from 'lucide-react';
import axios from 'axios';
import { getApiUrl } from '../utils/apiConfig';

const getTodayUtc = () => new Date().toISOString().split('T')[0];

const addDaysUtc = (dateStr, days) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().split('T')[0];
};

const diffDaysUtc = (startStr, endStr) => {
  const startMs = Date.parse(`${startStr}T00:00:00Z`);
  const endMs = Date.parse(`${endStr}T00:00:00Z`);
  return Math.round((endMs - startMs) / 86400000);
};

const getConfirmationCodes = (booking) => {
  const codes = [];
  const rooms = booking?.hotel?.rooms;
  if (Array.isArray(rooms)) {
    rooms.forEach((room) => {
      const raw = room?.supplierConfirmationCode;
      if (Array.isArray(raw)) {
        raw.forEach((code) => {
          if (code) codes.push(String(code));
        });
      } else if (raw) {
        codes.push(String(raw));
      }
    });
  }
  if (booking?.hotel?.supplierReference) {
    codes.push(String(booking.hotel.supplierReference));
  }
  return [...new Set(codes)];
};

const BookingReconfirmation = ({ showToast }) => {
  const todayUtc = getTodayUtc();
  const [loading, setLoading] = useState(false);
  const [reconfirmations, setReconfirmations] = useState([]);
  const [filterType, setFilterType] = useState('CHECKIN');
  const [startDate, setStartDate] = useState(() => getTodayUtc());
  const [endDate, setEndDate] = useState(() => addDaysUtc(getTodayUtc(), 30));

  const handleFilterTypeChange = (nextType) => {
    const today = getTodayUtc();
    setFilterType(nextType);
    if (nextType === 'CHECKIN') {
      setStartDate(today);
      setEndDate(addDaysUtc(today, 30));
    } else {
      setStartDate(addDaysUtc(today, -30));
      setEndDate(today);
    }
  };

  const startMin = filterType === 'CHECKIN' ? todayUtc : undefined;
  const startMax = filterType === 'RECONFIRMATION' ? todayUtc : undefined;
  const endMin = startDate || (filterType === 'CHECKIN' ? todayUtc : undefined);
  const endMax = (() => {
    if (filterType === 'CHECKIN') {
      return addDaysUtc(startDate || todayUtc, 30);
    }
    if (!startDate) return todayUtc;
    const plus30 = addDaysUtc(startDate, 30);
    return plus30 < todayUtc ? plus30 : todayUtc;
  })();

  const fetchReconfirmations = async () => {
    if (!startDate || !endDate) {
      showToast('Please select start and end dates', 'error');
      return;
    }

    const currentTodayUtc = getTodayUtc();
    if (endDate < startDate) {
      showToast('End date must be on or after start date', 'error');
      return;
    }

    if (diffDaysUtc(startDate, endDate) > 30) {
      showToast('Date range cannot exceed 30 days for Hotelbeds reconfirmations', 'error');
      return;
    }

    if (filterType === 'CHECKIN' && startDate < currentTodayUtc) {
      showToast('For Check-in Date filter, start date must be today or in the future (UTC). Switch to Reconfirmation Date to search past dates.', 'error');
      return;
    }

    if (filterType === 'RECONFIRMATION' && endDate > currentTodayUtc) {
      showToast('For Reconfirmation Date filter, end date cannot be in the future (UTC)', 'error');
      return;
    }

    setLoading(true);
    try {
      const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
      const params = new URLSearchParams({
        from: 1,
        to: 100,
        start: startDate,
        end: endDate,
        filterType: filterType
      });

      const response = await axios.get(
        `${getApiUrl()}/hotels/bookings/reconfirmations?${params}`,
        { headers: { 'Authorization': `Bearer ${token}` } }
      );

      if (response.data.success) {
        const bookings = response.data.data?.bookings || [];
        setReconfirmations(bookings);
        showToast(`Found ${bookings.length} reconfirmations`, 'success');
      } else {
        showToast(response.data.error || 'Failed to fetch reconfirmations', 'error');
      }
    } catch (error) {
      showToast(error.response?.data?.error || error.response?.data?.message || 'Failed to fetch reconfirmations', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white rounded-lg shadow-sm p-6">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <CheckCircle className="w-6 h-6 text-blue-600" />
          <h2 className="text-xl font-bold text-gray-900">Booking Reconfirmations</h2>
        </div>
      </div>

      <p className="text-sm text-gray-600 mb-6">
        Retrieve hotel confirmation numbers from Hotelbeds for your bookings. These numbers are provided by hotels after booking confirmation.
      </p>

      {/* Filters */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-2">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Filter Type
          </label>
          <select
            value={filterType}
            onChange={(e) => handleFilterTypeChange(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
          >
            <option value="CHECKIN">Check-in Date</option>
            <option value="RECONFIRMATION">Reconfirmation Date</option>
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Start Date
          </label>
          <input
            type="date"
            value={startDate}
            min={startMin}
            max={startMax}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            End Date
          </label>
          <input
            type="date"
            value={endDate}
            min={endMin}
            max={endMax}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-end">
          <button
            onClick={fetchReconfirmations}
            disabled={loading}
            className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                Loading...
              </>
            ) : (
              <>
                <Search className="w-4 h-4" />
                Fetch
              </>
            )}
          </button>
        </div>
      </div>

      <p className="text-xs text-gray-500 mb-6">
        Maximum date range is 30 days. Check-in Date searches today or future dates (UTC); Reconfirmation Date searches past dates up to today (UTC).
      </p>

      {/* Results */}
      {reconfirmations.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  Booking Reference
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  Client Reference
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  Hotel Confirmation (HCN)
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  Room Code(s)
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {reconfirmations.map((booking, index) => {
                const confirmationCodes = getConfirmationCodes(booking);
                const roomCodes = booking.hotel?.rooms?.map((r) => r.code).filter(Boolean).join(', ')
                  || booking.hotel?.name
                  || 'N/A';

                return (
                  <tr key={booking.reference || index} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                      {booking.reference || 'N/A'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
                      {booking.clientReference || 'N/A'}
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-900">
                      {confirmationCodes.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {confirmationCodes.map((code) => (
                            <span
                              key={code}
                              className="inline-flex px-2 py-0.5 text-xs font-mono font-medium bg-blue-50 text-blue-800 rounded"
                            >
                              {code}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-yellow-600 flex items-center gap-1">
                          <Clock className="w-4 h-4" />
                          Pending
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">
                      {roomCodes}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                        confirmationCodes.length > 0
                          ? 'bg-green-100 text-green-800'
                          : 'bg-yellow-100 text-yellow-800'
                      }`}>
                        {confirmationCodes.length > 0 ? 'RECONFIRMED' : (booking.status || 'PENDING')}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="text-center py-12 bg-gray-50 rounded-lg">
          <Calendar className="w-12 h-12 text-gray-400 mx-auto mb-3" />
          <p className="text-gray-600">No reconfirmations found</p>
          <p className="text-sm text-gray-500 mt-1">
            Select dates and click Fetch to retrieve hotel confirmation numbers
          </p>
        </div>
      )}

      {/* Info Box */}
      <div className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
        <p className="text-sm text-blue-800">
          <strong>Note:</strong> Hotel confirmation numbers are provided asynchronously by hotels. 
          If a booking shows "Pending", the hotel hasn't provided the confirmation number yet. 
          Check back later or contact the hotel directly.
        </p>
      </div>
    </div>
  );
};

export default BookingReconfirmation;
