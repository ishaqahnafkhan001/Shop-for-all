'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Shop = require('../models/Shop');
const { checkoutRoute, shopForSale } = require('../services/checkout/checkoutShop');
const { getOrderShippingRate } = require('../services/orders/shippingRateService');

const sessionForTest = () => ({ transaction: {}, inTransaction() { return Boolean(this.transaction); } });
const shop = { _id: 'first', subdomain: 'first', approvalStatus: 'Approved', closureReview: { held: false } };

function fixture(t) {
    const calls = [];
    for (const method of ['findOne', 'findById']) t.mock.method(Shop, method, key => ({
        select(fields) {
            assert.match(fields, /deliveryRates/);
            assert.match(fields, /\+closureReview\.held/);
            return { session: session => ({ lean: async () => {
                calls.push({ method, key, session });
                return { ...shop, _id: method === 'findOne' ? shop._id : key, serial: calls.length };
            } }) };
        }
    }));
    return calls;
}

test('CO-39 one live shop snapshot supplies delivery and sale with single-use non-serializable handles', async t => {
    const calls = fixture(t);
    const session = sessionForTest();
    const route = await checkoutRoute({ subdomain: shop.subdomain, isActive: true }, session);
    assert.deepEqual(route, { _id: shop._id, subdomain: shop.subdomain });
    const read = () => getOrderShippingRate({ shopId: shop._id, district: 'Dhaka', session, route });
    const rate = await read();
    assert.equal(calls.length, 1);
    assert.equal(rate.originalCharge, 80);
    assert.doesNotMatch(JSON.stringify(rate), /serial|approvalStatus|closureReview/);
    assert.equal(shopForSale(shop._id, session, { ...rate }), null);
    assert.equal(shopForSale(shop._id, session, rate).serial, 1);
    assert.equal(shopForSale(shop._id, session, rate), null);
    assert.equal(shopForSale(shop._id, session, await read()).serial, 2);
    assert.equal(calls.length, 2);
});

test('CO-39 no shop reuse after transaction change, session replacement, tenant change or abort', async t => {
    const calls = fixture(t);
    const session = sessionForTest();
    const route = await checkoutRoute({ subdomain: shop.subdomain }, session);
    const read = () => getOrderShippingRate({ shopId: shop._id, district: 'Dhaka', session, route });
    session.transaction = {};
    const fresh = await read();
    assert.equal(calls.length, 2);
    assert.equal(calls[1].method, 'findById');
    session.transaction = {};
    assert.equal(shopForSale(shop._id, session, fresh), null);
    assert.equal(shopForSale('foreign', session, await read()), null);
    assert.equal(shopForSale(shop._id, sessionForTest(), await read()), null);
    const beforeAbort = await read();
    session.transaction = null;
    assert.equal(shopForSale(shop._id, session, beforeAbort), null);
    assert.equal(shopForSale(shop._id, session, await read()), null);
});
