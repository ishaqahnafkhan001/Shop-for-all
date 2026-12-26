'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { Types } = require('mongoose');
const { createLaunchSafetyContext, makeCheckoutPayload, addCheckoutProof, InventoryLog, Order, Product, Promotion }
    = require('../helpers/launchSafetyHarness');
const Attempt = require('../../models/CheckoutAttempt');
const OTP = require('../../models/OTP');
const Subscription = require('../../models/Subscription');
const Job = require('../../models/Job');
const Fact = require('../../models/FinancialFact');
const Invoice = require('../../models/Invoice');
const { monthlyReport } = require('../../services/billing/subscriptionReceipts');

for (const guest of [true, false]) {
    const kind = guest ? 'guest' : 'account';
    test('PL-01 ' + kind + ' cutoff during commit preparation preserves a prior purchase and rolls back the new one', async t => {
        const ctx = await createLaunchSafetyContext(t);
        const shop = ctx.data.shops.shopA;
        const scope = { shop_id: shop._id };
        const { product, variant } = ctx.data.products.productA;
        const input = makeCheckoutPayload({ product, variant });
        const fields = guest ? input : {
            items: [{ productId: product._id, variantId: variant._id, quantity: 1 }],
            shipping: { address: { ...input.shippingAddress, phone: '01700000000' } },
            payment: { method: 'COD' }, consent: input.consent
        };
        const client = guest ? ctx.client() : ctx.customerAClient();
        const post = body => client.unsafePost(guest ? '/api/public/orders' : '/api/storefront/launchshopa/orders', body);
        const issue = changes => addCheckoutProof({ shop, payload: { ...fields, idempotencyKey: randomUUID(), ...changes } });
        const first = await issue();
        const accepted = await post(first);
        assert.equal(accepted.status, 201, accepted.text);
        const second = await issue({ promotionCode: 'SAVEA' });
        assert.ok(second.checkoutQuote);
        const state = async () => {
            const live = (await Product.findById(product._id)).variants.id(variant._id);
            return {
                stock: live.stock, inventory: live.inventory.stock,
                movements: await InventoryLog.countDocuments(scope),
                orders: await Order.countDocuments(scope),
                notices: await Job.countDocuments({ ...scope, name: { $in: ['shop.new_order', 'order.placed_receipt'] } }),
                coupon: (await Promotion.findOne({ ...scope, code: 'SAVEA' })).usageCount
            };
        };
        const before = await state();
        // Keep the real database, reservation and commit protocol. Only the local
        // application clock advances, within the 12s transaction retry deadline.
        const start = Date.now(), cutoff = start + 4000;
        const term = guest ? 'currentPeriodEnd' : 'cancelEffectiveAt';
        t.mock.timers.enable({ apis: ['Date'], now: start });
        const changed = await Subscription.updateOne({ shopId: shop._id }, { $set: { [term]: new Date(cutoff) } });
        assert.equal(changed.modifiedCount, 1);
        const update = Attempt.findOneAndUpdate;
        let advances = 0;
        t.mock.method(Attempt, 'findOneAndUpdate', function (...args) {
            const query = update.apply(this, args);
            if (args[1]?.$set?.phase !== 'committing') return query;
            const execute = query.exec;
            query.exec = async function (...params) {
                const result = await execute.apply(this, params);
                if (result) {
                    advances++;
                    t.mock.timers.setTime(cutoff);
                }
                return result;
            };
            return query;
        });
        const denied = await post(second);
        assert.equal(advances, 1, denied.text);
        assert.equal(denied.status, 403, denied.text);
        assert.equal(denied.body.code, 'SUBSCRIPTION_INACTIVE');
        const replay = await post(first);
        assert.equal(replay.status, 200, replay.text);
        assert.equal(replay.body.orderId, accepted.body.orderId);
        assert.equal(await Attempt.countDocuments({ ...scope, state: 'failed', phase: 'aborted' }), 1);
        assert.equal(await Order.countDocuments({ ...scope, checkoutIdempotencyKey: second.idempotencyKey }), 0);
        const proof = await OTP.findOne({ 'metadata.checkoutSessionId': second.checkoutSessionId });
        assert.ok(proof.verifiedAt && !proof.usedAt && !proof.consumedAt);
        assert.deepEqual(await state(), before);
    });
}

