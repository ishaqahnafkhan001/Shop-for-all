'use strict';

// Collection is a separate financial event. Neither merchant fulfillment nor a
// courier's tracking response can verify that cash reached the merchant.
class CollectionHold extends Error {
    constructor(message) {
        super(message);
        this.code = 'COLLECTION_HOLD';
        this.statusCode = 400;
    }
}

const hold = message => { throw new CollectionHold(message); };
const invalidMoney = () => hold('A valid non-negative BDT amount with at most two decimals is required.');

// Existing BDT fields stay in BDT. Only accept values that round-trip exactly
// through integer paisa. Never coerce missing, blank or sub-paisa values to zero.
const paisa = value => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) invalidMoney();
    const result = Math.round(value * 100);
    if (!Number.isSafeInteger(result) || result / 100 !== value) invalidMoney();
    return result;
};

const inputPaisa = value => {
    if (typeof value !== 'string') return paisa(value);
    if (!/^\d{1,14}(?:\.\d{1,2})?$/.test(value)) invalidMoney();
    const [whole, fraction = ''] = value.split('.');
    const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    if (paisa(Number(value)) !== result) invalidMoney();
    return result;
};

const totalPaisa = ({ subtotal, discount, shipping, tax = 0 }) => {
    const goods = paisa(subtotal) - paisa(discount);
    const total = goods + paisa(shipping) + paisa(tax);
    if (goods < 0 || !Number.isSafeInteger(total) || paisa(total / 100) !== total) invalidMoney();
    return total;
};

const validateQuote = order => {
    const { items, pricing, shipping } = order;
    if (!pricing || !Array.isArray(items) || !items.length) hold('Missing COD order details.');
    let subtotal = 0;
    for (const item of items) {
        const line = paisa(item.total);
        if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 ||
            paisa(item.price) * item.quantity !== line) hold('Inconsistent COD order line.');
        subtotal += line;
    }
    const total = totalPaisa(pricing);
    if (subtotal !== paisa(pricing.subtotal) || paisa(pricing.total) !== total ||
        paisa(shipping?.cost) !== paisa(pricing.shipping)) hold('Inconsistent COD order pricing.');
    if (total === 0 && subtotal > 0 && (!order.promotion?.code ||
        paisa(order.promotion.discountAmount) !== subtotal ||
        !items.every(item => paisa(item.couponDiscount) === paisa(item.total)))) {
        hold('A fully discounted COD order requires matching discount evidence.');
    }
    return total;
};

// New orders only. Older records must be reconciled explicitly, never during a read or save.
const initializeCod = order => {
    const payment = order.payment;
    if (payment?.method !== 'COD' || payment.status !== 'Pending' || payment.paidAt ||
        payment.transactionId || payment.verifiedCollection) hold('Only pending cash on delivery orders are supported.');
    const total = validateQuote(order);
    if (payment.codLiabilityPaisa !== undefined && payment.codLiabilityPaisa !== total) hold('Invalid COD liability.');
    payment.codLiabilityPaisa = total;
};

const collectionState = order => {
    const payment = order.payment;
    if (payment?.method !== 'COD' || payment.$isDefault?.('method') || payment.$isDefault?.('status')) {
        hold('Only orders with an explicit COD payment can be fulfilled.');
    }
    const total = validateQuote(order);
    if (payment.codLiabilityPaisa !== total) hold('COD liability is missing or inconsistent. Reconciliation is required.');

    const proof = payment.verifiedCollection;
    if (payment.status === 'Pending' && !proof && !payment.paidAt && !payment.transactionId) {
        return { due: total, collected: 0 };
    }
    if (payment.status === 'Paid' && total > 0 && proof?.amountPaisa === total &&
        typeof proof.reference === 'string' && proof.reference.trim() &&
        proof.verifiedAt instanceof Date && +proof.verifiedAt > 0 && +proof.verifiedAt <= Date.now()) {
        return { due: 0, collected: total };
    }
    hold('Payment requires reconciliation before fulfillment or refund.');
};

const assertFulfillment = (order, nextStatus) => {
    if (!order || order.isDeleted || !['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered'].includes(order.status) ||
        ((order.status === 'Delivered' || order.shipping?.deliveredAt || order.deliveryFactId) && nextStatus !== 'Delivered') ||
        ((order.status === 'Shipped' || order.shipping?.shippedAt) && !['Shipped', 'Delivered'].includes(nextStatus))) {
        hold('Order is no longer eligible for this fulfillment step.');
    }
    return collectionState(order);
};

const shipmentAmount = (order, override) => {
    const { due } = assertFulfillment(order);
    if (order.courierShipment?.trackingId || order.shipping?.trackingId || order.pathaoConsignmentId ||
        order.isPathaoSynced || order.courierShipment?.status === 'synced' || order.pathaoSyncStatus === 'synced') {
        hold('This order already has a shipment.');
    }
    if (override !== undefined && inputPaisa(override) !== due) hold('Collection amount must match the outstanding COD balance.');
    return due / 100;
};

const refundablePaisa = order => {
    const { collected } = collectionState(order);
    if (!['Delivered', 'Returned'].includes(order.status) || collected <= 0) {
        hold('A verified COD collection is required before completing a refund.');
    }
    return collected;
};

module.exports = { CollectionHold, paisa, inputPaisa, totalPaisa, initializeCod, assertFulfillment, shipmentAmount, refundablePaisa };
