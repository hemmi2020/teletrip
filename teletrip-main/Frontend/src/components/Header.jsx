import React, { useState, useContext, useEffect, useRef } from "react";
import { NavLink, useNavigate, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import logo from "../images/Telitrip-Logo.png";
import { SlideOutCart, AuthModal, useCart } from './CartSystem';
import { UserDataContext } from './CartSystem';
import BottomNavBar from './BottomNavBar';
import HeaderSearchModal from './HeaderSearchModal';
import { getOnBehalfUser, clearOnBehalfUser, getOnBehalfDisplayName } from '../utils/onBehalfSession';
import { useSiteSettings, resolveAssetUrl } from '../context/SiteSettingsContext';
import { useCurrency, SUPPORTED_DISPLAY_CURRENCIES } from '../context/CurrencyContext';
import { X, ShoppingCart, Phone, User, LogOut, Globe, MessageSquare, Search } from 'lucide-react';

const Header = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { siteSettings } = useSiteSettings();
  const { displayCurrency, setDisplayCurrency } = useCurrency();
  const showCurrencySwitcher = siteSettings?.general?.enableCurrencySwitcher !== false;
  const headerLogoSrc = siteSettings?.branding?.headerLogoUrl
    ? resolveAssetUrl(siteSettings.branding.headerLogoUrl)
    : logo;
  const headerLogoHeight = siteSettings?.branding?.logoHeightPx || 44;
  const desktopNavItems = (siteSettings?.menus?.headerNav || []).filter(
    (i) => i && i.visible !== false && (i.placement === 'desktop' || i.placement === 'both')
  );
  const mobileNavItems = (siteSettings?.menus?.headerNav || []).filter(
    (i) => i && i.visible !== false && (i.placement === 'mobile' || i.placement === 'both' || !i.placement)
  );
  const supportPhoneLabel = siteSettings?.general?.supportPhone || '+92 300 1234567';
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [searchReachedHeader, setSearchReachedHeader] = useState(false);
  const [onBehalfUser, setOnBehalfUserState] = useState(() => getOnBehalfUser());
  useEffect(() => {
    const sync = () => setOnBehalfUserState(getOnBehalfUser());
    window.addEventListener('onBehalfChanged', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('onBehalfChanged', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  const { user, setUser } = useContext(UserDataContext);
  const { getTotalItems, items: cartItems, getTotalPrice } = useCart();

  // Listen for search form physically reaching the header pill
  useEffect(() => {
    const handler = (e) => setSearchReachedHeader(Boolean(e.detail?.reached));
    window.addEventListener('heroSearchReachedHeader', handler);
    return () => window.removeEventListener('heroSearchReachedHeader', handler);
  }, []);

  const isHomePage = location.pathname === '/' || location.pathname === '/home';
  const showSearchIcon = isHomePage ? false : scrolled;

  // Listen for open search modal event
  useEffect(() => {
    const handler = () => setIsSearchModalOpen(true);
    window.addEventListener('openHeaderSearch', handler);
    return () => window.removeEventListener('openHeaderSearch', handler);
  }, []);

  // Track scroll — pill becomes frosted glass after 60px
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => { setIsMobileMenuOpen(false); }, [location.pathname]);

  useEffect(() => {
    document.body.style.overflow = isMobileMenuOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [isMobileMenuOpen]);

  useEffect(() => {
    const handler = () => setIsCartOpen(true);
    window.addEventListener('openCart', handler);
    return () => window.removeEventListener('openCart', handler);
  }, []);

  useEffect(() => {
    const handler = () => setShowAuthModal(true);
    window.addEventListener('openAuthModal', handler);
    return () => window.removeEventListener('openAuthModal', handler);
  }, []);

  const handleAccountClick = () => {
    if (user?.email) navigate("/account");
    else setShowAuthModal(true);
  };
  const handleAuthSuccess = () => {
    setShowAuthModal(false);
    window.dispatchEvent(new CustomEvent("authSuccess"));
    navigate("/account");
  };
  const handleLogout = () => {
    setUser(null);
    localStorage.removeItem('token');
    localStorage.removeItem('userData');
    navigate('/home');
  };
  const handleProceedToCheckout = () => {
    const token = localStorage.getItem('token');
    if (!user && !token) { setShowAuthModal(true); return; }
    if (user && !token) { setShowAuthModal(true); return; }
    setIsCartOpen(false);
    if (!cartItems?.length) return;
    navigate('/checkout', { state: { cartItems, totalAmount: getTotalPrice(), fromCart: true } });
  };

  // Pill style: solid white at top, frosted glass when scrolled
  const pillStyle = scrolled ? {
    background: 'rgba(255,255,255,0.72)',
    backdropFilter: 'blur(20px)',
    WebkitBackdropFilter: 'blur(20px)',
    borderRadius: 50,
    border: '1px solid rgba(255,255,255,0.5)',
    boxShadow: '0 4px 32px rgba(0,0,0,0.10)',
    transition: 'all 0.3s ease',
  } : {
    background: '#ffffff',
    borderRadius: 50,
    border: '1px solid rgba(0,0,0,0.07)',
    boxShadow: '0 2px 20px rgba(0,0,0,0.08)',
    transition: 'all 0.3s ease',
  };

  // Header position: starts lower (pt-6), becomes sticky at top when scrolled
  const headerClass = scrolled
    ? 'fixed left-0 right-0 z-[100] flex justify-center px-3 sm:px-6 pt-3 sm:pt-4 pointer-events-none'
    : 'fixed left-0 right-0 z-[100] flex justify-center px-3 sm:px-6 pt-6 sm:pt-8 pointer-events-none';

  return (
    <>
      <style>{`
        @keyframes headerPillBounceIn {
          0% {
            transform: scale(0.85) translateY(-10px);
            opacity: 0;
          }
          60% {
            transform: scale(1.03) translateY(2px);
            opacity: 1;
          }
          100% {
            transform: scale(1) translateY(0);
            opacity: 1;
          }
        }
        .header-pill-bounce {
          animation: headerPillBounceIn 800ms cubic-bezier(0.34, 1.56, 0.64, 1) both;
        }
      `}</style>
      {onBehalfUser && (
        <div
          className="fixed left-0 right-0 z-[110] bg-[#0f172a] text-white px-3 sm:px-6 h-9 flex items-center justify-between gap-3 text-[11px] sm:text-xs shadow-sm"
          style={{ top: 'var(--announcement-h, 0px)' }}
        >
          <span className="truncate font-medium">
            Booking on behalf of: <strong className="text-blue-300">{getOnBehalfDisplayName(onBehalfUser)}</strong>{' '}
            <span className="hidden sm:inline text-slate-300">({onBehalfUser.email})</span>
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/admin/dashboard?tab=bookings')}
              className="px-2.5 py-0.5 rounded-full bg-white/10 hover:bg-white/20 text-white font-semibold transition cursor-pointer"
            >
              Back to Admin
            </button>
            <button
              type="button"
              onClick={() => clearOnBehalfUser()}
              className="px-2.5 py-0.5 rounded-full bg-red-500/80 hover:bg-red-500 text-white font-semibold transition cursor-pointer"
            >
              Exit
            </button>
          </div>
        </div>
      )}
      <header className={headerClass} style={{ transition: 'padding 0.3s ease, top 0.2s ease', top: onBehalfUser ? 'calc(var(--announcement-h, 0px) + 36px)' : 'var(--announcement-h, 0px)' }}>
        <div
          data-testid="header-pill"
          className="header-pill-bounce pointer-events-auto w-full max-w-5xl flex items-center justify-between gap-3 py-2"
          style={{ ...pillStyle, paddingLeft: '20px', paddingRight: '12px' }}
        >
          {/* Logo — with left padding, full color */}
          <NavLink to="/home" className="flex-shrink-0 flex items-center pl-1">
            <img
              src={headerLogoSrc}
              alt={siteSettings?.general?.siteName || 'Telitrip'}
              style={{ height: `${headerLogoHeight}px` }}
              className="w-auto object-contain"
            />
          </NavLink>

          {/* CMS Desktop Nav Links */}
          {desktopNavItems.length > 0 && (
            <nav className="hidden md:flex items-center gap-1 mx-2">
              {desktopNavItems.map((item) =>
                /^https?:\/\//i.test(item.url) ? (
                  <a
                    key={item.id || item.url}
                    href={item.url}
                    target={item.openInNewTab ? '_blank' : undefined}
                    rel={item.openInNewTab ? 'noreferrer' : undefined}
                    className="px-3 py-1.5 rounded-full text-xs font-semibold text-gray-700 hover:bg-gray-100 hover:text-gray-900 transition-colors"
                  >
                    {item.label}
                  </a>
                ) : (
                  <NavLink
                    key={item.id || item.url}
                    to={item.url}
                    className={({ isActive }) =>
                      `px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                        isActive ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'
                      }`
                    }
                  >
                    {item.label}
                  </NavLink>
                )
              )}
            </nav>
          )}

          {/* Desktop Right */}
          <div className="hidden md:flex items-center gap-2 flex-shrink-0">
            {/* Search Icon Button with Blue Background (Takes over directly from hero search button and glides into pill) */}
            <AnimatePresence>
              {showSearchIcon && (
                <motion.button
                  type="button"
                  onClick={() => setIsSearchModalOpen(true)}
                  initial={{ opacity: 1, scale: 1.15, y: 32, x: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0, x: 0 }}
                  exit={{ opacity: 0, scale: 1.15, y: 32, x: 8 }}
                  transition={{ type: "spring", stiffness: 380, damping: 28 }}
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.95 }}
                  className="flex items-center justify-center rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow-sm hover:shadow-md transition-colors cursor-pointer shrink-0"
                  style={{ width: 36, height: 36, minHeight: 'unset' }}
                  title="Search Stays, Transfers & Experiences"
                  aria-label="Search"
                >
                  <Search className="w-4 h-4 text-white" />
                </motion.button>
              )}
            </AnimatePresence>

            {/* Currency Switcher (CMS toggleable) */}
            {showCurrencySwitcher && (
              <select
                aria-label="Display currency"
                value={displayCurrency}
                onChange={(e) => setDisplayCurrency(e.target.value)}
                className="px-2.5 py-1.5 rounded-full bg-gray-100 hover:bg-gray-200 text-[11px] font-bold text-gray-800 border-0 outline-none cursor-pointer transition-colors"
                style={{ minHeight: 'unset' }}
              >
                {SUPPORTED_DISPLAY_CURRENCIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            )}

            {/* Contact — phone icon with tooltip */}
            <NavLink
              to="/contact"
              className="relative group flex items-center justify-center rounded-full bg-gray-100 hover:bg-gray-200 transition-all"
              style={{ width: 36, height: 36, minHeight: 'unset' }}
              title="Contact Us"
            >
              <Phone className="w-4 h-4 text-gray-700" />
              <span className="absolute top-full mt-2 left-1/2 -translate-x-1/2 whitespace-nowrap bg-gray-900 text-white text-[11px] px-3 py-1.5 rounded-lg opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity shadow-lg">
                {supportPhoneLabel}
              </span>
            </NavLink>

            {/* Cart */}
            <button onClick={() => setIsCartOpen(true)} className="relative flex items-center justify-center rounded-full bg-gray-100 hover:bg-gray-200 transition-all" style={{ width: 36, height: 36, minHeight: 'unset' }}>
              <ShoppingCart className="w-4 h-4 text-gray-700" />
              {getTotalItems() > 0 && (
                <span className="absolute -top-0.5 -right-0.5 bg-blue-600 text-white text-[9px] font-bold rounded-full w-4 h-4 flex items-center justify-center leading-none">{getTotalItems()}</span>
              )}
            </button>

            {user?.email ? (
              <>
                {/* Dashboard — user icon + first name */}
                <button onClick={handleAccountClick} className="flex items-center gap-2 px-4 py-2 rounded-full transition-all hover:opacity-90" style={{ background: '#111827', minHeight: 'unset' }}>
                  <User className="w-4 h-4 text-white" />
                  <span className="text-[11px] font-bold tracking-widest uppercase text-white" style={{ letterSpacing: '0.08em' }}>
                    {user.fullname?.firstname || 'Account'}
                  </span>
                </button>
                {/* Logout icon */}
                <button onClick={handleLogout} className="flex items-center justify-center rounded-full bg-gray-100 hover:bg-red-50 transition-all group" style={{ width: 36, height: 36, minHeight: 'unset' }} title="Logout">
                  <LogOut className="w-4 h-4 text-gray-500 group-hover:text-red-500 transition-colors" />
                </button>
              </>
            ) : (
              <button onClick={handleAccountClick} className="px-5 py-2 text-[11px] font-bold tracking-widest uppercase text-white rounded-full transition-all hover:opacity-90" style={{ background: '#111827', minHeight: 'unset', letterSpacing: '0.08em' }}>
                Join Us
              </button>
            )}
          </div>

          {/* Mobile */}
          <div className="flex md:hidden items-center gap-2 flex-shrink-0">
            {/* Mobile Search Icon Button with Blue Background (Takes over from hero search button and glides into pill) */}
            <AnimatePresence>
              {showSearchIcon && (
                <motion.button
                  type="button"
                  onClick={() => setIsSearchModalOpen(true)}
                  initial={{ opacity: 1, scale: 1.15, y: 28, x: 6 }}
                  animate={{ opacity: 1, scale: 1, y: 0, x: 0 }}
                  exit={{ opacity: 0, scale: 1.15, y: 28, x: 6 }}
                  transition={{ type: "spring", stiffness: 380, damping: 28 }}
                  whileTap={{ scale: 0.95 }}
                  className="flex items-center justify-center rounded-full bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-colors cursor-pointer shrink-0"
                  style={{ width: 38, height: 38, minHeight: 'unset' }}
                  title="Search"
                  aria-label="Search"
                >
                  <Search className="w-4 h-4 text-white" />
                </motion.button>
              )}
            </AnimatePresence>

            <button onClick={() => setIsCartOpen(true)} className="relative flex items-center justify-center rounded-full bg-gray-100" style={{ width: 38, height: 38, minHeight: 'unset' }}>
              <ShoppingCart className="w-4 h-4 text-gray-700" />
              {getTotalItems() > 0 && (
                <span className="absolute -top-0.5 -right-0.5 bg-blue-600 text-white text-[9px] font-bold rounded-full w-4 h-4 flex items-center justify-center leading-none">{getTotalItems()}</span>
              )}
            </button>
            <button onClick={() => setIsMobileMenuOpen(o => !o)} className="flex items-center justify-center rounded-full transition-all" style={{ width: 38, height: 38, minHeight: 'unset', border: '2px solid #f59e0b', background: 'rgba(245,158,11,0.08)' }} aria-label="Toggle menu">
              {isMobileMenuOpen ? <X className="w-4 h-4 text-gray-800" /> : (
                <svg width="16" height="11" viewBox="0 0 16 11" fill="none">
                  <rect y="0" width="16" height="2" rx="1" fill="#1a1a2e" />
                  <rect y="4.5" width="16" height="2" rx="1" fill="#1a1a2e" />
                  <rect y="9" width="16" height="2" rx="1" fill="#1a1a2e" />
                </svg>
              )}
            </button>
          </div>
        </div>
      </header>
      {/* Spacer so the fixed header never hides the first section on inner pages (mobile & desktop) */}
      {!isHomePage && (
        <div className="h-[88px] sm:h-[104px] w-full shrink-0" aria-hidden="true" />
      )}

      {/* Mobile Menu — z-[101] to sit above header pill */}
      <div className={`fixed inset-0 z-[101] flex flex-col transition-all duration-300 md:hidden ${isMobileMenuOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`} style={{ background: 'rgba(15,23,42,0.97)', backdropFilter: 'blur(20px)' }}>
        {/* Close button — top right, no duplicate pill */}
        <div className="flex justify-end px-5 pt-5 flex-shrink-0">
          <button onClick={() => setIsMobileMenuOpen(false)} className="flex items-center justify-center rounded-full" style={{ width: 40, height: 40, minHeight: 'unset', border: '2px solid rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.08)' }}>
            <X className="w-4.5 h-4.5 text-white" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto px-6 pt-8 pb-4">
          {/* Brand tagline */}
          <div className="mb-8">
            <p className="text-2xl font-bold text-white leading-tight" style={{ letterSpacing: '-0.03em' }}>
              Hotels. Transfers.<br />Experiences.
            </p>
            <p className="text-white/40 text-sm mt-2">All in one place, at the best price.</p>
          </div>

          {/* Quick links (CMS managed) */}
          <div className="space-y-1">
            {mobileNavItems.map((item) =>
              /^https?:\/\//i.test(item.url) ? (
                <a
                  key={item.id || item.url}
                  href={item.url}
                  target={item.openInNewTab ? '_blank' : undefined}
                  rel={item.openInNewTab ? 'noreferrer' : undefined}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="flex items-center gap-3 px-4 py-3.5 rounded-xl text-[14px] font-medium transition-all text-white/60 hover:text-white hover:bg-white/8"
                >
                  <Globe className="w-4 h-4" />
                  {item.label}
                </a>
              ) : (
                <NavLink
                  key={item.id || item.url}
                  to={item.url}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-4 py-3.5 rounded-xl text-[14px] font-medium transition-all ${
                      isActive ? 'bg-white/15 text-white' : 'text-white/60 hover:text-white hover:bg-white/8'
                    }`
                  }
                >
                  <Globe className="w-4 h-4" />
                  {item.label}
                </NavLink>
              )
            )}
          </div>

          {/* Stats */}
          <div className="mt-8 grid grid-cols-3 gap-3">
            <div className="text-center">
              <div className="text-xl font-bold text-white">250K+</div>
              <div className="text-[10px] text-white/30 uppercase tracking-wider">Hotels</div>
            </div>
            <div className="text-center">
              <div className="text-xl font-bold text-white">190+</div>
              <div className="text-[10px] text-white/30 uppercase tracking-wider">Countries</div>
            </div>
            <div className="text-center">
              <div className="text-xl font-bold text-white">24/7</div>
              <div className="text-[10px] text-white/30 uppercase tracking-wider">Support</div>
            </div>
          </div>
        </nav>
        <div className="flex-shrink-0 px-6 pb-24 pt-4 space-y-3">
          {user?.email ? (
            <>
              <button onClick={() => { handleAccountClick(); setIsMobileMenuOpen(false); }} className="w-full py-3.5 rounded-2xl text-[13px] font-bold tracking-widest uppercase text-white bg-white/15 hover:bg-white/25 transition-all flex items-center justify-center gap-2" style={{ minHeight: 'unset', letterSpacing: '0.08em' }}>
                <User className="w-4 h-4" />
                {user.fullname?.firstname || 'Account'}
              </button>
              <button onClick={() => { handleLogout(); setIsMobileMenuOpen(false); }} className="w-full py-3.5 rounded-2xl text-[13px] font-semibold text-white/60 hover:text-red-400 transition-all flex items-center justify-center gap-2" style={{ minHeight: 'unset' }}>
                <LogOut className="w-4 h-4" />
                Logout
              </button>
            </>
          ) : (
            <button onClick={() => { handleAccountClick(); setIsMobileMenuOpen(false); }} className="w-full py-3.5 rounded-2xl text-[13px] font-bold tracking-widest uppercase text-white transition-all" style={{ background: 'rgba(37,99,235,0.8)', minHeight: 'unset', letterSpacing: '0.08em' }}>Join Us</button>
          )}
        </div>
      </div>

      <SlideOutCart isOpen={isCartOpen} onClose={() => setIsCartOpen(false)} onProceedToCheckout={handleProceedToCheckout} />
      <AuthModal isOpen={showAuthModal} onClose={() => setShowAuthModal(false)} onAuthSuccess={handleAuthSuccess} defaultTab="login" returnUrl={location.pathname} />
      {isSearchModalOpen && (
        <HeaderSearchModal isOpen={isSearchModalOpen} onClose={() => setIsSearchModalOpen(false)} />
      )}
      <BottomNavBar />
    </>
  );
};

export default Header;
