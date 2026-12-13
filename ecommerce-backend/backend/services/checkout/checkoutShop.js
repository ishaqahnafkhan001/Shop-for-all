'use strict';

const Shop = require('../../models/Shop');

// A checkout reads one shop for route, delivery and sale in the same
// snapshot. Only these database reads issue handles. Neither an input object
// nor a serialized rate can carry shop authority into another transaction.
const fields = '_id subdomain deliveryRates isActive approvalStatus restrictions verification featureFlags +closureReview.held';
const routes = new WeakMap();
const rates = new WeakMap();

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

async function checkoutRoute(filter, session) {
    const shop = await Shop.findOne(filter).select(fields).session(session).lean();
    if (!shop) return null;
    return bind(routes, { _id: shop._id, subdomain: shop.subdomain }, shop, session);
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

module.exports = { checkoutRoute, checkoutDelivery, shopForSale };
