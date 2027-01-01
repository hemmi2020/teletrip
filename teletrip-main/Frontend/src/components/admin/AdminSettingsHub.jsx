import React, { useMemo, useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Sliders,
  Bell,
  Mail,
  MessageCircle,
  Megaphone,
  Palette,
  Search,
  ChevronRight,
} from 'lucide-react';
import BookingPolicySettings from '../BookingPolicySettings';
import ApiRiskGuardSettings from '../ApiRiskGuardSettings';
import CurrencySettings from '../CurrencySettings';
import NotificationSettings from '../NotificationSettings';
import EmailSettings from '../EmailSettings';
import WhatsAppSettings from '../WhatsAppSettings';
import HeroAnnouncementSettings from '../HeroAnnouncementSettings';
import SiteSettingsCMS from '../SiteSettingsCMS';
import TeamRolesSettings from '../TeamRolesSettings';

const SETTINGS_GROUPS = [
  {
    label: 'Core Operations',
    items: [
      {
        id: 'booking-policy',
        label: 'Booking & Cancellation',
        description: 'Auto-cancel timing, Hotelbeds sync, & date brackets',
        icon: ShieldCheck,
        iconBg: 'bg-blue-50 text-blue-600',
        keywords: ['auto cancel', 'free booking', 'otp', 'brackets', 'nrf', 'hotelbeds', 'policy', 'pay on site'],
        Component: BookingPolicySettings,
      },
      {
        id: 'api-risk-guard',
        label: 'API Security & Risk',
        description: 'Kill-switch, spend caps, 2FA policy & daily HBX summary',
        icon: ShieldAlert,
        iconBg: 'bg-rose-50 text-rose-600',
        keywords: ['security', 'risk', 'kill switch', 'freeze', 'spend', 'cap', 'limit', 'margin', '2fa', 'daily summary', 'reconciliation', 'hotelbeds', 'credit'],
        Component: ApiRiskGuardSettings,
      },
      {
        id: 'currency',
        label: 'Pricing & Currency',
        description: 'Exchange rates, markup, crossout discount, & simulator',
        icon: Sliders,
        iconBg: 'bg-emerald-50 text-emerald-600',
        keywords: ['exchange', 'aed', 'pkr', 'usd', 'eur', 'gbp', 'markup', 'commission', 'discount', 'service fee', 'rate'],
        Component: CurrencySettings,
      },
      {
        id: 'team-roles',
        label: 'Team & Permissions',
        description: 'Admin RBAC roles: Super Admin, Editor, Support Agent',
        icon: ShieldCheck,
        iconBg: 'bg-indigo-50 text-indigo-600',
        keywords: ['rbac', 'role', 'permission', 'team', 'editor', 'support', 'admin'],
        Component: TeamRolesSettings,
      },
    ],
  },
  {
    label: 'Communications',
    items: [
      {
        id: 'notifications',
        label: 'Notifications',
        description: 'Admin & customer Email/Push event controls',
        icon: Bell,
        iconBg: 'bg-indigo-50 text-indigo-600',
        keywords: ['email', 'push', 'alerts', 'reminders', 'events', 'notifications', 'toggle'],
        Component: NotificationSettings,
      },
      {
        id: 'email',
        label: 'Email & SMTP',
        description: 'SMTP / Resend / SendGrid provider & test tool',
        icon: Mail,
        iconBg: 'bg-sky-50 text-sky-600',
        keywords: ['smtp', 'resend', 'sendgrid', 'tls', 'sender', 'test', 'host', 'port', 'api key'],
        Component: EmailSettings,
      },
      {
        id: 'whatsapp',
        label: 'WhatsApp Widget',
        description: 'Floating chat widget, phone/URL, & greeting',
        icon: MessageCircle,
        iconBg: 'bg-emerald-50 text-[#25D366]',
        keywords: ['chat', 'support', 'wa.me', 'widget', 'phone', 'greeting', 'whatsapp'],
        Component: WhatsAppSettings,
      },
    ],
  },
  {
    label: 'Storefront',
    items: [
      {
        id: 'storefront',
        label: 'Announcement & Hero',
        description: 'Top promo banner & tab-wise hero media',
        icon: Megaphone,
        iconBg: 'bg-amber-50 text-amber-600',
        keywords: ['banner', 'promo', 'hero', 'video', 'slideshow', 'headline', 'images', 'announcement'],
        Component: HeroAnnouncementSettings,
      },
      {
        id: 'site-branding',
        label: 'Site, Theme & Menus',
        description: 'Colors, fonts, logos, favicon, menus, SEO & maintenance',
        icon: Palette,
        iconBg: 'bg-violet-50 text-violet-600',
        keywords: ['logo', 'favicon', 'color', 'font', 'theme', 'menu', 'header', 'footer', 'seo', 'ga4', 'pixel', 'maintenance', 'branding'],
        Component: SiteSettingsCMS,
      },
    ],
  },
];

