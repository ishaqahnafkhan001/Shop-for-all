'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const id = () => new mongoose.Types.ObjectId();
const { createLaunchSafetyContext, Order, Product } = require('../helpers/launchSafetyHarness');
const { fixtureQuote, refund, collect } = require('../helpers/refundFixture.cjs');
const { financeActors, base, proposal, record } = require('../helpers/financeFixture.cjs');
const { getSalesReport } = require('../../services/orders/salesReportService');
const { getDashboardOverviewResponse } = require('../../services/orders/orderAnalyticsService');
const { monthlyReport } = require('../../services/billing/subscriptionReceipts');
const ReturnRequest = require('../../models/ReturnRequest');
const Fact = require('../../models/FinancialFact');

async function delivery(t) {
    const ctx = await createLaunchSafetyContext(t);
    const order = ctx.data.orders.orderA;
    const line = { ...order.items[0].toObject(), quantity: 2, price: 10.49, total: 20.98,
        couponDiscount: 0.01, buyingPrice: 3.21 };
    await fixtureQuote(order._id, { items: [line], promotion: { code: 'TEST', discountAmount: 0.01 },
        pricing: { subtotal: 20.98, discount: 0.01, shipping: 80, tax: 1, total: 101.97 } });
    const vendor = ctx.vendorAClient();
    assert.equal((await vendor.unsafePatch('/api/admin/orders/' + order._id + '/status', { status: 'Delivered' })).status, 200);
    return { ctx, vendor, order, line, read: () => getSalesReport({ tenantId: order.shop_id }) };
}

