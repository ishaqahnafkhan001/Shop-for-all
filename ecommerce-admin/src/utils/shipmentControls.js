const labels = {
    not_dispatched: '',
    queued: 'Queued',
    claimed: 'Preparing',
    submitting: 'Submitting',
    accepted: 'Accepted',
    in_transit: 'In transit',
    delivered: 'Delivered',
    confirmed_failed: 'Confirmed failed',
    cancelled: 'Cancelled',
    unknown: 'Outcome unknown',
    reconciliation_required: 'Review required'
};

export const shipmentReviewNotice = 'Courier acceptance is unresolved. Do not create another parcel or return stock. Ask operations to verify the original handoff.';

export function shipmentControls(order) {
    const shipment = order.courierShipment || {};
    const legacyEvidence = [shipment.status, order.pathaoSyncStatus].some(state => state && state !== 'not_queued')
        || order.isPathaoSynced || order.pathaoConsignmentId || order.shipping?.trackingId || shipment.trackingId;
    const state = order.shipmentState || 'not_dispatched';
    const status = !Object.hasOwn(labels, state) || (state === 'not_dispatched' && legacyEvidence)
        ? 'reconciliation_required' : state;
    const canDispatch = ['not_dispatched', 'confirmed_failed'].includes(status);
    const canCancel = ['Pending', 'Confirmed', 'Processing'].includes(order.status)
        && (canDispatch || ['queued', 'claimed'].includes(status));
    const accepted = ['accepted', 'in_transit'].includes(status);
    const review = ['unknown', 'reconciliation_required'].includes(status);
    return {
        provider: shipment.provider || order.shippingProvider || (order.isPathaoSynced ? 'pathao' : ''),
        status, label: labels[status], review, canCancel, accepted,
        hasShipment: !canDispatch,
        statusLocked: (!canDispatch && !accepted) || ['Cancelled', 'Returned', 'Delivered'].includes(order.status)
    };
}
