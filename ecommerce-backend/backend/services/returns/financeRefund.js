'use strict';

const { isDeepStrictEqual } = require('node:util');
const Order = require('../../models/Order');
const FinancialFact = require('../../models/FinancialFact');
const ReturnRequest = require('../../models/ReturnRequest');
const { accepted, createSnapshot } = require('../finance/accepted');
const { parseTaka, toTaka, paisa, add } = require('../finance/money');
const { recordRefundFact } = require('../orders/financialFactService');
const { hold, key, unitShares } = require('./refundValue');

const scope = order => ({ shop_id: order.shop_id, order_id: order._id });
const requireTx = session => { if (!session?.inTransaction()) hold(); };
const itemsOf = row => row.items.map(item => [key(item), item.quantity, parseTaka(item.refundAmount)]);
const components = row => [
    parseTaka(row.refund.amount), parseTaka(row.refund.shippingAmount ?? 0),
    parseTaka(row.refund.taxAmount ?? 0)
];

// Historical operational rows may be missing. Their immutable refund facts
// remain effective. Conflicting representations must be investigated.
async function history(order, session) {
    const filter = scope(order);
    const records = await FinancialFact.find({ ...filter, kind: 'refund' }).session(session || null)
        .select('return_id key snapshot.refund snapshot.items').limit(1001).lean();
    const rows = await ReturnRequest.find({ ...filter, $or: [
        { status: { $in: ['Received', 'Approved', 'Refunded'] } }, { 'refund.status': 'Refunded' },
        { receivedAt: { $ne: null } }, { inventoryRestoredAt: { $ne: null } },
        { 'refund.refundedAt': { $ne: null } }, { 'refund.financialFactId': { $ne: null } }
    ] }).session(session || null).select('items refund status receivedAt inventoryRestoredAt isDeleted customer_id').limit(1001).lean();
    if (rows.length > 1000 || records.length > 1000) hold();
    const completed = new Map();
    const pending = [];
    for (const { return_id, snapshot, key: factKey, _id } of records) {
        if (!return_id || factKey !== 'refund:' + return_id || completed.has(String(return_id))) hold();
        completed.set(String(return_id), { ...snapshot, factId: _id });
    }
    for (const row of rows) {
        const id = String(row._id);
        const fact = completed.get(id);
        if (String(row.customer_id) !== String(order.customer)) hold();
        if (row.refund?.status === 'Refunded') {
            if ((!fact && row.refund.financialFactId) || (fact && (
                (row.refund.financialFactId && String(fact.factId) !== String(row.refund.financialFactId)) ||
                !isDeepStrictEqual(components(row), components(fact)) ||
                !isDeepStrictEqual(itemsOf(row), itemsOf(fact))))) hold();
            if (!fact) completed.set(id, row);
        } else {
            if (fact || row.refund?.refundedAt || row.refund?.financialFactId || row.status === 'Refunded') hold();
            if (row.refund?.status === 'Pending') pending.push(row);
            else if (row.receivedAt || row.inventoryRestoredAt) hold();
        }
    }
    let priorPaisa = 0;
    for (const row of completed.values()) {
        const [amount, shipping, tax] = components(row);
        if (!amount || amount !== add(shipping, tax, ...itemsOf(row).map(line => line[2]))) hold();
        priorPaisa = add(priorPaisa, amount);
    }
    return { priorPaisa, completed, pending };
}
async function completedRefundPaisa(order, session) {
    return (await history(order, session)).priorPaisa;
}

async function receipt(order, request, session) {
    const snapshot = accepted(order);
    if (!['Delivered', 'Returned'].includes(order.status) || order.isDeleted || !order.deliveryFactId ||
        !request.receivedAt || !request.receiptFactId || request.status !== 'Received' ||
        String(order.customer) !== String(request.customer_id) || request.isDeleted ||
        request.refund?.status !== 'Pending' || request.refund.financialFactId || request.refund.refundedAt) hold();
    const delivery = await FinancialFact.findOne({ ...scope(order), _id: order.deliveryFactId,
        kind: 'delivery', key: 'delivery:' + order._id }).session(session).lean();
    const received = await FinancialFact.findOne({ ...scope(order), _id: request.receiptFactId,
        kind: 'restock', return_id: request._id, key: 'restock:' + request._id }).session(session).lean();
    if (!delivery || !received || String(delivery.snapshot?.customer) !== String(order.customer) ||
        +request.receivedAt !== +received.occurredAt || +received.occurredAt < +delivery.occurredAt) hold();
    const delivered = createSnapshot({ _id: order._id, shop_id: order.shop_id, payment: order.payment,
        shipping: order.shipping, promotion: order.promotion, items: delivery.snapshot.items,
        pricing: delivery.snapshot.pricing });
    if (!isDeepStrictEqual(snapshot, delivered)) hold();
    const proof = items => items.map(item => [key(item), item.quantity, item.restockQuantity, parseTaka(item.refundAmount)]);
    if (!request.items.length || !isDeepStrictEqual(proof(request.items), proof(received.snapshot.receivedItems))) hold();
    return snapshot;
}

