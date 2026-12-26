'use strict';

const Job = require('../../models/Job');
const { owned } = require('../jobQueueService');
const { getShopPlanAccess } = require('../billing/planAccessService');
const { allowsSubscriptionAction } = require('../billing/subscriptionAccessResolver');

class JobEntitlementSuppressedError extends Error {
    constructor(message) {
        super(message);
        this.name = 'JobEntitlementSuppressedError';
        this.code = 'JOB_ENTITLEMENT_SUPPRESSED';
        this.suppressed = true;
    }
}

async function suppressJob(job, reason) {
    await Job.db.transaction(async session => {
        const cancelled = await Job.updateOne(owned(job), { $set: {
            status: 'cancelled', cancelledAt: new Date(), cancellationReason: reason,
            lockedAt: null, lockId: '', lastError: ''
        } }, { session });
        if (!cancelled.modifiedCount) return;
        if (job.queue === 'customer-email') {
            await require('../../models/CustomerEmailCampaign').updateOne({
                _id: job.payload.campaignId, shopId: job.shop_id, status: { $in: ['queued', 'sending'] }
            }, { $set: { status: 'cancelled', lastError: reason } }, { session });
        }
        if (job.queue === 'scheduled-products') {
            await require('../../models/Product').updateOne({
                _id: job.payload.productId, shop_id: job.shop_id, publicationStatus: 'scheduled',
                publishAt: job.requestedAt, schedulePlanBlockedAt: null, 'planArchive.active': { $ne: true }
            }, { $set: { schedulePlanBlockedAt: new Date(), schedulePlanBlockedReason: reason } }, { session });
        }
        if (job.queue === 'inventory-alerts') {
            await require('../../models/Product').updateOne({
                _id: job.payload.productId, shop_id: job.shop_id, variants: { $elemMatch: {
                    _id: job.payload.variantId, 'inventory.lowStockAlertStatus': 'queued'
                } }
            }, { $set: { 'variants.$.inventory.lowStockAlertStatus': 'failed' } }, { session });
        }
        if (job.queue === 'badges') {
            await require('../../models/BadgeApplication').updateOne({
                _id: job.payload.applicationId, shopId: job.shop_id, analysisJobId: job._id,
                status: { $in: ['pending_analysis', 'analyzing'] }
            }, { $set: { status: 'pending_analysis', analysisSummary: reason } }, { session });
        }
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    throw new JobEntitlementSuppressedError(reason);
}

async function assertJobEntitlementStillValid({
    job, shopId = job?.shop_id, feature = null,
    expectedEntitlementVersion = job?.entitlementVersion
}) {
    if (!job?.lockId || String(shopId) !== String(job.shop_id) || !await Job.exists(owned(job))) {
        throw new JobEntitlementSuppressedError('Worker no longer owns this job.');
    }
    // These handlers have separate ticket, registration or billing authority.
    if (['support', 'registration', 'billing-notifications'].includes(job.queue)) return { valid: true, access: null };
    if (!shopId) return suppressJob(job, 'Tenant unavailable.');
    const access = await getShopPlanAccess(shopId);
    const acceptedOrder = job.queue === 'transactional-email' ||
        (job.queue === 'notifications' && job.name === 'shop.new_order');
    if (!allowsSubscriptionAction({ shop: access.shop, subscription: access.subscription,
        action: acceptedOrder ? 'tracking' : 'operation' })) {
        return suppressJob(job, 'Current restrictions prevent this action.');
    }
    if (feature && !access.features?.[feature]) {
        return suppressJob(job, 'The required feature is unavailable.');
    }
    // A revision change is diagnostic. Present eligibility is authoritative.
    return { valid: true, access, revisionChanged: expectedEntitlementVersion !== access.entitlementVersion };
}
module.exports = { JobEntitlementSuppressedError, assertJobEntitlementStillValid };
