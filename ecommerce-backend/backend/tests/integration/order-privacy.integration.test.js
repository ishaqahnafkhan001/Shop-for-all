'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createLaunchSafetyContext, Order, User, addCheckoutProof, makeCheckoutPayload } = require('../helpers/launchSafetyHarness');
const ReturnRequest = require('../../models/ReturnRequest');
const CheckoutAttempt = require('../../models/CheckoutAttempt');
const { createOrderAccessToken } = require('../../services/orders/orderAccessService');

const storefront = '/api/storefront/launchshopa';
const marker = 'private-material-fixture';
const forbidden = new RegExp(marker + '|buyingPrice|checkoutIdentity|checkoutGuest|verifiedCollection|codLiabilityPaisa|checkoutIdempotencyKey|transactionId|staffId|rawResponse|courierShipment|deliveryFactId|proofUntil|mailboxDigest|shop_id|customer_id|__v|MongoServerError|E11000|keyValue|"stack"');
const clean = value => assert.equal(forbidden.test(JSON.stringify(value)), false, 'Customer response exposed private data.');
const errorContract = (response, status, code) => {
    assert.equal(response.status, status);
    assert.equal(response.body.code, code);
    assert.equal(response.body.success, false);
    assert.match(response.body.requestId, /^[a-f0-9-]{36}$/);
    assert.equal(response.body.requestId, response.headers.get('x-request-id'));
    clean(response.body);
};

test('CO-04 history, invoice, verified tracking and returns exclude merchant and provider records', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { orderA, orderB } = ctx.data.orders;
    const shop = ctx.data.shops.shopA;
    const where = { _id: orderA._id, shop_id: shop._id };
    // Raw fixture fields model legacy rows and unknown future schema fields.
    await Order.collection.updateOne(where, { $set: {
        'items.0.attributes.0.internal': marker, 'items.0.unknown': marker,
        'payment.transactionId': marker, 'payment.verifiedCollection': { reference: marker },
        'courierShipment.rawResponse': { accessToken: marker }, 'courierShipment.lastError': marker,
        'shipping.rateSnapshot': { ruleId: marker }, 'shipping.address.contactMetadata': marker,
        'promotion': { code: 'PUBLIC', internal: marker }, 'timeline': [{ message: marker, type: 'private' }],
        'checkoutIdentity': { mailboxDigest: marker }, notes: marker, __v: 211
    } });
    const base = {
        shop_id: shop._id, order_id: orderA._id, customer_id: orderA.customer,
        items: [{ productId: orderA.items[0].productId, title: 'Fixture', quantity: 1 }],
        reason: 'Wrong size', internalNote: marker, status: 'Requested',
        proof: { images: [{ url: 'https://example.invalid/?token=' + marker, publicId: marker }] },
        refund: { status: 'Pending', amount: 1200, note: marker, reference: marker }
    };
    const original = await ReturnRequest.create(base);
    await ReturnRequest.create({ ...base, customer_id: orderB.customer, reason: marker });

    const customer = ctx.customerAClient();
    const history = await customer.get(storefront + '/my-orders');
    const invoice = await customer.get(storefront + '/my-orders/' + orderA._id);
    const headers = { 'x-order-access-token': createOrderAccessToken({
        shopId: shop._id, orderId: orderA._id, allowedActions: ['track']
    }) };
    const track = await ctx.client().get(storefront + '/track-order/' + orderA._id, { headers });
    for (const response of [history, invoice, track]) {
        assert.equal(response.status, 200);
        assert.match(response.headers.get('cache-control'), /no-store/);
        clean(response.body);
    }
    assert.equal(history.body.data.length, 1);
    assert.equal(history.body.data[0].shipping, undefined);
    assert.equal(invoice.body.data._id, String(orderA._id));
    assert.equal(invoice.body.data.shipping.address.phone, '017****0000');
    assert.equal(invoice.body.data.pricing.total, orderA.pricing.total);
    assert.equal(track.body.items[0].price, orderA.items[0].price);
    assert.equal(track.body.items[0].productId._id, String(orderA.items[0].productId));
    assert.equal(track.body.items[0].productId.images.length, 1);
    assert.equal(track.body.promotion.code, 'PUBLIC');
    assert.equal(track.body.returnRequest.id, String(original._id));
    assert.equal(track.body.returnRequest.reason, 'Wrong size');
    assert.equal(track.body.returnRequest.refund.amount, 1200);
    assert.equal(track.body.returnRequest.proof, undefined);
    const merchant = await ctx.vendorAClient().get('/api/admin/orders');
    assert.equal(merchant.status, 200);
    assert.equal(merchant.body.data[0].notes, marker);
    assert.equal(merchant.body.data[0].payment.transactionId, marker);
    assert.equal(merchant.body.data[0].customer.email, ctx.data.identities.customerA.user.email);
    await Order.updateOne(where, { isDeleted: true });
    errorContract(await customer.get(storefront + '/my-orders/' + orderA._id), 404, 'ORDER_NOT_FOUND');
    assert.equal((await customer.get(storefront + '/my-orders')).body.count, 0);
});

