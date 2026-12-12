import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { 
  Tag, Plus, Search, RefreshCw, Trash2, Edit2, 
  CheckCircle, XCircle, AlertCircle, Copy, Check, 
  Calendar, DollarSign, Percent, Clock, X, Save, MapPin, Building2
} from 'lucide-react';
import { AdminDashboardAPI, formatDate } from '../../services/adminApi';
import { getApiUrl } from '../../utils/apiConfig';

const STATUS_FILTERS = [
  { id: 'all', label: 'All Coupons' },
  { id: 'active', label: 'Active & Valid' },
  { id: 'expired', label: 'Expired' },
  { id: 'inactive', label: 'Disabled' }
];

export default function FullWidthCouponsTable({ showToast }) {
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [copiedCode, setCopiedCode] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    code: '',
    description: '',
    discountType: 'percentage',
    discountValue: 10,
    minBookingAmount: 0,
    maxDiscountAmount: '',
    currency: 'PKR',
    validFrom: new Date().toISOString().split('T')[0],
    validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    usageLimit: 100,
    applicableDestinations: '',
    conditionScope: 'all',
    applicableCities: [],
    applicableHotels: [],
    priceIncreasePercentage: 0,
    isActive: true
  });

  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState([]);
  const [hotelQuery, setHotelQuery] = useState('');
  const [hotelResults, setHotelResults] = useState([]);

  useEffect(() => {
    if (formData.conditionScope === 'all' || cityQuery.trim().length < 2) {
      setCityResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await axios.get(`${getApiUrl()}/locations/search?q=${encodeURIComponent(cityQuery.trim())}`);
        const raw = res.data?.success && Array.isArray(res.data.data) ? res.data.data : (Array.isArray(res.data) ? res.data : []);
        setCityResults(raw.filter((loc) => loc.type !== 'hotel' && !loc.hotelCode).slice(0, 8));
      } catch {
        setCityResults([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [cityQuery, formData.conditionScope]);

  useEffect(() => {
    if (formData.conditionScope === 'all' || hotelQuery.trim().length < 2) {
      setHotelResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await axios.get(`${getApiUrl()}/hotels/search-by-name?q=${encodeURIComponent(hotelQuery.trim())}`);
        if (res.data?.success && Array.isArray(res.data.data)) {
          setHotelResults(res.data.data.slice(0, 8));
        }
      } catch {
        setHotelResults([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [hotelQuery, formData.conditionScope]);

  const fetchCoupons = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        status: selectedStatus !== 'all' ? selectedStatus : undefined,
        search: search.trim() || undefined
      };
      const result = await AdminDashboardAPI.getCoupons(params);
      if (result.success && result.data) {
        setCoupons(result.data.coupons || []);
      } else {
        showToast?.(result.error || 'Failed to fetch coupons', 'error');
      }
    } catch {
      showToast?.('Error loading coupons', 'error');
    } finally {
      setLoading(false);
    }
  }, [selectedStatus, search, showToast]);

  useEffect(() => {
    fetchCoupons();
  }, [fetchCoupons]);

  const handleCopy = (code) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleOpenModal = (coupon = null) => {
    if (coupon) {
      setEditingCoupon(coupon);
      setFormData({
        code: coupon.code || '',
        description: coupon.description || '',
        discountType: coupon.discountType || 'percentage',
        discountValue: coupon.discountValue || 10,
        minBookingAmount: coupon.minBookingAmount || 0,
        maxDiscountAmount: coupon.maxDiscountAmount || '',
        currency: coupon.currency || 'PKR',
        validFrom: coupon.validFrom ? new Date(coupon.validFrom).toISOString().split('T')[0] : '',
        validUntil: coupon.validUntil ? new Date(coupon.validUntil).toISOString().split('T')[0] : '',
        usageLimit: coupon.usageLimit || 100,
        applicableDestinations: Array.isArray(coupon.applicableDestinations) ? coupon.applicableDestinations.join(', ') : '',
        conditionScope: coupon.conditionScope || ((coupon.applicableCities?.length || coupon.applicableHotels?.length) ? 'custom' : 'all'),
        applicableCities: Array.isArray(coupon.applicableCities) ? coupon.applicableCities : [],
        applicableHotels: Array.isArray(coupon.applicableHotels) ? coupon.applicableHotels : [],
        priceIncreasePercentage: coupon.priceIncreasePercentage ?? 0,
        isActive: coupon.isActive !== false
      });
    } else {
      setEditingCoupon(null);
      setFormData({
        code: '',
        description: '',
        discountType: 'percentage',
        discountValue: 10,
        minBookingAmount: 0,
        maxDiscountAmount: '',
        currency: 'PKR',
        validFrom: new Date().toISOString().split('T')[0],
        validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        usageLimit: 100,
        applicableDestinations: '',
        conditionScope: 'all',
        applicableCities: [],
        applicableHotels: [],
        priceIncreasePercentage: 0,
        isActive: true
      });
    }
    setCityQuery('');
    setCityResults([]);
    setHotelQuery('');
    setHotelResults([]);
    setIsModalOpen(true);
  };

  const handleToggle = async (id) => {
    try {
      const result = await AdminDashboardAPI.toggleCoupon(id);
      if (result.success) {
        showToast?.('Coupon status updated', 'success');
        fetchCoupons();
      } else {
        showToast?.(result.error || 'Failed to toggle status', 'error');
      }
    } catch {
      showToast?.('Error updating coupon', 'error');
    }
  };

  const handleDelete = async (id, code) => {
    if (!window.confirm(`Are you sure you want to delete coupon code "${code}"?`)) return;
    try {
      const result = await AdminDashboardAPI.deleteCoupon(id);
      if (result.success) {
        showToast?.('Coupon deleted', 'success');
        fetchCoupons();
      } else {
        showToast?.(result.error || 'Failed to delete coupon', 'error');
      }
    } catch {
      showToast?.('Error deleting coupon', 'error');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.code.trim()) {
      showToast?.('Please enter a coupon code', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        ...formData,
        code: formData.code.trim().toUpperCase(),
        maxDiscountAmount: formData.maxDiscountAmount ? Number(formData.maxDiscountAmount) : null,
        priceIncreasePercentage: Number(formData.priceIncreasePercentage) || 0,
        conditionScope: formData.conditionScope || 'all',
        applicableCities: Array.isArray(formData.applicableCities) ? formData.applicableCities : [],
        applicableHotels: Array.isArray(formData.applicableHotels) ? formData.applicableHotels : [],
        applicableDestinations: formData.applicableDestinations
          ? formData.applicableDestinations.split(',').map((d) => d.trim()).filter(Boolean)
          : []
      };

      let result;
      if (editingCoupon) {
        result = await AdminDashboardAPI.updateCoupon(editingCoupon._id, payload);
      } else {
        result = await AdminDashboardAPI.createCoupon(payload);
      }

      if (result.success) {
        showToast?.(editingCoupon ? 'Coupon updated' : 'Coupon created', 'success');
        setIsModalOpen(false);
        fetchCoupons();
      } else {
        showToast?.(result.error || 'Failed to save coupon', 'error');
      }
    } catch {
      showToast?.('Error saving coupon', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full space-y-4">
      {/* Header & Controls */}
      <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
              <Tag className="w-5 h-5 text-purple-600" />
              Promo Codes & Discount Coupons
            </h2>
            <p className="text-sm text-gray-500 mt-1">
              Create promotional discount vouchers, set minimum booking thresholds, and manage usage limits.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={fetchCoupons}
              disabled={loading}
              className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              onClick={() => handleOpenModal()}
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-purple-600 rounded-lg hover:bg-purple-700 transition shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Create Coupon
            </button>
          </div>
        </div>

        {/* Status Filters */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-3 pt-3 border-t border-gray-100">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 scrollbar-none flex-1">
            {STATUS_FILTERS.map((s) => (
              <button
                key={s.id}
                onClick={() => setSelectedStatus(s.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                  selectedStatus === s.id
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[260px]">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by code or description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-gray-50 border border-gray-300 rounded-lg focus:bg-white focus:outline-none focus:ring-1 focus:ring-purple-500"
            />
          </div>
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 uppercase tracking-wider font-semibold">
              <tr>
                <th className="py-3 px-4">Coupon Code</th>
                <th className="py-3 px-4">Discount Value</th>
                <th className="py-3 px-4">Conditions & Caps</th>
                <th className="py-3 px-4">Validity Period</th>
                <th className="py-3 px-4">Usage Meter</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-gray-700">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-gray-400">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-purple-500" />
                    Loading promo coupons...
                  </td>
                </tr>
              ) : coupons.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-gray-400">
                    <Tag className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                    No coupons found. Click "Create Coupon" to launch a campaign.
                  </td>
                </tr>
              ) : (
                coupons.map((coupon) => {
                  const isExpired = new Date(coupon.validUntil) < new Date();
                  const usagePercent = Math.min(100, Math.round(((coupon.usedCount || 0) / (coupon.usageLimit || 1)) * 100));

                  return (
                    <tr key={coupon._id} className="hover:bg-gray-50/80 transition-colors">
                      {/* Code */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-sm text-purple-900 bg-purple-50 px-2.5 py-1 rounded-lg border border-purple-200">
                            {coupon.code}
                          </span>
                          <button
                            onClick={() => handleCopy(coupon.code)}
                            className="p-1 text-gray-400 hover:text-purple-600 rounded transition"
                            title="Copy Code"
                          >
                            {copiedCode === coupon.code ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                        {coupon.description && (
                          <div className="text-[11px] text-gray-400 mt-1 max-w-xs truncate">{coupon.description}</div>
                        )}
                      </td>

                      {/* Discount Value */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-bold text-emerald-700 text-sm bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                          {coupon.discountType === 'percentage' ? `${coupon.discountValue}% OFF` : `PKR ${coupon.discountValue.toLocaleString()} OFF`}
                        </span>
                      </td>

                      {/* Conditions */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-[11px] space-y-0.5">
                          <div>
                            Min Spend: <span className="font-semibold text-gray-800">PKR {(coupon.minBookingAmount || 0).toLocaleString()}</span>
                          </div>
                          {coupon.maxDiscountAmount ? (
                            <div className="text-gray-500">
                              Max Cap: <span className="font-semibold text-gray-800">PKR {coupon.maxDiscountAmount.toLocaleString()}</span>
                            </div>
                          ) : (
                            <div className="text-gray-400 italic">No cap</div>
                          )}
                          {Number(coupon.priceIncreasePercentage) > 0 && (
                            <div className="text-amber-700 font-semibold">
                              Price Increase: +{coupon.priceIncreasePercentage}%
                            </div>
                          )}
                          {(coupon.applicableCities?.length > 0 || coupon.applicableHotels?.length > 0) && (
                            <div className="text-purple-700 truncate max-w-[200px]" title={[...(coupon.applicableCities || []), ...(coupon.applicableHotels || [])].join(', ')}>
                              Scope: {[...(coupon.applicableCities || []), ...(coupon.applicableHotels || [])].join(', ')}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Validity */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-[11px]">
                          <Calendar className="w-3.5 h-3.5 text-gray-400" />
                          <span>{formatDate(coupon.validFrom)} – {formatDate(coupon.validUntil)}</span>
                        </div>
                        {isExpired && (
                          <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200">
                            Expired
                          </span>
                        )}
                      </td>

                      {/* Usage */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="w-28 space-y-1">
                          <div className="flex justify-between text-[11px] text-gray-600 font-medium">
                            <span>{coupon.usedCount || 0} used</span>
                            <span className="text-gray-400">/ {coupon.usageLimit}</span>
                          </div>
                          <div className="w-full bg-gray-200 rounded-full h-1.5 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                usagePercent >= 90 ? 'bg-red-500' : 'bg-purple-600'
                              }`}
                              style={{ width: `${usagePercent}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          onClick={() => handleToggle(coupon._id)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition ${
                            coupon.isActive && !isExpired
                              ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
                              : 'bg-gray-100 text-gray-500 hover:bg-gray-200'
                          }`}
                        >
                          {coupon.isActive && !isExpired ? (
                            <>
                              <CheckCircle className="w-3 h-3 text-emerald-600" /> Active
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3 h-3 text-gray-400" /> Disabled
                            </>
                          )}
                        </button>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 whitespace-nowrap text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => handleOpenModal(coupon)}
                            className="p-1.5 text-gray-400 hover:text-purple-600 hover:bg-purple-50 rounded-lg transition"
                            title="Edit Coupon"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(coupon._id, coupon.code)}
                            className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                            title="Delete Coupon"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-gray-200 overflow-hidden">
            <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-gray-50">
              <div className="flex items-center gap-2">
                <Tag className="w-5 h-5 text-purple-600" />
                <h3 className="font-bold text-gray-900 text-base">
                  {editingCoupon ? 'Edit Promo Coupon' : 'Create Promo Code'}
                </h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-200 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form noValidate onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Coupon Code (Uppercase) *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. SUMMER25"
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 text-xs font-mono font-bold uppercase border border-gray-300 rounded-lg focus:ring-1 focus:ring-purple-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Discount Type</label>
                  <select
                    value={formData.discountType}
                    onChange={(e) => setFormData({ ...formData, discountType: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-1 focus:ring-purple-500 focus:outline-none bg-white"
                  >
                    <option value="percentage">Percentage Off (%)</option>
                    <option value="fixed_amount">Fixed Amount Off (PKR)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Campaign Description</label>
                <input
                  type="text"
                  placeholder="e.g. 15% discount for first-time summer vacation bookers"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-1 focus:ring-purple-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">
                    Value ({formData.discountType === 'percentage' ? '%' : 'PKR'}) *
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.1"
                    required
                    value={formData.discountValue}
                    onChange={(e) => setFormData({ ...formData, discountValue: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-1 focus:ring-purple-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Min Spend (PKR)</label>
                  <input
                    type="number"
                    min="0"
                    value={formData.minBookingAmount}
                    onChange={(e) => setFormData({ ...formData, minBookingAmount: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-1 focus:ring-purple-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Max Cap (PKR)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="Optional"
                    value={formData.maxDiscountAmount}
                    onChange={(e) => setFormData({ ...formData, maxDiscountAmount: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-1 focus:ring-purple-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Valid From</label>
                  <input
                    type="date"
                    value={formData.validFrom}
                    onChange={(e) => setFormData({ ...formData, validFrom: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-1 focus:ring-purple-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Valid Until (Expiry) *</label>
                  <input
                    type="date"
                    required
                    value={formData.validUntil}
                    onChange={(e) => setFormData({ ...formData, validUntil: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-1 focus:ring-purple-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Total Usage Limit (Total redemptions)</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={formData.usageLimit}
                  onChange={(e) => setFormData({ ...formData, usageLimit: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-1 focus:ring-purple-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Destination Restriction (Optional, comma-separated)</label>
                <input
                  type="text"
                  placeholder="e.g. Dubai, London, Istanbul (Leave blank for all)"
                  value={formData.applicableDestinations}
                  onChange={(e) => setFormData({ ...formData, applicableDestinations: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:ring-1 focus:ring-purple-500 focus:outline-none"
                />
              </div>

              {/* Conditional Price Increase & City / Hotel Targeting (matches Dummy Crossout Discount scope UI) */}
              <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-xl space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block font-bold text-gray-800 text-xs">Conditional Price Increase (%)</label>
                    <p className="text-[10px] text-gray-500">Increase base price for matched cities/hotels before applying promo discount</p>
                  </div>
                  <span className="text-xs font-black text-amber-700 bg-amber-100 px-2 py-0.5 rounded">
                    +{formData.priceIncreasePercentage || 0}%
                  </span>
                </div>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={formData.priceIncreasePercentage}
                  onChange={(e) => setFormData({ ...formData, priceIncreasePercentage: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })}
                  className="w-full px-3 py-2 text-xs border border-amber-300 bg-white rounded-lg focus:ring-1 focus:ring-amber-500 focus:outline-none"
                />

                <div className="space-y-2 pt-1">
                  <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider">
                    Apply Condition Scope
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { id: 'all', label: 'All Cities & Hotels' },
                      { id: 'custom', label: 'Selected Cities / Hotels' }
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setFormData({ ...formData, conditionScope: opt.id })}
                        className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
                          (opt.id === 'all' ? formData.conditionScope === 'all' : formData.conditionScope !== 'all')
                            ? 'bg-amber-600 text-white border-amber-600'
                            : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {formData.conditionScope !== 'all' && (
                  <div className="space-y-3 pt-1">
                    {/* Selected Cities Search */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-semibold text-gray-700">Target Cities</label>
                      {formData.applicableCities.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {formData.applicableCities.map((city) => (
                            <span key={city} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-semibold">
                              <MapPin className="w-3 h-3" />
                              {city}
                              <button
                                type="button"
                                onClick={() => setFormData((prev) => ({ ...prev, applicableCities: prev.applicableCities.filter((c) => c !== city) }))}
                                className="hover:text-red-600 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={cityQuery}
                          onChange={(e) => setCityQuery(e.target.value)}
                          placeholder="Search city or destination (e.g. Dubai, Makkah)..."
                          className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-amber-500"
                        />
                        {cityResults.length > 0 && (
                          <div className="absolute z-30 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-40 overflow-y-auto">
                            {cityResults.map((loc, idx) => {
                              const label = loc.name || loc.city || loc.destinationName || loc.code;
                              const val = loc.name || loc.code;
                              return (
                                <button
                                  key={`${val}-${idx}`}
                                  type="button"
                                  onClick={() => {
                                    if (val && !formData.applicableCities.includes(val)) {
                                      setFormData((prev) => ({ ...prev, applicableCities: [...prev.applicableCities, val] }));
                                    }
                                    setCityQuery('');
                                    setCityResults([]);
                                  }}
                                  className="w-full text-left px-3 py-2 text-xs hover:bg-amber-50 flex items-center justify-between border-b border-gray-100 last:border-0 cursor-pointer"
                                >
                                  <span className="font-semibold text-gray-800">{label}</span>
                                  <span className="text-[10px] text-gray-400">{loc.country || loc.code || ''}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Selected Hotels Search */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-semibold text-gray-700">Target Hotels</label>
                      {formData.applicableHotels.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {formData.applicableHotels.map((h) => (
                            <span key={h} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-semibold">
                              <Building2 className="w-3 h-3" />
                              {h}
                              <button
                                type="button"
                                onClick={() => setFormData((prev) => ({ ...prev, applicableHotels: prev.applicableHotels.filter((item) => item !== h) }))}
                                className="hover:text-red-600 cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={hotelQuery}
                          onChange={(e) => setHotelQuery(e.target.value)}
                          placeholder="Search hotel name (e.g. Towers Rotana, Atlantis)..."
                          className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-amber-500"
                        />
                        {hotelResults.length > 0 && (
                          <div className="absolute z-30 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-40 overflow-y-auto">
                            {hotelResults.map((h, idx) => (
                              <button
                                key={`${h.code || h.name}-${idx}`}
                                type="button"
                                onClick={() => {
                                  const val = h.name || h.code;
                                  if (val && !formData.applicableHotels.includes(val)) {
                                    setFormData((prev) => ({ ...prev, applicableHotels: [...prev.applicableHotels, val] }));
                                  }
                                  setHotelQuery('');
                                  setHotelResults([]);
                                }}
                                className="w-full text-left px-3 py-2 text-xs hover:bg-amber-50 flex items-center justify-between border-b border-gray-100 last:border-0 cursor-pointer"
                              >
                                <span className="font-semibold text-gray-800 truncate">{h.name}</span>
                                <span className="text-[10px] text-gray-400 shrink-0 ml-2">{h.city || h.destinationName || h.code}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-2">
                <input
                  type="checkbox"
                  id="isActiveCouponToggle"
                  checked={formData.isActive}
                  onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                  className="rounded text-purple-600 focus:ring-purple-500 w-4 h-4"
                />
                <label htmlFor="isActiveCouponToggle" className="font-semibold text-gray-700 cursor-pointer">
                  Coupon is active and redeemable immediately
                </label>
              </div>

              <div className="p-4 border-t border-gray-100 flex items-center justify-end gap-2 bg-gray-50 -mx-6 -mb-6 mt-6">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg font-medium transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-1.5 px-4 py-2 bg-purple-600 text-white rounded-lg font-semibold hover:bg-purple-700 transition disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {submitting ? 'Saving...' : editingCoupon ? 'Update Coupon' : 'Create Coupon'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
