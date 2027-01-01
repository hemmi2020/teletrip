import React, { useState, useEffect, useCallback } from 'react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import {
  Plus, Edit, Trash2, GripVertical, CheckCircle, XCircle,
  X, Loader2, Upload, Sparkles, Tag, Clock, MousePointerClick,
  ChevronDown, Hotel, Compass, Car, ExternalLink, AlertCircle
} from 'lucide-react';
import { getApiUrl, getApiBaseUrl } from '../utils/apiConfig';
import { getPromoStatus, buildPromoTargetUrl } from '../utils/promoSession';

const API_BASE = getApiUrl();

const getAuthHeaders = (isJson = true) => {
  const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
  return {
    ...(isJson ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

const EMPTY_BOOKING_CONFIG = {
  destination: '',
  destinationCode: '',
  hotelCode: '',
  activityCode: '',
  checkInOffsetDays: 7,
  nights: 3,
  checkIn: '',
  checkOut: '',
  adults: 2,
  children: 0,
  luxuryOnly: false,
  freeCancellationOnly: false,
  fromType: 'IATA',
  fromCode: '',
  fromName: '',
  toType: 'ATLAS',
  toCode: '',
  toName: '',
};

const INITIAL_FORM = {
  name: '',
  country: '',
  image: '',
  heroImage: '',
  gallery: '',
  tag: '',
  description: '',
  longDescription: '',
  highlights: '',
  seo: { metaTitle: '', metaDescription: '', ogImage: '' },
  continent: '',
  isFeatured: true,
  isActive: true,
  order: 0,
  // Promotional fields
  promoType: 'hotel',
  promoTitle: '',
  promoSubtitle: '',
  promoBadge: '',
  ctaText: 'Explore Deal',
  isSpotlight: false,
  startingPrice: '',
  originalPrice: '',
  currency: 'PKR',
  couponCode: '',
  promoStartDate: '',
  promoEndDate: '',
  showCountdown: true,
  bookingConfig: { ...EMPTY_BOOKING_CONFIG },
};

const CONTINENTS = ['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania', 'Antarctica'];

const TYPE_BADGE = {
  hotel: { label: 'Hotel', Icon: Hotel, cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  activity: { label: 'Activity', Icon: Compass, cls: 'bg-purple-50 text-purple-700 border-purple-200' },
  transfer: { label: 'Transfer', Icon: Car, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
};

const STATUS_BADGE = {
  live: { label: 'Live', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  scheduled: { label: 'Scheduled', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  expired: { label: 'Expired', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  inactive: { label: 'Inactive', cls: 'bg-slate-100 text-slate-500 border-slate-200' },
};

const toDatetimeLocal = (val) => {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const resolveImg = (u) => {
  if (!u) return '';
  if (/^https?:\/\//i.test(u) || u.startsWith('data:')) return u;
  const base = getApiBaseUrl();
  return `${base}${u.startsWith('/') ? '' : '/'}${u}`;
};

const SAMPLE_DEALS = [
  {
    name: 'Dubai', country: 'United Arab Emirates', continent: 'Asia',
    promoType: 'hotel', promoTitle: 'Dubai Winter Luxury Escape',
    promoSubtitle: 'Handpicked 5-star beachfront & Downtown stays with instant confirmation.',
    promoBadge: 'UP TO 20% OFF', ctaText: 'Book Dubai Stays', isSpotlight: true,
    startingPrice: 28500, originalPrice: 35600, currency: 'PKR',
    image: 'https://images.unsplash.com/photo-1512453979798-5ea266f8880c?w=1200&auto=format&fit=crop&q=85',
    tag: 'Luxury', description: 'Iconic skyline, luxury resorts, and desert adventures.',
    isFeatured: true, isActive: true, order: 0,
    bookingConfig: { destination: 'Dubai', checkInOffsetDays: 10, nights: 3, adults: 2, children: 0 },
  },
  {
    name: 'Makkah', country: 'Saudi Arabia', continent: 'Asia',
    promoType: 'hotel', promoTitle: 'Haram-View Umrah Stays',
    promoSubtitle: 'Steps from Masjid al-Haram with flexible free-cancellation options.',
    promoBadge: 'POPULAR', ctaText: 'View Hotels', isSpotlight: false,
    startingPrice: 34000, currency: 'PKR',
    image: 'https://images.unsplash.com/photo-1591604129939-f1efa4d9f7fa?w=900&auto=format&fit=crop&q=85',
    tag: 'Umrah', description: 'Comfortable stays near Masjid al-Haram.',
    isFeatured: true, isActive: true, order: 1,
    bookingConfig: { destination: 'Makkah', checkInOffsetDays: 14, nights: 4, adults: 2, children: 0 },
  },
  {
    name: 'Istanbul', country: 'Turkey', continent: 'Europe',
    promoType: 'activity', promoTitle: 'Istanbul Bosphorus & Tours',
    promoSubtitle: 'Skip-the-line landmarks, sunset cruises & guided heritage walks.',
    promoBadge: 'TOP PICK', ctaText: 'Explore Activities', isSpotlight: false,
    startingPrice: 7900, originalPrice: 9500, currency: 'PKR',
    image: 'https://images.unsplash.com/photo-1524231757912-21f4fe3a7200?w=900&auto=format&fit=crop&q=85',
    tag: 'Experiences', description: 'Rich heritage tours and Bosphorus cruises.',
    isFeatured: true, isActive: true, order: 2,
    bookingConfig: { destination: 'Istanbul', checkInOffsetDays: 12, nights: 3, adults: 2, children: 0 },
  },
  {
    name: 'Dubai Airport', country: 'United Arab Emirates', continent: 'Asia',
    promoType: 'transfer', promoTitle: 'DXB Private Airport Transfers',
    promoSubtitle: 'Fixed-fare executive cars & family vans waiting right outside arrivals.',
    promoBadge: 'FIXED FARE', ctaText: 'Book Transfer', isSpotlight: false,
    startingPrice: 9200, currency: 'PKR',
    image: 'https://images.unsplash.com/photo-1549399542-7e3f8b79c341?w=900&auto=format&fit=crop&q=85',
    tag: 'Transfers', description: 'Reliable private airport pickups across Dubai.',
    isFeatured: true, isActive: true, order: 3,
    bookingConfig: { fromType: 'IATA', fromCode: 'DXB', fromName: 'Dubai International Airport (DXB)', toType: 'ATLAS', toCode: '1', toName: 'Downtown Dubai', checkInOffsetDays: 10, adults: 2, children: 0 },
  },
];

const DestinationManagement = ({ showToast }) => {
  const [destinations, setDestinations] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [seeding, setSeeding] = useState(false);
  const [seoOpen, setSeoOpen] = useState(false);

  const toast = useCallback((message, type = 'success') => {
    if (showToast) showToast(message, type);
  }, [showToast]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [destRes, couponRes] = await Promise.all([
        fetch(`${API_BASE}/destinations/admin`, { headers: getAuthHeaders() }),
        fetch(`${API_BASE}/coupons`, { headers: getAuthHeaders() }).catch(() => null),
      ]);
      const destData = await destRes.json();
      if (destData.success) setDestinations(destData.data || []);
      else toast(destData.message || 'Failed to load promotions', 'error');

      if (couponRes && couponRes.ok) {
        const cData = await couponRes.json();
        const list = cData?.data?.coupons || cData?.data || [];
        if (Array.isArray(list)) setCoupons(list);
      }
    } catch {
      toast('Failed to load promotions', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...INITIAL_FORM, order: destinations.length, bookingConfig: { ...EMPTY_BOOKING_CONFIG } });
    setErrors({});
    setSeoOpen(false);
    setModalOpen(true);
  };

  const openEdit = (d) => {
    setEditingId(d._id);
    setForm({
      ...INITIAL_FORM,
      ...d,
      gallery: Array.isArray(d.gallery) ? d.gallery.join('\n') : (d.gallery || ''),
      highlights: Array.isArray(d.highlights) ? d.highlights.join('\n') : (d.highlights || ''),
      seo: d.seo || { metaTitle: '', metaDescription: '', ogImage: '' },
      startingPrice: d.startingPrice ?? '',
      originalPrice: d.originalPrice ?? '',
      promoStartDate: toDatetimeLocal(d.promoStartDate),
      promoEndDate: toDatetimeLocal(d.promoEndDate),
      bookingConfig: { ...EMPTY_BOOKING_CONFIG, ...(d.bookingConfig || {}) },
    });
    setErrors({});
    setSeoOpen(false);
    setModalOpen(true);
  };

  const updateField = (field, val) => setForm((prev) => ({ ...prev, [field]: val }));
  const updateCfg = (field, val) =>
    setForm((prev) => ({ ...prev, bookingConfig: { ...prev.bookingConfig, [field]: val } }));

  const handleImageUpload = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('media', file);
      const res = await fetch(`${API_BASE}/admin/upload-hero-media`, {
        method: 'POST',
        headers: getAuthHeaders(false),
        body: fd,
      });
      const json = await res.json();
      if (json.success && json.url) {
        updateField('image', json.url);
        toast('Promo image uploaded', 'success');
      } else {
        toast(json.message || 'Upload failed', 'error');
      }
    } catch {
      toast('Image upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!form.name.trim()) errs.name = 'Destination name is required';
    if (!form.country.trim()) errs.country = 'Country is required';
    if (!form.image.trim()) errs.image = 'Cover image is required';
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        gallery: form.gallery ? form.gallery.split('\n').map((s) => s.trim()).filter(Boolean) : [],
        highlights: form.highlights ? form.highlights.split('\n').map((s) => s.trim()).filter(Boolean) : [],
        startingPrice: form.startingPrice !== '' ? Number(form.startingPrice) : null,
        originalPrice: form.originalPrice !== '' ? Number(form.originalPrice) : null,
        couponCode: String(form.couponCode || '').trim().toUpperCase(),
        promoStartDate: form.promoStartDate ? new Date(form.promoStartDate).toISOString() : null,
        promoEndDate: form.promoEndDate ? new Date(form.promoEndDate).toISOString() : null,
      };
      const url = editingId ? `${API_BASE}/destinations/${editingId}` : `${API_BASE}/destinations`;
      const method = editingId ? 'PUT' : 'POST';
      const res = await fetch(url, { method, headers: getAuthHeaders(), body: JSON.stringify(payload) });
      const data = await res.json();
      if (data.success) {
        toast(editingId ? 'Promotion updated' : 'Promotion created', 'success');
        setModalOpen(false);
        fetchAll();
      } else {
        toast(data.message || 'Save failed', 'error');
      }
    } catch {
      toast('Failed to save promotion', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      const res = await fetch(`${API_BASE}/destinations/${id}`, { method: 'DELETE', headers: getAuthHeaders() });
      const data = await res.json();
      if (data.success) {
        toast('Promotion deleted', 'success');
        setDeleteConfirm(null);
        fetchAll();
      } else toast(data.message || 'Delete failed', 'error');
    } catch {
      toast('Delete failed', 'error');
    }
  };

  const handleToggleActive = async (d) => {
    try {
      const res = await fetch(`${API_BASE}/destinations/${d._id}`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ isActive: !d.isActive }),
      });
      const data = await res.json();
      if (data.success) {
        toast(data.data.isActive ? 'Promotion activated' : 'Promotion hidden', 'success');
        fetchAll();
      }
    } catch {
      toast('Status update failed', 'error');
    }
  };

  const onDragEnd = async (result) => {
    if (!result.destination || result.destination.index === result.source.index) return;
    const reordered = Array.from(destinations);
    const [moved] = reordered.splice(result.source.index, 1);
    reordered.splice(result.destination.index, 0, moved);
    setDestinations(reordered);
    try {
      await fetch(`${API_BASE}/destinations/reorder`, {
        method: 'PUT',
        headers: getAuthHeaders(),
        body: JSON.stringify({ orders: reordered.map((d, i) => ({ id: d._id, order: i })) }),
      });
      toast('Display order updated', 'success');
    } catch {
      toast('Failed to save order', 'error');
      fetchAll();
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    let created = 0;
    for (const deal of SAMPLE_DEALS) {
      try {
        const res = await fetch(`${API_BASE}/destinations`, {
          method: 'POST',
          headers: getAuthHeaders(),
          body: JSON.stringify(deal),
        });
        const json = await res.json();
        if (json.success) created++;
      } catch { /* skip */ }
    }
    toast(`Seeded ${created} sample promotional deal(s)`, 'success');
    setSeeding(false);
    fetchAll();
  };

  const totalClicks = destinations.reduce((acc, d) => acc + (Number(d.clicks) || 0), 0);
  const liveCount = destinations.filter((d) => getPromoStatus(d) === 'live').length;

  return (
    <div className="space-y-5">
      {/* Header & Summary */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900 tracking-tight">Promotions &amp; Deals Studio</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Homepage offers dynamically linked to Hotel, Activity &amp; Transfer search with auto-applied coupons, countdowns &amp; click tracking.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSeed}
            disabled={seeding}
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl cursor-pointer disabled:opacity-50"
          >
            {seeding ? 'Seeding...' : 'Seed Sample Deals'}
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> New Promotion
          </button>
        </div>
      </div>

      {/* Quick KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total Deals</div>
          <div className="text-2xl font-black text-slate-900 mt-0.5">{destinations.length}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-600">Live Now</div>
          <div className="text-2xl font-black text-emerald-700 mt-0.5">{liveCount}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-amber-600">Spotlight</div>
          <div className="text-2xl font-black text-amber-600 mt-0.5">{destinations.filter((d) => d.isSpotlight).length}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-blue-600">Total Clicks</div>
          <div className="text-2xl font-black text-blue-700 mt-0.5">{totalClicks.toLocaleString()}</div>
        </div>
      </div>

      {/* Draggable List */}
      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-blue-600" /></div>
      ) : destinations.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-3">
          <Sparkles className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-700">No promotions yet — click "New Promotion" or "Seed Sample Deals".</p>
        </div>
      ) : (
        <DragDropContext onDragEnd={onDragEnd}>
          <Droppable droppableId="promotions-list">
            {(provided) => (
              <div ref={provided.innerRef} {...provided.droppableProps} className="space-y-2.5">
                {destinations.map((d, index) => {
                  const status = getPromoStatus(d);
                  const sBadge = STATUS_BADGE[status] || STATUS_BADGE.inactive;
                  const tBadge = TYPE_BADGE[d.promoType || 'hotel'] || TYPE_BADGE.hotel;
                  const TIcon = tBadge.Icon;
                  return (
                    <Draggable key={d._id} draggableId={d._id} index={index}>
                      {(drag) => (
                        <div
                          ref={drag.innerRef}
                          {...drag.draggableProps}
                          className="bg-white rounded-2xl border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center gap-3 hover:shadow-sm transition-shadow"
                        >
                          <div className="flex items-center gap-3 flex-1 min-w-0">
                            <span {...drag.dragHandleProps} className="text-slate-400 hover:text-slate-600 cursor-grab shrink-0">
                              <GripVertical className="w-4 h-4" />
                            </span>
                            <img src={resolveImg(d.image)} alt={d.promoTitle || d.name} className="w-20 h-14 rounded-xl object-cover bg-slate-100 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${sBadge.cls}`}>{sBadge.label}</span>
                                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${tBadge.cls}`}>
                                  <TIcon className="w-2.5 h-2.5" /> {tBadge.label}
                                </span>
                                {d.isSpotlight && (
                                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black">★ Spotlight</span>
                                )}
                                {d.couponCode && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                                    <Tag className="w-2.5 h-2.5" /> {d.couponCode}
                                  </span>
                                )}
                              </div>
                              <div className="text-sm font-bold text-slate-900 truncate mt-1">{d.promoTitle || d.name}</div>
                              <div className="text-[11px] text-slate-500 flex items-center gap-3 flex-wrap">
                                <span>{d.name}, {d.country}</span>
                                {d.startingPrice ? <strong className="text-slate-700">From {d.currency || 'PKR'} {Number(d.startingPrice).toLocaleString()}</strong> : null}
                                <span className="inline-flex items-center gap-1"><MousePointerClick className="w-3 h-3" /> {d.clicks || 0} clicks</span>
                                {d.promoEndDate && <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" /> Ends {new Date(d.promoEndDate).toLocaleDateString()}</span>}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                            <a
                              href={buildPromoTargetUrl(d)}
                              target="_blank"
                              rel="noreferrer"
                              title="Test Deep Link"
                              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(d)}
                              title={d.isActive ? 'Hide Promotion' : 'Activate Promotion'}
                              className={`p-2 rounded-lg border cursor-pointer ${d.isActive ? 'border-emerald-200 text-emerald-600 hover:bg-emerald-50' : 'border-slate-200 text-slate-400 hover:bg-slate-50'}`}
                            >
                              {d.isActive ? <CheckCircle className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(d)}
                              className="p-2 rounded-lg border border-slate-200 text-blue-600 hover:bg-blue-50 cursor-pointer"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteConfirm(d._id)}
                              className="p-2 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </Draggable>
                  );
                })}
                {provided.placeholder}
              </div>
            )}
          </Droppable>
        </DragDropContext>
      )}

      {/* Delete Confirm Modal */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-[100] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center gap-2 text-red-600 font-bold text-base">
              <AlertCircle className="w-5 h-5" /> Delete Promotion?
            </div>
            <p className="text-xs text-slate-600">This removes the offer from both the homepage and Destinations directory.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteConfirm(null)} className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 cursor-pointer">Cancel</button>
              <button type="button" onClick={() => handleDelete(deleteConfirm)} className="px-4 py-2 text-xs font-semibold rounded-lg bg-red-600 text-white cursor-pointer">Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Promotion Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[100] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
          <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900">{editingId ? 'Edit Promotion' : 'New Promotion'}</h3>
                <p className="text-xs text-slate-500">Connects straight into live search and Checkout auto-coupon engine.</p>
              </div>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-xs">
              {/* 1. Offer Identity & Media */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/40">
                <div className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">1. Offer Identity &amp; Media</div>
                <div className="flex flex-wrap gap-1.5">
                  {['hotel', 'activity', 'transfer'].map((t) => {
                    const m = TYPE_BADGE[t];
                    const TIcon = m.Icon;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => updateField('promoType', t)}
                        className={`px-3 py-1.5 rounded-lg font-bold inline-flex items-center gap-1.5 border cursor-pointer ${
                          form.promoType === t ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        <TIcon className="w-3.5 h-3.5" /> {m.label} Deal
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Destination Name *</label>
                    <input value={form.name} onChange={(e) => updateField('name', e.target.value)} placeholder="e.g. Dubai" className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                    {errors.name && <span className="text-red-600 text-[11px]">{errors.name}</span>}
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Country *</label>
                    <input value={form.country} onChange={(e) => updateField('country', e.target.value)} placeholder="e.g. United Arab Emirates" className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                    {errors.country && <span className="text-red-600 text-[11px]">{errors.country}</span>}
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 mb-1">Promo Headline (Shown on Home Card)</label>
                    <input value={form.promoTitle} onChange={(e) => updateField('promoTitle', e.target.value)} placeholder="e.g. Dubai Winter Luxury Escape" className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 mb-1">Short Offer Subtitle</label>
                    <input value={form.promoSubtitle} onChange={(e) => updateField('promoSubtitle', e.target.value)} placeholder="e.g. 5-star beachfront stays with instant confirmation." className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Promo Badge</label>
                    <input value={form.promoBadge} onChange={(e) => updateField('promoBadge', e.target.value)} placeholder="e.g. UP TO 20% OFF" className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">CTA Button Text</label>
                    <input value={form.ctaText} onChange={(e) => updateField('ctaText', e.target.value)} placeholder="Explore Deal" className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 mb-1">Cover Image * (Upload or URL)</label>
                    <div className="flex gap-2">
                      <input value={form.image} onChange={(e) => updateField('image', e.target.value)} placeholder="https://... or upload image" className="flex-1 px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                      <label className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer shrink-0">
                        {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />} Upload
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e.target.files?.[0])} />
                      </label>
                    </div>
                    {errors.image && <span className="text-red-600 text-[11px]">{errors.image}</span>}
                  </div>
                </div>
              </div>

              {/* 2. Pricing, Coupon & Scheduling */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/40">
                <div className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">2. Pricing, Auto-Coupon &amp; Schedule</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Starting Price (PKR)</label>
                    <input type="number" value={form.startingPrice} onChange={(e) => updateField('startingPrice', e.target.value)} placeholder="e.g. 28500" className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Original Price (Strike-through)</label>
                    <input type="number" value={form.originalPrice} onChange={(e) => updateField('originalPrice', e.target.value)} placeholder="e.g. 35600" className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Linked Coupon (Auto-Applied)</label>
                    <select value={form.couponCode} onChange={(e) => updateField('couponCode', e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                      <option value="">None (Display only)</option>
                      {coupons.map((c) => (
                        <option key={c._id || c.code} value={c.code}>
                          {c.code} ({c.discountType === 'percentage' ? `${c.discountValue}%` : `${c.currency || 'PKR'} ${c.discountValue}`})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Start Date (Optional)</label>
                    <input type="datetime-local" value={form.promoStartDate} onChange={(e) => updateField('promoStartDate', e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">End Date (Countdown + Auto-Hide)</label>
                    <input type="datetime-local" value={form.promoEndDate} onChange={(e) => updateField('promoEndDate', e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                  </div>
                  <div className="flex flex-col justify-end gap-2 pb-1">
                    <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                      <input type="checkbox" checked={Boolean(form.isSpotlight)} onChange={(e) => updateField('isSpotlight', e.target.checked)} className="rounded text-blue-600" />
                      ★ Featured Spotlight Banner
                    </label>
                    <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                      <input type="checkbox" checked={form.showCountdown !== false} onChange={(e) => updateField('showCountdown', e.target.checked)} className="rounded text-blue-600" />
                      Show Live Countdown
                    </label>
                  </div>
                </div>
              </div>

              {/* 3. Dynamic Booking Deep-Link Config */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/40">
                <div className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">3. Booking Deep-Link ({TYPE_BADGE[form.promoType]?.label})</div>
                {form.promoType === 'transfer' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">From Type</label>
                      <select value={form.bookingConfig.fromType} onChange={(e) => updateCfg('fromType', e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                        {['IATA', 'ATLAS', 'PORT', 'STATION', 'RESORT'].map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">From Code</label>
                      <input value={form.bookingConfig.fromCode} onChange={(e) => updateCfg('fromCode', e.target.value)} placeholder="DXB" className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">From Label</label>
                      <input value={form.bookingConfig.fromName} onChange={(e) => updateCfg('fromName', e.target.value)} placeholder="Dubai Airport (DXB)" className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">To Type</label>
                      <select value={form.bookingConfig.toType} onChange={(e) => updateCfg('toType', e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white">
                        {['ATLAS', 'IATA', 'PORT', 'STATION', 'RESORT'].map((t) => <option key={t} value={t}>{t}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">To Code</label>
                      <input value={form.bookingConfig.toCode} onChange={(e) => updateCfg('toCode', e.target.value)} placeholder="1" className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">To Label</label>
                      <input value={form.bookingConfig.toName} onChange={(e) => updateCfg('toName', e.target.value)} placeholder="Downtown Dubai" className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block font-bold text-slate-700 mb-1">Search City / Destination</label>
                      <input value={form.bookingConfig.destination} onChange={(e) => updateCfg('destination', e.target.value)} placeholder={form.name || 'Dubai'} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Offset Days</label>
                      <input type="number" min="1" value={form.bookingConfig.checkInOffsetDays} onChange={(e) => updateCfg('checkInOffsetDays', Number(e.target.value))} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Nights</label>
                      <input type="number" min="1" value={form.bookingConfig.nights} onChange={(e) => updateCfg('nights', Number(e.target.value))} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                    </div>
                    {form.promoType === 'hotel' && (
                      <>
                        <div className="sm:col-span-2">
                          <label className="block font-bold text-slate-700 mb-1">Specific Hotel Code (Optional direct deal)</label>
                          <input value={form.bookingConfig.hotelCode} onChange={(e) => updateCfg('hotelCode', e.target.value)} placeholder="e.g. 1067" className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white" />
                        </div>
                        <label className="flex items-center gap-2 font-semibold text-slate-700 pt-5 cursor-pointer">
                          <input type="checkbox" checked={Boolean(form.bookingConfig.luxuryOnly)} onChange={(e) => updateCfg('luxuryOnly', e.target.checked)} className="rounded text-blue-600" /> Luxury Only
                        </label>
                        <label className="flex items-center gap-2 font-semibold text-slate-700 pt-5 cursor-pointer">
                          <input type="checkbox" checked={Boolean(form.bookingConfig.freeCancellationOnly)} onChange={(e) => updateCfg('freeCancellationOnly', e.target.checked)} className="rounded text-blue-600" /> Free Cancel
                        </label>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* 4. Collapsible SEO & Rich Destination Content */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setSeoOpen((o) => !o)}
                  className="w-full px-4 py-3 flex items-center justify-between bg-slate-50 font-bold text-slate-700 cursor-pointer"
                >
                  <span className="uppercase tracking-wider text-[11px]">4. SEO &amp; Destination Page Content (Optional)</span>
                  <ChevronDown className={`w-4 h-4 transition-transform ${seoOpen ? 'rotate-180' : ''}`} />
                </button>
                {seoOpen && (
                  <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Continent</label>
                      <select value={form.continent} onChange={(e) => updateField('continent', e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                        <option value="">Select...</option>
                        {CONTINENTS.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Legacy Tag</label>
                      <input value={form.tag} onChange={(e) => updateField('tag', e.target.value)} placeholder="e.g. Trending" className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-bold text-slate-700 mb-1">SEO Meta Title</label>
                      <input value={form.seo?.metaTitle || ''} onChange={(e) => updateField('seo', { ...form.seo, metaTitle: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-bold text-slate-700 mb-1">SEO Meta Description</label>
                      <textarea rows={2} value={form.seo?.metaDescription || ''} onChange={(e) => updateField('seo', { ...form.seo, metaDescription: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between bg-slate-50 shrink-0">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input type="checkbox" checked={Boolean(form.isActive)} onChange={(e) => updateField('isActive', e.target.checked)} className="rounded text-blue-600" />
                Active on Storefront
              </label>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-white cursor-pointer">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-bold rounded-xl bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editingId ? 'Save Changes' : 'Create Promotion'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default DestinationManagement;
