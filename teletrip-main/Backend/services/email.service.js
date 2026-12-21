const nodemailer = require('nodemailer');
const crypto = require('crypto');
const dns = require('dns').promises;
const EmailTemplate = require('../models/emailTemplate.model');
const EmailLog = require('../models/emailLog.model');
const User = require('../models/user.model');
const SystemSettings = require('../models/systemsetting.model');
const defaultTemplates = require('../templates/email.templates');
const sanitizeHtml = require('../utils/htmlSanitizer.util');

function escapeHtml(str) {
  const escapeMap = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#x27;'
  };
  return String(str).replace(/[&<>"']/g, char => escapeMap[char]);
}

function interpolate(template, variables) {
  if (!template) return '';
  if (!variables || typeof variables !== 'object') return template;

  return template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
    const value = variables[key];
    if (value === undefined || value === null) return '';
    return escapeHtml(String(value));
  });
}

function htmlToPlainText(html) {
  if (!html || typeof html !== 'string') return '';
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|h[1-6]|li|table)>/gi, '\n')
    .replace(/<\s*td[^>]*>/gi, '  ')
    .replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '$2 ($1)')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#x27;|&#39;/gi, "'")
    .replace(/&copy;/gi, '©')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function fmtLongDate(val) {
  if (!val) return 'N/A';
  const parsed = new Date(val);
  if (Number.isNaN(parsed.getTime())) return String(val);
  return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

function isTransientSmtpError(err) {
  const code = String(err?.code || '').toUpperCase();
  const respCode = Number(err?.responseCode || 0);
  if (['ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'EHOSTUNREACH', 'ESOCKET', 'EAI_AGAIN'].includes(code)) {
    return true;
  }
  return respCode >= 400 && respCode < 500;
}

class EmailService {
  constructor() {
    this._cmsCache = null;
    this._cmsCacheAt = 0;
    this._activeSignature = '';
    this.configSource = 'env';
    this.provider = (process.env.EMAIL_PROVIDER || 'smtp').toLowerCase();

    const initialConfig = this._resolveConfig({});
    this._applyConfig(initialConfig);

    console.log(`[EMAIL] Initializing pooled transport: provider=${this.provider}, host=${this.smtpHost}, port=${this.smtpPort}, from=${this.fromEmail}`);

    if (process.env.NODE_ENV !== 'test') {
      this.transporter.verify()
        .then(() => console.log('[EMAIL] Pooled SMTP connection verified'))
        .catch(err => {
          console.error('[EMAIL] SMTP connection verification warning:', err.message, '| Code:', err.code);
        });
    }
  }

  _resolveConfig(cmsMap = {}) {
    const clean = (val) => (typeof val === 'string' ? val.trim() : val);
    const hasCms = Boolean(
      clean(cmsMap.email_provider) ||
      clean(cmsMap.api_key) ||
      clean(cmsMap.smtp_host) ||
      clean(cmsMap.smtp_user) ||
      clean(cmsMap.smtp_password) ||
      clean(cmsMap.sender_email) ||
      clean(cmsMap.sender_name)
    );

    const provider = String(clean(cmsMap.email_provider) || process.env.EMAIL_PROVIDER || 'smtp').toLowerCase();
    const apiKey = clean(cmsMap.api_key) || (provider === 'resend' ? process.env.RESEND_API_KEY : provider === 'sendgrid' ? process.env.SENDGRID_API_KEY : '') || '';
    const smtpHost = clean(cmsMap.smtp_host) || process.env.SMTP_HOST || 's11145.sgp1.stableserver.net';
    const rawPort = clean(cmsMap.smtp_port) || process.env.SMTP_PORT || '465';
    const smtpPort = parseInt(rawPort, 10) || 465;
    const smtpUser = clean(cmsMap.smtp_user) || process.env.SMTP_USER || 'customer@telitrip.com';
    const smtpPass = clean(cmsMap.smtp_password) || process.env.SMTP_PASS || '';
    const fromName = clean(cmsMap.sender_name) || process.env.FROM_NAME || 'Telitrip';
    const fromEmail = clean(cmsMap.sender_email) || process.env.FROM_EMAIL || smtpUser;
    const replyToEmail = clean(cmsMap.reply_to_email) || process.env.REPLY_TO_EMAIL || fromEmail;
    const adminBccEmail = clean(cmsMap.admin_bcc_email) || process.env.ADMIN_EMAIL || 'customer@telitrip.com';
    const enableTls = cmsMap.enable_tls !== undefined ? Boolean(cmsMap.enable_tls) : true;

    return {
      provider,
      apiKey,
      smtpHost,
      smtpPort,
      smtpUser,
      smtpPass,
      fromName,
      fromEmail,
      replyToEmail,
      adminBccEmail,
      enableTls,
      source: hasCms ? 'cms' : 'env'
    };
  }

  _applyConfig(cfg) {
    const passHash = cfg.smtpPass ? crypto.createHash('sha256').update(cfg.smtpPass).digest('hex').slice(0, 12) : 'none';
    const nextSignature = `${cfg.provider}|${cfg.smtpHost}|${cfg.smtpPort}|${cfg.smtpUser}|${passHash}|${cfg.enableTls}`;

    this.provider = cfg.provider;
    this.apiKey = cfg.apiKey;
    this.smtpHost = cfg.smtpHost;
    this.smtpPort = cfg.smtpPort;
    this.smtpUser = cfg.smtpUser;
    this.smtpPass = cfg.smtpPass;
    this.fromName = cfg.fromName;
    this.fromEmail = cfg.fromEmail;
    this.replyToEmail = cfg.replyToEmail;
    this.adminBccEmail = cfg.adminBccEmail;
    this.enableTls = cfg.enableTls;
    this.configSource = cfg.source;

    if (nextSignature !== this._activeSignature || !this.transporter) {
      if (this.transporter && typeof this.transporter.close === 'function') {
        try {
          this.transporter.close();
        } catch {
          // ignore close errors
        }
      }
      this.transporter = nodemailer.createTransport({
        host: cfg.smtpHost,
        port: cfg.smtpPort,
        secure: cfg.smtpPort === 465,
        ...(cfg.smtpPort !== 465 && cfg.enableTls ? { requireTLS: true } : {}),
        family: 4,
        pool: true,
        maxConnections: parseInt(process.env.SMTP_MAX_CONNECTIONS || '5', 10),
        maxMessages: parseInt(process.env.SMTP_MAX_MESSAGES || '100', 10),
        auth: {
          user: cfg.smtpUser,
          pass: cfg.smtpPass,
        },
        tls: {
          rejectUnauthorized: process.env.SMTP_TLS_REJECT_UNAUTHORIZED !== 'false',
          minVersion: 'TLSv1.2'
        },
        connectionTimeout: 15000,
        greetingTimeout: 15000,
        socketTimeout: 25000
      });
      this._activeSignature = nextSignature;
    }
  }

  async loadSettingsFromCms(force = false) {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    const cacheAgeMs = Date.now() - (this._cmsCacheAt || 0);
    if (!force && this._cmsCache && cacheAgeMs < 60000) {
      return;
    }
    try {
      const docs = await SystemSettings.find({ category: 'email', isActive: { $ne: false } }).lean();
      const cmsMap = {};
      for (const d of docs) {
        if (d?.key) cmsMap[d.key] = d.value;
      }
      this._cmsCache = cmsMap;
      this._cmsCacheAt = Date.now();
      this._applyConfig(this._resolveConfig(cmsMap));
    } catch (err) {
      // Fall back to current env/cached config cleanly if DB query fails
      console.warn('[EMAIL] Could not load CMS email settings, using active config:', err.message);
    }
  }

  async reloadFromCms() {
    this._cmsCache = null;
    this._cmsCacheAt = 0;
    await this.loadSettingsFromCms(true);
    return {
      source: this.configSource,
      provider: this.provider,
      host: this.smtpHost,
      port: this.smtpPort,
      user: this.smtpUser,
      fromName: this.fromName,
      fromEmail: this.fromEmail,
      replyToEmail: this.replyToEmail
    };
  }

  getFromHeader() {
    return `"${this.fromName}" <${this.fromEmail}>`;
  }

  async sendViaHttpApi({ to, bcc, subject, html, text, replyTo }) {
    const fetchFn = typeof fetch !== 'undefined' ? fetch : require('node-fetch');

    const resendKey = this.apiKey || process.env.RESEND_API_KEY;
    if (this.provider === 'resend' && resendKey) {
      const response = await fetchFn('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: this.getFromHeader(),
          to: Array.isArray(to) ? to : [to],
          ...(bcc ? { bcc: Array.isArray(bcc) ? bcc : [bcc] } : {}),
          reply_to: replyTo || this.replyToEmail,
          subject,
          html,
          text
        })
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(json?.message || json?.error?.message || `Resend HTTP ${response.status}`);
      }
      return { messageId: json.id || `<resend-${Date.now()}@telitrip.com>`, provider: 'resend' };
    }

    const sendgridKey = this.apiKey || process.env.SENDGRID_API_KEY;
    if (this.provider === 'sendgrid' && sendgridKey) {
      const toList = (Array.isArray(to) ? to : [to]).map(email => ({ email }));
      const bccList = bcc
        ? (Array.isArray(bcc) ? bcc : [bcc])
            .filter(e => !toList.some(t => t.email.toLowerCase() === String(e).toLowerCase()))
            .map(email => ({ email }))
        : [];
      const response = await fetchFn('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sendgridKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          personalizations: [{ to: toList, ...(bccList.length > 0 ? { bcc: bccList } : {}) }],
          from: { email: this.fromEmail, name: this.fromName },
          reply_to: { email: replyTo || this.replyToEmail, name: this.fromName },
          subject,
          content: [
            { type: 'text/plain', value: text || htmlToPlainText(html) || subject },
            ...(html ? [{ type: 'text/html', value: html }] : [])
          ]
        })
      });
      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        throw new Error(`SendGrid HTTP ${response.status}: ${errText}`);
      }
      return {
        messageId: response.headers.get('x-message-id') || `<sg-${Date.now()}@telitrip.com>`,
        provider: 'sendgrid'
      };
    }

    return null;
  }

  async sendEmail({ to, bcc, skipAdminBcc = false, subject, html, text, replyTo, headers, logMeta }) {
    await this.loadSettingsFromCms();
    const cleanHtml = html ? sanitizeHtml(html) : undefined;
    const plainText = (text && text.trim()) || (cleanHtml ? htmlToPlainText(cleanHtml) : subject || '');
    const domain = (this.fromEmail.split('@')[1] || 'telitrip.com').trim();
    const generatedMessageId = `<${crypto.randomUUID()}@${domain}>`;

    // Automatically BCC admin on transactional correspondence (skip bulk/marketing & self-emails)
    const isMarketingOrBulk = logMeta?.type === 'marketing' || logMeta?.type === 'bulk';
    const toNormalized = (Array.isArray(to) ? to : [to]).map(e => String(e || '').trim().toLowerCase());
    const adminBccCandidate = (!skipAdminBcc && !isMarketingOrBulk && this.adminBccEmail)
      ? String(this.adminBccEmail).trim()
      : '';
    const resolvedBcc = bcc || (
      adminBccCandidate && !toNormalized.includes(adminBccCandidate.toLowerCase())
        ? adminBccCandidate
        : undefined
    );

    let lastError = null;
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const resendKey = this.apiKey || process.env.RESEND_API_KEY;
        const sendgridKey = this.apiKey || process.env.SENDGRID_API_KEY;
        if ((this.provider === 'resend' && resendKey) ||
            (this.provider === 'sendgrid' && sendgridKey)) {
          const apiResult = await this.sendViaHttpApi({
            to,
            bcc: resolvedBcc,
            subject,
            html: cleanHtml,
            text: plainText,
            replyTo
          });
          if (logMeta) {
            await EmailLog.create({
              templateSlug: logMeta.templateSlug || 'custom',
              templateName: logMeta.templateName || logMeta.templateSlug || 'Custom Email',
              recipient: Array.isArray(to) ? to.join(', ') : to,
              recipientUserId: logMeta.recipientUserId,
              subject,
              status: 'sent',
              type: logMeta.type || 'transactional',
              messageId: apiResult.messageId,
              sentAt: new Date(),
              metadata: {
                bookingId: logMeta.bookingId,
                provider: apiResult.provider,
                variables: logMeta.variables,
                rawHtml: cleanHtml
              }
            }).catch(() => {});
          }
          return { success: true, messageId: apiResult.messageId, provider: apiResult.provider };
        }

        const info = await this.transporter.sendMail({
          from: this.getFromHeader(),
          replyTo: replyTo || this.replyToEmail,
          to,
          ...(resolvedBcc ? { bcc: resolvedBcc } : {}),
          subject,
          text: plainText,
          ...(cleanHtml ? { html: cleanHtml } : {}),
          messageId: generatedMessageId,
          ...(headers ? { headers } : {})
        });

        if (logMeta) {
          await EmailLog.create({
            templateSlug: logMeta.templateSlug || 'custom',
            templateName: logMeta.templateName || logMeta.templateSlug || 'Custom Email',
            recipient: Array.isArray(to) ? to.join(', ') : to,
            recipientUserId: logMeta.recipientUserId,
            subject,
            status: 'sent',
            type: logMeta.type || 'transactional',
            messageId: info.messageId || generatedMessageId,
            sentAt: new Date(),
            metadata: {
              bookingId: logMeta.bookingId,
              provider: 'smtp',
              variables: logMeta.variables,
              rawHtml: cleanHtml
            }
          }).catch(() => {});
        }

        return { success: true, messageId: info.messageId || generatedMessageId, provider: 'smtp' };
      } catch (error) {
        lastError = error;
        if (attempt < maxAttempts && isTransientSmtpError(error)) {
          await new Promise(resolve => setTimeout(resolve, attempt * 1000));
          continue;
        }
        break;
      }
    }

    console.error('[EMAIL] Send failed:', lastError?.message);
    if (logMeta) {
      await EmailLog.create({
        templateSlug: logMeta.templateSlug || 'custom',
        templateName: logMeta.templateName || logMeta.templateSlug || 'Custom Email',
        recipient: Array.isArray(to) ? to.join(', ') : to,
        recipientUserId: logMeta.recipientUserId,
        subject,
        status: 'failed',
        type: logMeta.type || 'transactional',
        error: lastError?.message || 'Email delivery failed',
        metadata: {
          bookingId: logMeta.bookingId,
          provider: this.provider,
          variables: logMeta.variables,
          rawHtml: cleanHtml
        }
      }).catch(() => {});
    }

    return { success: false, error: lastError?.message || 'Email delivery failed' };
  }

  async resolveTemplate(slug) {
    const dbTemplate = await EmailTemplate.findOne({
      slug,
      isActive: true,
      isDeleted: false
    });

    if (dbTemplate) {
      return { template: dbTemplate, isDefault: false };
    }

    const defaultTemplate = defaultTemplates[slug];
    if (defaultTemplate) {
      return { template: defaultTemplate, isDefault: true };
    }

    return { template: null, isDefault: false };
  }

  async sendTemplatedEmail(templateSlug, recipientEmail, variables = {}, options = {}) {
    if (!recipientEmail) {
      return { success: false, error: 'Recipient email address is required' };
    }

    const { template, isDefault } = await this.resolveTemplate(templateSlug);
    if (!template) {
      return { success: false, error: `Template not found: ${templateSlug}` };
    }

    const templateSubject = template.subject || '';
    const templateHtmlContent = template.htmlContent || '';
    const templateTextContent = template.textContent || '';
    const templateName = template.name || templateSlug;

    const renderedSubject = interpolate(templateSubject, variables);
    const renderedHtml = sanitizeHtml(interpolate(templateHtmlContent, variables));
    const renderedText = templateTextContent
      ? interpolate(templateTextContent, variables)
      : htmlToPlainText(renderedHtml);

    const delivery = await this.sendEmail({
      to: recipientEmail,
      subject: renderedSubject,
      html: renderedHtml,
      text: renderedText,
      replyTo: options.replyTo,
      headers: options.headers
    });

    await EmailLog.create({
      templateSlug,
      templateName,
      recipient: recipientEmail,
      recipientUserId: options.recipientUserId || undefined,
      subject: renderedSubject,
      status: delivery.success ? 'sent' : 'failed',
      type: options.type || 'transactional',
      messageId: delivery.messageId,
      ...(delivery.success ? { sentAt: new Date() } : { error: delivery.error }),
      metadata: {
        ...(options.metadata || {}),
        bookingId: options.bookingId || options.metadata?.bookingId,
        provider: delivery.provider || this.provider,
        variables
      }
    }).catch(logErr => console.warn('[EMAIL] Failed to write EmailLog:', logErr.message));

    if (delivery.success && !isDefault && template._id) {
      await EmailTemplate.updateOne(
        { _id: template._id },
        {
          $inc: { 'metadata.sendCount': 1 },
          $set: { 'metadata.lastSentAt': new Date() }
        }
      ).catch(() => {});
    }

    return delivery;
  }

  async getAdminAlertRecipients() {
    const recipients = new Set();
    const envEmails = [
      ...(process.env.ADMIN_ALERT_EMAILS ? process.env.ADMIN_ALERT_EMAILS.split(',') : []),
      ...(process.env.ADMIN_EMAIL ? process.env.ADMIN_EMAIL.split(',') : [])
    ];
    envEmails
      .map(e => e.trim().toLowerCase())
      .filter(e => e && e.includes('@'))
      .forEach(e => recipients.add(e));

    try {
      const admins = await User.find({
        role: { $in: ['admin', 'super_admin'] },
        status: { $ne: 'suspended' }
      })
        .select('email')
        .lean();
      admins
        .map(a => a?.email?.trim().toLowerCase())
        .filter(e => e && e.includes('@'))
        .forEach(e => recipients.add(e));
    } catch (err) {
      console.warn('[EMAIL] Could not query admin users for alerts:', err.message);
    }

    if (recipients.size === 0 && this.fromEmail) {
      recipients.add(this.fromEmail.trim().toLowerCase());
    }

    return Array.from(recipients);
  }

  async sendAdminAlert(templateSlug, variables = {}, options = {}) {
    const recipients = await this.getAdminAlertRecipients();
    if (recipients.length === 0) {
      return { success: false, error: 'No admin alert recipients configured' };
    }
    const results = await Promise.all(
      recipients.map(email =>
        this.sendTemplatedEmail(templateSlug, email, variables, {
          ...options,
          type: 'system'
        })
      )
    );
    return {
      success: results.some(r => r.success),
      sentTo: recipients,
      results
    };
  }

  async sendWelcomeEmail(user) {
    return this.sendTemplatedEmail(
      'welcome',
      user.email,
      {
        firstName: user.fullname?.firstname || 'Traveler',
        exploreUrl: `${process.env.FRONTEND_URL || 'https://telitrip.com'}/destinations`
      },
      { recipientUserId: user._id }
    );
  }

  async sendPasswordResetEmail(user, resetToken) {
    return this.sendTemplatedEmail(
      'password_reset',
      user.email,
      {
        firstName: user.fullname?.firstname || 'User',
        resetLink: `${process.env.FRONTEND_URL || 'https://telitrip.com'}/reset-password/${resetToken}`,
        expiryTime: '10 minutes'
      },
      { recipientUserId: user._id }
    );
  }

  async sendBookingConfirmation(user, booking) {
    const rawTotal = parseFloat(booking.pricing?.totalAmount ?? booking.totalAmount ?? 0);
    return this.sendTemplatedEmail(
      'booking_confirmation',
      user.email,
      {
        userName: user.fullname?.firstname || 'Customer',
        bookingReference: booking.bookingReference || booking.bookingId || '',
        hotelName: booking.hotelBooking?.hotelName || booking.hotelName || 'Hotel Reservation',
        checkInDate: fmtLongDate(booking.hotelBooking?.checkIn || booking.checkIn),
        checkOutDate: fmtLongDate(booking.hotelBooking?.checkOut || booking.checkOut),
        totalAmount: `PKR ${Math.round(rawTotal).toLocaleString()}`,
        guests: String(booking.guests || 1),
        rooms: String(booking.rooms || booking.hotelBooking?.rooms?.length || 1),
        voucherUrl: `${process.env.FRONTEND_URL || 'https://telitrip.com'}/account`
      },
      { recipientUserId: user._id, bookingId: booking._id ? String(booking._id) : undefined }
    );
  }

  async sendHcnEmail({ to, guestName, bookingReference, hotelName, checkIn, checkOut, roomName, hcn, customMessage, bookingId }) {
    const defaultMsg = 'Please show this Hotel Confirmation Number (HCN) at the hotel reception upon arrival to fast-track your check-in and ensure smooth entry.';
    return this.sendTemplatedEmail(
      'hotel_hcn_fasttrack',
      to,
      {
        guestName: guestName || 'Valued Guest',
        bookingReference: bookingReference || 'N/A',
        hotelName: hotelName || 'Your Hotel',
        roomName: roomName || 'Confirmed Room',
        checkInDate: fmtLongDate(checkIn),
        checkOutDate: fmtLongDate(checkOut),
        hcn: hcn || '',
        customMessage: (customMessage && customMessage.trim()) || defaultMsg
      },
      { type: 'transactional', bookingId: bookingId ? String(bookingId) : undefined }
    );
  }

  async retryEmailLog(logId) {
    const log = await EmailLog.findById(logId);
    if (!log) {
      return { success: false, error: 'Email log entry not found' };
    }

    let result;
    if (log.templateSlug && log.templateSlug !== 'custom') {
      const vars = log.metadata?.variables || {};
      const { template } = await this.resolveTemplate(log.templateSlug);
      if (template) {
        const renderedSubject = interpolate(template.subject || log.subject, vars);
        const renderedHtml = sanitizeHtml(interpolate(template.htmlContent || '', vars));
        const renderedText = template.textContent
          ? interpolate(template.textContent, vars)
          : htmlToPlainText(renderedHtml);
        result = await this.sendEmail({
          to: log.recipient,
          subject: renderedSubject,
          html: renderedHtml,
          text: renderedText
        });
      }
    }

    if (!result) {
      result = await this.sendEmail({
        to: log.recipient,
        subject: log.subject,
        html: log.metadata?.rawHtml || `<p>${escapeHtml(log.subject)}</p>`,
        text: log.subject
      });
    }

    log.metadata = {
      ...(log.metadata || {}),
      retryCount: (log.metadata?.retryCount || 0) + 1
    };
    if (result.success) {
      log.status = 'sent';
      log.messageId = result.messageId;
      log.sentAt = new Date();
      log.error = undefined;
    } else {
      log.status = 'failed';
      log.error = result.error;
    }
    await log.save();

    return { success: result.success, log, error: result.error };
  }

  async getDeliverabilityHealth() {
    await this.loadSettingsFromCms(true);
    const domain = (this.fromEmail.split('@')[1] || 'telitrip.com').trim();
    const health = {
      provider: this.provider,
      configSource: this.configSource,
      smtpHost: this.smtpHost,
      smtpPort: this.smtpPort,
      fromName: this.fromName,
      fromEmail: this.fromEmail,
      replyToEmail: this.replyToEmail,
      domain,
      redisQueueConfigured: Boolean(process.env.REDIS_URL),
      transport: { ok: false, message: '' },
      dns: {
        mx: { ok: false, records: [] },
        spf: { ok: false, record: null },
        dmarc: { ok: false, record: null },
        dkim: { ok: false, selector: null, record: null }
      }
    };

    try {
      if (this.provider === 'resend') {
        const key = this.apiKey || process.env.RESEND_API_KEY;
        health.transport = key
          ? { ok: true, message: `Resend HTTPS API configured (source: ${this.configSource.toUpperCase()})` }
          : { ok: false, message: 'Resend API key is missing' };
      } else if (this.provider === 'sendgrid') {
        const key = this.apiKey || process.env.SENDGRID_API_KEY;
        health.transport = key
          ? { ok: true, message: `SendGrid HTTPS API configured (source: ${this.configSource.toUpperCase()})` }
          : { ok: false, message: 'SendGrid API key is missing' };
      } else {
        await this.transporter.verify();
        health.transport = {
          ok: true,
          message: `SMTP connected (${this.smtpHost}:${this.smtpPort}, source: ${this.configSource.toUpperCase()})`
        };
      }
    } catch (err) {
      health.transport = { ok: false, message: err.message || 'SMTP verification failed' };
    }

    try {
      const mx = await dns.resolveMx(domain);
      health.dns.mx = {
        ok: Array.isArray(mx) && mx.length > 0,
        records: (mx || []).sort((a, b) => a.priority - b.priority).map(m => `${m.exchange} (prio ${m.priority})`)
      };
    } catch (err) {
      health.dns.mx = { ok: false, records: [], error: err.code || err.message };
    }

    try {
      const txtRecords = await dns.resolveTxt(domain);
      const flat = (txtRecords || []).map(chunks => chunks.join(''));
      const spf = flat.find(r => r.toLowerCase().startsWith('v=spf1')) || null;
      health.dns.spf = { ok: Boolean(spf), record: spf };
    } catch (err) {
      health.dns.spf = { ok: false, record: null, error: err.code || err.message };
    }

    try {
      const dmarcRecords = await dns.resolveTxt(`_dmarc.${domain}`);
      const flat = (dmarcRecords || []).map(chunks => chunks.join(''));
      const dmarc = flat.find(r => r.toLowerCase().startsWith('v=dmarc1')) || null;
      health.dns.dmarc = { ok: Boolean(dmarc), record: dmarc };
    } catch (err) {
      health.dns.dmarc = { ok: false, record: null, error: err.code || err.message };
    }

    const selectors = [
      process.env.DKIM_SELECTOR,
      'default',
      'mail',
      'dkim',
      'resend',
      's1'
    ].filter(Boolean);

    for (const sel of selectors) {
      try {
        const res = await dns.resolveTxt(`${sel}._domainkey.${domain}`);
        const flat = (res || []).map(chunks => chunks.join(''));
        const rec = flat.find(r => r.includes('v=DKIM1') || r.includes('k=rsa') || r.includes('p=')) || null;
        if (rec) {
          health.dns.dkim = { ok: true, selector: sel, record: rec.slice(0, 140) };
          break;
        }
      } catch {
        // check next selector
      }
    }

    return health;
  }

  async queueBulkEmail(templateId, recipientFilter, customVariables = {}) {
    const template = await EmailTemplate.findOne({
      _id: templateId,
      isActive: true,
      isDeleted: false
    });

    if (!template) {
      return { success: false, error: 'Template not found or inactive' };
    }

    const userQuery = {};
    if (recipientFilter.userIds && recipientFilter.userIds.length > 0) {
      userQuery._id = { $in: recipientFilter.userIds };
    } else if (recipientFilter.segment === 'active') {
      userQuery.status = 'active';
    } else if (recipientFilter.segment === 'inactive') {
      userQuery.status = { $in: ['inactive', 'suspended'] };
    }

    const users = await User.find(userQuery).select('email fullname _id').lean();
    if (!users || users.length === 0) {
      return { success: false, error: 'No recipients found' };
    }

    const recipients = users.map(u => ({
      email: u.email,
      firstName: u.fullname?.firstname || 'Customer',
      userId: u._id.toString()
    }));

    const bulkJobId = crypto.randomUUID();
    const BATCH_SIZE = 50;
    const batches = [];
    for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
      batches.push(recipients.slice(i, i + BATCH_SIZE));
    }

    const logEntries = recipients.map(recipient => ({
      templateSlug: template.slug,
      templateName: template.name,
      recipient: recipient.email,
      recipientUserId: recipient.userId,
      subject: template.subject,
      status: 'queued',
      type: 'bulk',
      metadata: {
        bulkJobId,
        variables: customVariables
      }
    }));

    await EmailLog.insertMany(logEntries);

    const { getEmailQueue, processBulkBatchInMemory } = require('./emailQueue.service');
    const queue = getEmailQueue();

    if (queue) {
      const jobIds = [];
      for (const batch of batches) {
        const job = await queue.add(
          'sendBulk',
          { recipients: batch, templateId, customVariables, bulkJobId },
          { attempts: 3, backoff: { type: 'exponential', delay: 5000 } }
        );
        jobIds.push(job.id.toString());
      }
      return { success: true, queued: recipients.length, jobIds, mode: 'bull-redis' };
    }

    // In-process asynchronous fallback when Redis is not provisioned
    const jobIds = batches.map((_, idx) => `${bulkJobId}-batch-${idx + 1}`);
    setImmediate(() => {
      (async () => {
        for (const batch of batches) {
          await processBulkBatchInMemory({ recipients: batch, template, customVariables, bulkJobId });
        }
      })().catch(err => console.error('[EMAIL-BULK] In-process queue error:', err.message));
    });

    return { success: true, queued: recipients.length, jobIds, mode: 'in-process' };
  }

  async logEmail(logData) {
    return EmailLog.create(logData);
  }

  async getEmailStats(dateRange) {
    const match = {};
    if (dateRange && dateRange.start && dateRange.end) {
      match.createdAt = {
        $gte: new Date(dateRange.start),
        $lte: new Date(dateRange.end)
      };
    }

    const results = await EmailLog.aggregate([
      { $match: match },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);

    const stats = { sent: 0, delivered: 0, failed: 0, bounced: 0 };
    for (const entry of results) {
      if (Object.prototype.hasOwnProperty.call(stats, entry._id)) {
        stats[entry._id] = entry.count;
      }
    }

    return stats;
  }
}

const emailServiceInstance = new EmailService();

module.exports = emailServiceInstance;
module.exports.interpolate = interpolate;
module.exports.escapeHtml = escapeHtml;
module.exports.htmlToPlainText = htmlToPlainText;
module.exports.fmtLongDate = fmtLongDate;
module.exports.EmailService = EmailService;
