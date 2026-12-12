'use strict';

const Shop = require('../../models/Shop');
const Subscription = require('../../models/Subscription');
const VendorPlan = require('../../models/VendorPlan');
const { allowsSubscriptionAction } = require('./subscriptionAccessResolver');
const { mergePlan } = require('./billingPlanService');
const { getPlanFeatureValue } = require('../../config/subscriptionFeatures');
const { computeEffectiveFeatures } = require('../shops/featureAccessService');

async function decision(shopId, action, session = null) {
    if (!shopId) return null;
    const shop = await Shop.findById(shopId).select('isActive approvalStatus restrictions verification featureFlags +closureReview.held').session(session).lean();
    if (!shop?.isActive || shop.approvalStatus !== 'Approved') return null;
    if (action === 'sale' && shop.closureReview?.held) return null;
    const subscription = await Subscription.findOne({ shopId }).session(session).lean();
    return allowsSubscriptionAction({ shop, subscription, action }) ? { shop, subscription } : null;
}

const existingOrder = action => async (req, res, next) => {
    if (await decision(req.tenantId || req.user?.shopId, action)) return next();
    return res.status(403).json({ success: false, code: 'ORDER_ACCESS_RESTRICTED', error: 'Order access unavailable.' });
};

async function authorizeSale(shopId, session, promotionCode) {
    const reject = () => { throw Object.assign(new Error('New orders unavailable.'), { code: 'SUBSCRIPTION_INACTIVE' }); };
    const context = await decision(shopId, 'sale', session);
    if (!context || !session?.inTransaction()) reject();
    const { shop, subscription } = context;
    const stored = await VendorPlan.findOne({ _id: subscription.planId, slug: subscription.activePlanSlug }).session(session).lean();
    if (!stored) reject();
    const plan = mergePlan(stored);
    const features = computeEffectiveFeatures(shop, Object.fromEntries(['scheduledSales', 'coupons'].map(name =>
        [name, getPlanFeatureValue(plan, name)])), { isOperational: true });
    if (promotionCode?.trim() && !features.coupons) reject();
    return {
        scheduledSales: features.scheduledSales,
        pricingPolicy: [String(plan._id), plan.configRevision, features.scheduledSales, features.coupons],
        permitsCoupons: (tenant, tx) => features.coupons && tx === session &&
            session.inTransaction() && String(tenant) === String(shopId),
        permitsScheduledSales: (tenant, tx) => features.scheduledSales && tx === session &&
            session.inTransaction() && String(tenant) === String(shopId),
        assertCurrent() {
            if (!allowsSubscriptionAction({ shop, subscription, action: 'sale' })) reject();
        },
        async fence() {
            // Touch the term only after the conditional inventory writes. A concurrent
            // cancellation or restriction must abort the snapshot before a receipt.
            const options = { session, timestamps: false };
            for (const [Model, id] of [[Subscription, subscription._id], [Shop, shopId]]) {
                const changed = await Model.updateOne({ _id: id }, { $inc: { saleFence: 1 } }, options);
                if (!changed.matchedCount) reject();
            }
            // Plan edits do not necessarily touch the tenant. Use the same
            // transactional fence as quota admission, as late as possible.
            const planWrite = await VendorPlan.updateOne({ _id: stored._id, slug: stored.slug,
                configRevision: stored.configRevision ?? { $exists: false } },
            { $inc: { salesRevision: 1 } }, options);
            if (!planWrite.matchedCount || !allowsSubscriptionAction({ shop, subscription, action: 'sale' })) reject();
        }
    };
}
module.exports = { decision, existingOrder, authorizeSale };
