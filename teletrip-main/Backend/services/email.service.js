const nodemailer = require('nodemailer');
const crypto = require('crypto');
const EmailTemplate = require('../models/emailTemplate.model');
const EmailLog = require('../models/emailLog.model');
const User = require('../models/user.model');
const defaultTemplates = require('../templates/email.templates');

/**
 * Escapes HTML special characters in a string to prevent XSS.
 * Replaces &, <, >, ", and ' with their HTML entity equivalents.
 * @param {string} str - The string to escape
 * @returns {string} The escaped string
 */
function escapeHtml(str) {
  const escapeMap = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#x27;'
  };
  return str.replace(/[&<>"']/g, char => escapeMap[char]);
}

/**
 * Replaces {{key}} placeholders in a template string with HTML-escaped variable values.
 * - Unmatched placeholders are replaced with empty string
 * - Does not mutate the original template or variables object
 * - Does not perform nested/recursive interpolation
 * @param {string} template - The template string containing {{key}} placeholders
 * @param {Object} variables - Key-value pairs for placeholder replacement
 * @returns {string} The interpolated string
 */
function interpolate(template, variables) {
  if (!template) return '';
  if (!variables || typeof variables !== 'object') return template;

  return template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
    const value = variables[key];
    if (value === undefined || value === null) return '';
    return escapeHtml(String(value));
  });
}

