'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Types } = require('mongoose');
const Order = require('../models/Order');
const { buildOrderLineItem } = require('../services/orders/orderPricingService');
const { snapshotCouponDiscounts } = require('../services/orders/reportingMetrics');
const { accepted } = require('../services/finance/accepted');
const { CollectionHold, parseTaka, toTaka, add, multiply, percentage, allocate, discountedPrice, adjustPrice }
    = require('../services/finance/money');

test('strict BDT decimal inputs reject coercion, excess precision, unsafe calculations and other currencies', () => {
    for (const raw of [null, false, true, [], {}, ' ', '', '00', '0.', '01.99', '+1', -1, -0, '-0', '10.490',
        '0.001', 0.001, '1e2', '10.00 ', '.49', NaN, Infinity, '90071992547409.92']) {
        assert.throws(() => parseTaka(raw), CollectionHold);
    }
    assert.equal(parseTaka('90071992547409.91'), Number.MAX_SAFE_INTEGER);
    assert.throws(() => add(Number.MAX_SAFE_INTEGER, 1), CollectionHold);
    assert.throws(() => multiply(Number.MAX_SAFE_INTEGER, 2), CollectionHold);
    assert.throws(() => multiply(1, 0.5), CollectionHold);
    assert.throws(() => toTaka(1.5), CollectionHold);
    assert.throws(() => parseTaka('1.00', 'USD'), CollectionHold);
    assert.throws(() => toTaka(50, 'INR'), CollectionHold);
    assert.equal(add(parseTaka(0.1), parseTaka(0.2)), 30);
});

test('checkout and cart display keep paisa for variant, base and scheduled prices', async () => {
    const { normalizeProduct, getProductPresentation, getCartSubtotal } =
        await import('../../../packages/storefront-renderer/normalizeProduct.js');
    for (const [price, quantity, total] of [[0.49, 1, 0.49], [0.50, 1, 0.50], [10.49, 100, 1049], [10.50, 100, 1050]]) {
        const product = { pricing: { sellingPrice: price, buyingPrice: 0 }, variants: [] };
        const line = buildOrderLineItem({ product, variant: {}, item: { quantity } });
        assert.equal(line.subtotal, total);
        assert.equal(line.orderItem.price, price);
        assert.equal(getProductPresentation(normalizeProduct(product)).displayFinalPrice, price);
        assert.equal(getCartSubtotal([{ cartPrice: price, quantity }]), total);
        assert.equal(buildOrderLineItem({ product, variant: {}, item: { quantity }, unitPriceOverride: 0.49 }).orderItem.price, 0.49);
    }
    assert.equal(getCartSubtotal([{ cartPrice: 0.1, quantity: 3 }, { cartPrice: 0.2, quantity: 1 }]), 0.50);
    assert.equal(discountedPrice(10.50, 10), 9.45);
    assert.equal(adjustPrice(10.50, 10), 11.55);
    assert.throws(() => adjustPrice(0.49, 10), CollectionHold);
    assert.equal(percentage(120, '12.5'), 15);
    assert.throws(() => percentage(49, 10), CollectionHold);
    assert.throws(() => percentage(100, 101), CollectionHold);
});

test('exact largest-remainder allocations preserve original tie order, eligibility and component caps', () => {
    assert.deepEqual(allocate(2, [1, 1, 1]), [1, 1, 0]);
    assert.deepEqual(allocate(40, [24, 60, 36]), [8, 20, 12]);
    assert.deepEqual(allocate(9007199254740990, [4503599627370495, 4503599627370496]),
        [4503599627370495, 4503599627370495]);
    assert.deepEqual(allocate(0, [0, 0]), [0, 0]);
    assert.throws(() => allocate(2, [1, 0]), CollectionHold);
    const lines = snapshotCouponDiscounts([{ productId: 'a', total: 0.49 }, { productId: 'b', total: 0.50 },
        { productId: 'c', total: 2 }], 0.33, ['a', 'b']);
    assert.deepEqual(lines.map(item => item.couponDiscount), [0.16, 0.17, 0]);
    const unitRefundCaps = allocate(100 - 2, [25, 25, 25, 25]);
    assert.deepEqual(unitRefundCaps, [25, 25, 24, 24]);
    assert.equal(add(...unitRefundCaps), 98);
});

function source() {
    return { _id: new Types.ObjectId(), shop_id: new Types.ObjectId(), customer: new Types.ObjectId(),
        items: [{ productId: new Types.ObjectId(), variantId: new Types.ObjectId(), title: 'Item',
            quantity: 2, price: 0.50, total: 1, buyingPrice: 0, couponDiscount: 1 }],
        pricing: { subtotal: 1, discount: 1, shipping: 0, tax: 0, total: 0 },
        promotion: { code: 'FULL', type: 'PERCENTAGE', discountAmount: 1 },
        shipping: { zone: 'Inside Dhaka', cost: 0, address: {
            fullName: 'Synthetic Customer', phone: '01700000000', addressLine: '123 Example Road', city: 'Dhaka'
        } }, payment: { method: 'COD', status: 'Pending' } };
}

test('new orders enforce accepted line, tax, shipping, discount and total components and reject historical drift', async () => {
    const order = new Order(source());
    await order.validate();
    assert.equal(accepted(order).totalPaisa, 0);
    assert.equal(accepted(order).lines[0].netPaisa, 0);
    for (const change of [
        o => o.items[0].total++, o => o.items[0].price++, o => o.items[0].quantity++,
        o => o.items[0].couponDiscount--, o => o.promotion.discountAmount--, o => o.pricing.subtotal++,
        o => o.pricing.tax++, o => o.pricing.shipping++, o => o.shipping.cost++, o => o.pricing.total++
    ]) {
        const fixture = source();
        change(fixture);
        await assert.rejects(new Order(fixture).validate(), CollectionHold);
    }
    for (const change of [
        o => delete o.acceptedPricing, o => o.acceptedPricing.version++,
        o => { o.acceptedPricing.currency = 'USD'; }, o => o.acceptedPricing.lines[0].unitPaisa++,
        o => o.payment.codLiabilityPaisa++, o => { o.shop_id = new Types.ObjectId(); }
    ]) {
        const fixture = order.toObject();
        change(fixture);
        assert.throws(() => accepted(fixture), CollectionHold);
    }
});

test('scheduled discounts preserve exact prices and reject sub-paisa results at checkout', () => {
    const { applyScheduledSaleToProduct, buildPricingResult } = require('../services/sales/scheduledSaleService');
    const product = { pricing: { sellingPrice: 10.49, discount: 0 } };
    const sale = { scope: 'all_products', discountType: 'fixed', discountValue: 0.49 };
    assert.equal(applyScheduledSaleToProduct(product, [sale]).finalPrice, 10);
    assert.equal(buildPricingResult({ product, sales: [sale] }).discountAmount, 0.49);
    const invalid = { ...sale, discountType: 'percentage', discountValue: 10 };
    assert.equal(applyScheduledSaleToProduct(product, [invalid]).pricingHold, true);
    assert.throws(() => buildPricingResult({ product, sales: [invalid] }), CollectionHold);
});
