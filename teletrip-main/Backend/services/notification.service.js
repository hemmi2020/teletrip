const nodemailer = require('nodemailer');
const Notification = require('../models/notification.model');
const { asyncErrorHandler } = require('../middlewares/errorHandler.middleware');
const emailService = require('./email.service');

function formatDateSafe(val) {
  if (!val) return '';
  const dt = new Date(val);
  return Number.isNaN(dt.getTime()) ? '' : dt.toLocaleDateString();
}

function resolveUserName(user, fallback = 'Customer') {
  if (!user || typeof user !== 'object') return fallback;
  if (typeof user.fullname === 'string' && user.fullname.trim()) {
    return user.fullname.trim();
  }
  if (user.fullname && typeof user.fullname === 'object') {
    const combined = [user.fullname.firstname, user.fullname.lastname].filter(Boolean).join(' ').trim();
    if (combined) return combined;
  }
  const firstLast = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  if (firstLast) return firstLast;
  return fallback;
}

function resolveFirstName(user, fallback = 'Customer') {
  if (!user || typeof user !== 'object') return fallback;
  if (user.fullname && typeof user.fullname === 'object' && user.fullname.firstname) {
    return user.fullname.firstname;
  }
  if (typeof user.fullname === 'string' && user.fullname.trim()) {
    return user.fullname.trim().split(/\s+/)[0];
  }
  if (user.firstName) return user.firstName;
  return fallback;
}

function extractBookingVars(booking = {}) {
  const b = booking || {};
  const userName =
    b.user?.fullname?.firstname ||
    b.userId?.fullname?.firstname ||
    b.userId?.firstName ||
    b.userDetails?.fullname?.firstname ||
    b.userDetails?.firstName ||
    b.guestInfo?.primaryGuest?.firstName ||
    'Customer';

  const hotelName =
    b.hotelBooking?.hotelName ||
    b.hotelId?.name ||
    b.hotelName ||
    'Hotel';

  const checkInDate = formatDateSafe(b.checkInDate || b.hotelBooking?.checkIn);
  const checkOutDate = formatDateSafe(b.checkOutDate || b.hotelBooking?.checkOut);
  const totalAmount = b.pricing?.totalAmount ?? b.totalAmount ?? 0;
  const guests =
    b.guests ??
    b.guestInfo?.totalGuests?.adults ??
    b.hotelBooking?.rooms?.[0]?.adults ??
    1;
  const rooms = b.rooms ?? b.hotelBooking?.rooms?.length ?? 1;

  return {
    userName,
    bookingReference: b.bookingReference || '',
    hotelName,
    checkInDate,
    checkOutDate,
    totalAmount: String(totalAmount),
    guests: String(guests),
    rooms: String(rooms),
    cancellationFee: String(b.cancellation?.fee ?? 0),
    refundAmount: String(b.cancellation?.refundAmount ?? 0),
    status: b.status || '',
    adminNotes: b.adminNotes || ''
  };
}

