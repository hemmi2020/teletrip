import React, { useState, useEffect } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { Megaphone, X, ArrowRight } from 'lucide-react';
import { getApiUrl } from '../utils/apiConfig';

const STYLE_CLASSES = {
  gradient: 'bg-gradient-to-r from-[#2563eb] to-[#042770] text-white',
  dark: 'bg-slate-900 text-white',
  amber: 'bg-amber-400 text-slate-950',
  emerald: 'bg-emerald-600 text-white',
};

const AnnouncementBar = () => {
  const location = useLocation();
  const [data, setData] = useState(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let mounted = true;
    fetch(`${getApiUrl()}/settings/announcement`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (mounted && json?.success && json?.data) {
          setData(json.data);
          try {
            if (json.data.text && sessionStorage.getItem(`ann_dismissed_${json.data.text}`) === '1') {
              setDismissed(true);
            }
          } catch (_) {}
        }
      })
      .catch(() => {});
    return () => { mounted = false; };
  }, []);

  const isAdmin = location.pathname.startsWith('/admin');
  const isVisible = Boolean(!isAdmin && data?.enabled && data?.text && !dismissed);

  useEffect(() => {
    document.documentElement.style.setProperty('--announcement-h', isVisible ? '36px' : '0px');
    return () => {
      document.documentElement.style.setProperty('--announcement-h', '0px');
    };
  }, [isVisible]);

  if (!isVisible) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(`ann_dismissed_${data.text}`, '1');
    } catch (_) {}
  };

  const styleCls = STYLE_CLASSES[data.style] || STYLE_CLASSES.gradient;
  const isExternal = data.linkUrl && /^https?:\/\//i.test(data.linkUrl);

  return (
    <div className={`fixed top-0 left-0 right-0 z-[102] h-9 px-8 sm:px-10 flex items-center justify-center text-[11px] sm:text-xs font-semibold shadow-xs ${styleCls}`}>
      <div className="flex items-center gap-2 max-w-6xl truncate">
        <Megaphone className="w-3.5 h-3.5 shrink-0 opacity-90 hidden sm:inline" />
        <span className="truncate">{data.text}</span>
        {data.linkText && data.linkUrl && (
          isExternal ? (
            <a
              href={data.linkUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline font-bold shrink-0 hover:opacity-85"
            >
              <span>{data.linkText}</span>
              <ArrowRight className="w-3 h-3" />
            </a>
          ) : (
            <Link
              to={data.linkUrl}
              className="inline-flex items-center gap-1 underline font-bold shrink-0 hover:opacity-85"
            >
              <span>{data.linkText}</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          )
        )}
      </div>
      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss announcement"
        className="absolute right-2 sm:right-4 p-1 rounded-full hover:bg-black/15 transition-colors cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

export default AnnouncementBar;
