'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const sharp = require('sharp');
const { createLaunchSafetyContext, DEFAULT_PASSWORD, setShopPlan } = require('../helpers/launchSafetyHarness');
const { fixtureQuote } = require('../helpers/refundFixture.cjs');
const { createOrderAccessToken } = require('../../services/orders/orderAccessService');
const { authorizeSale } = require('../../services/billing/orderAccess');
const { sign } = require('../../services/identity/session');
const Request = require('../../models/ReturnRequest');
const DataRequest = require('../../models/DataRequest');
const Order = require('../../models/Order');

const returns = '/api/admin/returns';
const inbox = '/api/admin/privacy/data-requests';
async function delivered(t) {
    const ctx = await createLaunchSafetyContext(t);
    const order = ctx.data.orders.orderA;
    const shop = ctx.data.shops.shopA;
    const line = { ...order.items[0].toObject(), quantity: 2, price: 10.49,
        total: 20.98, couponDiscount: 0.01 };
    await fixtureQuote(order._id, { items: [line], promotion: { code: 'TEST', discountAmount: 0.01 },
        pricing: { subtotal: 20.98, discount: 0.01, shipping: 80, tax: 1, total: 101.97 } });
    const merchant = ctx.vendorAClient();
    assert.equal((await merchant.unsafePatch('/api/admin/orders/' + order._id + '/status',
        { status: 'Delivered' })).status, 200);
    const proof = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#884412' } }).png().toBuffer();
    const guest = '/api/storefront/' + shop.subdomain + '/orders/' + order._id + '/returns';
    const options = { headers: { 'x-order-access-token': createOrderAccessToken({ shopId: shop._id, orderId: order._id }) } };
    const unit = { productId: line.productId, variantId: line.variantId };
    const send = (publicRequest, quantity, key = randomUUID(), reason = 'Fixture return') => {
        const form = new FormData();
        form.append('reason', reason);
        form.append('orderId', order._id);
        form.append('operationId', key);
        form.append('items', JSON.stringify([{ ...unit, quantity }]));
        form.append('proofImages', new Blob([proof], { type: 'image/png' }), 'synthetic.png');
        return publicRequest ? ctx.client().unsafePost(guest, form, options) : ctx.vendorAClient().unsafePost(returns, form);
    };
    const transition = (id, status, expectedVersion, extra = {}) =>
        merchant.unsafePatch(returns + '/' + id + '/status', { status, expectedVersion, ...extra });
    const remove = async (id, expectedVersion) => merchant.request('DELETE', returns, {
        body: { ids: [id], expectedVersion }, headers: {
            'x-csrf-token': (await merchant.get('/api/auth/csrf-token')).body.csrfToken
        }
    });
    const availability = () => merchant.get(returns + '/available/' + order._id);
    return { ctx, send, order, unit, remove, transition, availability };
}

test('tracking and merchant submissions serialize overlapping reservations and release only rejected units', async t => {
    const { order, send, transition, availability } = await delivered(t);
    const race = await Promise.all([send(true, 2), send(false, 1)]);
    assert.deepEqual(race.map(r => r.status).sort(), [201, 409]);
    const rows = await Request.find({ order_id: order._id });
    assert.equal(rows.length, 1);
    const [row] = rows;
    assert.equal((await transition(row._id, 'Approved')).status, 409);
    assert.equal((await transition(row._id, 'Rejected', 0)).status, 200);
    const stale = await transition(row._id, 'Approved', 0);
    assert.equal(stale.status, 409);
    assert.equal(stale.body.outcome, 'conflict');
    assert.equal((await availability()).body.data.items[0].quantity, 2);
    assert.equal((await send(false, 2)).status, 201);
});

