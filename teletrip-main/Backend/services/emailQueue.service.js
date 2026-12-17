const EmailTemplate = require('../models/emailTemplate.model');
const EmailLog = require('../models/emailLog.model');

let emailQueueInstance = null;

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function processBulkBatch({ recipients, template, customVariables = {}, bulkJobId }) {
  const emailService = require('./email.service');
  const { interpolate } = emailService;
  const unsubscribeEmail = process.env.FROM_EMAIL || process.env.SMTP_USER || 'customer@telitrip.com';

  let sent = 0;
  let failed = 0;

  for (let idx = 0; idx < recipients.length; idx++) {
    const recipient = recipients[idx];
    try {
      const variables = {
        ...customVariables,
        userName: recipient.firstName || 'Customer',
        userEmail: recipient.email
      };

      const renderedSubject = interpolate(template.subject, variables);
      const renderedHtml = interpolate(template.htmlContent, variables);

      const res = await emailService.sendEmail({
        to: recipient.email,
        subject: renderedSubject,
        html: renderedHtml,
        headers: {
          'List-Unsubscribe': `<mailto:${unsubscribeEmail}?subject=unsubscribe>`
        }
      });

      if (res.success) {
        await EmailLog.updateOne(
          { recipient: recipient.email, 'metadata.bulkJobId': bulkJobId, status: 'queued' },
          { $set: { status: 'sent', messageId: res.messageId, sentAt: new Date() } }
        );
        sent++;
      } else {
        throw new Error(res.error || 'Failed to deliver bulk email');
      }
    } catch (error) {
      await EmailLog.updateOne(
        { recipient: recipient.email, 'metadata.bulkJobId': bulkJobId, status: 'queued' },
        { $set: { status: 'failed', error: error.message } }
      );
      failed++;
    }

    if (idx < recipients.length - 1) {
      await delay(150);
    }
  }

  return { sent, failed };
}

function getEmailQueue() {
  if (!process.env.REDIS_URL) {
    return null;
  }

  if (emailQueueInstance) {
    return emailQueueInstance;
  }

  try {
    const Bull = require('bull');
    emailQueueInstance = new Bull('emailQueue', process.env.REDIS_URL);

    emailQueueInstance.process('sendBulk', async (job) => {
      const { recipients, templateId, customVariables, bulkJobId } = job.data;
      const template = await EmailTemplate.findById(templateId);
      if (!template) {
        throw new Error(`Template not found: ${templateId}`);
      }
      return processBulkBatch({ recipients, template, customVariables, bulkJobId });
    });

    emailQueueInstance.on('error', (err) => {
      console.error('[EMAIL-QUEUE] Bull/Redis error:', err.message);
    });

    return emailQueueInstance;
  } catch (err) {
    console.warn('[EMAIL-QUEUE] Falling back to in-process bulk runner:', err.message);
    return null;
  }
}

module.exports = {
  getEmailQueue,
  processBulkBatchInMemory: processBulkBatch,
  get emailQueue() {
    return getEmailQueue();
  }
};
