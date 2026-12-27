'use strict';

const boundedTransaction = require('../boundedTransaction');
const mongoose = require('mongoose');
const Entry = require('../../models/FinanceEntry');
const Order = require('../../models/Order');
const FinancialFact = require('../../models/FinancialFact');
const { principal, authorize, fault } = require('./authority');
const { seal, fingerprint, snapshotHash } = require('./evidence');
const { facts, review } = require('./facts');
const { accepted } = require('./accepted');

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const oid = /^[0-9a-f]{24}$/;
const invalid = () => { throw fault('FINANCE_INVALID', 400); };
const conflict = () => { throw fault('FINANCE_CONFLICT', 409); };
const integer = n => Number.isSafeInteger(n) && n >= 0;
const valid = (value, pattern) => typeof value === 'string' && pattern.test(value);
const privateText = (v, min, max) => typeof v === 'string' && v.trim() === v && v.length >= min &&
    v.length <= max && !/https?:|www\.|data:|\u0000/i.test(v);

function validate(body, approving) {
    const fields = ['version', 'reason', 'evidence'];
    if (!body || !integer(body.version) || !privateText(body.reason, 10, 320) ||
        !privateText(body.evidence, 24, 4096)) invalid();
    if (!approving) {
        fields.push('operationId', 'kind', 'currency', 'amountPaisa', 'externalReference');
        if (!valid(body.operationId, uuid) || body.currency !== 'BDT' || !integer(body.amountPaisa) ||
            !valid(body.externalReference, /^[a-zA-Z0-9_.:-]{6,100}$/) ||
            !['collection', 'remittance', 'refund', 'reversal', 'correction'].includes(body.kind)) invalid();
        if (body.kind === 'refund') {
            fields.push('returnId', 'shippingPaisa', 'taxPaisa');
            if (!valid(body.returnId, oid) || !integer(body.shippingPaisa ?? 0) || !integer(body.taxPaisa ?? 0)) invalid();
        }
        if (['reversal', 'correction'].includes(body.kind)) {
            fields.push('reverses');
            if (!valid(body.reverses, body.kind === 'correction' ? oid : uuid)) invalid();
        }
    }
    if (Object.keys(body).some(field => !fields.includes(field))) invalid();
}

async function load(orderId, session) {
    if (!valid(String(orderId), oid)) invalid();
    const order = await Order.findOne({ _id: orderId, isDeleted: false })
        .select('+payment.verifiedCollection').session(session || null).lean();
    if (!order) throw fault('FINANCE_ORDER_MISSING', 404);
    if (order.payment?.method !== 'COD' || !integer(order.financeRevision)) review();
    if (order.payment.status === 'Paid') {
        // Prior private COD evidence may only be independently attested. No
        // application command creates this legacy field or marks a row paid.
        const evidence = order.payment.verifiedCollection;
        if (order.payment.transactionId || (order.payment.paidAt != null &&
            (!(order.payment.paidAt instanceof Date) || !(+order.payment.paidAt >= +order.createdAt &&
                +order.payment.paidAt <= +evidence?.verifiedAt))) ||
            !evidence || !valid(evidence.reference, /^[a-zA-Z0-9_.:-]{6,100}$/) ||
            evidence.amountPaisa !== order.payment.codLiabilityPaisa || evidence.amountPaisa <= 0 ||
            !(evidence.verifiedAt instanceof Date) || !(+evidence.verifiedAt >= +order.createdAt && +evidence.verifiedAt <= Date.now())) review();
    } else if (order.payment.status !== 'Pending' || order.payment.verifiedCollection ||
        order.payment.paidAt || order.payment.transactionId) review();
    try { accepted(order); } catch { review(); }
    return order;
}

