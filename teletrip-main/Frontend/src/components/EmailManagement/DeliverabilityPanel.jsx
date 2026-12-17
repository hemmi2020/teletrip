import React, { useEffect, useState, useCallback } from 'react';
import {
  ShieldCheck, CheckCircle2, AlertTriangle, RefreshCw, Send,
  Server, Globe, Loader2, MailCheck
} from 'lucide-react';
import { EmailManagementAPI } from '../../services/emailApi';

const DnsBadge = ({ ok, label }) => (
  <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
    ok
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : 'bg-amber-50 text-amber-800 border-amber-200'
  }`}>
    {ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
    <span>{label}</span>
  </span>
);

const DeliverabilityPanel = ({ showToast }) => {
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [testRecipient, setTestRecipient] = useState('');
  const [sendingTest, setSendingTest] = useState(false);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    const res = await EmailManagementAPI.getDeliverabilityHealth();
    if (res.success) {
      setHealth(res.data);
    } else {
      showToast?.(res.error || 'Unable to inspect email deliverability', 'error');
    }
    setLoading(false);
  }, [showToast]);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  const handleRunTest = async (e) => {
    e.preventDefault();
    setSendingTest(true);
    const res = await EmailManagementAPI.testSmtp(testRecipient.trim() || undefined);
    if (res.success && res.data?.send?.success) {
      showToast?.(`Test email delivered to ${res.data.send.to}`, 'success');
    } else {
      showToast?.(res.error || res.data?.send?.error || 'SMTP test failed', 'error');
    }
    setSendingTest(false);
    loadHealth();
  };

  if (loading && !health) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-10 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
        <span>Checking SMTP transport and live DNS authentication records...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Transport Overview */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Server className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Email Transport &amp; Deliverability Health</h3>
              <p className="text-xs text-slate-500">
                Live verification for <strong>{health?.domain || 'telitrip.com'}</strong> ({(health?.provider || 'smtp').toUpperCase()})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadHealth}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Re-check Health</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/60 space-y-1">
            <span className="text-[11px] text-slate-500 font-semibold uppercase block">Transport Connection</span>
            <DnsBadge ok={Boolean(health?.transport?.ok)} label={health?.transport?.ok ? 'Connected' : 'Attention Required'} />
            <p className="text-[11px] text-slate-600 pt-1">{health?.transport?.message || '—'}</p>
          </div>

          <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/60 space-y-1">
            <span className="text-[11px] text-slate-500 font-semibold uppercase block">Sender &amp; Reply-To</span>
            <p className="font-bold text-slate-900 truncate">{health?.fromName} &lt;{health?.fromEmail}&gt;</p>
            <p className="text-[11px] text-slate-600 truncate">Reply-To: {health?.replyToEmail}</p>
          </div>

          <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/60 space-y-1">
            <span className="text-[11px] text-slate-500 font-semibold uppercase block">Bulk Queue Mode</span>
            <DnsBadge ok={true} label={health?.redisQueueConfigured ? 'Bull / Redis Active' : 'In-Process Throttled Queue'} />
            <p className="text-[11px] text-slate-600 pt-1">
              {health?.redisQueueConfigured ? 'Persistent Redis job queue enabled.' : 'Automatic rate-limited fallback active.'}
            </p>
          </div>
        </div>
      </div>

      {/* Live DNS Records (MX / SPF / DKIM / DMARC) */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-blue-600" />
          <h4 className="text-sm font-bold text-slate-900">Live DNS Inbox-Placement Authentication ({health?.domain})</h4>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-slate-200 p-3.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">SPF Record</span>
              <DnsBadge ok={Boolean(health?.dns?.spf?.ok)} label={health?.dns?.spf?.ok ? 'Valid' : 'Missing'} />
            </div>
            <p className="text-[11px] font-mono text-slate-600 break-all bg-slate-50 p-2 rounded border border-slate-100">
              {health?.dns?.spf?.record || 'Recommended: v=spf1 include:_spf... ~all (check cPanel Zone Editor)'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 p-3.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">DMARC Policy (_dmarc)</span>
              <DnsBadge ok={Boolean(health?.dns?.dmarc?.ok)} label={health?.dns?.dmarc?.ok ? 'Configured' : 'Missing'} />
            </div>
            <p className="text-[11px] font-mono text-slate-600 break-all bg-slate-50 p-2 rounded border border-slate-100">
              {health?.dns?.dmarc?.record || 'Recommended TXT on _dmarc: v=DMARC1; p=quarantine; rua=mailto:customer@telitrip.com'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 p-3.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">DKIM Signing</span>
              <DnsBadge
                ok={Boolean(health?.dns?.dkim?.ok)}
                label={health?.dns?.dkim?.ok ? `Found (${health.dns.dkim.selector})` : 'Not Detected'}
              />
            </div>
            <p className="text-[11px] font-mono text-slate-600 break-all bg-slate-50 p-2 rounded border border-slate-100">
              {health?.dns?.dkim?.record ? `${health.dns.dkim.record}...` : 'Set DKIM_SELECTOR in env or enable Email Deliverability DKIM in cPanel.'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 p-3.5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900">MX Records</span>
              <DnsBadge ok={Boolean(health?.dns?.mx?.ok)} label={health?.dns?.mx?.ok ? 'Active' : 'Missing'} />
            </div>
            <p className="text-[11px] font-mono text-slate-600 break-all bg-slate-50 p-2 rounded border border-slate-100">
              {health?.dns?.mx?.records?.length ? health.dns.mx.records.join(' · ') : 'No MX records found'}
            </p>
          </div>
        </div>
      </div>

      {/* Live Test Send */}
      <form onSubmit={handleRunTest} className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex items-center gap-2 shrink-0">
          <MailCheck className="w-4 h-4 text-blue-600" />
          <span className="text-xs font-bold text-slate-900">Send Live Diagnostic Email</span>
        </div>
        <input
          type="email"
          value={testRecipient}
          onChange={(e) => setTestRecipient(e.target.value)}
          placeholder="Recipient email (defaults to admin email)"
          className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button
          type="submit"
          disabled={sendingTest}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
        >
          {sendingTest ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          <span>{sendingTest ? 'Sending...' : 'Send Diagnostic Test'}</span>
        </button>
      </form>
    </div>
  );
};

export default DeliverabilityPanel;
