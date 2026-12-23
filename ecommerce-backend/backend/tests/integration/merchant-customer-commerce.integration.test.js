'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext, addCheckoutProof, makeCheckoutPayload, Order, Promotion } = require('../helpers/launchSafetyHarness');
const User = require('../../models/User');
const ScheduledSale = require('../../models/ScheduledSale');

test('merchant customer records are scoped, paginated, and editable without rewriting buyer identity', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { customerA, customerB } = ctx.data.identities;
    const client = ctx.vendorAClient();
    const path = '/api/admin/customers/' + customerA.user._id;
    const history = path + '/purchases';
    const response = await client.get(history);
    assert.equal(response.status, 200);
    const result = response.body.data;
    assert.equal(result.total, 1);
    assert.equal(result.orders[0].id, String(ctx.data.orders.orderA._id));
    assert.deepEqual(Object.keys(result.orders[0]).sort(), ['createdAt','id','paymentStatus','status','totalPaisa']);
    assert.equal(result.paidPaisa, 0);
    assert.equal((await ctx.vendorBClient().get(history)).status, 404);
    assert.equal((await client.get('/api/admin/customers/' + customerB.user._id + '/purchases')).status, 404);
    assert.equal((await ctx.customerAClient().get(history)).status, 403);
    const patch = { label: 'Returning customer', expectedRevision: 0 };
    assert.equal((await client.unsafePatch(path + '/label', { ...patch, email: 'no@example.com' })).status, 400);
    assert.equal((await ctx.vendorBClient().unsafePatch(path + '/label', patch)).status, 404);
    assert.equal((await ctx.staffAClient().unsafePatch(path + '/label', patch)).status, 403);
    assert.equal((await client.unsafePatch(path + '/label', patch)).status, 200);
    assert.equal((await client.unsafePatch(path + '/label', { ...patch, label: 'Conflict' })).status, 409);
    const list = await client.get('/api/admin/customers?search=Returning');
    assert.equal(list.body.data.length, 1);
    assert.equal(list.body.data[0].customerLabel, patch.label);
    const user = await User.findById(customerA.user._id).lean();
    assert.equal(user.fullName, customerA.user.fullName);
    assert.equal(user.customerLabel, undefined);
    assert.equal((await client.unsafePatch(path + '/label', { label: '', expectedRevision: 1 })).status, 200);
});

test('a coupon applies to an active sale once, stale merchant changes conflict and the accepted order is unchanged', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops;
    const shop_id = shopA._id;
    const client = ctx.vendorAClient();
    const api = '/api/promotions/admin';
    const created = await client.unsafePost(api, { name: 'Sale offer', code: 'STACKQA', type: 'FIXED_AMOUNT',
        value: 10, isActive: true, usageLimit: 1, minSubtotal: 0 });
    assert.equal(created.status, 201);
    const promo = created.body.data;
    const url = api + '/' + promo._id;
    const update = { name: 'Revised sale offer', expectedUpdatedAt: promo.updatedAt };
    const changed = await client.unsafePatch(url, update);
    assert.equal(changed.status, 200);
    assert.equal((await client.unsafePatch(url, { ...update, name: 'Stale editor' })).status, 409);
    await ScheduledSale.create({ shop_id, scope: 'all_products', startsAt: new Date(Date.now()-60000),
        endsAt: new Date(Date.now()+3600000), status: 'active', name: 'Sandbox sale', discountType:'fixed', discountValue: 20 });
    const body = makeCheckoutPayload({ ...ctx.data.products.productA, promotionCode: promo.code });
    const payload = await addCheckoutProof({ shop: shopA, payload: body });
    const reply = await ctx.client().unsafePost('/api/public/orders', payload);
    assert.equal(reply.status, 201, reply.body.code);
    const order = await Order.findOne({ shop_id, 'promotion.code': promo.code }).lean();
    assert.equal(order.pricing.subtotal, ctx.data.products.productA.variant.pricing.price - 20);
    assert.equal(order.pricing.discount, 10);
    const used = await Promotion.findById(promo._id);
    assert.equal(used.usageCount, 1);
    const saved = await client.unsafePatch(url, { value: 12, expectedUpdatedAt: used.updatedAt.toISOString() });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.data.usageCount, 1);
    assert.deepEqual((await Order.findById(order._id).lean()).acceptedPricing, order.acceptedPricing);
});
