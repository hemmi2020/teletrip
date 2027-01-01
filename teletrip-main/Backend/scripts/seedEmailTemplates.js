const mongoose = require('mongoose');
const EmailTemplate = require('../models/emailTemplate.model');
const SystemSettings = require('../models/systemsetting.model');
const emailTemplates = require('../templates/email.templates');
const { defaultTemplateDefinitions } = emailTemplates;
const DESIGN_VERSION_KEY = 'email_templates_design_version';
const TARGET_DESIGN_VERSION = emailTemplates.TEMPLATE_DESIGN_VERSION || 'v2-booking-com-corporate';

/**
 * Seeds all Telitrip system email templates into MongoDB.
 * Upserts only missing slugs by default (preserving admin customizations);
 * pass { overwriteExisting: true } to reset all system templates to defaults.
 */
async function seedEmailTemplates({ overwriteExisting = false } = {}) {
  let created = 0;
  let skipped = 0;
  let updated = 0;

  for (const templateDef of defaultTemplateDefinitions) {
    if (overwriteExisting) {
      const res = await EmailTemplate.updateOne(
        { slug: templateDef.slug },
        {
          $set: {
            name: templateDef.name,
            category: templateDef.category,
            subject: templateDef.subject,
            htmlContent: templateDef.htmlContent,
            textContent: templateDef.textContent,
            variables: templateDef.variables,
            sampleData: templateDef.sampleData,
            isDefault: true,
            isActive: true,
            isDeleted: false
          }
        },
        { upsert: true }
      );
      if (res.upsertedCount > 0) created++;
      else updated++;
    } else {
      const result = await EmailTemplate.updateOne(
        { slug: templateDef.slug },
        {
          $setOnInsert: {
            name: templateDef.name,
            slug: templateDef.slug,
            category: templateDef.category,
            subject: templateDef.subject,
            htmlContent: templateDef.htmlContent,
            textContent: templateDef.textContent,
            variables: templateDef.variables,
            sampleData: templateDef.sampleData,
            isDefault: true,
            isActive: true,
            isDeleted: false,
            version: 1,
            metadata: { sendCount: 0 }
          }
        },
        { upsert: true }
      );
      if (result.upsertedCount > 0) created++;
      else skipped++;
    }
  }

  return { created, skipped, updated };
}

/**
 * One-time versioned auto-sync: upgrades existing MongoDB CMS templates
 * to the new Variant A (Booking.com Classic Corporate) design once per version.
 */
async function syncEmailTemplatesIfNeeded() {
  try {
    const marker = await SystemSettings.findOne({ key: DESIGN_VERSION_KEY }).lean();
    if (marker?.value?.version === TARGET_DESIGN_VERSION) {
      return { skipped: true, version: TARGET_DESIGN_VERSION };
    }
    const result = await seedEmailTemplates({ overwriteExisting: true });
    await SystemSettings.findOneAndUpdate(
      { key: DESIGN_VERSION_KEY },
      {
        key: DESIGN_VERSION_KEY,
        value: { version: TARGET_DESIGN_VERSION, syncedAt: new Date().toISOString(), ...result }
      },
      { upsert: true }
    );
    console.log(`[EMAIL-TEMPLATES] Auto-synced ${result.created} created, ${result.updated} updated to ${TARGET_DESIGN_VERSION}`);
    return { skipped: false, version: TARGET_DESIGN_VERSION, ...result };
  } catch (err) {
    console.warn('[EMAIL-TEMPLATES] Auto-sync warning:', err.message);
    return { error: err.message };
  }
}

if (require.main === module) {
  const connectToDb = require('../db/db');
  connectToDb();

  mongoose.connection.once('open', async () => {
    try {
      console.log('Seeding Telitrip email templates...');
      const result = await seedEmailTemplates();
      console.log(`Seed complete: ${result.created} created, ${result.skipped} skipped.`);
    } catch (err) {
      console.error('Seed failed:', err);
    } finally {
      await mongoose.connection.close();
      process.exit(0);
    }
  });

  mongoose.connection.on('error', (err) => {
    console.error('MongoDB connection error:', err);
    process.exit(1);
  });
}

module.exports = { seedEmailTemplates, syncEmailTemplatesIfNeeded, defaultTemplateDefinitions };
