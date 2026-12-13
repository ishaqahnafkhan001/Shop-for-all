'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { courierContext, redx } = require('../helpers/courierFixture.cjs');
const { makeCheckoutPayload, addCheckoutProof, Order, Product, InventoryLog, Shop } = require('../helpers/launchSafetyHarness');
const { createOrderAccessToken } = require('../../services/orders/orderAccessService');
const adapter = require('../../services/orders/dispatchAdapter');
const { claimNextJob } = require('../../services/jobQueueService');
const Job = require('../../models/Job');
const Subscription = require('../../models/Subscription');
const { processCourierJob } = require('../../services/courierJobService');
const Intent = require('../../models/ShipmentIntent');
const FinancialFact = require('../../models/FinancialFact');

async function setup(t, authenticated = false) {
    const { ctx, calls, duringToken, duringParcel } = await courierContext(t);
    const shop = ctx.data.shops.shopA;
    const { product, variant } = ctx.data.products.productA;
    const input = makeCheckoutPayload({ product, variant });
    const fields = !authenticated ? input : {
        items: [{ productId: product._id, variantId: variant._id, quantity: 1 }],
        shipping: { zone: input.shippingZone, address: { ...input.shippingAddress, phone: '01700000000' } },
        payment: { method: 'COD' }, consent: input.consent
    };
    const body = await addCheckoutProof({ shop, payload: { ...fields, idempotencyKey: randomUUID() } });
    const customer = authenticated ? ctx.customerAClient() : ctx.client();
    const result = await customer.unsafePost(authenticated ? '/api/storefront/launchshopa/orders' : '/api/public/orders', body);
    assert.equal(result.status, 201);
    const orderId = result.body.orderId;
    const endpoint = '/api/admin/orders/' + orderId;
    const queue = () => ctx.vendorAClient().unsafePost(endpoint + '/courier', redx(1280));
    const merchant = (client = ctx.vendorAClient()) => client.unsafePatch(endpoint + '/cancel', { reason: 'No longer needed' });
    const status = status => ctx.vendorAClient().unsafePatch(endpoint + '/status', { status });
    const cancel = () => customer.unsafePost('/api/storefront/launchshopa/orders/' + orderId + '/cancel',
        { reason: 'No longer needed' }, { headers: { 'x-order-access-token': createOrderAccessToken({
            shopId: shop._id, orderId, allowedActions: ['cancel'] }) } });
    const stock = async () => (await Product.findById(product._id)).variants.id(variant._id).stock;
    const initial = await stock();
    const effect = async (success, expectedCalls = []) => {
        assert.equal(await stock(), initial + Number(success));
        assert.equal(await InventoryLog.countDocuments({ referenceId: orderId, type: 'CANCEL' }), Number(success));
        assert.equal((await Order.findById(orderId)).status === 'Cancelled', success);
        assert.deepEqual(calls, expectedCalls);
    };
    return { orderId, endpoint, queue, merchant, cancel, status, effect, ctx, duringToken, duringParcel };
}

for (const provider of ['pathao', 'redx']) {
    test('unavailable ' + provider + ' dispatch leaves a new order cancellable without a shipment', async t => {
        const f = await setup(t);
        const shopId = f.ctx.data.shops.shopA._id;
        const snapshot = () => Promise.all([
            Order.findById(f.orderId).lean(),
            Shop.findById(shopId).select('__v').lean(),
            Subscription.findOne({ shopId }).select('__v').lean()
        ]);
        const before = await snapshot();
        t.mock.method(adapter, 'available', () => false);
        const reply = provider === 'pathao'
            ? await f.ctx.vendorAClient().unsafePost(f.endpoint + '/pathao', {})
            : await f.queue();
        assert.equal(reply.status, 503);
        assert.equal(reply.body.code, 'SHIPMENT_UNAVAILABLE');
        assert.equal(reply.body.success, false);
        assert.equal(reply.body.jobId, undefined);
        assert.deepEqual(await snapshot(), before);
        assert.equal(await Intent.countDocuments({ orderId: f.orderId }), 0);
        assert.equal(await Job.countDocuments({ queue: 'courier' }), 0);
        await f.effect(false);
        assert.equal((await f.cancel()).status, 200);
        await f.effect(true);
    });
}