class NotificationService {
  constructor() {
    const smtpPort = parseInt(process.env.SMTP_PORT || '465');
    this.transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 's11145.sgp1.stableserver.net',
      port: smtpPort,
      secure: smtpPort === 465,
      auth: {
        user: process.env.SMTP_USER || 'customer@telitrip.com',
        pass: process.env.SMTP_PASS
      },
      tls: {
        rejectUnauthorized: process.env.SMTP_TLS_REJECT_UNAUTHORIZED !== 'false',
        minVersion: 'TLSv1.2'
      }
    });
  }

  // ========== EMAIL NOTIFICATIONS ==========
  async sendEmail(to, subject, html, text = null) {
    try {
      const mailOptions = {
        from: `"${process.env.FROM_NAME || 'Telitrip'}" <${process.env.FROM_EMAIL || 'customer@telitrip.com'}>`,
        to,
        subject,
        html,
        text: text || html.replace(/<[^>]*>/g, '') // Strip HTML for text version
      };

      const result = await this.transporter.sendMail(mailOptions);
      console.log('Email sent successfully:', result.messageId);
      return result;
    } catch (error) {
      console.error('Email sending failed:', error);
      throw error;
    }
  }

  async sendWelcomeEmail(email, firstName) {
    return await emailService.sendTemplatedEmail('welcome', email, { firstName });
  }

  async sendBookingConfirmation(email, booking) {
    const vars = extractBookingVars(booking);
    return await emailService.sendTemplatedEmail('booking_confirmation', email, {
      userName: vars.userName,
      bookingReference: vars.bookingReference,
      hotelName: vars.hotelName,
      checkInDate: vars.checkInDate,
      checkOutDate: vars.checkOutDate,
      totalAmount: vars.totalAmount,
      guests: vars.guests,
      rooms: vars.rooms
    });
  }

  async sendBookingCancellation(email, booking) {
    const vars = extractBookingVars(booking);
    return await emailService.sendTemplatedEmail('booking_cancellation', email, {
      userName: vars.userName,
      bookingReference: vars.bookingReference,
      hotelName: vars.hotelName,
      totalAmount: vars.totalAmount,
      cancellationFee: vars.cancellationFee,
      refundAmount: vars.refundAmount
    });
  }

  async sendPasswordChangeNotification(email, firstName) {
    return await emailService.sendTemplatedEmail('password_changed', email, { firstName });
  }

  async sendBookingStatusUpdate(email, booking) {
    const vars = extractBookingVars(booking);
    return await emailService.sendTemplatedEmail('booking_status_update', email, {
      userName: vars.userName,
      bookingReference: vars.bookingReference,
      hotelName: vars.hotelName,
      status: vars.status,
      adminNotes: vars.adminNotes
    });
  }

  async sendAccountSuspensionNotification(email, reason) {
    return await emailService.sendTemplatedEmail('account_suspended', email, { reason });
  }

  async sendAccountReactivationNotification(email) {
    return await emailService.sendTemplatedEmail('account_reactivated', email, {});
  }

  async sendPaymentFailure(email, variables) {
    return await emailService.sendTemplatedEmail('payment_failure', email, variables);
  }

  async sendCheckinReminder(email, variables) {
    return await emailService.sendTemplatedEmail('checkin_reminder', email, variables);
  }

  async sendFeedbackRequest(email, variables) {
    return await emailService.sendTemplatedEmail('feedback_request', email, variables);
  }

  async sendAdminNewBooking(booking) {
    const adminEmail = process.env.ADMIN_EMAIL;
    if (!adminEmail) {
      console.warn('ADMIN_EMAIL environment variable is not set. Skipping admin new booking notification.');
      return { success: false, error: 'ADMIN_EMAIL not configured' };
    }
    return await emailService.sendTemplatedEmail('admin_new_booking', adminEmail, {
      bookingReference: booking.bookingReference,
      customerName: booking.customerName,
      customerEmail: booking.customerEmail,
      hotelName: booking.hotelName,
      checkInDate: booking.checkInDate,
      checkOutDate: booking.checkOutDate,
      totalAmount: String(booking.totalAmount),
      bookingType: booking.bookingType || 'hotel'
    });
  }

  async sendAdminBookingCancellation(booking) {
    const adminEmail = process.env.ADMIN_EMAIL;
    if (!adminEmail) {
      console.warn('ADMIN_EMAIL environment variable is not set. Skipping admin booking cancellation notification.');
      return { success: false, error: 'ADMIN_EMAIL not configured' };
    }
    return await emailService.sendTemplatedEmail('admin_booking_cancellation', adminEmail, {
      bookingReference: booking.bookingReference,
      customerName: booking.customerName,
      customerEmail: booking.customerEmail,
      hotelName: booking.hotelName,
      totalAmount: String(booking.totalAmount),
      cancellationFee: String(booking.cancellationFee || 0),
      refundAmount: String(booking.refundAmount || 0),
      cancellationReason: booking.cancellationReason || 'Customer requested'
    });
  }

  async sendPasswordResetEmail(email, firstName, resetLink) {
    return await emailService.sendTemplatedEmail('password_reset', email, {
      firstName,
      resetLink,
      expiryTime: '10 minutes'
    });
  }

  async sendSupportTicketNotification(ticket) {
    const adminEmail = process.env.ADMIN_EMAIL;
    if (!adminEmail) {
      console.warn('ADMIN_EMAIL environment variable is not set. Skipping support ticket notification.');
      return { success: false, error: 'ADMIN_EMAIL not configured' };
    }
    const ticketUser = (ticket?.userId && typeof ticket.userId === 'object')
      ? ticket.userId
      : (ticket?.user && typeof ticket.user === 'object' ? ticket.user : {});
    return await emailService.sendTemplatedEmail('support_ticket_created', adminEmail, {
      ticketNumber: ticket?.ticketNumber,
      userName: resolveUserName(ticketUser, 'Customer'),
      userEmail: ticketUser?.email || '',
      subject: ticket?.subject,
      category: ticket?.category,
      priority: ticket?.priority,
      description: ticket?.description
    });
  }

  async sendTicketResponseNotification(ticket) {
    const user = (ticket?.userId && typeof ticket.userId === 'object')
      ? ticket.userId
      : (ticket?.user && typeof ticket.user === 'object' ? ticket.user : null);
    if (!user?.email) {
      console.warn('Recipient email missing for ticket response notification.');
      return { success: false, error: 'Recipient email missing' };
    }
    return await emailService.sendTemplatedEmail('support_ticket_response', user.email, {
      firstName: resolveFirstName(user, 'Customer'),
      ticketNumber: ticket?.ticketNumber,
      subject: ticket?.subject
    });
  }

  async sendTicketAssignmentNotification(ticket) {
    const assignee = (ticket?.assignedTo && typeof ticket.assignedTo === 'object') ? ticket.assignedTo : null;
    const recipientEmail = assignee?.email || process.env.ADMIN_EMAIL;
    if (!recipientEmail) {
      console.warn('Assignee email missing for ticket assignment notification.');
      return { success: false, error: 'Assignee email missing' };
    }
    const ticketUser = (ticket?.userId && typeof ticket.userId === 'object')
      ? ticket.userId
      : (ticket?.user && typeof ticket.user === 'object' ? ticket.user : {});
    const vars = {
      assigneeName: resolveUserName(assignee, 'Support Agent'),
      ticketNumber: ticket?.ticketNumber || '',
      subject: ticket?.subject || '',
      priority: ticket?.priority || 'medium',
      category: ticket?.category || 'general',
      customerName: resolveUserName(ticketUser, 'Customer')
    };
    const res = await emailService.sendTemplatedEmail('support_ticket_assigned', recipientEmail, vars);
    if (res && res.success === false && res.error === 'Template not found' && typeof emailService.sendEmail === 'function') {
      return await emailService.sendEmail({
        to: recipientEmail,
        subject: `Support Ticket #${vars.ticketNumber} Assigned - ${vars.subject}`,
        text: `Ticket #${vars.ticketNumber} (${vars.priority}) has been assigned to ${vars.assigneeName}. Subject: ${vars.subject}`
      });
    }
    return res;
  }

  async sendPaymentConfirmation(data) {
    const isWrapped = Boolean(data && (data.payment || data.booking || data.user));
    const payment = isWrapped ? (data.payment || {}) : (data || {});
    const booking = isWrapped ? (data.booking || data.bookingDetails || {}) : (data?.bookingDetails || {});
    const user = isWrapped
      ? (data.user || payment.userId || payment.userDetails || payment.billing || {})
      : (payment.userId || payment.userDetails || payment.billing || {});

    const recipientEmail =
      user?.email ||
      payment?.billing?.email ||
      payment?.userDetails?.email ||
      booking?.guestInfo?.primaryGuest?.email;

    if (!recipientEmail) {
      console.warn('Recipient email missing for payment confirmation.');
      return { success: false, error: 'Recipient email missing' };
    }

    const vars = extractBookingVars({ ...booking, user: booking?.user || user });
    const payload = {
      userName: resolveUserName(user, vars.userName || 'Customer'),
      bookingReference: vars.bookingReference || payment?.orderId || String(payment?.bookingId || ''),
      hotelName: vars.hotelName,
      amount: String(payment?.amount ?? vars.totalAmount ?? 0),
      currency: payment?.currency || booking?.pricing?.currency || 'PKR',
      paymentId: payment?.paymentId || ''
    };

    const res = await emailService.sendTemplatedEmail('payment_confirmation', recipientEmail, payload);
    if (res && res.success === false && res.error === 'Template not found' && typeof emailService.sendEmail === 'function') {
      return await emailService.sendEmail({
        to: recipientEmail,
        subject: `Payment Confirmed - ${payload.bookingReference || payload.paymentId}`,
        text: `Hi ${payload.userName}, your payment of ${payload.currency} ${payload.amount} (${payload.paymentId}) has been confirmed.`
      });
    }
    return res;
  }

  // ========== IN-APP NOTIFICATIONS ==========
  async createNotification(userId, title, message, type = 'info', relatedId = null, relatedModel = null) {
    try {
      const notification = new Notification({
        userId,
        title,
        message,
        type,
        relatedId,
        relatedModel,
        isRead: false
      });

      await notification.save();
      return notification;
    } catch (error) {
      console.error('Failed to create notification:', error);
      throw error;
    }
  }

  async sendBookingNotification(userId, arg2, arg3) {
    const isSwapped = typeof arg2 === 'string';
    const rawType = isSwapped ? arg2 : arg3;
    const booking = (isSwapped ? arg3 : arg2) || {};
    const vars = extractBookingVars(booking);

    const titles = {
      confirmed: 'Booking Confirmed',
      bookingCreated: 'Booking Created',
      cancelled: 'Booking Cancelled',
      bookingCancellation: 'Booking Cancelled',
      completed: 'Stay Completed',
      reminder: 'Upcoming Stay Reminder'
    };

    const messages = {
      confirmed: `Your booking at ${vars.hotelName} has been confirmed. Reference: ${vars.bookingReference}`,
      bookingCreated: `Your booking at ${vars.hotelName} has been created. Reference: ${vars.bookingReference}`,
      cancelled: `Your booking at ${vars.hotelName} has been cancelled. Reference: ${vars.bookingReference}`,
      bookingCancellation: `Your booking at ${vars.hotelName} has been cancelled. Reference: ${vars.bookingReference}`,
      completed: `Thank you for staying at ${vars.hotelName}. We hope you had a great experience!`,
      reminder: `Reminder: Your stay at ${vars.hotelName} starts tomorrow. Reference: ${vars.bookingReference}`
    };

    const isCancel = rawType === 'cancelled' || rawType === 'bookingCancellation';
    return await this.createNotification(
      userId,
      titles[rawType] || 'Booking Update',
      messages[rawType] || `Update on your booking ${vars.bookingReference} at ${vars.hotelName}`,
      isCancel ? 'warning' : 'info',
      booking._id,
      'Booking'
    );
  }

  async sendPaymentNotification(userId, payment, type) {
    const titles = {
      completed: 'Payment Successful',
      failed: 'Payment Failed',
      refunded: 'Refund Processed'
    };

    const messages = {
      completed: `Your payment of PKR ${payment.amount} has been processed successfully.`,
      failed: `Your payment of PKR ${payment.amount} could not be processed. Please try again.`,
      refunded: `A refund of PKR ${payment.refundAmount || payment.amount} has been processed to your account.`
    };

    return await this.createNotification(
      userId,
      titles[type],
      messages[type],
      type === 'failed' ? 'error' : type === 'refunded' ? 'warning' : 'success',
      payment._id,
      'Payment'
    );
  }

  // ========== BULK NOTIFICATIONS ==========
  async sendBulkNotification(userIds, title, message, type = 'info') {
    try {
      const notifications = userIds.map(userId => ({
        userId,
        title,
        message,
        type,
        isRead: false
      }));

      await Notification.insertMany(notifications);
      return notifications.length;
    } catch (error) {
      console.error('Failed to send bulk notifications:', error);
      throw error;
    }
  }

  // ========== SMS NOTIFICATIONS (if SMS service is configured) ==========
  async sendSMS(phone, message) {
    if (!process.env.SMS_ENABLED || process.env.SMS_ENABLED !== 'true') {
      console.log('SMS service not enabled');
      return;
    }

    try {
      // Implement SMS sending logic here (Twilio, etc.)
      console.log(`SMS would be sent to ${phone}: ${message}`);
      return { success: true, phone, message };
    } catch (error) {
      console.error('SMS sending failed:', error);
      throw error;
    }
  }

  async sendBookingSMS(phone, booking, type) {
    const vars = extractBookingVars(booking);
    const messages = {
      confirmed: `Telitrip: Your booking ${vars.bookingReference} at ${vars.hotelName} is confirmed. Check-in: ${vars.checkInDate}`,
      cancelled: `Telitrip: Your booking ${vars.bookingReference} has been cancelled. Contact support for assistance.`,
      reminder: `Telitrip: Reminder - Your stay at ${vars.hotelName} starts tomorrow. Ref: ${vars.bookingReference}`
    };

    return await this.sendSMS(phone, messages[type]);
  }
}

const notificationServiceInstance = new NotificationService();

notificationServiceInstance.sendPayOnSiteConfirmation = async (data) => {
  const { user = {}, booking = {}, payment = {} } = data || {};
  if (!user?.email) {
    return { success: false, error: 'Recipient email missing' };
  }
  const vars = extractBookingVars(booking);
  return await emailService.sendTemplatedEmail('pay_on_site_confirmation', user.email, {
    userName: resolveUserName(user, 'Customer'),
    bookingReference: vars.bookingReference,
    hotelName: vars.hotelName,
    checkInDate: vars.checkInDate,
    checkOutDate: vars.checkOutDate,
    totalAmount: String(payment.amount ?? vars.totalAmount ?? 0),
    currency: payment.currency || 'PKR',
    paymentId: payment.paymentId || ''
  });
};

module.exports = notificationServiceInstance;
