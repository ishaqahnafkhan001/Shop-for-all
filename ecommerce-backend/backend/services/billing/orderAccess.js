'use strict';

const { Types } = require('mongoose');
const { PLAN_ORDER } = require('../../config/subscriptionPlans');
const Shop = require('../../models/Shop');
const { shopForSale, saleTermRows } = require('../checkout/checkoutShop');
const Subscription = require('../../models/Subscription');
const VendorPlan = require('../../models/VendorPlan');
const { allowsSubscriptionAction } = require('./subscriptionAccessResolver');
const { mergePlan } = require('./billingPlanService');
const { getPlanFeatureValue } = require('../../config/subscriptionFeatures');
const { computeEffectiveFeatures } = require('../shops/featureAccessService');

// Keep the sale decision on the live snapshot. Both equality lookups are
// indexed (one subscription per shop, one plan per ID). Legacy identifiers
// still take the validated model lookup below when the join is inconclusive.
const saleFeatures = ['scheduledSales', 'coupons', 'storeBuilder', 'storeBuilderFull', 'advancedStoreDesign'];
async function saleTerms(shopId, session, shop) {
    const rows = await saleTermRows(shopId, session, shop);
    if (rows.length !== 1) return null;
    const { definition, saleCandidates, ...subscription } = rows[0];
    // Aggregation skips schema setters. Only reuse canonical values for
    // which the model's ObjectId cast and slug normalization are no-ops.
    const stored = definition.length === 1 && PLAN_ORDER.includes(subscription.activePlanSlug) &&
        definition[0].slug === subscription.activePlanSlug &&
        subscription.planId instanceof Types.ObjectId && definition[0]._id instanceof Types.ObjectId &&
        definition[0]._id.equals(subscription.planId) ? definition[0] : null;
    const emptySales = !!stored && subscription.shopId instanceof Types.ObjectId &&
        subscription.shopId.equals(shop._id) && Array.isArray(saleCandidates) && saleCandidates.length === 0;
    return { subscription, stored, emptySales };
}

async function decision(shopId, action, session = null, rate) {
    if (!shopId) return null;
    const reused = action === 'sale' && shopForSale(shopId, session, rate);
    const shop = reused || await Shop.findById(shopId).select('isActive approvalStatus restrictions verification featureFlags theme.presentationVariant +closureReview.held').session(session).lean();
    if (!shop?.isActive || shop.approvalStatus !== 'Approved') return null;
    if (action === 'sale' && shop.closureReview?.held) return null;
    const terms = action === 'sale' && session?.inTransaction()
        ? await saleTerms(shopId, session, shop)
        : { subscription: await Subscription.findOne({ shopId }).session(session).lean() };
    return terms && allowsSubscriptionAction({ shop, subscription: terms.subscription, action })
        ? { shop, ...terms } : null;
}

const existingOrder = action => async (req, res, next) => {
    if (await decision(req.tenantId || req.user?.shopId, action)) return next();
    return res.status(403).json({ success: false, code: 'ORDER_ACCESS_RESTRICTED', error: 'Order access unavailable.' });
};

async function authorizeSale(shopId, session, promotionCode, rate) {
    const reject = () => { throw Object.assign(new Error('New orders unavailable.'), { code: 'SUBSCRIPTION_INACTIVE' }); };
    const transaction = session?.transaction;
    const context = await decision(shopId, 'sale', session, rate);
    if (!context || !session?.inTransaction()) reject();
    const { shop, subscription } = context;
    const stored = context.stored || await VendorPlan.findOne({ _id: subscription.planId, slug: subscription.activePlanSlug }).session(session).lean();
    if (!stored) reject();
    const plan = mergePlan(stored);
    const features = computeEffectiveFeatures(shop, Object.fromEntries(saleFeatures.map(name =>
        [name, getPlanFeatureValue(plan, name)])), { isOperational: true }, saleFeatures);
    if (promotionCode?.trim() && !features.coupons) reject();
    return {
        scheduledSales: features.scheduledSales,
        checkPrintPolicy: shop.theme?.presentationVariant === 'forma',
        pricingPolicy: [String(plan._id), plan.configRevision, features.scheduledSales, features.coupons],
        permitsSelections: (tenant, tx) => features.storeBuilder && features.storeBuilderFull &&
            features.advancedStoreDesign && tx === session && session.inTransaction() && String(tenant) === String(shopId),
        permitsCoupons: (tenant, tx) => features.coupons && tx === session &&
            session.inTransaction() && String(tenant) === String(shopId),
        permitsScheduledSales: (tenant, tx) => features.scheduledSales && tx === session &&
            session.inTransaction() && String(tenant) === String(shopId),
        noScheduledSales: (tenant, tx) => features.scheduledSales && context.emptySales &&
            tx === session && transaction && tx.transaction === transaction && tx.inTransaction() &&
            String(tenant) === String(shopId),
        notificationVersion(tenant, tx) {
            if (tx !== session || !session.inTransaction() || String(tenant) !== String(shopId)) reject();
            return subscription.entitlementVersion ?? null;
        },
        assertCurrent() {
            if (!allowsSubscriptionAction({ shop, subscription, action: 'sale' })) reject();
        },
        async fence() {
            // Touch the term only after the conditional inventory writes. A concurrent
            // cancellation or restriction must abort the snapshot before a receipt.
            for (const [Model, id] of [[Subscription, subscription._id], [Shop, shopId]]) {
                // These two counters have no update middleware or timestamp
                // side effects. The filter and increment are internal constants.
                // Keep model casting for legacy IDs and reject a missing write.
                const changed = id instanceof Types.ObjectId
                    ? await Model.collection.updateOne({ _id: id }, { $inc: { saleFence: 1 } }, { session })
                    : await Model.updateOne({ _id: id }, { $inc: { saleFence: 1 } }, { session, timestamps: false });
                if (changed.matchedCount !== 1 || changed.modifiedCount !== 1) reject();
            }
            await VendorPlan.fenceCheckout(stored, shopId, session);
            if (!allowsSubscriptionAction({ shop, subscription, action: 'sale' })) reject();
        }
    };
}
module.exports = { decision, existingOrder, authorizeSale };
