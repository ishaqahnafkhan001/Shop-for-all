'use strict';

const Fact = require('../../models/FinancialFact');
const Return = require('../../models/ReturnRequest');
const { fault } = require('./authority');
const { parseTaka } = require('./money');
const { accepted } = require('./accepted');
const { orderAmounts } = require('../orders/reportingMetrics');

const conflict = () => { throw fault('FINANCE_CONFLICT', 409); };
const match = (a, b) => String(a) === String(b);
const sameTime = (a, b) => +new Date(a) === +new Date(b);

// A correction changes recognition only. Physical custody, cash, payment flags
// and access to the original evidence cannot be changed by a reporting command.
async function targetFor(row, order, state, session) {
    const scope = { shop_id: order.shop_id, order_id: order._id };
    if (!session?.inTransaction() || row.refundRevision !== order.refundRevision ||
        !['Delivered', 'Returned'].includes(order.status) || !order.deliveryFactId || order.financeCorrectionHold) conflict();
    const target = await Fact.findOne({ ...scope, _id: row.reverses, kind: { $in: ['delivery', 'refund'] } })
        .session(session).lean();
    if (!target || !(target.occurredAt instanceof Date) || !(+target.occurredAt <= +row.recordedAt) ||
        await Fact.exists({ ...scope, kind: 'correction' }).session(session)) conflict();
    const value = target.snapshot;
    if (target.kind === 'delivery') {
        if (!match(target._id, order.deliveryFactId) || target.key !== 'delivery:' + order._id ||
            order.status !== 'Delivered' || order.payment.status !== 'Pending' ||
            !sameTime(target.occurredAt, order.shipping.deliveredAt) || !sameTime(target.occurredAt, value.shipping?.deliveredAt) ||
            order.shipmentVersion || order.shipmentState !== 'not_dispatched' || order.shipping?.trackingId ||
            order.courierShipment?.trackingId || order.pathaoConsignmentId || order.isPathaoSynced ||
            state.collectedPaisa || state.remittedPaisa || state.refundedPaisa ||
            await Return.exists(scope).session(session) ||
            await Fact.exists({ ...scope, kind: { $in: ['refund', 'restock'] } }).session(session) ||
            await require('../../models/ShipmentIntent').exists({ shop_id: order.shop_id, orderId: order._id }).session(session) ||
            await require('../../models/Job').exists({ shop_id: order.shop_id, queue: 'courier',
                'payload.orderId': { $in: [order._id, String(order._id)] } }).session(session)) conflict();
        const receipt = accepted(order);
        const lines = orderAmounts(value);
        if (lines.length !== receipt.lines.length || lines.some((line, i) => {
            const original = receipt.lines[i];
            return original.productId !== line.productId || original.variantId !== line.variantId ||
                original.quantity !== line.quantity || original.grossPaisa !== line.gross || original.discountPaisa !== line.discount;
        }) || parseTaka(value.pricing.total) !== receipt.totalPaisa ||
            parseTaka(value.pricing.shipping) !== receipt.shippingPaisa || parseTaka(value.pricing.tax ?? 0) !== receipt.taxPaisa) conflict();
        if (row.amountPaisa !== receipt.totalPaisa) return null;
    } else {
        const original = state.approved.find(entry => entry.operationId === value.operationId && entry.kind === 'refund');
        const receipt = await Fact.findOne({ ...scope, kind: 'restock', return_id: target.return_id,
            key: 'restock:' + target.return_id }).session(session).select('occurredAt').lean();
        const delivery = await Fact.findOne({ ...scope, _id: order.deliveryFactId, kind: 'delivery',
            key: 'delivery:' + order._id }).session(session).select('occurredAt').lean();
        if (!original || !delivery || !receipt || !target.return_id || !match(original.returnId, target.return_id) ||
            !sameTime(value.deliveryAt, delivery.occurredAt) || !sameTime(delivery.occurredAt, order.shipping.deliveredAt) ||
            !(+delivery.occurredAt <= +receipt.occurredAt && +receipt.occurredAt <= +target.occurredAt) ||
            original.shippingPaisa !== parseTaka(value.refund.shippingAmount ?? 0) ||
            original.taxPaisa !== parseTaka(value.refund.taxAmount ?? 0) ||
            target.key !== 'refund:' + target.return_id || original.amountPaisa !== parseTaka(value.refund.amount) ||
            !sameTime(target.occurredAt, value.refund.refundedAt) || state.remittedPaisa ||
            state.refundedPaisa !== original.amountPaisa || state.collectedPaisa !== state.totalPaisa ||
            !await Return.exists({ ...scope, _id: target.return_id, status: 'Refunded', isDeleted: false,
                receiptFactId: receipt._id, receivedAt: receipt.occurredAt, 'refund.refundedAt': target.occurredAt,
                'refund.financialFactId': target._id, 'refund.status': 'Refunded' }).session(session) ||
            await Return.exists({ ...scope, _id: { $ne: target.return_id } }).session(session)) conflict();
        if (row.amountPaisa !== original.amountPaisa) return null;
    }
    return target;
}

async function append(row, target, session) {
    if (!session?.inTransaction() || !target || row.event !== 'approval') conflict();
    await Fact.create([{
        key: 'correction:' + target._id, shop_id: row.shop_id, order_id: row.order_id,
        return_id: target.return_id, kind: 'correction', occurredAt: row.recordedAt,
        snapshot: { targetId: String(target._id), targetKind: target.kind, targetAt: target.occurredAt,
            operationId: row.operationId, amountPaisa: row.amountPaisa, original: target.snapshot }
    }], { session });
}
module.exports = { targetFor, append };
