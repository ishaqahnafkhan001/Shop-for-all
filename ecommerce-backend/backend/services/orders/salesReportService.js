'use strict';

const mongoose = require('mongoose');
const Fact = require('../../models/FinancialFact');
const Order = require('../../models/Order');
const ReturnRequest = require('../../models/ReturnRequest');
const Entry = require('../../models/FinanceEntry');
const { authenticate } = require('../finance/evidence');
const { parseTaka, add, multiply, paisa, CollectionHold } = require('../finance/money');
const { VERSION, minor, money, allocate, orderAmounts, dayKey, previousInterval, reportInterval } = require('./reportingMetrics');

// A reader either covers the entire selected interval or requests a narrower
// range. No truncated subtotal can be displayed as a complete financial report.
const MAX_ROWS = 10000;
const narrower = () => { throw Object.assign(new Error('Choose a shorter reporting period.'), { statusCode: 422 }); };
const signed = (...values) => {
    const total = values.reduce((sum, v) => sum + BigInt(v), 0n);
    if (total > BigInt(Number.MAX_SAFE_INTEGER) || total < BigInt(Number.MIN_SAFE_INTEGER)) narrower();
    return Number(total);
};
const dateEquals = (date, value) => +date === +new Date(value);
const valid = condition => { if (!condition) throw new CollectionHold('Historical evidence requires review'); };
const zero = () => ({ costKnown: true, orders: 0, quantity: 0, gross: 0, discount: 0, refunds: 0,
    revenue: 0, cost: 0, shipping: 0, tax: 0, shippingRefunds: 0, taxRefunds: 0, orderValue: 0 });
const present = row => {
    const fields = ['gross', 'discount', 'refunds', 'revenue', 'cost', 'shipping', 'tax', 'shippingRefunds', 'taxRefunds', 'orderValue'];
    const amounts = Object.fromEntries(fields.map(key => [key, key === 'cost' && !row.costKnown ? null : row[key]]));
    amounts.profit = row.costKnown ? signed(row.revenue, -row.cost) : null;
    return { ...row, ...Object.fromEntries(Object.entries(amounts).map(([k, v]) => [k, v == null ? null : money(v)])), paisa: amounts };
};

function lineEffects(kind, value, originalDelivery, legacy) {
    if (kind === 'delivery') {
        const lines = orderAmounts(value);
        const shipping = minor(value.pricing.shipping), tax = minor(value.pricing.tax);
        const orderValue = parseTaka(value.pricing.total);
        valid(add(...lines.map(line => line.net), shipping, tax) === orderValue);
        return { components: { shipping, tax, orderValue }, lines };
    }
    if (kind === 'restock') {
        const lines = value.items.map(item => ({ productId: String(item.productId), title: item.title,
            cost: -multiply(minor(item.buyingPrice), item.quantity), costKnown: item.buyingPrice != null }));
        return { components: {}, lines };
    }
    valid(kind === 'refund' && originalDelivery?.shipping?.deliveredAt);
    const items = value.items;
    valid(Array.isArray(items) && items.length > 0 && items.length <= 500);
    const shippingRefunds = minor(value.refund.shippingAmount), taxRefunds = minor(value.refund.taxAmount);
    const total = parseTaka(value.refund.amount);
    const weights = items.map(item => parseTaka(item.refundAmount));
    const productRefund = total - add(shippingRefunds, taxRefunds);
    valid(legacy || productRefund === add(...weights));
    const parts = allocate(productRefund, weights);
    const lines = items.map((item, i) => {
        const originals = originalDelivery.items.filter(line => String(line.productId) === String(item.productId) &&
            (!item.variantId || String(line.variantId) === String(item.variantId)));
        valid(originals.length && Number.isSafeInteger(item.quantity) && item.quantity > 0);
        const costReversal = legacy && !value.receivedAt && value.inventoryRestoredAt;
        const known = !costReversal || originals.every(o => o.buyingPrice != null && o.buyingPrice === originals[0].buyingPrice);
        return { productId: String(item.productId), title: item.title, costKnown: known,
            cost: costReversal && known ? -multiply(minor(originals[0].buyingPrice), item.quantity) : 0,
            refund: parts[i] };
    });
    return { components: { shippingRefunds, taxRefunds }, lines };
}

