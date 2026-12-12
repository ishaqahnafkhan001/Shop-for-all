'use strict';

const Subscription = require('../../models/Subscription');
const Shop = require('../../models/Shop');
const Product = require('../../models/Product');
const VendorPlan = require('../../models/VendorPlan');
const { mergePlan } = require('./billingPlanService');
const { resolveSubscriptionAccess } = require('./subscriptionAccessResolver');
const { getUniqueProductImageSources } = require('../products/productMediaService');

function limitError(resource, usage, limit) {
    return Object.assign(new Error('The ' + resource + ' limit for this plan has been reached.'),
        { statusCode: 403, code: 'PLAN_LIMIT_REACHED', usage, limit });
}

// A cheap advisory preflight for the upload/UX path. No seat or slot is
// allocated here. Only a MongoDB transaction can acquire capacity.
async function reserveQuota({ resource, requested = 1, limit, getCommittedUsage }) {
    if (limit === null) return;
    const usage = await getCommittedUsage();
    if (!Number.isSafeInteger(requested) || requested < 1 || usage + requested > Number(limit)) {
        throw limitError(resource, usage, limit);
    }
}

const unavailable = () => Object.assign(new Error('Plan eligibility changed. Please review and retry.'),
    { statusCode: 409, code: 'PLAN_REVIEW_REQUIRED' });

async function lockCapacity(shopId, session) {
    if (!session?.inTransaction()) throw unavailable();
    const opts = { session, timestamps: false, returnDocument: 'after' };
    const subscription = await Subscription.findOneAndUpdate({ shopId }, { $inc: { capacityRevision: 1 } }, opts).lean();
    const shop = await Shop.findOneAndUpdate({ _id: shopId }, { $inc: { __v: 1 } }, opts)
        .select('shopName approvalStatus isActive plan featureFlags restrictions verification suspensionReason').lean();
    if (!shop?.isActive || shop.approvalStatus !== 'Approved' || !subscription ||
        !resolveSubscriptionAccess({ subscription, shop }).isOperational) throw unavailable();
    const plan = await VendorPlan.findOneAndUpdate({
        _id: subscription.planId, slug: subscription.activePlanSlug
    }, { $inc: { salesRevision: 1 } }, opts).lean();
    if (!plan) throw unavailable();
    return { plan: mergePlan(plan), shop, subscription };
}

const committed = shopId => ({ shop_id: shopId, isDeleted: { $ne: true }, status: { $ne: 'Archived' } });
const counted = row => !!row && !row.isDeleted && row.status !== 'Archived';

// Count the net change relative to persisted preimages. Call before the
// affected document writes. Retrying an aborted transaction starts afresh.
// Reconciliation exclusively owns plan-archived listings until its last page.
async function admitProducts({ shopId, session, rows, preview = false }) {
    if (!rows.length) return;
    if (!session?.inTransaction() || rows.some(r => String(r.shop_id) !== String(shopId))) throw unavailable();
    const ids = rows.filter(r => !r.isNew).map(r => r._id);
    const old = ids.length ? await Product.find({ shop_id: shopId, _id: { $in: ids } })
        .select('images videos coverMediaId variants.image status isDeleted planArchive').session(session).lean() : [];
    if (old.length !== ids.length) throw unavailable();
    const previous = new Map(old.map(p => [String(p._id), p]));
    let delta = 0, addsListing = false;
    const media = [];
    for (const product of rows) {
        if (product.status === 'Archived' && product.publicationStatus === 'scheduled') throw unavailable();
        const before = previous.get(String(product._id));
        if (before?.planArchive?.active && counted(product)) throw unavailable();
        if (counted(product) && !counted(before)) addsListing = true;
        delta += Number(counted(product)) - Number(counted(before));
        const prior = new Set(before ? getUniqueProductImageSources(before) : []);
        const sources = getUniqueProductImageSources(product);
        if (sources.some(item => !prior.has(item))) media.push(sources.length);
    }
    if (!addsListing && !media.length) return;
    let plan, subscription;
    if (preview) {
        subscription = await Subscription.findOne({ shopId }).session(session).lean();
        const record = subscription && await VendorPlan.findOne({ _id: subscription.planId,
            slug: subscription.activePlanSlug }).session(session).lean();
        if (!record) throw unavailable();
        plan = mergePlan(record);
    } else ({ plan, subscription } = await lockCapacity(shopId, session));
    const { productCount, imagesPerProduct } = plan.limits;
    if (media.some(n => imagesPerProduct !== null && n > imagesPerProduct)) {
        throw limitError('images', Math.max(...media), imagesPerProduct);
    }
    // A net-zero swap can insert a new identity behind the archive cursor.
    if (addsListing && ['pending', 'running', 'failed'].includes(subscription.planWork?.status)) throw unavailable();
    if (delta <= 0 || productCount === null) return;
    const used = await Product.countDocuments(committed(shopId)).session(session);
    if (!Number.isSafeInteger(productCount) || used + delta > productCount) throw limitError('products', used, productCount);
}

module.exports = { reserveQuota, admitProducts, lockCapacity, committed };
