const { isObjectIdOrHexString } = require('mongoose');
const Order = require('../../models/Order');
const { CollectionHold } = require('./codPolicy');

// Never accept an order snapshot, tenant or settlement state from a queued payload.
const loadShipmentOrder = async job => {
    const orderId = job.payload?.orderId;
    if (!isObjectIdOrHexString(orderId) || !isObjectIdOrHexString(job.shop_id) ||
        (job.payload.shopId && String(job.payload.shopId) !== String(job.shop_id))) {
        throw new CollectionHold('Invalid courier order context.');
    }
    const order = await Order.findOne({ _id: orderId, shop_id: job.shop_id, isDeleted: false })
        .select('+payment.verifiedCollection');
    if (!order) throw new CollectionHold('Courier order is no longer available.');
    return order;
};

// A failed preflight has no parcel to reconcile. Only clear the syncing
// indicator owned by this attempt, never a later attempt or a recorded parcel.
const holdSync = async (order, provider, startedAt, error) => {
    const fields = { 'courierShipment.status': 'failed', 'courierShipment.lastError': error.message };
    if (provider === 'pathao') Object.assign(fields, { pathaoSyncStatus: 'failed', pathaoLastError: error.message });
    try {
        await Order.updateOne({
            _id: order._id, shop_id: order.shop_id, isDeleted: false,
            'courierShipment.provider': provider, 'courierShipment.status': 'syncing',
            'courierShipment.trackingId': '', 'courierShipment.lastSyncedAt': startedAt
        }, { $set: fields });
    } catch {
        return { cancelled: true, reason: error.message + ' Review the courier sync indicator.' };
    }
    return { cancelled: true, reason: error.message };
};

// Persist the consignment first. A payment change or cancellation during
// provider I/O must not be overwritten by a stale Pending -> Confirmed save.
const confirmPendingShipment = async order => {
    if (order.status !== 'Pending') return;
    await Order.updateOne({
        _id: order._id, shop_id: order.shop_id, isDeleted: false, status: 'Pending',
        'payment.method': 'COD', 'payment.status': order.payment.status,
        'payment.codLiabilityPaisa': order.payment.codLiabilityPaisa,
        'courierShipment.status': 'synced', 'courierShipment.trackingId': order.courierShipment.trackingId
    }, { $set: { status: 'Confirmed' } });
};

module.exports = { loadShipmentOrder, holdSync, confirmPendingShipment };
