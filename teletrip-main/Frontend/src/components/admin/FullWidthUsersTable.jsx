import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { getApiUrl } from '../../utils/apiConfig';
import { 
  Table, TableHeader, TableBody, TableRow, TableHead, TableCell 
} from '../ui/table';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { 
  User, Shield, Search, RefreshCw, Mail, Phone, Calendar, 
  CheckCircle, XCircle, MoreVertical, Edit, Trash2, UserPlus, X, Eye
} from 'lucide-react';
import BulkActionsBar from '../BulkActions';

export const FullWidthUsersTable = ({
  users = [],
  loading = false,
  page = 1,
  totalPages = 1,
  totalDocs,
  limit = 25,
  searchQuery,
  activeRoleFilter,
  onPageChange,
  onLimitChange,
  onSearchChange,
  onRoleFilterChange,
  onRefresh,
  onToggleStatus,
  onDeleteUser,
  onSelectUser,
  selectedIds = [],
  onSelectItem,
  onSelectAll,
  onDeselectAll,
  onBulkAction
}) => {
  const [searchTerm, setSearchTerm] = useState(searchQuery || '');
  const [localRoleFilter, setLocalRoleFilter] = useState('all');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [newUser, setNewUser] = useState({ firstname: '', lastname: '', email: '', password: '', phone: '', role: 'user', sendInviteEmail: true });

  const isServerPaginated = typeof onPageChange === 'function';
  const roleFilter = activeRoleFilter !== undefined ? activeRoleFilter : localRoleFilter;

  useEffect(() => {
    if (typeof onSearchChange !== 'function') return;
    const timer = setTimeout(() => {
      if (searchTerm !== (searchQuery || '')) {
        onSearchChange(searchTerm);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm, searchQuery, onSearchChange]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setCreating(true);
    setCreateError('');
    try {
      const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
      const res = await axios.post(`${getApiUrl()}/admin/users`, newUser, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data?.success) {
        setShowCreateModal(false);
        setNewUser({ firstname: '', lastname: '', email: '', password: '', phone: '', role: 'user', sendInviteEmail: true });
        onRefresh?.();
      }
    } catch (err) {
      setCreateError(err.response?.data?.message || 'Failed to create user');
    } finally {
      setCreating(false);
    }
  };

  const filteredUsers = isServerPaginated ? users : users.filter(u => {
    if (roleFilter === 'admin' && u.role !== 'admin' && u.role !== 'super_admin') return false;
    if (roleFilter === 'user' && u.role !== 'user' && u.role) return false;
    if (roleFilter === 'agent' && u.role !== 'agent') return false;
    if (roleFilter === 'partner' && u.role !== 'partner') return false;
    if (roleFilter === 'active' && (u.isActive === false || u.status === 'inactive')) return false;

    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      const name = `${u.fullname?.firstname || ''} ${u.fullname?.lastname || ''}`.toLowerCase();
      const email = (u.email || '').toLowerCase();
      const phone = (u.phone || '').toLowerCase();
      return name.includes(q) || email.includes(q) || phone.includes(q);
    }
    return true;
  });

  const displayTotal = typeof totalDocs === 'number' ? totalDocs : filteredUsers.length;
  const startItem = displayTotal === 0 ? 0 : (page - 1) * limit + 1;
  const endItem = Math.min(displayTotal, (page - 1) * limit + filteredUsers.length);

  const allSelected = filteredUsers.length > 0 && selectedIds.length === filteredUsers.length;

  return (
    <div className="w-full space-y-4">
      {showCreateModal && (
        <div className="fixed inset-0 z-[200] bg-black/50 flex items-center justify-center p-4" onClick={() => setShowCreateModal(false)}>
          <form onSubmit={handleCreateUser} onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-6 space-y-4 text-left">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Create New User Account</h3>
              <button type="button" onClick={() => setShowCreateModal(false)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            {createError && <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{createError}</div>}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">First Name *</label>
                <input type="text" required value={newUser.firstname} onChange={(e) => setNewUser({ ...newUser, firstname: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg outline-none" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Last Name</label>
                <input type="text" value={newUser.lastname} onChange={(e) => setNewUser({ ...newUser, lastname: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg outline-none" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email *</label>
              <input type="email" required value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg outline-none" />
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">
              <input
                type="checkbox"
                checked={Boolean(newUser.sendInviteEmail)}
                onChange={(e) => setNewUser({ ...newUser, sendInviteEmail: e.target.checked })}
                className="w-4 h-4 text-blue-600 rounded"
              />
              Send welcome & set-password email (recommended)
            </label>
            {!newUser.sendInviteEmail && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password * (min 8 chars, letter + number)</label>
                <input type="password" required minLength={8} value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg outline-none" />
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                <input type="text" value={newUser.phone} onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg outline-none" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
                <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white outline-none">
                  <option value="user">Customer</option>
                  <option value="agent">Agent</option>
                  <option value="partner">Partner</option>
                  <option value="support_agent">Support Agent</option>
                  <option value="content_editor">Content Editor</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowCreateModal(false)} className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer">Cancel</button>
              <button type="submit" disabled={creating} className="px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-[#2563eb] to-[#042770] rounded-lg cursor-pointer disabled:opacity-60">
                {creating ? 'Creating...' : 'Create User'}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Subtabs Bar & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200/90 shadow-2xs">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
          {[
            { id: 'all', label: 'All Users', count: roleFilter === 'all' ? displayTotal : undefined },
            { id: 'admin', label: 'Admins & Staff', count: roleFilter === 'admin' ? displayTotal : undefined },
            { id: 'user', label: 'Customers', count: roleFilter === 'user' ? displayTotal : undefined },
            { id: 'agent', label: 'Agents', count: roleFilter === 'agent' ? displayTotal : undefined },
            { id: 'partner', label: 'Partners', count: roleFilter === 'partner' ? displayTotal : undefined },
            { id: 'active', label: 'Active', count: roleFilter === 'active' ? displayTotal : undefined },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => {
                if (typeof onRoleFilterChange === 'function') onRoleFilterChange(tab.id);
                else setLocalRoleFilter(tab.id);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                roleFilter === tab.id
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${roleFilter === tab.id ? 'bg-blue-700 text-white' : 'bg-slate-200 text-slate-700'}`}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              try {
                const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
                const res = await axios.get(`${getApiUrl()}/admin/users/export`, {
                  headers: { Authorization: `Bearer ${token}` },
                  responseType: 'blob'
                });
                const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv;charset=utf-8;' }));
                const a = document.createElement('a');
                a.href = url;
                a.download = `telitrip-users-${Date.now()}.csv`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                window.URL.revokeObjectURL(url);
              } catch {
                // ignore
              }
            }}
            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer shrink-0"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => { setCreateError(''); setShowCreateModal(true); }}
            className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#2563eb] to-[#042770] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow-xs"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Create User</span>
          </button>
          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name, email, phone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={onRefresh}
            className="shrink-0 text-xs font-semibold h-8"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Bulk Actions Bar */}
      <BulkActionsBar
        selectedCount={selectedIds.length}
        allSelected={allSelected}
        activeTab="users"
        onSelectAll={() => onSelectAll && onSelectAll(filteredUsers.map(u => u._id))}
        onDeselectAll={() => onDeselectAll && onDeselectAll()}
        onBulkAction={onBulkAction}
      />

      {/* Main Full-Width Table */}
      <div className="w-full overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-2xs">
        <div className="overflow-x-auto w-full">
          <Table className="w-full min-w-[800px]">
            <TableHeader className="bg-slate-50/90 border-b border-slate-200">
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={(e) => onSelectAll && onSelectAll(e.target.checked ? filteredUsers.map(u => u._id) : [])}
                    className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500 cursor-pointer"
                  />
                </TableHead>
                <TableHead className="px-4 py-3 text-xs font-bold text-slate-600 uppercase tracking-wider">
                  User Details
                </TableHead>
                <TableHead className="px-4 py-3 text-xs font-bold text-slate-600 uppercase tracking-wider">
                  Contact
                </TableHead>
                <TableHead className="px-4 py-3 text-xs font-bold text-slate-600 uppercase tracking-wider">
                  Role
                </TableHead>
                <TableHead className="px-4 py-3 text-xs font-bold text-slate-600 uppercase tracking-wider">
                  Status
                </TableHead>
                <TableHead className="px-4 py-3 text-xs font-bold text-slate-600 uppercase tracking-wider">
                  Joined Date
                </TableHead>
                <TableHead className="px-4 py-3 text-right text-xs font-bold text-slate-600 uppercase tracking-wider">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>

            <TableBody className="divide-y divide-slate-100">
              {filteredUsers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-16 text-slate-400">
                    <p className="text-sm font-semibold text-slate-600">No users found</p>
                    <p className="text-xs text-slate-400 mt-1">Try adjusting your search criteria.</p>
                  </TableCell>
                </TableRow>
              ) : (
                filteredUsers.map((u) => {
                  const fullName = `${u.fullname?.firstname || ''} ${u.fullname?.lastname || ''}`.trim() || 'Anonymous User';
                  const initial = (u.fullname?.firstname?.[0] || u.email?.[0] || 'U').toUpperCase();
                  const role = u.role || 'user';
                  const isActive = u.isActive !== false && u.status !== 'inactive';
                  const isSelected = selectedIds.includes(u._id);

                  return (
                    <TableRow key={u._id} className={`hover:bg-slate-50/80 transition ${isSelected ? 'bg-blue-50/50' : ''}`}>
                      <TableCell className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onSelectItem && onSelectItem(u._id)}
                          className="w-4 h-4 text-blue-600 border-slate-300 rounded focus:ring-blue-500 cursor-pointer"
                        />
                      </TableCell>

                      <TableCell className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => onSelectUser && onSelectUser(u)}
                          className="flex items-center gap-3 text-left group cursor-pointer"
                        >
                          <div className="w-9 h-9 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-sm shrink-0 border border-blue-200 group-hover:bg-blue-600 group-hover:text-white transition">
                            {initial}
                          </div>
                          <div>
                            <span className="text-xs font-bold text-slate-900 group-hover:text-blue-600 block transition">{fullName}</span>
                            <span className="text-[10px] text-slate-400 font-mono">ID: {u._id?.slice(-8)}</span>
                          </div>
                        </button>
                      </TableCell>

                      <TableCell className="px-4 py-3 text-xs">
                        <div className="flex items-center gap-1.5 text-slate-700">
                          <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate max-w-[200px]">{u.email}</span>
                          {u.isEmailVerified ? (
                            <CheckCircle className="w-3 h-3 text-emerald-500 shrink-0" title="Email verified" />
                          ) : (
                            <XCircle className="w-3 h-3 text-amber-500 shrink-0" title="Email unverified" />
                          )}
                        </div>
                        {u.phone && (
                          <div className="flex items-center gap-1.5 text-slate-500 text-[11px] mt-0.5">
                            <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{u.phone}</span>
                          </div>
                        )}
                      </TableCell>

                      <TableCell className="px-4 py-3 whitespace-nowrap">
                        <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold border inline-block ${
                          role === 'super_admin'
                            ? 'bg-purple-50 text-purple-700 border-purple-200'
                            : role === 'admin'
                              ? 'bg-blue-50 text-blue-700 border-blue-200'
                              : role === 'agent'
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : role === 'partner'
                                  ? 'bg-teal-50 text-teal-700 border-teal-200'
                                  : 'bg-slate-50 text-slate-600 border-slate-200'
                        }`}>
                          {role.replace('_', ' ').toUpperCase()}
                        </span>
                      </TableCell>

                      <TableCell className="px-4 py-3 whitespace-nowrap">
                        <button
                          onClick={() => onToggleStatus && onToggleStatus(u._id, !isActive)}
                          className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold border cursor-pointer transition ${
                            isActive
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                              : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                          }`}
                        >
                          {isActive ? 'Active' : 'Inactive'}
                        </button>
                      </TableCell>

                      <TableCell className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                        {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : 'N/A'}
                      </TableCell>

                      <TableCell className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {onSelectUser && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => onSelectUser(u)}
                              className="h-7 px-2.5 text-xs font-semibold text-blue-600 border-blue-200 hover:bg-blue-50"
                              title="View profile & manage user"
                            >
                              <Eye className="w-3.5 h-3.5 mr-1" />
                              Manage
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onToggleStatus && onToggleStatus(u._id, !isActive)}
                            className="h-7 px-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
                          >
                            {isActive ? 'Deactivate' : 'Activate'}
                          </Button>
                          {onDeleteUser && (
                            <button
                              onClick={() => onDeleteUser(u._id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition cursor-pointer"
                              title="Delete user"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
        {isServerPaginated && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 bg-slate-50/70 text-xs text-slate-600">
            <div className="flex items-center gap-3">
              <span>
                Showing <strong className="text-slate-900">{startItem}–{endItem}</strong> of <strong className="text-slate-900">{displayTotal}</strong> users
              </span>
              {typeof onLimitChange === 'function' && (
                <select
                  value={limit}
                  onChange={(e) => onLimitChange(Number(e.target.value))}
                  className="px-2 py-1 text-xs border border-slate-300 rounded-md bg-white outline-none cursor-pointer"
                >
                  <option value={10}>10 / page</option>
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                  <option value={100}>100 / page</option>
                </select>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1 || loading}
                onClick={() => onPageChange(Math.max(1, page - 1))}
                className="h-7 px-3 text-xs font-semibold"
              >
                Previous
              </Button>
              <span className="font-semibold text-slate-700 px-1">
                Page {page} of {Math.max(1, totalPages)}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages || loading}
                onClick={() => onPageChange(Math.min(totalPages, page + 1))}
                className="h-7 px-3 text-xs font-semibold"
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
export default FullWidthUsersTable;
