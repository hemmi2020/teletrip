import React, { useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  Printer, Phone, Users, AlertTriangle,
  Building2, BedDouble, Clock, CheckCircle, ShieldCheck,
  BadgeCheck, ArrowRight
} from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';

const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const BookingVoucher = ({ booking, onClose }) => {
  const voucherRef = useRef(null);
  const currencyCtx = useCurrency();
  const [hidePrice, setHidePrice] = useState(false);

  const toPKR = (amount, currency = 'AED') => {
    if (!amount) return null;
    const cur = (currency || 'AED').toUpperCase();
    const rate = currencyCtx?.rates?.[cur] || (cur === 'AED' ? 75.39 : cur === 'EUR' ? 309.84 : cur === 'USD' ? 276.69 : 75.39);
    const comm = currencyCtx?.commissionPercentage || 0;
    const feePct = currencyCtx?.serviceChargePercentage ?? 1;
    const retail = amount * (1 + comm / 100);
    const base = retail * rate;
    const fee = (base * feePct) / 100;
    const totalPKR = cur === 'PKR' ? Math.round(amount) : Math.round(currencyCtx?.convert ? (currencyCtx.convert(amount, cur) || (base + fee)) : (base + fee));
    return {
      retailAmount: Math.round(retail * 100) / 100,
      totalPKR,
      exchangeRate: rate,
      commissionPercentage: comm,
      serviceChargePercentage: feePct,
      feePKR: Math.round(fee)
    };
  };

  const fmtShortDate = (d) => {
    if (!d) return 'N/A';
    return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const handlePrint = () => {
    if (!voucherRef.current) return;
    const printContent = DOMPurify.sanitize(voucherRef.current.innerHTML);
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    printWindow.opener = null;
    const safeTitle = escapeHtml(booking.hotelBooking?.confirmationNumber || booking.bookingReference || '');
    printWindow.document.write(`
      <html>
        <head>
          <title>Booking Voucher - ${safeTitle}</title>
          <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
          <style>
            @page { size: A4; margin: 12mm; }
            * { box-sizing: border-box; margin: 0; padding: 0; }
            body {
              font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
              color: #111827; font-size: 13px; line-height: 1.6;
              background: #fff;
            }
            .v-container { max-width: 720px; margin: 0 auto; padding: 24px; }

            /* Header */
            .v-header {
              display: flex; justify-content: space-between; align-items: flex-start;
              padding-bottom: 16px; margin-bottom: 20px;
              border-bottom: 2px solid #e5e7eb;
            }
            .v-brand h1 { font-size: 24px; font-weight: 700; color: #111827; letter-spacing: -0.03em; margin: 0; }
            .v-brand p { font-size: 12px; color: #6b7280; margin-top: 2px; }
            .v-conf { text-align: right; }
            .v-conf-label { font-size: 10px; font-weight: 600; text-transform: uppercase; color: #9ca3af; letter-spacing: 0.12em; }
            .v-conf-num { font-size: 16px; font-weight: 700; color: #111827; font-family: ui-monospace, monospace; margin-top: 2px; }
            .v-status {
              display: inline-block; margin-top: 6px; padding: 4px 12px; border-radius: 9999px;
              font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em;
            }
            .v-status-confirmed { background: #dcfce7; color: #166534; }
            .v-status-pending { background: #fef3c7; color: #92400e; }
            .v-status-cancelled { background: #fee2e2; color: #991b1b; }

            /* Cards */
            .v-card {
              background: #fff; border: 1px solid #e5e7eb; border-radius: 16px;
              padding: 16px; margin-bottom: 14px;
            }
            .v-card-title {
              font-size: 13px; font-weight: 700; color: #111827;
              letter-spacing: -0.02em; margin-bottom: 12px;
              display: flex; align-items: center; gap: 8px;
            }
            .v-card-title-icon {
              width: 28px; height: 28px; border-radius: 8px;
              display: flex; align-items: center; justify-content: center;
            }

            /* Two column */
            .v-two-col { display: flex; gap: 16px; }
            .v-two-col > div { flex: 1; }
            .v-table { width: 100%; border-collapse: collapse; }
            .v-table td { padding: 5px 0; border-bottom: 1px solid #f3f4f6; vertical-align: top; }
            .v-table td:first-child { color: #6b7280; font-size: 12px; width: 42%; }
            .v-table td:last-child { font-weight: 600; color: #111827; font-size: 12px; text-align: right; }

            /* Date strip */
            .v-date-strip {
              display: flex; align-items: center; gap: 12px;
              background: #f9fafb; border-radius: 12px; padding: 12px 16px; margin-bottom: 12px;
            }
            .v-date-block { flex: 1; }
            .v-date-label { font-size: 9px; font-weight: 600; text-transform: uppercase; color: #9ca3af; letter-spacing: 0.12em; }
            .v-date-val { font-size: 13px; font-weight: 600; color: #111827; }
            .v-date-arrow { width: 24px; height: 24px; border-radius: 50%; background: #fff; border: 1px solid #e5e7eb; display: flex; align-items: center; justify-content: center; }

            /* Room card */
            .v-room {
              background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 12px;
              padding: 14px; margin-bottom: 10px;
            }
            .v-room-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px; }
            .v-room-name { font-size: 13px; font-weight: 700; color: #111827; }
            .v-room-price { text-align: right; }
            .v-room-price-total { font-size: 15px; font-weight: 700; color: #111827; }
            .v-room-price-detail { font-size: 10px; color: #6b7280; }
            .v-room-meta { display: flex; gap: 12px; font-size: 11px; color: #6b7280; margin-bottom: 8px; }
            .v-pax-box {
              background: #fff; border: 1px solid #e5e7eb; border-radius: 8px;
              padding: 8px 12px;
            }
            .v-pax-label { font-size: 9px; font-weight: 600; text-transform: uppercase; color: #9ca3af; letter-spacing: 0.12em; margin-bottom: 4px; }
            .v-pax-row { font-size: 12px; color: #374151; }
            .v-child-ages { font-size: 11px; color: #92400e; font-weight: 500; margin-top: 2px; }
            .v-rate-comment {
              background: #eff6ff; border-left: 3px solid #3b82f6; padding: 8px 12px;
              margin-top: 8px; font-size: 11px; color: #334155; line-height: 1.5; border-radius: 0 6px 6px 0;
            }
            .v-tax-box {
              margin-top: 8px; padding: 8px 12px; background: #fffbeb; border: 1px solid #fde68a;
              border-radius: 6px; font-size: 11px; color: #713f12;
            }

            /* Guest grid */
            .v-guest-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
            .v-guest-cell { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; padding: 10px; }
            .v-guest-label { font-size: 9px; font-weight: 600; text-transform: uppercase; color: #9ca3af; letter-spacing: 0.12em; margin-bottom: 2px; }
            .v-guest-val { font-size: 13px; font-weight: 600; color: #111827; }

            /* Paid facilities */
            .v-facilities-red {
              background: #fef2f2; border: 1px solid #fecaca; border-radius: 12px;
              padding: 12px; margin-bottom: 14px;
            }
            .v-facilities-red h4 { margin: 0 0 6px; font-size: 11px; color: #991b1b; text-transform: uppercase; letter-spacing: 0.08em; font-weight: 700; }
            .v-facilities-red p { margin: 0; font-size: 11px; color: #7f1d1d; }
            .v-facility-tag { display: inline-block; padding: 2px 8px; background: #fee2e2; color: #991b1b; border-radius: 4px; font-size: 10px; margin: 3px 3px 0 0; }
            .v-facilities-green {
              background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 12px;
              padding: 12px; margin-bottom: 14px; display: flex; align-items: center; gap: 8px;
            }
            .v-facilities-green span { font-size: 11px; color: #166534; font-weight: 500; }

            /* Summary */
            .v-summary { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 16px; padding: 16px; margin-bottom: 14px; }
            .v-summary-row { display: flex; justify-content: space-between; padding: 4px 0; font-size: 13px; }
            .v-summary-row.total { font-size: 15px; font-weight: 700; color: #111827; border-top: 1px solid #bbf7d0; margin-top: 6px; padding-top: 6px; }
            .v-summary-warning {
              margin-top: 8px; padding: 8px 12px; background: #fef3c7; border: 1px solid #fde68a;
              border-radius: 8px; font-size: 11px; color: #92400e; font-weight: 500;
            }

            /* Supplier */
            .v-supplier { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 12px; padding: 12px; font-size: 11px; color: #4b5563; line-height: 1.6; }

            /* Notice */
            .v-notice { background: #fff7ed; border-left: 4px solid #f97316; padding: 10px 14px; margin-top: 12px; font-size: 11px; color: #7c2d12; border-radius: 0 8px 8px 0; }

            /* Footer */
            .v-footer { text-align: center; margin-top: 28px; padding-top: 16px; border-top: 2px solid #e5e7eb; }
            .v-footer p { color: #9ca3af; font-size: 10px; }
            .v-footer .brand { color: #6b7280; font-weight: 600; font-size: 11px; margin-bottom: 2px; }

            @media print {
              body { padding: 0; background: #fff; }
              .v-container { padding: 0; max-width: 100%; }
              .no-print { display: none !important; }
              .v-card { break-inside: avoid; }
              .v-room { break-inside: avoid; }
              .v-two-col { break-inside: avoid; }
            }
          </style>
        </head>
        <body><div class="v-container">${printContent}</div></body>
      </html>
    `);
    printWindow.document.close();
    printWindow.print();
  };

  // ===== DATA EXTRACTION =====
  const hb = booking.hotelBooking || {};
  const backup = booking.backup?.hotelbedsBookingData;
  const hbBooking = backup?.booking;
  const hbHotel = hbBooking?.hotel || {};
  const supplier = hb.supplier || hbHotel.supplier || hbBooking?.supplier;
  const invoiceCompany = hb.invoiceCompany || hbBooking?.invoiceCompany;

  const hotelbedsRef = hb.confirmationNumber || hbBooking?.reference || booking.hotelBooking?.hotelbedsReference || '';
  const clientRef = booking.bookingReference || booking.clientReference || '';
  const confirmationNumber = hotelbedsRef || clientRef;

  const incomingOffice = hbHotel.incomingOffice || hbBooking?.hotel?.incomingOffice || {};
  const incomingOfficeName = incomingOffice.name || supplier?.name || invoiceCompany?.company || 'HOTELBEDS DMCC';
  const incomingOfficeCode = incomingOffice.code || '';

  const rooms = hb.rooms || hbHotel.rooms || hbBooking?.hotel?.rooms || [];
  const primaryGuest = booking.guestInfo?.primaryGuest || {};
  const checkIn = hb.checkIn || booking.checkInDate;
  const checkOut = hb.checkOut || booking.checkOutDate;
  const nights = hb.nights || 1;

  const bookingCurrency = hbBooking?.currency || hb.currency || booking.pricing?.currency || 'AED';
  const categoryName = hb.categoryName || hbHotel.categoryName || '';
  const categoryCode = hb.categoryCode || hbHotel.categoryCode || '';
  const destinationName = hb.destinationName || hbHotel.destinationName || '';
  const zoneName = hb.zoneName || hbHotel.zoneName || '';
  const hotelName = hb.hotelName || hbHotel.name || 'Hotel';
  const accommodationType = hb.accommodationType || hbHotel.accommodationType ||
    (categoryCode === '4EST' ? '4 Star Hotel' : categoryCode === '5EST' ? '5 Star Hotel' : categoryCode === '3EST' ? '3 Star Hotel' : categoryCode === 'STD' ? 'Standard Hotel' : 'Hotel');

  const paidFacilities = hb.paidFacilities || [];
  const hotelPhone = hb.hotelPhone || hbHotel.phones?.[0]?.phoneNumber || hbBooking?.hotel?.phones?.[0]?.phoneNumber || '';

  const addressParts = [hb.hotelAddress?.street, hb.hotelAddress?.fullAddress, zoneName, destinationName].filter(Boolean);
  const fullAddress = addressParts.length > 0 ? addressParts[0] : (hb.hotelAddress?.city || zoneName || destinationName || '');

  // HBX Compliance & CMS Dynamic Pricing:
  // Supplier wholesale net price must NEVER be displayed directly.
  // Display dynamic customer retail pricing connected with CMS commission, exchange rate, and taxes/service charges.
  const storedConversion = booking.currencyConversion || booking.payment?.currencyConversion || null;
  const rawTotal = parseFloat(booking.pricing?.totalAmount || booking.totalAmount || 0);

  // Authoritative supplier currency:
  // Live stock API responses (Hotelbeds/Bedsonline) are the primary source of truth.
  const hbSupplierCurrency = (
    hbHotel?.currency ||
    hbBooking?.currency ||
    hb.currency ||
    booking.backup?.hotelbedsBookingData?.booking?.hotel?.currency ||
    booking.backup?.hotelbedsBookingData?.booking?.currency ||
    null
  );

  const rawCurrency = (
    storedConversion?.originalCurrency ||
    storedConversion?.fromCurrency ||
    booking.pricing?.currency ||
    hbSupplierCurrency ||
    booking.hotelBooking?.currency ||
    booking.currency ||
    'AED'
  ).toUpperCase();

  let customerPKR = null;

  // Validate stored conversion: only use if currency matches the authoritative supplier currency
  const isStoredConversionValid = storedConversion &&
    storedConversion.totalPKR &&
    (!storedConversion.originalCurrency || storedConversion.originalCurrency.toUpperCase() === rawCurrency);

  if (isStoredConversionValid) {
    customerPKR = Math.round(storedConversion.totalPKR);
  } else if (rawTotal > 0) {
    if (rawCurrency === 'PKR') {
      customerPKR = Math.round(rawTotal);
    } else {
      const conv = toPKR(rawTotal, rawCurrency);
      if (conv) {
        customerPKR = conv.totalPKR;
      }
    }
  }

  let displayCustomerTotal = 'Prepaid in Full';
  if (customerPKR) {
    displayCustomerTotal = `PKR ${customerPKR.toLocaleString()}`;
  } else if (rawTotal > 0) {
    displayCustomerTotal = `PKR ${Math.round(rawTotal).toLocaleString()}`;
  }

  const paymentMethod = booking.payment?.method || booking.paymentMethod ||
    (hb.rooms?.[0]?.paymentType === 'AT_HOTEL' ? 'pay_on_site' : 'card');

  const supplierName = supplier?.name || invoiceCompany?.company || hbBooking?.invoiceCompany?.company || 'HOTELBEDS DMCC';
  const supplierVAT = supplier?.vatNumber || invoiceCompany?.registrationNumber || hbBooking?.invoiceCompany?.registrationNumber || '100035906500003';
  // Mandatory HBX Legal Text: "Bookable and payable through [Supplier], acting as agent for the service operating company..."
  const supplierNotice = `Bookable and payable through ${supplierName}, acting as agent for the service operating company, details of which can be provided upon request. VAT: ${supplierVAT} Reference: ${confirmationNumber}`;

  const isConfirmed = booking.status === 'confirmed' || booking.status === 'completed';
  const isCancelled = booking.status === 'cancelled';
  const isReserved = booking.status === 'pending' && paymentMethod === 'pay_on_site';
  const statusLabel = isCancelled ? 'Cancelled' : isConfirmed ? 'Confirmed' : isReserved ? 'Reserved — Payment Pending' : 'Pending';
  const statusColor = isCancelled ? 'bg-red-100 text-red-700' : isConfirmed ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700';

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 no-print">
      <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col">
        {/* Modal Header */}
        <div className="sticky top-0 bg-white border-b border-gray-100 px-6 py-3 flex items-center justify-between z-10 no-print">
          <h2 className="text-base font-bold text-gray-900 tracking-tight" style={{ letterSpacing: '-0.02em' }}>Booking Voucher</h2>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-gray-600 cursor-pointer bg-gray-50 border border-gray-200 px-3 py-1.5 rounded-full select-none hover:bg-gray-100 transition-colors">
              <input
                type="checkbox"
                checked={hidePrice}
                onChange={(e) => setHidePrice(e.target.checked)}
                className="rounded text-blue-600 focus:ring-0 cursor-pointer"
              />
              <span>Hide Price (Hotel Check-in)</span>
            </label>
            <button onClick={handlePrint}
              className="flex items-center gap-1.5 px-4 py-2 text-white rounded-full text-xs font-bold tracking-widest uppercase transition-all hover:opacity-90"
              style={{ background: 'linear-gradient(135deg, #3b82f6, #2563eb)', letterSpacing: '0.08em' }}>
              <Printer className="w-3.5 h-3.5" /> Print / Save PDF
            </button>
            <button onClick={onClose} className="px-4 py-2 text-gray-500 hover:bg-gray-100 rounded-full text-xs font-semibold transition-colors">
              Close
            </button>
          </div>
        </div>

        {/* Voucher Content */}
        <div ref={voucherRef} className="p-5 md:p-8 bg-gray-50">
          {/* Test 3 & Checklist 4.12: Direct Integration Product — exclusively show Hotelbeds PDF/Barcode voucher if returned */}
          {Array.isArray(booking?.activityBooking?.vouchers) && booking.activityBooking.vouchers.length > 0 ? (
            <div className="bg-white border border-blue-200 rounded-2xl p-6 text-center space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-bold">
                Official Supplier Ticket / PDF Voucher
              </div>
              <h3 className="text-lg font-bold text-gray-900">
                {booking.activityBooking?.activities?.[0]?.name || booking.hotelBooking?.hotelName || 'Activity Booking'}
              </h3>
              <p className="text-xs text-gray-500">
                Reference: <strong className="text-gray-900">{booking.bookingReference || booking.activityBooking?.confirmationNumber}</strong>
              </p>
              <p className="text-xs text-gray-600 max-w-md mx-auto">
                This is a direct-integration product. Please download and present the official supplier voucher(s) below at the venue.
              </p>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                {booking.activityBooking.vouchers.map((v, idx) => (
                  <a
                    key={idx}
                    href={v.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition-colors"
                  >
                    Open Official PDF Voucher {booking.activityBooking.vouchers.length > 1 ? `#${idx + 1}` : ''}
                  </a>
                ))}
              </div>
              <p className="text-[11px] text-gray-400 pt-2">Bookable and payable by Hotelbeds</p>
            </div>
          ) : (
            <>

          {/* Header */}
          <div className="bg-white rounded-2xl border border-gray-100 p-5 mb-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-gray-900 tracking-tight" style={{ fontFamily: '"Apfel Grotezk", "Inter", sans-serif', letterSpacing: '-0.03em' }}>
                  Telitrip
                </h1>
                <p className="text-xs text-gray-400 mt-0.5">Booking Confirmation Voucher</p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-[10px] font-semibold tracking-widest uppercase text-gray-400" style={{ letterSpacing: '0.12em' }}>HBX Reference #</p>
                <p className="text-base font-bold text-gray-900 font-mono tracking-tight">{hotelbedsRef || confirmationNumber}</p>
                {clientRef && clientRef !== hotelbedsRef && (
                  <p className="text-[10px] text-gray-500 font-mono mt-0.5">Booking Ref: {clientRef}</p>
                )}
                <span className={`inline-block mt-1 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${statusColor}`} style={{ letterSpacing: '0.08em' }}>
                  {statusLabel}
                </span>
              </div>
            </div>
          </div>

          {/* Status Banner */}
          {isReserved && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-4 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center flex-shrink-0">
                <Clock className="w-4 h-4 text-amber-600" strokeWidth={2} />
              </div>
              <p className="text-xs text-amber-800 font-medium leading-relaxed">
                This booking is <strong>RESERVED</strong>. Payment must be completed at the Telitrip office before check-in. The room will be confirmed with the hotel once payment is received.
              </p>
            </div>
          )}

          {/* Hotel & Dates */}
          <div className="bg-white rounded-2xl border border-gray-100 p-5 mb-4">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-7 h-7 rounded-lg bg-blue-50 flex items-center justify-center">
                <Building2 className="w-3.5 h-3.5 text-blue-600" strokeWidth={1.8} />
              </div>
              <h3 className="text-sm font-bold text-gray-900 tracking-tight" style={{ letterSpacing: '-0.02em' }}>Hotel & Stay Details</h3>
            </div>

            {/* Date Strip */}
            <div className="flex items-center gap-3 bg-gray-50 rounded-xl p-3 mb-4">
              <div className="flex-1">
                <p className="text-[9px] font-semibold tracking-widest uppercase text-gray-400" style={{ letterSpacing: '0.12em' }}>Check-in</p>
                <p className="text-sm font-semibold text-gray-900">{fmtShortDate(checkIn)}</p>
              </div>
              <div className="w-7 h-7 rounded-full bg-white border border-gray-200 flex items-center justify-center">
                <ArrowRight className="w-3 h-3 text-gray-400" />
              </div>
              <div className="flex-1 text-right">
                <p className="text-[9px] font-semibold tracking-widest uppercase text-gray-400" style={{ letterSpacing: '0.12em' }}>Check-out</p>
                <p className="text-sm font-semibold text-gray-900">{fmtShortDate(checkOut)}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Hotel Info */}
              <div>
                <table className="w-full text-sm">
                  <tbody>
                    <tr className="border-b border-gray-50">
                      <td className="py-1.5 text-gray-400 text-xs w-2/5">Hotel</td>
                      <td className="py-1.5 font-semibold text-gray-900 text-right text-xs">{hotelName}</td>
                    </tr>
                    {categoryName && (
                      <tr className="border-b border-gray-50">
                        <td className="py-1.5 text-gray-400 text-xs">Category</td>
                        <td className="py-1.5 font-semibold text-gray-900 text-right text-xs">{categoryName}</td>
                      </tr>
                    )}
                    <tr className="border-b border-gray-50">
                      <td className="py-1.5 text-gray-400 text-xs">Type</td>
                      <td className="py-1.5 font-semibold text-gray-900 text-right text-xs">{accommodationType}</td>
                    </tr>
                    {fullAddress && (
                      <tr className="border-b border-gray-50">
                        <td className="py-1.5 text-gray-400 text-xs">Address</td>
                        <td className="py-1.5 font-semibold text-gray-900 text-right text-xs">{fullAddress}</td>
                      </tr>
                    )}
                    {hotelPhone && (
                      <tr className="border-b border-gray-50">
                        <td className="py-1.5 text-gray-400 text-xs">Phone</td>
                        <td className="py-1.5 font-semibold text-gray-900 text-right text-xs">{hotelPhone}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Booking Info */}
              <div>
                <table className="w-full text-sm">
                  <tbody>
                    <tr className="border-b border-gray-50">
                      <td className="py-1.5 text-gray-400 text-xs w-2/5">Nights</td>
                      <td className="py-1.5 font-semibold text-gray-900 text-right text-xs">{nights}</td>
                    </tr>
                    <tr className="border-b border-gray-50">
                      <td className="py-1.5 text-gray-400 text-xs">Currency</td>
                      <td className="py-1.5 font-semibold text-gray-900 text-right text-xs">{bookingCurrency}</td>
                    </tr>
                    <tr className="border-b border-gray-50">
                      <td className="py-1.5 text-gray-400 text-xs">Payment</td>
                      <td className="py-1.5 font-semibold text-gray-900 text-right text-xs">
                        {paymentMethod === 'pay_on_site' ? 'Pay at Office' : 'Credit Card'}
                      </td>
                    </tr>
                    {destinationName && (
                      <tr className="border-b border-gray-50">
                        <td className="py-1.5 text-gray-400 text-xs">Destination</td>
                        <td className="py-1.5 font-semibold text-gray-900 text-right text-xs">{destinationName}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Paid Facilities */}
          {paidFacilities.length > 0 ? (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-4 mb-4">
              <div className="flex items-center gap-2 mb-2">
                <AlertTriangle className="w-4 h-4 text-red-600" strokeWidth={2} />
                <h4 className="text-[11px] font-bold uppercase text-red-800 tracking-wider" style={{ letterSpacing: '0.08em' }}>Facilities with Extra Charges</h4>
              </div>
              <p className="text-[11px] text-red-700 mb-2">The following facilities require extra payment directly at the property:</p>
              <div className="flex flex-wrap gap-1.5">
                {paidFacilities.map((f, i) => (
                  <span key={i} className="inline-block px-2 py-0.5 bg-red-100 text-red-800 text-[10px] rounded-full font-medium">
                    {f.description}{f.roomName ? ` (${f.roomName})` : ''}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div className="bg-green-50 border border-green-200 rounded-2xl p-4 mb-4 flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-green-600 flex-shrink-0" strokeWidth={2} />
              <p className="text-[11px] text-green-800 font-medium">
                All facilities included in this rate are complimentary. No additional charges apply.
              </p>
            </div>
          )}

          {/* Room Details */}
          <div className="bg-white rounded-2xl border border-gray-100 p-5 mb-4">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-7 h-7 rounded-lg bg-blue-50 flex items-center justify-center">
                <BedDouble className="w-3.5 h-3.5 text-blue-600" strokeWidth={1.8} />
              </div>
              <h3 className="text-sm font-bold text-gray-900 tracking-tight" style={{ letterSpacing: '-0.02em' }}>Room Details</h3>
            </div>

            {rooms.map((room, idx) => {
              const adults = room.adults || 1;
              const children = room.children || 0;
              const childAges = room.childAges || [];
              const boardName = room.boardName || 'Room Only';
              const rateComments = room.rateComments || '';
              const taxes = room.taxes;
              const roomName = room.roomName || room.name || `Room ${idx + 1}`;

              return (
                <div key={idx} className="bg-gray-50 border border-gray-100 rounded-xl p-4 mb-3 last:mb-0">
                  <div className="flex justify-between items-start mb-2">
                    <div>
                      <h4 className="text-sm font-bold text-gray-900">
                        {rooms.length > 1 ? `Room ${idx + 1}: ` : ''}{roomName}
                      </h4>
                      <p className="text-xs text-gray-500 mt-0.5 flex items-center gap-1">
                        <BedDouble className="w-3 h-3" /> {boardName}
                      </p>
                    </div>
                    {!hidePrice && (
                      <div className="text-right">
                        <span className="inline-block px-3 py-1 bg-green-50 border border-green-200 text-green-700 font-semibold text-xs rounded-full">
                          Room Confirmed & Prepaid
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Occupancy */}
                  <div className="bg-white border border-gray-100 rounded-lg p-2.5 mt-2">
                    <p className="text-[9px] font-semibold tracking-widest uppercase text-gray-400 mb-1" style={{ letterSpacing: '0.12em' }}>Occupancy</p>
                    <div className="flex flex-wrap gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-700 rounded-full text-[11px] font-medium">
                        <Users className="w-3 h-3" /> {adults} Adult{adults !== 1 ? 's' : ''}
                      </span>
                      {children > 0 && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-50 text-amber-700 rounded-full text-[11px] font-medium">
                          <Clock className="w-3 h-3" /> {children} Child{children !== 1 ? 'ren' : ''}
                        </span>
                      )}
                    </div>
                    {childAges.length > 0 && (
                      <p className="text-[11px] text-amber-700 font-medium mt-1.5 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Child age{childAges.length !== 1 ? 's' : ''}: {childAges.map(a => `${a} year${a !== 1 ? 's' : ''}`).join(', ')}
                      </p>
                    )}
                  </div>

                  {/* Taxes */}
                  {taxes && taxes.taxes && taxes.taxes.length > 0 && (
                    <div className="mt-2 p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900">
                      <strong>Excluded Taxes & Fees (payable locally):</strong>
                      {taxes.taxes.map((tax, tIdx) => (
                        <div key={tIdx} className="mt-1">
                          {tax.subType || tax.type || 'Tax'}: {tax.currency} {parseFloat(tax.amount).toFixed(2)}
                          {tax.clientAmount && ` (≈ ${tax.clientCurrency} ${parseFloat(tax.clientAmount).toFixed(2)})`}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Rate Comments */}
                  {rateComments && (
                    <div className="mt-2 p-2.5 bg-blue-50 border-l-4 border-blue-500 rounded-r-lg text-[11px] text-slate-700 leading-relaxed">
                      <strong className="text-blue-800">Rate Comments:</strong> {rateComments}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Guest Information */}
          <div className="bg-white rounded-2xl border border-gray-100 p-5 mb-4">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-7 h-7 rounded-lg bg-blue-50 flex items-center justify-center">
                <Users className="w-3.5 h-3.5 text-blue-600" strokeWidth={1.8} />
              </div>
              <h3 className="text-sm font-bold text-gray-900 tracking-tight" style={{ letterSpacing: '-0.02em' }}>Guest Information</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="bg-gray-50 border border-gray-100 rounded-xl p-3">
                <p className="text-[9px] font-semibold tracking-widest uppercase text-gray-400 mb-1" style={{ letterSpacing: '0.12em' }}>Name</p>
                <p className="text-sm font-semibold text-gray-900">{primaryGuest.firstName} {primaryGuest.lastName}</p>
              </div>
              <div className="bg-gray-50 border border-gray-100 rounded-xl p-3">
                <p className="text-[9px] font-semibold tracking-widest uppercase text-gray-400 mb-1" style={{ letterSpacing: '0.12em' }}>Email</p>
                <p className="text-sm font-semibold text-gray-900">{primaryGuest.email || '-'}</p>
              </div>
              {primaryGuest.phone && (
                <div className="bg-gray-50 border border-gray-100 rounded-xl p-3">
                  <p className="text-[9px] font-semibold tracking-widest uppercase text-gray-400 mb-1" style={{ letterSpacing: '0.12em' }}>Phone</p>
                  <p className="text-sm font-semibold text-gray-900">{primaryGuest.phone}</p>
                </div>
              )}
            </div>
          </div>

          {/* Payment Summary */}
          {!hidePrice && (
            <div className="bg-white rounded-2xl border border-gray-100 p-5 mb-4">
              <div className="flex items-center gap-2 mb-4">
                <div className="w-7 h-7 rounded-lg bg-green-50 flex items-center justify-center">
                  <BadgeCheck className="w-3.5 h-3.5 text-green-600" strokeWidth={1.8} />
                </div>
                <h3 className="text-sm font-bold text-gray-900 tracking-tight" style={{ letterSpacing: '-0.02em' }}>Payment Summary</h3>
              </div>
              <div className="space-y-2">
                <div className="flex justify-between items-center text-sm">
                  <span className="text-gray-500">Total Paid Amount:</span>
                  <span className="font-semibold text-gray-900 ml-2">{displayCustomerTotal}</span>
                </div>
                <div className="text-[11px] text-gray-500 bg-gray-50 border border-gray-100 rounded-lg p-2.5">
                  <span className="text-gray-600 font-medium">All online taxes, surcharges & service fees are included in the total.</span>
                </div>
                <div className="flex justify-between items-center text-sm pt-1">
                  <span className="text-gray-500">Payment Status</span>
                  <span className="text-sm font-semibold text-green-700">
                    {paymentMethod === 'pay_on_site' && isReserved ? 'Pending at Office' : 'Prepaid in Full'}
                  </span>
                </div>
                <div className="flex justify-between items-center text-sm pt-2 border-t border-gray-100">
                  <span className="text-gray-500">Payment Method</span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-gray-100 text-gray-700 rounded-full text-xs font-medium">
                    <Building2 className="w-3 h-3" />
                    {paymentMethod === 'pay_on_site' ? 'Pay at Office' : 'Credit Card'}
                  </span>
                </div>
              </div>
              {isReserved && (
                <div className="mt-3 p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900 font-medium flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                  Payment not yet received. Booking will be confirmed once payment is completed.
                </div>
              )}
            </div>
          )}

          {/* Destination Incoming Office & 24/7 Emergency Assistance */}
          <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-4 mb-4">
            <div className="flex items-center gap-2 mb-2">
              <Phone className="w-4 h-4 text-blue-600" strokeWidth={2} />
              <h3 className="text-[11px] font-bold text-blue-900 uppercase tracking-wider" style={{ letterSpacing: '0.06em' }}>
                Destination Incoming Office & 24/7 Emergency Assistance
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-blue-950">
              <div className="bg-white/80 border border-blue-100 rounded-xl p-3">
                <p className="text-[9px] text-blue-600 uppercase font-semibold tracking-wider">Incoming Office / Operating Agent</p>
                <p className="font-semibold text-gray-900 mt-0.5">{incomingOfficeName}</p>
                {incomingOfficeCode && (
                  <p className="text-[10px] text-gray-500 mt-0.5">Office Identifier: {incomingOfficeCode}</p>
                )}
              </div>
              <div className="bg-white/80 border border-blue-100 rounded-xl p-3">
                <p className="text-[9px] text-blue-600 uppercase font-semibold tracking-wider">24/7 Destination Emergency Hotline</p>
                <p className="font-semibold text-gray-900 mt-0.5">+34 971 000 555 (Hotelbeds Worldwide Assistance)</p>
                <p className="text-[10px] text-blue-700 font-medium mt-0.5">Telitrip Support: +92 300 1234567 | customer@telitrip.com</p>
              </div>
            </div>
          </div>

          {/* Supplier Notice */}
          <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4 mb-4">
            <div className="flex items-center gap-2 mb-1.5">
              <ShieldCheck className="w-4 h-4 text-gray-400" strokeWidth={1.8} />
              <h3 className="text-[10px] font-semibold text-gray-600 uppercase tracking-wider" style={{ letterSpacing: '0.08em' }}>Supplier Information</h3>
            </div>
            <p className="text-xs text-gray-500 leading-relaxed">{supplierNotice}</p>
          </div>

          {/* Important Notice */}
          <div className="bg-orange-50 border-l-4 border-orange-400 rounded-r-2xl p-3.5 mb-4">
            <p className="text-xs text-orange-900 leading-relaxed">
              <strong>Important:</strong> Please present this voucher at check-in along with a valid photo ID. Check-in and check-out times are subject to hotel policy.
            </p>
          </div>

          {/* Activity-specific Details (Checklist 4.2 - 4.11) */}
          {booking?.bookingType === 'activity' && booking?.activityBooking?.activities?.[0] && (
            <div className="bg-white border border-gray-200 rounded-2xl p-4 mb-4 space-y-2 text-xs">
              <h3 className="text-[10px] font-semibold text-gray-600 uppercase tracking-wider">Activity Details & Remarks</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-gray-700">
                <div><span className="text-gray-400">Modality:</span> <strong>{booking.activityBooking.activities[0].modality || 'Standard'}</strong></div>
                {booking.activityBooking.activities[0].session && (
                  <div><span className="text-gray-400">Session:</span> <strong>{booking.activityBooking.activities[0].session?.name || booking.activityBooking.activities[0].session?.code}</strong></div>
                )}
                {booking.activityBooking.activities[0].language && (
                  <div><span className="text-gray-400">Language:</span> <strong>{booking.activityBooking.activities[0].language?.description || booking.activityBooking.activities[0].language?.code}</strong></div>
                )}
                {Array.isArray(booking.activityBooking.activities[0].paxes) && (
                  <div>
                    <span className="text-gray-400">Pax Ages:</span>{' '}
                    <strong>{booking.activityBooking.activities[0].paxes.map((p) => p.age).join(', ')}</strong>
                  </div>
                )}
              </div>
              {Array.isArray(booking.activityBooking.activities[0].comments) && booking.activityBooking.activities[0].comments.length > 0 && (
                <div className="pt-2 border-t border-gray-100 space-y-1">
                  <span className="text-[10px] font-semibold text-gray-500 uppercase">Contract Remarks</span>
                  {booking.activityBooking.activities[0].comments.map((c, ci) => (
                    <p key={ci} className="text-[11px] text-gray-600">{c.text || c}</p>
                  ))}
                </div>
              )}
              <p className="text-[11px] font-semibold text-blue-700 pt-1">Bookable and payable by Hotelbeds</p>
            </div>
          )}

          {/* Transfer-specific Details (Transfers Certification 4.1 - 4.12) */}
          {booking?.bookingType === 'transfer' && booking?.transferBooking?.transfers?.[0] && (
            <div className="bg-white border border-gray-200 rounded-2xl p-4 mb-4 space-y-2 text-xs">
              <h3 className="text-[10px] font-semibold text-gray-600 uppercase tracking-wider">Transfer Service & Pickup Details</h3>
              {booking.transferBooking.transfers.map((tr, ti) => (
                <div key={ti} className="p-3 bg-slate-50 rounded-xl space-y-1.5 border border-slate-100">
                  <div className="font-bold text-gray-900">{tr.vehicle || 'Transfer Vehicle'} ({tr.category || 'Standard'})</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-gray-700">
                    <div><span className="text-gray-400">From:</span> <strong>{tr.pickupLocation?.description || tr.pickupLocation?.code || 'Origin'}</strong></div>
                    <div><span className="text-gray-400">To:</span> <strong>{tr.dropoffLocation?.description || tr.dropoffLocation?.code || 'Destination'}</strong></div>
                    <div><span className="text-gray-400">Pickup Date:</span> <strong>{tr.pickupDate ? new Date(tr.pickupDate).toLocaleDateString('en-GB') : '—'}</strong></div>
                    <div><span className="text-gray-400">Pickup Time:</span> <strong className="text-blue-700">{tr.pickupTime || 'Check checkpickup.com'}</strong></div>
                  </div>
                  {tr.pickupLocation?.description && (
                    <p className="text-[11px] text-gray-600"><span className="font-semibold">Pickup Instructions:</span> {tr.pickupLocation.description}</p>
                  )}
                </div>
              ))}
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-[11px] text-amber-900">
                <strong>Pickup Reconfirmation:</strong> If your service requires pickup time verification, please check{' '}
                <a href="https://www.checkpickup.com" target="_blank" rel="noopener noreferrer" className="underline font-bold">checkpickup.com</a>{' '}
                24–48 hours before departure.
              </div>
              <p className="text-[11px] font-semibold text-blue-700 pt-1">Bookable and payable by Hotelbeds</p>
            </div>
          )}

          {/* Footer */}
          <div className="text-center pt-4 border-t border-gray-200">
            <p className="text-xs font-semibold text-gray-600">Telitrip — Your Travel Partner</p>
            <p className="text-[10px] text-gray-400 mt-1">Contact: customer@telitrip.com | www.telitrip.com</p>
            <p className="text-[10px] text-gray-400 mt-0.5">This voucher was generated on {new Date().toLocaleDateString('en-GB', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
          </div>
          </>
          )}
        </div>
      </div>
    </div>
  );
};

export default BookingVoucher;
