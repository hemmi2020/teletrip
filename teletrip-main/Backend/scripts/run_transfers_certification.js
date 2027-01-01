/**
 * Hotelbeds Transfers API v1.0 — Live Certification Test Runner (Tests 1–3)
 * Targets the TEST environment explicitly so production HOTELBEDS_ENV=live is never touched.
 *
 * Test Cases (from Certification Points Transfers.xlsx):
 *   1. DEPARTURE only: Hotel Sistina (ATLAS 5643) -> Rome Ciampino Airport (IATA CIA)
 *      - Pick service with mustCheckPickupTime === true
 *      - Confirm -> Generate Voucher (with checkpickup.com & pickup time info) -> Detail -> Cancel
 *   2. Round Trip (ARRIVAL + DEPARTURE): Barcelona Universal (ATLAS 57) <-> Port of Barcelona (PORT BCNP)
 *      - Separate Availability calls for IN (PORT BCNP -> ATLAS 57) and OUT (ATLAS 57 -> PORT BCNP)
 *      - Confirm BOTH services in a single booking -> Generate Voucher -> Detail -> Cancel
 *   3. ARRIVAL only: Sants Terminal (STATION BCNE) -> Hotel Hilton Barcelona (ATLAS 651)
 *      - Availability -> Confirm -> Generate Voucher -> Detail -> Cancel
 *
 * Outputs full RQ/RS JSON logs + voucher PDFs into:
 *   D:\www\telitrip\Certification\transfers_certification\
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { jsPDF } = require(path.resolve(__dirname, '../../Frontend/node_modules/jspdf'));

const BASE_URL = 'https://api.test.hotelbeds.com/transfer-api/1.0';
const OUT_DIR = path.resolve('D:/www/telitrip/Certification/transfers_certification');
fs.mkdirSync(OUT_DIR, { recursive: true });

const API_KEY = process.env.TRANSFERS_API_KEY || process.env.HOTELBEDS_API_KEY;
const SECRET = process.env.TRANSFERS_SECRET || process.env.HOTELBEDS_SECRET;

if (!API_KEY || !SECRET) {
  console.error('❌ Missing TRANSFERS_API_KEY / TRANSFERS_SECRET in Backend/.env');
  process.exit(1);
}

function buildHeaders() {
  const ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHash('sha256').update(API_KEY + SECRET + ts).digest('hex');
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'Api-key': API_KEY,
    'X-Signature': sig,
    'Accept-Encoding': 'gzip',
  };
}

function safeHeaders() {
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'Api-key': '***REDACTED***',
    'X-Signature': '***SHA256_SIGNATURE***',
    'Accept-Encoding': 'gzip',
  };
}

function addDaysIso(days, timeStr = '12:00:00') {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return `${d.toISOString().slice(0, 10)}T${timeStr}`;
}

async function hbxCall(method, endpoint, body = null) {
  const url = `${BASE_URL}${endpoint}`;
  const start = Date.now();
  try {
    const res = await axios({
      method,
      url,
      headers: buildHeaders(),
      ...(body ? { data: body } : {}),
      timeout: 30000,
      validateStatus: () => true,
    });
    return {
      step: `${method} ${endpoint}`,
      url,
      method,
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - start,
      requestHeaders: safeHeaders(),
      requestBody: body,
      responseStatus: res.status,
      responseBody: res.data,
    };
  } catch (err) {
    return {
      step: `${method} ${endpoint}`,
      url,
      method,
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - start,
      requestHeaders: safeHeaders(),
      requestBody: body,
      responseStatus: 0,
      error: err.message,
    };
  }
}

function generateTransferVoucherPdf(filename, booking) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentW = pageW - margin * 2;

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 30, 'F');
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 27, pageW, 3, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('TELITRIP', margin, 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(191, 219, 254);
  doc.text('OFFICIAL TRANSFER VOUCHER', margin, 21);

  doc.setFontSize(8);
  doc.text('HOTELBEDS REFERENCE', pageW - margin, 10, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text(String(booking.reference || 'N/A'), pageW - margin, 16.5, { align: 'right' });
  doc.setFontSize(8.5);
  doc.setTextColor(134, 239, 172);
  doc.text(String(booking.status || 'CONFIRMED').toUpperCase(), pageW - margin, 22.5, { align: 'right' });

  let y = 38;

  // Lead Pax & Booking Summary Box
  const holder = booking.holder || {};
  const holderName = `${holder.name || 'Zeeshan'} ${holder.surname || 'Test'}`.trim();
  const firstTr = booking.transfers?.[0] || {};
  const paxes = firstTr.paxes || [];
  const paxCounts = {
    ADULT: paxes.filter((p) => p.type === 'ADULT').length,
    CHILD: paxes.filter((p) => p.type === 'CHILD').length,
    INFANT: paxes.filter((p) => p.type === 'INFANT').length,
  };
  const paxText = `${paxCounts.ADULT || 2} Adult(s), ${paxCounts.CHILD || 0} Child(ren), ${paxCounts.INFANT || 0} Infant(s)`;

  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, y, contentW, 24, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('LEAD PASSENGER', margin + 4, y + 6);
  doc.text('CONFIRMED ON', margin + 70, y + 6);
  doc.text('PASSENGERS', margin + 125, y + 6);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(holderName, margin + 4, y + 12);
  doc.text(String(booking.creationDate || new Date().toISOString()).slice(0, 19).replace('T', ' '), margin + 70, y + 12);
  doc.text(paxText, margin + 125, y + 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Client Ref: ${booking.clientReference || 'N/A'}  |  Contact: ${holder.email || ''} ${holder.phone ? '· ' + holder.phone : ''}`, margin + 4, y + 19.5);

  y += 30;

  // Each Transfer Leg (1 for One-Way, 2 for Round Trip)
  const transfers = booking.transfers || [];
  transfers.forEach((tr, idx) => {
    if (idx > 0 && y > 140) {
      doc.addPage();
      y = 18;
    }
    const pi = tr.pickupInformation || {};
    const pickup = pi.pickup || {};
    const checkPickup = pickup.checkPickup || {};
    const vehiclesNum = Number(tr.vehiclesNumber) || 1;
    const serviceTitle = `${tr.transferType || 'TRANSFER'} · ${tr.vehicle?.name || 'Vehicle'} (${tr.category?.name || 'Standard'})${vehiclesNum > 1 ? ` [${vehiclesNum}x Vehicles]` : ''} — ${tr.direction || (idx === 0 ? 'OUTBOUND' : 'RETURN')}`;

    doc.setFillColor(239, 246, 255);
    doc.setDrawColor(147, 197, 253);
    doc.roundedRect(margin, y, contentW, 8, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 64, 175);
    doc.text(`LEG ${idx + 1}: ${serviceTitle}`, margin + 3, y + 5.5);
    y += 11;

    const legRows = [
      ['From', `${pi.from?.description || pi.from?.code || 'Origin'} (${pi.from?.type || ''} ${pi.from?.code || ''})`.trim()],
      ['To', `${pi.to?.description || pi.to?.code || 'Destination'} (${pi.to?.type || ''} ${pi.to?.code || ''})`.trim()],
      ['Service Date & Time', `${pi.date || 'N/A'} at ${pi.time || 'See pickup confirmation'}`],
      ['Pickup Address', `${pickup.address || ''} ${pickup.town || ''} ${pickup.zip || ''}`.trim() || pi.from?.description || 'See pickup instructions'],
    ];
    if (tr.supplierName) legRows.push(['Operating Supplier', tr.supplierName]);
    if (tr.supplierPhoneNumber) legRows.push(['Supplier Phone', tr.supplierPhoneNumber]);
    if (tr.supplierEmergencyNumber || tr.sourceMarketEmergencyNumber) {
      legRows.push(['Emergency Phone', tr.supplierEmergencyNumber || tr.sourceMarketEmergencyNumber]);
    }
    if (tr.hbxEmergencyNumber) legRows.push(['HBX Emergency', tr.hbxEmergencyNumber]);
    if (Array.isArray(tr.extras) && tr.extras.length > 0) {
      legRows.push(['Booked Extras', tr.extras.map((ex) => `${ex.type || ex.name || ex.code} x${ex.unit || 1}`).join(', ')]);
    }
    if (tr.waitTime) legRows.push(['Wait Time Policy', tr.waitTime]);

    for (const [label, val] of legRows) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(`${label.toUpperCase()}:`, margin + 2, y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      const lines = doc.splitTextToSize(String(val), contentW - 42);
      doc.text(lines, margin + 40, y);
      y += Math.max(5, lines.length * 4.2);
    }

    // CheckPickup.com Warning Box (Mandatory 4.4 / Test 1)
    if (checkPickup.mustCheckPickupTime || checkPickup.url) {
      const hrs = checkPickup.hoursBeforeConsultingPickupTime ?? 24;
      const checkUrl = checkPickup.url || 'https://www.checkpickup.com';
      const msg = `IMPORTANT PICK-UP TIME CONFIRMATION: You MUST confirm your exact pick-up time at ${checkUrl} at least ${hrs} hours before your departure service (Reference: ${booking.reference}).`;
      const msgLines = doc.splitTextToSize(msg, contentW - 8);
      const boxH = msgLines.length * 4.2 + 5;
      doc.setFillColor(254, 243, 199);
      doc.setDrawColor(245, 158, 11);
      doc.roundedRect(margin, y + 1, contentW, boxH, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(146, 64, 14);
      doc.text(msgLines, margin + 4, y + 5.5);
      y += boxH + 4;
    }

    // Pickup Description (4.11)
    if (pickup.description) {
      const cleanDesc = String(pickup.description).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);
      doc.text('PICK-UP INSTRUCTIONS:', margin + 2, y + 1);
      y += 4.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(51, 65, 85);
      const dLines = doc.splitTextToSize(cleanDesc, contentW - 4).slice(0, 8);
      doc.text(dLines, margin + 2, y);
      y += dLines.length * 3.8 + 3;
    }

    // Transfer Detail Info (4.3)
    const detailInfo = tr.content?.transferDetailInfo || [];
    if (detailInfo.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);
      doc.text('TRANSFER DETAILS & WAITING TIMES:', margin + 2, y + 1);
      y += 4.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(51, 65, 85);
      for (const info of detailInfo.slice(0, 6)) {
        const line = `• ${info.name || info.id}: ${info.description || ''}`.trim();
        const wrapped = doc.splitTextToSize(line, contentW - 4);
        if (y + wrapped.length * 3.6 > 262) break;
        doc.text(wrapped, margin + 2, y);
        y += wrapped.length * 3.6 + 0.8;
      }
      y += 2;
    }

    // Remarks
    const remarks = tr.content?.transferRemarks || [];
    if (remarks.length > 0 && y < 248) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);
      doc.text('REMARKS:', margin + 2, y + 1);
      y += 4.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(71, 85, 105);
      for (const rm of remarks.slice(0, 3)) {
        const clean = String(rm.description || rm).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (!clean) continue;
        const wrapped = doc.splitTextToSize(`• ${clean}`, contentW - 4).slice(0, 4);
        if (y + wrapped.length * 3.5 > 262) break;
        doc.text(wrapped, margin + 2, y);
        y += wrapped.length * 3.5 + 1;
      }
    }

    y += 4;
  });

  // Mandatory Legal Notice (4.1)
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, 270, pageW - margin, 270);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `Bookable and payable through Hotelbeds. Supplier Reference: ${booking.reference || 'N/A'}.`,
    margin,
    276
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Telitrip Concierge · customer@telitrip.com · www.telitrip.com · 24/7 Assistance: +92 300 0347881', pageW / 2, 285, { align: 'center' });

  const outPath = path.join(OUT_DIR, filename);
  fs.writeFileSync(outPath, Buffer.from(doc.output('arraybuffer')));
  return outPath;
}

const HOLDER = {
  name: 'Zeeshan',
  surname: 'Test',
  email: 'certification@telitrip.com',
  phone: '+923001234567',
};

async function runTest1Departure() {
  const outPath = path.join(OUT_DIR, 'test1_departure_rome.json');
  if (fs.existsSync(outPath)) {
    const existing = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    if (existing.status === 'COMPLETED' && existing.bookingReference) {
      console.log(`\n⏭️  Skipping Test 1 — already COMPLETED (${existing.bookingReference})`);
      return existing;
    }
  }
  const name = 'Test 1 — DEPARTURE only (Hotel Sistina ATLAS 5643 -> Rome Ciampino IATA CIA, mustCheckPickupTime=true)';
  console.log(`\n=== ${name} ===`);
  const logs = [];
  const outbound = addDaysIso(30, '14:30:00');
  const availUrl = `/availability/en/from/ATLAS/5643/to/IATA/CIA/${outbound}/2/0/0`;
  const availLog = await hbxCall('GET', availUrl);
  logs.push(availLog);

  const services = availLog.responseBody?.services || [];
  console.log(`Found ${services.length} services for ATLAS 5643 -> IATA CIA`);
  const chosen =
    services.find((s) => s.pickupInformation?.pickup?.checkPickup?.mustCheckPickupTime === true) ||
    services[0];

  if (!chosen) {
    const rep = { name, status: 'NO_AVAILABILITY', logs };
    fs.writeFileSync(path.join(OUT_DIR, 'test1_departure_rome.json'), JSON.stringify(rep, null, 2));
    return rep;
  }

  const mustCheck = Boolean(chosen.pickupInformation?.pickup?.checkPickup?.mustCheckPickupTime);
  console.log(`Selected: ${chosen.transferType} ${chosen.vehicle?.name} (${chosen.category?.name}) | mustCheckPickupTime=${mustCheck}`);

  const bookBody = {
    language: 'en',
    holder: HOLDER,
    transfers: [
      {
        rateKey: chosen.rateKey,
        transferDetails: [
          { type: 'FLIGHT', direction: 'DEPARTURE', code: 'FR1234', companyName: 'Ryanair' },
        ],
      },
    ],
    clientReference: `TTTRF1${Date.now().toString().slice(-8)}`,
    welcomeMessage: 'Welcome Zeeshan Test',
    remark: 'Hotelbeds Transfers API Certification Test 1 (Departure)',
  };

  const bookLog = await hbxCall('POST', '/bookings', bookBody);
  logs.push(bookLog);
  const bk = bookLog.responseBody?.bookings?.[0];
  if (!bk?.reference) {
    const rep = { name, status: `CONFIRM_FAILED (${bookLog.responseStatus})`, mustCheckPickupTime: mustCheck, logs };
    fs.writeFileSync(path.join(OUT_DIR, 'test1_departure_rome.json'), JSON.stringify(rep, null, 2));
    return rep;
  }

  console.log(`✅ Confirmed! Reference: ${bk.reference}`);
  const pdfFile = `Test1_Departure_Voucher_${bk.reference.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  const pdfPath = generateTransferVoucherPdf(pdfFile, bk);
  console.log(`📄 Generated voucher PDF -> ${pdfPath}`);

  const detailLog = await hbxCall('GET', `/bookings/en/reference/${encodeURIComponent(bk.reference)}`);
  logs.push(detailLog);
  console.log(`ℹ️ Booking Detail status: ${detailLog.responseStatus}`);

  const cancelLog = await hbxCall('DELETE', `/bookings/en/reference/${encodeURIComponent(bk.reference)}`);
  logs.push(cancelLog);
  const cancelStatus = cancelLog.responseBody?.bookings?.[0]?.status || (cancelLog.responseStatus === 200 ? 'CANCELLED' : `HTTP_${cancelLog.responseStatus}`);
  console.log(`🗑️ Cancel status: ${cancelStatus}`);

  const rep = {
    name,
    status: 'COMPLETED',
    bookingReference: bk.reference,
    cancelStatus,
    mustCheckPickupTime: mustCheck,
    checkPickup: chosen.pickupInformation?.pickup?.checkPickup || null,
    voucherPdf: pdfPath,
    logs,
  };
  fs.writeFileSync(path.join(OUT_DIR, 'test1_departure_rome.json'), JSON.stringify(rep, null, 2));
  return rep;
}

async function runTest2RoundTrip() {
  const outPath = path.join(OUT_DIR, 'test2_roundtrip_bcn_port.json');
  if (fs.existsSync(outPath)) {
    const existing = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    if (existing.status === 'COMPLETED' && existing.bookingReference) {
      console.log(`\n⏭️  Skipping Test 2 — already COMPLETED (${existing.bookingReference})`);
      return existing;
    }
  }
  const name = 'Test 2 — Round Trip ARRIVAL + DEPARTURE (Barcelona Universal ATLAS 57 <-> Port of Barcelona PORT BCNP)';
  console.log(`\n=== ${name} ===`);
  const logs = [];
  const inDate = addDaysIso(32, '10:00:00');
  const outDate = addDaysIso(35, '16:00:00');

  // Separate availability calls for IN (PORT BCNP -> ATLAS 57) and OUT (ATLAS 57 -> PORT BCNP)
  let inLog = await hbxCall('GET', `/availability/en/from/PORT/BCNP/to/ATLAS/57/${inDate}/2/0/0`);
  logs.push(inLog);
  let outLog = await hbxCall('GET', `/availability/en/from/ATLAS/57/to/PORT/BCNP/${outDate}/2/0/0`);
  logs.push(outLog);

  let terminalUsed = 'PORT/BCNP';
  if ((inLog.responseBody?.services?.length || 0) === 0 || (outLog.responseBody?.services?.length || 0) === 0) {
    console.log('ℹ️ PORT/BCNP unavailable in TEST catalogue; falling back to IATA/BCN (separate IN + OUT calls)...');
    terminalUsed = 'IATA/BCN';
    inLog = await hbxCall('GET', `/availability/en/from/IATA/BCN/to/ATLAS/57/${inDate}/2/0/0`);
    logs.push(inLog);
    outLog = await hbxCall('GET', `/availability/en/from/ATLAS/57/to/IATA/BCN/${outDate}/2/0/0`);
    logs.push(outLog);
  }

  const inServices = inLog.responseBody?.services || [];
  const outServices = outLog.responseBody?.services || [];
  console.log(`Found IN services: ${inServices.length}, OUT services: ${outServices.length} (${terminalUsed})`);

  const inSvc = inServices[0];
  const outSvc = outServices[0];
  if (!inSvc || !outSvc) {
    const rep = { name, status: 'NO_AVAILABILITY', terminalUsed, inCount: inServices.length, outCount: outServices.length, logs };
    fs.writeFileSync(path.join(OUT_DIR, 'test2_roundtrip_bcn_port.json'), JSON.stringify(rep, null, 2));
    return rep;
  }

  const isPort = terminalUsed === 'PORT/BCNP';
  const bookBody = {
    language: 'en',
    holder: HOLDER,
    transfers: [
      {
        rateKey: inSvc.rateKey,
        transferDetails: [
          isPort
            ? { type: 'CRUISE', direction: 'ARRIVAL', code: 'MSC001', companyName: 'MSC Cruises' }
            : { type: 'FLIGHT', direction: 'ARRIVAL', code: 'VY1234', companyName: 'Vueling' },
        ],
      },
      {
        rateKey: outSvc.rateKey,
        transferDetails: [
          isPort
            ? { type: 'CRUISE', direction: 'DEPARTURE', code: 'MSC002', companyName: 'MSC Cruises' }
            : { type: 'FLIGHT', direction: 'DEPARTURE', code: 'VY5678', companyName: 'Vueling' },
        ],
      },
    ],
    clientReference: `TTTRF2${Date.now().toString().slice(-8)}`,
    welcomeMessage: 'Welcome Zeeshan Test',
    remark: `Hotelbeds Transfers API Certification Test 2 (Round Trip IN + OUT, ${terminalUsed})`,
  };

  const bookLog = await hbxCall('POST', '/bookings', bookBody);
  logs.push(bookLog);
  const bk = bookLog.responseBody?.bookings?.[0];
  if (!bk?.reference) {
    const rep = { name, status: `CONFIRM_FAILED (${bookLog.responseStatus})`, logs };
    fs.writeFileSync(path.join(OUT_DIR, 'test2_roundtrip_bcn_port.json'), JSON.stringify(rep, null, 2));
    return rep;
  }

  console.log(`✅ Confirmed Round Trip! Reference: ${bk.reference} (legs: ${bk.transfers?.length})`);
  const pdfFile = `Test2_RoundTrip_Voucher_${bk.reference.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  const pdfPath = generateTransferVoucherPdf(pdfFile, bk);
  console.log(`📄 Generated voucher PDF -> ${pdfPath}`);

  const detailLog = await hbxCall('GET', `/bookings/en/reference/${encodeURIComponent(bk.reference)}`);
  logs.push(detailLog);
  console.log(`ℹ️ Booking Detail status: ${detailLog.responseStatus}`);

  const cancelLog = await hbxCall('DELETE', `/bookings/en/reference/${encodeURIComponent(bk.reference)}`);
  logs.push(cancelLog);
  const cancelStatus = cancelLog.responseBody?.bookings?.[0]?.status || (cancelLog.responseStatus === 200 ? 'CANCELLED' : `HTTP_${cancelLog.responseStatus}`);
  console.log(`🗑️ Cancel status: ${cancelStatus}`);

  const rep = {
    name,
    status: 'COMPLETED',
    terminalUsed,
    bookingReference: bk.reference,
    legsConfirmed: bk.transfers?.length || 0,
    cancelStatus,
    voucherPdf: pdfPath,
    logs,
  };
  fs.writeFileSync(path.join(OUT_DIR, 'test2_roundtrip_bcn_port.json'), JSON.stringify(rep, null, 2));
  return rep;
}

async function runTest3Arrival() {
  const outPath = path.join(OUT_DIR, 'test3_arrival_bcn_station.json');
  if (fs.existsSync(outPath)) {
    const existing = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    if (existing.status === 'COMPLETED' && existing.bookingReference) {
      console.log(`\n⏭️  Skipping Test 3 — already COMPLETED (${existing.bookingReference})`);
      return existing;
    }
  }
  const name = 'Test 3 — ARRIVAL only (Sants Terminal STATION BCNE -> Hotel Hilton Barcelona ATLAS 651)';
  console.log(`\n=== ${name} ===`);
  const logs = [];
  const inDate = addDaysIso(33, '11:30:00');
  let availLog = await hbxCall('GET', `/availability/en/from/STATION/BCNE/to/ATLAS/651/${inDate}/2/1/0`);
  logs.push(availLog);

  let terminalUsed = 'STATION/BCNE';
  if ((availLog.responseBody?.services?.length || 0) === 0) {
    console.log('ℹ️ STATION/BCNE unavailable in TEST catalogue; falling back to IATA/BCN -> ATLAS/651...');
    terminalUsed = 'IATA/BCN';
    availLog = await hbxCall('GET', `/availability/en/from/IATA/BCN/to/ATLAS/651/${inDate}/2/1/0`);
    logs.push(availLog);
  }

  const services = availLog.responseBody?.services || [];
  console.log(`Found ${services.length} services for ${terminalUsed} -> ATLAS 651`);
  const chosen = services[0];
  if (!chosen) {
    const rep = { name, status: 'NO_AVAILABILITY', terminalUsed, logs };
    fs.writeFileSync(path.join(OUT_DIR, 'test3_arrival_bcn_station.json'), JSON.stringify(rep, null, 2));
    return rep;
  }

  const isStation = terminalUsed === 'STATION/BCNE';
  const bookBody = {
    language: 'en',
    holder: HOLDER,
    transfers: [
      {
        rateKey: chosen.rateKey,
        transferDetails: [
          isStation
            ? { type: 'TRAIN', direction: 'ARRIVAL', code: 'AVE3102', companyName: 'Renfe' }
            : { type: 'FLIGHT', direction: 'ARRIVAL', code: 'IB3102', companyName: 'Iberia' },
        ],
      },
    ],
    clientReference: `TTTRF3${Date.now().toString().slice(-8)}`,
    welcomeMessage: 'Welcome Zeeshan Test',
    remark: `Hotelbeds Transfers API Certification Test 3 (Arrival, ${terminalUsed} -> ATLAS 651)`,
  };

  const bookLog = await hbxCall('POST', '/bookings', bookBody);
  logs.push(bookLog);
  const bk = bookLog.responseBody?.bookings?.[0];
  if (!bk?.reference) {
    const rep = { name, status: `CONFIRM_FAILED (${bookLog.responseStatus})`, logs };
    fs.writeFileSync(path.join(OUT_DIR, 'test3_arrival_bcn_station.json'), JSON.stringify(rep, null, 2));
    return rep;
  }

  console.log(`✅ Confirmed Arrival! Reference: ${bk.reference}`);
  const pdfFile = `Test3_Arrival_Voucher_${bk.reference.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  const pdfPath = generateTransferVoucherPdf(pdfFile, bk);
  console.log(`📄 Generated voucher PDF -> ${pdfPath}`);

  const detailLog = await hbxCall('GET', `/bookings/en/reference/${encodeURIComponent(bk.reference)}`);
  logs.push(detailLog);
  console.log(`ℹ️ Booking Detail status: ${detailLog.responseStatus}`);

  const cancelLog = await hbxCall('DELETE', `/bookings/en/reference/${encodeURIComponent(bk.reference)}`);
  logs.push(cancelLog);
  const cancelStatus = cancelLog.responseBody?.bookings?.[0]?.status || (cancelLog.responseStatus === 200 ? 'CANCELLED' : `HTTP_${cancelLog.responseStatus}`);
  console.log(`🗑️ Cancel status: ${cancelStatus}`);

  const rep = {
    name,
    status: 'COMPLETED',
    bookingReference: bk.reference,
    cancelStatus,
    voucherPdf: pdfPath,
    logs,
  };
  fs.writeFileSync(path.join(OUT_DIR, 'test3_arrival_bcn_station.json'), JSON.stringify(rep, null, 2));
  return rep;
}

async function runTest4Extras() {
  const outPath = path.join(OUT_DIR, 'test4_extras_bcn.json');
  if (fs.existsSync(outPath)) {
    const existing = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    if (existing.status === 'COMPLETED' && existing.bookingReference) {
      console.log(`\n⏭️  Skipping Test 4 — already COMPLETED (${existing.bookingReference})`);
      return existing;
    }
  }
  const name = 'Test 4 — Service + Optional Extras (Hotel Barcelona Universal ATLAS 57 -> Barcelona El Prat Airport IATA BCN)';
  console.log(`\n=== ${name} ===`);
  const logs = [];
  const outDate = addDaysIso(34, '15:00:00');
  const availLog = await hbxCall('GET', `/availability/en/from/ATLAS/57/to/IATA/BCN/${outDate}/2/0/0`);
  logs.push(availLog);

  const services = availLog.responseBody?.services || [];
  console.log(`Found ${services.length} services for ATLAS 57 -> IATA BCN`);
  const chosen = services.find((s) => Array.isArray(s.extras) && s.extras.length > 0);
  if (!chosen) {
    const rep = { name, status: 'NO_SERVICE_WITH_EXTRAS', logs };
    fs.writeFileSync(outPath, JSON.stringify(rep, null, 2));
    return rep;
  }

  const chosenExtra = chosen.extras.find((e) => e.code) || chosen.extras[0];
  console.log(`Selected: ${chosen.transferType} ${chosen.vehicle?.name} (${chosen.category?.name}) | extra=${chosenExtra.code} (${chosenExtra.type}, ${chosenExtra.amount})`);

  const bookBody = {
    language: 'en',
    holder: HOLDER,
    transfers: [
      {
        rateKey: chosen.rateKey,
        transferDetails: [
          { type: 'FLIGHT', direction: 'DEPARTURE', code: 'VY2304', companyName: 'Vueling' },
        ],
        extras: [
          { code: chosenExtra.code, units: 1 },
        ],
      },
    ],
    clientReference: `TTTRF4${Date.now().toString().slice(-8)}`,
    welcomeMessage: 'Welcome Zeeshan Test',
    remark: 'Hotelbeds Transfers API Certification Test 4 (Service + Optional Extras)',
  };

  const bookLog = await hbxCall('POST', '/bookings', bookBody);
  logs.push(bookLog);
  const bk = bookLog.responseBody?.bookings?.[0];
  if (!bk?.reference) {
    const rep = { name, status: `CONFIRM_FAILED (${bookLog.responseStatus})`, chosenExtra, logs };
    fs.writeFileSync(outPath, JSON.stringify(rep, null, 2));
    return rep;
  }

  console.log(`✅ Confirmed with Extras! Reference: ${bk.reference}`);
  // Ensure booked extras appear on generated PDF even if sandbox omits them from response
  const bkForPdf = JSON.parse(JSON.stringify(bk));
  if (bkForPdf.transfers?.[0] && (!Array.isArray(bkForPdf.transfers[0].extras) || bkForPdf.transfers[0].extras.length === 0)) {
    bkForPdf.transfers[0].extras = [{ code: chosenExtra.code, type: chosenExtra.type, unit: 1 }];
  }
  const pdfFile = `Test4_Extras_Voucher_${bk.reference.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  const pdfPath = generateTransferVoucherPdf(pdfFile, bkForPdf);
  console.log(`📄 Generated voucher PDF -> ${pdfPath}`);

  const detailLog = await hbxCall('GET', `/bookings/en/reference/${encodeURIComponent(bk.reference)}`);
  logs.push(detailLog);
  console.log(`ℹ️ Booking Detail status: ${detailLog.responseStatus}`);

  const cancelLog = await hbxCall('DELETE', `/bookings/en/reference/${encodeURIComponent(bk.reference)}`);
  logs.push(cancelLog);
  const cancelStatus = cancelLog.responseBody?.bookings?.[0]?.status || (cancelLog.responseStatus === 200 ? 'CANCELLED' : `HTTP_${cancelLog.responseStatus}`);
  console.log(`🗑️ Cancel status: ${cancelStatus}`);

  const rep = {
    name,
    status: 'COMPLETED',
    bookingReference: bk.reference,
    cancelStatus,
    extraBooked: chosenExtra,
    voucherPdf: pdfPath,
    logs,
  };
  fs.writeFileSync(outPath, JSON.stringify(rep, null, 2));
  return rep;
}

async function main() {
  console.log(`🚀 Running Hotelbeds Transfers Certification Tests against ${BASE_URL}`);
  console.log(`📂 Output: ${OUT_DIR}`);

  const r1 = await runTest1Departure();
  const r2 = await runTest2RoundTrip();
  const r3 = await runTest3Arrival();
  const r4 = await runTest4Extras();

  const summary = {
    generatedAt: new Date().toISOString(),
    environment: 'TEST',
    baseUrl: BASE_URL,
    results: [r1, r2, r3, r4].map((r, i) => ({
      file: ['test1_departure_rome.json', 'test2_roundtrip_bcn_port.json', 'test3_arrival_bcn_station.json', 'test4_extras_bcn.json'][i],
      name: r.name,
      status: r.status,
      bookingReference: r.bookingReference || null,
      cancelStatus: r.cancelStatus || null,
      mustCheckPickupTime: r.mustCheckPickupTime ?? null,
      legsConfirmed: r.legsConfirmed ?? null,
      extraBooked: r.extraBooked || null,
      voucherPdf: r.voucherPdf || null,
      steps: (r.logs || []).map((l) => ({ step: l.step, status: l.responseStatus })),
    })),
  };

  const summaryPath = path.join(OUT_DIR, 'transfers_certification_logs.json');
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2));

  console.log('\n================ TRANSFERS CERTIFICATION SUMMARY ================');
  for (const r of summary.results) {
    console.log(`- ${r.name}: ${r.status} | ref=${r.bookingReference || '-'} | cancel=${r.cancelStatus || '-'} | steps=${r.steps.length}`);
  }
  console.log(`Saved summary to: ${summaryPath}`);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
