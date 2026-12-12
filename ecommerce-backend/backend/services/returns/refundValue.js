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

function estimate(order, item) {
    // Historical orders may open a support return, but no verified payable
    // amount can be inferred from their mutable prices.
    if (!order.acceptedPricing) return 0;
    return toTaka(unitValue(unitShares(accepted(order)), item));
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

module.exports = { estimate, total, hold, unitShares, unitValue, key, setReceiptAmounts };
