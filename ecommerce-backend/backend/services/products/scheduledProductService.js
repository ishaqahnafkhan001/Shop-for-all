const { fairScan } = require('../workers/fairScan');
const Product = require('../../models/Product');
const Shop = require('../../models/Shop');
const { enqueueJob } = require('../jobQueueService');
const cache = require('../cacheService');
const logger = require('../logger');
const { resolveSubscriptionAccess } = require('../billing/subscriptionAccessResolver');
const { mergePlan } = require('../billing/billingPlanService');
const { owned } = require('../jobQueueService');
const { hasFeature, computeFeatureStatuses, getPlanFeatures } = require('../shops/featureAccessService');
const { assertJobEntitlementStillValid } = require('../workers/jobEntitlementService');

const SCHEDULED_PRODUCT_QUEUE = 'scheduled-products';
const PUBLISH_PRODUCT_JOB = 'products.publish_scheduled';

const validateFuturePublishAt = (publishAt) => {
    const date = publishAt ? new Date(publishAt) : null;
    if (!date || Number.isNaN(date.getTime())) {
        const error = new Error('A valid future publish date is required for scheduled products.');
        error.statusCode = 400;
        throw error;
    }

    if (date.getTime() <= Date.now()) {
        const error = new Error('Scheduled publish date must be in the future.');
        error.statusCode = 400;
        throw error;
    }

    return date;
};

const normalizeProductPublicationFields = (value = {}, existing = {}) => {
    if (value.publicationStatus === 'scheduled') {
        const publishAt = validateFuturePublishAt(value.publishAt);
        value.publishAt = publishAt;
        value.status = 'Draft';
        return value;
    }

    if (value.status === 'Draft' || value.status === 'Archived') {
        value.publicationStatus = 'draft';
        value.publishAt = null;
    } else if (value.status === 'Published' || value.publicationStatus === 'published') {
        value.publicationStatus = 'published';
        value.publishAt = null;
        value.publishedAt = existing.publishedAt || new Date();
        value.status = 'Published';
    }

    return value;
};

const enqueueScheduledProductPublication = async ({ product, shopId, session = null }) => {
    if (!product || product.publicationStatus !== 'scheduled' || !product.publishAt) return null;
    const resolvedShopId = shopId || product.shop_id;
    if (!(await hasFeature(resolvedShopId, 'scheduledProductPublishing'))) return null;

    const idempotencyKey = `${PUBLISH_PRODUCT_JOB}:${product._id}:${new Date(product.publishAt).toISOString()}`;
    return enqueueJob({
        queue: SCHEDULED_PRODUCT_QUEUE,
        name: PUBLISH_PRODUCT_JOB,
        shop_id: resolvedShopId,
        runAt: product.publishAt,
        payload: {
            productId: product._id
        },
        session,
        idempotencyKey
    });
};

const invalidateProductStorefrontCache = async (shopId) => {
    if (!shopId) return;
    await Promise.all([
        cache.delPattern(`storefront:bootstrap:${shopId}:*`),
        cache.delPattern(`storefront:product:${shopId}:*`),
        cache.delPattern(`storefront:collections:${shopId}:*`)
    ]);
};