test('keyed replay, partial receipts out of order and one-paisa remainder stay consistent with reserved quantities', async t => {
    const { send, order, transition, availability, unit, remove } = await delivered(t);
    const key = randomUUID();
    const race = await Promise.all([send(true, 1, key), send(true, 1, key)]);
    assert.deepEqual(race.map(r => r.status).sort(), [200, 201]);
    const first = race[0].body.data.returnRequestId;
    assert.equal(race[1].body.data.returnRequestId, first);
    assert.equal((await send(true, 1, key, 'Different reason')).status, 409);
    const merchant = await send(false, 1);
    assert.equal(merchant.status, 201);
    assert.doesNotMatch(merchant.text, /inputDigest|operationKey/);
    const second = merchant.body.data._id;
    assert.equal(await Request.countDocuments({ order_id: order._id }), 2);
    assert.deepEqual((await availability()).body.data.items, []);
    assert.equal((await send(false, 1)).status, 409);
    assert.equal((await Request.findById(first)).refund.amount, 10.49);
    assert.equal(merchant.body.data.refund.amount, 10.48);
    assert.equal((await transition(second, 'Approved', 0)).status, 200);
    assert.equal((await remove(second, 1)).status, 409);
    const received = await transition(second, 'Received', 1, { receiptItems: [
        { ...unit, restockQuantity: 0, dispositionNote: 'Damaged' }
    ] });
    assert.equal(received.status, 200);
    assert.equal(received.body.data.refund.amount, 10.49);
    assert.ok((await transition(second, 'Closed', received.body.data.__v)).status >= 400);
    const remaining = await Request.findById(first);
    assert.equal(remaining.refund.amount, 10.48);
    assert.equal((await transition(first, 'Approved', 0)).status, 409);
    assert.equal((await remove(first, 0)).status, 409);
    const removed = await remove(first, remaining.__v);
    assert.equal(removed.body.outcome, 'completed');
    assert.deepEqual(removed.body.data.removed, [first]);
    const repeated = await remove(first, remaining.__v);
    assert.equal(repeated.body.outcome, 'already_completed');
    assert.deepEqual(repeated.body.data.alreadyDeleted, [first]);
    assert.equal((await send(true, 1, key)).body.outcome, 'already_completed');
    assert.equal((await availability()).body.data.items[0].quantity, 1);
});

test('beginner privacy inbox is bounded, scoped and loses access when reviewer grant is revoked', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const { customerA, customerB, staffA, vendorA, vendorB } = ctx.data.identities;
    await setShopPlan({ shopId: shopA._id, plan: ctx.data.plans.beginner });
    const owner = ctx.vendorAClient();
    const other = ctx.vendorBClient();
    const path = '/api/storefront/' + shopA.subdomain + '/privacy/data-requests';
    const request = await ctx.customerAClient().unsafePost(path, { type: 'export', email: customerB.email });
    assert.equal(request.status, 201);
    const id = request.body.data._id;
    const url = inbox + '/' + id;
    const sample = { shop_id: shopA._id, customer_id: customerA.user._id, type: 'delete' };
    await DataRequest.insertMany([...Array.from({ length: 20 }, () => sample),
        { ...sample, shop_id: shopB._id, customer_id: customerB.user._id },
        { ...sample, type: 'export', customer_id: customerB.user._id, requesterAccount: customerB.account._id }]);
    const first = await owner.get(inbox);
    assert.equal(first.status, 200);
    assert.equal(first.body.data.length, 20);
    assert.equal(first.body.pagination.remaining, 2);
    const last = await owner.get(inbox + '?page=2');
    assert.equal(last.body.pagination.remaining, 0);
    const all = [...first.body.data, ...last.body.data];
    assert.equal(new Set(all.map(x => x._id)).size, 22);
    assert.ok(!(first.text + last.text).includes(customerB.email));
    assert.equal((await owner.get(inbox + '?limit=101')).status, 400);
    const grant = staffA.grant;
    grant.permissions.privacyRequests = true;
    await grant.save();
    const reviewer = ctx.staffAClient();
    assert.equal((await reviewer.get(inbox)).status, 200);
    const review = { status: 'processing', expectedVersion: 0, reason: 'Identity review' };
    assert.equal((await reviewer.unsafePatch(url, review)).status, 200);
    const prepare = { expectedVersion: 1, reason: 'Verified original requester' };
    assert.equal((await reviewer.unsafePost(url + '/export', prepare)).status, 403);
    grant.permissions.privacyRequests = false;
    await grant.save();
    assert.ok([401, 403].includes((await reviewer.get(inbox)).status));
    assert.ok([401, 403].includes((await reviewer.unsafePatch(url, review)).status));
    assert.equal((await owner.unsafePost(url + '/export', prepare)).status, 403);
    owner.jar.token = sign(vendorA);
    other.jar.token = sign(vendorB);
    assert.equal((await other.unsafePost(url + '/export', prepare)).status, 404);
    const foreign = inbox + '/' + all.find(x => !x.customer_id)._id;
    assert.equal((await owner.unsafePatch(foreign, review)).status, 200);
    assert.equal((await owner.unsafePost(foreign + '/export', prepare)).status, 409);
    const exported = await owner.unsafePost(url + '/export', prepare);
    assert.equal(exported.status, 200);
    assert.equal(exported.body.data.profile.email, customerA.email);
    assert.deepEqual(Object.keys(exported.body.data.profile).sort(), ['email', 'fullName', 'phone']);
    assert.ok(exported.headers.get('cache-control').includes('no-store'));
    assert.equal((await owner.unsafePost(url + '/export', prepare)).status, 409);
    const complete = { ...prepare, expectedVersion: 2, status: 'completed' };
    assert.equal((await owner.unsafePatch(url, complete)).status, 400);
    assert.equal((await owner.unsafePatch(url, { ...complete, deliveryReference: 'proof-1234' })).status, 200);
    const deletion = inbox + '/' + all.find(x => x.type === 'delete')._id;
    assert.equal((await owner.unsafePatch(deletion, review)).body.data.disposition, 'retention_hold');
    assert.equal((await owner.unsafePatch(deletion, { ...complete, expectedVersion: 1 })).status, 409);
    assert.ok(await Order.exists({ _id: ctx.data.orders.orderA._id }));
});