// Legacy joins are batched by Mongo on indexed IDs. Historical delivery and
// refund rows defer to the immutable fact even if the back-reference is absent.
function historical(Model, match, kind, fields, session) {
    const delivery = kind === 'delivery';
    const pipeline = [
        { $match: match }, { $limit: MAX_ROWS + 1 }, { $project: fields },
        { $lookup: { from: Fact.collection.name, localField: delivery ? '_id' : 'order_id', foreignField: 'order_id',
            let: { rowId: '$_id' },
            pipeline: [{ $match: { shop_id: match.shop_id, ...(delivery ? { kind: 'delivery' } : {
                $or: [{ kind: 'delivery' }, { kind: 'refund', $expr: { $eq: ['$return_id', '$$rowId'] } }]
            }) } }, { $limit: 3 },
            { $project: { kind: 1, key: 1, occurredAt: 1, return_id: 1,
                ...(!delivery && { 'snapshot.items': 1, 'snapshot.shipping': 1, 'snapshot.source': 1 }) } }], as: 'evidence' } }
    ];
    if (!delivery) pipeline.push({ $lookup: { from: Order.collection.name, localField: 'order_id', foreignField: '_id',
        pipeline: [{ $match: { shop_id: match.shop_id } }, { $project: { source: 1, items: 1, 'shipping.deliveredAt': 1 } }],
        as: 'original' } });
    return Model.aggregate(pipeline).limit(MAX_ROWS + 1).session(session).option({ maxTimeMS: 6000 }).cursor({ batchSize: 128 });
}
const each = async (cursor, fn) => {
    let count = 0;
    for await (const row of cursor) {
        if (++count > MAX_ROWS) narrower();
        fn(row);
    }
};

