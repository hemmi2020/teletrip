/**
 * Shared display & field-resolution helpers for Admin CMS Booking Management.
 * Keeps FullWidthBookingsTable and BookingDetailSheet strictly consistent.
 */

export function getSupplierReference(booking) {
  if (!booking) return null;
  return (
    booking.hotelBooking?.confirmationNumber ||
    booking.backup?.hotelbedsBookingData?.booking?.reference ||
    booking.backup?.hotelbedsBookingData?.reference ||
    booking.hotelBooking?.reference ||
    booking.transferBooking?.reference ||
    booking.activityBooking?.reference ||
    null
  );
}

export function getBookingReference(booking) {
  if (!booking) return '';
  return (
    getSupplierReference(booking) ||
    booking.bookingReference ||
    booking.bookingId ||
    booking._id ||
    ''
  );
}

export function getBookingGuest(booking) {
  if (!booking) return { name: 'Guest', email: '', phone: '' };

  const primary = booking.guestInfo?.primaryGuest;
  const holder = booking.holder;
  const hbHolder = booking.backup?.hotelbedsBookingData?.booking?.holder;
  const user = booking.user;

  const firstName =
    primary?.firstName ||
    holder?.name ||
    hbHolder?.name ||
    user?.fullname?.firstname ||
    '';
  const lastName =
    primary?.lastName ||
    holder?.surname ||
    hbHolder?.surname ||
    user?.fullname?.lastname ||
    '';

  const name = `${firstName} ${lastName}`.trim() || user?.email || 'Guest';
  const email = primary?.email || holder?.email || user?.email || '';
  const phone = primary?.phone || holder?.phone || user?.phone || '';

  return { name, email, phone };
}

export function getEffectivePaymentStatus(booking) {
  if (!booking) return 'pending';
  const payOnSiteStatus = booking.payOnSitePayment?.status;
  if (payOnSiteStatus === 'completed') return 'completed';
  if (booking.payment?.status) return booking.payment.status;
  if (payOnSiteStatus) return payOnSiteStatus;
  if (booking.paymentDetails?.status) return booking.paymentDetails.status;
  if (booking.paymentStatus) return booking.paymentStatus;
  return 'pending';
}

export function isBookingInactive(booking) {
  return ['cancelled', 'expired', 'refunded'].includes(booking?.status);
}

export function isPayLaterPending(booking) {
  if (!booking || isBookingInactive(booking)) return false;
  if (booking.payOnSitePayment?.status === 'completed') return false;
  if (booking.payment?.status === 'completed') return false;
  if (booking.payOnSitePayment?.status === 'pending') return true;
  return booking.payment?.method === 'pay_on_site';
}

export function getBookingPricing(booking) {
  if (!booking) {
    return { totalPKR: 0, supplierNet: 0, supplierCurrency: 'AED', exchangeRate: null, convertedNetPKR: null, marginPKR: null };
  }

  const totalPKR = booking.currencyConversion?.totalPKR
    ? Math.round(Number(booking.currencyConversion.totalPKR))
    : Math.round(Number(booking.pricing?.totalAmount || booking.totalAmount || 0));

  const supplierNet = Number(
    booking.hotelBooking?.totalNet ??
    booking.backup?.hotelbedsBookingData?.booking?.totalNet ??
    0
  );

  const supplierCurrency = (
    booking.backup?.hotelbedsBookingData?.booking?.currency ||
    (booking.hotelBooking?.currency && booking.hotelBooking.currency.toUpperCase() !== 'PKR'
      ? booking.hotelBooking.currency
      : null) ||
    (booking.currencyConversion?.fromCurrency && booking.currencyConversion.fromCurrency.toUpperCase() !== 'PKR'
      ? booking.currencyConversion.fromCurrency
      : null) ||
    booking.currencyConversion?.originalCurrency ||
    booking.hotelBooking?.currency ||
    'AED'
  ).toUpperCase();

  const exchangeRate = Number(
    booking.currencyConversion?.exchangeRate ||
    booking.currencyConversion?.rate ||
    (booking.pricing?.exchangeRate && Number(booking.pricing.exchangeRate) !== 1
      ? booking.pricing.exchangeRate
      : 0) ||
    0
  ) || null;

  const convertedNetPKR =
    supplierNet > 0 && exchangeRate ? Math.round(supplierNet * exchangeRate) : null;

  const marginPKR =
    totalPKR > 0 && convertedNetPKR != null ? totalPKR - convertedNetPKR : null;

  return {
    totalPKR,
    supplierNet,
    supplierCurrency,
    exchangeRate,
    convertedNetPKR,
    marginPKR
  };
}

export function getCancellationDeadline(booking) {
  if (!booking) return null;
  return (
    booking.hotelbedsCancellationDeadline ||
    booking.rawSupplierCancellationPolicies?.[0]?.from ||
    booking.backup?.hotelbedsBookingData?.booking?.hotel?.rooms?.[0]?.rates?.[0]?.cancellationPolicies?.[0]?.from ||
    booking.hotelBooking?.rooms?.[0]?.cancellationPolicies?.[0]?.from ||
    null
  );
}

export function getCustomerCancellationDeadline(booking) {
  if (!booking) return null;
  if (booking.customerCancellationDeadline) return booking.customerCancellationDeadline;
  if (booking.isFreeCancellation === false && booking.cancellationBracket) return null;
  return booking.hotelBooking?.rooms?.[0]?.cancellationPolicies?.[0]?.from || null;
}

export function getAutoCancelInfo(booking) {
  if (!booking || isBookingInactive(booking)) return null;
  const paymentStatus = getEffectivePaymentStatus(booking);
  if (paymentStatus === 'completed') return null;
  if (!booking.autoCancelAt) return null;

  const deadline = new Date(booking.autoCancelAt).getTime();
  if (Number.isNaN(deadline)) return null;

  const diffMs = deadline - Date.now();
  const isUrgent = diffMs > 0 && diffMs <= 24 * 60 * 60 * 1000;
  const isOverdue = diffMs <= 0;

  let label = '';
  if (isOverdue) {
    label = 'Auto-cancel due';
  } else {
    const hours = Math.floor(diffMs / (1000 * 60 * 60));
    const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    if (hours >= 48) {
      label = `${Math.floor(hours / 24)}d ${hours % 24}h left`;
    } else if (hours > 0) {
      label = `${hours}h ${minutes}m left`;
    } else {
      label = `${Math.max(1, minutes)}m left`;
    }
  }

  return { label, isUrgent, isOverdue, deadline: new Date(deadline) };
}
