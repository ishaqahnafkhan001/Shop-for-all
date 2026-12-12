'use strict';

const Job = require('../../models/Job');
const Intent = require('../../models/ShipmentIntent');
const Product = require('../../models/Product');
const InventoryLog = require('../../models/InventoryLog');
const { accepted } = require('../finance/accepted');

function conflict(code = 'SHIPMENT_REVIEW_REQUIRED') {
    throw Object.assign(new Error('Check the shipment and inventory before continuing.'), { code, statusCode: 409 });
}
const hasTracking = order => Boolean(order.courierShipment?.trackingId || order.shipping?.trackingId ||
    order.pathaoConsignmentId || order.isPathaoSynced || order.courierShipment?.status === 'synced' ||
    order.pathaoSyncStatus === 'synced' || order.courierShipment?.rawResponse);
const binding = row => ({ _id: row._id, orderId: row.orderId, shop_id: row.shop_id, operationId: row.operationId,
    expectedVersion: row.expectedVersion, active: row.active, state: row.state, fence: row.fence });

async function current(order, session) {
    if (!session.inTransaction()) conflict();
    const intent = await require('./shipmentIntent').activeFor(order, session) ||
        await Intent.findOne({ shop_id: order.shop_id, orderId: order._id }).sort({ generation: -1 }).session(session).lean();
    if (!intent) {
        // Legacy tracking and queued jobs cannot demonstrate physical custody.
        if (hasTracking(order) || order.courierShipment?.provider || order.shipmentVersion ||
            ![undefined, 'not_dispatched'].includes(order.shipmentState) ||
            ![undefined, 'not_queued'].includes(order.courierShipment?.status) ||
            ![undefined, 'not_queued'].includes(order.pathaoSyncStatus) ||
            await Job.exists({ shop_id: order.shop_id, queue: 'courier',
                'payload.orderId': { $in: [order._id, String(order._id)] } }).session(session)) conflict();
        return null;
    }
    if (order.shipmentVersion !== intent.expectedVersion || order.shipmentState !== intent.state ||
        String(intent.shop_id) !== String(order.shop_id) || String(intent.orderId) !== String(order._id) ||
        intent.intervention || !intent.operationId) conflict();
    return intent;
}

// Merchant fulfillment actions may advance an accepted handoff. They cannot
// supply a carrier reference, unblock a hold, or assert collection.
async function shippingTransition(order, next, session) {
    const row = await current(order, session);
    if (!row) return {};
    if (row.state === 'delivered' && order.status === 'Delivered' && next === 'Delivered') return {};
    if (!row.active || !['accepted', 'in_transit'].includes(row.state) ||
        !['Shipped', 'Delivered'].includes(next) || !row.acceptedAt || !row.providerReference ||
        order.shipping?.trackingId !== row.providerReference || order.courierShipment?.provider !== row.provider ||
        order.courierShipment?.trackingId !== row.providerReference || order.courierShipment.status !== 'synced' ||
        (row.provider === 'pathao' && (order.pathaoConsignmentId !== row.providerReference || !order.isPathaoSynced))) conflict();
    const state = next === 'Delivered' ? 'delivered' : 'in_transit';
    const changed = await Intent.updateOne(binding(row), { $set: { state, active: state !== 'delivered' } }, { session });
    if (changed.matchedCount !== 1) conflict();
    return { shipmentState: state };
}

async function beforeCancellation(order, session) {
    if (!['Pending', 'Confirmed', 'Processing'].includes(order.status) || order.shipping?.deliveredAt ||
        order.shipping?.shippedAt || order.deliveryFactId || order.cancellation?.cancelledAt) conflict('ORDER_CANCEL_NOT_ALLOWED');
    if (hasTracking(order) || order.financeRevision || order.payment?.status !== 'Pending' ||
        order.payment.verifiedCollection || order.payment.paidAt || order.payment.transactionId) conflict();
    const intent = await current(order, session);
    let snapshot;
    try { snapshot = accepted(order); } catch { conflict(); }
    if (!intent) return;
    if (intent.provider !== order.courierShipment?.provider || intent.liabilityPaisa !== snapshot.totalPaisa || intent.acceptedAt || intent.providerReference) conflict();
    if (intent.state === 'confirmed_failed' && !intent.active && intent.failureEvidence) return;
    if (!intent.active || !['queued', 'claimed'].includes(intent.state) || intent.submittedAt) conflict();

    // The worker must transition this exact generation to submitting before it
    // can use the provider. Cancelling the job alone is not a fence.
    if (!['queued', 'syncing'].includes(order.courierShipment.status)) conflict();
    const changed = await Intent.updateOne({ ...binding(intent), submittedAt: null }, {
        $inc: { fence: 1 }, $set: { state: 'cancelled', active: false }, $unset: { owner: 1, leaseUntil: 1 }
    }, { session });
    if (changed.modifiedCount !== 1) conflict();
    const job = await Job.updateOne({ _id: intent.jobId, shop_id: order.shop_id,
        queue: 'courier', 'payload.operationId': intent.operationId,
        'payload.orderId': { $in: [order._id, String(order._id)] },
        status: { $in: ['queued', 'running', 'failed', 'dead'] } }, {
        $set: { status: 'cancelled', cancelledAt: new Date(), cancellationReason: 'Order cancelled before submission',
            lockedAt: null, lockId: '' }
    }, { session });
    if (job.modifiedCount !== 1) conflict();
}

const movement = (line, quantity) => [String(line.productId), String(line.variantId), quantity].join(':');
async function restoreCancelledOrderInventory({ order, shopId, userId, session }) {
    if (!session.inTransaction() || String(order.shop_id) !== String(shopId)) conflict();
    const history = await InventoryLog.find({ shop_id: shopId, referenceId: order._id,
        type: { $in: ['ORDER', 'CANCEL', 'RETURN'] } }).session(session).limit(51).lean();
    const expected = order.items.map(item => movement(item, item.quantity)).sort();
    const actual = history.map(log => {
        if (log.type !== 'ORDER' || log.afterStock !== log.beforeStock + log.change || !(log.change < 0)) conflict();
        return movement(log, -log.change);
    }).sort();
    if (!actual.length || actual.length !== expected.length || actual.some((value, i) => value !== expected[i])) conflict();
    const logs = [];
    for (const [index, item] of order.items.entries()) {
        const product = await Product.findOne({ _id: item.productId, shop_id: shopId, isDeleted: false }).session(session);
        const variant = product?.variants.id(item.variantId);
        if (!variant || !Number.isSafeInteger(variant.stock) || variant.stock < 0 ||
            !Number.isSafeInteger(variant.stock + item.quantity)) conflict();
        const beforeStock = variant.stock;
        variant.stock += item.quantity;
        if (variant.inventory) variant.inventory.stock = variant.stock;
        await product.save({ session });
        logs.push({ shop_id: shopId, productId: product._id, variantId: variant._id,
            change: item.quantity, type: 'CANCEL', referenceId: order._id, beforeStock, afterStock: variant.stock,
            idempotencyKey: 'cancel:' + order._id + ':' + index, user: userId,
            note: 'Order cancelled before handoff, stock restored' });
    }
    await InventoryLog.insertMany(logs, { session });
    return logs;
}

module.exports = { beforeCancellation, restoreCancelledOrderInventory, shippingTransition };
