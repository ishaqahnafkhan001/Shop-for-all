'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Order } = require('../helpers/launchSafetyHarness');
const { courierContext, redx } = require('../helpers/courierFixture.cjs');
const Intent = require('../../models/ShipmentIntent');
const Job = require('../../models/Job');

for (const provider of ['pathao', 'redx', 'competing']) {
    test('exclusive queue across concurrent ' + provider + ' requests and replay', async t => {
        const { ctx, endpoint, scope, calls } = await courierContext(t);
        const post = name => ctx.vendorAClient().unsafePost(endpoint + (name === 'pathao' ? '/pathao' : '/courier'),
            name === 'pathao' ? { amount_to_collect: 1280 } : redx(1280));
        const results = await Promise.all([post(provider === 'competing' ? 'pathao' : provider),
            post(provider === 'competing' ? 'redx' : provider)]);
        assert.deepEqual(results.map(r => r.status).sort(), provider === 'competing' ? [202, 409] : [202, 202]);
        const rows = await Intent.find({ orderId: scope._id });
        assert.equal(rows.length, 1);
        const [intent] = rows;
        const job = await Job.findOne({ queue: 'courier' }).select('+payload');
        assert.equal(intent.state, 'queued');
        assert.equal(intent.expectedVersion, 1);
        assert.equal(intent.active, true);
        assert.equal(intent.liabilityPaisa, 128000);
        assert.equal(intent.operationId, job.payload.operationId);
        assert.equal((await post(intent.provider)).body.jobId, String(job._id));
        const changed = intent.provider === 'pathao'
            ? await ctx.vendorAClient().unsafePost(endpoint + '/pathao', { special_instruction: 'changed' })
            : await ctx.vendorAClient().unsafePost(endpoint + '/courier', { ...redx(1280),
                shipmentInput: { ...redx(1280).shipmentInput, deliveryAreaId: '22' } });
        assert.equal(changed.status, 409);
        assert.equal(await Job.countDocuments({ queue: 'courier' }), 1);
        const order = await Order.findOne(scope);
        assert.equal(order.shipmentVersion, 1);
        assert.equal(order.shipmentState, 'queued');
        assert.equal(order.shippingProvider, intent.provider);
        assert.deepEqual(calls, []);
    });
}

test('intent insert interruption rolls back the job and order, legacy work requires manual review', async t => {
    const { vendor, endpoint, scope, calls } = await courierContext(t);
    const path = endpoint + '/pathao';
    t.mock.method(Intent, 'create', async () => { throw Error('synthetic private failure'); }, { times: 1 });
    const response = await vendor.unsafePost(path, {});
    assert.equal(response.status, 503);
    assert.doesNotMatch(response.text, /synthetic private/);
    assert.equal(await Job.countDocuments({ queue: 'courier' }), 0);
    assert.equal((await Order.findOne(scope)).shipmentVersion, 0);
    await Job.create({ shop_id: scope.shop_id, queue: 'courier', name: 'pathao.sync_order',
        payload: { orderId: String(scope._id) }, status: 'dead' });
    assert.equal((await vendor.unsafePost(path, { retry: true })).status, 409);
    assert.equal(await Intent.countDocuments(), 0);
    assert.deepEqual(calls, []);
});

test('unproven legacy amounts, missing snapshots and unverified tracking IDs cannot create an intent', async t => {
    const { vendor, scope, endpoint } = await courierContext(t);
    const attempt = () => vendor.unsafePost(endpoint + '/courier', redx(1280));
    await Order.collection.updateOne(scope, { $set: { 'shipping.trackingId': 'merchant-supplied' } });
    assert.equal((await attempt()).status, 400);
    await Order.collection.updateOne(scope, { $unset: { 'shipping.trackingId': 1, acceptedPricing: 1 } });
    assert.equal((await attempt()).status, 400);
    assert.equal(await Intent.countDocuments(), 0);
});