test('closure review blocks new sales reversibly, preserving existing orders and scoped recovery views', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const { orderA, orderB } = ctx.data.orders;
    const path = '/api/super-admin/recovery/' + shopA._id;
    const admin = ctx.superAdminClient();
    assert.ok((await ctx.vendorAClient().get(path)).status >= 400);
    assert.ok((await admin.get(path)).status >= 400);
    assert.equal((await admin.unsafePost('/api/auth/step-up', { password: DEFAULT_PASSWORD })).status, 200);
    const review = await admin.get(path);
    assert.equal(review.status, 200);
    assert.equal(review.body.data.held, false);
    assert.ok(review.text.includes(String(orderA._id)));
    assert.ok(!review.text.includes(String(orderB._id)));
    const hold = path + '/order-hold';
    assert.equal((await admin.unsafePatch(hold, { hold: true, expectedVersion: 0 })).status, 400);
    const pause = { hold: true, expectedVersion: 0, reason: 'Closure review requested' };
    const result = await admin.unsafePatch(hold, pause);
    assert.equal(result.status, 200);
    assert.equal(result.body.data.held, true);
    assert.equal((await admin.get(path)).body.data.revision, 1);
    assert.equal((await admin.unsafePatch(hold, pause)).status, 409);
    const sale = shop => mongoose.connection.transaction(async session => {
        const context = await authorizeSale(shop._id, session);
        await context.fence();
    });
    await assert.rejects(sale(shopA), { code: 'SUBSCRIPTION_INACTIVE' });
    await sale(shopB);
    const existing = await ctx.vendorAClient().get('/api/admin/orders');
    assert.equal(existing.status, 200);
    assert.ok(existing.body.data.some(order => order._id === String(orderA._id)));
    for (const lane of ['stock','checkout','adjustments','evidence','finance','returns','jobs','plan','shipment','spending']) {
        const page = await admin.get(path + '?lane=' + lane);
        assert.equal(page.status, 200, lane);
        assert.ok(page.body.data.scanned <= 25);
        assert.doesNotMatch(page.text, /customer|email|phone|assetId|credential|secret|providerReference/i);
    }
    const InventoryLog = require('../../models/InventoryLog');
    const movement = { productId: orderA.items[0].productId, variantId: orderA.items[0].variantId,
        change: 1, type: 'RESTOCK', beforeStock: 0, afterStock: 1 };
    await InventoryLog.insertMany([...Array.from({ length: 26 }, () => ({ shop_id: shopA._id, ...movement })),
        { shop_id: shopB._id, ...movement }]);
    const first = (await admin.get(path + '?lane=history')).body.data;
    assert.equal(first.items.length, 25);
    const next = (await admin.get(path + '?lane=history&after=' + first.next)).body.data;
    assert.equal(next.next, null);
    assert.equal(new Set([...first.items, ...next.items].map(item => item.ref)).size, 26);
    const stale = await ctx.vendorAClient().unsafePatch('/api/admin/orders/' + orderA._id + '/status',
        { expectedStatus: 'Confirmed', status: 'Delivered' });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.code, 'ORDER_CONFLICT');
    assert.equal((await Order.findById(orderA._id)).status, 'Pending');
    const release = await admin.unsafePatch(hold, { hold: false, expectedVersion: 1, reason: 'Review complete' });
    assert.equal(release.status, 200);
    assert.equal(release.body.data.held, false);
    await sale(shopA);
});
