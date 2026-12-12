'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { applyBulkProductUpdates, validateBulkUpdates } = require('../services/products/bulkProductUpdates');
const { updateProductSchema } = require('../validations/productValidation');
const { buildOrderLineItem } = require('../services/orders/orderPricingService');
const { destination } = require('../services/checkout/agreement');
const { validateCart } = require('../services/checkout/checkoutExecution');

const simple = () => ({ pricing: { sellingPrice: 100, buyingPrice: 80 }, variants: [{
    priceOverride: 100, pricing: { price: 100, costPrice: 80 }, attributes: [{ name: 'default', value: 'default' }]
}] });

test('CO-25 fixed, combined and percentage bulk prices share the base cost floor and move inherited defaults once', () => {
    for (const updates of [{ pricing: { sellingPrice: 79.99 } }, { sellingPricePercent: -21 }, { buyingPricePercent: 26 }]) {
        assert.throws(() => applyBulkProductUpdates(simple(), validateBulkUpdates(updates)), /buying price/);
    }
    const product = simple();
    applyBulkProductUpdates(product, { pricing: { sellingPrice: 65.55 }, buyingPricePercent: -25 });
    assert.deepEqual(product.pricing, { sellingPrice: 65.55, buyingPrice: 60 });
    assert.deepEqual(product.variants[0].pricing, { price: 65.55, costPrice: 60 });
    assert.equal(product.variants[0].priceOverride, 65.55);
    applyBulkProductUpdates(product, { sellingPricePercent: 20 });
    assert.equal(product.variants[0].priceOverride, 78.66);
    assert.equal(product.variants[0].pricing.price, 78.66);
    assert.throws(() => applyBulkProductUpdates(product, { sellingPricePercent: 1 }), { code: 'COLLECTION_HOLD' });
});

test('CO-20 zero is an explicit price, inheritance retains paisa and fractional discounts fail closed', () => {
    const product = simple();
    product.variants[0].pricing.price = product.variants[0].priceOverride = 0;
    applyBulkProductUpdates(product, { pricing: { sellingPrice: 124.99 } });
    const line = variant => buildOrderLineItem({ product, variant, item: { quantity: 3 } });
    assert.equal(line(product.variants[0]).subtotalPaisa, 0);
    assert.equal(line({ pricing: { price: null } }).subtotalPaisa, 37497);
    product.pricing.discount = 10;
    assert.throws(() => line({}), { code: 'COLLECTION_HOLD' });
});

test('CO-46 rejects unsupported policy settings and every cart boundary independently', () => {
    const validate = patch => updateProductSchema.validate({ variants: [{ _id: 'a'.repeat(24), ...patch }] });
    assert.ifError(validate({ inventory: { trackQuantity: true, allowOversell: false }, tax: { rate: 0 } }).error);
    for (const patch of [{ inventory: { allowOversell: true } }, { inventory: { trackQuantity: false } },
        { tax: { rate: 5 } }, { tax: { taxCode: 'VAT' } }, { minQuantity: 2 }, { quantityStep: 2 }]) {
        assert.ok(validate(patch).error);
    }
    const row = { product: 'a'.repeat(24), variantId: 'b'.repeat(24), quantity: 10 };
    validateCart(Array(50).fill(row));
    for (const quantity of [-1, 0, 0.5, '1', 101]) {
        assert.throws(() => validateCart([{ ...row, quantity }]), { code: 'CHECKOUT_LIMIT' });
    }
    assert.throws(() => validateCart(Array(51).fill({ ...row, quantity: 1 })), { code: 'CHECKOUT_LIMIT' });
    assert.throws(() => validateCart(Array(6).fill({ ...row, quantity: 100 })), { code: 'CHECKOUT_LIMIT' });
    assert.throws(() => destination({ shipping: { method: 'pickup' } }), { code: 'SHIPPING_REVIEW_REQUIRED' });
});
