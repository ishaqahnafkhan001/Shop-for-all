'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Types } = require('mongoose');
const { allocateOffer, termsError, validScope } = require('../services/promotionRules');
const { applyScheduledSaleToProduct, buildPricingResult } = require('../services/sales/scheduledSaleService');
const { sanitizePublicProduct } = require('../services/publicProductSerializer');
const Promotion = require('../models/Promotion');
const { toTaka } = require('../services/finance/money');

const line = (unitPaisa, quantity, productId = 'A', variantId = 'V') => ({
    productId, variantId, quantity, price: toTaka(unitPaisa), total: toTaka(unitPaisa * quantity)
});
const buyOffer = percent => ({ type: 'BUY_X_GET_Y', buyXGetY: {
    buyQuantity: 1, getQuantity: 2, getDiscountPercent: percent
} });

test('CO-08 repeated and differently priced units earn only complete groups with exact line awards', () => {
    const offer = buyOffer(50);
    // Seven eligible units produce four rewards. The cheaper, excluded line
    // cannot act as a qualifying purchase or reward. Four reward
    // units receive an exact 203 paisa, with remainder ties resolved by position.
    const rows = [line(1, 2, 'X'), line(101, 1), line(101, 2), line(500, 2, 'A', 'B'), line(103, 1), line(800, 1)];
    const eligible = [false, true, true, true, true, true];
    const result = allocateOffer(offer, rows, eligible, 2208);
    // 101 + 202 + 103 = 406. Split 203 over these reward positions.
    assert.equal(result.discountPaisa, 203);
    assert.deepEqual(result.lineDiscountsPaisa, [0, 51, 101, 0, 51, 0]);
    assert.equal(allocateOffer(offer, [line(100, 2), line(100, 8, 'X')], [true, false], 1000), null);
    assert.equal(allocateOffer(offer, [line(0, 2), line(100, 1)], [true, true], 100), null);
    assert.equal(allocateOffer(offer, [line(100, 1), line(300, 1), line(600, 1)], [true, true, true], 1000).discountPaisa, 200);
    assert.throws(() => allocateOffer(offer, [line(1, 1), line(2, 2)], [true, true], 5), { code: 'COLLECTION_HOLD' });
});

test('CO-09 percentages, minimums and fixed caps use exact eligible gross and one remainder order', () => {
    const items = [line(1, 1), line(3, 1), line(500, 2, 'X')];
    const eligible = [true, true, false];
    for (const type of ['PERCENTAGE', 'FIRST_ORDER']) {
        assert.deepEqual(allocateOffer({ type, value: 50 }, items, eligible, 1004).lineDiscountsPaisa, [1, 1, 0]);
        assert.deepEqual(allocateOffer({ type, value: 100 }, items, eligible, 1004).lineDiscountsPaisa, [1, 3, 0]);
        for (const value of [0, undefined, 101, 1.123456789]) {
            assert.ok(termsError({ type, value, usageCount: 0, perCustomerLimit: 1 }));
        }
    }
    const offer = { type: 'FIXED_AMOUNT', value: 100 };
    assert.deepEqual(allocateOffer(offer, items, eligible, 1004).lineDiscountsPaisa, [1, 3, 0]);
    assert.equal(allocateOffer(offer, items, eligible, 1), null);
    assert.equal(allocateOffer(offer, items, [false, false, false], 1004), null);
    assert.equal(allocateOffer(offer, [{ ...items[0], total: 2 }], [true], 1), null);
    assert.ok(termsError({ ...offer, usageCount: 0, perCustomerLimit: 1, minSubtotal: 0.009 }));
    assert.equal(validScope({ scope: 'ALL', categories: ['Unresolved'] }), false);
    assert.equal(validScope({ scope: 'CATEGORIES', categories: ['Unresolved'] }), false);
});

test('CO-08 explicit zero never becomes 100 and only new offers can use the documented missing-percent default', async () => {
    const input = { shop_id: new Types.ObjectId(), name: 'One', code: 'NOW', ...buyOffer(undefined) };
    const created = new Promotion(input);
    await created.validate();
    assert.equal(created.buyXGetY.getDiscountPercent, 100);
    for (const percent of [0, 101]) {
        await assert.rejects(new Promotion({ ...input, ...buyOffer(percent) }).validate(), { name: 'ValidationError' });
    }
    assert.ok(termsError({ ...buyOffer(undefined), usageCount: 0, perCustomerLimit: 1 }));
    const invalid = new Promotion({ ...input, type: 'FIXED_AMOUNT', value: 1.001 });
    await assert.rejects(invalid.validate(), { name: 'ValidationError' });
});

test('CO-22 fixed and percentage winners are chosen separately for every actual option including zero', () => {
    const sales = [
        { _id: 'fixed', scope: 'all_products', discountType: 'fixed', discountValue: 30 },
        { _id: 'percent', scope: 'all_products', discountType: 'percentage', discountValue: 20 }
    ];
    const variants = [undefined, 400, 0, 10.01].map((price, i) => ({ _id: String(i), status: 'active', isActive: true,
        pricing: { price }, stock: i ? 1 : 0, inventory: { reservedStock: 0 } }));
    const product = { _id: 'A', pricing: { sellingPrice: 100 }, variants };
    const result = applyScheduledSaleToProduct(product, sales);
    assert.equal(result.finalPrice, 320);
    assert.deepEqual(result.variants.map(v => v.finalPrice), [70, 320, 0, null]);
    assert.deepEqual(result.variants.map(v => v.scheduledSale?.saleId || null), ['fixed', 'percent', null, null]);
    assert.equal(result.variants[3].pricingHold, true);
    assert.equal(buildPricingResult({ product, variant: variants[1], sales }).effectivePrice, 320);
    const publicProduct = sanitizePublicProduct(result);
    assert.equal(publicProduct.variants[1].scheduledSale.saleId, 'percent');
    assert.equal(publicProduct.variants[2].scheduledSale, null);
    assert.equal(publicProduct.variants[1].inventory, undefined);
    const card = sanitizePublicProduct(applyScheduledSaleToProduct({ _id: 'A', pricing: product.pricing,
        _cardVariants: variants.map(v => ({ pricing: v.pricing, available: v.stock > 0 })) }, sales));
    assert.equal(card.finalPrice, 320);
    assert.equal(card._cardVariants, undefined);
    assert.equal(card.variants, undefined);
});