async function eligible(row, state, order, session) {
    if (row.kind === 'collection' && order.payment.status === 'Paid') {
        if (state.collectedPaisa !== 0 || row.amountPaisa !== state.totalPaisa ||
            !['Pending', 'Confirmed', 'Processing', 'Delivered', 'Returned'].includes(order.status) ||
            order.shipmentVersion || order.shipping?.trackingId || order.courierShipment?.trackingId) return false;
        return true;
    }
    if (row.amountPaisa === 0 || !['Delivered', 'Returned'].includes(order.status) ||
        !order.deliveryFactId || !await FinancialFact.exists({ _id: order.deliveryFactId,
            shop_id: order.shop_id, order_id: order._id, kind: 'delivery' }).session(session)) return false;
    if (row.kind === 'collection') {
        return state.collectedPaisa === 0 && row.amountPaisa === state.totalPaisa;
    }
    if (row.kind === 'remittance') {
        return state.collectedPaisa === state.totalPaisa && row.amountPaisa === state.outstandingRemittancePaisa;
    }
    if (row.kind === 'reversal') {
        const target = state.approved.find(r => r.operationId === row.reverses);
        return target && row.amountPaisa === target.amountPaisa && (target.kind === 'remittance' ||
            (target.kind === 'collection' && !state.refundedPaisa && !state.remittedPaisa &&
                !await require('../../models/ReturnRequest').exists({ shop_id: order.shop_id,
                    order_id: order._id }).session(session)));
    }
    if (row.kind !== 'refund' || state.collectedPaisa !== state.totalPaisa ||
        row.amountPaisa > state.collectedPaisa - state.refundedPaisa) return false;
    const { checkRefund } = require('../returns/financeRefund');
    try {
        const checked = await checkRefund({ ...row, order, session, collectedPaisa: state.collectedPaisa });
        return checked.refundRevision === row.refundRevision;
    } catch (error) {
        if (error.hasErrorLabel || error.name?.startsWith('Mongo')) throw error;
        return false;
    }
}