test('PL-32 each paid invoice must match its own receipt even when unmatched records cancel in the count', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const [a, b] = [ctx.data.shops.shopA._id, ctx.data.shops.shopB._id];
    const payment = new Types.ObjectId(), invoice = new Types.ObjectId();
    const from = new Date('2025-11-01T00:00:00+06:00'), to = new Date('2025-12-01T00:00:00+06:00');
    const paidAt = new Date(+to - 1);
    const currency = 'BDT', amountPaisa = 13997;
    await Invoice.collection.insertOne({ _id: invoice, shopId: a, invoiceNumber: 'acceptance-A',
        status: 'paid', currentPaymentId: payment, currency, amountPaisa, paidAt });
    await Fact.create({ shop_id: a, payment_id: payment, kind: 'subscription_receipt',
        key: 'subscription_receipt:' + payment, occurredAt: paidAt,
        snapshot: { currency, amountPaisa, invoiceId: String(invoice), termsDigest: 'a'.repeat(64),
            plan: 'Fixture', cycle: 'monthly' } });
    const original = await monthlyReport(from, to);
    assert.equal(original.incomplete, false);
    assert.equal(original.netCollected, 139.97);
    const nextMonth = new Date('2026-01-01T00:00:00+06:00');
    const evidenceId = String(new Types.ObjectId());
    await Fact.create({ shop_id: a, payment_id: payment, kind: 'subscription_refund',
        key: 'subscription_refund:' + evidenceId, occurredAt: to,
        snapshot: { invoiceId: String(invoice), currency, evidenceId, amountPaisa: 3593 } });
    assert.equal((await monthlyReport(from, to)).netCollected, 139.97);
    assert.equal((await monthlyReport(to, nextMonth)).netCollected, -35.93);
    // Synthetic historical contradiction. One linked invoice is cancelled and
    // a different paid invoice lacks its own fact. The counts still agree.
    await Invoice.collection.updateOne({ _id: invoice }, { $set: { status: 'cancelled' } });
    await Invoice.collection.insertOne({ shopId: b, invoiceNumber: 'acceptance-B', status: 'paid',
        currentPaymentId: new Types.ObjectId(), currency, amountPaisa: 8889, paidAt });
    const conflicted = await monthlyReport(from, to);
    const later = await monthlyReport(to, nextMonth);
    assert.deepEqual([conflicted.incomplete, conflicted.netCollected, later.incomplete, later.netCollected],
        [true, null, true, null]);
});

test('PL-04 rejecting a pending renewal cannot replace an existing grace deadline, even on replay', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const vendor = ctx.vendorAClient();
    const shopId = ctx.data.shops.shopA._id;
    const path = '/api/admin/billing/invoices';
    const quote = await vendor.unsafePost(path, { planName: 'Pro', billingCycle: 'monthly' });
    assert.equal(quote.status, 201, quote.text);
    const { id, amount } = quote.body.data;
    const payment = await vendor.unsafePost(path + '/' + id + '/submit-payment', {
        provider: 'manual_bank', transactionId: 'synthetic-' + id, amount
    });
    assert.equal(payment.status, 201, payment.text);
    // A day of grace elapsed while the payment awaited review.
    const day = 86400000, end = Date.now() - day;
    const { markPastDue } = require('../../services/billing/subscriptionService');
    const { rejectManualPayment } = require('../../services/billing/paymentVerificationService');
    const expired = await Subscription.findOneAndUpdate({ shopId }, {
        $set: { currentPeriodStart: new Date(end - 30 * day), currentPeriodEnd: new Date(end) }
    }, { returnDocument: 'after' });
    const prior = await markPastDue(expired);
    assert.equal(prior.status, 'past_due');
    assert.equal(prior.paymentReviewStatus, 'pending_approval');
    assert.equal(+prior.graceEndsAt, end + 3 * day);
    for (let attempt = 0; attempt < 2; attempt++) {
        await rejectManualPayment({ paymentId: payment.body.data.id, rejectionReason: 'Fixture payment not found' });
        const after = await Subscription.findOne({ shopId });
        assert.equal(after.paymentReviewStatus, 'rejected');
        assert.equal(after.status, 'past_due');
        assert.equal(+after.currentPeriodEnd, end);
        assert.equal(+after.graceEndsAt, end + 3 * day);
        assert.equal(after.entitlementVersion, prior.entitlementVersion);
    }
    assert.equal(await Fact.countDocuments({ kind: 'subscription_receipt', shop_id: shopId }), 0);
});
