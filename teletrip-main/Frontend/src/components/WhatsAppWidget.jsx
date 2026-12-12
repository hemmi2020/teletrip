import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { X, Send } from 'lucide-react';
import { getApiUrl } from '../utils/apiConfig';

const WhatsAppIcon = ({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 32 32"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M16.004 3C8.832 3 3 8.828 3 16c0 2.333.619 4.588 1.791 6.564L3.027 29l6.597-1.727A12.94 12.94 0 0 0 16.004 29C23.172 29 29 23.172 29 16S23.172 3 16.004 3Zm0 23.62c-2.064 0-4.084-.564-5.844-1.632l-.42-.252-3.914 1.024 1.046-3.816-.273-.437A10.556 10.556 0 0 1 5.38 16c0-5.855 4.765-10.62 10.624-10.62 5.855 0 10.62 4.765 10.62 10.62 0 5.855-4.765 10.62-10.62 10.62Zm5.825-7.953c-.32-.16-1.894-.934-2.187-1.041-.293-.107-.507-.16-.72.16-.214.32-.827 1.041-1.014 1.254-.186.214-.373.24-.693.08-.32-.16-1.35-.498-2.572-1.588-.951-.848-1.593-1.896-1.78-2.216-.186-.32-.02-.493.14-.652.144-.144.32-.373.48-.56.16-.187.213-.32.32-.533.106-.214.053-.4-.027-.56-.08-.16-.72-1.734-.987-2.375-.26-.624-.524-.54-.72-.55l-.613-.01c-.214 0-.56.08-.854.4-.293.32-1.12 1.094-1.12 2.668s1.147 3.095 1.307 3.308c.16.214 2.257 3.446 5.468 4.832.764.33 1.36.527 1.825.675.767.244 1.465.21 2.017.127.615-.092 1.894-.774 2.16-1.521.267-.748.267-1.388.187-1.522-.08-.133-.294-.213-.614-.373Z" />
  </svg>
);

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
  const posClass = (isLeft || isCheckoutPage)
    ? `${isLeft ? 'left-4 md:left-5' : 'right-4 md:left-5 md:right-auto'} bottom-[calc(76px+env(safe-area-inset-bottom,12px))] md:bottom-5`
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
                <WhatsAppIcon className="w-5 h-5 text-white" />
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
        className="group w-12 h-12 sm:w-13 sm:h-13 flex items-center justify-center bg-[#25D366] hover:bg-[#1ebe5d] text-white rounded-full shadow-lg hover:shadow-xl transition-all duration-200 cursor-pointer"
        aria-label="Chat on WhatsApp"
        title="Chat on WhatsApp"
      >
        <WhatsAppIcon className="w-6 h-6 sm:w-7 sm:h-7" />
      </button>
    </div>
  );
};

export default WhatsAppWidget;
