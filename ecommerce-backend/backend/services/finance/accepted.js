'use strict';

const { isDeepStrictEqual } = require('node:util');
const { CollectionHold, parseTaka, paisa, add, multiply, currency } = require('./money');

const hold = () => { throw new CollectionHold('Accepted COD pricing requires review.'); };
const id = value => {
    const result = String(value?._id ?? value);
    if (!/^[0-9a-f]{24}$/.test(result)) hold();
    return result;
};
const amount = value => {
    if (typeof value !== 'number') hold();
    return parseTaka(value);
};

// Called once for a new order, after COD liability has been initialized.
// Never synthesize a missing historical snapshot during a financial operation.
function createSnapshot(order) {
    const { items, pricing, payment, shipping, promotion } = order;
    if (!pricing || !Array.isArray(items) || !items.length || items.length > 50 ||
        payment?.method !== 'COD' || !shipping) hold();
    if (pricing.currency !== undefined) currency(pricing.currency);
    if (shipping.rateSnapshot?.currency !== undefined) currency(shipping.rateSnapshot.currency);
    let units = 0;
    const lines = items.map(item => {
        const quantity = paisa(item.quantity);
        if (!quantity || quantity > 100 || (units += quantity) > 500) hold();
        const unitPaisa = amount(item.price);
        const grossPaisa = multiply(unitPaisa, quantity);
        const discountPaisa = amount(item.couponDiscount === undefined ? 0 : item.couponDiscount);
        if (grossPaisa !== amount(item.total) || discountPaisa > grossPaisa) hold();
        return { productId: id(item.productId), variantId: id(item.variantId), quantity,
            unitPaisa, grossPaisa, discountPaisa, netPaisa: grossPaisa - discountPaisa };
    });
    const subtotalPaisa = add(...lines.map(line => line.grossPaisa));
    const discountPaisa = add(...lines.map(line => line.discountPaisa));
    const shippingPaisa = amount(pricing.shipping);
    const taxPaisa = amount(pricing.tax === undefined ? 0 : pricing.tax);
    const totalPaisa = add(subtotalPaisa - discountPaisa, shippingPaisa, taxPaisa);
    if (subtotalPaisa !== amount(pricing.subtotal) || discountPaisa !== amount(pricing.discount) ||
        shippingPaisa !== amount(shipping.cost) || totalPaisa !== amount(pricing.total) ||
        totalPaisa !== paisa(payment.codLiabilityPaisa)) hold();
    if ((discountPaisa && !promotion?.code) ||
        (promotion && amount(promotion.discountAmount) !== discountPaisa)) hold();
    return { version: 1, currency: 'BDT', orderId: id(order._id), shopId: id(order.shop_id),
        subtotalPaisa, discountPaisa, shippingPaisa, taxPaisa, totalPaisa, lines };
}

function accepted(order) {
    const stored = order?.acceptedPricing;
    if (stored?.version !== 1 || stored.currency !== 'BDT') hold();
    const calculated = createSnapshot(order);
    if (!isDeepStrictEqual(stored, calculated)) hold();
    return calculated;
}

module.exports = { createSnapshot, accepted };
