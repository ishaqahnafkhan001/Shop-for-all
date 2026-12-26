'use strict';

const Request = require('../../models/ReturnRequest');
const Fact = require('../../models/FinancialFact');
const { key, variantQuantities, setReceiptAmounts } = require('./refundValue');
const { isDeepStrictEqual } = require('node:util');

const reject = (message, code = 'RETURN_REVIEW_REQUIRED', statusCode = 409) => {
    throw Object.assign(new Error(message), { code, statusCode, claimError: true });
};
const historyError = () => reject('Return history needs review before reserving more units.');
const counts = rows => Array.from(variantQuantities(rows)).sort(([a], [b]) => a.localeCompare(b));
const physical = row => row.receivedAt || row.inventoryRestoredAt || row.receiptFactId;
const settled = row => row.refund?.financialFactId || row.refund?.refundedAt || row.refund?.status === 'Refunded';

// Every writer serializes on the parent order's refundRevision before it can
// change a reservation. Tracking uses the same ledger as an advisory read.
async function ledger(order, session = null) {
    const scope = { shop_id: order.shop_id, order_id: order._id };
    const rows = await Request.find(scope)
        .select('items refund status customer_id receivedAt inventoryRestoredAt receiptFactId isDeleted createdAt operationKey')
        .sort({ createdAt: 1, _id: 1 }).limit(1001).session(session).lean();
    const facts = await Fact.find({ ...scope, kind: { $in: ['restock', 'refund'] } })
        .select('kind return_id snapshot.items snapshot.receivedItems').limit(2001).session(session).lean();
    if (rows.length > 1000 || facts.length > 2000) historyError();
    const indexed = new Map(rows.map(row => [String(row._id), row]));
    for (const fact of facts) {
        const row = indexed.get(String(fact.return_id));
        const receipt = fact.kind === 'restock';
        const identity = receipt ? row?.receiptFactId : row?.refund?.financialFactId;
        const lines = receipt ? fact.snapshot?.receivedItems : fact.snapshot?.items;
        if (!identity || String(identity) !== String(fact._id) || !Array.isArray(lines) ||
            !isDeepStrictEqual(counts(row.items), counts(lines))) historyError();
    }
    const factIds = new Set(facts.map(row => String(row._id)));
    const remaining = variantQuantities(order.items);
    const received = [], pending = [];
    for (const row of rows) {
        if (String(row.customer_id) !== String(order.customer)) historyError();
        if (physical(row) || settled(row)) {
            if (row.receiptFactId && !factIds.has(String(row.receiptFactId))) historyError();
            if (row.refund?.financialFactId && !factIds.has(String(row.refund.financialFactId))) historyError();
            if (!row.receivedAt && !row.inventoryRestoredAt) historyError();
            received.push(row);
        } else if (row.status === 'Requested' && row.isDeleted) continue;
        else if (['Cancelled', 'Rejected', 'Closed'].includes(row.status)) continue;
        else if (['Requested', 'Approved'].includes(row.status) && !row.isDeleted) pending.push(row);
        else historyError();
        for (const item of row.items) {
            const id = key(item);
            if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 ||
                !remaining.has(id) || remaining.get(id) < item.quantity) historyError();
            remaining.set(id, remaining.get(id) - item.quantity);
        }
    }
    return { remaining, received, pending };
}

function unclaimedItems(order, remaining) {
    const result = new Map();
    for (const item of order.items) {
        const quantity = remaining.get(key(item));
        if (quantity > 0) result.set(key(item), {
            productId: item.productId?._id || item.productId, variantId: item.variantId, title: item.title, sku: item.sku, quantity
        });
    }
    return [...result.values()];
}

function admit(order, request, history) {
    for (const item of request.items) {
        if (!(history.remaining.get(key(item)) >= item.quantity)) {
            reject('Some of these units have already been claimed. Refresh the order.', 'RETURN_QUANTITY_CONFLICT');
        }
    }
    // Estimates use the same allocation as physical receipts. Actual receipt
    // order remains authoritative. Refresh pending estimates when it changes.
    setReceiptAmounts(order, request, [...history.received, ...history.pending]);
}

async function refreshEstimates(order, session) {
    if (!order.acceptedPricing) return;
    const { received, pending } = await ledger(order, session);
    for (const row of pending) {
        // Never rewrite historical manual estimates or a recorded settlement.
        if (row.operationKey && row.refund?.status === 'Pending') {
            const old = row.items.map(x => x.refundAmount);
            const amount = row.refund.amount;
            setReceiptAmounts(order, row, received);
            if (amount !== row.refund.amount || row.items.some((x, i) => x.refundAmount !== old[i])) {
                const update = { 'refund.amount': row.refund.amount };
                row.items.forEach((item, i) => { update['items.' + i + '.refundAmount'] = item.refundAmount; });
                const result = await Request.updateOne({ _id: row._id, shop_id: order.shop_id, order_id: order._id,
                    status: row.status, isDeleted: false }, { $set: update, $inc: { __v: 1 } }, { session });
                if (!result.matchedCount) historyError();
            }
        }
        received.push(row);
    }
}

module.exports = { ledger, unclaimedItems, admit, refreshEstimates, reject, physical, settled };
