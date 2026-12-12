'use strict';

const { accepted } = require('../finance/accepted');
const { CollectionHold, allocate, add, toTaka, parseTaka } = require('../finance/money');

const key = item => String(item.productId?._id || item.productId) + ':' + String(item.variantId || '');
const hold = () => { throw new CollectionHold('Returned quantities or refund components require reconciliation.'); };

// The earliest received unit gets the first deterministic net share. Multiple
// lines for one variant retain their accepted cart order.
function unitShares(snapshot) {
    const shares = new Map();
    for (const line of snapshot.lines) {
        if (!Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.quantity > 100) hold();
        const amounts = allocate(line.netPaisa, Array(line.quantity).fill(line.unitPaisa));
        shares.set(key(line), [...(shares.get(key(line)) || []), ...amounts]);
    }
    return shares;
}

function unitValue(shares, item, offset = 0) {
    const units = shares.get(key(item));
    if (!units || !Number.isSafeInteger(item.quantity) || item.quantity <= 0 ||
        offset + item.quantity > units.length) hold();
    return add(...units.slice(offset, offset + item.quantity));
}

// A receipt has one physical disposition per variant, even when checkout
// retained multiple priced lines. Never collapse the financial snapshot.
function variantQuantities(items) {
    const result = new Map();
    for (const item of items) {
        if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) hold();
        const id = key(item);
        result.set(id, add(result.get(id) || 0, item.quantity));
    }
    return result;
}

function buildReturnItems(order, submitted = []) {
    if (!Array.isArray(submitted)) hold();
    const available = variantQuantities(order.items);
    const requested = new Map();
    const financial = order.acceptedPricing ? unitShares(accepted(order)) : null;
    for (const row of submitted.length ? submitted : order.items) {
        const productId = row?.productId?._id || row?.productId;
        const matches = order.items.filter(line =>
            String(line.productId?._id || line.productId) === String(productId) &&
            (row.variantId == null || String(line.variantId) === String(row.variantId)));
        if (!matches.length || new Set(matches.map(key)).size !== 1) hold();
        const original = matches[0];
        const id = key(original);
        const quantity = typeof row.quantity === 'string' && /^[1-9]\d*$/.test(row.quantity)
            ? Number(row.quantity) : row.quantity;
        if (!Number.isSafeInteger(quantity) || quantity < 1) hold();
        const units = add(requested.get(id)?.quantity || 0, quantity);
        if (units > available.get(id)) hold();
        requested.set(id, { productId: original.productId?._id || original.productId,
            variantId: original.variantId, title: original.title, sku: original.sku || '', quantity: units });
    }
    // An old order without a snapshot may still open a support request.
    return Array.from(requested.values(), item => ({
        ...item, refundAmount: financial ? toTaka(unitValue(financial, item)) : 0
    }));
}

const total = items => toTaka(add(...items.map(item => parseTaka(item.refundAmount))));

function setReceiptAmounts(order, request, previous) {
    if (!order.acceptedPricing) return;
    const shares = unitShares(accepted(order));
    const used = new Map();
    for (const receipt of previous) {
        for (const item of receipt.items) {
            used.set(key(item), add(used.get(key(item)) || 0, item.quantity));
        }
    }
    for (const item of request.items) {
        item.refundAmount = toTaka(unitValue(shares, item, used.get(key(item)) || 0));
    }
    request.refund.amount = total(request.items);
    request.refund.status = 'Pending';
}

module.exports = { buildReturnItems, variantQuantities, total, hold, unitShares, unitValue, key, setReceiptAmounts };