async function write(req, session) {
    const actor = principal(req);
    const body = req.body;
    const approving = !!req.params.operationId;
    const operationId = req.params.operationId || body.operationId;
    if (!valid(operationId, uuid)) invalid();
    await authorize(actor, session);
    const p = await Entry.findOne({ operationId, event: 'proposal' }).session(session).lean();
    if (approving !== !!p) conflict();
    if (p) {
        if (p.actorId.equals(actor.accountId) || p.userId.equals(actor.userId)) throw fault();
        await authorize({ accountId: p.actorId, userId: p.userId, role: p.role, accountRevision: p.accountRevision, sessionVersion: p.sessionVersion }, session);
    }
    const order = await load(p?.order_id || req.params.orderId, session);
    if (order.financeRevision !== body.version) conflict();
    const state = await facts(order, session);
    if (state.held) review();
    if (p ? (!order.shop_id.equals(p.shop_id) || p.revision !== state.version ||
        !state.pending.some(row => row.operationId === operationId)) : state.pending.length) conflict();

    const source = p || body;
    const row = { _id: new mongoose.Types.ObjectId(), operationId, order_id: order._id, shop_id: order.shop_id,
        kind: source.kind, event: p ? 'approval' : 'proposal', actorId: actor.accountId, userId: actor.userId,
        sessionVersion: actor.sessionVersion, accountRevision: actor.accountRevision, role: actor.role, revision: body.version + 1, recordedAt: new Date(),
        source: 'manual', currency: 'BDT', amountPaisa: source.amountPaisa, expectedPaisa: state.totalPaisa,
        shippingPaisa: source.shippingPaisa ?? 0, taxPaisa: source.taxPaisa ?? 0,
        snapshotHash: snapshotHash(accepted(order)), refundRevision: p?.refundRevision ?? order.refundRevision ?? 0,
        returnId: source.returnId, reverses: source.reverses, proposalId: p?._id };
    Object.assign(row, await require('./evidence').provenance(session));
    const evidenceHash = fingerprint('evidence', body.evidence);
    if (!p) {
        row.referenceHash = fingerprint('manual-reference', body.externalReference.toUpperCase());
        row.evidenceHash = evidenceHash;
        if (await Entry.exists({ $or: [{ referenceHash: row.referenceHash }, { evidenceHash }] }).session(session)) conflict();
    }
    const priorMismatch = order.payment.status === 'Paid' && row.kind === 'collection' &&
        (p || row).referenceHash !== fingerprint('manual-reference', order.payment.verifiedCollection.reference.toUpperCase());
    const correcting = row.kind === 'correction';
    const target = correcting && await require('./corrections').targetFor(row, order, state, session);
    if (priorMismatch || (p && p.evidenceHash !== evidenceHash) ||
        !(correcting ? target : await eligible(row, state, order, session))) row.event = 'hold';

    if (row.event === 'approval' && await require('./verification').verify({
        proposalId: String(p._id), operationId, checkerId: actor.accountId, shopId: String(order.shop_id),
        orderId: String(order._id), snapshotHash: row.snapshotHash, evidenceHash, amountPaisa: row.amountPaisa,
        currency: row.currency, kind: row.kind, reverses: row.reverses, refundRevision: row.refundRevision
    }) !== true) throw fault('FINANCE_VERIFICATION_UNAVAILABLE', 503);

    const applyCorrection = correcting && row.event === 'approval';
    const update = await Order.updateOne({ _id: order._id, shop_id: order.shop_id, isDeleted: false,
        financeRevision: body.version, status: order.status,
        ...(correcting && { refundRevision: row.refundRevision, financeCorrectionHold: { $ne: true } }) },
    { $inc: { financeRevision: 1, ...(applyCorrection && { refundRevision: 1 }) },
        ...(applyCorrection && { $set: { financeCorrectionHold: true } }) }, { session });
    if (update.matchedCount !== 1) conflict();
    const entry = new Entry({ ...row, sealed: seal(row, { evidence: body.evidence,
        reason: body.reason, externalReference: body.externalReference }) });
    await entry.save({ session });
    if (applyCorrection) await require('./corrections').append(row, target, session);
    if (row.event === 'approval' && row.kind === 'refund') {
        await require('../returns/financeRefund').completeRefund({ ...row, order, session,
            collectedPaisa: state.collectedPaisa, actorId: actor.userId, evidenceId: p._id, expectedRefundRevision: row.refundRevision });
    }
    return row;
}

// Never return the ledger, private reasons, evidence, actor IDs or raw errors.
const route = handler => async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try { return await handler(req, res); }
    catch (error) {
        if (error.code === 'COLLECTION_HOLD') error = fault('FINANCE_REVIEW_REQUIRED', 409);
        if (error.code === 11000) error = fault('FINANCE_CONFLICT', 409);
        if (!/^FINANCE_[A-Z_]+$/.test(error.code) || ![400, 403, 404, 409, 503].includes(error.status)) {
            error = fault('FINANCE_UNAVAILABLE', 503);
        }
        return res.status(error.status).json({ success: false, code: error.code, requestId: req.id });
    }
};
const record = route(async (req, res) => {
    principal(req);
    validate(req.body, !!req.params.operationId);
    const row = await boundedTransaction(mongoose.connection, session => write(req, session), {
        readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, timeoutMS: 12000
    });
    if (row.event === 'hold') review();
    if (row.event === 'approval' && ['refund', 'correction'].includes(row.kind)) {
        await require('../cacheService').delPattern('admin:dashboard-overview:' + row.shop_id + ':*').catch(() => {});
    }
    return res.status(row.event === 'approval' ? 200 : 201).json({ success: true,
        data: { operationId: row.operationId, version: row.revision, event: row.event } });
});
const get = route(async (req, res) => {
    await authorize(principal(req));
    const order = await load(req.params.orderId);
    const state = await facts(order);
    const targets = await FinancialFact.find({ shop_id: order.shop_id, order_id: order._id,
        kind: { $in: ['delivery', 'refund'] } }).select('_id kind').limit(1001).lean();
    return res.json({ success: true, data: { ...state, recordedFacts: targets } });
});
module.exports = { record, get };
