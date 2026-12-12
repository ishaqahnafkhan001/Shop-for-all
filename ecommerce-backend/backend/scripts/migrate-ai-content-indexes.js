// The former CLI no longer accepts apply. Programmatic callers use the same
// versioned ledger, preflight and complete manifest as the migration runner.
const mongoose = require('mongoose');
const models = [require('../models/AiContentHistory'), require('../models/AiCampaignDraft')];
const migrate = async ({ apply = false } = {}) => {
    const planned = models.map(Model => ({ collection: Model.collection.name, indexes: Model.schema.indexes() }));
    if (apply) {
        const { migrate: applySchema } = require('../migrations/schema');
        const report = await applySchema(mongoose.connection.db, { apply: true });
        if (report.blocked.length || report.retained.length || report.missing.length) throw new Error('SCHEMA_REVIEW_REQUIRED');
    }
    return { applied: apply, planned };
};
if (require.main === module) (async () => {
    if (process.argv.includes('--apply')) throw new Error('Use the versioned migrate:schema command.');
    if (!process.env.AI_MIGRATION_MONGO_URI) throw new Error('Set AI_MIGRATION_MONGO_URI explicitly for the reviewed target.');
    await mongoose.connect(process.env.AI_MIGRATION_MONGO_URI, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 5000 });
    console.log(JSON.stringify(await migrate(), null, 2));
})().catch(() => { console.error('AI content inspection failed. Use the versioned migrate:schema command to apply.'); process.exitCode = 1; }).finally(() => mongoose.disconnect());
module.exports = { migrate };
