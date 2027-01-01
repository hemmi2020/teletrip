import React, { useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  Printer, Download, Phone, Users, AlertTriangle, AlertCircle,
  Building2, BedDouble, Clock, CheckCircle, ShieldCheck,
  BadgeCheck, ArrowRight, Eye, EyeOff, X
} from 'lucide-react';
import { useCurrency } from '../context/CurrencyContext';
import { formatFullDateTime } from '../utils/dateFormat';

const sanitizeRateComment = (raw) => {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
};

const deduplicateAddress = (parts) => {
  const unique = [];
  const tokens = parts
    .filter(Boolean)
    .flatMap((p) => String(p).split(',').map((s) => s.trim()))
    .filter(Boolean);
  for (const tok of tokens) {
    const low = tok.toLowerCase();
    if (!unique.some((existing) => existing.toLowerCase() === low || existing.toLowerCase().includes(low))) {
      unique.push(tok);
    }
  }
  return unique.join(', ');
};

const getRoomPaxesText = (room, roomIdx, primaryGuest, additionalGuests) => {
  if (Array.isArray(room?.paxes) && room.paxes.length > 0) {
    return room.paxes.map((p) => {
      const fullName = `${p.name || ''} ${p.surname || ''}`.trim() || (p.type === 'CH' ? 'Child Guest' : 'Adult Guest');
      const isChild = String(p.type || '').toUpperCase() === 'CH';
      return isChild ? `${fullName} (Child${p.age !== undefined ? `, ${p.age}y` : ''})` : `${fullName} (Adult)`;
    });
  }
  const names = [];
  if (roomIdx === 0 && (primaryGuest?.firstName || primaryGuest?.lastName)) {
    names.push(`${primaryGuest.firstName || ''} ${primaryGuest.lastName || ''}`.trim() + ' (Lead Adult)');
  }
  if (Array.isArray(additionalGuests) && roomIdx === 0) {
    additionalGuests.forEach((g) => {
      const n = `${g.firstName || g.name || ''} ${g.lastName || g.surname || ''}`.trim();
      if (n) names.push(n);
    });
  }
  return names;
};

const escapeHtml = (str) =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const fmtLongDate = (d) => {
  if (!d) return 'N/A';
  const parsed = new Date(d);
  if (isNaN(parsed.getTime())) return String(d);
  return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
};

const loadImageAsDataUrl = (url) =>
  new Promise((resolve) => {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || img.width;
          canvas.height = img.naturalHeight || img.height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0);
          resolve({
            dataUrl: canvas.toDataURL('image/png'),
            width: canvas.width,
            height: canvas.height,
          });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    } catch {
      resolve(null);
    }
  });

const LOGO_PATH = '/images/Telitrip-Logo-White.png';

