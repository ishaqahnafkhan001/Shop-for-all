'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext } = require('../helpers/launchSafetyHarness');
const AnalyticsEvent = require('../../models/AnalyticsEvent');
const Product = require('../../models/Product');
const Order = require('../../models/Order');
const Banner = require('../../models/Banner');
const DataRequest = require('../../models/DataRequest');
const ReturnRequest = require('../../models/ReturnRequest');
const Asset = require('../../models/StoreBuilderAsset');
const Subscription = require('../../models/Subscription');
const Invoice = require('../../models/Invoice');
const Payment = require('../../models/PaymentTransaction');
const { verifyManualPayment, rejectManualPayment } = require('../../services/billing/paymentVerificationService');
const { retireAssetIfUnreferenced } = require('../../services/shops/storeBrandingService');

test('public observations bind published products and variants to their store and reject identity, order and value claims', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shops: { shopA }, products: { productA, productB }, identities, orders } = ctx.data;
    const post = body => ctx.client().unsafePost('/api/analytics/event', body);
    const base = { eventType: 'product_view', sessionId: 'synthetic_observation', subdomain: shopA.subdomain,
        product_id: String(productA.product._id), variant_id: String(productA.variant._id) };
    const good = await post(base);
    assert.equal(good.status, 201, JSON.stringify(good.body));
    assert.equal((await post({ subdomain: shopA.subdomain, sessionId: base.sessionId, eventType: 'search',
        metadata: { query: 'A synthetic bag', resultCount: 2 } })).status, 201);
    const row = await AnalyticsEvent.findOne({ sessionId: base.sessionId, eventType: 'product_view' });
    assert.equal(String(row.shop_id), String(shopA._id));
    assert.equal(row.customer_id, null);
    assert.equal(row.order_id, null);
    assert.equal(row.value, 0);
    const count = await AnalyticsEvent.countDocuments();
    for (const extra of [
        { product_id: String(productB.product._id), variant_id: String(productB.variant._id) },
        { variant_id: String(productB.variant._id) }, { subdomain: 'launchshopb' }
    ]) assert.equal((await post({ ...base, ...extra })).status, 404);
    for (const extra of [
        { eventType: 'order_placed' }, { order_id: orders.orderB._id }, { customerId: identities.customerB.user._id },
        { value: 100 }, { metadata: { password: 'never-store' } }, { pageUrl: 'https://example.invalid/?token=never-store' },
        { shop_id: shopA._id }, { product_id: { $ne: null } }
    ]) assert.equal((await post({ ...base, ...extra })).status, 400);
    await Product.updateOne({ _id: productA.product._id }, { $set: { isActive: false } });
    assert.equal((await post(base)).status, 404);
    assert.equal(await AnalyticsEvent.countDocuments(), count);
});

test('unverified historical conversions cannot alter merchant summaries or product metrics', async t => {
    const ctx = await createLaunchSafetyContext(t), vendor = ctx.vendorAClient();
    const { shops: { shopA }, products: { productA }, orders: { orderB } } = ctx.data;
    const read = async path => {
        const response = await vendor.get('/api/admin/growth/' + path + '?range=7');
        assert.equal(response.status, 200, JSON.stringify(response.body));
        return response.body.data;
    };
    const before = (await read('overview')).summary;
    assert.equal(before.orders, 1);
    for (const eventType of ['order_placed', 'product_view']) {
        await AnalyticsEvent.collection.insertOne({ eventType, shop_id: shopA._id, order_id: orderB._id,
            product_id: productA.product._id, sessionId: 'legacy-event', createdAt: new Date() });
    }
    assert.deepEqual((await read('overview')).summary, before);
    const detail = await read('products/' + productA.product._id);
    assert.equal(detail.metrics.orders, 1);
    assert.equal(detail.metrics.views, 1);
});

