import React, { useEffect, useState } from 'react';
import axios from 'axios';
import {
  FileText,
  Plus,
  Edit3,
  Trash2,
  ExternalLink,
  X,
  Save,
  Loader2,
  Bold,
  Italic,
  Heading2,
  List,
  Link2,
  Image as ImageIcon,
} from 'lucide-react';
import { getApiUrl } from '../utils/apiConfig';
import MediaLibraryModal from './MediaLibraryModal';

const EMPTY_PAGE = {
  title: '',
  slug: '',
  subtitle: '',
  heroImage: '',
  contentHtml: '',
  faqItems: [],
  status: 'published',
  seo: { metaTitle: '', metaDescription: '', ogImage: '', noindex: false },
  showInHeader: false,
  showInFooter: true,
  footerColumn: 'Quick Links',
};

export default function StaticPagesCMS({ showToast }) {
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [mediaCallback, setMediaCallback] = useState(null);
  const onOpenMediaPicker = (cb) => setMediaCallback(() => cb);

  const authHeaders = () => {
    const token = localStorage.getItem('adminToken') || localStorage.getItem('token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const fetchPages = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${getApiUrl()}/admin/pages`, { headers: authHeaders() });
      setPages(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch {
      showToast?.('Failed to load static pages', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPages();
  }, []);

  const insertTag = (open, close = '') => {
    setEditing((prev) => ({
      ...prev,
      contentHtml: `${prev.contentHtml || ''}\n${open}Text here${close}`,
    }));
  };

  const handleSave = async () => {
    if (!editing?.title?.trim()) {
      showToast?.('Page title is required', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editing._id) {
        await axios.put(`${getApiUrl()}/admin/pages/${editing._id}`, editing, { headers: authHeaders() });
        showToast?.('Page updated!', 'success');
      } else {
        await axios.post(`${getApiUrl()}/admin/pages`, editing, { headers: authHeaders() });
        showToast?.('Page created!', 'success');
      }
      setEditing(null);
      fetchPages();
    } catch (err) {
      showToast?.(err.response?.data?.message || 'Failed to save page', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (page) => {
    if (!window.confirm(`Delete "${page.title}"?`)) return;
    try {
      await axios.delete(`${getApiUrl()}/admin/pages/${page._id}`, { headers: authHeaders() });
      showToast?.('Page deleted', 'success');
      fetchPages();
    } catch (err) {
      showToast?.(err.response?.data?.message || 'Failed to delete page', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl p-4">
        <div>
          <h3 className="text-base font-bold text-slate-900">Static Pages Studio</h3>
          <p className="text-xs text-slate-500">
            Edit existing pages (About, FAQs, Legal) or create new custom CMS pages at `/:slug` with SEO & FAQ accordions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing({ ...EMPTY_PAGE })}
          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> New Page
        </button>
      </div>

      {loading ? (
        <div className="py-16 flex items-center justify-center gap-2 text-slate-500 text-sm">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading pages…
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {pages.map((page) => (
            <div key={page._id} className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col justify-between gap-3 shadow-xs">
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900">{page.title}</h4>
                      <div className="text-[11px] font-mono text-slate-500">/{page.slug}</div>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      page.status === 'published'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {page.status}
                  </span>
                </div>
                {page.subtitle && <p className="text-xs text-slate-500 line-clamp-2">{page.subtitle}</p>}
                {page.isSystemPage && (
                  <span className="inline-block text-[10px] font-semibold text-slate-400 bg-slate-100 px-2 py-0.5 rounded">
                    System Page
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <a
                  href={`/${page.slug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-semibold text-slate-600 hover:text-blue-600 flex items-center gap-1"
                >
                  View <ExternalLink className="w-3 h-3" />
                </a>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditing({ ...EMPTY_PAGE, ...page, seo: { ...EMPTY_PAGE.seo, ...(page.seo || {}) } })}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 hover:text-blue-700 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" /> Edit
                  </button>
                  {!page.isSystemPage && (
                    <button
                      type="button"
                      onClick={() => handleDelete(page)}
                      className="p-1.5 rounded-lg hover:bg-red-50 text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Editor Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h4 className="text-base font-bold text-slate-900">
                {editing._id ? `Edit Page: ${editing.title}` : 'Create New Static Page'}
              </h4>
              <button type="button" onClick={() => setEditing(null)} className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Page Title *</label>
                  <input
                    value={editing.title}
                    onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">URL Slug</label>
                  <input
                    value={editing.slug}
                    disabled={Boolean(editing.isSystemPage)}
                    onChange={(e) => setEditing({ ...editing, slug: e.target.value })}
                    placeholder="auto-generated-from-title"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl font-mono disabled:bg-slate-100"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Subtitle</label>
                  <input
                    value={editing.subtitle || ''}
                    onChange={(e) => setEditing({ ...editing, subtitle: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Hero Banner Image URL (optional)</label>
                  <div className="flex gap-2">
                    <input
                      value={editing.heroImage || ''}
                      onChange={(e) => setEditing({ ...editing, heroImage: e.target.value })}
                      className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                    {onOpenMediaPicker && (
                      <button
                        type="button"
                        onClick={() => onOpenMediaPicker((u) => setEditing((prev) => ({ ...prev, heroImage: u })))}
                        className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center gap-1 cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5" /> Media
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* HTML Content Editor with Formatting Toolbar */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700">Page Content (HTML supported)</label>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => insertTag('<h2>', '</h2>')} className="p-1.5 rounded hover:bg-slate-100 cursor-pointer" title="Heading"><Heading2 className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => insertTag('<strong>', '</strong>')} className="p-1.5 rounded hover:bg-slate-100 cursor-pointer" title="Bold"><Bold className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => insertTag('<em>', '</em>')} className="p-1.5 rounded hover:bg-slate-100 cursor-pointer" title="Italic"><Italic className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => insertTag('<ul>\n  <li>', '</li>\n</ul>')} className="p-1.5 rounded hover:bg-slate-100 cursor-pointer" title="Bullet list"><List className="w-3.5 h-3.5" /></button>
                    <button type="button" onClick={() => insertTag('<a href="https://">', '</a>')} className="p-1.5 rounded hover:bg-slate-100 cursor-pointer" title="Link"><Link2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
                <textarea
                  rows={8}
                  value={editing.contentHtml || ''}
                  onChange={(e) => setEditing({ ...editing, contentHtml: e.target.value })}
                  placeholder="Write HTML content (e.g. <h2>Our Story</h2><p>...</p>). Leaving empty on a system page keeps the default built-in layout."
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl"
                />
              </div>

              {/* FAQ Accordion Builder */}
              <div className="space-y-2 pt-3 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-500">FAQ Accordion Blocks</label>
                  <button
                    type="button"
                    onClick={() => setEditing({ ...editing, faqItems: [...(editing.faqItems || []), { question: '', answer: '' }] })}
                    className="text-xs font-semibold text-blue-600 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add FAQ
                  </button>
                </div>
                {(editing.faqItems || []).map((faq, idx) => (
                  <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex gap-2">
                      <input
                        placeholder="Question"
                        value={faq.question}
                        onChange={(e) => {
                          const next = [...editing.faqItems];
                          next[idx] = { ...faq, question: e.target.value };
                          setEditing({ ...editing, faqItems: next });
                        }}
                        className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setEditing({ ...editing, faqItems: editing.faqItems.filter((_, i) => i !== idx) })}
                        className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      placeholder="Answer"
                      value={faq.answer}
                      onChange={(e) => {
                        const next = [...editing.faqItems];
                        next[idx] = { ...faq, answer: e.target.value };
                        setEditing({ ...editing, faqItems: next });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                    />
                  </div>
                ))}
              </div>

              {/* Status & SEO */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={editing.status}
                    onChange={(e) => setEditing({ ...editing, status: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="published">Published</option>
                    <option value="draft">Draft (Hidden)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">SEO Meta Title</label>
                  <input
                    value={editing.seo?.metaTitle || ''}
                    onChange={(e) => setEditing({ ...editing, seo: { ...editing.seo, metaTitle: e.target.value } })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">SEO Meta Description</label>
                  <textarea
                    rows={2}
                    value={editing.seo?.metaDescription || ''}
                    onChange={(e) => setEditing({ ...editing, seo: { ...editing.seo, metaDescription: e.target.value } })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div className="md:col-span-2 flex flex-wrap gap-4 text-xs text-slate-700">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editing.seo?.noindex)}
                      onChange={(e) => setEditing({ ...editing, seo: { ...editing.seo, noindex: e.target.checked } })}
                    />
                    Noindex (hide from search engines)
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editing.showInHeader)}
                      onChange={(e) => setEditing({ ...editing, showInHeader: e.target.checked })}
                    />
                    Flag for Header Menu
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(editing.showInFooter)}
                      onChange={(e) => setEditing({ ...editing, showInFooter: e.target.checked })}
                    />
                    Flag for Footer Menu
                  </label>
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save Page
              </button>
            </div>
          </div>
        </div>
      )}
      <MediaLibraryModal
        isOpen={Boolean(mediaCallback)}
        onClose={() => setMediaCallback(null)}
        showToast={showToast}
        onSelect={(url) => {
          if (mediaCallback) mediaCallback(url);
          setMediaCallback(null);
        }}
      />
    </div>
  );
}
