'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Order, Product, InventoryLog, createLaunchSafetyContext } = require('../helpers/launchSafetyHarness');
const { fixtureQuote, refund, collect, assertFullyRefunded } = require('../helpers/refundFixture.cjs');
const { buildReturnItems, total } = require('../../services/returns/refundValue');
const ReturnRequest = require('../../models/ReturnRequest');
const FinancialFact = require('../../models/FinancialFact');

for (const partial of [false, true]) {
    test('repeated variant lines preserve the coupon remainder and cap receipts for ' +
        (partial ? 'split returns' : 'a full return'), async t => {
        const ctx = await createLaunchSafetyContext(t);
        const vendor = ctx.vendorAClient();
        const orderId = ctx.data.orders.orderA._id;
        const line = { ...ctx.data.orders.orderA.items[0].toObject(), quantity: 1, price: 10.49, total: 10.49 };
        await fixtureQuote(orderId, {
            items: [{ ...line, couponDiscount: 0.01 }, { ...line, couponDiscount: 0 }],
            pricing: { subtotal: 20.98, discount: 0.01, shipping: 80, tax: 0, total: 100.97 },
            promotion: { code: 'SPLIT', discountAmount: 0.01 }
        });
        assert.equal((await vendor.unsafePatch('/api/admin/orders/' + orderId + '/status',
            { status: 'Delivered' })).status, 200);
        const actors = await collect(ctx, orderId);
        const order = await Order.findById(orderId).lean();
        const unit = { productId: String(line.productId), variantId: String(line.variantId), quantity: 1 };
        const full = buildReturnItems(order);
        assert.equal(full.length, 1);
        assert.equal(full[0].quantity, 2);
        assert.equal(full[0].refundAmount, 20.97);
        assert.deepEqual(buildReturnItems(order, [unit, unit]), full);
        assert.deepEqual(buildReturnItems(order, [{ ...unit, quantity: 2 }]), full);
        assert.throws(() => buildReturnItems(order, [unit, unit, unit]));
        assert.throws(() => buildReturnItems(order, [{ ...unit, variantId: '000000000000000000000000' }]));
        assert.throws(() => buildReturnItems(order, [{ ...unit, quantity: 0.5 }]));

        const stock = async () => (await Product.findById(line.productId)).variants.id(line.variantId).stock;
        const initial = await stock();
        const receive = async (items, status = 200) => {
            const row = await ReturnRequest.create({ shop_id: order.shop_id, order_id: orderId,
                customer_id: order.customer, status: 'Approved', reason: 'Repeated variant return',
                items, refund: { amount: total(items) } });
            const response = await vendor.unsafePatch('/api/admin/returns/' + row._id + '/status', {
                status: 'Received', receiptItems: [{ ...unit, restockQuantity: items[0].quantity }]
            });
            assert.equal(response.status, status);
            return ReturnRequest.findById(row._id);
        };

        if (partial) {
            const first = await receive(buildReturnItems(order, [unit]));
            assert.equal(first.refund.amount, 10.48);
            assert.equal((await Order.findById(orderId)).status, 'Delivered');
            assert.equal((await refund(actors, first)).status, 200);
            const second = await receive(buildReturnItems(order, [unit]));
            assert.equal(second.refund.amount, 10.49);
            assert.equal((await refund(actors, second, 90.49, 80)).status, 200);
        } else {
            const request = await receive(full);
            assert.equal(request.refund.amount, 20.97);
            assert.equal((await refund(actors, request, 100.97, 80)).status, 200);
        }
        assert.equal((await Order.findById(orderId)).status, 'Returned');
        await assertFullyRefunded(orderId);
        const excess = await receive(buildReturnItems(order, [unit]), 400);
        assert.equal(excess.status, 'Approved');
        assert.equal(excess.receivedAt, undefined);
        assert.equal(await stock(), initial + 2);
        assert.equal(await InventoryLog.countDocuments({ referenceId: orderId, type: 'RETURN' }), partial ? 2 : 1);
        assert.equal(await FinancialFact.countDocuments({ order_id: orderId, kind: 'refund' }), partial ? 2 : 1);
    });
}
