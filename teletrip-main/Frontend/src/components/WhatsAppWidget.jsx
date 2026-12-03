import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { MessageCircle, X, Send } from 'lucide-react';
import { getApiUrl } from '../utils/apiConfig';

const WhatsAppWidget = () => {
  const location = useLocation();
  const [settings, setSettings] = useState(null);
  const [isOpen, setIsOpen] = useState(false);
  const [customMsg, setCustomMsg] = useState('');

  useEffect(() => {
    let mounted = true;
    const loadSettings = async () => {
      try {
        const res = await fetch(`${getApiUrl()}/settings/whatsapp`);
        if (res.ok) {
          const json = await res.json();
          if (mounted && json.success && json.data) {
            setSettings(json.data);
            setCustomMsg(json.data.defaultMessage || '');
          }
        }
      } catch (_err) {
        // Silently ignore if settings endpoint unavailable
      }
    };
    loadSettings();
    return () => { mounted = false; };
  }, []);

  // Hide on admin routes or if disabled / no phone or chatUrl configured
  if (location.pathname.startsWith('/admin')) return null;
  if (!settings || !settings.enabled || (!settings.phoneNumber && !settings.chatUrl)) return null;

  const cleanPhone = (settings.phoneNumber || '').replace(/[^0-9]/g, '');
  if (!cleanPhone && !settings.chatUrl) return null;

  const isLeft = settings.position === 'bottom-left';
  const isCheckoutPage = location.pathname.startsWith('/checkout');
  const hasMobileFilterFab = ['/hotels', '/hotel-search-results', '/activities', '/activity-search-results', '/transfers'].some((p) =>
    location.pathname.startsWith(p)
  );
  const posClass = (isLeft || isCheckoutPage)
    ? `${isLeft ? 'left-4 md:left-5' : 'right-4 md:left-5 md:right-auto'} bottom-[calc(76px+env(safe-area-inset-bottom,12px))] md:bottom-5`
    : hasMobileFilterFab
      ? 'right-4 bottom-[calc(128px+env(safe-area-inset-bottom,12px))] lg:right-5 lg:bottom-5'
      : 'right-4 bottom-[calc(76px+env(safe-area-inset-bottom,12px))] md:right-5 md:bottom-5';

  const handleOpenWhatsApp = () => {
    const text = encodeURIComponent(customMsg || settings.defaultMessage || 'Hello!');
    if (settings.chatUrl) {
      const sep = settings.chatUrl.includes('?') ? '&' : '?';
      window.open(`${settings.chatUrl}${sep}text=${text}`, '_blank', 'noopener,noreferrer');
    } else {
      window.open(`https://wa.me/${cleanPhone}?text=${text}`, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div className={`fixed ${posClass} z-[125] flex flex-col ${isLeft ? 'items-start' : 'items-end'} gap-2`}>
      {isOpen && (
        <div className="w-[calc(100vw-2rem)] sm:w-80 max-w-xs bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-200">
          <div className="bg-[#075E54] text-white px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-full bg-[#25D366] flex items-center justify-center">
                <MessageCircle className="w-5 h-5 text-white" />
              </div>
              <div>
                <p className="text-sm font-bold leading-tight">{settings.businessName || 'Telitrip Support'}</p>
                <p className="text-[11px] text-emerald-100">Typically replies in minutes</p>
              </div>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              className="p-1 rounded-full hover:bg-white/10 transition-colors"
              aria-label="Close WhatsApp chat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-4 bg-[#ECE5DD]/50 space-y-3">
            <div className="bg-white rounded-lg rounded-tl-none p-3 shadow-sm text-xs text-gray-800">
              {settings.greetingText || 'Hi there! How can we help you with your travel plans today?'}
            </div>
            <textarea
              rows={2}
              value={customMsg}
              onChange={(e) => setCustomMsg(e.target.value)}
              placeholder="Type your message..."
              className="w-full text-xs p-2.5 rounded-lg border border-gray-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#25D366] resize-none"
            />
            <button
              onClick={handleOpenWhatsApp}
              className="w-full py-2.5 px-4 bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-bold rounded-lg flex items-center justify-center gap-2 shadow-sm transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              Start WhatsApp Chat
            </button>
          </div>
        </div>
      )}

      <button
        onClick={() => setIsOpen((prev) => !prev)}
        className="group flex items-center gap-2.5 bg-[#25D366] hover:bg-[#1ebe5d] text-white p-3 sm:px-4 sm:py-3 rounded-full shadow-lg hover:shadow-xl transition-all duration-200 cursor-pointer"
        aria-label="Chat on WhatsApp"
      >
        <MessageCircle className="w-6 h-6" />
        <span className="hidden sm:inline text-xs font-bold pr-1">
          {settings.greetingText || 'Chat with us'}
        </span>
      </button>
    </div>
  );
};

export default WhatsAppWidget;
