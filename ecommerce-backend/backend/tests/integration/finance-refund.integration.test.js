'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createLaunchSafetyContext, Order } = require('../helpers/launchSafetyHarness');
const { fixtureQuote, refund, collect, assertFullyRefunded } = require('../helpers/refundFixture.cjs');
const { financeActors, base, proposal } = require('../helpers/financeFixture.cjs');
const { facts } = require('../../services/finance/facts');
const ReturnRequest = require('../../models/ReturnRequest');
const Entry = require('../../models/FinanceEntry');
const FinancialFact = require('../../models/FinancialFact');

async function setup(t, withCollection = true) {
    const ctx = await createLaunchSafetyContext(t);
    const { orderA } = ctx.data.orders;
    const orderId = orderA._id;
    const line = { ...orderA.items[0].toObject(), quantity: 2, price: 10.49,
        total: 20.98, couponDiscount: 0.01 };
    await fixtureQuote(orderId, { items: [line], promotion: { code: 'TEST', discountAmount: 0.01 },
        pricing: { subtotal: 20.98, discount: 0.01, shipping: 80, tax: 1, total: 101.97 } });
    const vendor = ctx.vendorAClient();
    const delivered = await vendor.unsafePatch('/api/admin/orders/' + orderId + '/status', { status: 'Delivered' });
    assert.equal(delivered.status, 200);
    const actors = withCollection ? await collect(ctx, orderId) : await financeActors(ctx);
    const request = () => ReturnRequest.create({ shop_id: orderA.shop_id, order_id: orderId,
        customer_id: orderA.customer, status: 'Approved', reason: 'Synthetic return',
        items: [{ ...line, quantity: 1, refundAmount: 10.49 }], refund: { amount: 10.49 } });
    const receive = async () => {
        const row = await request();
        const result = await vendor.unsafePatch('/api/admin/returns/' + row._id + '/status',
            { status: 'Received', receiptItems: [{ productId: line.productId, variantId: line.variantId,
                restockQuantity: 0, dispositionNote: 'Damaged item' }] });
        assert.equal(result.status, 200);
        return ReturnRequest.findById(row._id);
    };
    return { actors, vendor, request, receive, orderId, state: async () => facts(await Order.findById(orderId).lean()) };
}

test('approved partial COD refunds preserve exact one-paisa remainder, simultaneous attempts and replay', async t => {
    const { actors, receive, orderId, state, vendor } = await setup(t);
    const customerId = (await Order.findById(orderId)).customer;
    const spend = async () => (await vendor.get('/api/admin/customers/' + customerId + '/purchases')).body.data.paidPaisa;
    const first = await receive(), second = await receive();
    assert.equal(first.refund.amount, 10.49);
    assert.equal(second.refund.amount, 10.48);
    const results = await Promise.all([refund(actors, second), refund(actors, second)]);
    assert.deepEqual(results.map(row => row.status).sort(), [200, 409]);
    assert.equal((await state()).refundedPaisa, 1048);
    assert.equal(await spend(), 9149);
    const operationId = results.find(row => row.status === 200).body.data.operationId;
    const replay = await actors.checker.unsafePost(base + '/proposals/' + operationId + '/approve',
        { version: 4, evidence: 'Private duplicate ' + randomUUID(), reason: 'Duplicate evidence replay' });
    assert.equal(replay.status, 409);
    assert.equal((await refund(actors, first, 91.49, 80, 1)).status, 200);
    await assertFullyRefunded(orderId);
    assert.equal(await spend(), 0);
    assert.equal(await FinancialFact.countDocuments({ kind: 'refund' }), 2);
    assert.equal(await Entry.countDocuments({ kind: 'refund', event: 'approval' }), 2);
});

