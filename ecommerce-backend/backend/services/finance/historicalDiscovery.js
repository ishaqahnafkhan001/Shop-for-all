'use strict';

const { createHmac } = require('node:crypto');
const { parseTaka, add, paisa } = require('./money');

// Offline review only. The sanitized projection contains no evidence bytes.
// Balances represent separately verified, reversal-adjusted ledger summaries.
// Neither order status nor an untrusted legacy reference establishes payment.
function discover({ orders, balances = [], shipments = [], settlements = [], refundFacts = [], returns = [] }, salt) {
    if (!Buffer.isBuffer(salt) || salt.length < 32) throw Error('Provide a private manifest salt.');
    const id = (row, order = false) => JSON.stringify([String(row.shop_id), String(order ? row._id : row.order_id)]);
    const hash = input => createHmac('sha256', salt).update(input).digest('hex');
    const groups = new Map(), refs = new Map();
    const group = (row, order) => {
        const scope = id(row, order);
        if (!groups.has(scope)) groups.set(scope, { token: hash(scope), reasons: new Set(), refunds: new Map() });
        return groups.get(scope);
    };
    const at = (row, fn, fallback = 'CONFLICTING_PAYMENT_AMOUNT', order = false) => {
        const g = group(row, order);
        try { fn(g); } catch { g.reasons.add(fallback); }
    };
    const reference = (g, source, raw) => {
        if (!raw) return;
        const token = hash(JSON.stringify([source, String(raw).trim().toUpperCase()]));
        const other = refs.get(token);
        if (other) {
            other.reasons.add('DUPLICATE_SETTLEMENT_REFERENCE');
            g.reasons.add('DUPLICATE_SETTLEMENT_REFERENCE');
        }
        refs.set(token, g);
    };
    for (const order of orders) at(order, g => {
        if (g.order) g.reasons.add('DUPLICATE_ORDER');
        g.order = order;
        const payment = order.payment || {};
        if (payment.method !== 'COD') g.reasons.add('UNSUPPORTED_PAYMENT_METHOD');
        else if (!Number.isSafeInteger(payment.codLiabilityPaisa) || payment.codLiabilityPaisa < 0) {
            g.reasons.add('MISSING_COD_LIABILITY');
        }
        reference(g, 'legacy', payment.transactionId || payment.verifiedCollection?.reference);
        g.total = parseTaka(order.pricing.total, order.pricing.currency);
        if ((payment.codLiabilityPaisa != null && payment.codLiabilityPaisa !== g.total) ||
            (payment.verifiedCollection && payment.verifiedCollection.amountPaisa !== g.total) ||
            (order.acceptedPricing && order.acceptedPricing.totalPaisa !== g.total)) g.reasons.add('CONFLICTING_PAYMENT_AMOUNT');
        if (payment.status === 'Paid' || payment.paidAt || payment.verifiedCollection) g.reasons.add('LEGACY_PAYMENT_CLAIM');
    }, 'CONFLICTING_PAYMENT_AMOUNT', true);
    for (const balance of balances) at(balance, g => {
        if (g.balance || balance.held || balance.currency !== 'BDT') throw Error();
        g.balance = true;
        g.collected = paisa(balance.collectedPaisa);
        g.remitted = paisa(balance.remittedPaisa);
        if (g.collected && g.collected !== g.total) g.reasons.add('CONFLICTING_PAYMENT_AMOUNT');
        if (g.remitted > g.collected) g.reasons.add('UNMATCHED_REMITTANCE');
    });
    for (const item of shipments) at(item, g => {
        const amount = item.amountPaisa !== undefined ? paisa(item.amountPaisa) :
            parseTaka(item.cashCollectionAmount ?? item.amount_to_collect);
        if (amount === 0 && g.total !== 0) g.reasons.add('ZERO_COLLECTION_SHIPMENT');
        else if (amount !== g.total) g.reasons.add('CONFLICTING_PAYMENT_AMOUNT');
    });
    for (const row of settlements) at(row, g => {
        reference(g, row.source || 'legacy', row.reference);
        if (row.kind === 'remittance') {
            g.remittanceClaims = add(g.remittanceClaims || 0, paisa(row.amountPaisa));
            if (!g.order || !g.collected || g.remittanceClaims > g.collected ||
                g.remittanceClaims > (g.remitted || 0)) g.reasons.add('UNMATCHED_REMITTANCE');
        }
        if (row.kind === 'collection' && (row.amountPaisa !== g.total || row.amountPaisa !== g.collected)) {
            g.reasons.add('CONFLICTING_PAYMENT_AMOUNT');
        }
    });
    for (const fact of refundFacts) at(fact, g => {
        const ref = String(fact.return_id);
        if (!fact.return_id || g.refunds.has(ref)) throw Error();
        g.refunds.set(ref, parseTaka(fact.snapshot.refund.amount));
    }, 'REFUND_INCONSISTENCY');
    for (const row of returns) at(row, g => {
        const prior = g.refunds.get(String(row._id));
        if (row.refund?.status === 'Refunded') {
            const amount = parseTaka(row.refund.amount);
            if (prior !== amount) g.reasons.add('REFUND_INCONSISTENCY');
            if (prior === undefined) g.refunds.set(String(row._id), amount);
        } else if (prior !== undefined || row.refund?.refundedAt || row.status === 'Refunded' ||
            (row.status === 'Closed' && row.receivedAt && row.refund?.status === 'Pending')) {
            g.reasons.add('REFUND_INCONSISTENCY');
        }
    }, 'REFUND_INCONSISTENCY');

    const cases = [], counts = {};
    for (const g of groups.values()) {
        if (!g.order) g.reasons.add('UNMATCHED_ORDER');
        if (g.order?.payment?.method === 'COD' && (g.order.deliveryFactId || g.order.shipping?.deliveredAt ||
            ['Delivered', 'Returned'].includes(g.order.status)) && g.total !== 0 && !g.collected) {
            g.reasons.add('DELIVERED_WITHOUT_COLLECTION');
        }
        let refunded = 0n;
        for (const amount of g.refunds.values()) refunded += BigInt(amount);
        if ((g.refunds.size && !refunded) || refunded > BigInt(g.collected || 0)) g.reasons.add('REFUND_INCONSISTENCY');
        if (!g.reasons.size) continue;
        const reasons = [...g.reasons].sort();
        for (const code of reasons) counts[code] = (counts[code] || 0) + 1;
        cases.push({ token: g.token, reasons });
    }
    return { version: 1, mode: 'dry-run', orderRows: orders.length, cases: cases.sort((a, b) => a.token.localeCompare(b.token)),
        counts, plannedWrites: 0 };
}

module.exports = { discover };