const publishScheduledProduct = async ({ productId, shopId, source = 'worker', job = null }) => {
    if (!productId || !shopId) throw new Error('Scheduled product publish requires productId and shopId');
    if (job) await assertJobEntitlementStillValid({ job, feature: 'scheduledProductPublishing' });
    const product = await Product.db.transaction(async session => {
        const now = new Date();
        const scheduled = { _id: productId, shop_id: shopId, isDeleted: false, status: 'Draft',
            'planArchive.active': { $ne: true }, publicationStatus: 'scheduled', schedulePlanBlockedAt: null,
            publishAt: { $lte: now } };
        if (job?.requestedAt) scheduled.publishAt.$eq = job.requestedAt;
        if (!await Product.exists(scheduled).session(session)) return null;

        const Subscription = require('../../models/Subscription');
        const VendorPlan = require('../../models/VendorPlan');
        const shop = await Shop.findById(shopId).session(session).lean();
        const subscription = await Subscription.findOne({ shopId }).session(session).lean();
        if (!shop || !subscription) return null;
        const access = resolveSubscriptionAccess({ shop, subscription });
        const plan = access.effectivePlanRef &&
            await VendorPlan.findOne({ slug: access.effectivePlanRef }).session(session).lean();
        if (!plan) return null;
        const features = await getPlanFeatures(shop, subscription, mergePlan(plan));
        const allowed = computeFeatureStatuses(shop, features, access).scheduledProductPublishing?.enabled;

        // Couple publication to the same current subscription, capability,
        // shop state and job ownership. A competing transition forces retry.
        const options = { session, timestamps: false };
        if (job && !(await require('../../models/Job').updateOne(owned(job), {
            $currentDate: { updatedAt: true }
        }, options)).matchedCount) throw new Error('Publication ownership changed.');
        for (const [Model, id] of [[Subscription, subscription._id], [Shop, shopId], [VendorPlan, plan._id]]) {
            if (!(await Model.updateOne({ _id: id }, { $inc: { __v: 1 } }, options)).matchedCount) {
                throw new Error('Publication authority changed.');
            }
        }
        if (!allowed || !resolveSubscriptionAccess({ shop, subscription }).isOperational) {
            await Product.updateOne(scheduled, { $set: { schedulePlanBlockedAt: now,
                schedulePlanBlockedReason: 'Scheduled publishing is unavailable on the current term.' } }, { session });
            if (job) await require('../../models/Job').updateOne(owned(job), {
                $set: { status: 'cancelled', lockedAt: null, lockId: '', cancelledAt: now,
                    cancellationReason: 'Scheduled publishing is unavailable on the current term.' }
            }, { session });
            return null;
        }
        return Product.findOneAndUpdate(scheduled, {
            $set: { publicationStatus: 'published', status: 'Published', isActive: true, publishedAt: now, publishAt: null }
        }, { session, returnDocument: 'after' });
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });

    if (!product) {
        logger.info('scheduled_product_noop', {
            productId,
            shopId,
            source
        });
        return null;
    }

    await invalidateProductStorefrontCache(product.shop_id);

    logger.info('scheduled_product_published', {
        productId: product._id,
        shopId: product.shop_id,
        source
    });

    return product;
};

const processScheduledProductJob = async (job) => {
    if (job.name !== PUBLISH_PRODUCT_JOB) {
        throw new Error(`Unsupported scheduled product job: ${job.name}`);
    }

    return publishScheduledProduct({
        productId: job.payload?.productId,
        shopId: job.shop_id,
        source: `job:${job._id}`,
        job
    });
};

const processOverdueScheduledProducts = async ({ limit = 25 } = {}) => fairScan({
    key: 'scheduled-products', Model: Product, select: '_id shop_id publishAt',
    filter: { isDeleted: false, publicationStatus: 'scheduled', publishAt: { $lte: new Date() },
        status: 'Draft', schedulePlanBlockedAt: null, 'planArchive.active': { $ne: true } },
    limit: Math.min(Math.max(Number(limit) || 25, 1), 100),
    async visit(rows) {
        let published = 0, failed = 0;
        for (const product of rows) {
            try {
                const result = await publishScheduledProduct({
                    productId: product._id, shopId: product.shop_id, source: 'overdue-scan'
                });
                if (result) published++;
            } catch {
                failed++;
                logger.warn('scheduled_product_overdue_publish_failed', { productId: product._id, shopId: product.shop_id });
            }
        }
        return { published, failed };
    }
});

module.exports = {
    SCHEDULED_PRODUCT_QUEUE,
    PUBLISH_PRODUCT_JOB,
    validateFuturePublishAt,
    normalizeProductPublicationFields,
    enqueueScheduledProductPublication,
    invalidateProductStorefrontCache,
    publishScheduledProduct,
    processScheduledProductJob,
    processOverdueScheduledProducts
};
