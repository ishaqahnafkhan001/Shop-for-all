'use strict';

const mongoose = require('mongoose');
const Fact = require('../../models/FinancialFact');
const Invoice = require('../../models/Invoice');
const Payment = require('../../models/PaymentTransaction');
const { paisa, add, parseTaka } = require('../finance/money');
const { money } = require('../orders/reportingMetrics');
const MAX_EVENTS = 10000;

async function recordReceipt({ payment, invoice, session }) {
    if (!session?.inTransaction() || payment.status !== 'approved' || invoice.status !== 'paid' ||
        !payment.verifiedAt || +payment.verifiedAt !== +invoice.paidAt || invoice.currency !== 'BDT' ||
        !payment.shopId.equals(invoice.shopId) || !payment.invoiceId.equals(invoice._id) ||
        !payment._id.equals(invoice.currentPaymentId) || payment.amountPaisa !== invoice.amountPaisa ||
        parseTaka(invoice.amount) !== payment.amountPaisa || parseTaka(payment.amount) !== payment.amountPaisa) {
        throw Error('Subscription receipt requires review.');
    }
    await Fact.create([{ shop_id: payment.shopId, payment_id: payment._id, kind: 'subscription_receipt',
        key: 'subscription_receipt:' + payment._id, occurredAt: payment.verifiedAt,
        snapshot: { currency: 'BDT', amountPaisa: payment.amountPaisa, invoiceId: String(invoice._id),
            plan: invoice.planName, cycle: invoice.billingCycle, termsDigest: payment.termsDigest }
    }], { session });
}

// No payment processor or refund command is connected. A supported historical
// refund requires its own independently evidenced and dated immutable event.
// A legacy status without that evidence can never date or quantify a refund.
function reconcile(events) {
    let grossPaisa = 0, refundPaisa = 0, paidInvoiceCount = 0, review = 0;
    const groups = new Map();
    for (const event of events) {
        const receipt = event.history.find(item => item.kind === 'subscription_receipt');
        const snapshot = receipt?.snapshot;
        const refunds = event.history.filter(item => item.kind === 'subscription_refund');
        const matches = f => String(f.shop_id) === String(event.shop_id) &&
            String(f.payment_id) === String(event.payment_id) && f.snapshot?.currency === 'BDT' &&
            f.snapshot.invoiceId === snapshot.invoiceId && Number.isSafeInteger(f.snapshot.amountPaisa) &&
            f.snapshot.amountPaisa > 0 && f.occurredAt instanceof Date && Number.isFinite(+f.occurredAt);
        if (!event.payment_id || !receipt || !matches(receipt) || !snapshot.invoiceId || !snapshot.termsDigest ||
            receipt.key !== 'subscription_receipt:' + event.payment_id || event.history.length !== refunds.length + 1 ||
            !refunds.every(f => matches(f) && +f.occurredAt >= +receipt.occurredAt &&
                /^[a-f\d]{24}$/.test(f.snapshot.evidenceId) && f.key === 'subscription_refund:' + f.snapshot.evidenceId) ||
            new Set(refunds.map(f => f.key)).size !== refunds.length ||
            add(...refunds.map(f => f.snapshot.amountPaisa)) > snapshot.amountPaisa) {
            ++review;
            continue;
        }
        if (event.kind === 'subscription_refund') {
            refundPaisa = add(refundPaisa, paisa(event.snapshot.amountPaisa));
        } else {
            grossPaisa = add(grossPaisa, snapshot.amountPaisa);
            paidInvoiceCount++;
            const key = JSON.stringify([snapshot.plan, snapshot.cycle]);
            const group = groups.get(key) || { _id: { plan: snapshot.plan, cycle: snapshot.cycle }, amountPaisa: 0, count: 0 };
            group.amountPaisa = add(group.amountPaisa, snapshot.amountPaisa);
            group.count++;
            groups.set(key, group);
        }
    }
    return { grossPaisa, refundPaisa, paidInvoiceCount, review,
        revenueByPlan: [...groups.values()].map(row => ({ ...row, amount: money(row.amountPaisa) })) };
}

async function readReceipts(monthStart, nextMonthStart, session) {
    const range = { $gte: monthStart, $lt: nextMonthStart };
    const kinds = ['subscription_receipt', 'subscription_refund'];
    const events = await Fact.aggregate([
        { $match: { kind: { $in: kinds }, occurredAt: range } }, { $limit: MAX_EVENTS + 1 },
        { $set: { invoiceKey: { $convert: { input: '$snapshot.invoiceId', to: 'objectId', onError: null } } } },
        { $lookup: { from: Invoice.collection.name, localField: 'invoiceKey', foreignField: '_id',
            pipeline: [{ $project: { shopId: 1, currentPaymentId: 1, status: 1, currency: 1, amountPaisa: 1, paidAt: 1 } }], as: 'invoice' } },
        { $lookup: { from: Fact.collection.name, localField: 'payment_id', foreignField: 'payment_id',
            pipeline: [{ $match: { payment_id: { $type: 'objectId' }, kind: { $in: kinds } } }, { $limit: 501 }], as: 'history' } }
    ]).session(session).option({ maxTimeMS: 6000 });
    if (events.length > MAX_EVENTS || events.some(event => event.history.length > 500)) throw Error('Subscription volume requires review.');
    const result = reconcile(events);
    const mismatched = events.some(event => {
        const invoice = event.invoice[0], receipt = event.history.find(item => item.kind === 'subscription_receipt');
        // Counts alone can balance a cancelled invoice against a different
        // paid invoice missing its receipt. Validate the link even for a later refund.
        return !invoice || invoice.status !== 'paid' || !receipt || invoice.currency !== 'BDT' || String(invoice.shopId) !== String(event.shop_id) ||
            String(invoice.currentPaymentId) !== String(event.payment_id) ||
            invoice.amountPaisa !== receipt.snapshot?.amountPaisa || +invoice.paidAt !== +receipt.occurredAt;
    });
    const paid = await Invoice.countDocuments({ status: 'paid', paidAt: range }).session(session).maxTimeMS(4000);
    // A legacy status has no reliable occurrence date. It affects confidence
    // across periods until the historical cohort has been independently reviewed.
    const unverified = await Payment.aggregate([
        { $match: { status: 'refunded' } },
        { $lookup: { from: Fact.collection.name, localField: '_id', foreignField: 'payment_id',
            let: { shop: '$shopId' }, pipeline: [{ $match: { payment_id: { $type: 'objectId' },
                kind: 'subscription_refund', $expr: { $eq: ['$shop_id', '$$shop'] } } }, { $limit: 1 }], as: 'record' } },
        { $match: { record: { $size: 0 } } }, { $limit: 1 }, { $project: { _id: 1 } }
    ]).session(session).option({ maxTimeMS: 4000 });
    const incomplete = !!(mismatched || result.review || unverified.length || result.paidInvoiceCount !== paid);
    return { ...result, incomplete, grossCollected: money(result.grossPaisa),
        refunds: incomplete ? null : money(result.refundPaisa),
        netCollected: incomplete ? null : money(result.grossPaisa - result.refundPaisa) };
}
async function monthlyReport(from, to) {
    if (!(from instanceof Date && to instanceof Date && to > from && +to - +from <= 366 * 86400000))
        throw Error('Invalid subscription report range.');
    const session = await mongoose.startSession({ snapshot: true });
    try { return await readReceipts(from, to, session); } finally { await session.endSession(); }
}

module.exports = { recordReceipt, monthlyReport, reconcile };