test('two-person delivery correction posts one signed inverse without touching money or inventory', async t => {
    const { ctx, order, line, vendor, read } = await delivery(t);
    const actors = await financeActors(ctx);
    const original = await Fact.findOne({ kind: 'delivery', order_id: order._id }).lean();
    const before = await Product.findById(line.productId).lean();
    const input = proposal({ kind: 'correction', reverses: String(original._id), amountPaisa: 10197 });
    const url = base + '/orders/' + order._id + '/proposals';
    const approve = base + '/proposals/' + input.operationId + '/approve';
    const check = { version: 1, evidence: input.evidence, reason: 'Checked independent correction evidence' };
    assert.ok([401, 403, 404].includes((await vendor.unsafePost(url, input)).status));
    const foreign = await Fact.create({ shop_id: ctx.data.shops.shopB._id, key: original.key, kind: 'delivery',
        order_id: order._id, occurredAt: original.occurredAt, snapshot: original.snapshot });
    assert.equal((await actors.maker.unsafePost(url, { ...input, reverses: String(foreign._id) })).status, 409);
    const start = await actors.maker.unsafePost(url, input);
    assert.equal(start.status, 201, JSON.stringify(start.body));
    assert.ok([403, 409].includes((await actors.maker.unsafePost(approve, check)).status));
    assert.equal((await actors.checker.unsafePost(approve, { ...check, version: 0 })).status, 409);
    assert.equal((await read()).summary.paisa.revenue, 2097);
    const verifier = require('../../services/finance/verification');
    const fixture = verifier.verify;
    verifier.verify = async () => false;
    try {
        assert.equal((await actors.checker.unsafePost(approve, check)).status, 503);
        assert.equal(await Fact.countDocuments({ kind: 'correction' }), 0);
    } finally { verifier.verify = fixture; }
    const results = await Promise.all([actors.checker.unsafePost(approve, check), actors.checker.unsafePost(approve, check)]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    const current = await read();
    assert.equal(current.meta.coverage.corrections, 1);
    assert.equal(current.summary.paisa.revenue, 0);
    assert.equal(current.summary.paisa.cost, 0);
    assert.equal(current.summary.paisa.shipping, 0);
    assert.equal(current.summary.paisa.tax, 0);
    assert.equal(current.summary.bookedPaisa, 10197);
    const correction = await Fact.findOne({ kind: 'correction' }).lean();
    const later = await getSalesReport({ tenantId: order.shop_id, from: correction.occurredAt,
        to: new Date(+correction.occurredAt + 1) });
    assert.equal(later.summary.paisa.revenue, -2097);
    assert.equal(later.summary.paisa.orderValue, -10197);
    assert.deepEqual(await Fact.findById(original._id).lean(), original);
    assert.deepEqual(await Product.findById(line.productId).lean(), before);
    const held = await Order.findById(order._id);
    assert.equal(held.status, 'Delivered');
    assert.equal(held.financeCorrectionHold, true);
    assert.equal(held.payment.status, 'Pending');
    assert.notEqual((await record(actors, order._id, { kind: 'collection', amountPaisa: 10197 })).status, 200);
});

test('partial refund, COD, inventory, dashboard, CSV and approved refund correction reconcile exactly', async t => {
    const { ctx, order, line, vendor, read } = await delivery(t);
    const actors = await collect(ctx, order._id);
    const delivered = await Fact.findOne({ kind: 'delivery', order_id: order._id });
    assert.equal((await record(actors, order._id, { kind: 'correction', amountPaisa: 10197,
        reverses: String(delivered._id) })).status, 409);
    const row = await ReturnRequest.create({ shop_id: order.shop_id, order_id: order._id,
        customer_id: order.customer, status: 'Approved', reason: 'Synthetic return',
        items: [{ ...line, quantity: 1, refundAmount: 10.49 }], refund: { amount: 10.49 } });
    const url = '/api/admin/returns/' + row._id + '/status';
    assert.equal((await vendor.unsafePatch(url, { status: 'Received', receiptItems: [{ productId: line.productId,
        variantId: line.variantId, restockQuantity: 0, dispositionNote: 'Damaged item' }] })).status, 200);
    assert.equal((await refund(actors, await ReturnRequest.findById(row._id))).status, 200);
    const report = await read();
    assert.equal(report.meta.coverage.linkConflicts ?? 0, 0);
    assert.equal(report.summary.collectionPaisa, 10197);
    assert.equal(report.summary.remittancePaisa, 0);
    assert.equal(report.summary.receivedClaimsPaisa, 1049);
    assert.deepEqual(report.summary.paisa, { gross: 2098, discount: 1, refunds: 1049, revenue: 1048, cost: 642,
        shipping: 8000, tax: 100, shippingRefunds: 0, taxRefunds: 0, orderValue: 10197, profit: 406 });
    const dashboard = await getDashboardOverviewResponse(String(order.shop_id));
    assert.equal(dashboard.data.revenue.overview.totalRevenue, 10.48);
    const inventory = await vendor.get('/api/admin/inventory/revenue');
    assert.equal(inventory.body.data.totalRevenue, 10.48);
    const csv = await vendor.get('/api/admin/analytics?format=csv');
    assert.match(csv.text, /"summary".*,10.48,6.42,4.06,80,1,0,0,.*10197,10197,0,1048,/);
    const original = await Fact.findOne({ kind: 'refund', order_id: order._id }).lean();
    const result = await record(actors, order._id, { kind: 'correction', amountPaisa: 1049, reverses: String(original._id) });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    const corrected = await read();
    assert.equal(corrected.summary.paisa.revenue, 2097);
    assert.equal(corrected.summary.collectionPaisa, 10197);
    assert.deepEqual(await Fact.findById(original._id).lean(), original);
    assert.equal((await vendor.unsafePatch(url, { status: 'Closed' })).status, 409);
});

test('subscription refund occurrence recognizes exact partial amounts independently of payment updates', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop_id = ctx.data.shops.shopA._id, payment_id = id(), invoiceId = id();
    const jan = new Date('2025-01-01T00:00:00+06:00'), feb = new Date('2025-02-01T00:00:00+06:00');
    const mar = new Date('2025-03-01T00:00:00+06:00');
    const currency = 'BDT';
    await require('../../models/Invoice').collection.insertOne({ _id: invoiceId, shopId: shop_id,
        status: 'paid', currency, amountPaisa: 12345, paidAt: jan, currentPaymentId: payment_id });
    await Fact.create({ shop_id, payment_id, kind: 'subscription_receipt', key: 'subscription_receipt:' + payment_id,
        occurredAt: jan, snapshot: { invoiceId: String(invoiceId), currency, amountPaisa: 12345, plan: 'Synthetic',
            cycle: 'monthly', termsDigest: 'e'.repeat(64) } });
    const partial = async amountPaisa => {
        const evidenceId = String(id());
        await Fact.create({ shop_id, payment_id, kind: 'subscription_refund', key: 'subscription_refund:' + evidenceId,
            occurredAt: feb, snapshot: { invoiceId: String(invoiceId), currency, evidenceId, amountPaisa } });
    };
    await partial(521);
    await partial(631);
    assert.equal((await monthlyReport(jan, feb)).netCollected, 123.45);
    const result = await monthlyReport(feb, mar);
    assert.equal(result.refundPaisa, 1152);
    assert.equal(result.netCollected, -11.52);
    await partial(12000);
    assert.equal((await monthlyReport(feb, mar)).netCollected, null);
});