class EmailService {
  constructor() {
    const smtpPort = parseInt(process.env.SMTP_PORT || '465');
    const smtpHost = process.env.SMTP_HOST || 's11145.sgp1.stableserver.net';
    const smtpUser = process.env.SMTP_USER || 'customer@telitrip.com';
    
    console.log(`[EMAIL] Initializing SMTP: host=${smtpHost}, port=${smtpPort}, user=${smtpUser}, secure=${smtpPort === 465}`);
    
    this.transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465, // true for 465 (SSL), false for 587 (STARTTLS)
      auth: {
        user: smtpUser,
        pass: process.env.SMTP_PASS,
      },
      tls: {
        rejectUnauthorized: process.env.SMTP_TLS_REJECT_UNAUTHORIZED !== 'false',
        minVersion: 'TLSv1.2'
      },
      connectionTimeout: 15000, // 15s connection timeout
      greetingTimeout: 15000,   // 15s greeting timeout
      socketTimeout: 20000      // 20s socket timeout
    });
    
    // Verify connection on startup (non-blocking, skip in test)
    if (process.env.NODE_ENV !== 'test') {
      this.transporter.verify()
        .then(() => console.log('[EMAIL] SMTP connection verified successfully'))
        .catch(err => {
          console.error('[EMAIL] SMTP connection verification FAILED:', err.message, '| Code:', err.code);
          console.error('[EMAIL] Hint: If on Render, try SMTP_PORT=587 (STARTTLS) instead of 465 (SSL)');
        });
    }
  }

  async sendEmail({ to, subject, html, text }) {
    try {
      const info = await this.transporter.sendMail({
        from: `"${process.env.FROM_NAME || 'Telitrip'}" <${process.env.FROM_EMAIL || process.env.SMTP_USER || 'customer@telitrip.com'}>`,
        to,
        subject,
        text,
        html,
      });

      console.log('Email sent:', info.messageId);
      return { success: true, messageId: info.messageId };
    } catch (error) {
      console.error('Email sending failed:', error);
      return { success: false, error: error.message };
    }
  }

  async sendWelcomeEmail(user) {
    return this.sendTemplatedEmail('welcome', user.email, {
      firstName: user.fullname?.firstname || 'Traveler',
      exploreUrl: `${process.env.FRONTEND_URL || 'https://telitrip.com'}/destinations`
    });
  }

  async sendPasswordResetEmail(user, resetToken) {
    return this.sendTemplatedEmail('password_reset', user.email, {
      firstName: user.fullname?.firstname || 'User',
      resetLink: `${process.env.FRONTEND_URL}/reset-password/${resetToken}`,
      expiryTime: '10 minutes'
    });
  }

  async sendBookingConfirmation(user, booking) {
    return this.sendTemplatedEmail('booking_confirmation', user.email, {
      userName: user.fullname?.firstname || 'Customer',
      bookingReference: booking.bookingId,
      hotelName: booking.hotelName,
      checkInDate: booking.checkIn?.toDateString?.() || String(booking.checkIn),
      checkOutDate: booking.checkOut?.toDateString?.() || String(booking.checkOut),
      totalAmount: `€${booking.totalAmount?.toFixed?.(2) || booking.totalAmount}`,
      guests: String(booking.guests || 1),
      rooms: String(booking.rooms || 1)
    });
  }

  /**
   * Resolves an email template by slug.
   * First queries MongoDB for an active, non-deleted template matching the slug.
   * Falls back to hardcoded defaults from email.templates.js if no DB template found.
   * Returns { template: null, isDefault: false } if neither exists.
   *
   * @param {string} slug - The template slug to resolve
   * @returns {Promise<{ template: object|null, isDefault: boolean }>}
   */
  async resolveTemplate(slug) {
    // Step 1: Try database first
    const dbTemplate = await EmailTemplate.findOne({
      slug: slug,
      isActive: true,
      isDeleted: false
    });

    if (dbTemplate) {
      return { template: dbTemplate, isDefault: false };
    }

    // Step 2: Fallback to hardcoded defaults
    const defaultTemplate = defaultTemplates[slug];

    if (defaultTemplate) {
      return { template: defaultTemplate, isDefault: true };
    }

    // Step 3: No template found
    return { template: null, isDefault: false };
  }

  /**
   * Sends a templated email by resolving the template, interpolating variables,
   * sending via SMTP, and logging the result.
   *
   * @param {string} templateSlug - The template slug to resolve
   * @param {string} recipientEmail - The recipient email address
   * @param {Object} variables - Key-value pairs for placeholder replacement
   * @param {Object} [options={}] - Additional options (e.g., recipientUserId, type)
   * @returns {Promise<{ success: boolean, messageId?: string, error?: string }>}
   */
  async sendTemplatedEmail(templateSlug, recipientEmail, variables = {}, options = {}) {
    // Step 1: Resolve template
    const { template, isDefault } = await this.resolveTemplate(templateSlug);

    if (!template) {
      return { success: false, error: 'Template not found' };
    }

    // Step 2: Extract subject and htmlContent from template
    const templateSubject = template.subject || '';
    const templateHtmlContent = template.htmlContent || '';
    const templateName = template.name || templateSlug;

    // Step 3: Interpolate variables into subject and htmlContent
    const renderedSubject = interpolate(templateSubject, variables);
    const renderedHtml = interpolate(templateHtmlContent, variables);

    try {
      // Step 4: Send via SMTP
      const info = await this.transporter.sendMail({
        from: `"${process.env.FROM_NAME || 'Telitrip'}" <${process.env.FROM_EMAIL || process.env.SMTP_USER || 'customer@telitrip.com'}>`,
        to: recipientEmail,
        subject: renderedSubject,
        html: renderedHtml,
      });

      // Step 5: Log success
      await EmailLog.create({
        templateSlug,
        templateName,
        recipient: recipientEmail,
        recipientUserId: options.recipientUserId || undefined,
        subject: renderedSubject,
        status: 'sent',
        type: options.type || 'transactional',
        messageId: info.messageId,
        sentAt: new Date(),
        metadata: {
          variables,
        },
      });

      // Step 6: Increment template metadata (only for DB templates)
      if (!isDefault && template._id) {
        await EmailTemplate.updateOne(
          { _id: template._id },
          {
            $inc: { 'metadata.sendCount': 1 },
            $set: { 'metadata.lastSentAt': new Date() },
          }
        );
      }

      return { success: true, messageId: info.messageId };
    } catch (error) {
      // Step 7: Log failure
      await EmailLog.create({
        templateSlug,
        templateName,
        recipient: recipientEmail,
        recipientUserId: options.recipientUserId || undefined,
        subject: renderedSubject,
        status: 'failed',
        type: options.type || 'transactional',
        error: error.message,
        metadata: {
          variables,
        },
      });

      return { success: false, error: error.message };
    }
  }

  /**
   * Queues a bulk email operation for asynchronous processing via Bull queue.
   *
   * Validates that the template exists and is active, resolves recipients from
   * the provided filter, batches them into groups of 50, adds each batch to the
   * Bull emailQueue, and creates an EmailLog entry per recipient.
   *
   * @param {string} templateId - MongoDB ObjectId string for the EmailTemplate
   * @param {Object} recipientFilter - Filter to resolve recipients
   * @param {string} recipientFilter.segment - 'all' | 'active' | 'inactive'
   * @param {string[]} [recipientFilter.userIds] - Optional array of specific user IDs
   * @param {Object} [customVariables={}] - Extra variables to merge per recipient
   * @returns {Promise<{ success: boolean, queued?: number, jobIds?: string[], error?: string }>}
   */
  async queueBulkEmail(templateId, recipientFilter, customVariables = {}) {
    // Lazy-load the queue to avoid circular dependency issues at module load time
    const { emailQueue } = require('./emailQueue.service');

    // Step 1: Validate template exists and is active
    const template = await EmailTemplate.findOne({
      _id: templateId,
      isActive: true,
      isDeleted: false,
    });

    if (!template) {
      return { success: false, error: 'Template not found or inactive' };
    }

    // Step 2: Resolve recipients from filter
    const userQuery = {};

    if (recipientFilter.userIds && recipientFilter.userIds.length > 0) {
      userQuery._id = { $in: recipientFilter.userIds };
    } else if (recipientFilter.segment === 'active') {
      userQuery.status = 'active';
    } else if (recipientFilter.segment === 'inactive') {
      userQuery.status = { $in: ['inactive', 'suspended'] };
    }
    // 'all' segment uses no filter

    const users = await User.find(userQuery)
      .select('email fullname _id')
      .lean();

    if (!users || users.length === 0) {
      return { success: false, error: 'No recipients found' };
    }

    // Step 3: Map users to recipient objects
    const recipients = users.map(user => ({
      email: user.email,
      firstName: user.fullname?.firstname || 'Customer',
      userId: user._id.toString(),
    }));

    // Step 4: Generate a unique bulk job ID for this operation
    const bulkJobId = crypto.randomUUID();

    // Step 5: Batch recipients into groups of 50
    const BATCH_SIZE = 50;
    const batches = [];
    for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
      batches.push(recipients.slice(i, i + BATCH_SIZE));
    }

    // Step 6: Create EmailLog entries for all recipients with status 'queued'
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
        variables: customVariables,
      },
    }));

    await EmailLog.insertMany(logEntries);

    // Step 7: Add each batch to the Bull queue
    const jobIds = [];
    for (const batch of batches) {
      const job = await emailQueue.add('sendBulk', {
        recipients: batch,
        templateId: templateId,
        customVariables,
        bulkJobId,
      }, {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
      });

      jobIds.push(job.id.toString());
    }

    return {
      success: true,
      queued: recipients.length,
      jobIds,
    };
  }

  /**
   * Creates an EmailLog document with the provided data.
   *
   * @param {Object} logData - The log data to persist
   * @param {string} logData.templateSlug - The template slug
   * @param {string} logData.templateName - The template name
   * @param {string} logData.recipient - The recipient email address
   * @param {string} logData.subject - The email subject
   * @param {string} logData.status - The delivery status (queued, sent, delivered, failed, bounced)
   * @param {string} [logData.type] - The email type (transactional, bulk, system)
   * @param {string} [logData.messageId] - The SMTP message ID
   * @param {string} [logData.error] - Error message if failed
   * @param {Object} [logData.metadata] - Additional metadata
   * @returns {Promise<Object>} The created EmailLog document
   */
  async logEmail(logData) {
    return EmailLog.create(logData);
  }

  /**
   * Aggregates EmailLog documents by status for a given date range.
   * Returns counts for sent, delivered, failed, and bounced statuses.
   *
   * @param {{ start: Date, end: Date }} dateRange - The date range to aggregate over
   * @returns {Promise<{ sent: number, delivered: number, failed: number, bounced: number }>}
   */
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
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 }
        }
      }
    ]);

    const stats = { sent: 0, delivered: 0, failed: 0, bounced: 0 };
    for (const entry of results) {
      if (stats.hasOwnProperty(entry._id)) {
        stats[entry._id] = entry.count;
      }
    }

    return stats;
  }

  /**
   * Sends a personal Hotel Confirmation Number (HCN) email to the client for fast-track check-in.
   */
  async sendHcnEmail({ to, guestName, bookingReference, hotelName, checkIn, checkOut, roomName, hcn, customMessage }) {
    const safeGuest = escapeHtml(guestName || 'Valued Guest');
    const safeRef = escapeHtml(bookingReference || 'N/A');
    const safeHotel = escapeHtml(hotelName || 'Your Hotel');
    const safeRoom = escapeHtml(roomName || 'Confirmed Room');
    const safeHcn = escapeHtml(hcn || '');
    const fmtDate = (d) => {
      if (!d) return 'N/A';
      const parsed = new Date(d);
      if (isNaN(parsed.getTime())) return String(d);
      return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    };
    const safeCheckIn = escapeHtml(fmtDate(checkIn));
    const safeCheckOut = escapeHtml(fmtDate(checkOut));
    const defaultMsg = 'Please show this Hotel Confirmation Number (HCN) at the hotel reception upon arrival to fast-track your check-in and ensure smooth entry.';
    const safeMsg = escapeHtml((customMessage && customMessage.trim()) || defaultMsg).replace(/\n/g, '<br/>');

    const subject = `Your Hotel Confirmation Number (HCN) — ${hotelName || 'Booking'} (${bookingReference || 'Telitrip'})`;
    const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <div style="max-width:600px;margin:24px auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,#0f172a 0%,#1d4ed8 100%);padding:28px 32px;color:#ffffff;">
      <div style="font-size:12px;letter-spacing:0.14em;text-transform:uppercase;opacity:0.8;font-weight:700;">Telitrip Concierge</div>
      <h1 style="margin:6px 0 0;font-size:22px;font-weight:700;letter-spacing:-0.02em;">Your Hotel Confirmation Number (HCN)</h1>
    </div>
    <div style="padding:28px 32px;">
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Dear ${safeGuest},</p>
      <p style="margin:0 0 22px;font-size:14px;line-height:1.65;color:#334155;">${safeMsg}</p>

      <div style="background:#eff6ff;border:2px solid #2563eb;border-radius:14px;padding:20px;text-align:center;margin-bottom:24px;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.14em;color:#1d4ed8;">Hotel Confirmation Number (HCN)</div>
        <div style="font-size:28px;font-weight:800;letter-spacing:0.06em;color:#0f172a;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;margin-top:6px;">${safeHcn}</div>
        <div style="font-size:12px;color:#475569;margin-top:6px;">Present this number at the hotel front desk at check-in</div>
      </div>

      <table style="width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
        <tr style="border-bottom:1px solid #f1f5f9;">
          <td style="padding:10px 14px;color:#64748b;width:40%;">Telitrip Reference</td>
          <td style="padding:10px 14px;font-weight:700;color:#0f172a;text-align:right;font-family:ui-monospace,monospace;">${safeRef}</td>
        </tr>
        <tr style="border-bottom:1px solid #f1f5f9;">
          <td style="padding:10px 14px;color:#64748b;">Hotel</td>
          <td style="padding:10px 14px;font-weight:600;color:#0f172a;text-align:right;">${safeHotel}</td>
        </tr>
        <tr style="border-bottom:1px solid #f1f5f9;">
          <td style="padding:10px 14px;color:#64748b;">Room</td>
          <td style="padding:10px 14px;font-weight:600;color:#0f172a;text-align:right;">${safeRoom}</td>
        </tr>
        <tr style="border-bottom:1px solid #f1f5f9;">
          <td style="padding:10px 14px;color:#64748b;">Check-in</td>
          <td style="padding:10px 14px;font-weight:600;color:#0f172a;text-align:right;">${safeCheckIn}</td>
        </tr>
        <tr>
          <td style="padding:10px 14px;color:#64748b;">Check-out</td>
          <td style="padding:10px 14px;font-weight:600;color:#0f172a;text-align:right;">${safeCheckOut}</td>
        </tr>
      </table>

      <p style="margin:22px 0 0;font-size:12px;color:#64748b;line-height:1.6;">
        Need help? Reply to this email or contact Telitrip 24/7 Support at <a href="mailto:customer@telitrip.com" style="color:#2563eb;text-decoration:none;">customer@telitrip.com</a> or WhatsApp +92 300 0347881.
      </p>
    </div>
  </div>
</body>
</html>`;

    const text = `Dear ${guestName || 'Valued Guest'},\n\n${(customMessage && customMessage.trim()) || defaultMsg}\n\nHotel Confirmation Number (HCN): ${hcn}\nTelitrip Reference: ${bookingReference || 'N/A'}\nHotel: ${hotelName || 'Your Hotel'}\nRoom: ${roomName || 'Confirmed Room'}\nCheck-in: ${fmtDate(checkIn)}\nCheck-out: ${fmtDate(checkOut)}\n\nSupport: customer@telitrip.com | +92 300 0347881`;

    return this.sendEmail({ to, subject, html, text });
  }
}

const emailServiceInstance = new EmailService();

module.exports = emailServiceInstance;
module.exports.interpolate = interpolate;
module.exports.escapeHtml = escapeHtml;
module.exports.EmailService = EmailService;