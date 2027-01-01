/**
 * Populates d:\www\telitrip\teletrip\Certification Points Transfers.xlsx
 * preserving original formatting and saving to:
 *   D:\www\telitrip\Certification\Certification Points Transfers - Completed.xlsx
 */
const ExcelJS = require('exceljs');
const fs = require('fs');
const path = require('path');

const INPUT_FILE = path.resolve('d:/www/telitrip/teletrip/Certification Points Transfers.xlsx');
const OUTPUT_DIR = path.resolve('D:/www/telitrip/Certification');
const OUTPUT_FILE = path.join(OUTPUT_DIR, 'Certification Points Transfers - Completed.xlsx');

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

const ANSWERS = {
  // WORKFLOW (rows 38–44)
  '1.1': ['Yes', 'GET /bookings/{language}/reference/{reference} is implemented in Backend/services/hotelbedsTransfersService.js and exposed via GET /api/transfers/bookings/:reference.'],
  '1.2': ['Yes', 'GET /bookings/{language}?fromDate=...&toDate=...&dateType=... is implemented and exposed via GET /api/transfers/bookings/hbx-list.'],
  '1.3': ['Yes', 'We support ATLAS (hotel ID), IATA (airport), GIATA, PORT (cruise port), and STATION (train station) availability searches.'],
  '1.4': ['Yes', 'Dynamic mapping by location type & code (ATLAS, IATA, GIATA, PORT, STATION) via our curated transferLocations.json index and live Hotelbeds search responses.'],
  '1.5': ['Yes', 'We read price.currencyId directly from every Hotelbeds Transfers API response and convert transparently to customer retail PKR with live exchange rates.'],
  '1.6': ['Yes', 'Vehicle images from content.images[].url are displayed on Transfer search result cards, the detail modal, and checkout.'],
  '1.7': ['Yes', 'When pickupInformation.pickup.checkPickup.mustCheckPickupTime is true, we display the exact checkpickup.com URL and hoursBeforeConsultingPickupTime notice in the modal, checkout, and voucher.'],

  // AVAILABILITY, DETAILS AND CONFIRMATION (rows 47–62)
  '2.1': ['Yes', 'content.transferRemarks are extracted and shown in the Transfer detail modal, checkout summary, and Official Transfer Voucher.'],
  '2.2': ['Yes', 'cancellationPolicies[] are displayed before booking confirmation on result cards, the detail modal, and checkout.'],
  '2.3': ['Yes', 'Cancellation policy deadlines are displayed explicitly based on the destination date/time returned by Hotelbeds.'],
  '2.4': ['Yes', 'Transfer type (PRIVATE / SHARED) is prominently shown as a badge on every card, detail modal, and voucher.'],
  '2.5': ['Yes', 'Vehicle type (vehicle.name — Car, Minivan, Coach, etc.) is displayed on cards, modal, checkout, dashboard, and voucher.'],
  '2.6': ['Yes', 'Transfer category (category.name — Standard, Premium, Luxury, etc.) is shown on cards, modal, checkout, dashboard, and voucher.'],
  '2.7': ['Yes', 'Full pickupInformation including pickup address and pickup.description is displayed in the detail modal, checkout, and voucher.'],
  '2.8': ['No', 'We perform real-time on-demand availability searches per user query (we do not scrape or bulk-scan availability).'],
  '2.9': ['Yes', 'Adults, children, and infants counts are all captured in the search form and sent in the Hotelbeds availability path /{adults}/{children}/{infants}.'],
  '2.10': ['Yes', 'Both One-Way (Arrival or Departure) and Round-Trip (separate IN + OUT availability calls confirmed together in a single POST /bookings request) are supported.'],
  '2.11': ['Yes', 'content.transferDetailInfo[] (waiting times, duration, luggage limits, etc.) is displayed in the Transfer detail modal and on the voucher.'],
  '2.12': ['Yes', 'Lead passenger (holder: name, surname, email, phone) is collected at checkout and sent in every POST /bookings request.'],
  '2.13': ['Yes', 'Optional client remark and welcomeMessage fields are supported in buildHbxBookingPayload() and sent in POST /bookings.'],
  '2.14': ['Yes', 'transferDetails[] (FLIGHT, TRAIN, CRUISE type, direction, code, and companyName) are collected and forwarded to Hotelbeds in POST /bookings.'],
  '2.15': ['No', 'We currently use ATLAS, IATA, GIATA, PORT, and STATION searches (GPS pickup/dropoff search is not yet enabled in the UI).'],
  '2.16': ['Yes', 'price.currencyId is dynamically parsed from every API response before applying exchange rate conversion.'],

  // CONTENT (row 65)
  '3.1': ['Yes', 'Live on-demand content is read directly from the Transfer API availability/booking responses; static location index is refreshed manually as needed.'],

  // VOUCHER (rows 68–79)
  '4.1': ['Yes', 'Mandatory legal notice "Bookable and payable through Hotelbeds." is displayed in the footer of every Official Transfer Voucher.'],
  '4.2': ['Yes', 'We generate our own branded Telitrip Official Transfer Voucher (BookingVoucher.jsx) populated strictly from the Hotelbeds booking confirmation response.'],
  '4.3': ['Yes', 'Full transfer detail information (vehicle, category, type, waiting times, luggage info, remarks) is rendered on the voucher.'],
  '4.4': ['Yes', 'checkpickup.com confirmation URL and hoursBeforeConsultingPickupTime are highlighted in a prominent warning box whenever mustCheckPickupTime is true.'],
  '4.5': ['Yes', 'Hotelbeds booking reference is prominently displayed in the voucher header and legal footer.'],
  '4.6': ['Yes', 'Full service name (transferType, vehicle name, category, and direction) is displayed for every leg on the voucher.'],
  '4.7': ['Yes', 'Booking confirmation date (creationDate) is displayed on the voucher.'],
  '4.8': ['Yes', 'Lead passenger (header pax) name and contact details are displayed on the voucher.'],
  '4.9': ['Yes', 'From and To locations (description & code) are displayed for every leg on the voucher.'],
  '4.10': ['Yes', 'Passenger distribution (Adults, Children, Infants) is displayed on the voucher.'],
  '4.11': ['Yes', 'Full pickupInformation including pickup address and pickup.description is displayed on the voucher.'],
  '4.12': ['Yes', 'Service date and pickup time (or checkpickup.com instruction when TBD) are displayed for every leg on the voucher.'],
};

async function main() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(INPUT_FILE);
  const ws = wb.getWorksheet('Check list') || wb.worksheets[0];

  let updated = 0;
  ws.eachRow((row) => {
    const rawKey = row.getCell(2).value;
    if (rawKey == null) return;
    const key = String(rawKey).trim();
    if (ANSWERS[key]) {
      const [checked, comment] = ANSWERS[key];
      const cellD = row.getCell(4);
      const cellE = row.getCell(5);
      cellD.value = checked;
      cellE.value = comment;
      cellD.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cellE.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      updated++;
    }
  });

  await wb.xlsx.writeFile(OUTPUT_FILE);
  console.log(`✅ Updated ${updated} checklist rows -> ${OUTPUT_FILE}`);
}

main().catch((err) => {
  console.error('❌ Failed to fill checklist:', err);
  process.exit(1);
});