const BookingVoucher = ({ booking, onClose, embedded = false }) => {
  const voucherRef = useRef(null);
  const currencyCtx = useCurrency();
  const [hidePrice, setHidePrice] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  if (!booking) return null;

  const toPKR = (amount, currency = 'AED') => {
    if (!amount) return null;
    const cur = (currency || 'AED').toUpperCase();
    const rate = currencyCtx?.rates?.[cur] || (cur === 'AED' ? 75.39 : cur === 'EUR' ? 309.84 : cur === 'USD' ? 276.69 : 75.39);
    const comm = currencyCtx?.commissionPercentage || 0;
    const feePct = currencyCtx?.serviceChargePercentage ?? 1;
    const retail = amount * (1 + comm / 100);
    const base = retail * rate;
    const fee = (base * feePct) / 100;
    const totalPKR = cur === 'PKR'
      ? Math.round(amount)
      : Math.round(currencyCtx?.convert ? (currencyCtx.convert(amount, cur) || (base + fee)) : (base + fee));
    return { totalPKR };
  };

  // ===== DATA EXTRACTION (Strictly omit HCN; never expose wholesale net) =====
  const hb = booking.hotelBooking || {};
  const backup = booking.backup?.hotelbedsBookingData;
  const hbBooking = backup?.booking;
  const hbHotel = hbBooking?.hotel || {};
  const supplier = hb.supplier || hbHotel.supplier || hbBooking?.supplier;
  const invoiceCompany = hb.invoiceCompany || hbBooking?.invoiceCompany;

  // Generalized Booking Reference: always follow Hotelbeds/supplier voucher reference once available
  const supplierRef = hb.confirmationNumber || hbBooking?.reference || booking.transferBooking?.confirmationNumber || booking.activityBooking?.confirmationNumber || booking.hotelBooking?.hotelbedsReference || '';
  const telitripRef = supplierRef || booking.bookingReference || booking.bookingId || booking.clientReference || 'N/A';

  const incomingOffice = hb.incomingOffice || hbHotel.incomingOffice || hbBooking?.hotel?.incomingOffice || {};
  const incomingOfficeName = incomingOffice.name || supplier?.name || invoiceCompany?.company || 'HOTELBEDS DMCC';
  const incomingOfficeCode = incomingOffice.code || '';

  const bookingConfirmedDate = booking.confirmedAt || booking.bookedAt || booking.createdAt || null;

  const rooms = hb.rooms || hbHotel.rooms || hbBooking?.hotel?.rooms || [];
  const primaryGuest = booking.guestInfo?.primaryGuest || {};
  const additionalGuests = booking.guestInfo?.additionalGuests || [];
  const checkIn = hb.checkIn || booking.checkInDate || booking.checkIn;
  const checkOut = hb.checkOut || booking.checkOutDate || booking.checkOut;
  const computedNights = (checkIn && checkOut)
    ? Math.max(1, Math.ceil((new Date(checkOut) - new Date(checkIn)) / (1000 * 60 * 60 * 24)))
    : 1;
  const nights = hb.nights || computedNights;

  const categoryName = hb.categoryName || hbHotel.categoryName || '';
  const categoryCode = hb.categoryCode || hbHotel.categoryCode || '';
  const destinationName = hb.destinationName || hbHotel.destinationName || hb.hotelAddress?.city || '';
  const zoneName = hb.zoneName || hbHotel.zoneName || '';
  const hotelName = hb.hotelName || hbHotel.name || booking.hotelName || 'Hotel Reservation';
  const accommodationType = hb.accommodationType || hbHotel.accommodationType ||
    (categoryCode === '5EST' ? '5-Star Hotel' : categoryCode === '4EST' ? '4-Star Hotel' : categoryCode === '3EST' ? '3-Star Hotel' : 'Hotel');

  const isActivity =
    booking?.bookingType === 'activity' ||
    Boolean(
      booking?.activityBooking?.activityName ||
      booking?.activityBooking?.activities?.length
    );
  const actData = booking?.activityBooking || {};
  const actItem = actData.activities?.[0] || {};
  const activityName = actData.activityName || actItem.name || hotelName;
  const activityModalityName = actData.modalityName || actItem.modality?.name || 'Standard Option';
  const activityDestination = actData.destination || actItem.destination || destinationName || '';
  const activityFrom = actData.fromDate || actItem.dateFrom || checkIn;
  const activityTo = actData.toDate || actItem.dateTo || activityFrom;
  const activitySession =
    actData.sessionName ||
    actData.session?.name ||
    actItem.modality?.rates?.[0]?.rateDetails?.[0]?.sessions?.[0]?.name ||
    actItem.session?.name ||
    '';
  const activityLanguage =
    actData.languageName ||
    actData.language ||
    actItem.modality?.rates?.[0]?.rateDetails?.[0]?.languages?.[0]?.description ||
    actItem.language?.description ||
    '';
  const activityPaxes = Array.isArray(actData.paxes) && actData.paxes.length > 0
    ? actData.paxes
    : (Array.isArray(actItem.paxes) ? actItem.paxes : []);
  const activityAdults = activityPaxes.filter((p) => String(p.type || '').toUpperCase() === 'ADULT' || (!p.type && (Number(p.age) >= 18 || p.age == null))).length
    || booking.guestInfo?.totalGuests?.adults
    || 1;
  const activityChildrenList = activityPaxes.filter((p) => String(p.type || '').toUpperCase() === 'CHILD' || (p.age != null && Number(p.age) < 18));
  const activitySupplierName = actItem.supplier?.name || actData.supplier?.name || supplier?.name || incomingOfficeName;
  const activitySupplierVat = actItem.supplier?.vatNumber || actData.supplier?.vatNumber || supplier?.vatNumber || '';
  const activityRemarks = actItem.comments || actData.comments || actItem.remarks || actData.remarks || [];
  const activityRedeemInfo = actItem.redeemInfo?.description || actData.redeemInfo || '';

  const isTransfer =
    booking?.bookingType === 'transfer' ||
    Boolean(booking?.transferBooking?.transfers?.length);
  const transferData = booking?.transferBooking || {};
  const transferLegs = Array.isArray(transferData.transfers) ? transferData.transfers : [];

  const paidFacilities = (hb.paidFacilities || hb.facilities || [])
    .filter((f) => f && (f.fee !== false || f.indFee === true))
    .map((f) => f.description?.content || f.description || f.name || f.facilityName)
    .filter(Boolean);

  const hotelPhone = hb.hotelPhone || hbHotel.phones?.[0]?.phoneNumber || hbBooking?.hotel?.phones?.[0]?.phoneNumber || '';
  const fullAddress = deduplicateAddress([hb.hotelAddress?.street, hb.hotelAddress?.fullAddress, zoneName, destinationName]);

  // Retail price calculation (never wholesale net)
  const storedConversion = booking.currencyConversion || booking.payment?.currencyConversion || null;
  const rawTotal = parseFloat(booking.pricing?.totalAmount || booking.totalAmount || booking.payment?.paidAmount || 0);
  const rawCurrency = (
    storedConversion?.originalCurrency ||
    storedConversion?.fromCurrency ||
    booking.pricing?.currency ||
    hbBooking?.currency ||
    hb.currency ||
    'PKR'
  ).toUpperCase();

  let customerPKR = null;
  if (storedConversion?.totalPKR && storedConversion.totalPKR > 0) {
    customerPKR = Math.round(storedConversion.totalPKR);
  } else if (rawTotal > 0) {
    if (rawCurrency === 'PKR') {
      customerPKR = Math.round(rawTotal);
    } else {
      const conv = toPKR(rawTotal, rawCurrency);
      if (conv?.totalPKR) customerPKR = conv.totalPKR;
    }
  }

  const displayCustomerTotal = customerPKR
    ? `PKR ${customerPKR.toLocaleString()}`
    : (rawTotal > 0 ? `PKR ${Math.round(rawTotal).toLocaleString()}` : 'Prepaid in Full');

  const paymentMethodRaw = booking.payment?.method || booking.paymentMethod || 'HBLPay';
  const paymentMethodLabel = paymentMethodRaw === 'pay_on_site' || paymentMethodRaw === 'pay_later'
    ? 'Office Payment'
    : 'HBLPay / Card';

  // Aggregate excluded local/city taxes across rooms (deduplicated)
  const rawExcludedTaxes = [];
  rooms.forEach((rm) => {
    const rmTaxes = rm?.taxes?.taxes || (Array.isArray(rm?.taxes) ? rm.taxes : []);
    rmTaxes.forEach((t) => {
      if (t && t.included === false) rawExcludedTaxes.push(t);
    });
  });
  const seenTaxKeys = new Set();
  const excludedTaxes = rawExcludedTaxes.filter((t) => {
    const k = `${(t.subType || t.type || '').toUpperCase()}|${(t.currency || '').toUpperCase()}|${parseFloat(t.amount || 0).toFixed(2)}`;
    if (seenTaxKeys.has(k)) return false;
    seenTaxKeys.add(k);
    return true;
  });

  // Aggregate rate comments across rooms (clean HTML entities & tags for Web + PDF)
  const rateCommentsList = [...new Set(
    rooms.map((rm) => sanitizeRateComment(rm?.rateComments)).filter(Boolean)
  )];

  // Bracketed customer-facing cancellation policy (strictly omits raw supplier deadline & partial tiers)
  const allPolicies = rooms.flatMap((rm) => rm?.cancellationPolicies || []).filter((p) => p && p.from);
  const isNRF = rooms.some((rm) => rm?.rateClass === 'NRF') || booking.isFreeCancellation === false;
  const sortedCustomerPolicies = [...allPolicies].sort((a, b) => new Date(a.from) - new Date(b.from));
  const customerDeadline = booking.customerCancellationDeadline || (!isNRF && sortedCustomerPolicies[0]?.from) || null;
  const customerDeadlineMs = customerDeadline ? new Date(customerDeadline).getTime() : NaN;
  const isFreeCancelActive = !isNRF && booking.isFreeCancellation !== false && Number.isFinite(customerDeadlineMs) && Date.now() < customerDeadlineMs;

  // Mandatory Bedsonline legal text (prefers live persisted hotelBooking.supplier / invoiceCompany)
  const supplierName = hb.supplier?.name || hb.invoiceCompany?.company || supplier?.name || invoiceCompany?.company || hbBooking?.invoiceCompany?.company || 'HOTELBEDS DMCC';
  const supplierVAT = hb.supplier?.vatNumber || hb.invoiceCompany?.registrationNumber || supplier?.vatNumber || invoiceCompany?.registrationNumber || hbBooking?.invoiceCompany?.registrationNumber || '100035906500003';
  const supplierNotice = `Payable through ${supplierName}, acting as agent for the service operating company, details of which can be provided upon request. VAT: ${supplierVAT} Reference: ${supplierRef}`;

  const isConfirmed = booking.status === 'confirmed' || booking.status === 'completed' || booking.payment?.status === 'completed' || booking.paymentStatus === 'paid';
  const isCancelled = booking.status === 'cancelled';
  const statusLabel = isCancelled ? 'Cancelled' : isConfirmed ? 'Confirmed & Paid' : 'Reserved';
  const statusBadgeClass = isCancelled
    ? 'bg-red-500/20 text-red-100 border-red-300/30'
    : isConfirmed
      ? 'bg-emerald-500/20 text-emerald-100 border-emerald-300/30'
      : 'bg-amber-500/20 text-amber-100 border-amber-300/30';

  const guestFullName = `${primaryGuest.firstName || booking.user?.fullname?.firstname || ''} ${primaryGuest.lastName || booking.user?.fullname?.lastname || ''}`.trim() || 'Guest';
  const guestEmail = primaryGuest.email || booking.user?.email || '—';
  const guestPhone = primaryGuest.phone || booking.user?.phone || '';

  const logoSrc = typeof window !== 'undefined' && window.location?.origin
    ? `${window.location.origin}${LOGO_PATH}`
    : LOGO_PATH;

  // Vector A4 PDF Fallback (strictly omits HCN, masks wholesale net)
  const downloadVectorPdfFallback = async () => {
    const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    const logoAsset = await loadImageAsDataUrl(logoSrc);
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const margin = 14;
      const contentW = pageW - margin * 2;
      let y = 0;

      // Top Boarding-Pass Header Band (#0f172a -> #1d4ed8 visual block)
      doc.setFillColor(15, 23, 42);
      doc.rect(0, 0, pageW, 34, 'F');
      doc.setFillColor(29, 78, 216);
      doc.rect(0, 31, pageW, 3, 'F');

      if (logoAsset?.dataUrl && logoAsset.width && logoAsset.height) {
        const targetH = 12.5;
        const targetW = targetH * (logoAsset.width / logoAsset.height);
        doc.addImage(logoAsset.dataUrl, 'PNG', margin, 6.5, targetW, targetH);
      } else {
        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(20);
        doc.text('TELITRIP', margin, 15);
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(191, 219, 254);
      doc.text('OFFICIAL HOTEL & TRAVEL VOUCHER', margin, 23.5);

      // Booking Reference & Status on right
      doc.setFontSize(8);
      doc.setTextColor(191, 219, 254);
      doc.text('BOOKING REFERENCE', pageW - margin, 11, { align: 'right' });
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(255, 255, 255);
      doc.text(String(telitripRef), pageW - margin, 17, { align: 'right' });
      doc.setFontSize(8.5);
      doc.setTextColor(134, 239, 172);
      doc.text(statusLabel.toUpperCase(), pageW - margin, 23.5, { align: 'right' });

      y = 42;

      // Property & Stay Strip
      doc.setDrawColor(226, 232, 240);
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(margin, y, contentW, 28, 3, 3, 'FD');

      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      const hotelTitleLines = doc.splitTextToSize(hotelName, contentW - 10);
      doc.text(hotelTitleLines[0] || hotelName, margin + 5, y + 7.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      const addrLine = [categoryName || accommodationType, fullAddress, hotelPhone ? `Tel: ${hotelPhone}` : ''].filter(Boolean).join('  •  ');
      const addrSplit = doc.splitTextToSize(addrLine, contentW - 10);
      doc.text(addrSplit[0] || '', margin + 5, y + 13);

      // Check-in / Nights / Check-out row
      doc.setDrawColor(203, 213, 225);
      doc.line(margin + 5, y + 16.5, margin + contentW - 5, y + 16.5);

      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text('CHECK-IN', margin + 5, y + 21);
      doc.text('DURATION', margin + contentW / 2, y + 21, { align: 'center' });
      doc.text('CHECK-OUT', margin + contentW - 5, y + 21, { align: 'right' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(fmtLongDate(checkIn), margin + 5, y + 25.5);
      doc.setTextColor(29, 78, 216);
      doc.text(`${nights} Night${nights !== 1 ? 's' : ''}`, margin + contentW / 2, y + 25.5, { align: 'center' });
      doc.setTextColor(15, 23, 42);
      doc.text(fmtLongDate(checkOut), margin + contentW - 5, y + 25.5, { align: 'right' });

      y += 34;

      // Guest & Payment Summary Table
      const summaryRows = [
        ['Lead Guest', guestFullName, 'Contact Email', guestEmail],
        ['Phone', guestPhone || '—', 'Booking Date', bookingConfirmedDate ? fmtLongDate(bookingConfirmedDate) : '—'],
        ['Rooms Booked', `${rooms.length || 1} Room(s)`, 'Stay Status', statusLabel],
      ];
      if (!hidePrice) {
        summaryRows.push(['Total Retail Paid', displayCustomerTotal, 'Payment Method', `${paymentMethodLabel} (${isConfirmed ? 'Prepaid in Full' : 'Pending'})`]);
      }

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        theme: 'grid',
        styles: { fontSize: 8.5, cellPadding: 2.8, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
        columnStyles: {
          0: { fontStyle: 'bold', textColor: [100, 116, 139], fillColor: [248, 250, 252], cellWidth: 34 },
          1: { cellWidth: 57 },
          2: { fontStyle: 'bold', textColor: [100, 116, 139], fillColor: [248, 250, 252], cellWidth: 34 },
          3: { cellWidth: 57 },
        },
        body: summaryRows,
      });

      y = doc.lastAutoTable.finalY + 6;

      // Rooms & Pax Manifest Table (includes passenger names + child ages per HBX certification)
      if (rooms.length > 0) {
        const roomRows = rooms.map((rm, rIdx) => {
          const adults = rm.adults || 1;
          const children = rm.children || 0;
          const childAgesStr = Array.isArray(rm.childAges) && rm.childAges.length > 0
            ? ` (Ages: ${rm.childAges.map((a) => `${a}y`).join(', ')})`
            : '';
          const occupancyStr = `${adults} Adult${adults !== 1 ? 's' : ''}${children > 0 ? `, ${children} Child${children !== 1 ? 'ren' : ''}${childAgesStr}` : ''}`;
          const paxNames = getRoomPaxesText(rm, rIdx, primaryGuest, additionalGuests);
          const guestsCell = paxNames.length > 0 ? `${occupancyStr}\n${paxNames.join(', ')}` : occupancyStr;
          return [
            `Room ${rIdx + 1}: ${rm.roomName || rm.name || 'Standard Room'}`,
            rm.boardName || 'Room Only',
            guestsCell,
          ];
        });

        autoTable(doc, {
          startY: y,
          margin: { left: margin, right: margin },
          head: [['Room Type', 'Board Basis', 'Registered Guests & Occupancy']],
          body: roomRows,
          headStyles: { fillColor: [29, 78, 216], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
          styles: { fontSize: 8.5, cellPadding: 3, textColor: [15, 23, 42], lineColor: [226, 232, 240], lineWidth: 0.2 },
        });
        y = doc.lastAutoTable.finalY + 6;
      }

      // Reserve bottom space for mandatory Bedsonline legal footer so it never overlaps content
      const FOOTER_H = 26;
      const maxContentY = pageH - FOOTER_H;

      // Notices, Taxes, Facilities, Remarks, Contacts helper
      const writeSection = (title, bodyLines, bg = [248, 250, 252], border = [226, 232, 240], titleColor = [15, 23, 42]) => {
        if (!bodyLines || bodyLines.length === 0) return;
        const wrapped = bodyLines.flatMap((line) => doc.splitTextToSize(String(line), contentW - 10));
        const boxH = 9 + wrapped.length * 4.2;
        if (y + boxH > maxContentY) {
          doc.addPage();
          y = 16;
        }
        doc.setFillColor(...bg);
        doc.setDrawColor(...border);
        doc.roundedRect(margin, y, contentW, boxH, 2.5, 2.5, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(...titleColor);
        doc.text(title, margin + 5, y + 5.5);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(51, 65, 85);
        wrapped.forEach((ln, idx) => {
          doc.text(ln, margin + 5, y + 10.5 + idx * 4.2);
        });
        y += boxH + 4;
      };

      // Bracketed Cancellation Policy (PKT date + time; zero partial tiers)
      if (isFreeCancelActive && customerDeadline) {
        writeSection(
          'Cancellation Policy',
          [`Free cancellation until ${formatFullDateTime(customerDeadline)}. Non-refundable thereafter (100% penalty applies after this deadline).`],
          [240, 253, 244],
          [187, 247, 208],
          [22, 101, 52]
        );
      } else {
        writeSection(
          'Cancellation Policy',
          ['Non-Refundable Booking: Cancellations, modifications, or no-shows incur a 100% charge.'],
          [254, 242, 242],
          [254, 202, 202],
          [153, 27, 27]
        );
      }

      // Excluded Local / City Taxes
      if (excludedTaxes.length > 0) {
        const taxLines = excludedTaxes.map((t) => {
          const amt = parseFloat(t.amount || 0);
          const cur = (t.currency || 'AED').toUpperCase();
          const pkrConv = cur === 'PKR' ? amt : (toPKR(amt, cur)?.totalPKR || amt);
          return `• ${t.subType || t.type || 'City Tax / Resort Fee'}: ${cur} ${amt.toFixed(2)} (approx. PKR ${Math.round(pkrConv).toLocaleString()}) — payable at hotel`;
        });
        writeSection('Local Taxes & Fees (Payable Directly at Hotel)', taxLines, [255, 247, 237], [254, 215, 170], [154, 52, 18]);
      } else if (booking.bookingType === 'hotel') {
        writeSection(
          'City Taxes & Property Charges Notice',
          ['Prepaid accommodation charges are covered. Any local municipal taxes, city/tourism levies, security deposits, or optional resort fees are payable directly at the property upon check-in/check-out.'],
          [248, 250, 252],
          [226, 232, 240],
          [15, 23, 42]
        );
      }

      // Paid Facilities
      if (paidFacilities.length > 0) {
        writeSection(
          'Facilities with Additional Charges (Payable at Property)',
          [paidFacilities.join('  •  ')],
          [254, 242, 242],
          [254, 202, 202],
          [153, 27, 27]
        );
      }

      // Rate Comments
      if (rateCommentsList.length > 0) {
        writeSection('Important Hotel Remarks', rateCommentsList, [239, 246, 255], [191, 219, 254], [30, 64, 175]);
      }

      // Concierge & Emergency Contacts
      writeSection(
        'Check-In Instructions & 24/7 Support',
        [
          'Present this voucher with a valid government photo ID / passport upon check-in.',
          `Incoming Office: ${incomingOfficeName}${incomingOfficeCode ? ` (${incomingOfficeCode})` : ''}`,
          '24/7 Emergency Support: Telitrip +92 300 0347881 (customer@telitrip.com)  |  Hotelbeds Worldwide +34 971 000 555',
        ],
        [239, 246, 255],
        [191, 219, 254],
        [30, 58, 138]
      );

      // Mandatory Bedsonline Legal Footer cleanly anchored below content (paginates if close to bottom)
      if (y > maxContentY) {
        doc.addPage();
      }
      const legalLines = doc.splitTextToSize(supplierNotice, contentW);
      const legalY = pageH - Math.max(18, 9 + legalLines.length * 3.6);
      doc.setDrawColor(203, 213, 225);
      doc.line(margin, legalY - 3, pageW - margin, legalY - 3);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      legalLines.forEach((ln, idx) => {
        doc.text(ln, margin, legalY + idx * 3.6);
      });
      doc.setTextColor(148, 163, 184);
      doc.text(`Telitrip Concierge  •  www.telitrip.com  •  Generated ${formatFullDateTime(new Date())}`, pageW / 2, pageH - 5.5, { align: 'center' });

    const safeFileRef = String(telitripRef).replace(/[^a-zA-Z0-9_-]/g, '_');
    doc.save(`Telitrip-Voucher-${safeFileRef}.pdf`);
  };

  // 1-Click Pixel-Exact A4 PDF Download matching the browser voucher (with vector fallback)
  const handleDownloadPdf = async () => {
    try {
      setDownloadingPdf(true);
      const targetNode = voucherRef.current?.firstElementChild || voucherRef.current;
      if (!targetNode) {
        await downloadVectorPdfFallback();
        return;
      }

      if (document.fonts?.ready) {
        try {
          await document.fonts.ready;
        } catch {
          // Proceed even if fonts readiness rejects
        }
      }

      const imgs = Array.from(targetNode.querySelectorAll('img'));
      await Promise.all(
        imgs.map(
          (img) =>
            img.complete
              ? Promise.resolve()
              : new Promise((resolve) => {
                  img.addEventListener('load', resolve, { once: true });
                  img.addEventListener('error', resolve, { once: true });
                })
        )
      );

      const [{ toCanvas }, { default: jsPDF }] = await Promise.all([
        import('html-to-image'),
        import('jspdf'),
      ]);
      const canvas = await toCanvas(targetNode, {
        pixelRatio: 2.5,
        backgroundColor: '#ffffff',
        cacheBust: true,
        filter: (node) => !(node instanceof HTMLElement && node.classList?.contains('no-print')),
      });

      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const margin = 10;
      const contentW = pageW - margin * 2;
      const contentH = pageH - margin * 2;
      const imgHeightMm = (canvas.height * contentW) / canvas.width;

      if (imgHeightMm <= contentH * 1.08) {
        // Single-page smart fit to prevent an orphan trailing slice
        const scale = Math.min(1, contentH / imgHeightMm);
        const drawW = contentW * scale;
        const drawH = imgHeightMm * scale;
        const offsetX = (pageW - drawW) / 2;
        doc.addImage(canvas.toDataURL('image/png'), 'PNG', offsetX, margin, drawW, drawH);
      } else {
        // Multi-page vertical slicing across A4 pages
        const sliceHeightPx = Math.floor((contentH / contentW) * canvas.width);
        let offsetY = 0;
        let pageIdx = 0;
        while (offsetY < canvas.height) {
          const currentSliceH = Math.min(sliceHeightPx, canvas.height - offsetY);
          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = canvas.width;
          sliceCanvas.height = currentSliceH;
          const ctx = sliceCanvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          ctx.drawImage(
            canvas,
            0,
            offsetY,
            canvas.width,
            currentSliceH,
            0,
            0,
            sliceCanvas.width,
            currentSliceH
          );
          if (pageIdx > 0) doc.addPage();
          const sliceHeightMm = (currentSliceH * contentW) / canvas.width;
          doc.addImage(sliceCanvas.toDataURL('image/png'), 'PNG', margin, margin, contentW, sliceHeightMm);
          offsetY += currentSliceH;
          pageIdx += 1;
        }
      }

      const safeFileRef = String(telitripRef).replace(/[^a-zA-Z0-9_-]/g, '_');
      doc.save(`Telitrip-Voucher-${safeFileRef}.pdf`);
    } catch (err) {
      console.warn('Pixel-exact voucher PDF capture failed, using vector fallback:', err);
      try {
        await downloadVectorPdfFallback();
      } catch (fallbackErr) {
        console.error('Fallback voucher PDF generation failed:', fallbackErr);
      }
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handlePrint = () => {
    if (!voucherRef.current) return;
    const printContent = DOMPurify.sanitize(voucherRef.current.innerHTML);
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    printWindow.opener = null;
    const safeTitle = escapeHtml(telitripRef);
    printWindow.document.write(`
      <html>
        <head>
          <title>Telitrip Voucher - ${safeTitle}</title>
          <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
          <script src="https://cdn.tailwindcss.com"></script>
          <style>
            @page { size: A4; margin: 10mm; }
            body { font-family: 'Inter', sans-serif; background: #fff; color: #0f172a; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .no-print { display: none !important; }
          </style>
        </head>
        <body><div class="max-w-3xl mx-auto p-2">${printContent}</div></body>
      </html>
    `);
    printWindow.document.close();
    setTimeout(() => printWindow.print(), 350);
  };

  const voucherDocument = (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
      {/* Top Boarding-Pass Editorial Header */}
      <div className="bg-gradient-to-r from-[#0f172a] via-[#172554] to-[#1d4ed8] text-white px-6 py-6 sm:px-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <img
              src={logoSrc}
              alt="Telitrip"
              className="h-9 sm:h-10 w-auto object-contain block"
            />
            <span className="text-[10px] uppercase tracking-[0.18em] text-blue-200 font-semibold block mt-1.5">
              Official Travel Voucher
            </span>
          </div>

          <div className="sm:text-right">
            <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-blue-200 block">
              Booking Reference
            </span>
            <p className="text-xl sm:text-2xl font-black font-mono tracking-tight text-white mt-0.5">
              {telitripRef}
            </p>
            <span className={`inline-flex items-center gap-1.5 mt-1.5 px-3 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${statusBadgeClass}`}>
              <CheckCircle className="w-3 h-3" />
              {statusLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Perforated Boarding-Pass Divider */}
      <div className="relative h-4 bg-slate-50 border-b border-dashed border-slate-300 flex items-center justify-between">
        <div className="w-4 h-4 -ml-2 rounded-full bg-gray-100 border border-slate-200" />
        <div className="w-4 h-4 -mr-2 rounded-full bg-gray-100 border border-slate-200" />
      </div>

      <div className="p-6 sm:p-8 space-y-5 bg-white">
        {/* Direct Integration Activity Ticket Voucher */}
        {Array.isArray(booking?.activityBooking?.vouchers) && booking.activityBooking.vouchers.length > 0 ? (
          <div className="bg-blue-50/50 border border-blue-200 rounded-xl p-6 text-center space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-100 text-blue-800 text-xs font-bold">
              Official Supplier Ticket / PDF Voucher
            </div>
            <h3 className="text-lg font-bold text-slate-900">
              {booking.activityBooking?.activities?.[0]?.name || hotelName}
            </h3>
            <p className="text-xs text-slate-600">
              Please download and present the official supplier voucher(s) below at the venue.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              {booking.activityBooking.vouchers.map((v, idx) => (
                <a
                  key={idx}
                  href={v.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors"
                >
                  Open Official PDF Voucher {booking.activityBooking.vouchers.length > 1 ? `#${idx + 1}` : ''}
                </a>
              ))}
            </div>
          </div>
        ) : isActivity ? (
          <>
            {/* Dedicated Non-Direct Activity Voucher (Hotelbeds Checklist 4.1–4.11 & Test 1 / Test 2) */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200">
                    Activity &amp; Experience Voucher
                  </span>
                  <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight mt-1.5">
                    {activityName}
                  </h2>
                  <p className="text-xs font-semibold text-slate-600 mt-0.5">
                    Modality: {activityModalityName}
                    {activityDestination ? ` · ${activityDestination}` : ''}
                  </p>
                </div>
                {bookingConfirmedDate && (
                  <div className="text-left sm:text-right text-[11px] text-slate-500">
                    <span className="uppercase font-bold text-[10px] text-slate-400 block">Confirmed On</span>
                    <span className="font-semibold text-slate-700">{fmtLongDate(bookingConfirmedDate)}</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-white border border-slate-200 rounded-xl p-3.5 text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Service From</span>
                  <span className="font-bold text-slate-900 mt-0.5 block">{fmtLongDate(activityFrom)}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Service To</span>
                  <span className="font-bold text-slate-900 mt-0.5 block">{fmtLongDate(activityTo)}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Lead Traveler</span>
                  <span className="font-bold text-slate-900 mt-0.5 block">{guestFullName}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Participants</span>
                  <span className="font-bold text-slate-900 mt-0.5 block">
                    {activityAdults} Adult{activityAdults !== 1 ? 's' : ''}
                    {activityChildrenList.length > 0
                      ? `, ${activityChildrenList.length} Child${activityChildrenList.length !== 1 ? 'ren' : ''} (ages: ${activityChildrenList.map((c) => c.age ?? 'N/A').join(', ')})`
                      : ''}
                  </span>
                </div>
              </div>

              {(activitySession || activityLanguage) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-purple-50/60 border border-purple-200 rounded-xl p-3.5 text-xs">
                  {activitySession && (
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-purple-600 block">Selected Session / Time</span>
                      <span className="font-bold text-slate-900 mt-0.5 block">{activitySession}</span>
                    </div>
                  )}
                  {activityLanguage && (
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-purple-600 block">Guide / Experience Language</span>
                      <span className="font-bold text-slate-900 mt-0.5 block">{activityLanguage}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {(activityRedeemInfo || (Array.isArray(activityRemarks) && activityRemarks.length > 0) || typeof activityRemarks === 'string') && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-2 text-xs text-amber-950">
                <p className="font-bold uppercase tracking-wider text-[10px] text-amber-800">
                  Redeem Information &amp; Contract Remarks
                </p>
                {activityRedeemInfo && <p className="leading-relaxed whitespace-pre-line">{activityRedeemInfo}</p>}
                {typeof activityRemarks === 'string' && activityRemarks.trim() && (
                  <p className="leading-relaxed whitespace-pre-line">{activityRemarks}</p>
                )}
                {Array.isArray(activityRemarks) && activityRemarks.map((rm, idx) => (
                  <p key={idx} className="leading-relaxed whitespace-pre-line">
                    {typeof rm === 'string' ? rm : (rm?.text || rm?.description || '')}
                  </p>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-700 space-y-1">
              <p className="font-bold uppercase tracking-wider text-[10px] text-slate-500">Supplier &amp; Payment Notice</p>
              <p>
                <strong>Supplier:</strong> {activitySupplierName}
                {activitySupplierVat ? ` · VAT: ${activitySupplierVat}` : ''}
              </p>
              <p>
                <strong>Reference:</strong> {telitripRef} · <strong>Total Paid:</strong> {displayCustomerTotal} ({paymentMethodLabel})
              </p>
              <p className="text-[11px] text-slate-600 pt-1">
                Bookable and payable through Hotelbeds. Present this voucher along with a valid photo ID / passport at the meeting point.
              </p>
            </div>
          </>
        ) : isTransfer ? (
          <>
            {/* Dedicated Official Transfer Voucher (Hotelbeds Checklist 4.1–4.12) */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                    Official Transfer Voucher
                  </span>
                  <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight mt-1.5">
                    {transferLegs[0]?.vehicle?.name || transferLegs[0]?.vehicle || 'Transfer Service'}
                    {transferLegs.length > 1 ? ' (Round Trip)' : ''}
                  </h2>
                  <p className="text-xs font-semibold text-slate-600 mt-0.5">
                    {[
                      transferLegs[0]?.transferType,
                      transferLegs[0]?.category?.name || transferLegs[0]?.category || 'Standard',
                    ].filter(Boolean).join(' · ')}
                  </p>
                </div>
                {bookingConfirmedDate && (
                  <div className="text-left sm:text-right text-[11px] text-slate-500">
                    <span className="uppercase font-bold text-[10px] text-slate-400 block">Confirmed On</span>
                    <span className="font-semibold text-slate-700">{fmtLongDate(bookingConfirmedDate)}</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white border border-slate-200 rounded-xl p-3.5 text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Lead Passenger</span>
                  <span className="font-bold text-slate-900 mt-0.5 block">{guestFullName}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Contact</span>
                  <span className="font-semibold text-slate-800 mt-0.5 block">{guestEmail}{guestPhone ? ` · ${guestPhone}` : ''}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Passengers</span>
                  <span className="font-bold text-slate-900 mt-0.5 block">
                    {booking.guestInfo?.totalGuests?.adults || 1} Adult{(booking.guestInfo?.totalGuests?.adults || 1) !== 1 ? 's' : ''}
                    {(booking.guestInfo?.totalGuests?.children || 0) > 0 ? `, ${booking.guestInfo.totalGuests.children} Child${booking.guestInfo.totalGuests.children !== 1 ? 'ren' : ''}` : ''}
                    {(booking.guestInfo?.totalGuests?.infants || 0) > 0 ? `, ${booking.guestInfo.totalGuests.infants} Infant${booking.guestInfo.totalGuests.infants !== 1 ? 's' : ''}` : ''}
                  </span>
                </div>
              </div>

              {/* Each Transfer Leg */}
              <div className="space-y-3">
                {transferLegs.map((tr, ti) => {
                  const pi = tr.pickupInformation || {};
                  const pickup = pi.pickup || {};
                  const checkPickup = pickup.checkPickup || tr.checkPickup || {};
                  const mustCheck = Boolean(tr.mustCheckPickupTime || checkPickup.mustCheckPickupTime || checkPickup.url);
                  const fromLabel = pi.from?.description || tr.pickupLocation?.description || pi.from?.code || tr.pickupLocation?.code || 'Origin';
                  const toLabel = pi.to?.description || tr.dropoffLocation?.description || pi.to?.code || tr.dropoffLocation?.code || 'Destination';
                  const serviceDate = pi.date || tr.pickupDate;
                  const serviceTime = pi.time || tr.pickupTime;
                  const pickupDesc = pickup.description || tr.pickupDescription || '';
                  const detailsArr = tr.content?.transferDetailInfo || tr.transferDetails || [];
                  const remarksArr = tr.content?.transferRemarks || tr.remarks || [];
                  const vehiclesNum = Number(tr.vehiclesNumber) || 1;
                  const extrasArr = Array.isArray(tr.extras) ? tr.extras : [];
                  const opSupplierName = tr.supplierName || '';
                  const opSupplierPhone = tr.supplierPhoneNumber || '';
                  const opSupplierEmergency = tr.supplierEmergencyNumber || '';
                  const opHbxEmergency = tr.hbxEmergencyNumber || '';
                  const emergency = opSupplierEmergency || tr.sourceMarketEmergencyNumber || '+34 971 000 555';
                  const waitTimeText = tr.waitTime || '';
                  const prodInstHtml = tr.productInstructionsHtml || '';
                  const prodInstText = tr.productInstructions || '';
                  const driverMsgHtml = tr.driverContactMessage || '';
                  const dataProtHtml = tr.dataProtectionNoticeHtml || '';

                  return (
                    <div key={ti} className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                        <span className="font-bold text-slate-900">
                          Leg {ti + 1}: {tr.vehicle?.name || tr.vehicle || 'Transfer Vehicle'} ({tr.category?.name || tr.category || 'Standard'})
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {vehiclesNum > 1 && (
                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                              {vehiclesNum}× Vehicles
                            </span>
                          )}
                          <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                            {tr.direction || (ti === 0 ? 'OUTBOUND' : 'RETURN')}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">From</span>
                          <span className="font-bold text-slate-900 mt-0.5 block">{fromLabel}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">To</span>
                          <span className="font-bold text-slate-900 mt-0.5 block">{toLabel}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Service Date</span>
                          <span className="font-bold text-slate-900 mt-0.5 block">{fmtLongDate(serviceDate)}</span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Pickup Time</span>
                          <span className="font-bold text-blue-700 mt-0.5 block">{serviceTime || 'Confirm on checkpickup.com'}</span>
                        </div>
                      </div>

                      {extrasArr.length > 0 && (
                        <div className="rounded-lg bg-indigo-50/60 border border-indigo-200 p-3 space-y-1 text-indigo-950">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 block">Booked Optional Extras</span>
                          <div className="flex flex-wrap gap-2">
                            {extrasArr.map((ex, ei) => (
                              <span key={ei} className="inline-flex items-center px-2 py-0.5 rounded bg-white border border-indigo-200 text-[11px] font-semibold">
                                {ex.type || ex.name || ex.code} × {ex.unit || 1}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {(pickup.address || prodInstHtml || prodInstText || pickupDesc) && (
                        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-1.5 text-slate-700">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">Pickup &amp; Operational Instructions</span>
                          {pickup.address && (
                            <p className="font-semibold text-slate-900">{[pickup.address, pickup.town, pickup.zip].filter(Boolean).join(', ')}</p>
                          )}
                          {prodInstHtml ? (
                            <div
                              className="leading-relaxed text-[11px] prose-sm max-w-none"
                              dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(prodInstHtml) }}
                            />
                          ) : prodInstText ? (
                            <p className="leading-relaxed whitespace-pre-line">{prodInstText}</p>
                          ) : pickupDesc ? (
                            <p className="leading-relaxed whitespace-pre-line">{pickupDesc}</p>
                          ) : null}
                        </div>
                      )}

                      {waitTimeText && (
                        <div className="rounded-lg bg-blue-50/60 border border-blue-200 p-3 text-blue-950 space-y-0.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-blue-700 block">Waiting Time &amp; Delay Policy</span>
                          <p className="leading-relaxed">{waitTimeText}</p>
                        </div>
                      )}

                      {driverMsgHtml && (
                        <div className="rounded-lg bg-emerald-50/60 border border-emerald-200 p-3 text-emerald-950 space-y-0.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">How to Contact / Locate Your Driver</span>
                          <div
                            className="leading-relaxed text-[11px] [&_a]:underline [&_a]:font-semibold"
                            dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(driverMsgHtml) }}
                          />
                        </div>
                      )}

                      {mustCheck && (
                        <div className="rounded-lg bg-amber-50 border border-amber-300 p-3 text-amber-950 space-y-0.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Mandatory Pick-Up Time Confirmation</p>
                          <p className="leading-relaxed">
                            Please confirm your exact pick-up time at{' '}
                            <strong>{checkPickup.url || 'https://www.checkpickup.com'}</strong> at least{' '}
                            <strong>{checkPickup.hoursBeforeConsultingPickupTime ?? 24} hours</strong> before departure (Reference: <strong>{telitripRef}</strong>).
                          </p>
                        </div>
                      )}

                      {Array.isArray(detailsArr) && detailsArr.length > 0 && (
                        <div className="space-y-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">Transfer Details &amp; Waiting Times</span>
                          <ul className="list-disc pl-4 space-y-0.5 text-slate-600">
                            {detailsArr.map((info, ii) => (
                              <li key={ii}>
                                {info.name ? <strong className="text-slate-800">{info.name}: </strong> : null}
                                {info.description || (info.code ? `${info.type || 'FLIGHT'} ${info.code}` : '')}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {Array.isArray(remarksArr) && remarksArr.length > 0 && (
                        <div className="space-y-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">Service Remarks</span>
                          {remarksArr.map((rm, ri) => (
                            <p key={ri} className="text-[11px] text-slate-600 leading-relaxed">
                              {typeof rm === 'string' ? rm : (rm?.description || rm?.text || '')}
                            </p>
                          ))}
                        </div>
                      )}

                      <div className="text-[11px] text-slate-600 pt-2 border-t border-slate-100 space-y-0.5">
                        {opSupplierName && (
                          <div>Operating Supplier: <strong className="text-slate-900">{opSupplierName}</strong></div>
                        )}
                        {opSupplierPhone && (
                          <div>Supplier Phone: <strong className="text-slate-800">{opSupplierPhone}</strong></div>
                        )}
                        <div>
                          Emergency Hotline: <strong className="text-slate-800">{emergency}</strong>
                          {opHbxEmergency ? <> · HBX Emergency: <strong className="text-slate-800">{opHbxEmergency}</strong></> : null}
                          {' '}· Telitrip: <strong className="text-slate-800">+92 300 0347881</strong>
                        </div>
                      </div>

                      {dataProtHtml && (
                        <div
                          className="text-[10px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-2.5 leading-relaxed [&_a]:underline"
                          dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(dataProtHtml) }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-700 space-y-1">
              <p className="font-bold uppercase tracking-wider text-[10px] text-slate-500">Supplier &amp; Payment Notice</p>
              <p>
                <strong>Supplier:</strong> {incomingOfficeName}
                {supplier?.vatNumber ? ` · VAT: ${supplier.vatNumber}` : ''}
              </p>
              <p>
                <strong>Reference:</strong> {telitripRef} · <strong>Total Paid:</strong> {displayCustomerTotal} ({paymentMethodLabel})
              </p>
              <p className="text-[11px] text-slate-600 pt-1">
                Bookable and payable through Hotelbeds. Present this voucher along with a valid photo ID / passport to your driver.
              </p>
            </div>
          </>
        ) : (
          <>
            {/* Property Hero & Boarding-Pass Date Strip */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 mb-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                      {categoryName || accommodationType}
                    </span>
                    {destinationName && (
                      <span className="text-xs font-medium text-slate-500">{destinationName}</span>
                    )}
                  </div>
                  <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight mt-1.5">
                    {hotelName}
                  </h2>
                  {fullAddress && (
                    <p className="text-xs text-slate-600 mt-0.5">{fullAddress}</p>
                  )}
                  {hotelPhone && (
                    <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
                      <Phone className="w-3 h-3 text-slate-400" /> {hotelPhone}
                    </p>
                  )}
                </div>
              </div>

              {/* Check-in -> Nights -> Check-out Strip */}
              <div className="grid grid-cols-3 items-center bg-white border border-slate-200 rounded-xl p-3.5 gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Check-In</span>
                  <span className="text-xs sm:text-sm font-bold text-slate-900 mt-0.5 block">{fmtLongDate(checkIn)}</span>
                </div>
                <div className="text-center flex flex-col items-center">
                  <span className="px-3 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-extrabold">
                    {nights} Night{nights !== 1 ? 's' : ''}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Check-Out</span>
                  <span className="text-xs sm:text-sm font-bold text-slate-900 mt-0.5 block">{fmtLongDate(checkOut)}</span>
                </div>
              </div>
            </div>

            {/* Guest & Retail Payment Summary */}
            <div className={`grid grid-cols-1 ${hidePrice ? '' : 'md:grid-cols-2'} gap-4`}>
              {/* Lead Guest */}
              <div className="rounded-xl border border-slate-200 p-4 bg-white">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-blue-600" />
                  Guest Information
                </h3>
                <dl className="space-y-2 text-xs">
                  <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                    <dt className="text-slate-500">Lead Guest</dt>
                    <dd className="font-bold text-slate-900 text-right">{guestFullName}</dd>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                    <dt className="text-slate-500">Email</dt>
                    <dd className="font-semibold text-slate-900 text-right break-all">{guestEmail}</dd>
                  </div>
                  {guestPhone && (
                    <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                      <dt className="text-slate-500">Phone</dt>
                      <dd className="font-semibold text-slate-900 text-right">{guestPhone}</dd>
                    </div>
                  )}
                  {bookingConfirmedDate && (
                    <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                      <dt className="text-slate-500">Booking Date</dt>
                      <dd className="font-semibold text-slate-900 text-right">{fmtLongDate(bookingConfirmedDate)}</dd>
                    </div>
                  )}
                  {additionalGuests.length > 0 && (
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">Additional Guests</dt>
                      <dd className="font-semibold text-slate-900 text-right">{additionalGuests.length} Guest(s)</dd>
                    </div>
                  )}
                </dl>
              </div>

              {/* Retail Payment Summary */}
              {!hidePrice && (
                <div className="rounded-xl border border-slate-200 p-4 bg-white">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
                    <BadgeCheck className="w-3.5 h-3.5 text-emerald-600" />
                    Payment Summary
                  </h3>
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                      <dt className="text-slate-500">Total Amount Paid</dt>
                      <dd className="text-base font-black text-slate-900 text-right tabular-nums">{displayCustomerTotal}</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-slate-100 pb-1.5">
                      <dt className="text-slate-500">Payment Status</dt>
                      <dd className="font-bold text-emerald-700 text-right">
                        {isConfirmed ? 'Prepaid in Full' : 'Payment Pending'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">Payment Method</dt>
                      <dd className="font-semibold text-slate-800 text-right">{paymentMethodLabel}</dd>
                    </div>
                  </dl>
                </div>
              )}
            </div>

            {/* Room & Occupancy Manifest */}
            <div className="rounded-xl border border-slate-200 p-4 bg-white">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
                <BedDouble className="w-3.5 h-3.5 text-blue-600" />
                Room & Occupancy Details ({rooms.length || 1} Room{rooms.length !== 1 ? 's' : ''})
              </h3>
              <div className="space-y-3">
                {rooms.map((room, idx) => {
                  const adults = room.adults || 1;
                  const children = room.children || 0;
                  const childAges = Array.isArray(room.childAges) ? room.childAges : [];
                  const boardName = room.boardName || 'Room Only';
                  const roomName = room.roomName || room.name || `Room ${idx + 1}`;
                  const paxNames = getRoomPaxesText(room, idx, primaryGuest, additionalGuests);
                  const cleanComment = sanitizeRateComment(room.rateComments);
                  return (
                    <div key={idx} className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-slate-900">
                            {rooms.length > 1 ? `Room ${idx + 1}: ` : ''}{roomName}
                          </h4>
                          <p className="text-xs text-slate-600 mt-0.5">{boardName}</p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <span className="px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-[11px] font-semibold">
                            {adults} Adult{adults !== 1 ? 's' : ''}
                          </span>
                          {children > 0 && (
                            <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                              {children} Child{children !== 1 ? 'ren' : ''}
                              {childAges.length > 0 ? ` (Age${childAges.length > 1 ? 's' : ''}: ${childAges.join(', ')} yrs)` : ''}
                            </span>
                          )}
                        </div>
                      </div>
                      {paxNames.length > 0 && (
                        <div className="text-[11px] text-slate-700 bg-white border border-slate-200/80 rounded-lg px-2.5 py-1.5">
                          <span className="font-bold text-slate-500 uppercase text-[10px] mr-1.5">Guests:</span>
                          {paxNames.join(', ')}
                        </div>
                      )}
                      {cleanComment && (
                        <div className="p-2.5 bg-blue-50/70 border-l-3 border-blue-500 rounded-r-lg text-[11px] text-slate-700 leading-relaxed whitespace-pre-line">
                          <strong className="text-blue-900">Remarks:</strong> {cleanComment}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Cancellation Policy & Excluded Local Taxes / Paid Facilities */}
            <div className="space-y-3">
              {isFreeCancelActive && customerDeadline ? (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-950 space-y-1">
                  <strong className="block text-emerald-900">Cancellation Policy</strong>
                  <p className="text-[11px]">
                    Free cancellation until <strong>{formatFullDateTime(customerDeadline)}</strong>. Non-refundable thereafter (100% penalty applies after this deadline).
                  </p>
                </div>
              ) : (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-xs text-red-900 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block">Cancellation Policy: Non-Refundable</strong>
                    <span className="text-[11px] text-red-800">This reservation cannot be cancelled or modified without a 100% penalty.</span>
                  </div>
                </div>
              )}

              {excludedTaxes.length > 0 ? (
                <div className="rounded-xl bg-orange-50 border border-orange-200 p-3.5 text-xs text-orange-950 space-y-1.5">
                  <div className="flex items-center gap-2 font-bold text-orange-900">
                    <AlertCircle className="w-4 h-4 text-orange-600 shrink-0" />
                    <span>Local Taxes & Destination Fees (Payable at Hotel)</span>
                  </div>
                  <p className="text-[11px] text-orange-800">
                    Not included in your online pre-payment; payable directly at reception:
                  </p>
                  <ul className="space-y-1">
                    {excludedTaxes.map((t, tIdx) => {
                      const amt = parseFloat(t.amount || 0);
                      const cur = (t.currency || 'AED').toUpperCase();
                      const convPkr = cur === 'PKR' ? amt : (toPKR(amt, cur)?.totalPKR || amt);
                      return (
                        <li key={tIdx} className="flex justify-between text-[11px] font-semibold">
                          <span>{t.subType || t.type || 'City Tax / Tourist Fee'}</span>
                          <span>
                            {cur !== 'PKR' ? `${cur} ${amt.toFixed(2)} (approx. PKR ${Math.round(convPkr).toLocaleString()})` : `PKR ${Math.round(convPkr).toLocaleString()}`}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : booking.bookingType === 'hotel' && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700">
                  <strong className="text-slate-900 block mb-0.5">City Taxes & Property Charges Notice</strong>
                  <p className="text-[11px] leading-relaxed">
                    Your voucher covers prepaid room charges. Local municipal taxes, city/tourism levies, security deposits, or optional resort fees remain payable directly at the hotel upon check-in/check-out.
                  </p>
                </div>
              )}

              {paidFacilities.length > 0 ? (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-950">
                  <strong className="text-amber-900 block mb-1">Facilities with Additional Charges (Payable at Property)</strong>
                  <div className="flex flex-wrap gap-1.5">
                    {paidFacilities.map((label, fIdx) => (
                      <span key={fIdx} className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-semibold">
                        {label}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3 flex items-center gap-2 text-[11px] text-emerald-900 font-medium">
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Included amenities are covered in your rate; optional on-site hotel services may incur charges.</span>
                </div>
              )}
            </div>

            {/* Concierge Note + Emergency Support */}
            <div className="rounded-xl bg-blue-50/60 border border-blue-200 p-4 space-y-2.5">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-blue-900 flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-blue-600" />
                Check-In Assistance & 24/7 Emergency Support
              </h3>
              <p className="text-[11px] text-blue-900/90 leading-relaxed">
                Present this voucher along with a valid photo ID/passport at reception. Your personal Hotel Confirmation Number (HCN) for fast-track check-in is shared separately via email by our concierge team.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="bg-white border border-blue-100 rounded-lg p-2.5">
                  <span className="text-[10px] uppercase font-bold text-blue-600 block">Incoming Operating Agent</span>
                  <span className="font-semibold text-slate-900">
                    {incomingOfficeName}{incomingOfficeCode ? ` (${incomingOfficeCode})` : ''}
                  </span>
                </div>
                <div className="bg-white border border-blue-100 rounded-lg p-2.5">
                  <span className="text-[10px] uppercase font-bold text-blue-600 block">24/7 Emergency Hotlines</span>
                  <span className="font-semibold text-slate-900 block">Telitrip: +92 300 0347881</span>
                  <span className="text-[10px] text-slate-600">Hotelbeds Assistance: +34 971 000 555</span>
                </div>
              </div>
            </div>

          </>
        )}

        {/* Mandatory Bedsonline Legal Footer */}
        <div className="pt-4 border-t border-slate-200 space-y-2">
          <div className="flex items-start gap-2 text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <span>{supplierNotice}</span>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-between text-[10px] text-slate-400 pt-1 gap-1">
            <span>Telitrip Concierge · customer@telitrip.com · www.telitrip.com</span>
            <span>Issued {fmtLongDate(new Date())}</span>
          </div>
        </div>
      </div>
    </div>
  );

  const actionToolbar = (
    <div className="flex flex-wrap items-center justify-between gap-2 no-print">
      <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-full select-none hover:bg-slate-100 transition-colors">
        <input
          type="checkbox"
          checked={hidePrice}
          onChange={(e) => setHidePrice(e.target.checked)}
          className="rounded text-blue-600 focus:ring-0 cursor-pointer"
        />
        {hidePrice ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
        <span>Hide Price</span>
      </label>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleDownloadPdf}
          disabled={downloadingPdf}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#1d4ed8] hover:bg-[#1e40af] text-white rounded-full text-xs font-bold transition-colors cursor-pointer disabled:opacity-60"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{downloadingPdf ? 'Generating PDF...' : 'Download PDF Voucher'}</span>
        </button>
        <button
          type="button"
          onClick={handlePrint}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-full text-xs font-bold transition-colors cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>Print</span>
        </button>
        {!embedded && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3.5 py-2 text-slate-600 hover:bg-slate-100 rounded-full text-xs font-semibold transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close</span>
          </button>
        )}
      </div>
    </div>
  );

  if (embedded) {
    return (
      <div className="max-w-4xl mx-auto space-y-4">
        <div className="bg-white rounded-2xl border border-slate-200 px-5 py-3.5">
          {actionToolbar}
        </div>
        <div ref={voucherRef}>
          {voucherDocument}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-4 no-print">
      <div className="bg-slate-100 rounded-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-xl flex flex-col">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-3.5 flex items-center justify-between gap-3 z-10 no-print">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-blue-600" />
            <h2 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">Telitrip Booking Voucher</h2>
          </div>
          {actionToolbar}
        </div>
        <div ref={voucherRef} className="p-4 sm:p-6">
          {voucherDocument}
        </div>
      </div>
    </div>
  );
};

export default BookingVoucher;
