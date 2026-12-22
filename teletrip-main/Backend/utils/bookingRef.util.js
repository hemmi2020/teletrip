/**
 * Resolve the single canonical Hotelbeds supplier booking reference
 * across Hotels, Activities, and Transfers.
 */
function getSupplierReference(booking) {
  if (!booking) return null;
  return (
    booking.hotelBooking?.confirmationNumber ||
    booking.backup?.hotelbedsBookingData?.booking?.reference ||
    booking.backup?.hotelbedsBookingData?.reference ||
    booking.hotelBooking?.reference ||
    booking.transferBooking?.reference ||
    booking.transferBooking?.hbxReference ||
    booking.activityBooking?.reference ||
    booking.backup?.supplierBookingData?.reference ||
    booking.backup?.supplierBookingData?.booking?.reference ||
    null
  );
}

function getDisplayBookingReference(booking, fallback = 'Pending') {
  return getSupplierReference(booking) || booking?.bookingReference || fallback;
}

function isTemporaryBookingRef(ref) {
  if (!ref || typeof ref !== 'string') return true;
  return /^(H|T|A|P)\d{8,}|^(TRF_|ACT_|TELI_|CLIENT_|BK)\w+/i.test(ref.trim());
}

module.exports = {
  getSupplierReference,
  getDisplayBookingReference,
  isTemporaryBookingRef,
};
