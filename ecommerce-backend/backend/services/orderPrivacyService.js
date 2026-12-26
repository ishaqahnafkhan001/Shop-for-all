const { maskPhone } = require('../utils/phoneUtils');

// Allowlist both the DB read and the response. Checkout also calls these
// functions with hydrated, unprojected documents before saving a receipt.
const SELECTION_FIELDS = [
    'kind', 'groupId', 'recordId', 'role', 'name', 'roleName', 'vehicleId', 'vehicle',
    'number', 'status', 'author', 'isbn', 'format', 'edition', 'fee', 'deliveryWindow'
];
const HISTORY_FIELDS = [
    ...SELECTION_FIELDS.map(key => 'items.selection.' + key),
    '_id status createdAt updatedAt',
    'items.productId items.variantId items.title items.sku items.quantity items.price items.total',
    'items.attributes.name items.attributes.value',
    'pricing.subtotal pricing.discount pricing.shipping pricing.tax pricing.total',
    'payment.method payment.status payment.paidAt'
].join(' ');
const DETAIL_FIELDS = [
    HISTORY_FIELDS,
    'promotion.code promotion.type promotion.discountAmount promotion.freeShipping',
    'shipping.zone shipping.cost shipping.courier shipping.trackingId shipping.shippedAt shipping.deliveredAt',
    'shipping.address.fullName shipping.address.phone shipping.address.city shipping.address.addressLine'
].join(' ');
const TRACKING_FIELDS = [
    DETAIL_FIELDS, 'customer financeCorrectionHold cancellation.cancelledBy cancellation.cancelledAt cancellation.reason'
].join(' ');
const RETURN_FIELDS = 'status requestedBy reason refund.status refund.amount createdAt updatedAt';

// Never pass an object through a scalar field, including populated references,
// unknown fields in legacy rows, or Mongoose internals and virtuals.
const id = value => {
    const raw = value?._id ?? value;
    const hex = typeof raw?.toHexString === 'function' ? raw.toHexString() : raw;
    return typeof hex === 'string' && /^[a-f\d]{24}$/i.test(hex) ? hex : undefined;
};
const text = value => typeof value === 'string' ? value : '';
const maskedPhone = value => /^01[3-9]\*{4}\d{4}$/.test(text(value)) ? value : maskPhone(text(value));
const amount = value => Number.isFinite(value) ? value : undefined;
const date = value => {
    const parsed = value instanceof Date ? value : new Date(text(value));
    return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
};
const list = value => Array.isArray(value) ? value : [];

// No gift messages, private artwork, proof tokens or production keys on receipts.
const publicSelection = selection => Object.fromEntries(SELECTION_FIELDS.flatMap(key => {
    const value = selection?.[key];
    return (key === 'fee' ? Number.isFinite(value) : typeof value === 'string') ? [[key, value]] : [];
}));

const orderItem = (item = {}) => ({
    ...(item.selection?.kind ? { selection: publicSelection(item.selection) } : {}),
    productId: id(item.productId),
    variantId: id(item.variantId),
    title: text(item.title),
    sku: text(item.sku),
    attributes: list(item.attributes).map(attribute => ({
        name: text(attribute?.name), value: text(attribute?.value)
    })),
    quantity: amount(item.quantity),
    price: amount(item.price),
    total: amount(item.total)
});

const orderSummary = order => ({
    _id: id(order._id),
    status: text(order.status),
    createdAt: date(order.createdAt),
    updatedAt: date(order.updatedAt),
    items: list(order.items).filter(Boolean).map(orderItem),
    pricing: {
        subtotal: amount(order.pricing?.subtotal),
        discount: amount(order.pricing?.discount),
        shipping: amount(order.pricing?.shipping),
        tax: amount(order.pricing?.tax),
        total: amount(order.pricing?.total)
    },
    payment: {
        method: text(order.payment?.method),
        status: text(order.payment?.status),
        paidAt: date(order.payment?.paidAt)
    }
});

const sanitizeOrdersForCustomer = orders => list(orders).map(orderSummary);