async function readSales({ tenantId, from, to = new Date(), productId }, session) {
    if (!mongoose.isObjectIdOrHexString(tenantId)) throw Object.assign(new Error('Invalid shop context'), { statusCode: 400 });
    from ??= reportInterval({}, to).from;
    if (!(from instanceof Date && to instanceof Date && to > from && +to - +from <= 366 * 86400000)) narrower();
    const shop_id = new mongoose.Types.ObjectId(String(tenantId));
    const dateMatch = { $gte: from, $lt: to };
    const summary = zero();
    let receivedClaimsPaisa = 0;
    const days = new Map(), months = new Map(), products = new Map(), sources = new Map(), buyers = new Map();
    const coverage = { legacyDeliveries: 0, ledgerDeliveries: 0, legacyRefunds: 0, ledgerRefunds: 0,
        restockFacts: 0, corrections: 0, excluded: 0 };
    const warnings = new Set();
    function checked(fn) {
        try { fn(); }
        catch (error) {
            if (!(error instanceof CollectionHold)) throw error;
            ++coverage.excluded;
            warnings.add('Some records could not be reconciled. The report is incomplete pending review.');
        }
    }
    const bucket = (map, id, extra = {}) => {
        if (!map.has(id)) {
            if (map.size >= MAX_ROWS) narrower();
            map.set(id, { _id: id, ...zero(), ...extra });
        }
        return map.get(id);
    };
    function post(kind, value, occurredAt, legacy = false, original, direction = 1) {
        valid(value && Array.isArray(value.items) && value.items.length <= 500 && value.items.every(item => item?.productId));
        if (kind === 'delivery') valid(value.pricing);
        if (kind === 'refund') valid(value.refund && Array.isArray(original?.items) && original.items.length <= 500 &&
            original.items.every(item => item?.productId));
        const { components, lines } = lineEffects(kind, value, original, legacy);
        const matching = productId ? lines.filter(line => line.productId === String(productId)) : lines;
        if (!matching.length && kind !== 'restock') return;
        if (kind === 'restock' && !productId && receivedClaimsPaisa !== null) {
            try {
                valid(Array.isArray(value.receivedItems) && value.receivedItems.length > 0 && value.receivedItems.length <= 500);
                receivedClaimsPaisa = signed(receivedClaimsPaisa,
                    add(...value.receivedItems.map(item => parseTaka(item?.refundAmount))));
            } catch (err) {
                if (!(err instanceof CollectionHold)) throw err;
                receivedClaimsPaisa = null;
                warnings.add('A return receipt lacks an exact product claim value.');
            }
        }
        const date = dayKey(occurredAt);
        const totals = [summary, bucket(days, date), bucket(months, date.slice(0, 7)),
            bucket(sources, value.source || original?.source || 'unknown')];
        if (direction < 0) coverage.corrections++;
        else if (kind === 'restock') ++coverage.restockFacts;
        else if (kind === 'delivery') ++coverage[legacy ? 'legacyDeliveries' : 'ledgerDeliveries'];
        else ++coverage[legacy ? 'legacyRefunds' : 'ledgerRefunds'];
        if (kind === 'delivery') {
            if (value.customer) buyers.set(String(value.customer), (buyers.get(String(value.customer)) || 0) + direction);
            if (value.pricing.discount > 0 && !value.items.every(item => item.couponDiscount != null))
                warnings.add('Historical coupon discounts use proportional allocations.');
            for (const row of totals) row.orders += direction;
        }
        if (!productId) for (const [key, amount] of Object.entries(components)) {
            for (const row of totals) row[key] = signed(row[key], direction * amount);
        }
        const counted = new Set();
        for (const line of matching) {
            const product = bucket(products, line.productId, { title: line.title || 'Archived product' });
            if (kind === 'delivery' && !counted.has(line.productId)) {
                product.orders += direction;
                counted.add(line.productId);
            }
            if (!line.costKnown) warnings.add('A recorded buying cost is missing. Product gross profit is unavailable.');
            for (const row of [...totals, product]) {
                if (!line.costKnown) row.costKnown = false;
                row.gross = signed(row.gross, direction * (line.gross ?? 0));
                row.discount = signed(row.discount, direction * (line.discount ?? 0));
                row.refunds = signed(row.refunds, direction * (line.refund ?? 0));
                row.revenue = signed(row.gross, -row.discount, -row.refunds);
                row.cost = signed(row.cost, direction * line.cost);
                row.quantity = signed(row.quantity, direction * (line.quantity ?? 0));
            }
        }
    }
    const records = Fact.find({ shop_id, occurredAt: dateMatch, kind: { $in: ['delivery', 'refund', 'restock', 'correction'] } })
        .session(session).limit(MAX_ROWS + 1).maxTimeMS(6000).lean().cursor({ batchSize: 128 });
    await each(records, fact => checked(() => {
        const inverse = fact.kind === 'correction';
        const kind = inverse ? fact.snapshot?.targetKind : fact.kind;
        const value = inverse ? fact.snapshot?.original : fact.snapshot;
        const id = inverse ? fact.snapshot?.targetId : (kind === 'delivery' ? fact.order_id : fact.return_id);
        valid(id && fact.key === fact.kind + ':' + id && value && (!inverse || ['delivery', 'refund'].includes(kind)));
        const event = inverse ? fact.snapshot.targetAt : fact.occurredAt;
        if (kind === 'delivery') valid(dateEquals(event, value.shipping?.deliveredAt));
        if (kind === 'refund') valid(dateEquals(event, value.refund?.refundedAt));
        if (inverse) valid(fact.snapshot.amountPaisa === parseTaka(kind === 'delivery' ? value.pricing?.total : value.refund?.amount));
        post(kind, value, fact.occurredAt, false,
            { items: value.originalItems || [], shipping: { deliveredAt: value.deliveryAt } }, inverse ? -1 : 1);
    }));
    // A non-null pointer is not proof. Check every dated link within the
    // bounded joins. A dangling pointer must never trigger legacy valuation.
    function hasFact(row, kind, pointer, occurredAt) {
        const matches = row.evidence.filter(f => f.kind === kind);
        if (pointer == null && matches.length === 0) return false;
        const fact = matches[0];
        if (matches.length !== 1 || fact.key !== kind + ':' + row._id || !dateEquals(fact.occurredAt, occurredAt) ||
            (pointer != null && String(fact._id) !== String(pointer))) {
            coverage.linkConflicts = (coverage.linkConflicts || 0) + 1;
            warnings.add('A dated financial record has a missing or conflicting fact. Review the history manifest.');
        }
        return true;
    }
    await each(historical(Order, { shop_id, 'shipping.deliveredAt': dateMatch },
        'delivery', { items: 1, pricing: 1, source: 1, customer: 1, deliveryFactId: 1, 'shipping.deliveredAt': 1 }, session), order => {
        if (!hasFact(order, 'delivery', order.deliveryFactId, order.shipping.deliveredAt))
            checked(() => post('delivery', order, order.shipping.deliveredAt, true));
    });
    await each(historical(ReturnRequest, { shop_id, 'refund.status': 'Refunded',
        'refund.refundedAt': dateMatch }, 'refund', { order_id: 1, items: 1, refund: 1, inventoryRestoredAt: 1, receivedAt: 1 }, session),
    request => {
        if (hasFact(request, 'refund', request.refund.financialFactId, request.refund.refundedAt)) return;
        const order = request.evidence.find(f => f.kind === 'delivery')?.snapshot || request.original[0];
        checked(() => post('refund', request, request.refund.refundedAt, true, order));
    });
    if (coverage.legacyDeliveries || coverage.legacyRefunds) warnings.add('Includes dated legacy amounts without immutable facts. Historical coverage needs review.');
    if (coverage.corrections) warnings.add('Includes separately approved corrections on the date of approval.');

    const customers = [...buyers].filter(([id, n]) => n > 0 && mongoose.isObjectIdOrHexString(id)).map(([id]) => id);
    const previousBuyers = new Set();
    if (customers.length) {
        const before = { $lt: from };
        const previous = await Fact.distinct('snapshot.customer', { shop_id, kind: 'delivery',
            'snapshot.customer': { $in: customers }, occurredAt: before }).session(session).maxTimeMS(4000);
        for (const id of previous) previousBuyers.add(String(id));
        const prior = await Order.distinct('customer', { shop_id, customer: { $in: customers },
            deliveryFactId: null, 'shipping.deliveredAt': before }).session(session).maxTimeMS(4000);
        for (const id of prior) previousBuyers.add(String(id));
    }
    const extra = productId ? {} : await cashAndBookings(shop_id, dateMatch, session, warnings);
    const sold = signed(summary.gross, -summary.discount);
    const average = summary.orders > 0 && sold % summary.orders === 0 ? money(sold / summary.orders) : null;
    const byTime = map => [...map.values()].sort((a, b) => a._id.localeCompare(b._id));
    const totals = present(summary);
    return {
        summary: { ...totals, units: summary.quantity, averageOrderValue: average, ...extra,
            ...(!productId && { receivedClaimsPaisa }),
            returningCustomers: previousBuyers.size, buyers: customers.length },
        salesByDay: byTime(days).map(row => ({ ...present(row), date: row._id })),
        salesByMonth: byTime(months).map(row => ({ ...present(row), year: Number(row._id.slice(0, 4)), month: Number(row._id.slice(5)) })),
        products: [...products.values()].map(present).sort((a, b) => b.revenue - a.revenue || a._id.localeCompare(b._id)),
        trafficSource: [...sources.values()].map(present),
        meta: { metricVersion: VERSION, coverage, dateBasis: 'delivery/refund/receipt/correction occurrence', from, to,
            timezone: 'Asia/Dhaka', currency: 'BDT', generatedAt: new Date(), warnings: [...warnings],
            coverageScope: 'Dated events in this period. Verify undated and conflicting history with the read-only manifest.',
            incomplete: !!(coverage.linkConflicts || coverage.excluded || coverage.legacyDeliveries || coverage.legacyRefunds || !summary.costKnown || receivedClaimsPaisa === null || extra.cashIncomplete || extra.bookingIncomplete),
            revenueDefinition: 'Delivered product sales after allocated coupons, less completed product refunds and signed corrections by occurrence date. Shipping and tax are separate.',
            profitDefinition: 'Product gross profit excludes courier, payment, advertising and operating costs.' }
    };
}

