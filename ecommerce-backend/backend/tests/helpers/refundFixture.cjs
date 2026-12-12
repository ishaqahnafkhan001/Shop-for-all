'use strict';

const assert = require('node:assert/strict');
const { verifyActiveFixture } = require('./ownedMongo.cjs');
const { Order } = require('./launchSafetyHarness');
const { createSnapshot } = require('../../services/finance/accepted');
const { parseTaka } = require('../../services/finance/money');
const { financeActors, record } = require('./financeFixture.cjs');
const { facts } = require('../../services/finance/facts');

// A synthetic test replaces the default quote prior to its first delivery.
// Never change a historical accepted receipt in production.
async function fixtureQuote(orderId, changes) {
    await verifyActiveFixture();
    const filter = { _id: orderId, deliveryFactId: null, financeRevision: 0 };
    const initial = await Order.findOne(filter).lean();
    const order = { ...initial, ...changes };
    order.payment = { method: 'COD', status: 'Pending', codLiabilityPaisa: parseTaka(order.pricing.total) };
    order.acceptedPricing = createSnapshot(order);
    const updated = await Order.collection.replaceOne(filter, order);
    assert.equal(updated.matchedCount, 1);
}

async function collect(ctx, id) {
    const actors = await financeActors(ctx);
    const { acceptedPricing } = await Order.findById(id).lean();
    const result = await record(actors, id, { kind: 'collection', amountPaisa: acceptedPricing.totalPaisa });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return actors;
}

const refund = (actors, request, amount = request.refund.amount, shipping = 0, tax = 0) =>
    record(actors, request.order_id, { kind: 'refund', amountPaisa: parseTaka(amount), returnId: String(request._id),
        shippingPaisa: parseTaka(shipping), taxPaisa: parseTaka(tax) });

async function assertFullyRefunded(orderId) {
    const order = await Order.findById(orderId).lean();
    const result = await facts(order);
    assert.ok(result.totalPaisa > 0);
    assert.equal(result.refundedPaisa, result.totalPaisa);
    assert.equal(result.collectedPaisa, result.totalPaisa);
    assert.equal(result.held, false);
    assert.equal(order.payment.status, 'Pending', 'ledger facts never mutate legacy payment flags');
}
module.exports = { fixtureQuote, collect, refund, assertFullyRefunded };
