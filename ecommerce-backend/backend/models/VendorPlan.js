const mongoose = require('mongoose');
const Fence = require('./PlanCheckoutFence');
const { version: fenceVersion } = require('../config/planCheckoutFences');
const { PLAN_ORDER } = require('../config/subscriptionPlans');

const vendorPlanSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },
    slug: {
        type: String,
        trim: true,
        lowercase: true,
        required: true,
        enum: PLAN_ORDER
    },
    monthlyPrice: {
        type: Number,
        default: 0
    },
    yearlyPrice: {
        type: Number,
        default: 0
    },
    productLimit: {
        type: Number,
        default: 100
    },
    staffLimit: {
        type: Number,
        default: 1
    },
    currency: { type: String, trim: true, uppercase: true, default: 'BDT' },
    limits: {
        aiProductCreationsPerWeek: { type: Number, min: 0, default: 10 },
        imagesPerProduct: { type: Number, min: 1, max: 30, default: 5 },
        staffAccounts: { type: Number, min: 0, default: 1 },
        productCount: { type: Number, min: 0, default: 100 },
        activityLogRetentionDays: { type: Number, min: 7, max: 3650, default: 7 }
    },
    features: {
        aiProductCreation: { type: Boolean, default: false },
        storeBuilder: { type: Boolean, default: false },
        homepageSeo: { type: Boolean, default: false },
        coupons: { type: Boolean, default: false },
        analytics: { type: Boolean, default: false },
        dashboardTopProducts: { type: Boolean, default: false },
        lowStockAlerts: { type: Boolean, default: false },
        customDomain: { type: Boolean, default: false },
        staffAccounts: { type: Boolean, default: false },
        bulkProductTools: { type: Boolean, default: false },
        growthCenter: { type: Boolean, default: false },
        aiAdGenerator: { type: Boolean, default: false },
        customerSection: { type: Boolean, default: false },
        emailCampaigns: { type: Boolean, default: false },
        trustSystem: { type: Boolean, default: false },
        publicVerifiedBadge: { type: Boolean, default: false },
        notifications: { type: Boolean, default: false },
        privacyRequests: { type: Boolean, default: false },
        activityLogs: { type: Boolean, default: false },
        scheduledProductPublishing: { type: Boolean, default: false },
        scheduledSales: { type: Boolean, default: false },
        platformBrandingRemoval: { type: Boolean, default: false }
    },
    storeBuilderAccess: {
        type: String,
        enum: ['none', 'limited', 'full'],
        default: 'limited'
    },
    storeBuilderCapabilities: {
        basicBranding: { type: Boolean, default: true },
        basicHeader: { type: Boolean, default: true },
        standardHero: { type: Boolean, default: true },
        featuredProducts: { type: Boolean, default: true },
        basicFooter: { type: Boolean, default: true },
        allProducts: { type: Boolean, default: true },
        advancedSections: { type: Boolean, default: false },
        sectionReordering: { type: Boolean, default: false },
        scheduledBanners: { type: Boolean, default: false },
        premiumLayouts: { type: Boolean, default: false },
        advancedDesign: { type: Boolean, default: false }
    },
    badgeEligible: {
        type: Boolean,
        default: false
    },
    prioritySupport: {
        type: Boolean,
        default: false
    },
    isActive: {
        type: Boolean,
        default: true
    },
    planConfigVersion: {
        type: Number,
        min: 0,
        default: 0,
        index: true
    },
    lastSyncedAt: {
        type: Date,
        default: null
    },
    rollout: { type: mongoose.Schema.Types.Mixed, default: null },
    checkoutFenceVersion: { type: Number, enum: [fenceVersion] },
    salesRevision: { type: Number, default: 0 },
    configRevision: {
        type: Number,
        min: 1,
        default: 1
    }
}, { timestamps: true });

// Share a write between a plan edit and each checkout without making all
// shops write to the plan. Bootstrap uses the original parent CAS, so two
// first orders or an edit racing first use cannot observe partial enrollment.
const coordinated = Symbol('coordinatedPlanUpdate');
const enrollment = new WeakSet();
const stamp = () => new mongoose.Types.ObjectId();
const review = () => Object.assign(Error('Plan checkout controls need review.'), {
    code: 'PLAN_REVIEW_REQUIRED', statusCode: 409
});
const revisionOf = plan => {
    if (plan.configRevision === undefined) return 0; // Legacy pre-versioned plan
    if (!Number.isSafeInteger(plan.configRevision) || plan.configRevision < 1) throw review();
    return plan.configRevision;
};