const ALL_ITEMS = SETTINGS_GROUPS.flatMap((group) => group.items);

const AdminSettingsHub = ({ showToast }) => {
  const [activeSectionId, setActiveSectionId] = useState('booking-policy');
  const [query, setQuery] = useState('');

  const normalizedQuery = query.trim().toLowerCase();

  const filteredGroups = useMemo(() => {
    if (!normalizedQuery) return SETTINGS_GROUPS;
    return SETTINGS_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          item.label.toLowerCase().includes(normalizedQuery) ||
          item.description.toLowerCase().includes(normalizedQuery) ||
          group.label.toLowerCase().includes(normalizedQuery) ||
          item.keywords.some((kw) => kw.includes(normalizedQuery))
      ),
    })).filter((group) => group.items.length > 0);
  }, [normalizedQuery]);

  const activeItem = ALL_ITEMS.find((item) => item.id === activeSectionId) || ALL_ITEMS[0];
  const ActiveComponent = activeItem.Component;

  return (
    <div className="space-y-5">
      {/* Compact mobile/tablet horizontal pill navigation */}
      <div className="lg:hidden space-y-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          {ALL_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeSectionId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSectionId(item.id)}
                className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold border transition-colors transition-transform active:scale-[0.96] cursor-pointer ${
                  isActive
                    ? 'bg-blue-50 text-blue-700 border-blue-200/80 shadow-[0_1px_2px_rgba(37,99,235,0.08)]'
                    : 'bg-white text-slate-600 border-slate-200/90 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Responsive 2-column shell */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Desktop sticky navigation rail */}
        <aside
          aria-label="Settings navigation"
          className="hidden lg:block w-64 shrink-0 sticky top-20 bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-3 space-y-4"
        >
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter settings..."
              aria-label="Filter settings sections"
              className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200/90 rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 focus:bg-white transition-colors"
            />
          </div>

          <nav className="space-y-4">
            {filteredGroups.length === 0 ? (
              <p className="px-2 py-4 text-center text-xs text-slate-400">
                No settings match &ldquo;{query}&rdquo;
              </p>
            ) : (
              filteredGroups.map((group) => (
                <div key={group.label} className="space-y-1">
                  <p className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {group.label}
                  </p>
                  <div className="space-y-1">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = item.id === activeSectionId;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveSectionId(item.id)}
                          aria-current={isActive ? 'page' : undefined}
                          className={`w-full text-left flex items-start gap-2.5 px-2.5 py-2.5 rounded-xl border transition-colors transition-transform active:scale-[0.96] cursor-pointer ${
                            isActive
                              ? 'bg-blue-50 text-blue-700 border-blue-200/80 shadow-[0_1px_2px_rgba(37,99,235,0.06)]'
                              : 'bg-transparent border-transparent text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                          }`}
                        >
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                              isActive ? 'bg-blue-600 text-white' : item.iconBg
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-1">
                              <span className={`text-xs font-semibold truncate ${isActive ? 'text-blue-800' : 'text-slate-800'}`}>
                                {item.label}
                              </span>
                              {isActive && <ChevronRight className="w-3.5 h-3.5 text-blue-500 shrink-0" />}
                            </span>
                            <span className={`block text-[11px] leading-snug mt-0.5 text-pretty ${isActive ? 'text-blue-600/80' : 'text-slate-400'}`}>
                              {item.description}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </nav>
        </aside>

        {/* Active settings section */}
        <main className="flex-1 min-w-0 w-full">
          <ActiveComponent key={activeItem.id} showToast={showToast} />
        </main>
      </div>
    </div>
  );
};

export default AdminSettingsHub;