test('period index bounds events, repeated variants count once, missing costs stay unknown, duplicates fail', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop_id = ctx.data.shops.shopA._id;
    const order_id = id(), deletedProductId = id(), variantId = id();
    const from = new Date('2025-07-22T00:00:00+06:00'), to = new Date(+from + 86400000);
    const line = { productId: deletedProductId, variantId, quantity: 1, total: 1.23, price: 1.23, couponDiscount: 1.23 };
    const original = { shop_id, order_id, key: 'delivery:' + order_id, kind: 'delivery', occurredAt: from,
        snapshot: { items: [line, line], pricing: { total: 0, discount: 2.46 }, shipping: { deliveredAt: from } } };
    await Fact.createIndexes();
    await Fact.create(original);
    await assert.rejects(Fact.create(original), { code: 11000 });
    await Fact.insertMany(Array.from({ length: 512 }, (_, i) => {
        const order_id = id(), occurredAt = new Date(+from - (i + 1) * 86400000);
        return { ...original, shop_id: i % 2 ? shop_id : ctx.data.shops.shopB._id, order_id, key: 'delivery:' + order_id,
            occurredAt, snapshot: { ...original.snapshot, shipping: { deliveredAt: occurredAt } } };
    }));
    const plan = await Fact.find({ shop_id, occurredAt: { $gte: from, $lt: to },
        kind: { $in: ['delivery', 'refund', 'restock', 'correction'] } }).limit(10001).explain('executionStats');
    assert.match(JSON.stringify(plan.queryPlanner.winningPlan), /IXSCAN/);
    const { nReturned, totalDocsExamined, totalKeysExamined } = plan.executionStats;
    t.diagnostic(JSON.stringify({ nReturned, totalDocsExamined, totalKeysExamined }));
    assert.equal(nReturned, 1);
    assert.ok(totalDocsExamined <= 2);
    const result = await getSalesReport({ tenantId: shop_id, from, to });
    assert.equal(result.summary.paisa.gross, 246);
    assert.equal(result.summary.paisa.revenue, 0);
    assert.equal(result.products[0].orders, 1);
    assert.equal(result.products[0].quantity, 2);
    assert.equal(result.products[0].profit, null);
    assert.equal(result.meta.incomplete, true);
    await assert.rejects(getSalesReport({ tenantId: shop_id, from, to: new Date(+from + 367 * 86400000) }), { statusCode: 422 });
});

test('rollup reruns ignore invented purchases and count shop, order and product independently', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { orderA } = ctx.data.orders;
    const shop_id = orderA.shop_id, product_id = orderA.items[0].productId;
    const { dayKey } = require('../../services/orders/reportingMetrics');
    const { rollupDay } = require('../../scripts/runAnalyticsRollup');
    const { rollupManifest } = require('../../services/orders/reportReconciliation');
    const ShopDaily = require('../../models/ShopDailyMetric'), ProductDaily = require('../../models/ProductDailyMetric');
    const createdAt = new Date(Date.now() - 3 * 86400000);
    const date = dayKey(createdAt);
    const line = orderA.items[0].toObject();
    await Order.collection.updateOne({ _id: orderA._id }, { $set: { createdAt, status: 'Pending',
        items: [line, { ...line, variantId: id() }, { ...line, productId: id(), variantId: id() }] } });
    await Order.collection.insertOne({ shop_id, createdAt, status: 'Cancelled', items: [line], isDeleted: false });
    const event = { shop_id, createdAt, product_id };
    await require('../../models/AnalyticsEvent').collection.insertMany([
        { ...event, eventType: 'product_view' },
        { ...event, origin: 'storefront-v1', eventType: 'order_placed', amount: 90000 },
        { ...event, origin: 'storefront-v1', eventType: 'product_view' },
        { ...event, origin: 'storefront-v1', product_id: ctx.data.orders.orderB.items[0].productId, eventType: 'product_view' }
    ]);
    const first = await rollupDay(createdAt);
    assert.deepEqual(await rollupDay(createdAt), first);
    const shops = await ShopDaily.find({ shop_id }).lean();
    assert.equal(shops.length, 1);
    const shop = shops[0];
    assert.equal(shop.date.toISOString(), new Date(date + 'T00:00:00+06:00').toISOString());
    assert.equal(shop.views, 1);
    assert.equal(shop.orders, 2);
    assert.equal(shop.deliveredOrders, 0);
    assert.equal(shop.netSalesPaisa, 0);
    assert.equal(await ProductDaily.countDocuments({ shop_id }), 2);
    assert.equal((await ProductDaily.findOne({ shop_id, product_id })).orders, 2);
    assert.deepEqual((await rollupManifest({ shopId: shop_id, date })).codes, ['INCOMPLETE_SOURCE']);
    await ShopDaily.updateOne({ shop_id }, { $set: { orders: 999 } });
    assert.ok((await rollupManifest({ shopId: shop_id, date })).codes.includes('SHOP_ROLLUP_CONFLICT'));
    assert.equal((await ShopDaily.findOne({ shop_id })).orders, 999, 'manifest cannot write');
});