test('CO-04 customer reads require a current linked buyer even when a legacy claim names the order owner', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { customerA, customerB } = ctx.data.identities;
    const history = storefront + '/my-orders';
    const invoice = history + '/' + ctx.data.orders.orderA._id;
    const legacy = ctx.makeAuthedClient({ user: customerA.user, account: {}, membership: null });
    const current = ctx.customerAClient();
    for (const path of [history, invoice]) {
        assert.equal((await current.get(path)).status, 200);
        errorContract(await legacy.get(path), 403, 'CUSTOMER_AUTH_REQUIRED');
        errorContract(await ctx.vendorAClient().get(path), 403, 'CUSTOMER_AUTH_REQUIRED');
    }
    await User.updateOne({ _id: customerA.user._id }, { account_id: customerB.account._id });
    for (const path of [history, invoice]) {
        errorContract(await current.get(path), 403, 'CUSTOMER_AUTH_REQUIRED');
    }
    await User.updateOne({ _id: customerA.user._id }, {
        account_id: customerA.account._id, status: 'Suspended'
    });
    for (const path of [history, invoice]) {
        errorContract(await legacy.get(path), 403, 'CUSTOMER_AUTH_REQUIRED');
        errorContract(await current.get(path), 401, 'SESSION_INVALID');
    }
});

test('CO-04 access authority is never accepted via query, another order or another action', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { orderA, orderB } = ctx.data.orders;
    const { shopA, shopB } = ctx.data.shops;
    const token = createOrderAccessToken({ shopId: shopA._id, orderId: orderA._id, allowedActions: ['track'] });
    const url = storefront + '/track-order/' + orderA._id;
    const client = ctx.client();
    const logged = [];
    for (const level of ['log', 'warn', 'error']) t.mock.method(console, level, (...args) => logged.push(args.join(' ')));
    errorContract(await client.get(url + '?accessToken=' + token, {
        headers: { 'x-request-id': marker }
    }), 401, 'ORDER_ACCESS_REQUIRED');
    for (const invalid of [
        token + '.extra',
        createOrderAccessToken({ shopId: shopB._id, orderId: orderA._id }),
        createOrderAccessToken({ shopId: shopA._id, orderId: orderB._id }),
        createOrderAccessToken({ shopId: shopA._id, orderId: orderA._id, expiresInMs: -1 })
    ]) {
        errorContract(await client.get(url, { headers: { 'x-order-access-token': invalid } }), 401, 'ORDER_ACCESS_REQUIRED');
    }
    const headers = { 'x-order-access-token': token };
    for (const action of ['cancel', 'returns']) {
        errorContract(await client.unsafePost(storefront + '/orders/' + orderA._id + '/' + action,
            { reason: 'Fixture' }, { headers }), 401, 'ORDER_ACCESS_REQUIRED');
    }
    assert.equal((await Order.findById(orderA._id)).status, orderA.status);
    assert.equal(await ReturnRequest.countDocuments({ order_id: orderA._id }), 0);
    assert.ok(logged.some(line => line.includes('http_request')));
    assert.equal(logged.some(line => line.includes(token) || line.includes(marker) || line.includes(String(orderA._id))), false);
});

test('EA-26 customer failures, malformed JSON and oversize requests return safe correlation IDs', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { orderA } = ctx.data.orders;
    const customer = ctx.customerAClient();
    const error = Object.assign(new Error('E11000 ' + marker), { name: 'MongoServerError', code: 11000 });
    const logged = [];
    for (const level of ['log', 'warn', 'error']) t.mock.method(console, level, (...args) => logged.push(args.join(' ')));
    t.mock.method(Order, 'findOne', () => { throw error; });
    errorContract(await customer.get(storefront + '/my-orders/' + orderA._id), 500, 'ORDER_DETAIL_UNAVAILABLE');
    errorContract(await customer.get(storefront + '/track-order/' + orderA._id), 500, 'ORDER_TRACKING_UNAVAILABLE');
    errorContract(await customer.unsafePost(storefront + '/orders/' + orderA._id + '/access/verify-otp',
        { phone: '01700000000', otp: '111111' }), 500, 'ORDER_ACCESS_VERIFY_FAILED');
    const malformed = await fetch(ctx.baseUrl + '/api/public/orders?proof=' + marker, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"field": ' + marker
    });
    errorContract({ status: malformed.status, headers: malformed.headers, body: await malformed.json() }, 400, 'INVALID_JSON');
    const oversize = await customer.post('/api/public/orders', { data: marker + 'a'.repeat(1024 * 1024) });
    errorContract(oversize, 413, 'REQUEST_TOO_LARGE');
    assert.equal(logged.some(line => line.includes(marker) || line.includes('E11000')), false);
});

