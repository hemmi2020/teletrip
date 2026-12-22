import React, { useState, useEffect } from 'react';
import { Users, Plus, Trash2, Mail, Phone } from 'lucide-react';

const STORAGE_KEY = 'telitrip_saved_travelers';

const SavedTravelersCard = () => {
  const [travelers, setTravelers] = useState([]);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', phone: '', relation: 'Family' });

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      if (Array.isArray(saved)) setTravelers(saved);
    } catch {
      setTravelers([]);
    }
  }, []);

  const persist = (next) => {
    setTravelers(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const handleAdd = (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const next = [
      ...travelers,
      {
        id: `${Date.now()}`,
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        relation: form.relation || 'Companion',
      },
    ];
    persist(next);
    setForm({ name: '', email: '', phone: '', relation: 'Family' });
    setAdding(false);
  };

  const handleRemove = (id) => {
    persist(travelers.filter((t) => t.id !== id));
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">Saved Travelers</h3>
            <p className="text-xs text-slate-500">Save frequent guests for faster checkout autofill</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setAdding(!adding)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          {adding ? 'Cancel' : 'Add Traveler'}
        </button>
      </div>

      {adding && (
        <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
          <input
            type="text"
            required
            placeholder="Full Name *"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          />
          <input
            type="email"
            placeholder="Email (optional)"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          />
          <input
            type="tel"
            placeholder="Phone (optional)"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          />
          <div className="flex gap-2">
            <select
              value={form.relation}
              onChange={(e) => setForm({ ...form, relation: e.target.value })}
              className="flex-1 px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="Family">Family</option>
              <option value="Colleague">Colleague</option>
              <option value="Friend">Friend</option>
            </select>
            <button
              type="submit"
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              Save
            </button>
          </div>
        </form>
      )}

      {travelers.length === 0 ? (
        <p className="text-xs text-slate-500 py-3">
          No saved travelers yet. Add family members or colleagues to speed up future bookings.
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {travelers.map((t) => (
            <div key={t.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-1.5">
                  <p className="text-xs font-bold text-slate-900 truncate">{t.name}</p>
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                    {t.relation}
                  </span>
                </div>
                {t.email && (
                  <p className="text-[11px] text-slate-600 flex items-center gap-1 truncate">
                    <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                    <span className="truncate">{t.email}</span>
                  </p>
                )}
                {t.phone && (
                  <p className="text-[11px] text-slate-600 flex items-center gap-1">
                    <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>{t.phone}</span>
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => handleRemove(t.id)}
                title="Remove traveler"
                className="p-1 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default SavedTravelersCard;
