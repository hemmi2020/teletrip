const Notification = require('../models/notification.model');
const emailService = require('./email.service');
const pushService = require('./push.service');
const { getDisplayBookingReference } = require('../utils/bookingRef.util');
const { formatPktDateTime } = require('../utils/bookingRules.util');
const { isNotificationEnabled } = require('../utils/notificationSettings.util');

const FRONTEND_URL = process.env.FRONTEND_URL || 'https://telitrip.com';

async function pushCustomer(target, payload, eventKey = null) {
  try {
    if (!target) return null;
    if (eventKey && !(await isNotificationEnabled('customer', eventKey, 'push'))) {
      return null;
    }
    if (typeof target === 'object' && (target._id || target.id)) {
      return await pushService.sendToUser(target._id || target.id, payload);
    }
    const str = String(target).trim();
    if (!str) return null;
    if (str.includes('@')) {
      return await pushService.sendToUserByEmail(str, payload);
    }
    return await pushService.sendToUser(str, payload);
  } catch (err) {
    console.warn('[Push] customer push skipped:', err.message);
    return null;
  }
}

async function pushAdmins(payload, eventKey = null) {
  try {
    if (eventKey && !(await isNotificationEnabled('admin', eventKey, 'push'))) {
      return null;
    }
    return await pushService.sendToAdmins(payload);
  } catch (err) {
    console.warn('[Push] admin push skipped:', err.message);
    return null;
  }
}

function resolveBookingUserId(booking = {}) {
  const candidate = booking?.userId?._id || booking?.userId || booking?.user?._id || booking?.user || null;
  if (!candidate) return null;
  const s = String(candidate);
  return /^[0-9a-fA-F]{24}$/.test(s) ? s : null;
}