test('read-only pages flag major units, undated events, duplicates, missing costs and refund conflicts', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { manifestPage } = require('../../services/orders/reportReconciliation');
    const { orderA } = ctx.data.orders;
    const shop_id = orderA.shop_id, order_id = id(), return_id = id();
    const line = { productId: orderA.items[0].productId, quantity: 1, total: 5, price: 5 };
    await Order.collection.insertOne({ _id: order_id, shop_id, status: 'Delivered', createdAt: new Date(),
        items: [line], pricing: { total: 5 } });
    const input = { shopId: shop_id, section: 'orders', limit: 1 };
    const first = await manifestPage(input);
    assert.ok(first.after);
    const second = await manifestPage({ ...input, after: first.after });
    const finding = [...first.findings, ...second.findings].find(row => row.id === String(order_id));
    assert.deepEqual(finding.codes, ['INVALID_DELIVERY_DATE', 'LEGACY_MAJOR_UNITS', 'MISSING_COST', 'MISSING_DELIVERY_FACT']);
    await ReturnRequest.collection.insertOne({ _id: return_id, shop_id, order_id, items: [line],
        status: 'Refunded', refund: { status: 'Refunded', amount: 12 } });
    const refunds = await manifestPage({ shopId: shop_id, section: 'returns' });
    assert.deepEqual(refunds.findings[0].codes, ['INVALID_REFUND_DATE', 'MISSING_REFUND_FACT', 'REFUND_CONFLICT']);
    await Fact.collection.insertMany(['delivery:old', 'delivery:duplicate'].map(key =>
        ({ key, shop_id, order_id, kind: 'delivery', occurredAt: null, snapshot: { items: [line] } })));
    const audit = await manifestPage({ shopId: shop_id, section: 'facts' });
    assert.equal(audit.findings.length, 2);
    assert.ok(audit.findings.every(row => row.codes.includes('DUPLICATE_FACT') && row.codes.includes('INVALID_EVENT_DATE')));
    assert.equal((await manifestPage({ shopId: ctx.data.shops.shopB._id, section: 'facts' })).scanned, 0);
    assert.equal(await Fact.countDocuments({ shop_id }), 2);

    // Dangling links in otherwise dated records cannot produce a silently
    // complete zero or a fabricated historical fallback.
    const from = new Date('2025-08-01T00:00:00+06:00'), to = new Date(+from + 86400000);
    const dangling = id();
    await Order.collection.insertOne({ _id: dangling, shop_id, status: 'Delivered', deliveryFactId: id(),
        shipping: { deliveredAt: from }, items: [line], pricing: { total: 5 } });
    await ReturnRequest.collection.insertOne({ shop_id, order_id: dangling, items: [line], status: 'Refunded',
        refund: { amount: 5, status: 'Refunded', refundedAt: from, financialFactId: id() } });
    const report = await getSalesReport({ tenantId: shop_id, from, to });
    assert.equal(report.meta.incomplete, true);
    assert.equal(report.meta.coverage.linkConflicts, 2);
    assert.equal(report.meta.coverage.legacyDeliveries, 0);
    assert.equal(report.meta.coverage.legacyRefunds, 0);
    assert.equal(report.summary.paisa.gross, 0);
});

test('inventory movement uses Dhaka day boundaries and honors zero threshold', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop_id = ctx.data.shops.shopA._id, vendor = ctx.vendorAClient();
    await require('../../models/InventoryLog').collection.insertMany([
        { shop_id, createdAt: new Date('2025-08-23T17:59:59.999Z'), change: 4 },
        { shop_id, createdAt: new Date('2025-08-23T18:00:00Z'), change: -2 }
    ]);
    const result = await vendor.get('/api/admin/inventory/movement?from=2025-08-23&to=2025-08-24');
    assert.deepEqual(result.body.data, [{ date: '2025-08-23', stockIn: 4, stockOut: 0 },
        { date: '2025-08-24', stockIn: 0, stockOut: -2 }]);
    const productId = id();
    await Product.collection.insertOne({ _id: productId, shop_id, isDeleted: false, title: 'Threshold fixture',
        slug: 'threshold-fixture', variants: [0, 1].map(stock => ({ _id: id(), stock, inventory: { lowStockThreshold: 3 } })) });
    const low = await vendor.get('/api/admin/inventory/low-stock?threshold=0');
    assert.equal(low.status, 200);
    assert.deepEqual(low.body.data.filter(row => row.productId === String(productId)).map(row => row.stock), [0]);
    assert.equal((await vendor.get('/api/admin/inventory/low-stock?threshold=-1')).status, 400);
});