// CheckoutAttempt retains the commit record beyond the recovery period.
// Keep the snapshot independent of recipient details and later fulfillment.
const sanitizeOrderForCustomer = order => {
    if (!order) return null;
    const { promotion, shipping = {} } = order;
    return {
        ...orderSummary(order),
        promotion: promotion ? {
            code: text(promotion.code),
            type: text(promotion.type),
            discountAmount: amount(promotion.discountAmount),
            freeShipping: promotion.freeShipping === true
        } : null,
        shipping: {
            zone: text(shipping?.zone),
            cost: amount(shipping?.cost)
        }
    };
};

const sanitizeOrderDetailForCustomer = order => {
    const receipt = sanitizeOrderForCustomer(order);
    const shipping = order.shipping;
    const address = shipping?.address;
    return {
        ...receipt,
        shipping: {
            ...receipt.shipping,
            courier: text(shipping?.courier),
            trackingId: text(shipping?.trackingId),
            shippedAt: date(shipping?.shippedAt),
            deliveredAt: date(shipping?.deliveredAt),
            address: address ? {
                fullName: text(address.fullName),
                phone: maskedPhone(address.phone),
                addressLine: text(address.addressLine),
                city: text(address.city)
            } : null
        }
    };
};

const summarizeReturnRequest = request => request ? {
    exists: true,
    id: id(request._id),
    status: text(request.status),
    reason: request.requestedBy === null ? text(request.reason) : '',
    refund: {
        status: text(request.refund?.status),
        amount: amount(request.refund?.amount)
    },
    createdAt: date(request.createdAt),
    updatedAt: date(request.updatedAt)
} : null;

const publicThumbnail = product => {
    const first = text(require('./assets/publicMedia').visibleMedia(product).images[0]);
    // Only published public images. Never emit a signed URL, embedded
    // credentials, proxy query, or arbitrary populated document.
    if (!first || !URL.canParse(first)) return null;
    const url = new URL(first);
    return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash
        && !url.pathname.includes('/s--') ? url.href : null;
};

const sanitizeTrackedOrder = (order, returnRequest, returnEligibility) => {
    const view = sanitizeOrderDetailForCustomer(order);
    const { shipping, pricing, payment } = view;
    const canCancel = view.status === 'Pending';
    const cancelled = order.cancellation;
    return {
        _id: view._id,
        status: view.status,
        createdAt: view.createdAt,
        updatedAt: view.updatedAt,
        paymentMethod: payment.method,
        paymentStatus: payment.status,
        paidAt: payment.paidAt,
        customerName: shipping.address?.fullName,
        items: view.items.map((item, index) => {
            const thumbnail = publicThumbnail(order.items[index]?.productId);
            return thumbnail && item.productId
                ? { ...item, productId: { _id: item.productId, images: [thumbnail] } } : item;
        }),
        shippingAddress: shipping.address,
        shippingZone: shipping.zone,
        shippingCost: pricing.shipping ?? shipping.cost,
        shippingCourier: shipping.courier,
        shippingTrackingId: shipping.trackingId,
        shippedAt: shipping.shippedAt,
        deliveredAt: shipping.deliveredAt,
        subtotal: pricing.subtotal,
        discount: pricing.discount,
        tax: pricing.tax,
        totalAmount: pricing.total,
        promotion: view.promotion,
        cancellation: view.status === 'Cancelled' ? {
            cancelledAt: date(cancelled?.cancelledAt),
            reason: cancelled?.cancelledBy === 'customer' ? text(cancelled.reason) : ''
        } : null,
        canCancel,
        cancelUnavailableReason: canCancel ? null : 'This order can only be cancelled while it is pending.',
        returnRequest: summarizeReturnRequest(returnRequest),
        returnEligibility: {
            canRequestReturn: returnEligibility.canRequestReturn === true,
            reason: text(returnEligibility.reason) || null,
            returnWindowEndsAt: date(returnEligibility.returnWindowEndsAt),
            ...(returnEligibility.canRequestReturn && Array.isArray(returnEligibility.available) ? {
                available: returnEligibility.available.map(item => ({
                    productId: id(item.productId), variantId: id(item.variantId), title: text(item.title),
                    sku: text(item.sku), quantity: amount(item.quantity)
                }))
            } : {})
        }
    };
};

module.exports = {
    HISTORY_FIELDS, DETAIL_FIELDS, TRACKING_FIELDS, RETURN_FIELDS, publicSelection,
    sanitizeOrderForCustomer, sanitizeOrderDetailForCustomer, sanitizeOrdersForCustomer, sanitizeTrackedOrder
};