function formatDateSafe(val) {
  if (!val) return '';
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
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

function resolveBookingRecipientEmail(booking = {}, user = {}) {
  return (
    user?.email ||
    booking?.guestInfo?.primaryGuest?.email ||
    booking?.holder?.email ||
    booking?.transferBooking?.holder?.email ||
    booking?.activityBooking?.holder?.email ||
    booking?.user?.email ||
    booking?.userId?.email ||
    null
  );
}

function resolveRetailPkr(booking = {}, payment = {}) {
  const raw =
    booking?.currencyConversion?.totalPKR ||
    booking?.pricing?.totalAmount ||
    booking?.totalAmount ||
    payment?.amount ||
    0;
  return Math.round(parseFloat(raw) || 0);
}

function buildBookingLegalFooter(booking = {}) {
  const hb = booking.hotelBooking || {};
  const hbData = booking.backup?.hotelbedsBookingData?.booking || {};
  const supplierName = hb.supplier?.name || hbData.supplier?.name || hbData.invoiceCompany?.company || 'HOTELBEDS DMCC';
  const supplierVAT = hb.supplier?.vatNumber || hbData.invoiceCompany?.registrationNumber || '100035906500003';
  const supplierRef = hb.confirmationNumber || hbData.reference || booking.bookingReference || '';
  return `Payable through ${supplierName}, acting as agent for the service operating company, details of which can be provided upon request. VAT: ${supplierVAT} Reference: ${supplierRef}`;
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
    b.holder?.name ||
    b.transferBooking?.holder?.name ||
    'Customer';

  const hotelName =
    b.hotelBooking?.hotelName ||
    b.hotelId?.name ||
    b.hotelName ||
    b.transferBooking?.transfers?.[0]?.vehicle ||
    b.activityBooking?.activities?.[0]?.name ||
    'Reservation';

  const checkInDate = formatDateSafe(
    b.checkInDate ||
      b.hotelBooking?.checkIn ||
      b.transferBooking?.transfers?.[0]?.pickupDate ||
      b.activityBooking?.activities?.[0]?.date
  );
  const checkOutDate = formatDateSafe(
    b.checkOutDate ||
      b.hotelBooking?.checkOut ||
      b.transferBooking?.transfers?.[0]?.pickupDate ||
      b.activityBooking?.activities?.[0]?.dateTo
  );
  const totalPkr = resolveRetailPkr(b);
  const roomsArr = Array.isArray(b.hotelBooking?.rooms) ? b.hotelBooking.rooms : [];
  const adults = roomsArr.reduce((s, r) => s + (r.adults || 0), 0) || b.guestInfo?.totalGuests?.adults || b.guests || 1;
  const children = roomsArr.reduce((s, r) => s + (r.children || 0), 0) || b.guestInfo?.totalGuests?.children || 0;
  const childAges = roomsArr.flatMap(r => r.childAges || []).filter(a => a !== undefined && a !== null);
  const paxSummary = `${adults} Adult${adults !== 1 ? 's' : ''}${children > 0 ? `, ${children} Child${children !== 1 ? 'ren' : ''}${childAges.length ? ` (Ages: ${childAges.join(', ')})` : ''}` : ''}`;

  const excludedTaxes = [];
  roomsArr.forEach((rm) => {
    const rmTaxes = rm?.taxes?.taxes || (Array.isArray(rm?.taxes) ? rm.taxes : []);
    rmTaxes.filter(t => t && t.included === false).forEach((t) => {
      excludedTaxes.push(`${t.subType || t.type || 'City Tax'}: ${t.currency || ''} ${t.amount}`);
    });
  });

  const paidFacilities = (b.hotelBooking?.paidFacilities || [])
    .map(f => f?.description || f?.name)
    .filter(Boolean)
    .join(', ');

  return {
    userName,
    bookingReference: getDisplayBookingReference(b, b.bookingId || ''),
    hotelName,
    hotelAddress: b.hotelBooking?.hotelAddress?.street || b.hotelBooking?.hotelAddress?.city || 'See voucher',
    roomName: roomsArr.map(r => `${r.roomName || r.name || 'Room'} (${r.boardName || 'Room Only'})`).join(', ') || b.roomType || 'Standard Room',
    paxSummary,
    checkInDate,
    checkOutDate,
    totalAmount: `PKR ${totalPkr.toLocaleString()}`,
    rawTotalPkr: totalPkr,
    guests: String(adults + children),
    rooms: String(b.rooms || roomsArr.length || 1),
    excludedTaxesNotice: excludedTaxes.length > 0
      ? excludedTaxes.join(' | ')
      : 'Local municipal/city taxes or security deposits (if applicable) are payable directly at the property.',
    paidFacilitiesNotice: paidFacilities || 'All rate-included amenities covered; optional property services may incur charges.',
    legalFooter: buildBookingLegalFooter(b),
    voucherUrl: `${FRONTEND_URL}/account`,
    payNowUrl: `${FRONTEND_URL}/checkout?bookingId=${encodeURIComponent(String(b._id || b.bookingId || b.bookingReference || ''))}`,
    cancellationFee: `PKR ${Math.round(parseFloat(b.cancellation?.fee ?? 0)).toLocaleString()}`,
    refundAmount: `PKR ${Math.round(parseFloat(b.cancellation?.refundAmount ?? 0)).toLocaleString()}`,
    status: b.status || '',
    adminNotes: b.adminNotes || ''
  };
}

class NotificationService {
  // ========== UNIFIED EMAIL TRANSPORT DELEGATION ==========
  async sendEmail(to, subject, html, text = null) {
    return emailService.sendEmail({
      to,
      subject,
      html,
      text,
      logMeta: { templateSlug: 'custom', templateName: 'Notification Email', type: 'transactional' }
    });
  }

  async sendWelcomeEmail(email, firstName) {
    return emailService.sendTemplatedEmail('welcome', email, {
      firstName: firstName || 'Traveler',
      exploreUrl: `${FRONTEND_URL}/destinations`
    });
  }

  async sendBookingConfirmation(email, booking) {
    return this.sendPaidHotelConfirmation(email, booking);
  }

  async sendPaidHotelConfirmation(email, booking, payment = {}) {
    const vars = extractBookingVars(booking);
    const to = email || resolveBookingRecipientEmail(booking);
    if (!to) return { success: false, error: 'Recipient email missing' };

    const emailOn = await isNotificationEnabled('customer', 'bookingConfirmation', 'email');
    const result = emailOn
      ? await emailService.sendTemplatedEmail(
          'booking_confirmation',
          to,
          {
            userName: vars.userName,
            bookingReference: vars.bookingReference,
            hotelName: vars.hotelName,
            hotelAddress: vars.hotelAddress,
            roomName: vars.roomName,
            paxSummary: vars.paxSummary,
            checkInDate: vars.checkInDate,
            checkOutDate: vars.checkOutDate,
            totalAmount: vars.totalAmount,
            guests: vars.guests,
            rooms: vars.rooms,
            excludedTaxesNotice: vars.excludedTaxesNotice,
            paidFacilitiesNotice: vars.paidFacilitiesNotice,
            legalFooter: vars.legalFooter,
            voucherUrl: vars.voucherUrl
          },
          { bookingId: booking?._id ? String(booking._id) : undefined }
        )
      : { success: true, skipped: true };
    pushCustomer(resolveBookingUserId(booking) || to, {
      title: 'Booking Confirmed',
      body: `${vars.hotelName} (${vars.bookingReference}) is confirmed. Check-in: ${vars.checkInDate}.`,
      url: booking?._id ? `/account?tab=bookings&bookingId=${booking._id}` : '/account?tab=bookings',
      tag: `booking-confirm-${vars.bookingReference || 'hotel'}`,
    }, 'bookingConfirmation');
    return result;
  }

  async sendReservedBookingNotification(email, booking, payment = {}) {
    const vars = extractBookingVars(booking);
    const to = email || resolveBookingRecipientEmail(booking);
    if (!to) return { success: false, error: 'Recipient email missing' };

    const cleanAmountNumeric = String(vars.totalAmount || '').replace(/^PKR\s+/i, '').trim();
    const autoCancelAtStr = booking?.autoCancelAt ? formatPktDateTime(booking.autoCancelAt, '') : '';

    const emailOn = await isNotificationEnabled('customer', 'reservedBooking', 'email');
    const result = emailOn
      ? await emailService.sendTemplatedEmail(
          'pay_on_site_confirmation',
          to,
          {
            userName: vars.userName,
            hotelName: vars.hotelName,
            bookingReference: vars.bookingReference,
            checkInDate: vars.checkInDate,
            checkOutDate: vars.checkOutDate,
            totalAmount: cleanAmountNumeric || vars.totalAmount,
            currency: 'PKR',
            paymentId: payment?.paymentId || 'Pending',
            autoCancelAt: autoCancelAtStr,
            payNowUrl: vars.payNowUrl
          },
          { bookingId: booking?._id ? String(booking._id) : undefined }
        )
      : { success: true, skipped: true };
    pushCustomer(resolveBookingUserId(booking) || to, {
      title: 'Reservation Held — Pay Later',
      body: `Booking ${vars.bookingReference} at ${vars.hotelName} is reserved. Complete payment before the deadline.`,
      url: booking?._id ? `/account?tab=bookings&bookingId=${booking._id}` : '/account?tab=bookings',
      tag: `booking-hold-${vars.bookingReference || 'hotel'}`,
    }, 'reservedBooking');
    return result;
  }

  async sendTransferConfirmation(email, booking) {
    const vars = extractBookingVars(booking);
    const to = email || resolveBookingRecipientEmail(booking);
    if (!to) return { success: false, error: 'Recipient email missing' };
    const firstTransfer = booking?.transferBooking?.transfers?.[0] || {};
    const result = await emailService.sendTemplatedEmail(
      'transfer_confirmation',
      to,
      {
        userName: vars.userName,
        bookingReference: vars.bookingReference,
        vehicle: firstTransfer.vehicle || 'Private Transfer',
        pickupLocation: firstTransfer.pickupLocation?.description || 'Airport / Pickup',
        dropoffLocation: firstTransfer.dropoffLocation?.description || 'Destination',
        pickupDate: formatDateSafe(firstTransfer.pickupDate) || vars.checkInDate,
        pickupTime: firstTransfer.pickupTime || 'Check checkpickup.com',
        totalAmount: vars.totalAmount,
        voucherUrl: vars.voucherUrl
      },
      { bookingId: booking?._id ? String(booking._id) : undefined }
    );
    pushCustomer(resolveBookingUserId(booking) || to, {
      title: 'Transfer Confirmed',
      body: `Transfer ${vars.bookingReference} (${firstTransfer.vehicle || 'Private Transfer'}) is confirmed.`,
      url: '/account',
      tag: `transfer-confirm-${vars.bookingReference}`,
    });
    return result;
  }

  async sendTransferCancellation(email, booking) {
    const vars = extractBookingVars(booking);
    const to = email || resolveBookingRecipientEmail(booking);
    if (!to) return { success: false, error: 'Recipient email missing' };
    const firstTransfer = booking?.transferBooking?.transfers?.[0] || {};
    const result = await emailService.sendTemplatedEmail(
      'transfer_cancellation',
      to,
      {
        userName: vars.userName,
        bookingReference: vars.bookingReference,
        vehicle: firstTransfer.vehicle || 'Transfer Service',
        pickupDate: formatDateSafe(firstTransfer.pickupDate) || vars.checkInDate,
        totalAmount: vars.totalAmount,
        refundAmount: vars.refundAmount
      },
      { bookingId: booking?._id ? String(booking._id) : undefined }
    );
    pushCustomer(resolveBookingUserId(booking) || to, {
      title: 'Transfer Cancelled',
      body: `Transfer ${vars.bookingReference} has been cancelled.`,
      url: '/account',
      tag: `transfer-cancel-${vars.bookingReference}`,
    });
    return result;
  }

  async sendActivityConfirmation(email, booking) {
    const vars = extractBookingVars(booking);
    const to = email || resolveBookingRecipientEmail(booking);
    if (!to) return { success: false, error: 'Recipient email missing' };
    const act = booking?.activityBooking?.activities?.[0] || {};
    const voucherLink = booking?.activityBooking?.vouchers?.[0]?.url || vars.voucherUrl;
    const result = await emailService.sendTemplatedEmail(
      'activity_confirmation',
      to,
      {
        userName: vars.userName,
        bookingReference: vars.bookingReference,
        activityName: act.name || vars.hotelName || 'Travel Experience',
        modality: act.modalityName || act.modality || 'Standard Ticket',
        activityDate: formatDateSafe(act.date) || vars.checkInDate,
        totalAmount: vars.totalAmount,
        voucherUrl: voucherLink
      },
      { bookingId: booking?._id ? String(booking._id) : undefined }
    );
    pushCustomer(resolveBookingUserId(booking) || to, {
      title: 'Activity Confirmed',
      body: `${act.name || 'Your activity'} (${vars.bookingReference}) is confirmed.`,
      url: '/account',
      tag: `activity-confirm-${vars.bookingReference}`,
    });
    return result;
  }

  async sendActivityCancellation(email, booking) {
    const vars = extractBookingVars(booking);
    const to = email || resolveBookingRecipientEmail(booking);
    if (!to) return { success: false, error: 'Recipient email missing' };
    const act = booking?.activityBooking?.activities?.[0] || {};
    const result = await emailService.sendTemplatedEmail(
      'activity_cancellation',
      to,
      {
        userName: vars.userName,
        bookingReference: vars.bookingReference,
        activityName: act.name || vars.hotelName || 'Activity',
        totalAmount: vars.totalAmount,
        refundAmount: vars.refundAmount
      },
      { bookingId: booking?._id ? String(booking._id) : undefined }
    );
    pushCustomer(resolveBookingUserId(booking) || to, {
      title: 'Activity Cancelled',
      body: `${act.name || 'Your activity'} (${vars.bookingReference}) has been cancelled.`,
      url: '/account',
      tag: `activity-cancel-${vars.bookingReference}`,
    });
    return result;
  }

  async sendBookingCancellation(email, booking) {
    const vars = extractBookingVars(booking);
    const to = email || resolveBookingRecipientEmail(booking);
    if (!to) return { success: false, error: 'Recipient email missing' };
    if (booking?.bookingType === 'transfer') {
      return this.sendTransferCancellation(to, booking);
    }
    if (booking?.bookingType === 'activity') {
      return this.sendActivityCancellation(to, booking);
    }
    const emailOn = await isNotificationEnabled('customer', 'bookingCancellation', 'email');
    const result = emailOn
      ? await emailService.sendTemplatedEmail(
          'booking_cancellation',
          to,
          {
            userName: vars.userName,
            bookingReference: vars.bookingReference,
            hotelName: vars.hotelName,
            totalAmount: vars.totalAmount,
            cancellationFee: vars.cancellationFee,
            refundAmount: vars.refundAmount
          },
          { bookingId: booking?._id ? String(booking._id) : undefined }
        )
      : { success: true, skipped: true };
    pushCustomer(resolveBookingUserId(booking) || to, {
      title: 'Booking Cancelled',
      body: `Your booking ${vars.bookingReference} at ${vars.hotelName} has been cancelled. Refund: ${vars.refundAmount}.`,
      url: booking?._id ? `/account?tab=bookings&bookingId=${booking._id}` : '/account?tab=bookings',
      tag: `booking-cancel-${vars.bookingReference}`,
    }, 'bookingCancellation');
    return result;
  }

  async sendPasswordChangeNotification(email, firstName) {
    return emailService.sendTemplatedEmail('password_changed', email, {
      firstName: firstName || 'User',
      changedAt: formatDateSafe(new Date()),
      supportUrl: `${FRONTEND_URL}/contact`
    });
  }

  async sendBookingStatusUpdate(email, booking) {
    const vars = extractBookingVars(booking);
    const emailOn = await isNotificationEnabled('customer', 'bookingStatusUpdate', 'email');
    const result = emailOn
      ? await emailService.sendTemplatedEmail(
          'booking_status_update',
          email,
          {
            userName: vars.userName,
            bookingReference: vars.bookingReference,
            hotelName: vars.hotelName,
            status: vars.status,
            adminNotes: vars.adminNotes || 'Status updated by Telitrip Operations'
          },
          { bookingId: booking?._id ? String(booking._id) : undefined }
        )
      : { success: true, skipped: true };
    pushCustomer(resolveBookingUserId(booking) || email, {
      title: `Booking Updated: ${vars.status || 'Status Changed'}`,
      body: `Booking ${vars.bookingReference} (${vars.hotelName}): ${vars.adminNotes || 'Status updated by Telitrip Operations.'}`,
      url: booking?._id ? `/account?tab=bookings&bookingId=${booking._id}` : '/account?tab=bookings',
      tag: `booking-status-${vars.bookingReference}`,
    }, 'bookingStatusUpdate');
    return result;
  }

  async sendAccountSuspensionNotification(email, reason) {
    const result = await emailService.sendTemplatedEmail('account_suspended', email, {
      reason: reason || 'Policy review',
      supportUrl: `${FRONTEND_URL}/contact`
    });
    pushCustomer(email, {
      title: 'Account Suspended',
      body: `Your Telitrip account has been suspended (${reason || 'Policy review'}). Contact support for assistance.`,
      url: '/contact',
      tag: 'account-status',
    });
    return result;
  }

  async sendAccountReactivationNotification(email) {
    const result = await emailService.sendTemplatedEmail('account_reactivated', email, {
      loginUrl: `${FRONTEND_URL}/login`
    });
    pushCustomer(email, {
      title: 'Account Reactivated',
      body: 'Welcome back! Your Telitrip account has been reactivated.',
      url: '/account',
      tag: 'account-status',
    });
    return result;
  }

  async sendPaymentFailure(email, variables = {}) {
    const result = await emailService.sendTemplatedEmail('payment_failure', email, {
      userName: variables.userName || 'Customer',
      bookingReference: variables.bookingReference || 'N/A',
      amount: variables.amount || 'PKR 0',
      paymentMethod: variables.paymentMethod || 'HBLPay / Card',
      errorMessage: variables.errorMessage || 'Transaction could not be completed',
      retryUrl: variables.retryUrl || `${FRONTEND_URL}/checkout`
    });
    pushCustomer(email, {
      title: 'Payment Failed',
      body: `Payment for booking ${variables.bookingReference || ''} (${variables.amount || ''}) failed. Please retry.`,
      url: '/account',
      tag: `payment-fail-${variables.bookingReference || 'order'}`,
    });
    pushAdmins({
      title: 'Payment Failure Alert',
      body: `${variables.bookingReference || 'Order'} (${variables.amount || 'PKR 0'}): ${variables.errorMessage || 'Payment failed'}`,
      url: '/admin/dashboard?tab=financial',
      tag: `admin-pay-fail-${variables.bookingReference || 'order'}`,
      requireInteraction: true,
      actions: [{ action: 'open-financial', title: 'Open Financial', url: '/admin/dashboard?tab=financial' }],
    });
    return result;
  }

  async sendPaymentFailureNotification(email, payload = {}) {
    return this.sendPaymentFailure(email, payload);
  }

  async sendRefundConfirmation(email, payload = {}) {
    if (!email) return { success: false, error: 'Recipient email missing' };
    const refundFormatted = `PKR ${Math.round(parseFloat(payload.refundAmount || 0)).toLocaleString()}`;
    const result = await emailService.sendTemplatedEmail('refund_processed', email, {
      userName: payload.userName || 'Customer',
      bookingReference: payload.bookingReference || 'N/A',
      paymentId: payload.paymentId || 'N/A',
      refundAmount: refundFormatted,
      reason: payload.reason || 'Booking cancellation / adjustment'
    });
    pushCustomer(email, {
      title: 'Refund Processed',
      body: `A refund of ${refundFormatted} for ${payload.bookingReference || 'your booking'} has been processed.`,
      url: '/account',
      tag: `refund-${payload.bookingReference || payload.paymentId || 'order'}`,
    });
    return result;
  }

  async sendCheckinReminder(email, bookingOrVars) {
    const isBooking = Boolean(bookingOrVars?.bookingReference || bookingOrVars?.hotelBooking);
    const vars = isBooking ? extractBookingVars(bookingOrVars) : bookingOrVars;
    const result = await emailService.sendTemplatedEmail(
      'checkin_reminder',
      email,
      {
        userName: vars.userName || 'Customer',
        bookingReference: vars.bookingReference,
        hotelName: vars.hotelName,
        checkInDate: vars.checkInDate,
        checkOutDate: vars.checkOutDate,
        hotelAddress: vars.hotelAddress || 'See your Telitrip voucher',
        bookingUrl: vars.voucherUrl || `${FRONTEND_URL}/account`
      },
      { bookingId: isBooking && bookingOrVars?._id ? String(bookingOrVars._id) : undefined }
    );
    pushCustomer(resolveBookingUserId(bookingOrVars) || email, {
      title: 'Upcoming Check-In Reminder',
      body: `Your stay at ${vars.hotelName} (${vars.bookingReference}) starts on ${vars.checkInDate}.`,
      url: '/account',
      tag: `checkin-${vars.bookingReference}`,
    });
    return result;
  }

  async sendPayLaterDeadlineReminder(email, booking) {
    const vars = extractBookingVars(booking);
    const firstDeadline = booking?.hotelBooking?.rooms?.[0]?.cancellationPolicies?.[0]?.from || booking?.hotelBooking?.checkIn;
    const deadlineFormatted = formatDateSafe(firstDeadline) || vars.checkInDate;
    const result = await emailService.sendTemplatedEmail(
      'pay_later_deadline_reminder',
      email,
      {
        userName: vars.userName,
        bookingReference: vars.bookingReference,
        checkInDate: vars.checkInDate,
        checkOutDate: vars.checkOutDate,
        totalAmount: vars.totalAmount,
        deadlineDate: deadlineFormatted,
        payNowUrl: vars.payNowUrl
      },
      { bookingId: booking?._id ? String(booking._id) : undefined }
    );
    pushCustomer(resolveBookingUserId(booking) || email, {
      title: 'Action Required: Pay Later Deadline',
      body: `Pay ${vars.totalAmount} for booking ${vars.bookingReference} by ${deadlineFormatted} to avoid cancellation.`,
      url: '/account',
      tag: `paylater-${vars.bookingReference}`,
    });
    return result;
  }

  async sendFeedbackRequest(email, bookingOrVars) {
    const isBooking = Boolean(bookingOrVars?.bookingReference || bookingOrVars?.hotelBooking);
    const vars = isBooking ? extractBookingVars(bookingOrVars) : bookingOrVars;
    const result = await emailService.sendTemplatedEmail(
      'feedback_request',
      email,
      {
        userName: vars.userName || 'Customer',
        bookingReference: vars.bookingReference,
        hotelName: vars.hotelName,
        checkInDate: vars.checkInDate,
        checkOutDate: vars.checkOutDate,
        reviewUrl: `${FRONTEND_URL}/account`
      },
      { bookingId: isBooking && bookingOrVars?._id ? String(bookingOrVars._id) : undefined }
    );
    pushCustomer(resolveBookingUserId(bookingOrVars) || email, {
      title: 'How was your stay?',
      body: `Share your feedback for ${vars.hotelName} (${vars.bookingReference}).`,
      url: '/account',
      tag: `feedback-${vars.bookingReference}`,
    });
    return result;
  }

  async sendAdminNewBooking(bookingPayload = {}) {
    const isModel = Boolean(bookingPayload?.hotelBooking || bookingPayload?.pricing || bookingPayload?._id);
    const vars = isModel ? extractBookingVars(bookingPayload) : bookingPayload;
    const ref = vars.bookingReference || bookingPayload.bookingReference || '';
    const amount = String(vars.totalAmount || bookingPayload.totalAmount || 'PKR 0');
    const hotel = vars.hotelName || bookingPayload.hotelName || 'Reservation';
    const bookingId = bookingPayload?._id || bookingPayload?.bookingId || '';
    const targetUrl = bookingId ? `/admin/dashboard?tab=bookings&bookingId=${bookingId}` : '/admin/dashboard?tab=bookings';
    const emailOn = await isNotificationEnabled('admin', 'newBooking', 'email');
    const result = emailOn
      ? await emailService.sendAdminAlert('admin_new_booking', {
          bookingReference: ref,
          customerName: bookingPayload.customerName || vars.userName || 'Customer',
          customerEmail: bookingPayload.customerEmail || resolveBookingRecipientEmail(bookingPayload) || 'N/A',
          hotelName: hotel,
          checkInDate: vars.checkInDate || bookingPayload.checkInDate || '',
          checkOutDate: vars.checkOutDate || bookingPayload.checkOutDate || '',
          totalAmount: amount,
          bookingType: bookingPayload.bookingType || 'hotel'
        })
      : { success: true, skipped: true };
    pushAdmins({
      title: `New Booking: ${ref || 'Reservation'}`,
      body: `${hotel} • ${amount} (${bookingPayload.bookingType || 'hotel'})`,
      url: targetUrl,
      tag: `admin-new-booking-${ref || 'order'}`,
    }, 'newBooking');
    return result;
  }

  async sendAdminNewBookingAlert(booking) {
    return this.sendAdminNewBooking(booking);
  }

  async sendAdminBookingCancellation(bookingPayload = {}) {
    const isModel = Boolean(bookingPayload?.hotelBooking || bookingPayload?.pricing || bookingPayload?._id);
    const vars = isModel ? extractBookingVars(bookingPayload) : bookingPayload;
    const ref = vars.bookingReference || bookingPayload.bookingReference || '';
    const amount = String(vars.totalAmount || bookingPayload.totalAmount || 'PKR 0');
    const hotel = vars.hotelName || bookingPayload.hotelName || 'Reservation';
    const bookingId = bookingPayload?._id || bookingPayload?.bookingId || '';
    const targetUrl = bookingId ? `/admin/dashboard?tab=bookings&bookingId=${bookingId}` : '/admin/dashboard?tab=bookings';
    const emailOn = await isNotificationEnabled('admin', 'bookingCancellation', 'email');
    const result = emailOn
      ? await emailService.sendAdminAlert('admin_booking_cancellation', {
          bookingReference: ref,
          customerName: bookingPayload.customerName || vars.userName || 'Customer',
          customerEmail: bookingPayload.customerEmail || resolveBookingRecipientEmail(bookingPayload) || 'N/A',
          hotelName: hotel,
          totalAmount: amount,
          cancellationFee: String(vars.cancellationFee || bookingPayload.cancellationFee || 'PKR 0'),
          refundAmount: String(vars.refundAmount || bookingPayload.refundAmount || 'PKR 0'),
          cancellationReason: bookingPayload.cancellationReason || 'Customer requested'
        })
      : { success: true, skipped: true };
    pushAdmins({
      title: `Booking Cancelled: ${ref}`,
      body: `${hotel} • ${amount} — ${bookingPayload.cancellationReason || 'Customer requested'}`,
      url: targetUrl,
      tag: `admin-cancel-${ref || 'order'}`,
    }, 'bookingCancellation');
    return result;
  }

  async sendAdminCancellationAlert(booking) {
    return this.sendAdminBookingCancellation(booking);
  }

  async sendAdminUrgentOnHoldAlert(booking = {}, payment = {}, errorMsg = '') {
    const vars = extractBookingVars(booking);
    const ref = vars.bookingReference || payment?.orderId || 'N/A';
    const bookingId = booking?._id || payment?.bookingId || '';
    const targetUrl = bookingId ? `/admin/dashboard?tab=bookings&bookingId=${bookingId}` : '/admin/dashboard?tab=bookings';
    const emailOn = await isNotificationEnabled('admin', 'onHoldUrgent', 'email');
    const result = emailOn
      ? await emailService.sendAdminAlert('admin_urgent_on_hold', {
          bookingReference: ref,
          paymentId: payment?.paymentId || 'N/A',
          customerEmail: resolveBookingRecipientEmail(booking, payment?.billing) || 'N/A',
          hotelName: vars.hotelName,
          totalAmount: vars.totalAmount,
          errorMessage: errorMsg || 'Supplier booking confirmation failed after payment capture'
        })
      : { success: true, skipped: true };
    pushAdmins({
      title: `URGENT On-Hold Booking: ${ref}`,
      body: `Payment captured (${vars.totalAmount}) but supplier confirm failed: ${errorMsg || 'Action required'}`,
      url: targetUrl,
      tag: `admin-onhold-${ref}`,
      requireInteraction: true,
      actions: [{ action: 'open-bookings', title: 'Review Booking', url: targetUrl }],
    }, 'onHoldUrgent');
    return result;
  }

  async sendPasswordResetEmail(email, firstName, resetLink) {
    return emailService.sendTemplatedEmail('password_reset', email, {
      firstName: firstName || 'User',
      resetLink,
      expiryTime: '10 minutes'
    });
  }

  async sendSupportTicketNotification(ticket) {
    const ticketUser = (ticket?.userId && typeof ticket.userId === 'object')
      ? ticket.userId
      : (ticket?.user && typeof ticket.user === 'object' ? ticket.user : {});
    const ticketId = ticket?._id || '';
    const targetUrl = ticketId ? `/admin/dashboard?tab=support&ticketId=${ticketId}` : '/admin/dashboard?tab=support';
    const emailOn = await isNotificationEnabled('admin', 'supportTicket', 'email');
    const result = emailOn
      ? await emailService.sendAdminAlert('support_ticket_created', {
          ticketNumber: ticket?.ticketNumber || '',
          userName: resolveUserName(ticketUser, 'Customer'),
          userEmail: ticketUser?.email || '',
          subject: ticket?.subject || '',
          category: ticket?.category || 'general',
          priority: ticket?.priority || 'medium',
          description: ticket?.description || ''
        })
      : { success: true, skipped: true };
    pushAdmins({
      title: `New Support Ticket: ${ticket?.ticketNumber || ''}`,
      body: `${resolveUserName(ticketUser, 'Customer')}: ${ticket?.subject || 'Support request'}`,
      url: targetUrl,
      tag: `admin-ticket-${ticket?.ticketNumber || 'new'}`,
    }, 'supportTicket');
    return result;
  }

  async sendTicketResponseNotification(ticket) {
    const user = (ticket?.userId && typeof ticket.userId === 'object')
      ? ticket.userId
      : (ticket?.user && typeof ticket.user === 'object' ? ticket.user : null);
    if (!user?.email) {
      return { success: false, error: 'Recipient email missing' };
    }
    const emailOn = await isNotificationEnabled('customer', 'supportTicketReply', 'email');
    const result = emailOn
      ? await emailService.sendTemplatedEmail('support_ticket_response', user.email, {
          firstName: resolveFirstName(user, 'Customer'),
          ticketNumber: ticket?.ticketNumber || '',
          subject: ticket?.subject || ''
        })
      : { success: true, skipped: true };
    pushCustomer(user._id || user.email, {
      title: `Support Reply: ${ticket?.ticketNumber || ''}`,
      body: `Our team replied to "${ticket?.subject || 'your support ticket'}".`,
      url: '/account?tab=support',
      tag: `ticket-reply-${ticket?.ticketNumber || 'update'}`,
    }, 'supportTicketReply');
    return result;
  }

  async sendTicketAssignmentNotification(ticket) {
    const assignee = (ticket?.assignedTo && typeof ticket.assignedTo === 'object') ? ticket.assignedTo : null;
    const recipientEmail = assignee?.email;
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
    if (!recipientEmail) {
      return emailService.sendAdminAlert('support_ticket_assigned', vars);
    }
    return emailService.sendTemplatedEmail('support_ticket_assigned', recipientEmail, vars);
  }

  async sendContactConfirmation(email, { name, subject }) {
    if (!email) return { success: false, error: 'Email is required' };
    return emailService.sendTemplatedEmail('contact_acknowledgement', email, {
      name: name || 'Traveler',
      subject: subject || 'Your inquiry'
    });
  }

  async sendAdminContactAlert({ name, email, phone, subject, message }) {
    const emailOn = await isNotificationEnabled('admin', 'contactInquiry', 'email');
    const result = emailOn
      ? await emailService.sendAdminAlert('admin_contact_inquiry', {
          name: name || 'Guest',
          email: email || 'N/A',
          phone: phone || 'N/A',
          subject: subject || 'Website Inquiry',
          message: message || ''
        })
      : { success: true, skipped: true };
    pushAdmins({
      title: `New Contact Inquiry`,
      body: `${name || 'Guest'}: ${subject || 'Website Inquiry'}`,
      url: '/admin/dashboard?tab=support',
      tag: 'admin-contact-inquiry',
    }, 'contactInquiry');
    return result;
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
      return { success: false, error: 'Recipient email missing' };
    }

    const vars = extractBookingVars({ ...booking, user: booking?.user || user });
    return emailService.sendTemplatedEmail('payment_confirmation', recipientEmail, {
      userName: resolveUserName(user, vars.userName || 'Customer'),
      bookingReference: vars.bookingReference || payment?.orderId || String(payment?.bookingId || ''),
      hotelName: vars.hotelName,
      amount: `PKR ${Math.round(parseFloat(payment?.amount ?? vars.rawTotalPkr ?? 0)).toLocaleString()}`,
      currency: payment?.currency || 'PKR',
      paymentId: payment?.paymentId || ''
    });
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
      reminder: `Reminder: Your stay at ${vars.hotelName} starts soon. Reference: ${vars.bookingReference}`
    };

    const isCancel = rawType === 'cancelled' || rawType === 'bookingCancellation';
    const title = titles[rawType] || 'Booking Update';
    const message = messages[rawType] || `Update on your booking ${vars.bookingReference} at ${vars.hotelName}`;
    const created = await this.createNotification(
      userId,
      title,
      message,
      isCancel ? 'warning' : 'info',
      booking._id,
      'Booking'
    );
    pushCustomer(userId, {
      title,
      body: message,
      url: '/account',
      tag: `inapp-booking-${vars.bookingReference || rawType}`,
    });
    return created;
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

    const created = await this.createNotification(
      userId,
      titles[type],
      messages[type],
      type === 'failed' ? 'error' : type === 'refunded' ? 'warning' : 'success',
      payment._id,
      'Payment'
    );
    pushCustomer(userId, {
      title: titles[type] || 'Payment Update',
      body: messages[type] || `Payment update for PKR ${payment.amount || 0}`,
      url: '/account',
      tag: `inapp-payment-${payment._id || type}`,
    });
    return created;
  }

  async sendBulkNotification(userIds, title, message, type = 'info') {
    const notifications = userIds.map(userId => ({
      userId,
      title,
      message,
      type,
      isRead: false
    }));
    await Notification.insertMany(notifications);
    userIds.forEach((uid) => {
      pushCustomer(uid, { title, body: message, url: '/account', tag: 'telitrip-bulk' });
    });
    return notifications.length;
  }

  async sendSMS(phone, message) {
    if (!process.env.SMS_ENABLED || process.env.SMS_ENABLED !== 'true') {
      return;
    }
    return { success: true, phone, message };
  }

  async sendBookingSMS(phone, booking, type) {
    const vars = extractBookingVars(booking);
    const messages = {
      confirmed: `Telitrip: Your booking ${vars.bookingReference} at ${vars.hotelName} is confirmed. Check-in: ${vars.checkInDate}`,
      cancelled: `Telitrip: Your booking ${vars.bookingReference} has been cancelled. Contact support for assistance.`,
      reminder: `Telitrip: Reminder - Your stay at ${vars.hotelName} starts soon. Ref: ${vars.bookingReference}`
    };
    return this.sendSMS(phone, messages[type]);
  }
}

const notificationServiceInstance = new NotificationService();

notificationServiceInstance.sendPayOnSiteConfirmation = async (data) => {
  const { user = {}, booking = {}, payment = {} } = data || {};
  return notificationServiceInstance.sendReservedBookingNotification(user?.email, booking, payment);
};

module.exports = notificationServiceInstance;
module.exports.resolveBookingRecipientEmail = resolveBookingRecipientEmail;
module.exports.extractBookingVars = extractBookingVars;
