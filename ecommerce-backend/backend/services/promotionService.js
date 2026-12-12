'use strict';

const { parseTaka, toTaka } = require('./finance/money');
const Promotion = require('../models/Promotion');
const Product = require('../models/Product');
const Category = require('../models/Category');
const Collection = require('../models/Collection');
const { guestContactDigest } = require('./checkout/checkoutIdentity');
const { normalizeBDPhone } = require('../utils/phoneUtils');
const { normalizeCategoryKey } = require('./categories/categoryService');
const Order = require('../models/Order');
const { hasFeature } = require('./shops/featureAccessService');
const { allocateOffer, validScope, termsError } = require('./promotionRules');

const invalid = (error, code = 'INVALID_PROMOTION') => ({
    valid: false, error, code, discountAmount: 0, freeShipping: false
});

function availability(offer, now) {
    if (!offer || offer.isActive !== true || offer.archivedAt != null || offer.planInactiveAt != null) return 'Coupon is inactive';
    if (!Number.isSafeInteger(offer.__v) || offer.__v < 0 || !validScope(offer.appliesTo) || termsError(offer)) {
        return 'Coupon requires merchant review';
    }
    if (offer.startsAt && +offer.startsAt > +now) return 'Coupon has not started yet';
    if (offer.expiresAt && +offer.expiresAt <= +now) return 'Coupon has expired';
    if (offer.usageLimit != null && offer.usageCount >= offer.usageLimit) return 'Coupon usage limit reached';
    return null;
}

// Actor fields come only from a linked membership and/or a consumed, tenant-bound
// checkout phone proof. A public preview supplies neither. No mailbox joins.
function purchaseHistory(shopId, customerId, accountId, guestPhone) {
    const actors = [];
    if (customerId) actors.push({ customer: customerId });
    if (accountId) actors.push({ 'checkoutIdentity.accountId': accountId });
    if (guestPhone) {
        const phone = normalizeBDPhone(guestPhone);
        if (!phone) throw Object.assign(new Error('Invalid phone proof'), { code: 'CHECKOUT_AUTH_EXPIRED' });
        actors.push({ 'checkoutIdentity.guestContactDigest': guestContactDigest(shopId, phone) });
    }
    return actors.length ? { shop_id: shopId, $or: actors } : null;
}

async function eligibleLines(shopId, selection, items, session) {
    if (selection.scope === 'ALL') return items.map(() => true);
    if (selection.scope === 'PRODUCTS') {
        const ids = new Set(selection.productIds.map(String));
        const owned = await Product.countDocuments({
            shop_id: shopId, _id: { $in: selection.productIds }, isDeleted: false
        }).session(session);
        if (owned !== ids.size) return null;
        return items.map(item => ids.has(String(item.productId)));
    }
    if (selection.scope === 'CATEGORIES') {
        const categories = await Category.find({ shop_id: shopId, _id: { $in: selection.categoryIds } })
            .select('normalizedName').session(session).lean();
        if (categories.length !== selection.categoryIds.length) return null;
        const names = new Set(categories.map(row => row.normalizedName));
        return items.map(item => names.has(normalizeCategoryKey(item.category)));
    }
    if (selection.scope === 'COLLECTIONS') {
        const ids = items.map(item => item.productId);
        const collections = await Collection.find({ shop_id: shopId, isActive: true, _id: { $in: selection.collectionIds } })
            .select({ _id: 1, productIds: { $setIntersection: [{ $ifNull: ['$productIds', []] }, ids] } }).session(session).lean();
        if (collections.length !== selection.collectionIds.length) return null;
        const active = new Set(collections.map(row => String(row._id)));
        const products = new Set(collections.flatMap(row => row.productIds || []).map(String));
        return items.map(item => products.has(String(item.productId)) ||
            item.collections?.some(id => active.has(String(id))) === true);
    }
    return null;
}

