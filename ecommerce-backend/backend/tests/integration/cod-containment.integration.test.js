const assert = require('node:assert/strict');
const test = require('node:test');
const axios = require('axios');
const { Types } = require('mongoose');
const { Order, Shop, Product, InventoryLog, User, addCheckoutProof, makeCheckoutPayload,
    createLaunchSafetyContext } = require('../helpers/launchSafetyHarness');
const finance = require('../helpers/refundFixture.cjs');
const { collectedCod, pendingCod } = require('../helpers/codFixture');
const Job = require('../../models/Job');
const FinancialFact = require('../../models/FinancialFact');
const ReturnRequest = require('../../models/ReturnRequest');
const { claimNextJob, completeJob, cancelJob } = require('../../services/jobQueueService');
const { processCourierJob } = require('../../services/courierJobService');
const { encryptSecret } = require('../../utils/secretCrypto');

const check = (response, status) => assert.equal(response.status, status, JSON.stringify(response.body));
const redx = (cashCollectionAmount, retry = false) => ({ provider: 'redx', retry,
    shipmentInput: { deliveryArea: 'Dhaka', deliveryAreaId: '11', cashCollectionAmount } });

test('CO-05 both checkout routes reject unsupported methods before any writes or proof consumption', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops;
    const { product, variant } = ctx.data.products.productA;
    const guest = ctx.client(), customer = ctx.customerAClient();
    const payload = makeCheckoutPayload({ product, variant });
    delete payload.paymentMethod; // current guest storefront omits the field
    const guestBody = await addCheckoutProof({ shop: shopA, payload: { ...payload, idempotencyKey: 'guest-cod-only' } });
    const authBody = await addCheckoutProof({ shop: shopA, payload: {
        items: [{ productId: product._id, variantId: variant._id, quantity: 1 }],
        shipping: { zone: payload.shippingZone, address: { ...payload.shippingAddress, phone: '01700000000' } },
        payment: { method: 'COD' }, consent: payload.consent, idempotencyKey: 'auth-cod-only'
    } });
    const placeGuest = fields => guest.unsafePost('/api/public/orders', { ...guestBody, ...fields });
    const placeAuth = fields => customer.unsafePost('/api/storefront/launchshopa/orders', { ...authBody, ...fields });
    const state = async () => ({
        orders: await Order.countDocuments(), users: await User.countDocuments(),
        logs: await InventoryLog.countDocuments(), jobs: await Job.countDocuments(),
        stock: (await Product.findById(product._id)).variants.id(variant._id).stock
    });
    const before = await state();
    for (const method of ['BKASH', 'NAGAD', 'CARD', 'UNSUPPORTED']) {
        check(await placeGuest({ paymentMethod: method }), 400);
        check(await placeGuest({ payment: { method }, paymentMethod: 'COD' }), 400);
        check(await placeAuth({ payment: { method } }), 400);
    }
    check(await placeGuest({ payment: { method: 'COD' }, paymentMethod: 'CARD' }), 400);
    for (const place of [placeGuest, placeAuth]) {
        check(await place({ payment: collectedCod(128000) }), 400);
        check(await place({ payment: { method: 'COD', codLiabilityPaisa: 0 } }), 400);
    }
    assert.deepEqual(await state(), before);
    for (const place of [placeGuest, placeAuth]) {
        const created = await place({});
        check(created, 201);
        const row = await Order.findById(created.body.orderId).select('+payment.verifiedCollection').lean();
        assert.equal(row.payment.codLiabilityPaisa, 128000);
        assert.equal(row.payment.status, 'Pending');
        assert.equal(row.payment.method, 'COD');
        assert.equal(row.payment.verifiedCollection, undefined);
        check(await place({ payment: { method: 'CARD' } }), 400);
        const replay = await place({});
        check(replay, 200);
        assert.equal(replay.body.orderId, created.body.orderId);
        assert.equal(replay.body.order?.payment?.codLiabilityPaisa, undefined);
    }
    const after = await state();
    assert.equal(after.stock, before.stock - 2);
    assert.equal(after.orders, before.orders + 2);
});