async function bookingsFor(shop_id, dateMatch, session) {
    let bookedPaisa = 0, bookedOrders = 0, bookingIncomplete = false;
    const bookings = Order.find({ ...(shop_id && { shop_id }), createdAt: dateMatch }).session(session)
        .select('shop_id acceptedPricing').limit(MAX_ROWS + 1).maxTimeMS(5000).lean().cursor({ batchSize: 128 });
    let orders = 0;
    await each(bookings, row => {
        ++orders;
        const receipt = row.acceptedPricing;
        try {
            valid(receipt?.version === 1 && receipt.currency === 'BDT' && receipt.orderId === String(row._id) &&
                receipt.shopId === String(row.shop_id) && Array.isArray(receipt.lines) && receipt.lines.length > 0 && receipt.lines.length <= 50 &&
                receipt.lines.every(line => line?.productId && line.variantId && line.quantity > 0));
            const gross = add(...receipt.lines.map(line => line.grossPaisa));
            const discount = add(...receipt.lines.map(line => line.discountPaisa));
            valid(gross === receipt.subtotalPaisa && discount === receipt.discountPaisa &&
                receipt.lines.every(line => line.grossPaisa === multiply(line.unitPaisa, line.quantity) &&
                    line.netPaisa === paisa(line.grossPaisa - line.discountPaisa)) &&
                receipt.totalPaisa === add(gross - discount, receipt.shippingPaisa, receipt.taxPaisa));
            bookedPaisa = signed(bookedPaisa, receipt.totalPaisa);
            bookedOrders++;
        } catch (error) {
            if (!(error instanceof CollectionHold)) throw error;
            bookingIncomplete = true;
        }
    });
    return { orders, bookedOrders, bookedPaisa, bookingIncomplete, amount: bookingIncomplete ? null : money(bookedPaisa) };
}

