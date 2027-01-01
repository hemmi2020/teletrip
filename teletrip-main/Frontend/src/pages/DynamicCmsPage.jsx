import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import DOMPurify from 'dompurify';
import { ChevronDown } from 'lucide-react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import NotFound from './NotFound';
import { useCmsPage } from '../hooks/useCmsPage';
import { resolveAssetUrl } from '../context/SiteSettingsContext';

function toSafeCssUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  if (/^(javascript|vbscript|data):/i.test(s)) return '';
  if (!(s.startsWith('/') || /^https?:\/\//i.test(s))) return '';
  return s.replace(/["'()\\\r\n;]/g, '');
}

export const CmsPageContent = ({ page }) => {
  const [openFaq, setOpenFaq] = useState(0);
  const safeHtml = DOMPurify.sanitize(page?.contentHtml || '');
  const safeHeroUrl = page?.heroImage ? toSafeCssUrl(resolveAssetUrl(page.heroImage)) : '';

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <Helmet>
        <title>{page?.seo?.metaTitle || `${page?.title || 'Page'} | Telitrip`}</title>
        {page?.seo?.metaDescription && (
          <meta name="description" content={page.seo.metaDescription} />
        )}
        {page?.seo?.noindex && <meta name="robots" content="noindex, nofollow" />}
        {page?.seo?.ogImage && <meta property="og:image" content={resolveAssetUrl(page.seo.ogImage)} />}
      </Helmet>
      <Header />
      <main className="flex-1">
        <section
          className="relative py-16 sm:py-20 px-4 sm:px-6 text-white overflow-hidden"
          style={{
            background: safeHeroUrl
              ? `linear-gradient(135deg, rgba(15,23,42,0.82), rgba(4,39,112,0.72)), url("${safeHeroUrl}") center/cover`
              : 'linear-gradient(135deg, #0f172a 0%, #042770 100%)',
          }}
        >
          <div className="max-w-4xl mx-auto text-center">
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight">{page?.title}</h1>
            {page?.subtitle && (
              <p className="mt-4 text-base sm:text-lg text-white/80 max-w-2xl mx-auto leading-relaxed">
                {page.subtitle}
              </p>
            )}
          </div>
        </section>

        <section className="max-w-4xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-12">
          {safeHtml && (
            <article
              className="prose prose-slate max-w-none prose-headings:font-bold prose-a:text-blue-600 prose-img:rounded-2xl"
              dangerouslySetInnerHTML={{ __html: safeHtml }}
            />
          )}

          {Array.isArray(page?.faqItems) && page.faqItems.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-2xl font-bold text-slate-900">Frequently Asked Questions</h2>
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-2xl overflow-hidden bg-white">
                {page.faqItems.map((item, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <div key={idx}>
                      <button
                        type="button"
                        onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                        className="w-full flex items-center justify-between px-5 py-4 text-left font-semibold text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <span>{item.question}</span>
                        <ChevronDown
                          className={`w-4 h-4 text-slate-500 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                        />
                      </button>
                      {isOpen && (
                        <div className="px-5 pb-4 text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                          {item.answer}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </main>
      <Footer />
    </div>
  );
};

export default function DynamicCmsPage() {
  const { slug } = useParams();
  const { cmsPage, loading } = useCmsPage(slug);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="w-8 h-8 rounded-full border-2 border-blue-600/20 border-t-blue-600 animate-spin" />
      </div>
    );
  }

  if (!cmsPage) {
    return <NotFound />;
  }

  return <CmsPageContent page={cmsPage} />;
}