test('synthetic foreign nested references never populate customer, return, privacy or storefront reads', async t => {
    const ctx = await createLaunchSafetyContext(t), vendor = ctx.vendorAClient();
    const { shops: { shopA }, products: { productB }, identities: { customerB, vendorB }, orders: { orderA, orderB } } = ctx.data;
    const shop_id = shopA._id;
    // Raw inserts emulate historical bad links while exercising the current HTTP readers.
    await Order.collection.updateOne({ _id: orderA._id }, { $set: { customer: customerB.user._id } });
    const { insertedId } = await ReturnRequest.collection.insertOne({ shop_id, isDeleted: false,
        order_id: orderB._id, customer_id: customerB.user._id, status: 'Pending' });
    await DataRequest.collection.insertOne({ shop_id, customer_id: customerB.user._id, handledBy: vendorB.user._id });
    await Banner.collection.insertOne({ shop_id, title: 'Orphaned link', type: 'scheduled_product',
        scheduledProduct: productB.product._id, isActive: true, startsAt: null, endsAt: null });
    for (const endpoint of ['/api/admin/orders', '/api/admin/returns', '/api/admin/returns/' + insertedId,
        '/api/admin/privacy/data-requests', '/api/banners', '/api/banners/storefront/launchshopa/active']) {
        const response = await vendor.get(endpoint);
        assert.equal(response.status, 200, endpoint + ' ' + JSON.stringify(response.body));
        for (const marker of [customerB.email, vendorB.email, productB.product.title, String(orderB._id), String(customerB.user._id)]) {
            assert.equal(response.text.includes(marker), false, endpoint + ' included a foreign field');
        }
    }
    const detail = (await vendor.get('/api/admin/returns/' + insertedId)).body.data;
    assert.equal(detail.order_id, null);
    assert.equal(detail.customer_id, null);
    assert.deepEqual((await ctx.client().get('/api/banners/storefront/launchshopa/active')).body, []);
});

test('a selected CSV, foreign mutation, cache and asset retirement stay in the originating shop', async t => {
    const ctx = await createLaunchSafetyContext(t), vendor = ctx.vendorAClient();
    const { shops: { shopA, shopB }, products: { productA, productB }, orders: { orderB } } = ctx.data;
    for (const [shop, own, foreign] of [[shopA, productA, productB], [shopB, productB, productA], [shopA, productA, productB]]) {
        const bootstrap = await ctx.client().get('/api/storefront/' + shop.subdomain + '/bootstrap');
        assert.equal(bootstrap.status, 200);
        assert.ok(bootstrap.body.data.products.some(product => product._id === String(own.product._id)));
        assert.ok(!bootstrap.text.includes(String(foreign.product._id)));
    }
    await Product.updateOne({ _id: productA.product._id }, { $set: { shop_id: shopB._id } });
    assert.equal(String((await Product.findById(productA.product._id)).shop_id), String(shopA._id));
    const csv = await vendor.get('/api/admin/products/export.csv?ids=' + [productA.product._id, productB.product._id].join(','));
    assert.equal(csv.status, 200, csv.text);
    assert.ok(csv.text.includes(String(productA.product._id)));
    assert.ok(!csv.text.includes(String(productB.product._id)));
    const before = await Order.findById(orderB._id).lean();
    const denied = await vendor.unsafePatch('/api/admin/orders/' + orderB._id + '/status', { status: 'Confirmed' });
    assert.equal(denied.status, 404);
    assert.deepEqual(await Order.findById(orderB._id).lean(), before);
    const { insertedId } = await Asset.collection.insertOne({ shop_id: shopB._id, status: 'active',
        publicId: 'synthetic-branding', url: 'https://example.invalid/synthetic-branding' });
    await retireAssetIfUnreferenced(shopA._id, insertedId);
    assert.equal((await Asset.findById(insertedId)).status, 'active');
    await retireAssetIfUnreferenced(shopB._id, insertedId);
    assert.equal((await Asset.findById(insertedId)).status, 'retired');
});

test('platform review rejects a payment linked to another tenant subscription without committing either side', async t => {
    const ctx = await createLaunchSafetyContext(t), client = ctx.vendorAClient();
    const invoice = (await client.unsafePost('/api/admin/billing/invoices', { planName: 'Starter', billingCycle: 'monthly' })).body.data;
    const payment = (await client.unsafePost('/api/admin/billing/invoices/' + invoice.id + '/submit-payment', {
        provider: 'manual_bkash', amount: invoice.amount, transactionId: 'synthetic-scope' })).body.data;
    const foreign = await Subscription.findOne({ shopId: ctx.data.shops.shopB._id }).lean();
    await Invoice.collection.updateOne({ _id: (await Invoice.findById(invoice.id))._id }, { $set: { subscriptionId: foreign._id } });
    const state = () => Promise.all([Subscription.findById(foreign._id).lean(), Payment.findById(payment.id).lean(),
        Invoice.findById(invoice.id).lean()]);
    const before = await state();
    await assert.rejects(verifyManualPayment({ paymentId: payment.id }), /ownership mismatch/);
    await assert.rejects(rejectManualPayment({ paymentId: payment.id, rejectionReason: 'Synthetic review' }), /ownership mismatch/);
    assert.deepEqual(await state(), before);
});
