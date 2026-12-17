const mongoose = require('mongoose');
const EmailTemplate = require('../models/emailTemplate.model');
const { defaultTemplateDefinitions } = require('../templates/email.templates');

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

module.exports = { seedEmailTemplates, defaultTemplateDefinitions };