function validateCaps(snapshot, reservations) {
    const shares = unitShares(snapshot);
    const used = new Map();
    let overall = 0, shipping = 0, tax = 0;
    for (const row of reservations) {
        const [amount, delivery, vat] = components(row);
        const items = itemsOf(row);
        if (amount !== add(delivery, vat, ...items.map(line => line[2]))) hold();
        overall = add(overall, amount);
        shipping = add(shipping, delivery);
        tax = add(tax, vat);
        for (const [id, quantity, value] of items) {
            const prior = used.get(id) || { units: 0, value: 0 };
            if (!quantity || !shares.has(id)) hold();
            used.set(id, { units: add(prior.units, quantity), value: add(prior.value, value) });
        }
    }
    if (shipping > snapshot.shippingPaisa || tax > snapshot.taxPaisa || overall > snapshot.totalPaisa) hold();
    for (const [id, { units, value }] of used) {
        const available = shares.get(id);
        if (units > available.length || value > add(...available.slice(0, units))) hold();
    }
}

async function checkRefund({ order, returnId, amountPaisa, session, collectedPaisa,
    shippingPaisa = 0, taxPaisa = 0, expectedRefundRevision }) {
    requireTx(session);
    if (order.financeCorrectionHold) hold();
    const request = await ReturnRequest.findOne({ ...scope(order), _id: returnId, isDeleted: false }).session(session);
    if (!request) hold();
    const snapshot = await receipt(order, request, session);
    const refundRevision = paisa(order.refundRevision);
    if ((expectedRefundRevision !== undefined && expectedRefundRevision !== refundRevision) ||
        !paisa(amountPaisa) || collectedPaisa !== snapshot.totalPaisa ||
        amountPaisa !== add(shippingPaisa, taxPaisa, ...itemsOf(request).map(line => line[2]))) hold();
    const { priorPaisa, completed, pending } = await history(order, session);
    if (completed.has(String(returnId)) || add(amountPaisa, priorPaisa) > collectedPaisa) hold();
    const others = pending.filter(row => String(row._id) !== String(returnId));
    const proposal = { items: request.items, refund: { amount: toTaka(amountPaisa),
        shippingAmount: toTaka(shippingPaisa), taxAmount: toTaka(taxPaisa) } };
    validateCaps(snapshot, [...completed.values(), ...others, proposal]);
    return { priorPaisa, refundRevision, request, proposal };
}

// Only invoked from the protected approval transaction. Never retry in a new
// session here. Any later failure must roll back the fact and order together.
async function completeRefund(args) {
    const { order, session, operationId, userId: actorId, expectedRefundRevision } = args;
    if (!operationId || !actorId || !Number.isSafeInteger(expectedRefundRevision)) hold();
    const { request, proposal, refundRevision } = await checkRefund(args);
    const changed = await Order.updateOne({ _id: order._id, shop_id: order.shop_id, refundRevision,
        financeCorrectionHold: { $ne: true }, status: order.status, isDeleted: false }, { $inc: { refundRevision: 1 } }, { session });
    if (changed.modifiedCount !== 1) hold();
    request.status = 'Refunded';
    request.updatedBy = actorId;
    request.refund = { ...proposal.refund, status: 'Refunded', refundedAt: new Date(), updatedBy: actorId };
    await recordRefundFact({ order, request, session, operationId });
    await request.save({ session });
}

async function assertClosable(request, session) {
    requireTx(session);
    if (request.status === 'Rejected' && !request.receivedAt && !request.inventoryRestoredAt &&
        !request.refund?.refundedAt && !request.refund?.financialFactId && request.refund?.status !== 'Refunded') return;
    if (request.status === 'Refunded' && request.refund?.status === 'Refunded' && request.refund.financialFactId) {
        // Closure and a correction approval must not both commit from a stale review.
        const changed = await Order.updateOne({ _id: request.order_id, shop_id: request.shop_id,
            financeCorrectionHold: { $ne: true } }, { $inc: { refundRevision: 1 } }, { session });
        if (changed.matchedCount !== 1) throw Object.assign(new Error('Finance review required.'), { statusCode: 409 });
        const fact = await FinancialFact.findOne({ _id: request.refund.financialFactId, shop_id: request.shop_id,
            order_id: request.order_id, kind: 'refund', return_id: request._id }).session(session).lean();
        if (fact?.snapshot.operationId && isDeepStrictEqual(components(fact.snapshot), components(request)) &&
            isDeepStrictEqual(itemsOf(fact.snapshot), itemsOf(request))) return;
    }
    throw Object.assign(new Error('Resolve the financial obligation before closing this return.'), { statusCode: 409 });
}

module.exports = { checkRefund, completeRefund, assertClosable, completedRefundPaisa };
