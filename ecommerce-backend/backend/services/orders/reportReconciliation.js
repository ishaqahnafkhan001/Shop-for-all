'use strict';

const mongoose = require('mongoose');
const Order = require('../../models/Order');
const ReturnRequest = require('../../models/ReturnRequest');
const Fact = require('../../models/FinancialFact');
const Payment = require('../../models/PaymentTransaction');
const ShopDaily = require('../../models/ShopDailyMetric');
const ProductDaily = require('../../models/ProductDailyMetric');
const { dayKey, VERSION, orderAmounts } = require('./reportingMetrics');
const { parseTaka, add } = require('../finance/money');

function oid(value) {
    if (!mongoose.isObjectIdOrHexString(value)) throw Error('Invalid reporting identifier.');
    return new mongoose.Types.ObjectId(String(value));
}
const dated = value => value instanceof Date && Number.isFinite(+value) && +value <= Date.now();
const same = (a, b) => String(a) === String(b);
const knownDate = (a, b) => dated(a) && +a === +new Date(b);

function issues(section, row) {
    const found = new Set();
    const flag = code => found.add(code);
    const evidence = row.evidence;
    if (evidence.length > 500) flag('EVIDENCE_LIMIT');
    const inspectLines = value => {
        try {
            if (orderAmounts(value).some(item => !item.costKnown)) flag('MISSING_COST');
        } catch { flag('INVALID_LINE_AMOUNTS'); }
    };
    if (section === 'orders') {
        if (!dated(row.createdAt)) flag('INVALID_BOOKING_DATE');
        if (!row.acceptedPricing?.version) flag('LEGACY_MAJOR_UNITS');
        inspectLines(row);
        const deliveries = evidence.filter(f => f.kind === 'delivery');
        if (deliveries.length > 1) flag('DUPLICATE_FACT');
        if (row.deliveryFactId || row.shipping?.deliveredAt || ['Delivered', 'Returned'].includes(row.status)) {
            if (!dated(row.shipping?.deliveredAt)) flag('INVALID_DELIVERY_DATE');
            if (!deliveries.length) flag('MISSING_DELIVERY_FACT');
            else if (!same(row.deliveryFactId, deliveries[0]._id) ||
                !knownDate(deliveries[0].occurredAt, row.shipping?.deliveredAt)) flag('DELIVERY_CONFLICT');
        }
    } else if (section === 'returns') {
        const refunds = evidence.filter(f => same(f.return_id, row._id) && f.kind === 'refund');
        if (refunds.length > 1) flag('DUPLICATE_FACT');
        if (refunds.length || row.refund?.status === 'Refunded' || row.status === 'Refunded' || row.refund?.financialFactId) {
            if (!dated(row.refund?.refundedAt)) flag('INVALID_REFUND_DATE');
            if (!refunds.length) flag('MISSING_REFUND_FACT');
            const original = refunds[0];
            try {
                if (!original || !same(original._id, row.refund.financialFactId) || row.refund.status !== 'Refunded' ||
                    !knownDate(original.occurredAt, row.refund.refundedAt) ||
                    parseTaka(original.snapshot.refund.amount) !== parseTaka(row.refund.amount) ||
                    add(...row.items.map(item => parseTaka(item.refundAmount)), parseTaka(row.refund.shippingAmount ?? 0),
                        parseTaka(row.refund.taxAmount ?? 0)) !== parseTaka(row.refund.amount) ||
                    !evidence.some(f => f.kind === 'delivery' && +f.occurredAt <= +original.occurredAt)) flag('REFUND_CONFLICT');
            } catch { flag('REFUND_CONFLICT'); }
        }
    } else if (section === 'payments') {
        const receipts = evidence.filter(f => f.kind === 'subscription_receipt');
        if (receipts.length > 1) flag('DUPLICATE_FACT');
        if (['approved', 'verified', 'refunded'].includes(row.status)) {
            if (!receipts.length) flag('MISSING_SUBSCRIPTION_RECEIPT');
            if (!dated(row.verifiedAt)) flag('INVALID_RECEIPT_DATE');
            if (row.amountPaisa == null) flag('LEGACY_MAJOR_UNITS');
            if (row.status === 'refunded' && !evidence.some(f => f.kind === 'subscription_refund'))
                flag('UNVERIFIED_SUBSCRIPTION_REFUND');
        }
    } else {
        const identity = f => {
            if (f.kind === 'correction') return f.snapshot?.targetId;
            if (f.kind === 'subscription_receipt') return f.payment_id;
            if (f.kind === 'subscription_refund') return f.snapshot?.evidenceId;
            return f.kind === 'delivery' ? f.order_id : f.return_id;
        };
        const key = identity(row);
        if (!key || row.key !== row.kind + ':' + key) flag('FACT_KEY_CONFLICT');
        if (evidence.some(f => !same(f._id, row._id) && (f.key === row.key ||
            (f.kind === row.kind && same(identity(f), key))))) flag('DUPLICATE_FACT');
        if (!dated(row.occurredAt)) flag('INVALID_EVENT_DATE');
        if (row.kind === 'delivery') {
            if (!knownDate(row.occurredAt, row.snapshot?.shipping?.deliveredAt)) flag('INVALID_DELIVERY_DATE');
            inspectLines(row.snapshot);
        }
        if (row.kind === 'refund' && (!knownDate(row.occurredAt, row.snapshot?.refund?.refundedAt) ||
            !evidence.some(f => f.kind === 'delivery' && +f.occurredAt <= +row.occurredAt))) flag('REFUND_CONFLICT');
        if (row.kind === 'correction' && !evidence.some(f => same(f._id, key) &&
            f.kind === row.snapshot.targetKind && +f.occurredAt <= +row.occurredAt)) flag('CORRECTION_CONFLICT');
    }
    return [...found].sort();
}

