const mongoose = require('mongoose');
require('dotenv').config();

const VendorPlan = require('../models/VendorPlan');
const {
    PLAN_CONFIG_VERSION,
    PLAN_DEFINITIONS
} = require('../config/subscriptionPlans');
const {
    assertValidPlanCapabilityMatrix
} = require('../config/subscriptionFeatures');

// Read paths accept historical labels. Never infer a plan for a write from a
// substring or fallback. Resolve all aliases before the first seed operation.
const collectExistingPlans = async () => {
    const bySlug = new Map();
    const definitions = Object.values(PLAN_DEFINITIONS);
    for (const row of await VendorPlan.find({}).lean()) {
        const name = String(row.name || '').trim().toLowerCase();
        const slug = String(row.slug ?? '').trim().toLowerCase();
        const named = definitions.find(plan => plan.name.toLowerCase() === name);
        const keyed = definitions.find(plan => plan.slug === slug);
        const match = slug ? keyed : named;
        if (!match || (named && named !== match)) {
            throw new Error('Unrecognized or conflicting plan alias. Review stored plan names and slugs before synchronization.');
        }
        if (bySlug.has(match.slug)) {
            throw new Error('Duplicate legacy plan records found for ' + match.name + '. Resolve them before synchronization.');
        }
        bySlug.set(match.slug, row);
    }
    return bySlug;
};

const buildPlanUpdate = (plan, existing = null, now = new Date()) => {
    const existingLimits = existing?.limits || {};
    const limits = {
        ...plan.limits,
        ...existingLimits
    };
    const configIsCurrent = Number(existing?.planConfigVersion) === PLAN_CONFIG_VERSION;
    return {
        name: plan.name,
        slug: plan.slug,
        monthlyPrice: existing?.monthlyPrice ?? plan.monthlyPrice,
        yearlyPrice: existing?.yearlyPrice ?? existing?.annualPrice ?? plan.yearlyPrice,
        currency: existing?.currency || plan.currency,
        productLimit: limits.productCount,
        staffLimit: limits.staffAccounts,
        limits,
        // A version bump applies security defaults once; current-version edits remain intentional.
        features: configIsCurrent
            ? { ...plan.features, ...(existing?.features || {}) }
            : { ...plan.features },
        storeBuilderAccess: configIsCurrent
            ? existing?.storeBuilderAccess || plan.storeBuilderAccess
            : plan.storeBuilderAccess,
        storeBuilderCapabilities: configIsCurrent
            ? { ...plan.storeBuilderCapabilities, ...(existing?.storeBuilderCapabilities || {}) }
            : { ...plan.storeBuilderCapabilities },
        badgeEligible: configIsCurrent
            ? existing?.badgeEligible ?? plan.badgeEligible
            : plan.badgeEligible,
        prioritySupport: configIsCurrent
            ? existing?.prioritySupport ?? plan.prioritySupport
            : plan.prioritySupport,
        isActive: existing?.isActive === undefined ? true : existing.isActive,
        planConfigVersion: PLAN_CONFIG_VERSION,
        lastSyncedAt: now
    };
};

// Sync is an explicit operator action. Protect concurrent administrator edits
// and invalidate in-flight admissions even when preserving the rollout revision.
async function synchronizeExisting(existing, fields) {
    await mongoose.connection.transaction(async session => {
        if (!await VendorPlan.writeDefinition(existing, fields, session, { sync: true })) {
            throw Error('The plan changed during synchronization. Inspect current terms before retrying.');
        }
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary' });
}

const syncSubscriptionPlans = async ({ dryRun = false, logger = console } = {}) => {
    assertValidPlanCapabilityMatrix(PLAN_DEFINITIONS);
    const now = new Date();
    const summary = { created: 0, updated: 0, unchanged: 0, dryRun, planConfigVersion: PLAN_CONFIG_VERSION };

    const existingRecords = await collectExistingPlans();
    for (const plan of Object.values(PLAN_DEFINITIONS)) {
        const existing = existingRecords.get(plan.slug) || null;
        if (dryRun) {
            logger.log(`${plan.slug}: ${existing ? `update ${existing._id}` : 'create'}`);
            continue;
        }

        const update = buildPlanUpdate(plan, existing, now);
        if (existing) {
            await synchronizeExisting(existing, update);
            summary.updated += 1;
        } else {
            try {
                await VendorPlan.create(update);
                summary.created += 1;
            } catch (error) {
                if (error?.code !== 11000) throw error;

                // Another explicit seed can have inserted the canonical slug.
                const concurrent = await VendorPlan.findOne({ slug: plan.slug }).lean();
                if (!concurrent) throw error;
                await synchronizeExisting(concurrent, buildPlanUpdate(plan, concurrent, now));
                summary.updated += 1;
            }
        }
    }

    return summary;
};

const runCli = async () => {
    if (!process.env.MONGO_URI && !process.env.MONGODB_URI) {
        throw new Error('MONGO_URI is required');
    }
    await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI, { autoIndex: false, autoCreate: false });
    const dryRun = process.argv.includes('--dry-run');
    if (!dryRun) await require('../migrations/schema').verifyRuntime(mongoose.connection.db);
    const summary = await syncSubscriptionPlans({ dryRun });
    console.log(dryRun
        ? 'Subscription plan dry run completed; no records changed.'
        : `Subscription plans synchronized at configuration version ${summary.planConfigVersion}.`);
    await mongoose.disconnect();
};

if (require.main === module) {
    runCli().catch(async (error) => {
        console.error('Subscription plan synchronization failed:', error.message);
        await mongoose.disconnect().catch(() => {});
        process.exitCode = 1;
    });
}

module.exports = {
    buildPlanUpdate,
    syncSubscriptionPlans
};
