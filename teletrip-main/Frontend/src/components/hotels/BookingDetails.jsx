import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getApiUrl } from '../../utils/apiConfig';
import { Loader2, MapPin, Calendar, Users, CreditCard, Mail, Lock } from 'lucide-react';
import BookingVoucher from '../BookingVoucher';

const fmtLongDate = (d) => {
  if (!d) return 'N/A';
  const parsed = new Date(d);
  if (isNaN(parsed.getTime())) return String(d);
  return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
};

const BookingDetails = () => {
  const { bookingId } = useParams();
  const navigate = useNavigate();
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showVoucher, setShowVoucher] = useState(false);

  useEffect(() => {
    loadBookingDetails();
  }, [bookingId]);

  const loadBookingDetails = async () => {
    try {
      setLoading(true);
      const res = await fetch(`${getApiUrl()}/bookings/${encodeURIComponent(bookingId)}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
      });
      const json = await res.json().catch(() => ({}));
      setBooking(json?.data || null);
    } catch (error) {
      console.error('Failed to load booking details:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center min-h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8">
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <p className="text-red-800">Booking not found</p>
        </div>
      </div>
    );
  }

  const isPaidBooking =
    booking.payment?.status === 'completed' ||
    booking.paymentStatus === 'paid' ||
    booking.paymentStatus === 'completed' ||
    ((booking.status === 'confirmed' || booking.status === 'completed') &&
      booking.payment?.status !== 'pending' &&
      booking.paymentStatus !== 'unpaid' &&
      booking.paymentStatus !== 'pending');

  const isUnpaidLocked = !isPaidBooking && !['cancelled', 'refunded', 'expired'].includes(booking.status);
  const retailPkr = Math.round(
    parseFloat(booking.currencyConversion?.totalPKR || booking.pricing?.totalAmount || booking.totalAmount || 0)
  );
  const hb = booking.hotelBooking || {};
  const checkIn = hb.checkIn || booking.checkInDate;
  const checkOut = hb.checkOut || booking.checkOutDate;

  if (isUnpaidLocked) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-bold uppercase tracking-wider mb-2">
                <Lock className="w-3.5 h-3.5" />
                Reserved · Payment Pending
              </span>
              <h1 className="text-xl font-extrabold text-slate-900">Booking Reference: {booking.bookingReference}</h1>
            </div>
            <div className="text-right">
              <span className="text-xs text-slate-500 block">Amount Due</span>
              <span className="text-lg font-black text-blue-700">PKR {retailPkr.toLocaleString()}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 bg-slate-50 rounded-xl p-4 border border-slate-200 text-sm">
            <div>
              <span className="text-xs text-slate-500 block">Check-in</span>
              <span className="font-bold text-slate-900">{fmtLongDate(checkIn)}</span>
            </div>
            <div className="text-right">
              <span className="text-xs text-slate-500 block">Check-out</span>
              <span className="font-bold text-slate-900">{fmtLongDate(checkOut)}</span>
            </div>
          </div>

          <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3.5 leading-relaxed">
            Your booking has been reserved. Complete payment to unlock full hotel details and download your Telitrip voucher.
          </p>

          <button
            type="button"
            onClick={() => navigate(`/checkout?bookingId=${encodeURIComponent(booking._id || bookingId)}`)}
            className="w-full py-3 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <CreditCard className="w-4 h-4" />
            <span>Pay Now</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6">
        <div className="flex justify-between items-start gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{hb.hotelName || 'Hotel Reservation'}</h1>
            <p className="text-slate-600 text-sm">Booking Reference: {booking.bookingReference}</p>
          </div>
          <div className="flex items-center gap-2">
            {isPaidBooking && (
              <button
                type="button"
                onClick={() => setShowVoucher(true)}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
              >
                View / Download Voucher
              </button>
            )}
            <span className={`px-3 py-1.5 rounded-full text-xs font-bold uppercase ${isPaidBooking ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}`}>
              {booking.status}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <MapPin className="w-5 h-5 text-slate-400 mt-0.5" />
              <div>
                <p className="text-xs text-slate-500">Destination</p>
                <p className="font-semibold text-slate-900">{hb.destinationName || hb.hotelAddress?.city || '—'}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Calendar className="w-5 h-5 text-slate-400 mt-0.5" />
              <div>
                <p className="text-xs text-slate-500">Check-in</p>
                <p className="font-semibold text-slate-900">{fmtLongDate(checkIn)}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Calendar className="w-5 h-5 text-slate-400 mt-0.5" />
              <div>
                <p className="text-xs text-slate-500">Check-out</p>
                <p className="font-semibold text-slate-900">{fmtLongDate(checkOut)}</p>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <Users className="w-5 h-5 text-slate-400 mt-0.5" />
              <div>
                <p className="text-xs text-slate-500">Rooms</p>
                <p className="font-semibold text-slate-900">{hb.rooms?.length || 1} Room(s)</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <CreditCard className="w-5 h-5 text-slate-400 mt-0.5" />
              <div>
                <p className="text-xs text-slate-500">Total Retail Amount</p>
                <p className="font-extrabold text-lg text-slate-900">PKR {retailPkr.toLocaleString()}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-5">
          <h3 className="font-semibold text-slate-900 mb-3 text-sm">Guest Information</h3>
          <div className="flex items-center gap-2 text-sm text-slate-700">
            <Mail className="w-4 h-4 text-slate-400" />
            <span>
              {booking.guestInfo?.primaryGuest?.firstName || ''} {booking.guestInfo?.primaryGuest?.lastName || ''}
              {booking.guestInfo?.primaryGuest?.email ? ` · ${booking.guestInfo.primaryGuest.email}` : ''}
            </span>
          </div>
        </div>

        {Array.isArray(hb.rooms) && hb.rooms.length > 0 && (
          <div className="border-t border-slate-100 pt-5 mt-5">
            <h3 className="font-semibold text-slate-900 mb-3 text-sm">Room Details</h3>
            {hb.rooms.map((room, index) => (
              <div key={index} className="bg-slate-50 border border-slate-200 rounded-xl p-4 mb-3">
                <p className="font-bold text-slate-900 text-sm">{room.roomName || room.name || `Room ${index + 1}`}</p>
                <p className="text-xs text-slate-600 mt-1">
                  Board: {room.boardName || 'Room Only'} · {room.adults || 1} Adult(s)
                  {room.children > 0 ? `, ${room.children} Child(ren)` : ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {showVoucher && <BookingVoucher booking={booking} onClose={() => setShowVoucher(false)} />}
    </div>
  );
};

export default BookingDetails;
