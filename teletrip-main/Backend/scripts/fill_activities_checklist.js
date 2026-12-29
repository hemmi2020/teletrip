/**
 * Populates D:\www\telitrip\Certification\Certification Points Activities.xlsx
 * preserving original formatting and saving to:
 *   D:\www\telitrip\Certification\Certification Points Activities - Completed.xlsx
 */
const ExcelJS = require('exceljs');
const path = require('path');

const CERT_DIR = path.resolve(__dirname, '../../../../Certification');
const INPUT_FILE = path.join(CERT_DIR, 'Certification Points Activities.xlsx');
const OUTPUT_FILE = path.join(CERT_DIR, 'Certification Points Activities - Completed.xlsx');

const ANSWERS = {
  // WORKFLOW
  '1.1': ['No', 'We do NOT discard activities with mandatory questions; our frontend displays and collects all required answers and sends them in PUT /bookings.'],
  '1.2': ['Yes', 'Standard flow implemented: 1) POST /activities (Availability), 2) POST /activities/details/full (Details), 3) PUT /bookings (Booking Confirmation).'],
  '1.3': ['Yes', 'JSON APItude Activities API v3.0 (Accept: application/json, Accept-Encoding: gzip).'],
  '1.4': ['Yes', '1-step confirmation flow (PUT /bookings). We also implemented 2-step (preconfirm & reconfirm) endpoints in our backend service.'],
  '1.5': ['Yes', 'DELETE /bookings/{language}/{reference}?cancellationFlag=true is implemented and accessible from Admin CMS and Customer flows.'],
  '1.6': ['Yes', 'Yes — our Activity modal reads and filters rateDetails[].sessions and rateDetails[].languages and passes the selected rateKey on confirmation.'],
  '1.7': ['Yes', 'Details Full request (POST /activities/details/full), with automatic fallback to simple GET /activities/{code}/details if needed.'],
  '1.8': ['Yes', 'GET /bookings/{language}/{reference} is implemented (Backend/routes/activity.route.js).'],
  '1.9': ['Yes', 'GET /bookings?from=...&to=...&start=...&end=...&language=... is implemented (Backend/routes/activity.route.js).'],

  // AVAILABILITY, CHECKRATE AND CONFIRMATION
  '2.1': ['Yes', 'Yes — search form captures adults, children, and child ages and maps them to the paxes[] array in POST /activities.'],
  '2.2': ['Yes', 'DESTINATION and KEYWORDS filters are currently used in POST /activities search requests.'],
  '2.3': ['Yes', 'Contract remarks, rate comments, and redeem info are returned and displayed in the Activity Details modal, Checkout, and Voucher.'],
  '2.4': ['Yes', 'We read currency from the API response (currency/currencyId) and convert transparently to customer retail PKR with live exchange rates.'],
  '2.5': ['Yes', 'Both activity description and modality details/inclusions are displayed from the Content/Details API responses.'],
  '2.6': ['Yes', 'Yes — search queries use a multi-day date range (from/to) so customers receive all relevant available products.'],
  '2.7': ['Yes', 'Cancellation policies are displayed before booking confirmation in both the Activity modal and Checkout page.'],
  '2.8': ['Yes', 'Both full activity name and selected modality name are shown in results, detail modal, checkout, dashboards, and voucher.'],
  '2.9': ['Yes', 'Activity features, inclusions, and highlights are extracted from featureGroups and displayed in the Overview & Inclusions tab.'],
  '2.10': ['Yes', 'Separate Adult and Child pricing is displayed for each modality package in the Activity modal.'],
  '2.11': ['Yes', 'Available operation dates are shown as selectable date chips in the Activity modal.'],
  '2.12': ['Yes', 'Mandatory questions from modalities[].questions are rendered as required inputs before allowing Add to Cart / booking.'],
  '2.13': ['Yes', 'Total final price paid is shown at Checkout, Confirmation page, Customer Dashboard, and Voucher.'],
  '2.14': ['Yes', 'We handle pricing amounts strictly from the API response without altering supplier binding constraints (B2C channel).'],
  '2.15': ['Yes', 'Selected service date (from/to) is displayed in Checkout, Dashboards, and on the Voucher.'],
  '2.16': ['Yes', 'Currency tag is dynamically parsed from the API response before conversion.'],

  // CONTENT
  '3.1': ['Yes', 'Live on-demand mapping by Hotelbeds activity code, modality code, and destination code with caching.'],
  '3.2': ['No', 'We use live Activities Content API endpoints rather than batch portfolio caching.'],
  '3.3': ['Yes', 'Yes — 100% Hotelbeds / Bedsonline exclusive supplier; no other activity suppliers are connected.'],
  '3.4': ['Yes', 'Countries, destinations, currencies, languages, and segments Content API routes are all implemented under /api/activity-content.'],
  '3.5': ['Yes', 'Images from Hotelbeds Content API media.images are displayed throughout search results, detail modal, and checkout.'],
  '3.6': ['Yes', 'Activity descriptions are displayed on search results, the detail modal, and overview tab.'],
  '3.7': ['Yes', 'Adult per-person pricing is clearly displayed on cards and inside the package selector.'],

  // VOUCHER
  '4.1': ['Yes', 'Yes — we generate a branded Telitrip Activity Voucher only for non-direct products where Hotelbeds does not return vouchers[].'],
  '4.2': ['Yes', 'Hotelbeds booking reference is prominently displayed on the voucher header and footer.'],
  '4.3': ['Yes', 'Full activity name is displayed in the voucher hero section.'],
  '4.4': ['Yes', 'Booking confirmation date (creationDate) is displayed on the voucher.'],
  '4.5': ['Yes', 'Lead passenger name is displayed on the voucher.'],
  '4.6': ['Yes', 'Service dates (from and to) are displayed on the voucher.'],
  '4.7': ['Yes', 'Selected modality name is displayed on the voucher.'],
  '4.8': ['Yes', 'Total Adults, Children, and Children ages are displayed on the voucher.'],
  '4.9': ['Yes', 'Contract remarks and redeem instructions are displayed on the voucher.'],
  '4.10': ['Yes', 'Supplier name and VAT number (when returned by API) are shown in the Supplier & Payment Notice section.'],
  '4.11': ['Yes', 'Mandatory text "Bookable and payable through Hotelbeds." is included in the voucher footer.'],
  '4.12': ['Yes', 'Strictly enforced — when vouchers[] is returned in confirmation RS (direct integration), our voucher view shows ONLY the official supplier PDF voucher link(s) and does NOT generate a custom voucher.'],
};

async function main() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(INPUT_FILE);
  const ws = wb.getWorksheet('Checklist');
  if (!ws) throw new Error('Checklist sheet not found');

  let updated = 0;
  ws.eachRow((row, rowNumber) => {
    const key = String(row.getCell(1).value ?? '').trim();
    // Normalize Excel number formats like 3.1 -> "3.1" or 4.1 -> "4.1"
    const normalized = key.replace(/(\.\d)0$/, '$1');
    const answer = ANSWERS[key] || ANSWERS[normalized];
    if (answer) {
      row.getCell(3).value = answer[0];
      row.getCell(4).value = answer[1];
      updated++;
    }
  });

  await wb.xlsx.writeFile(OUTPUT_FILE);
  console.log(`✅ Updated ${updated} checklist rows -> ${OUTPUT_FILE}`);
}

main().catch((err) => {
  console.error('Failed to fill Excel checklist:', err);
  process.exit(1);
});
