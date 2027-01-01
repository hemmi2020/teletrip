import React, { useState } from 'react';
import { Tag, X, Sparkles } from 'lucide-react';
import { getActivePromo, clearActivePromo } from '../utils/promoSession';

export default function ActivePromoBanner({ className = '' }) {
  const [promo, setPromo] = useState(() => getActivePromo());

  if (!promo?.code) return null;

  const handleDismiss = () => {
    clearActivePromo();
    setPromo(null);
  };

  return (
    <div
      className={`rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50 via-sky-50 to-indigo-50 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs ${className}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
          <Sparkles className="w-3.5 h-3.5" />
        </div>
        <div className="min-w-0">
          <div className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
            <span>Offer Active</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-extrabold tracking-wide">
              <Tag className="w-2.5 h-2.5" /> {promo.code}
            </span>
            {promo.badge && (
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-full">
                {promo.badge}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-600 truncate">
            {promo.title ? `${promo.title} — ` : ''}Promo code will be applied automatically at Checkout.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss promo banner"
        className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-white/70 cursor-pointer shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