test('disabled dispatch preserves replay, competing carrier conflict and uncertain handoff review', async t => {
    const f = await setup(t);
    const queued = await f.queue();
    assert.equal(queued.status, 202);
    t.mock.method(adapter, 'available', () => false);
    const replay = await f.queue();
    assert.equal(replay.status, 202);
    assert.equal(replay.body.jobId, queued.body.jobId);
    const competing = await f.ctx.vendorAClient().unsafePost(f.endpoint + '/pathao', {});
    assert.equal(competing.status, 409);
    assert.equal(competing.body.code, 'SHIPMENT_CONFLICT');
    await Intent.updateOne({ orderId: f.orderId }, { $set: { state: 'unknown', submittedAt: new Date() } });
    await Order.updateOne({ _id: f.orderId }, { $set: { shipmentState: 'unknown' } });
    const review = await f.queue();
    assert.equal(review.status, 409);
    assert.equal(review.body.code, 'SHIPMENT_REVIEW_REQUIRED');
    assert.equal((await f.cancel()).status, 409);
    assert.equal(await Intent.countDocuments({ orderId: f.orderId }), 1);
    assert.equal(await Job.countDocuments({ queue: 'courier' }), 1);
    await f.effect(false);
});

test('a legacy courier job still requires review when dispatch is unavailable', async t => {
    const f = await setup(t);
    await Job.create({ shop_id: f.ctx.data.shops.shopA._id, queue: 'courier', name: 'pathao.sync_order',
        payload: { orderId: String(f.orderId) }, status: 'dead' });
    t.mock.method(adapter, 'available', () => false);
    const reply = await f.queue();
    assert.equal(reply.status, 409);
    assert.equal(reply.body.code, 'SHIPMENT_REVIEW_REQUIRED');
    assert.equal(await Intent.countDocuments({ orderId: f.orderId }), 0);
    await f.effect(false);
});

for (const account of [false, true]) {
    test('verified ' + (account ? 'account' : 'guest') + ' cancellation fences the queued shipment before claim', async t => {
        const f = await setup(t, account);
        assert.equal((await f.queue()).status, 202);
        assert.equal((await f.merchant(f.ctx.vendorBClient())).status, 404);
        assert.equal((await f.cancel()).status, 200);
        assert.equal((await f.cancel()).status, 400);
        await f.effect(true);
        assert.equal(await claimNextJob({ queues: ['courier'] }), null);
        assert.equal(await Intent.countDocuments({ orderId: f.orderId, state: 'cancelled', active: false }), 1);
        assert.equal(await Job.countDocuments({ queue: 'courier', status: 'cancelled' }), 1);
    });
}

test('a claimed job and concurrent merchant cancellations restore once, even under rollback injection', async t => {
    const f = await setup(t);
    assert.equal((await f.queue()).status, 202);
    const job = await claimNextJob({ queues: ['courier'] });
    await Intent.updateOne({ orderId: f.orderId }, { $set: { state: 'claimed', owner: 'worker', fence: 1 } });
    await Order.updateOne({ _id: f.orderId }, { $set: { shipmentState: 'claimed' } });
    t.mock.method(InventoryLog, 'insertMany', async () => { throw Error('Synthetic cancellation failure'); }, { times: 1 });
    assert.equal((await f.merchant()).status, 503);
    await f.effect(false);
    assert.equal((await Job.findById(job._id)).status, 'running');
    assert.equal((await Intent.findOne({ orderId: f.orderId })).state, 'claimed');
    const replies = await Promise.all([f.merchant(), f.merchant()]);
    assert.deepEqual(replies.map(row => row.status).sort(), [200, 409]);
    await f.effect(true);
    const cancelled = await Intent.findOne({ orderId: f.orderId });
    assert.equal(cancelled.fence, 2);
    assert.equal(cancelled.state, 'cancelled');
    assert.equal((await Job.findById(job._id)).status, 'cancelled');
    assert.equal((await Intent.updateOne({ _id: cancelled._id, state: 'claimed', fence: 1, active: true },
        { $set: { state: 'submitting' } })).matchedCount, 0);
});

test('merchant and customer cancellation cannot pass a submission or unresolved handoff', async t => {
    const f = await setup(t);
    assert.equal((await f.queue()).status, 202);
    for (const state of ['submitting', 'unknown', 'reconciliation_required', 'accepted']) {
        await Intent.updateOne({ orderId: f.orderId }, { $set: { state, submittedAt: new Date() } });
        await Order.updateOne({ _id: f.orderId }, { $set: { shipmentState: state } });
        assert.equal((await f.cancel()).status, 409);
        assert.equal((await f.merchant()).status, 409);
        assert.equal((await f.status('Delivered')).status, 409);
        await f.effect(false);
    }
    assert.equal(await FinancialFact.countDocuments({ kind: 'delivery' }), 0);
});