async function cashAndBookings(shop_id, dateMatch, session, warnings) {
    const { bookedPaisa, bookedOrders, bookingIncomplete } = await bookingsFor(shop_id, dateMatch, session);
    if (bookingIncomplete) warnings.add('Bookings without an exact accepted snapshot are excluded.');
    // These amounts are flows within the interval, never inferred balances.
    let collectionPaisa = 0, remittancePaisa = 0, cashIncomplete = false;
    const approvals = Entry.aggregate([
        { $match: { shop_id, recordedAt: dateMatch, event: 'approval', kind: { $in: ['collection', 'remittance', 'reversal'] } } },
        { $limit: MAX_ROWS + 1 },
        { $lookup: { from: Entry.collection.name, localField: 'proposalId', foreignField: '_id',
            pipeline: [{ $match: { shop_id, event: 'proposal' } }], as: 'proposal' } },
        { $lookup: { from: Entry.collection.name, localField: 'reverses', foreignField: 'operationId',
            pipeline: [{ $match: { shop_id, event: 'approval' } }], as: 'original' } }
    ]).session(session).option({ maxTimeMS: 6000 }).cursor({ batchSize: 128 });
    await each(approvals, row => {
        try {
            const p = row.proposal[0], reversal = row.kind === 'reversal';
            authenticate(row);
            authenticate(p);
            valid(p.operationId === row.operationId && p.kind === row.kind && p.amountPaisa === row.amountPaisa &&
                p.reverses === row.reverses && String(p.actorId) !== String(row.actorId) &&
                String(p.userId) !== String(row.userId) && String(p.order_id) === String(row.order_id));
            const target = reversal ? row.original[0] : row;
            if (reversal) authenticate(target);
            valid(target.amountPaisa === row.amountPaisa && String(target.order_id) === String(row.order_id));
            const effect = (reversal ? -1 : 1) * paisa(row.amountPaisa);
            if (target.kind === 'collection') collectionPaisa = signed(collectionPaisa, effect);
            else if (target.kind === 'remittance') remittancePaisa = signed(remittancePaisa, effect);
            else valid(false);
        } catch (error) {
            if (error.statusCode === 422) throw error;
            cashIncomplete = true;
        }
    });
    if (cashIncomplete) warnings.add('Cash flows require evidence verification. No balance is inferred.');
    return { bookedPaisa: bookingIncomplete ? null : bookedPaisa, bookedOrders, bookingIncomplete, cashIncomplete, shippingExpensePaisa: null,
        collectionPaisa: cashIncomplete ? null : collectionPaisa, remittancePaisa: cashIncomplete ? null : remittancePaisa };
}

async function snapshot(fn) {
    const session = await mongoose.startSession({ snapshot: true });
    try { return await fn(session); } finally { await session.endSession(); }
}
const getSalesReport = options => snapshot(session => readSales(options, session));
const getComparedSalesReport = options => snapshot(async session => {
    const report = await readSales(options, session);
    const interval = previousInterval(report.meta);
    const previous = await readSales({ ...options, ...interval }, session);
    const changes = Object.fromEntries(['revenue', 'profit', 'orders', 'averageOrderValue'].map(key => {
        const current = report.summary[key], before = previous.summary[key];
        const delta = current == null || before == null ? null : key === 'orders' ? current - before :
            money(signed(Math.sign(current) * minor(Math.abs(current)), -Math.sign(before) * minor(Math.abs(before))));
        return [key, { current, previous: before, delta, percent: delta == null || before <= 0 ? null : Math.round(delta / before * 1000) / 10 }];
    }));
    return { ...report, comparison: { ...interval, summary: previous.summary, changes, warnings: previous.meta.warnings,
        basis: 'Preceding equal calendar span, matched to elapsed time when the current day is partial.' } };
});
const platformBookings = (from, to) => snapshot(session => bookingsFor(null, { $gte: from, $lt: to }, session));
module.exports = { getSalesReport, getComparedSalesReport, readSales, platformBookings };