const courierContext = async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops, { orderA } = ctx.data.orders;
    const vendor = ctx.vendorAClient();
    const endpoint = '/api/admin/orders/' + orderA._id;
    const scope = { _id: orderA._id, shop_id: shopA._id };
    const setOrder = fields => Order.updateOne(scope, { $set: fields });
    await Shop.updateOne({ _id: shopA._id }, { $set: {
        pathaoStoreId: 42, 'couriers.redx.enabled': true, 'couriers.redx.status': 'Active',
        'couriers.redx.pickupStoreId': '42', 'couriers.redx.tokenEncrypted': encryptSecret('synthetic'),
        pathaoCredentials: { client_id: 'synthetic', client_secret: encryptSecret('fixture'),
            username: 'synthetic', password: encryptSecret('fixture') }
    } });
    const calls = [];
    const originalAdapter = axios.defaults.adapter;
    const previousBase = process.env.REDX_BASE_URL;
    process.env.REDX_BASE_URL = 'https://redx.invalid';
    let onToken, onParcel;
    axios.defaults.adapter = async config => {
        if (config.url.endsWith('/issue-token')) {
            calls.push('token');
            if (onToken) await onToken();
            return { data: { access_token: 'synthetic' } };
        }
        if (config.url.endsWith('/orders')) {
            calls.push(['pathao', JSON.parse(config.data).amount_to_collect]);
            return { data: { type: 'success', data: { consignment_id: 'synthetic-pathao' } } };
        }
        if (config.url.endsWith('/parcel')) {
            calls.push(['redx', JSON.parse(config.data).cash_collection_amount]);
            if (onParcel) await onParcel();
            return { data: { tracking_id: 'synthetic-redx' } };
        }
        throw new Error('Unexpected test transport');
    };
    t.after(() => {
        axios.defaults.adapter = originalAdapter;
        if (previousBase === undefined) delete process.env.REDX_BASE_URL;
        else process.env.REDX_BASE_URL = previousBase;
    });
    return { ctx, scope, vendor, endpoint, setOrder, calls,
        duringToken: fn => { onToken = fn; }, duringParcel: fn => { onParcel = fn; } };
};

test('CO-05 merchant transitions, creation and retry cannot advance historical unpaid orders or alter collection', async t => {
    const { ctx, scope, vendor, endpoint, setOrder, calls } = await courierContext(t);
    const status = value => vendor.unsafePatch(endpoint + '/status', { status: value });
    await setOrder({ payment: { method: 'CARD', status: 'Pending' } });
    for (const value of ['Confirmed', 'Processing', 'Shipped', 'Delivered']) check(await status(value), 400);
    for (const retry of [false, true]) {
        check(await vendor.unsafePost(endpoint + '/pathao', { retry }), 400);
        check(await vendor.unsafePost(endpoint + '/courier', redx(undefined, retry)), 400);
    }
    assert.equal((await Order.findOne(scope)).status, 'Pending');
    assert.equal(await FinancialFact.countDocuments(), 0);
    await setOrder({ payment: { method: 'COD', status: 'Pending' } });
    check(await status('Shipped'), 400);
    await setOrder({ payment: pendingCod(128000) });
    for (const amount of [0, -1, null, '1280.001', 1279, 1281]) {
        check(await vendor.unsafePost(endpoint + '/pathao', { amount_to_collect: amount }), 400);
        check(await vendor.unsafePost(endpoint + '/courier', redx(amount)), 400);
    }
    check(await ctx.vendorBClient().unsafePost(endpoint + '/courier', redx(1280)), 404);
    assert.equal(await Job.countDocuments({ queue: 'courier' }), 0);
    assert.deepEqual(calls, []);
    check(await status('Shipped'), 200);
    check(await status('Confirmed'), 400);
    check(await vendor.unsafePost(endpoint + '/pathao', {}), 400);
    check(await status('Delivered'), 200);
    assert.equal((await Order.findOne(scope)).payment.status, 'Pending');
    assert.equal(await FinancialFact.countDocuments({ kind: 'delivery' }), 1);
});