test('only a bound accepted provider reference can advance the shipment to delivery', async t => {
    const f = await setup(t);
    assert.equal((await f.queue()).status, 202);
    assert.equal((await f.status('Shipped')).status, 409);
    await Intent.updateOne({ orderId: f.orderId }, { $set: { state: 'accepted', submittedAt: new Date(),
        acceptedAt: new Date(), providerReference: 'simulated-carrier' } });
    await Order.updateOne({ _id: f.orderId }, { $set: { shipmentState: 'accepted',
        'shipping.trackingId': 'simulated-carrier', 'courierShipment.trackingId': 'simulated-carrier',
        'courierShipment.status': 'synced' } });
    assert.equal((await f.status('Shipped')).status, 200);
    assert.equal((await Intent.findOne({ orderId: f.orderId })).state, 'in_transit');
    assert.equal((await f.merchant()).status, 409);
    assert.equal((await f.status('Delivered')).status, 200);
    assert.equal((await Intent.findOne({ orderId: f.orderId })).state, 'delivered');
    assert.equal((await Order.findById(f.orderId)).shipmentState, 'delivered');
    assert.equal(await FinancialFact.countDocuments({ kind: 'delivery' }), 1);
    await f.effect(false);
});

test('legacy tracking, lost stock evidence and another tenant cannot authorize stock credit', async t => {
    const f = await setup(t);
    await Order.updateOne({ _id: f.orderId }, { $set: { 'shipping.trackingId': 'legacy' } });
    assert.equal((await f.cancel()).status, 409);
    assert.equal((await f.merchant()).status, 409);
    const unproven = f.ctx.data.orders.orderA._id;
    assert.equal((await f.ctx.vendorAClient().unsafePatch('/api/admin/orders/' + unproven + '/cancel',
        { reason: 'Missing movement' })).status, 409);
    assert.equal((await Order.findById(unproven)).status, 'Pending');
    await f.effect(false);
});

test('concurrent queue and cancellation cannot leave an active shipment after stock is restored', async t => {
    const f = await setup(t);
    const [queued, cancelled] = await Promise.all([f.queue(), f.merchant()]);
    assert.ok([202, 400, 409].includes(queued.status));
    assert.equal(cancelled.status, 200);
    assert.equal(await Intent.countDocuments({ orderId: f.orderId, active: true }), 0);
    assert.equal(await Job.countDocuments({ queue: 'courier', status: { $in: ['queued', 'running'] } }), 0);
    await f.effect(true);
});

test('merchant can cancel a Pathao claim during authentication without submitting the parcel', async t => {
    const f = await setup(t);
    assert.equal((await f.ctx.vendorAClient().unsafePost(f.endpoint + '/pathao', {})).status, 202);
    const job = await claimNextJob({ queues: ['courier'] });
    let response;
    f.duringToken(async () => { response = await f.merchant(); });
    const result = await processCourierJob(job);
    assert.equal(response?.status, 200);
    assert.equal(result.cancelled, true);
    assert.equal((await Intent.findOne({ orderId: f.orderId })).state, 'cancelled');
    await f.effect(true, ['token']);
});

test('REDX crossing the submission boundary blocks both cancellations before the response arrives', async t => {
    const f = await setup(t);
    assert.equal((await f.queue()).status, 202);
    const job = await claimNextJob({ queues: ['courier'] });
    let replies;
    f.duringParcel(async () => { replies = await Promise.all([f.merchant(), f.cancel()]); });
    await processCourierJob(job);
    assert.deepEqual(replies?.map(row => row.status), [409, 409]);
    const intent = await Intent.findOne({ orderId: f.orderId });
    assert.equal(intent.state, 'accepted');
    assert.equal(intent.providerReference, 'synthetic-redx');
    assert.equal((await f.merchant()).status, 409);
    assert.equal((await f.status('Shipped')).status, 200);
    assert.equal((await f.status('Delivered')).status, 200);
    await f.effect(false, [['redx', 1280]]);
});

test('positive non-acceptance for the same operation supports a later cancellation', async t => {
    const f = await setup(t);
    assert.equal((await f.queue()).status, 202);
    const job = await claimNextJob({ queues: ['courier'] });
    t.mock.method(require('../../services/orders/dispatchAdapter'), 'submit', async (_, intent) =>
        ({ nonAcceptance: true, operationId: intent.operationId, evidence: 'synthetic-nonacceptance' }));
    await processCourierJob(job);
    assert.equal((await Intent.findOne({ orderId: f.orderId })).state, 'confirmed_failed');
    assert.equal((await f.merchant()).status, 200);
    assert.equal((await Intent.findOne({ orderId: f.orderId })).failureEvidence, 'synthetic-nonacceptance');
    await f.effect(true);
});
