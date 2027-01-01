import React, { useEffect, useState } from 'react';
import axios from 'axios';
import {
  Upload,
  Search,
  Trash2,
  Copy,
  Check,
  X,
  Loader2,
  Image as ImageIcon,
} from 'lucide-react';
import { getApiUrl, getApiBaseUrl } from '../utils/apiConfig';

const FOLDERS = ['all', 'logos', 'hero', 'promos', 'pages', 'general'];

export function MediaLibraryPanel({ showToast, onSelect, compact = false }) {
  const [assets, setAssets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [folder, setFolder] = useState('all');
  const [uploadFolder, setUploadFolder] = useState('general');
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState(null);

  const authHeaders = () => {
    const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const fetchAssets = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (folder !== 'all') params.set('folder', folder);
      if (search.trim()) params.set('search', search.trim());
      const res = await axios.get(`${getApiUrl()}/admin/media?${params.toString()}`, {
        headers: authHeaders(),
      });
      setAssets(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch {
      showToast?.('Failed to load media library', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAssets();
  }, [folder]);

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', uploadFolder);
      const res = await axios.post(`${getApiUrl()}/admin/media/upload`, fd, {
        headers: { ...authHeaders(), 'Content-Type': 'multipart/form-data' },
      });
      if (res.data?.data) {
        showToast?.('Image uploaded!', 'success');
        fetchAssets();
      }
    } catch (err) {
      showToast?.(err.response?.data?.message || 'Upload failed', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDelete = async (asset) => {
    if (!window.confirm(`Delete "${asset.originalName}"?`)) return;
    try {
      await axios.delete(`${getApiUrl()}/admin/media/${asset._id}`, { headers: authHeaders() });
      showToast?.('Asset deleted', 'success');
      setAssets((prev) => prev.filter((a) => a._id !== asset._id));
    } catch {
      showToast?.('Failed to delete asset', 'error');
    }
  };

  const resolveUrl = (url) => {
    if (!url) return '';
    if (/^https?:\/\//i.test(url)) return url;
    return `${getApiBaseUrl()}${url.startsWith('/') ? '' : '/'}${url}`;
  };

  const handleCopy = (asset) => {
    navigator.clipboard?.writeText(resolveUrl(asset.url));
    setCopiedId(asset._id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && fetchAssets()}
              placeholder="Search media…"
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-xl w-44"
            />
          </div>
          <div className="flex items-center gap-1 overflow-x-auto">
            {FOLDERS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFolder(f)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize cursor-pointer ${
                  folder === f ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={uploadFolder}
            onChange={(e) => setUploadFolder(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-white capitalize"
          >
            {FOLDERS.filter((f) => f !== 'all').map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
          <label className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
            {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            Upload
            <input type="file" accept="image/*,video/mp4" onChange={handleUpload} className="hidden" disabled={uploading} />
          </label>
        </div>
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading media…
        </div>
      ) : assets.length === 0 ? (
        <div className="py-14 text-center bg-white border border-dashed border-slate-300 rounded-2xl text-slate-500 text-sm">
          <ImageIcon className="w-8 h-8 mx-auto mb-2 text-slate-300" />
          No media files yet. Upload logos, hero images, or banners above.
        </div>
      ) : (
        <div className={`grid grid-cols-2 sm:grid-cols-3 ${compact ? 'md:grid-cols-4' : 'md:grid-cols-5 lg:grid-cols-6'} gap-3`}>
          {assets.map((asset) => {
            const fullUrl = resolveUrl(asset.url);
            return (
              <div key={asset._id} className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                <div className="aspect-square bg-slate-100 relative overflow-hidden">
                  {asset.mimeType?.startsWith('video/') ? (
                    <video src={fullUrl} className="w-full h-full object-cover" muted />
                  ) : (
                    <img src={fullUrl} alt={asset.altText || asset.originalName} className="w-full h-full object-cover" />
                  )}
                  {onSelect && (
                    <button
                      type="button"
                      onClick={() => onSelect(asset.url)}
                      className="absolute inset-0 bg-slate-950/60 text-white text-xs font-bold opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer"
                    >
                      Select Image
                    </button>
                  )}
                </div>
                <div className="p-2 space-y-1">
                  <div className="text-[11px] font-medium text-slate-800 truncate" title={asset.originalName}>
                    {asset.originalName}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase font-semibold text-slate-400">{asset.folder}</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleCopy(asset)}
                        className="p-1 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
                        title="Copy URL"
                      >
                        {copiedId === asset._id ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(asset)}
                        className="p-1 rounded hover:bg-red-50 text-red-500 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function MediaLibraryModal({ isOpen, onClose, onSelect, showToast }) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-slate-50 rounded-3xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 bg-white border-b border-slate-200">
          <h4 className="text-base font-bold text-slate-900">Select from Media Library</h4>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer">
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">
          <MediaLibraryPanel
            compact
            showToast={showToast}
            onSelect={(url) => {
              onSelect?.(url);
              onClose?.();
            }}
          />
        </div>
      </div>
    </div>
  );
}