for (const provider of ['pathao', 'redx']) {
    test('CO-05 ' + provider + ' workers recheck tenant, eligibility and queued overrides before transport', async t => {
        const { ctx, scope, setOrder, vendor, endpoint, calls } = await courierContext(t);
        const pathao = provider === 'pathao';
        const url = endpoint + (pathao ? '/pathao' : '/courier');
        const body = pathao ? { amount_to_collect: '1280.00' } : redx(undefined);
        check(await vendor.unsafePost(url, body), 202);
        check(await vendor.unsafePost(url, body), 202);
        assert.equal(await Job.countDocuments({ queue: 'courier' }), 1);
        const job = await claimNextJob({ queues: ['courier'] });
        const amount = pathao ? job.payload.request.amount_to_collect : job.payload.shipmentInput.cashCollectionAmount;
        assert.equal(amount, 1280);
        const run = overrides => processCourierJob({ ...job.toObject(), ...overrides });
        assert.equal((await run({ shop_id: ctx.data.shops.shopB._id })).cancelled, true);
        const stale = { ...job.payload, ...(pathao ? { request: { amount_to_collect: 0 } } : redx(0)) };
        assert.equal((await run({ payload: stale })).cancelled, true);
        await setOrder({ payment: { method: 'BKASH', status: 'Pending' } });
        assert.equal((await run()).cancelled, true);
        await setOrder({ payment: pendingCod(128000), status: 'Cancelled' });
        assert.equal((await run()).cancelled, true);
        assert.deepEqual(calls, []);
        await setOrder({ status: 'Pending' });
        await processCourierJob(job);
        await completeJob(job);
        await processCourierJob(job); // duplicate after a persisted consignment
        assert.deepEqual(calls, pathao ? ['token', ['pathao', 1280]] : [['redx', 1280]]);
        const saved = await Order.findOne(scope);
        assert.equal(saved.status, 'Confirmed');
        assert.equal(saved.payment.status, 'Pending');
        assert.equal(saved.courierShipment.status, 'synced');
    });
}

test('CO-05 Pathao reloads the order after authentication and suppresses a stale dispatch', async t => {
    const { scope, setOrder, vendor, endpoint, calls, duringToken } = await courierContext(t);
    check(await vendor.unsafePost(endpoint + '/pathao', {}), 202);
    const job = await claimNextJob({ queues: ['courier'] });
    duringToken(() => setOrder({ 'payment.status': 'Failed' }));
    const result = await processCourierJob(job);
    assert.equal(result.cancelled, true);
    await cancelJob(job, result.reason);
    assert.equal(await claimNextJob({ queues: ['courier'] }), null);
    assert.deepEqual(calls, ['token']);
    const order = await Order.findOne(scope);
    assert.equal(order.payment.status, 'Failed');
    assert.equal(order.courierShipment.status, 'failed');
    assert.equal(order.pathaoSyncStatus, 'failed');
});

test('CO-05 late REDX response keeps tracking evidence without reversing a concurrent cancellation', async t => {
    const { scope, setOrder, vendor, endpoint, calls, duringParcel } = await courierContext(t);
    check(await vendor.unsafePost(endpoint + '/courier', redx(1280)), 202);
    duringParcel(() => setOrder({ status: 'Cancelled' }));
    await processCourierJob(await claimNextJob({ queues: ['courier'] }));
    const order = await Order.findOne(scope);
    assert.equal(order.status, 'Cancelled');
    assert.equal(order.payment.status, 'Pending');
    assert.equal(order.courierShipment.trackingId, 'synthetic-redx');
    assert.deepEqual(calls, [['redx', 1280]]);
});