test('EA-08 only route templates and safe dimensions reach request logs for public links', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const logged = [];
    for (const level of ['log', 'warn', 'error']) t.mock.method(console, level, (...args) => logged.push(args.join(' ')));
    const client = ctx.client();
    assert.equal((await client.get('/api/health?token=' + marker)).status, 200);
    assert.equal((await client.get('/api/public/marketing/confirm?token=' + marker)).status, 400);
    assert.equal((await client.get('/api/auth/support-invitations/' + marker)).status, 404);
    errorContract(await client.get('/api/unmatched/' + marker + '?id=' + marker), 404, 'ROUTE_NOT_FOUND');
    assert.equal(logged.some(line => line.includes(marker)), false);
    const requests = logged.filter(line => line.includes('http_request')).map(line => JSON.parse(line));
    assert.deepEqual(requests.map(row => row.route), ['/api/health', '/confirm', '/support-invitations/:token', '[unmatched]']);
    for (const row of requests) {
        assert.deepEqual(Object.keys(row).sort(),
            ['durationMs', 'level', 'message', 'method', 'requestId', 'route', 'status', 'timestamp']);
    }
});

test('CO-04 guest receipt and authorized replay never expose private data from a changed order', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const payload = await addCheckoutProof({ shop, payload: {
        ...makeCheckoutPayload(ctx.data.products.productA), idempotencyKey: randomUUID()
    } });
    const submit = () => ctx.client().unsafePost('/api/public/orders', payload);
    const first = await submit();
    assert.equal(first.status, 201);
    clean(first.body);
    assert.deepEqual(Object.keys(first.body.order.shipping).sort(), ['cost', 'zone']);
    assert.equal(first.body.order.shipping.cost, 80);
    assert.equal(first.text.includes(payload.shippingAddress.addressLine), false);
    assert.equal(first.body.order.items[0].price, 1200);
    const row = await Order.findById(first.body.orderId);
    assert.ok(row);
    const attempt = await CheckoutAttempt.findOne({ orderId: row._id, shop_id: shop._id }).lean();
    clean(attempt.receipt);
    assert.deepEqual(JSON.parse(JSON.stringify(attempt.receipt.order)), first.body.order);
    assert.equal(JSON.stringify(attempt).includes(payload.phoneVerificationToken), false);
    assert.equal(JSON.stringify(attempt).includes(payload.idempotencyKey), false);
    await Order.collection.updateOne({ _id: row._id }, { $set: {
        'payment.transactionId': marker, 'courierShipment.rawResponse': { token: marker },
        'items.0.newField': marker, status: 'Confirmed', updatedAt: new Date()
    } });
    const replay = await submit();
    assert.equal(replay.status, 200);
    clean(replay.body);
    assert.deepEqual(replay.body.order, first.body.order);
    assert.equal((await Order.findById(row._id)).status, 'Confirmed');
    assert.equal(await Order.countDocuments({ shop_id: shop._id, checkoutIdempotencyKey: payload.idempotencyKey }), 1);
});

test('CO-04 an authenticated checkout and replay expose only the original ID and total plus response metadata', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const { product, variant } = ctx.data.products.productA;
    const input = makeCheckoutPayload({ product, variant });
    const payload = await addCheckoutProof({ shop, payload: {
        items: [{ productId: product._id, variantId: variant._id, quantity: 1 }],
        shipping: { zone: input.shippingZone, address: { ...input.shippingAddress, phone: '01700000000' } },
        consent: input.consent, payment: { method: 'COD' }, idempotencyKey: randomUUID()
    } });
    const submit = () => ctx.customerAClient().unsafePost(storefront + '/orders', payload);
    const first = await submit();
    const replay = await submit();
    assert.equal(first.status, 201);
    assert.equal(replay.status, 200);
    for (const response of [first, replay]) {
        clean(response.body);
        assert.deepEqual(Object.keys(response.body).sort(), ['idempotent', 'message', 'orderId', 'success', 'total']);
        assert.equal(response.body.orderId, first.body.orderId);
        assert.equal(response.body.total, 1280);
    }
    const attempt = await CheckoutAttempt.findOne({ shop_id: shop._id, orderId: first.body.orderId }).lean();
    assert.deepEqual(Object.keys(attempt.receipt).sort(), ['orderId', 'total']);
    assert.equal(String(attempt.receipt.orderId), first.body.orderId);
    assert.equal(attempt.receipt.total, first.body.total);
});
