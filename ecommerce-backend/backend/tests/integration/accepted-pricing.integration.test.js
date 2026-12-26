'use strict';

const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const test = require('node:test');
const { Order, Product, InventoryLog, createLaunchSafetyContext, makeCheckoutPayload, addCheckoutProof }
    = require('../helpers/launchSafetyHarness');
const { accepted } = require('../../services/finance/accepted');

for (const [guest, price, subtotal] of [[true, 10.49, 1049], [false, 10.50, 1050]]) {
    test('exact accepted pricing survives ' + (guest ? 'guest' : 'buyer') + ' checkout and replay', async t => {
        const ctx = await createLaunchSafetyContext(t);
        const shop = ctx.data.shops.shopA;
        const { product, variant } = ctx.data.products.productA;
        await Product.updateOne({ shop_id: shop._id, _id: product._id }, { $set: {
            'variants.0.pricing.price': price, 'variants.0.stock': 105, 'variants.0.inventory.stock': 105
        } });
        const initial = makeCheckoutPayload({ product, variant });
        const fields = guest ? initial : {
            shipping: { zone: initial.shippingZone, address: { ...initial.shippingAddress, phone: '01700000000' } },
            payment: { method: 'COD' }, consent: initial.consent
        };
        const payload = await addCheckoutProof({ shop, payload: {
            ...fields, items: [{ productId: product._id, variantId: variant._id, quantity: 100 }],
            promotionCode: 'SAVEA', idempotencyKey: randomUUID()
        } });
        const submit = () => guest ? ctx.client().unsafePost('/api/public/orders', payload)
            : ctx.customerAClient().unsafePost('/api/storefront/launchshopa/orders', payload);
        const result = await submit();
        assert.equal(result.status, 201, result.body.code);
        assert.equal((await submit()).body.orderId, result.body.orderId);
        const scope = { shop_id: shop._id, _id: result.body.orderId };
        const row = await Order.findOne(scope);
        const snapshot = accepted(row);
        assert.deepEqual(accepted(await Order.findOne(scope).lean()), snapshot);
        assert.equal(snapshot.subtotalPaisa, subtotal * 100);
        assert.equal(snapshot.discountPaisa, subtotal * 10);
        assert.equal(snapshot.lines[0].netPaisa, subtotal * 90);
        assert.equal(snapshot.totalPaisa, subtotal * 90 + 8000);
        assert.equal(snapshot.totalPaisa, row.payment.codLiabilityPaisa);
        assert.equal(result.body.total, snapshot.totalPaisa / 100);
        assert.doesNotMatch(result.text, /acceptedPricing|financeRevision|codLiabilityPaisa/);
        assert.equal(await InventoryLog.countDocuments({ shop_id: shop._id, referenceId: row._id }), 1);
        await assert.rejects(Order.updateOne(scope, { $set: { 'acceptedPricing.totalPaisa': 1 } }), /cannot be updated/);
        assert.deepEqual(accepted(await Order.findOne(scope).lean()), snapshot);
    });
}

test('fractional-paisa coupon refuses checkout atomically before creating a purchase', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const { product, variant } = ctx.data.products.productA;
    await Product.updateOne({ shop_id: shop._id, _id: product._id }, { $set: { 'variants.0.pricing.price': 0.49 } });
    const payload = await addCheckoutProof({ shop, payload: {
        ...makeCheckoutPayload({ product, variant, promotionCode: 'SAVEA' }), idempotencyKey: randomUUID()
    } });
    const result = await ctx.client().unsafePost('/api/public/orders', payload);
    assert.equal(result.status, 400);
    assert.equal(result.body.code, 'COLLECTION_HOLD');
    assert.equal((await Product.findById(product._id)).variants.id(variant._id).stock, variant.stock);
    assert.equal(await Order.countDocuments({ shop_id: shop._id, checkoutIdempotencyKey: payload.idempotencyKey }), 0);
});
