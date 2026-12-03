import React from 'react';
import { Link } from 'react-router-dom';
import { Mail, Phone, MapPin } from 'lucide-react';
import logo from '../images/Telitrip-Logo.png';

const Footer = () => {
  const quickLinks = [
    { text: 'Home', href: '/home' },
    { text: 'About Us', href: '/about' },
    { text: 'Contact', href: '/contact' },
    { text: 'FAQs', href: '/faqs' },
  ];

  const legalLinks = [
    { text: 'Privacy Policy', href: '/privacy-policy' },
    { text: 'Terms & Conditions', href: '/terms' },
    { text: 'Cancellation Policy', href: '/cancellation-policy' },
  ];

  return (
    <footer className="bg-gray-50 relative overflow-hidden">
      {/* ── Mobile Footer — dark, minimal, centered ── */}
      <div className="md:hidden relative overflow-hidden" style={{ background: '#0f172a' }}>
        <div className="relative px-6 pt-8 pb-10 text-center">
          {/* Logo */}
          <Link to="/home" className="inline-flex items-center justify-center gap-2 mb-3">
            <svg viewBox="0 0 36 36" className="h-9 w-9 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <defs>
                <linearGradient id="telitripFooterMobileGrad" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#2563eb" />
                  <stop offset="100%" stopColor="#042770" />
                </linearGradient>
              </defs>
              <rect width="36" height="36" rx="10" fill="url(#telitripFooterMobileGrad)" />
              <path d="M18 7L8 16h3.5v11h13V16H28L18 7zm0 5.2l4.5 4.3V24h-9v-7.5L18 12.2z" fill="#ffffff" />
            </svg>
            <span className="text-xl font-black tracking-tight leading-none">
              <span className="text-white">Teli</span>
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#60a5fa] to-[#2563eb]">trip</span>
              <span className="text-white/60 font-bold text-base">.com</span>
            </span>
          </Link>
          <p className="text-white/30 text-[11px] mb-7 max-w-[220px] mx-auto leading-relaxed">
            Hotel · Activities · Transfers<br />Best rates, guaranteed.
          </p>

          {/* Links — single row, dot-separated */}
          <div className="flex items-center justify-center flex-wrap gap-x-1.5 gap-y-1 mb-6">
            {[...quickLinks, ...legalLinks].map((link, i, arr) => (
              <span key={i} className="flex items-center">
                <Link to={link.href} className="text-white/40 text-[11px] hover:text-white/70 transition-colors">{link.text}</Link>
                {i < arr.length - 1 && <span className="text-white/15 mx-1.5">·</span>}
              </span>
            ))}
          </div>

          {/* Contact + Social — single row */}
          <div className="flex items-center justify-center gap-4 mb-7">
            <a href="mailto:support@telitrip.com" className="text-white/35 hover:text-white/60 transition-colors" style={{ minHeight: 'unset' }}>
              <Mail className="w-4 h-4" style={{ strokeWidth: 1.5 }} />
            </a>
            <a href="tel:+923001234567" className="text-white/35 hover:text-white/60 transition-colors" style={{ minHeight: 'unset' }}>
              <Phone className="w-4 h-4" style={{ strokeWidth: 1.5 }} />
            </a>
            <a href="#facebook" className="text-white/35 hover:text-white/60 transition-colors" style={{ minHeight: 'unset' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M18 2h-3a5 5 0 00-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 011-1h3z" /></svg>
            </a>
            <a href="#instagram" className="text-white/35 hover:text-white/60 transition-colors" style={{ minHeight: 'unset' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="2" width="20" height="20" rx="5" ry="5" /><circle cx="12" cy="12" r="5" /><circle cx="17.5" cy="6.5" r="1.5" fill="currentColor" stroke="none" /></svg>
            </a>
          </div>

          {/* Copyright — subtle */}
          <div className="pt-5 border-t border-white/[0.06]">
            <p className="text-white/20 text-[10px]">
              &copy; {new Date().getFullYear()} TELITRIP
            </p>
          </div>
        </div>
      </div>

      {/* Desktop Footer */}
      <div className="hidden md:block max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 pb-8 relative">
        {/* Main grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10 lg:gap-8 mb-14">

          {/* Brand */}
          <div className="sm:col-span-2 lg:col-span-1">
            <Link to="/home" className="inline-flex items-center gap-2 mb-5">
              <svg viewBox="0 0 36 36" className="h-9 w-9 shrink-0" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                <defs>
                  <linearGradient id="telitripFooterGrad" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#2563eb" />
                    <stop offset="100%" stopColor="#042770" />
                  </linearGradient>
                </defs>
                <rect width="36" height="36" rx="10" fill="url(#telitripFooterGrad)" />
                <path d="M18 7L8 16h3.5v11h13V16H28L18 7zm0 5.2l4.5 4.3V24h-9v-7.5L18 12.2z" fill="#ffffff" />
              </svg>
              <span className="text-xl font-black tracking-tight leading-none">
                <span className="text-slate-900">Teli</span>
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#2563eb] to-[#042770]">trip</span>
                <span className="text-slate-500 font-bold text-base">.com</span>
              </span>
            </Link>
            <p className="text-gray-500 text-sm leading-relaxed mb-5 max-w-xs">
              Compare hotels, activities and transfers across the globe. Best rates, guaranteed.
            </p>
            {/* Social — Facebook + Instagram only */}
            <div className="flex items-center gap-3">
              <a href="#facebook" className="w-9 h-9 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-400 hover:text-blue-600 hover:border-blue-200 hover:shadow-sm transition-all duration-200" style={{ minHeight: 'unset' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M18 2h-3a5 5 0 00-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 011-1h3z" />
                </svg>
              </a>
              <a href="#instagram" className="w-9 h-9 rounded-full bg-white border border-gray-200 flex items-center justify-center text-gray-400 hover:text-pink-500 hover:border-pink-200 hover:shadow-sm transition-all duration-200" style={{ minHeight: 'unset' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                  <circle cx="12" cy="12" r="5" />
                  <circle cx="17.5" cy="6.5" r="1.5" fill="currentColor" stroke="none" />
                </svg>
              </a>
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h4 className="text-gray-900 font-semibold text-sm mb-4" style={{ letterSpacing: '-0.01em' }}>Quick Links</h4>
            <ul className="space-y-2.5">
              {quickLinks.map((link, i) => (
                <li key={i}>
                  <Link to={link.href} className="text-gray-500 hover:text-blue-600 text-sm transition-colors duration-200">{link.text}</Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Legal */}
          <div>
            <h4 className="text-gray-900 font-semibold text-sm mb-4" style={{ letterSpacing: '-0.01em' }}>Legal</h4>
            <ul className="space-y-2.5">
              {legalLinks.map((link, i) => (
                <li key={i}>
                  <Link to={link.href} className="text-gray-500 hover:text-blue-600 text-sm transition-colors duration-200">{link.text}</Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h4 className="text-gray-900 font-semibold text-sm mb-4" style={{ letterSpacing: '-0.01em' }}>Contact</h4>
            <div className="space-y-3">
              <a href="mailto:support@telitrip.com" className="flex items-center gap-2.5 text-gray-500 hover:text-blue-600 text-sm transition-colors">
                <Mail className="w-4 h-4 flex-shrink-0" style={{ strokeWidth: 1.5 }} />
                support@telitrip.com
              </a>
              <a href="tel:+923001234567" className="flex items-center gap-2.5 text-gray-500 hover:text-blue-600 text-sm transition-colors">
                <Phone className="w-4 h-4 flex-shrink-0" style={{ strokeWidth: 1.5 }} />
                +92 300 1234567
              </a>
              <div className="flex items-start gap-2.5 text-gray-500 text-sm">
                <MapPin className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ strokeWidth: 1.5 }} />
                Islamabad, Pakistan
              </div>
            </div>
          </div>
        </div>

        {/* Divider */}
        <div className="w-full h-px bg-gray-200 mb-6" />

        {/* Copyright — pill style */}
        <div className="flex justify-center">
          <p className="inline-block px-6 py-2.5 text-[12px] text-gray-500 text-center sm:whitespace-nowrap" style={{ background: '#ffffff', borderRadius: 50, border: '1px solid rgba(0,0,0,0.06)', boxShadow: '0 1px 8px rgba(0,0,0,0.04)' }}>
            &copy; {new Date().getFullYear()} <span className="text-gray-900 font-semibold">TELITRIP</span> <span className="text-gray-300 mx-1">|</span> All rights reserved
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
