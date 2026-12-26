'use strict';

const Shop = require('../../models/Shop');
const OTP = require('../../models/OTP');
const ScheduledSale = require('../../models/ScheduledSale');
const Subscription = require('../../models/Subscription');
const VendorPlan = require('../../models/VendorPlan');
const { Types } = require('mongoose');

// A checkout reads one shop for route, delivery and sale in the same
// snapshot. Only these database reads issue handles. Neither an input object
// nor a serialized rate can carry shop authority into another transaction.
const fields = '_id subdomain deliveryRates isActive approvalStatus restrictions verification featureFlags theme.presentationVariant +closureReview.held';
const routes = new WeakMap();
const rates = new WeakMap();
const joinedTerms = new WeakMap();
const joinedProofs = new WeakMap();

// Match the model projection, including the normally hidden closure hold.
const projection = Object.fromEntries(fields.split(' ').map(field => [field.replace(/^\+/, ''), 1]));
function termStages(checkSales = false) {
    const stages = [
        { $limit: 2 },
        { $lookup: { from: VendorPlan.collection.name, localField: 'planId', foreignField: '_id', as: 'definition' } },
        { $project: {
            _id: 1, shopId: 1, status: 1, restrictions: 1, activePlanSlug: 1, activePlanName: 1, planId: 1,
            entitlementVersion: 1, paymentReviewStatus: 1, activatedAt: 1, trialStartedAt: 1, trialEndsAt: 1,
            currentPeriodStart: 1, currentPeriodEnd: 1, graceEndsAt: 1, cancelEffectiveAt: 1,
            'definition._id': 1, 'definition.slug': 1, 'definition.name': 1, 'definition.features': 1,
            'definition.storeBuilderAccess': 1, 'definition.storeBuilderCapabilities': 1,
            'definition.configRevision': 1, 'definition.checkoutFenceVersion': 1
        } }
    ];
    // The shop/status index can prove absence with a bounded lookup. Any
    // candidate, including every future start, requires full sale pricing.
    if (checkSales) stages.push({ $lookup: {
        from: ScheduledSale.collection.name, localField: 'shopId', foreignField: 'shop_id',
        pipeline: [
            { $match: { status: { $in: ['scheduled', 'active'] } } },
            { $limit: 1 },
            { $project: { _id: 1 } }
        ],
        as: 'saleCandidates'
    } });
    return stages;
}

function bind(map, handle, shop, session) {
    if (session?.inTransaction?.() && session.transaction) {
        map.set(handle, { shop, session, transaction: session.transaction });
    }
    return handle;
}

function take(map, handle, shopId, session) {
    const entry = map.get(handle);
    if (!entry) return null;
    map.delete(handle);
    if (entry.session !== session || !session.inTransaction() || entry.transaction !== session.transaction ||
        String(entry.shop._id) !== String(shopId)) return null;
    return entry.shop;
}

async function checkoutRoute(filter, session, proof) {
    // Aggregation bypasses model casts. Only combine an exact, canonical
    // subdomain lookup with the subscription read in this purchase snapshot.
    if (session?.inTransaction?.() && session.transaction && Object.keys(filter).length === 2 &&
        Object.hasOwn(filter, 'isActive') && filter.isActive === true &&
        Object.hasOwn(filter, 'subdomain') && typeof filter.subdomain === 'string' &&
        /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(filter.subdomain)) {
        const joinProof = proof?.shopId instanceof Types.ObjectId && typeof proof.key === 'string' && !!proof.key;
        const transaction = session.transaction;
        const pipeline = [
            { $match: { subdomain: filter.subdomain, isActive: true, ...(joinProof && { _id: proof.shopId }) } },
            { $limit: 1 },
            { $project: projection },
            { $lookup: { from: Subscription.collection.name, localField: '_id', foreignField: 'shopId',
                pipeline: termStages(joinProof), as: 'terms' } }
        ];
        if (joinProof) pipeline.push({ $lookup: { from: OTP.collection.name, pipeline: [
            { $match: { key: proof.key } },
            { $limit: 2 },
            { $project: { key: 1, verifiedAt: 1, consumedAt: 1, usedAt: 1, verificationTokenHash: 1,
                verificationTokenExpiresAt: 1, metadata: 1 } }
        ], as: 'proofRows' } });
        const [row] = await Shop.aggregate(pipeline).session(session);
        if (!row) return null;
        const { terms, proofRows, ...shop } = row;
        const route = { _id: shop._id, subdomain: shop.subdomain };
        if (shop._id instanceof Types.ObjectId) {
            joinedTerms.set(shop, { terms, session, transaction });
            if (joinProof && shop._id.equals(proof.shopId) && proofRows?.length === 1 && proofRows[0].key === proof.key) {
                joinedProofs.set(route, { shopId: String(shop._id), session, transaction, record: proofRows[0] });
            }
        }
        return bind(routes, route, shop, session);
    }
    const shop = await Shop.findOne(filter).select(fields).session(session).lean();
    if (!shop) return null;
    return bind(routes, { _id: shop._id, subdomain: shop.subdomain }, shop, session);
}

// This replaces just the initial read. OTP verification and the conditional
// single-use claim still happen after delivery validation in the transaction.
function takeCheckoutProof(route, shopId, key, session) {
    const joined = joinedProofs.get(route);
    if (!joined) return null;
    joinedProofs.delete(route);
    if (joined.session !== session || !session.inTransaction() || joined.transaction !== session.transaction ||
        joined.shopId !== String(shopId) || joined.record.key !== key) return null;
    return joined.record;
}

async function checkoutDelivery(shopId, session, route, calculate) {
    const shop = take(routes, route, shopId, session) ||
        await Shop.findById(shopId).select(fields).session(session || null).lean();
    const rate = calculate(shop?.deliveryRates, Boolean(shop));
    return bind(rates, rate, shop, session);
}

function shopForSale(shopId, session, rate) {
    return take(rates, rate, shopId, session);
}

async function saleTermRows(shopId, session, shop) {
    const id = Subscription.schema.path('shopId').cast(shopId);
    const joined = joinedTerms.get(shop);
    if (joined) {
        joinedTerms.delete(shop);
        if (joined.session === session && session.inTransaction() && session.transaction === joined.transaction &&
            shop._id.equals(id)) return joined.terms;
    }
    return Subscription.aggregate([{ $match: { shopId: id } }, ...termStages()]).session(session);
}

module.exports = { checkoutRoute, checkoutDelivery, shopForSale, saleTermRows, takeCheckoutProof };