vendorPlanSchema.statics.fenceCheckout = async function (plan, shopId, session) {
    if (!session?.inTransaction()) throw review();
    const revision = revisionOf(plan);
    const planId = plan._id;
    if (plan.checkoutFenceVersion === undefined) {
        enrollment.add(session);
        try {
            const enroll = await this.updateOne({ _id: planId, slug: plan.slug,
                configRevision: plan.configRevision ?? { $exists: false }, checkoutFenceVersion: { $exists: false } },
            { $inc: { salesRevision: 1 }, $set: { checkoutFenceVersion: fenceVersion } }, { session, timestamps: false });
            if (enroll.modifiedCount !== 1) throw review();
        } finally {
            enrollment.delete(session);
        }
        try {
            await Fence.insertMany(Fence.slots.map(slot => ({ planId, slot, revision, stamp: stamp() })),
                { session, ordered: true });
        } catch (error) {
            if (error.code === 11000) throw review();
            throw error;
        }
        return;
    }
    if (plan.checkoutFenceVersion !== fenceVersion) throw review();
    const changed = await Fence.updateOne({ planId, slot: Fence.slotFor(shopId), revision },
        { $set: { stamp: stamp() } }, { session });
    if (changed.modifiedCount !== 1) throw review();
};

// Both administrator edits and the explicit synchronizer must use this path.
// The returned parent is the transactional postimage. A plan can have enrolled
// since the caller read it, without changing its commercial version.
vendorPlanSchema.statics.writeDefinition = async function (current, fields, session, { sync = false } = {}) {
    if (!session?.inTransaction() || Object.hasOwn(fields, 'checkoutFenceVersion')) throw review();
    const revision = revisionOf(current);
    const query = this.findOneAndUpdate({
        _id: current._id, __v: current.__v ?? { $exists: false },
        configRevision: current.configRevision ?? { $exists: false }
    }, { $set: fields, $inc: sync ? { __v: 1 } : { __v: 1, configRevision: 1 } },
    { returnDocument: 'after', runValidators: true, session });
    query[coordinated] = true;
    const updated = await query;
    if (!updated || updated.checkoutFenceVersion === undefined) return updated;
    if (updated.checkoutFenceVersion !== fenceVersion) throw review();
    // Every slot must be present at the old revision. Always change the stamp,
    // even on a seed synchronization preserving the rollout revision.
    const result = await Fence.updateMany({ planId: current._id, slot: { $in: Fence.slots }, revision },
        { $set: { stamp: stamp(), revision: sync ? revision : revision + 1 } }, { session });
    if (result.modifiedCount !== Fence.slots.length) throw review();
    return updated;
};

// Keep operational counters and cursor writes independent. An uncoordinated
// definition update cannot match an enrolled plan, even if enrollment races it.
vendorPlanSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate'], function () {
    this.setOptions({ runValidators: true });
    if (this[coordinated] || enrollment.has(this.getOptions().session)) return;
    const update = this.getUpdate();
    if (Array.isArray(update) || this.getOptions().upsert) throw review();
    if (Object.hasOwn(update, 'checkoutFenceVersion') || Object.entries(update).some(([op, changes]) =>
        op === '$rename' || Object.hasOwn(changes, 'checkoutFenceVersion'))) throw review();
    const operational = Object.entries(update).every(([op, changes]) =>
        ['$set', '$inc', '$setOnInsert'].includes(op) && Object.keys(changes).every(key =>
            ['salesRevision', '__v', 'updatedAt', 'createdAt'].includes(key) || key.startsWith('rollout.')));
    if (!operational) this.and([{ checkoutFenceVersion: { $exists: false } }]);
});
vendorPlanSchema.pre('save', function () {
    if (!this.isNew || this.checkoutFenceVersion !== undefined) throw review();
});
vendorPlanSchema.pre(['replaceOne', 'findOneAndReplace', 'findOneAndDelete', 'deleteOne', 'deleteMany',
    'bulkWrite'], function () { throw review(); });

vendorPlanSchema.index(
    { slug: 1 },
    {
        unique: true,
        collation: { locale: 'en', strength: 2 },
        partialFilterExpression: { slug: { $type: 'string', $gt: '' } }
    }
);

module.exports = mongoose.model('VendorPlan', vendorPlanSchema);
