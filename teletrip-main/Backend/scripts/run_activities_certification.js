/**
 * Hotelbeds Activities API v3.0 — Live Certification Test Runner (Tests 1–4)
 * Targets the TEST environment explicitly so production HOTELBEDS_ENV=live is never touched.
 *
 * Outputs full RQ/RS JSON logs + voucher PDFs into:
 *   D:\www\telitrip\Certification\activities_certification\
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { jsPDF } = require(path.resolve(__dirname, '../../Frontend/node_modules/jspdf'));

const BASE_URL = 'https://api.test.hotelbeds.com/activity-api/3.0';
const OUT_DIR = path.resolve(__dirname, '../../../../Certification/activities_certification');
fs.mkdirSync(OUT_DIR, { recursive: true });

const API_KEY = process.env.ACTIVITIES_API_KEY || process.env.HOTELBEDS_API_KEY;
const SECRET = process.env.ACTIVITIES_SECRET || process.env.HOTELBEDS_SECRET;

if (!API_KEY || !SECRET) {
  console.error('❌ Missing ACTIVITIES_API_KEY / ACTIVITIES_SECRET in Backend/.env');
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

function addDaysStr(days) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const FROM_DATE = addDaysStr(30);
const TO_DATE = addDaysStr(35);

async function hbxCall(method, endpoint, body = null) {
  const url = `${BASE_URL}${endpoint}`;
  const start = Date.now();
  try {
    const res = await axios({
      method,
      url,
      headers: buildHeaders(),
      ...(body ? { data: body } : {}),
      timeout: 45000,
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

function generateActivityVoucherPdf(filename, info) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 15;
  const contentW = pageW - margin * 2;

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageW, 32, 'F');
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 29, pageW, 3, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('TELITRIP', margin, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(191, 219, 254);
  doc.text('OFFICIAL ACTIVITY & EXPERIENCE VOUCHER', margin, 22);

  doc.setFontSize(8);
  doc.text('BOOKING REFERENCE', pageW - margin, 11, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text(String(info.reference || 'N/A'), pageW - margin, 17, { align: 'right' });
  doc.setFontSize(8.5);
  doc.setTextColor(134, 239, 172);
  doc.text(String(info.status || 'CONFIRMED').toUpperCase(), pageW - margin, 23, { align: 'right' });

  let y = 42;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  const titleLines = doc.splitTextToSize(info.activityName || 'Activity', contentW);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 6.5 + 2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Modality: ${info.modalityName || 'Standard'}`, margin, y);
  y += 8;

  // Details Box
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  const rows = [
    ['Confirmed On', info.creationDate || new Date().toISOString().slice(0, 10)],
    ['Service Dates', `${info.dateFrom || 'N/A'} to ${info.dateTo || info.dateFrom || 'N/A'}`],
    ['Lead Traveler', info.holderName || 'Test Traveler'],
    ['Participants', info.paxSummary || '2 Adults'],
  ];
  if (info.session) rows.push(['Selected Session', info.session]);
  if (info.language) rows.push(['Language', info.language]);
  if (info.answersSummary) rows.push(['Guest Answers', info.answersSummary]);
  rows.push(['Supplier', `${info.supplierName || 'Hotelbeds'}${info.supplierVat ? ` (VAT: ${info.supplierVat})` : ''}`]);

  const boxH = 8 + rows.length * 7.5;
  doc.roundedRect(margin, y, contentW, boxH, 2.5, 2.5, 'FD');
  let ry = y + 7;
  for (const [k, v] of rows) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(k.toUpperCase(), margin + 4, ry);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    const valLines = doc.splitTextToSize(String(v), contentW - 55);
    doc.text(valLines[0] || '', margin + 48, ry);
    ry += 7.5;
  }
  y += boxH + 8;

  // Remarks
  if (info.remarks && info.remarks.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('Contract Remarks & Redeem Information', margin, y);
    y += 5.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    for (const r of info.remarks.slice(0, 6)) {
      const clean = String(r).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (!clean) continue;
      const lines = doc.splitTextToSize(`• ${clean}`, contentW);
      if (y + lines.length * 4 > 260) break;
      doc.text(lines, margin, y);
      y += lines.length * 4 + 1.5;
    }
  }

  // Mandatory Legal Notice
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, 270, pageW - margin, 270);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);
  doc.text(
    `Bookable and payable through Hotelbeds. Supplier Reference: ${info.reference || 'N/A'}.`,
    margin,
    276
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Telitrip Concierge · customer@telitrip.com · www.telitrip.com', pageW / 2, 285, { align: 'center' });

  const outPath = path.join(OUT_DIR, filename);
  fs.writeFileSync(outPath, Buffer.from(doc.output('arraybuffer')));
  return outPath;
}

function findBestRateDetail(activity, { requireSessionAndLang = false } = {}) {
  for (const mod of activity?.modalities || []) {
    if (!requireSessionAndLang && Array.isArray(mod.questions) && mod.questions.length > 0) continue;
    for (const rate of mod.rates || []) {
      for (const rd of rate.rateDetails || []) {
        if (!rd.rateKey) continue;
        const sessions = rd.sessions || [];
        const languages = rd.languages || [];
        if (requireSessionAndLang) {
          if (sessions.length > 0 && languages.length > 0) {
            return { mod, rd, session: sessions[0], language: languages[0], questions: mod.questions || [] };
          }
        } else {
          return { mod, rd, session: sessions[0] || null, language: languages[0] || null, questions: mod.questions || [] };
        }
      }
    }
  }
  return null;
}

async function runTest({ name, filename, destination, preferredCodes = [], mode, paxes, skipOverwriteIfCompleted = true, allowFallbackQuestionCode = false }) {
  const outPath = path.join(OUT_DIR, filename);
  if (skipOverwriteIfCompleted && fs.existsSync(outPath)) {
    try {
      const existing = JSON.parse(fs.readFileSync(outPath, 'utf8'));
      if (existing.status === 'COMPLETED' && existing.bookingReference) {
        console.log(`\n⏭️  Skipping ${name} — already COMPLETED (${existing.bookingReference})`);
        return existing;
      }
    } catch {
      // proceed if unreadable
    }
  }
  console.log(`\n=== ${name} ===`);
  const logs = [];

  const searchBody = {
    filters: [{ searchFilterItems: [{ type: 'destination', value: destination }] }],
    from: FROM_DATE,
    to: TO_DATE,
    language: 'en',
    paxes,
    pagination: { itemsPerPage: 100, page: 1 },
  };
  const searchLog = await hbxCall('POST', '/activities', searchBody);
  logs.push(searchLog);

  if (searchLog.responseStatus === 401 || searchLog.responseStatus === 403) {
    console.error(`❌ Auth error (${searchLog.responseStatus}) from TEST Activities API. Stopping.`);
    fs.writeFileSync(path.join(OUT_DIR, filename), JSON.stringify({ name, status: 'AUTH_FAILED', logs }, null, 2));
    return { name, status: `AUTH_FAILED (${searchLog.responseStatus})`, aborted: true };
  }

  const allActivities = searchLog.responseBody?.activities || [];
  console.log(`Found ${allActivities.length} activities in ${destination} (${FROM_DATE} -> ${TO_DATE})`);

  // Pick candidate activity
  let targetCode = null;
  for (const code of preferredCodes) {
    if (allActivities.some((a) => a.code === code)) {
      targetCode = code;
      break;
    }
  }

  // If preferred code not in page 1, still try direct Details call for preferredCodes first
  const candidates = [];
  for (const code of preferredCodes) {
    if (!candidates.includes(code)) candidates.push(code);
  }
  for (const act of allActivities.slice(0, 40)) {
    if (!candidates.includes(act.code)) candidates.push(act.code);
  }

  let chosen = null;
  let detailLog = null;
  const probeLogs = [];
  for (const code of candidates) {
    const dBody = { code, from: FROM_DATE, to: TO_DATE, language: 'en', paxes };
    const dLog = await hbxCall('POST', '/activities/details/full', dBody);
    if (preferredCodes.includes(code)) {
      probeLogs.push(dLog);
    }
    const act = dLog.responseBody?.activity;
    if (dLog.responseStatus !== 200 || !act) continue;

    if (mode === 'standard') {
      const pick = findBestRateDetail(act, { requireSessionAndLang: false });
      const hasVouchersHint = act.modalities?.some((m) => /voucher|direct/i.test(m.name || ''));
      if (pick && !hasVouchersHint && !(pick.mod.questions?.length)) {
        chosen = { act, ...pick };
        detailLog = dLog;
        break;
      }
    } else if (mode === 'session_lang') {
      const pick = findBestRateDetail(act, { requireSessionAndLang: true });
      if (pick) {
        chosen = { act, ...pick };
        detailLog = dLog;
        break;
      }
    } else if (mode === 'direct') {
      if (preferredCodes.includes(code)) {
        const pick = findBestRateDetail(act, { requireSessionAndLang: false });
        if (pick) {
          chosen = { act, ...pick };
          detailLog = dLog;
          break;
        }
      }
    } else if (mode === 'questions') {
      if (!allowFallbackQuestionCode && code === 'E-E10-A0VFNO0029') continue;
      for (const mod of act.modalities || []) {
        const qs = mod.questions || [];
        if (qs.length > 0 && mod.rates?.[0]?.rateDetails?.[0]?.rateKey) {
          chosen = { act, mod, rd: mod.rates[0].rateDetails[0], questions: qs };
          detailLog = dLog;
          break;
        }
      }
      if (chosen) break;
    }
  }

  // Always preserve explicit preferred-code detail probes in the JSON log
  for (const pl of probeLogs) {
    if (pl !== detailLog) logs.push(pl);
  }

  // For Test 3 (direct), if preferred code wasn't available on the default window, probe additional date windows
  if (!chosen && mode === 'direct' && preferredCodes.length > 0) {
    const extraWindows = [
      { from: addDaysStr(10), to: addDaysStr(15) },
      { from: addDaysStr(60), to: addDaysStr(65) },
    ];
    for (const win of extraWindows) {
      if (chosen) break;
      for (const code of preferredCodes) {
        const dBody = { code, from: win.from, to: win.to, language: 'en', paxes };
        const dLog = await hbxCall('POST', '/activities/details/full', dBody);
        logs.push(dLog);
        const act = dLog.responseBody?.activity;
        if (dLog.responseStatus === 200 && act) {
          const pick = findBestRateDetail(act, { requireSessionAndLang: false });
          if (pick) {
            chosen = { act, ...pick };
            detailLog = dLog;
            break;
          }
        }
      }
    }
  }

  if (!chosen) {
    console.warn(`⚠️ No matching activity found for ${name}`);
    const report = {
      name,
      status: 'NO_SUITABLE_PRODUCT',
      destination,
      probedCodes: preferredCodes,
      from: FROM_DATE,
      to: TO_DATE,
      logs,
    };
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
    return report;
  }

  logs.push(detailLog);
  console.log(`Selected: ${chosen.act.code} — ${chosen.act.name} (modality: ${chosen.mod.name || chosen.mod.code || 'Standard'})`);

  const opDate = chosen.rd.operationDates?.[0]?.from || FROM_DATE;
  const paxPayload = paxes.map((p, idx) => ({
    age: p.age,
    name: idx === 0 ? 'Zeeshan' : idx === 1 ? 'Ayesha' : 'Omar',
    surname: 'Test',
  }));

  const answers = (chosen.questions || []).map((q) => ({
    question: { code: q.code, text: q.text || 'Please provide required details' },
    answer: /hotel|accommodation|pickup/i.test(`${q.code} ${q.text}`)
      ? 'Hotel TEST'
      : /flight/i.test(q.text || '')
        ? 'EK001'
        : /email/i.test(q.text || '')
          ? 'test@telitrip.com'
          : /phone|tel/i.test(q.text || '')
            ? '+923001234567'
            : 'Hotel TEST',
  }));

  const confirmBody = {
    language: 'en',
    clientReference: `TT${mode.slice(0, 3).toUpperCase()}${Date.now().toString().slice(-8)}`,
    holder: {
      name: 'Zeeshan',
      surname: 'Test',
      email: 'certification@telitrip.com',
      telephones: ['+923001234567'],
      address: 'Islamabad, Pakistan',
      zipCode: '44000',
      country: 'PK',
    },
    activities: [
      {
        rateKey: chosen.rd.rateKey,
        from: opDate,
        to: opDate,
        paxes: paxPayload,
        ...(answers.length > 0 ? { answers } : {}),
        ...(chosen.session?.code ? { sessions: [{ code: chosen.session.code, name: chosen.session.name }] } : {}),
      },
    ],
  };

  let confirmLog = null;
  let bk = null;
  let reference = null;
  const maxAttempts = 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    confirmBody.clientReference = `TT${mode.slice(0, 3).toUpperCase()}${Date.now().toString().slice(-8)}${attempt}`;
    confirmLog = await hbxCall('PUT', '/bookings', { ...confirmBody });
    logs.push(confirmLog);
    bk = confirmLog.responseBody?.booking;
    reference = bk?.reference || null;
    if (reference) break;
    const isNotFound = confirmLog.responseStatus === 404 && JSON.stringify(confirmLog.responseBody || '').includes('E_BOOKING_NOTFOUND');
    const isTransientNet = confirmLog.responseStatus === 0 || confirmLog.responseStatus >= 500;
    if ((!isNotFound && !isTransientNet) || attempt === maxAttempts) break;
    console.log(`↻ HBX TEST returned status=${confirmLog.responseStatus} (${confirmLog.error || 'E_BOOKING_NOTFOUND'}) (attempt ${attempt}/${maxAttempts}), retrying in 2.5s...`);
    await new Promise((r) => setTimeout(r, 2500));
  }

  if (!reference) {
    console.error(`❌ Booking confirm failed for ${name}: status=${confirmLog.responseStatus}`);
    const errPreview = JSON.stringify(confirmLog.responseBody?.errors || confirmLog.responseBody || confirmLog.error || 'Unknown error', null, 2) || '';
    console.error(errPreview.slice(0, 600));
    const report = {
      name,
      status: `CONFIRM_FAILED (${confirmLog.responseStatus})`,
      destination,
      activityCode: chosen.act.code,
      activityName: chosen.act.name,
      modalityName: chosen.mod.name || chosen.mod.code || 'Standard',
      session: chosen.session || null,
      language: chosen.language || null,
      questionsAnswered: answers,
      from: FROM_DATE,
      to: TO_DATE,
      logs,
    };
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
    return report;
  }

  console.log(`✅ Confirmed! Reference: ${reference}`);
  const actRS = bk.activities?.[0] || {};
  const vouchers = actRS.vouchers || [];
  let voucherInfo = null;

  if (mode === 'direct' && vouchers.length > 0) {
    // Test 3: Use official PDF voucher from vouchers[] ONLY — do NOT generate our own!
    const vUrl = vouchers[0].url;
    voucherInfo = { type: 'OFFICIAL_SUPPLIER_PDF', url: vUrl, allUrls: vouchers.map((v) => v.url) };
    try {
      const pdfRes = await axios.get(vUrl, { responseType: 'arraybuffer', timeout: 20000 });
      const pdfPath = path.join(OUT_DIR, `Test3_Official_HBX_Voucher_${reference.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
      fs.writeFileSync(pdfPath, Buffer.from(pdfRes.data));
      voucherInfo.savedFile = pdfPath;
      console.log(`📄 Downloaded official HBX PDF voucher -> ${pdfPath}`);
    } catch (dlErr) {
      console.warn(`⚠️ Official PDF URL recorded (download skipped): ${dlErr.message}`);
    }
  } else {
    const pdfFile = `${mode === 'standard' ? 'Test1' : mode === 'session_lang' ? 'Test2' : mode === 'questions' ? 'Test4' : 'Test3'}_Voucher_${reference.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
    const paxSummary = paxes.map((p) => (p.age >= 18 ? 'Adult' : `Child (${p.age})`)).join(', ');
    const pdfPath = generateActivityVoucherPdf(pdfFile, {
      reference,
      status: bk.status || 'CONFIRMED',
      activityName: actRS.name || chosen.act.name,
      modalityName: actRS.modality?.name || chosen.mod.name,
      creationDate: bk.creationDate,
      dateFrom: actRS.dateFrom || opDate,
      dateTo: actRS.dateTo || opDate,
      holderName: `${bk.holder?.name || 'Zeeshan'} ${bk.holder?.surname || 'Test'}`,
      paxSummary,
      session: chosen.session ? `${chosen.session.name || ''} (${chosen.session.code || ''})`.trim() : '',
      language: chosen.language ? `${chosen.language.description || chosen.language.code || ''}` : '',
      answersSummary: answers.length > 0 ? answers.map((a) => `${a.question.code}: ${a.answer}`).join(' | ') : '',
      supplierName: actRS.supplier?.name || 'Hotelbeds',
      supplierVat: actRS.supplier?.vatNumber || '',
      remarks: (actRS.comments || []).map((c) => c.text || c),
    });
    voucherInfo = { type: 'GENERATED_TELITRIP_VOUCHER', savedFile: pdfPath };
    console.log(`📄 Generated voucher PDF -> ${pdfPath}`);
  }

  // Wait briefly for HBX TEST sandbox DB replication before GET / DELETE
  await new Promise((r) => setTimeout(r, 2500));

  // Booking Detail call (with retry on transient TEST sandbox replication 404)
  let getDetailLog = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    getDetailLog = await hbxCall('GET', `/bookings/en/${encodeURIComponent(reference)}`);
    logs.push(getDetailLog);
    if (getDetailLog.responseStatus === 200 || attempt === 3) break;
    console.log(`↻ HBX TEST Booking Detail returned ${getDetailLog.responseStatus} (attempt ${attempt}/3), retrying in 2.5s...`);
    await new Promise((r) => setTimeout(r, 2500));
  }
  console.log(`ℹ️ Booking Detail status: ${getDetailLog.responseStatus}`);

  // Cancel booking (with retry on transient TEST sandbox 400/404 replication lag)
  let cancelLog = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    cancelLog = await hbxCall('DELETE', `/bookings/en/${encodeURIComponent(reference)}?cancellationFlag=true`);
    logs.push(cancelLog);
    const bodyStr = JSON.stringify(cancelLog.responseBody || '');
    const retryable = (cancelLog.responseStatus === 404 || cancelLog.responseStatus === 400) && /cannot be retrieved|can't be retrieved|NOTFOUND/i.test(bodyStr);
    if (cancelLog.responseStatus === 200 || !retryable || attempt === 3) break;
    console.log(`↻ HBX TEST Cancel returned ${cancelLog.responseStatus} (attempt ${attempt}/3), retrying in 2.5s...`);
    await new Promise((r) => setTimeout(r, 2500));
  }
  const cancelStatus = cancelLog.responseBody?.booking?.status || (cancelLog.responseStatus === 200 ? 'CANCELLED' : `HTTP_${cancelLog.responseStatus}`);
  console.log(`🗑️ Cancel status: ${cancelStatus}`);

  const report = {
    name,
    status: 'COMPLETED',
    destination,
    activityCode: chosen.act.code,
    activityName: chosen.act.name,
    modalityName: chosen.mod.name,
    bookingReference: reference,
    cancelStatus,
    session: chosen.session || null,
    language: chosen.language || null,
    questionsAnswered: answers,
    voucherInfo,
    logs,
  };
  fs.writeFileSync(path.join(OUT_DIR, filename), JSON.stringify(report, null, 2));
  return report;
}

async function main() {
  console.log(`🚀 Running Hotelbeds Activities Certification Tests against ${BASE_URL}`);
  console.log(`📅 Dates: ${FROM_DATE} -> ${TO_DATE}`);
  console.log(`📂 Output: ${OUT_DIR}`);

  const rawArgs = process.argv.slice(2).map((a) => a.toLowerCase());
  const forceRun = rawArgs.includes('--force');
  const testArgs = rawArgs.filter((a) => !a.startsWith('--'));
  const argSet = new Set(testArgs);
  const shouldRun = (id) => argSet.size === 0 || argSet.has(id);
  const skipExisting = !forceRun;

  if (shouldRun('test1')) {
    const t1 = await runTest({
      name: 'Test 1 — Standard purchase and cancellation (BCN)',
      filename: 'test1_standard_bcn.json',
      destination: 'BCN',
      mode: 'standard',
      paxes: [{ age: 30 }, { age: 28 }, { age: 8 }],
      skipOverwriteIfCompleted: skipExisting,
    });
    if (t1.aborted) process.exit(2);
  }

  if (shouldRun('test2')) {
    await runTest({
      name: 'Test 2 — Booking with sessions and languages (LON)',
      filename: 'test2_sessions_languages_lon.json',
      destination: 'LON',
      preferredCodes: ['E-U02-A0ABNO0084'],
      mode: 'session_lang',
      paxes: [{ age: 30 }, { age: 28 }],
      skipOverwriteIfCompleted: skipExisting,
    });
  }

  if (shouldRun('test3')) {
    await runTest({
      name: 'Test 3 — Direct integration product (PDF voucher, BCN)',
      filename: 'test3_direct_integration_bcn.json',
      destination: 'BCN',
      preferredCodes: ['E-E10-ACUARIOBCN'],
      mode: 'direct',
      paxes: [{ age: 30 }],
      skipOverwriteIfCompleted: skipExisting,
    });
  }

  if (shouldRun('test4')) {
    let t4 = await runTest({
      name: 'Test 4 — Booking with mandatory questions (BCN)',
      filename: 'test4_mandatory_questions.json',
      destination: 'BCN',
      preferredCodes: ['E-E10-BALLONCOMP'],
      mode: 'questions',
      paxes: [{ age: 30 }, { age: 28 }],
      skipOverwriteIfCompleted: skipExisting,
    });
    if (t4.status !== 'COMPLETED') {
      console.log('ℹ️ Retrying Test 4 with GRX (E-E10-MORNALHGEN)...');
      t4 = await runTest({
        name: 'Test 4 — Booking with mandatory questions (GRX)',
        filename: 'test4_mandatory_questions.json',
        destination: 'GRX',
        preferredCodes: ['E-E10-MORNALHGEN'],
        mode: 'questions',
        paxes: [{ age: 30 }, { age: 28 }],
        skipOverwriteIfCompleted: false,
      });
    }
    if (t4.status === 'NO_SUITABLE_PRODUCT') {
      console.log('ℹ️ Retrying Test 4 with BCN fallback activity with required questions...');
      await runTest({
        name: 'Test 4 — Booking with mandatory questions (BCN fallback)',
        filename: 'test4_mandatory_questions.json',
        destination: 'BCN',
        preferredCodes: ['E-E10-BALLONCOMP', 'E-E10-A0VFNO0029'],
        mode: 'questions',
        paxes: [{ age: 30 }, { age: 28 }],
        allowFallbackQuestionCode: true,
        skipOverwriteIfCompleted: false,
      });
    }
  }

  // Always rebuild combined summary strictly from the actual saved test JSON files
  const files = [
    'test1_standard_bcn.json',
    'test2_sessions_languages_lon.json',
    'test3_direct_integration_bcn.json',
    'test4_mandatory_questions.json',
  ];
  const results = [];
  for (const f of files) {
    const p = path.join(OUT_DIR, f);
    if (!fs.existsSync(p)) continue;
    const d = JSON.parse(fs.readFileSync(p, 'utf8'));
    results.push({
      file: f,
      name: d.name,
      status: d.status,
      destination: d.destination || null,
      activityCode: d.activityCode || null,
      activityName: d.activityName || null,
      bookingReference: d.bookingReference || null,
      cancelStatus: d.cancelStatus || null,
      steps: (d.logs || []).map((l) => ({ step: l.step, status: l.responseStatus })),
      voucherInfo: d.voucherInfo || null,
    });
  }

  const combinedPath = path.join(OUT_DIR, 'activities_certification_logs.json');
  fs.writeFileSync(combinedPath, JSON.stringify({ generatedAt: new Date().toISOString(), environment: 'TEST', baseUrl: BASE_URL, from: FROM_DATE, to: TO_DATE, results }, null, 2));

  console.log('\n================ CERTIFICATION SUMMARY ================');
  for (const r of results) {
    console.log(`- ${r.name}: ${r.status} | code=${r.activityCode || '-'} | ref=${r.bookingReference || '-'} | cancel=${r.cancelStatus || '-'} | steps=${r.steps.length}`);
  }
  console.log(`Saved combined summary to: ${combinedPath}`);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
