const express = require('express');
const StaticPage = require('../models/staticPage.model');
const { requireAdmin } = require('../middlewares/auth.middleware');
const sanitizeHtml = require('../utils/htmlSanitizer.util');

function sanitizeAssetUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s.replace(/["'()\r\n;]/g, '');
  if (/^https?:\/\//i.test(s)) return s.replace(/["'()\r\n;]/g, '');
  return '';
}

const publicRouter = express.Router();
const adminRouter = express.Router();

const SYSTEM_PAGE_SEEDS = [
  {
    slug: 'about',
    title: 'About Us',
    subtitle: 'Your trusted global travel partner for hotels, activities & transfers.',
    contentHtml: '',
    isSystemPage: true,
    status: 'published',
    showInFooter: true,
    footerColumn: 'Quick Links',
    seo: { metaTitle: 'About Us | Telitrip', metaDescription: 'Learn more about Telitrip and our mission to make global travel simple and transparent.' },
  },
  {
    slug: 'faqs',
    title: 'Frequently Asked Questions',
    subtitle: 'Quick answers about bookings, payments, cancellations, and vouchers.',
    contentHtml: '',
    faqItems: [],
    isSystemPage: true,
    status: 'published',
    showInFooter: true,
    footerColumn: 'Quick Links',
    seo: { metaTitle: 'FAQs | Telitrip', metaDescription: 'Find answers to common questions about booking hotels, activities, and transfers on Telitrip.' },
  },
  {
    slug: 'contact',
    title: 'Contact Us',
    subtitle: 'Our support team is here to help with your bookings 24/7.',
    contentHtml: '',
    isSystemPage: true,
    status: 'published',
    showInFooter: true,
    footerColumn: 'Quick Links',
    seo: { metaTitle: 'Contact Us | Telitrip', metaDescription: 'Get in touch with Telitrip customer support.' },
  },
  {
    slug: 'privacy-policy',
    title: 'Privacy Policy',
    subtitle: 'How Telitrip collects, uses, and protects your personal information.',
    contentHtml: '',
    isSystemPage: true,
    status: 'published',
    showInFooter: true,
    footerColumn: 'Legal',
    seo: { metaTitle: 'Privacy Policy | Telitrip', metaDescription: 'Read Telitrip privacy policy and data protection practices.' },
  },
  {
    slug: 'terms',
    title: 'Terms & Conditions',
    subtitle: 'Terms governing bookings and use of Telitrip services.',
    contentHtml: '',
    isSystemPage: true,
    status: 'published',
    showInFooter: true,
    footerColumn: 'Legal',
    seo: { metaTitle: 'Terms & Conditions | Telitrip', metaDescription: 'Review the terms and conditions for booking with Telitrip.' },
  },
  {
    slug: 'cancellation-policy',
    title: 'Cancellation Policy',
    subtitle: 'Understand free cancellation deadlines, refunds, and non-refundable rates.',
    contentHtml: '',
    isSystemPage: true,
    status: 'published',
    showInFooter: true,
    footerColumn: 'Legal',
    seo: { metaTitle: 'Cancellation Policy | Telitrip', metaDescription: 'Understand how cancellation deadlines and refunds work on Telitrip.' },
  },
];

let seedPromise = null;
async function ensureSystemPagesSeeded() {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    try {
      const count = await StaticPage.countDocuments();
      if (count === 0) {
        await StaticPage.insertMany(SYSTEM_PAGE_SEEDS, { ordered: false }).catch(() => {});
      }
    } catch (err) {
      console.warn('[StaticPages] Seed check warning:', err.message);
    } finally {
      seedPromise = null;
    }
  })();
  return seedPromise;
}