// Scope and project before any join. Cursor is the last scanned identifier,
// including rows with no findings. No totals or private evidence leave this reader.
async function manifestPage({ shopId, section, after, limit = 50 }) {
    const shop_id = oid(shopId);
    const models = { orders: Order, returns: ReturnRequest, facts: Fact, payments: Payment };
    if (!Object.hasOwn(models, section) || !Number.isSafeInteger(limit) || limit < 1 || limit > 100)
        throw Error('Invalid audit page.');
    const payment = section === 'payments';
    const match = { [payment ? 'shopId' : 'shop_id']: shop_id, ...(after && { _id: { $gt: oid(after) } }) };
    const lookup = (localField, foreignField, as) => ({ $lookup: { from: Fact.collection.name, localField, foreignField,
        pipeline: [{ $match: { shop_id, [foreignField]: { $type: 'objectId' } } }, { $limit: 501 },
            { $project: { kind: 1, key: 1, occurredAt: 1, order_id: 1, return_id: 1, payment_id: 1,
                'snapshot.refund.amount': 1, 'snapshot.targetId': 1, 'snapshot.evidenceId': 1 } }], as } });
    const rows = await models[section].aggregate([
        { $match: match }, { $sort: { _id: 1 } }, { $limit: limit + 1 },
        { $project: { status: 1, createdAt: 1, verifiedAt: 1, amountPaisa: 1, 'acceptedPricing.version': 1,
            deliveryFactId: 1, 'shipping.deliveredAt': 1, items: 1, pricing: 1, refund: 1, order_id: 1, payment_id: 1,
            kind: 1, key: 1, occurredAt: 1, return_id: 1, snapshot: 1 } },
        lookup(section === 'orders' || payment ? '_id' : 'order_id', payment ? 'payment_id' : 'order_id', 'evidence'),
        ...(section === 'facts' ? [lookup('payment_id', 'payment_id', 'subscriptions'),
            { $set: { evidence: { $concatArrays: ['$evidence', '$subscriptions'] } } }] : [])
    ]).option({ maxTimeMS: 6000 });
    const page = rows.slice(0, limit);
    return { readOnly: true, section, scanned: page.length,
        after: rows.length > limit ? String(page.at(-1)._id) : null,
        findings: page.map(row => ({ id: String(row._id), codes: issues(section, row) })).filter(row => row.codes.length) };
}

async function rollupManifest({ shopId, date }) {
    const shop_id = oid(shopId);
    const from = new Date(date + 'T00:00:00+06:00'), to = new Date(+from + 86400000);
    if (!dated(from) || dayKey(from) !== date) throw Error('Invalid Dhaka date.');
    const match = { shop_id, date: { $gte: from, $lt: to } };
    const session = await mongoose.startSession({ snapshot: true });
    try {
        const shops = await ShopDaily.find(match).limit(2).session(session).maxTimeMS(5000).lean();
        const products = await ProductDaily.find(match).limit(10001).session(session).maxTimeMS(5000).lean();
        const codes = [];
        const result = { readOnly: true, date, codes };
        if (shops.length !== 1 || products.length > 10000 || [...shops, ...products].some(row =>
            +row.date !== +from || row.metricVersion !== VERSION)) {
            codes.push('MISSING_OR_INCOMPATIBLE_ROLLUP');
            return result;
        }
        const report = await require('./salesReportService').readSales({ tenantId: shop_id, from, to }, session);
        const { shopPlacements, productPlacements } = require('./placementCounts');
        const placements = await productPlacements(shop_id, from, to, null, session);
        const placed = new Map(placements.map(row => [String(row._id), row.orders]));
        const totals = new Map(report.products.map(row => [row._id, row]));
        const conflicts = (row, expected, orders) => !row || row.netSalesPaisa !== (expected?.paisa.revenue ?? 0) ||
            row.orders !== orders || row.deliveredOrders !== (expected?.orders ?? 0) ||
            row.revenue !== (expected?.revenue ?? 0) || row.deliveredRevenue !== row.revenue;
        if (conflicts(shops[0], report.summary, await shopPlacements(shop_id, from, to, session)))
            codes.push('SHOP_ROLLUP_CONFLICT');
        const seen = new Set(products.map(row => String(row.product_id)));
        if (seen.size !== products.length || [...totals.keys(), ...placed.keys()].some(key => !seen.has(key)) ||
            products.some(row => conflicts(row, totals.get(String(row.product_id)), placed.get(String(row.product_id)) || 0)))
            codes.push('PRODUCT_ROLLUP_CONFLICT');
        if (report.meta.incomplete) codes.push('INCOMPLETE_SOURCE');
        return result;
    } finally { await session.endSession(); }
}

module.exports = { manifestPage, rollupManifest };
