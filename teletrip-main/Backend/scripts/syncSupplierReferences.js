/**
 * One-time safe migration script to backfill booking.bookingReference
 * with the canonical Hotelbeds supplier reference for existing bookings.
 *
 * Usage:
 *   node scripts/syncSupplierReferences.js          (dry run)
 *   node scripts/syncSupplierReferences.js --apply  (apply updates)
 */
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const Booking = require('../models/booking.model');
const { getSupplierReference } = require('../utils/bookingRef.util');

dotenv.config();

const APPLY = process.argv.includes('--apply');

async function run() {
  const uri = process.env.DB_CONNECT || process.env.MONGODB_URI;
  if (!uri) {
    console.error('Missing DB_CONNECT / MONGODB_URI in environment.');
    process.exit(1);
  }
  await mongoose.connect(uri);

  const bookings = await Booking.find({}).lean();
  let scanned = 0;
  let updated = 0;
  let skippedCollision = 0;

  for (const b of bookings) {
    scanned++;
    const supplierRef = getSupplierReference(b);
    if (!supplierRef || supplierRef === b.bookingReference) continue;

    const collision = await Booking.findOne({ bookingReference: supplierRef, _id: { $ne: b._id } }).lean();
    if (collision) {
      console.warn(`[SKIP COLLISION] Booking ${b._id}: ${b.bookingReference} -> ${supplierRef} already used by ${collision._id}`);
      skippedCollision++;
      continue;
    }

    if (APPLY) {
      await Booking.updateOne({ _id: b._id }, { $set: { bookingReference: supplierRef } });
      console.log(`[UPDATED] ${b._id}: ${b.bookingReference} -> ${supplierRef}`);
    } else {
      console.log(`[DRY RUN] ${b._id}: ${b.bookingReference} -> ${supplierRef}`);
    }
    updated++;
  }

  console.log(`\nDone (${APPLY ? 'APPLIED' : 'DRY RUN'}). Scanned: ${scanned}, ${APPLY ? 'Updated' : 'Would update'}: ${updated}, Collisions skipped: ${skippedCollision}`);
  await mongoose.disconnect();
}

run().catch((err) => {
  console.error('Migration error:', err);
  process.exit(1);
});