function sanitizeSlug(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

// ── PUBLIC ROUTES ──────────────────────────────────────────────────────────
publicRouter.get('/', async (req, res) => {
  try {
    await ensureSystemPagesSeeded();
    const pages = await StaticPage.find({ status: 'published' })
      .select('slug title subtitle isSystemPage showInHeader showInFooter footerColumn updatedAt seo')
      .sort({ isSystemPage: -1, title: 1 })
      .lean();
    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
    res.json({ success: true, data: pages });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to load pages' });
  }
});

publicRouter.get('/:slug', async (req, res) => {
  try {
    await ensureSystemPagesSeeded();
    const slug = sanitizeSlug(req.params.slug);
    const page = await StaticPage.findOne({ slug, status: 'published' }).lean();
    if (!page) {
      return res.status(404).json({ success: false, message: 'Page not found' });
    }
    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
    res.json({ success: true, data: page });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Failed to load page' });
  }
});

// ── ADMIN ROUTES ───────────────────────────────────────────────────────────
adminRouter.use(...requireAdmin);

adminRouter.get('/', async (req, res) => {
  try {
    await ensureSystemPagesSeeded();
    const pages = await StaticPage.find({})
      .sort({ isSystemPage: -1, updatedAt: -1 })
      .lean();
    res.json({ success: true, data: pages });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to list pages' });
  }
});

adminRouter.post('/', async (req, res) => {
  try {
    const title = String(req.body?.title || '').trim();
    const slug = sanitizeSlug(req.body?.slug || title);
    if (!title || !slug) {
      return res.status(400).json({ success: false, message: 'Title and valid slug are required' });
    }
    const existing = await StaticPage.findOne({ slug }).lean();
    if (existing) {
      return res.status(409).json({ success: false, message: `A page with slug "/${slug}" already exists` });
    }

    const page = await StaticPage.create({
      slug,
      title,
      subtitle: String(req.body?.subtitle || '').trim(),
      heroImage: sanitizeAssetUrl(req.body?.heroImage),
      contentHtml: sanitizeHtml(String(req.body?.contentHtml || '')),
      faqItems: Array.isArray(req.body?.faqItems)
        ? req.body.faqItems.filter((f) => f?.question?.trim() && f?.answer?.trim())
        : [],
      status: req.body?.status === 'draft' ? 'draft' : 'published',
      isSystemPage: false,
      seo: {
        metaTitle: String(req.body?.seo?.metaTitle || title).trim(),
        metaDescription: String(req.body?.seo?.metaDescription || '').trim(),
        ogImage: sanitizeAssetUrl(req.body?.seo?.ogImage),
        noindex: Boolean(req.body?.seo?.noindex),
      },
      showInHeader: Boolean(req.body?.showInHeader),
      showInFooter: Boolean(req.body?.showInFooter),
      footerColumn: String(req.body?.footerColumn || 'Quick Links').trim(),
      updatedBy: req.user?._id || req.admin?._id || null,
    });

    res.status(201).json({ success: true, data: page, message: 'Page created' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to create page' });
  }
});

adminRouter.put('/:id', async (req, res) => {
  try {
    const page = await StaticPage.findById(req.params.id);
    if (!page) {
      return res.status(404).json({ success: false, message: 'Page not found' });
    }

    if (req.body?.slug && !page.isSystemPage) {
      const nextSlug = sanitizeSlug(req.body.slug);
      if (nextSlug && nextSlug !== page.slug) {
        const clash = await StaticPage.findOne({ slug: nextSlug, _id: { $ne: page._id } }).lean();
        if (clash) {
          return res.status(409).json({ success: false, message: `Slug "/${nextSlug}" is already in use` });
        }
        page.slug = nextSlug;
      }
    }

    if (req.body?.title !== undefined) page.title = String(req.body.title).trim() || page.title;
    if (req.body?.subtitle !== undefined) page.subtitle = String(req.body.subtitle).trim();
    if (req.body?.heroImage !== undefined) page.heroImage = sanitizeAssetUrl(req.body.heroImage);
    if (req.body?.contentHtml !== undefined) page.contentHtml = sanitizeHtml(String(req.body.contentHtml));
    if (Array.isArray(req.body?.faqItems)) {
      page.faqItems = req.body.faqItems.filter((f) => f?.question?.trim() && f?.answer?.trim());
    }
    if (req.body?.status === 'draft' || req.body?.status === 'published') {
      page.status = req.body.status;
    }
    if (req.body?.seo && typeof req.body.seo === 'object') {
      page.seo = {
        metaTitle: String(req.body.seo.metaTitle ?? page.seo?.metaTitle ?? '').trim(),
        metaDescription: String(req.body.seo.metaDescription ?? page.seo?.metaDescription ?? '').trim(),
        ogImage: req.body.seo.ogImage !== undefined ? sanitizeAssetUrl(req.body.seo.ogImage) : String(page.seo?.ogImage ?? '').trim(),
        noindex: Boolean(req.body.seo.noindex ?? page.seo?.noindex),
      };
    }
    if (req.body?.showInHeader !== undefined) page.showInHeader = Boolean(req.body.showInHeader);
    if (req.body?.showInFooter !== undefined) page.showInFooter = Boolean(req.body.showInFooter);
    if (req.body?.footerColumn !== undefined) page.footerColumn = String(req.body.footerColumn || 'Quick Links').trim();
    page.updatedBy = req.user?._id || req.admin?._id || null;

    await page.save();
    res.json({ success: true, data: page, message: 'Page updated' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to update page' });
  }
});

adminRouter.delete('/:id', async (req, res) => {
  try {
    const page = await StaticPage.findById(req.params.id);
    if (!page) {
      return res.status(404).json({ success: false, message: 'Page not found' });
    }
    if (page.isSystemPage && req.query.force !== 'true') {
      return res.status(400).json({
        success: false,
        message: 'System pages cannot be deleted. Set status to Draft to hide it instead.',
      });
    }
    await page.deleteOne();
    res.json({ success: true, message: 'Page deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to delete page' });
  }
});

module.exports = { publicRouter, adminRouter, ensureSystemPagesSeeded };
