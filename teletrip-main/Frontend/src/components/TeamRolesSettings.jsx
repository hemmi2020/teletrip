import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Shield, Loader2, Users } from 'lucide-react';
import { getApiUrl } from '../utils/apiConfig';

const ROLE_OPTIONS = [
  { value: 'super_admin', label: 'Super Admin' },
  { value: 'admin', label: 'Admin' },
  { value: 'content_editor', label: 'Content Editor' },
  { value: 'support_agent', label: 'Support Agent' },
  { value: 'user', label: 'Demote to Customer' },
];

export default function TeamRolesSettings({ showToast }) {
  const [members, setMembers] = useState([]);
  const [presets, setPresets] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);

  const authHeaders = () => {
    const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const loadTeam = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${getApiUrl()}/admin/team`, { headers: authHeaders() });
      setMembers(res.data?.data?.members || []);
      setPresets(res.data?.data?.presets || {});
    } catch (err) {
      showToast?.(err.response?.data?.message || 'Failed to load team permissions', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTeam();
  }, []);

  const updateRole = async (userId, role) => {
    setSavingId(userId);
    try {
      await axios.put(`${getApiUrl()}/admin/team/${userId}/role`, { role }, { headers: authHeaders() });
      showToast?.('Team role updated', 'success');
      loadTeam();
    } catch (err) {
      showToast?.(err.response?.data?.message || 'Failed to update role', 'error');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-blue-600" />
          <h3 className="text-base font-bold text-slate-900">Team Roles & Permissions (RBAC)</h3>
        </div>
        <p className="text-xs text-slate-500">
          Assign scoped access so content editors manage CMS pages/promotions without accessing payments or bookings.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          {Object.entries(presets).map(([key, info]) => (
            <div key={key} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-xs font-bold text-slate-900">{info.label}</div>
              <p className="text-[11px] text-slate-500 mt-1">{info.description}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-2">
          <Users className="w-4 h-4 text-slate-500" />
          <h4 className="text-sm font-bold text-slate-900">Active Admin Team</h4>
        </div>
        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading team…
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {members.map((m) => (
              <div key={m._id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {m.fullname?.firstname || ''} {m.fullname?.lastname || ''}
                  </div>
                  <div className="text-xs text-slate-500">{m.email}</div>
                </div>
                <div className="flex items-center gap-2">
                  {savingId === m._id && <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />}
                  <select
                    value={m.role}
                    disabled={savingId === m._id}
                    onChange={(e) => updateRole(m._id, e.target.value)}
                    className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-xl bg-white"
                  >
                    {ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
