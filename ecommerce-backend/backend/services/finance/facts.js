'use strict';

const Entry = require('../../models/FinanceEntry');
const { accepted } = require('./accepted');
const { snapshotHash, authenticate, fingerprint } = require('./evidence');
const { fault } = require('./authority');

function review() { throw fault('FINANCE_REVIEW_REQUIRED', 409); }
const summary = ({ operationId, kind, amountPaisa, shippingPaisa, taxPaisa, reverses, returnId }) =>
    ({ operationId, kind, amountPaisa, shippingPaisa, taxPaisa, reverses, returnId });

async function facts(order, session) {
    const snapshot = accepted(order);
    const hash = snapshotHash(snapshot);
    const rows = await Entry.find({ shop_id: order.shop_id, order_id: order._id })
        .session(session || null).select('+sealed').sort({ revision: 1 }).limit(1001).lean();
    if (rows.length > 1000 || order.financeRevision !== rows.length) review();
    const open = new Map(), active = new Map();
    let held = order.financeCorrectionHold === true;
    for (const [index, row] of rows.entries()) {
        if (row.revision !== index + 1 || row.snapshotHash !== hash || row.currency !== 'BDT' ||
            row.expectedPaisa !== snapshot.totalPaisa) review();
        try { authenticate(row); } catch { review(); }
        if (row.event === 'hold') { held = true; continue; }
        if (row.event === 'proposal') { open.set(row.operationId, row); continue; }
        const p = open.get(row.operationId);
        if (!p || row.event !== 'approval' || !p._id.equals(row.proposalId) ||
            p.actorId.equals(row.actorId) || p.userId.equals(row.userId) || p.kind !== row.kind ||
            p.amountPaisa !== row.amountPaisa || p.reverses !== row.reverses || !p.referenceHash || !p.evidenceHash) review();
        if (row.kind === 'collection' && order.payment.status === 'Paid' &&
            p.referenceHash !== fingerprint('manual-reference', order.payment.verifiedCollection?.reference?.toUpperCase())) review();
        open.delete(row.operationId);
        if (row.kind === 'correction') held = true;
        if (row.kind === 'reversal') {
            if (!active.delete(row.reverses)) review();
        } else active.set(row.operationId, row);
    }
    const approved = [...active.values()];
    const sum = kind => approved.filter(row => row.kind === kind).reduce((n, row) => {
        const value = n + row.amountPaisa;
        if (!Number.isSafeInteger(value)) review();
        return value;
    }, 0);
    const collectedPaisa = sum('collection');
    const remittedPaisa = sum('remittance');
    let refundedPaisa = await require('../returns/financeRefund').completedRefundPaisa(order, session);
    if (collectedPaisa > snapshot.totalPaisa || remittedPaisa > collectedPaisa ||
        refundedPaisa > collectedPaisa || refundedPaisa < sum('refund')) held = true;
    const correction = approved.find(entry => entry.kind === 'correction');
    if (correction) {
        const inverse = await require('../../models/FinancialFact').findOne({ shop_id: order.shop_id, order_id: order._id,
            key: 'correction:' + correction.reverses, kind: 'correction' }).session(session || null).lean();
        if (inverse?.snapshot?.operationId !== correction.operationId || inverse.snapshot.amountPaisa !== correction.amountPaisa) review();
        if (inverse.snapshot.targetKind === 'refund') {
            if (refundedPaisa !== correction.amountPaisa) review();
            refundedPaisa = 0;
        }
    }
    return { orderId: order._id, version: order.financeRevision, totalPaisa: snapshot.totalPaisa,
        currency: 'BDT', collectedPaisa, remittedPaisa, refundedPaisa, held,
        outstandingRemittancePaisa: collectedPaisa - remittedPaisa,
        pending: [...open.values()].map(summary), approved: approved.map(summary) };
}

module.exports = { facts, review };