for (const scenario of ['missing collection', 'excess delivery', 'excess tax', 'excess goods',
    'overlapping pending quantities', 'tampered receipt', 'excess historical shipping']) {
    test('two-person refund holds ' + scenario + ' without recording payment', async t => {
        const { actors, receive, request, orderId, state } = await setup(t, scenario !== 'missing collection');
        const row = await receive();
        let [amount, shipping, tax] = [10.49, 0, 0];
        if (scenario === 'excess delivery') [amount, shipping] = [90.50, 80.01];
        if (scenario === 'excess tax') [amount, tax] = [11.50, 1.01];
        if (scenario === 'excess goods') amount = 10.50;
        if (scenario === 'overlapping pending quantities') {
            const other = await request();
            await ReturnRequest.updateOne({ _id: other._id }, { $set: { 'items.0.quantity': 2 } });
        }
        if (scenario === 'tampered receipt') {
            await ReturnRequest.updateOne({ _id: row._id }, { $set: { 'items.0.quantity': 2 } });
        }
        if (scenario === 'excess historical shipping') {
            const id = new (require('mongoose').Types.ObjectId)();
            await FinancialFact.create({ shop_id: row.shop_id, order_id: orderId, kind: 'refund',
                return_id: id, key: 'refund:' + id, occurredAt: new Date(),
                snapshot: { items: [], refund: { amount: 75, shippingAmount: 75, taxAmount: 0 } } });
            [amount, shipping] = [16.49, 6];
        }
        const result = await refund(actors, row, amount, shipping, tax);
        assert.equal(result.status, 409);
        assert.equal(result.body.code, 'FINANCE_REVIEW_REQUIRED');
        assert.equal((await state()).held, true);
        assert.equal((await ReturnRequest.findById(row._id)).refund.status, 'Pending');
        assert.equal(await FinancialFact.countDocuments({ kind: 'refund', return_id: row._id }), 0);
        assert.equal(await Entry.countDocuments({ kind: 'refund', event: 'approval' }), 0);
    });
}

test('failure while appending the refund rolls back approval and permits retry of the same operation', async t => {
    const { actors, receive, orderId, state } = await setup(t);
    const row = await receive();
    const body = proposal({ version: 2, kind: 'refund', amountPaisa: 1049, returnId: String(row._id) });
    assert.equal((await actors.maker.unsafePost(base + '/orders/' + orderId + '/proposals', body)).status, 201);
    const approve = () => actors.checker.unsafePost(base + '/proposals/' + body.operationId + '/approve',
        { version: 3, evidence: body.evidence, reason: 'Independent synthetic verification' });
    t.mock.method(FinancialFact, 'create', async () => { throw Error('synthetic refund write error'); }, { times: 1 });
    assert.equal((await approve()).status, 503);
    assert.equal((await state()).version, 3);
    assert.equal((await state()).refundedPaisa, 0);
    assert.equal(await Entry.countDocuments({ kind: 'refund', event: 'approval' }), 0);
    assert.equal((await ReturnRequest.findById(row._id)).status, 'Received');
    assert.equal((await approve()).status, 200);
    assert.equal((await state()).refundedPaisa, 1049);
    assert.equal((await ReturnRequest.findById(row._id)).status, 'Refunded');
});

test('a new reservation fences a prior proposal, without enabling a merchant refund or closure', async t => {
    const { actors, vendor, receive, orderId, state } = await setup(t);
    const row = await receive();
    const body = proposal({ version: 2, kind: 'refund', amountPaisa: 1049, returnId: String(row._id) });
    assert.equal((await actors.maker.unsafePost(base + '/orders/' + orderId + '/proposals', body)).status, 201);
    const opened = await ReturnRequest.create({
        shop_id: row.shop_id, order_id: orderId, customer_id: row.customer_id,
        status: 'Requested', reason: 'Further inspection', items: row.items.map(item => item.toObject()),
        refund: { amount: 10.49 }, proof: { images: [{ url: 'https://example.invalid/synthetic-proof' }] }
    });
    const endpoint = '/api/admin/returns/' + opened._id;
    assert.equal((await vendor.unsafePatch(endpoint + '/status', { status: 'Approved' })).status, 200);
    const approval = await actors.checker.unsafePost(base + '/proposals/' + body.operationId + '/approve',
        { version: 3, evidence: body.evidence, reason: 'Synthetic version change check' });
    assert.equal(approval.status, 409);
    assert.equal((await state()).held, true);
    assert.equal((await state()).refundedPaisa, 0);
    const route = '/api/admin/returns/' + row._id;
    assert.equal((await vendor.unsafePatch(route + '/refund', { status: 'NotRequired', amount: 0 })).status, 400);
    assert.equal((await vendor.unsafePatch(route + '/status', { status: 'Closed' })).status, 409);
    assert.equal((await ReturnRequest.findById(row._id)).refund.status, 'Pending');
});
