/**
 * Shared display & field-resolution helpers for Admin CMS Booking Management.
 * Keeps FullWidthBookingsTable and BookingDetailSheet strictly consistent.
 */

export function getBookingType(booking) {
  if (!booking) return 'hotel';
  const explicit = String(booking.bookingType || '').toLowerCase();
  if (explicit === 'activity' || explicit === 'transfer' || explicit === 'hotel') {
    return explicit;
  }
  if (booking.activityBooking?.activities?.length > 0 || booking.activityBooking?.confirmationNumber) {
    return 'activity';
  }
  if (booking.transferBooking?.transfers?.length > 0 || booking.transferBooking?.confirmationNumber) {
    return 'transfer';
  }
  const ref = String(booking.bookingReference || '');
  if (/^A[A-Z0-9]{6,}/i.test(ref)) return 'activity';
  if (/^T[A-Z0-9]{6,}/i.test(ref)) return 'transfer';
  return 'hotel';
}

export function getBookingSummary(booking) {
  const type = getBookingType(booking);
  if (!booking) {
    return {
      type: 'hotel',
      typeLabel: 'Hotel',
      title: 'Hotel Reservation',
      subtitle: 'Standard Room',
      location: '',
      startDate: null,
      endDate: null,
      scheduleTitle: 'Stay Schedule',
      unitLabel: '1 room(s)'
    };
  }

  if (type === 'activity') {
    const act = booking.activityBooking?.activities?.[0] || {};
    const backupAct = booking.backup?.activityBookingData?.booking?.activities?.[0] || {};
    const title =
      act.name ||
      backupAct.name ||
      booking.backup?.originalBookingData?.activities?.[0]?.name ||
      booking.activityName ||
      booking.backup?.activityBookingRequest?.activities?.[0]?.name ||
      booking.hotelBooking?.hotelName ||
      'Activity Booking';
    const modality = act.modalityName || act.modality || backupAct.modality?.name || '';
    const timePart = act.selectedTime || '';
    const durationPart = act.duration || '';
    const subtitle = [modality, timePart, durationPart].filter(Boolean).join(' · ') || 'Experience Ticket';
    const location =
      act.destination ||
      backupAct.content?.location?.startingPoints?.[0]?.meetingPoint?.city ||
      booking.hotelBooking?.hotelAddress?.city ||
      '';
    const startDate = act.date || act.from || backupAct.dateFrom || booking.checkInDate || booking.hotelBooking?.checkIn || null;
    const endDate = act.to || backupAct.dateTo || null;
    const paxCount =
      (Array.isArray(act.paxes) && act.paxes.length) ||
      (booking.guestInfo?.totalGuests?.adults || 0) + (booking.guestInfo?.totalGuests?.children || 0) ||
      booking.guests ||
      1;

    return {
      type,
      typeLabel: 'Activity',
      title,
      subtitle,
      location,
      startDate,
      endDate,
      scheduleTitle: 'Experience Schedule',
      unitLabel: `${paxCount} ${paxCount === 1 ? 'Traveler' : 'Travelers'}`
    };
  }

  if (type === 'transfer') {
    const trf = booking.transferBooking?.transfers?.[0] || {};
    const backupTrf = booking.backup?.transferBookingData?.booking?.transfers?.[0] || {};
    const vehicle = (typeof trf.vehicle === 'object' ? trf.vehicle?.name : trf.vehicle) || backupTrf.vehicle?.name || booking.transferBooking?.vehicle || 'Transfer Booking';
    const categoryName = (typeof trf.category === 'object' ? trf.category?.name : trf.category) || backupTrf.category?.name || '';
    const pickup = trf.pickupLocation?.description || trf.pickupLocation?.code || trf.pickupInformation?.from?.description || backupTrf.pickupInformation?.from?.description || '';
    const dropoff = trf.dropoffLocation?.description || trf.dropoffLocation?.code || trf.pickupInformation?.to?.description || backupTrf.pickupInformation?.to?.description || '';
    const route = pickup && dropoff ? `${pickup} → ${dropoff}` : (pickup || dropoff || categoryName || 'Private Transfer');
    const timePart = trf.pickupTime ? `at ${trf.pickupTime}` : '';
    const subtitle = [trf.transferType, categoryName, timePart].filter(Boolean).join(' · ') || route;
    const startDate = trf.pickupDate || trf.pickupInformation?.date || backupTrf.pickupInformation?.date || booking.checkInDate || null;
    const paxCount =
      (Array.isArray(trf.passengers) && trf.passengers.length) ||
      (booking.guestInfo?.totalGuests?.adults || 0) + (booking.guestInfo?.totalGuests?.children || 0) ||
      booking.guests ||
      1;

    return {
      type,
      typeLabel: 'Transfer',
      title: vehicle,
      subtitle,
      location: route,
      startDate,
      endDate: null,
      scheduleTitle: 'Transfer Schedule',
      unitLabel: `${paxCount} ${paxCount === 1 ? 'Passenger' : 'Passengers'}`
    };
  }

  const hbBooking = booking.backup?.hotelbedsBookingData?.booking || null;
  const hbRoom = hbBooking?.hotel?.rooms?.[0] || null;
  const title =
    booking.hotelBooking?.hotel?.name ||
    booking.hotelBooking?.hotelName ||
    booking.hotelName ||
    hbBooking?.hotel?.name ||
    'Hotel Reservation';
  const subtitle =
    hbRoom?.name ||
    booking.hotelBooking?.rooms?.[0]?.roomName ||
    booking.hotelBooking?.rooms?.[0]?.name ||
    booking.roomType ||
    'Standard Room';
  const location =
    booking.hotelBooking?.hotel?.destinationName ||
    hbBooking?.hotel?.destinationName ||
    booking.hotelBooking?.hotelAddress?.city ||
    '';
  const startDate = booking.hotelBooking?.checkIn || booking.checkInDate || booking.checkIn || null;
  const endDate = booking.hotelBooking?.checkOut || booking.checkOutDate || booking.checkOut || null;
  const roomCount = booking.hotelBooking?.rooms?.length || 1;

  return {
    type: 'hotel',
    typeLabel: 'Hotel',
    title,
    subtitle,
    location,
    startDate,
    endDate,
    scheduleTitle: 'Stay Schedule',
    unitLabel: `${roomCount} room(s)`
  };
}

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
    booking.activityBooking?.activities?.[0]?.supplierPrice ??
    booking.backup?.activityBookingData?.booking?.total ??
    booking.transferBooking?.totalAmount ??
    booking.backup?.transferBookingData?.booking?.totalAmount ??
    booking.currencyConversion?.originalAmount ??
    0
  );

  const supplierCurrency = (
    booking.backup?.hotelbedsBookingData?.booking?.currency ||
    booking.activityBooking?.activities?.[0]?.supplierCurrency ||
    booking.backup?.activityBookingData?.booking?.currency ||
    booking.backup?.transferBookingData?.booking?.currency ||
    (booking.currencyConversion?.fromCurrency && booking.currencyConversion.fromCurrency.toUpperCase() !== 'PKR'
      ? booking.currencyConversion.fromCurrency
      : null) ||
    (booking.currencyConversion?.originalCurrency && booking.currencyConversion.originalCurrency.toUpperCase() !== 'PKR'
      ? booking.currencyConversion.originalCurrency
      : null) ||
    (booking.hotelBooking?.currency && booking.hotelBooking.currency.toUpperCase() !== 'PKR'
      ? booking.hotelBooking.currency
      : null) ||
    'EUR'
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