exports.evaluatePromotion = async ({
    shopId, code, subtotal, items = [], customerId, accountId, guestPhone, session = null, admission, shippingCost
}) => {
    const cleanCode = typeof code === 'string' && code.trim().toUpperCase();
    if (!cleanCode || !/^[A-Z0-9_-]{2,40}$/.test(cleanCode)) return invalid('Coupon code is required');
    if (!admission?.permitsCoupons?.(shopId, session) && !(await hasFeature(shopId, 'coupons'))) {
        return invalid('Coupons are not available for this store.', 'FEATURE_NOT_INCLUDED');
    }
    if (!Array.isArray(items) || items.length > 50) return invalid('Invalid basket');
    const promotion = await Promotion.findOne({ shop_id: shopId, code: cleanCode }).session(session).lean();
    const problem = availability(promotion, new Date());
    if (problem) return invalid(problem);
    if (promotion.identityVersion !== 1) {
        // Older releases could delete and recreate an already-used code.
        // Stop at the first excess historical order. Never rewrite the count
        // or associate those orders with the current offer automatically.
        const prior = await Order.countDocuments({ shop_id: shopId, 'promotion.code': promotion.code })
            .limit(Math.min(promotion.usageCount + 1, Number.MAX_SAFE_INTEGER)).session(session);
        if (prior > promotion.usageCount) return invalid('Coupon history requires merchant review');
    }
    const actor = purchaseHistory(shopId, customerId, accountId, guestPhone);
    if (promotion.type === 'FIRST_ORDER') {
        // All accepted orders count, including a different code, no code, a
        // cancellation, or a later refund. The checkout's shop write serializes
        // competing snapshots, including a competing order without a coupon.
        if (!actor) return invalid('Verify the checkout contact to check first order eligibility.', 'PROMOTION_IDENTITY_REQUIRED');
        if (await Order.exists(actor).session(session)) return invalid('This offer is for first orders only.');
    } else if (actor) {
        const history = {
            ...actor, 'promotion.code': promotion.code,
            // A legacy same-code order with no ID still consumes allowance.
            'promotion.promotionId': { $in: [promotion._id, null] }
        };
        const uses = await Order.countDocuments(history).limit(promotion.perCustomerLimit).session(session);
        if (uses >= promotion.perCustomerLimit) return invalid('Coupon usage limit reached for this customer');
    }
    const eligible = await eligibleLines(shopId, promotion.appliesTo, items, session);
    if (!eligible) return invalid('Coupon requires merchant review');
    try {
        const subtotalPaisa = parseTaka(subtotal);
        if (subtotalPaisa < parseTaka(promotion.minSubtotal ?? 0)) return invalid('Minimum subtotal is ' + promotion.minSubtotal);
        const result = allocateOffer(promotion, items, eligible, subtotalPaisa);
        if (!result || (result.freeShipping && shippingCost != null && !parseTaka(shippingCost))) {
            return invalid('Coupon is not applicable to this basket');
        }
        return {
            valid: true, promotion, ...result, discountAmount: toTaka(result.discountPaisa),
            eligibleProductIds: items.filter((_, index) => eligible[index]).map(item => String(item.productId)),
            identityPending: !actor
        };
    } catch (error) {
        if (error.code === 'COLLECTION_HOLD' && !admission) return invalid('Coupon cannot be applied to these exact amounts.');
        throw error;
    }
};

// This write and the order must commit together. Never increment by code alone
// or retry it outside the enclosing idempotent checkout transaction.
exports.redeemPromotion = async ({ shopId, promotionSnapshot, session }) => {
    if (!promotionSnapshot?.code) return;
    const reject = () => { throw Object.assign(new Error('Promotion changed'), { code: 'INVALID_PROMOTION' }); };
    const { promotionId, code, revision } = promotionSnapshot;
    if (!promotionId || !Number.isSafeInteger(revision) || !session?.inTransaction()) reject();
    const now = new Date();
    const result = await Promotion.updateOne({
        _id: promotionId, shop_id: shopId, code, __v: revision,
        isActive: true, archivedAt: null, planInactiveAt: null,
        usageCount: { $gte: 0, $lt: Number.MAX_SAFE_INTEGER },
        $and: [
            { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
            { $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] },
            { $or: [{ usageLimit: null }, { $expr: { $lt: ['$usageCount', '$usageLimit'] } }] }
        ]
    }, { $inc: { usageCount: 1 } }, { session });
    if (result.modifiedCount !== 1) reject();
};