test('CO-05 verified collection allows zero on REDX without exposing the private evidence', async t => {
    const { ctx, setOrder, vendor, endpoint, calls } = await courierContext(t);
    await setOrder({ payment: collectedCod(128000) });
    check(await vendor.unsafePost(endpoint + '/courier', redx(1280)), 400);
    const queued = await vendor.unsafePost(endpoint + '/courier', redx(0));
    check(queued, 202);
    assert.equal(queued.body.data.payment.verifiedCollection, undefined);
    await processCourierJob(await claimNextJob({ queues: ['courier'] }));
    assert.deepEqual(calls, [['redx', 0]]);
    const customer = await ctx.customerAClient().get('/api/storefront/launchshopa/my-orders');
    const merchant = await vendor.get('/api/admin/orders');
    for (const response of [customer, merchant]) {
        check(response, 200);
        assert.doesNotMatch(JSON.stringify(response.body), /verifiedCollection|synthetic-collection/);
    }
});

test('CO-05 both refund completion routes require evidence and include surviving refund facts in the cap', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops, { orderA } = ctx.data.orders;
    const scope = { _id: orderA._id, shop_id: shopA._id };
    const vendor = ctx.vendorAClient();
    check(await vendor.unsafePatch('/api/admin/orders/' + orderA._id + '/status', { status: 'Delivered' }), 200);
    const request = await ReturnRequest.create({ shop_id: shopA._id, order_id: orderA._id, customer_id: orderA.customer,
        status: 'Approved', reason: 'Synthetic receipt',
        items: [{ ...orderA.items[0].toObject(), refundAmount: 1200 }], refund: { amount: 1200 } });
    const endpoint = '/api/admin/returns/' + request._id;
    check(await vendor.unsafePatch(endpoint + '/status', { status: 'Received', receiptItems: request.items.map(item => ({
        productId: item.productId, variantId: item.variantId, restockQuantity: 1
    })) }), 200);
    const settle = (route, fields) => vendor.unsafePatch(endpoint + route, { status: 'Refunded', ...fields });
    for (const payment of [pendingCod(128000), { ...pendingCod(128000), status: 'Paid' },
        { ...collectedCod(128000), verifiedCollection: collectedCod(60000).verifiedCollection }]) {
        await Order.updateOne(scope, { $set: { payment } });
        check(await settle('/status'), 400);
        check(await settle('/refund', { amount: 1200, verifiedCollection: collectedCod(128000) }), 400);
    }
    assert.equal((await ReturnRequest.findById(request._id)).status, 'Received');
    assert.equal(await FinancialFact.countDocuments({ kind: 'refund' }), 0);
    await Order.updateOne(scope, { $set: { payment: collectedCod(128000) } });
    check(await settle('/status'), 400);
    check(await settle('/refund', { amount: 1200 }), 400);
    await Order.updateOne(scope, { $set: { payment: pendingCod(128000) } });
    const actors = await finance.collect(ctx, orderA._id);
    const oldReturn = new Types.ObjectId();
    await FinancialFact.create({ shop_id: shopA._id, order_id: orderA._id, kind: 'refund',
        return_id: oldReturn, key: 'refund:' + oldReturn, occurredAt: new Date(),
        snapshot: { items: [], refund: { amount: 80, shippingAmount: 80, taxAmount: 0 } } });
    for (const amount of [null, true, 0, -1, 1200.001, 1200.01]) {
        check(await settle('/refund', { amount }), 400);
    }
    check(await settle('/status'), 400);
    check(await finance.refund(actors, request), 200);
    await finance.assertFullyRefunded(orderA._id);
    assert.equal(await FinancialFact.countDocuments({ kind: 'refund' }), 2);
    check(await settle('/refund', { amount: 1200 }), 409);
});
