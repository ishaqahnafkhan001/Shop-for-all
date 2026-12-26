'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Shop = require('../models/Shop');
const Subscription = require('../models/Subscription');
const OTP = require('../models/OTP');
const ScheduledSale = require('../models/ScheduledSale');
const { Types } = require('mongoose');
const { checkoutRoute, shopForSale, saleTermRows, takeCheckoutProof } = require('../services/checkout/checkoutShop');
const { getOrderShippingRate } = require('../services/orders/shippingRateService');

const sessionForTest = () => ({ transaction: {}, inTransaction() { return Boolean(this.transaction); } });
const shop = { _id: 'first', subdomain: 'first', approvalStatus: 'Approved', closureReview: { held: false } };

function fixture(t) {
    const calls = [];
    t.mock.method(Shop, 'aggregate', pipeline => ({
        session: async session => {
            assert.deepEqual(pipeline[0].$match, { subdomain: shop.subdomain, isActive: true });
            assert.equal(pipeline[2].$project.deliveryRates, 1);
            assert.equal(pipeline[2].$project['closureReview.held'], 1);
            calls.push({ method: 'aggregate', session });
            return [{ ...shop, serial: calls.length, terms: [] }];
        }
    }));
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

test('CO-39 joined terms stay private and require the same transaction and tenant exactly once', async t => {
    const id = new Types.ObjectId();
    const session = sessionForTest();
    const terms = [{ shopId: id, definition: [{ slug: 'pro' }] }];
    t.mock.method(Shop, 'aggregate', pipeline => ({
        session: async tx => {
            assert.equal(tx, session);
            const join = pipeline.at(-1).$lookup;
            assert.equal(join.from, Subscription.collection.name);
            assert.equal(join.localField, '_id');
            assert.equal(join.foreignField, 'shopId');
            assert.equal(join.pipeline[0].$limit, 2);
            assert.ok(!join.pipeline.some(stage => stage.$lookup?.from === ScheduledSale.collection.name));
            return [{ ...shop, _id: id, terms }];
        }
    }));
    const fallback = t.mock.method(Subscription, 'aggregate', () => ({ session: async () => [] }));
    const snapshot = async () => {
        const route = await checkoutRoute({ subdomain: shop.subdomain, isActive: true }, session);
        const rate = await getOrderShippingRate({ shopId: id, district: 'Dhaka', session, route });
        const observed = shopForSale(id, session, rate);
        assert.doesNotMatch(JSON.stringify([route, rate, observed]), /terms|definition/);
        return observed;
    };
    const first = await snapshot();
    assert.equal(await saleTermRows(id, session, first), terms);
    assert.equal(fallback.mock.callCount(), 0);
    assert.deepEqual(await saleTermRows(id, session, first), []);
    assert.deepEqual(await saleTermRows(id, session, { ...await snapshot() }), []);
    assert.deepEqual(await saleTermRows(new Types.ObjectId(), session, await snapshot()), []);
    assert.deepEqual(await saleTermRows(id, sessionForTest(), await snapshot()), []);
    const old = await snapshot();
    session.transaction = {};
    assert.deepEqual(await saleTermRows(id, session, old), []);
    assert.equal(fallback.mock.callCount(), 5);
});

test('CO-39 alternate route filters keep the complete model query and never enter the joined path', async t => {
    const calls = fixture(t);
    const session = sessionForTest();
    for (const filter of [
        { 'customDomain.domain': 'merchant.example.com', isActive: true },
        { subdomain: 'First', isActive: true },
        { subdomain: 'first', isActive: true, approvalStatus: 'Approved' },
        Object.assign(Object.create({ isActive: true }), { subdomain: 'first', approvalStatus: 'Approved' })
    ]) {
        await checkoutRoute(filter, session);
        assert.equal(calls.at(-1).method, 'findOne');
        assert.equal(calls.at(-1).key, filter);
    }
});

test('CO-39 a guest proof read is private, single use and bound to the original shop, key and transaction', async t => {
    const session = sessionForTest();
    const id = new Types.ObjectId();
    const key = 'checkout-proof-fixture';
    const record = { key, verificationTokenHash: 'private-fixture' };
    let rows = [record];
    t.mock.method(Shop, 'aggregate', pipeline => ({
        session: async tx => {
            assert.equal(tx, session);
            assert.equal(pipeline[0].$match._id, id);
            const lookup = pipeline.find(stage => stage.$lookup?.from === OTP.collection.name).$lookup;
            assert.deepEqual(lookup.pipeline[0], { $match: { key } });
            assert.equal(lookup.pipeline[1].$limit, 2);
            assert.equal(lookup.pipeline[2].$project.otpHash, undefined);
            const terms = pipeline.find(stage => stage.$lookup?.from === Subscription.collection.name).$lookup;
            const sales = terms.pipeline.find(stage => stage.$lookup?.from === ScheduledSale.collection.name).$lookup;
            assert.equal(sales.localField, 'shopId');
            assert.equal(sales.foreignField, 'shop_id');
            assert.deepEqual(sales.pipeline, [
                { $match: { status: { $in: ['scheduled', 'active'] } } },
                { $limit: 1 },
                { $project: { _id: 1 } }
            ]);
            return [{ ...shop, _id: id, terms: [], proofRows: rows }];
        }
    }));
    const snapshot = async () => {
        const route = await checkoutRoute({ subdomain: shop.subdomain, isActive: true }, session, { shopId: id, key });
        const rate = await getOrderShippingRate({ shopId: id, district: 'Dhaka', session, route });
        const observed = shopForSale(id, session, rate);
        assert.doesNotMatch(JSON.stringify([route, rate, observed]), /proofRows|verificationTokenHash|private-fixture/);
        return route;
    };
    const first = await snapshot();
    assert.equal(takeCheckoutProof({ ...first }, id, key, session), null);
    assert.equal(takeCheckoutProof(first, id, key, session), record);
    assert.equal(takeCheckoutProof(first, id, key, session), null);
    assert.equal(takeCheckoutProof(await snapshot(), new Types.ObjectId(), key, session), null);
    assert.equal(takeCheckoutProof(await snapshot(), id, 'different', session), null);
    assert.equal(takeCheckoutProof(await snapshot(), id, key, sessionForTest()), null);
    const stale = await snapshot();
    session.transaction = {};
    assert.equal(takeCheckoutProof(stale, id, key, session), null);
    for (rows of [[], [record, record], [{ key: 'foreign' }]]) {
        assert.equal(takeCheckoutProof(await snapshot(), id, key, session), null);
    }
    rows = [record];
    const abandoned = await snapshot();
    session.transaction = null;
    assert.equal(takeCheckoutProof(abandoned, id, key, session), null);
});
