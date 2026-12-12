'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const mongoose = require('mongoose');
const { Order, Product, Promotion, createLaunchSafetyContext, addCheckoutProof, makeCheckoutPayload } =
    require('../helpers/launchSafetyHarness');
const ScheduledSale = require('../../models/ScheduledSale');
const { evaluatePromotion, redeemPromotion } = require('../../services/promotionService');

const createCoupon = (ctx, code, fields = {}) => Promotion.create({
    shop_id: ctx.data.shops.shopA._id, name: code, code, type: 'FIRST_ORDER', value: 10, ...fields
});
const cart = (ctx, promotionCode) => makeCheckoutPayload({ ...ctx.data.products.productA, promotionCode });
const prepare = async (ctx, code, phone = '01711111111', quantity = 1) => {
    const payload = cart(ctx, code);
    payload.customer.phone = payload.shippingAddress.phone = phone;
    payload.items[0].quantity = quantity;
    return addCheckoutProof({ shop: ctx.data.shops.shopA, payload });
};
const submit = (ctx, body) => ctx.client().unsafePost('/api/public/orders', body);
const preview = (ctx, code, items = cart(ctx, code).items) =>
    ctx.client().unsafePost('/api/promotions/storefront/launchshopa/validate', {
        code, items, subtotal: 1, email: ctx.data.identities.customerA.email
    });

test('CO-07 prior acceptance counts with no coupon, another code and later cancellation in the same tenant only', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops;
    const { orderA, orderB } = ctx.data.orders;
    await createCoupon(ctx, 'FIRST');
    const inspect = customerId => evaluatePromotion({ shopId: shopA._id, customerId,
        code: 'FIRST', subtotal: 1200, items: [{ quantity: 1, price: 1200, total: 1200 }] });
    assert.equal((await inspect(orderB.customer)).valid, true);
    assert.equal((await inspect(orderA.customer)).valid, false);
    await Order.updateOne({ shop_id: shopA._id, _id: orderA._id },
        { $set: { status: 'Cancelled', promotion: { code: 'OTHER', type: 'PERCENTAGE', discountAmount: 10 } } });
    assert.equal((await inspect(orderA.customer)).valid, false);
    const reserved = { name: 'Previously removed', code: 'OTHER', type: 'PERCENTAGE', value: 10 };
    assert.equal((await ctx.vendorAClient().unsafePost('/api/promotions/admin', reserved)).status, 409);
    const legacy = await createCoupon(ctx, 'OTHER', reserved);
    assert.equal((await preview(ctx, 'OTHER')).status, 400);
    assert.equal((await Promotion.findById(legacy._id)).usageCount, 0);
    const unverified = await preview(ctx, 'FIRST');
    assert.equal(unverified.status, 400, unverified.text);
    assert.equal(unverified.body.code, 'PROMOTION_IDENTITY_REQUIRED');
    // Equal email alone cannot join an anonymous shopper to a registered buyer.
    const first = cart(ctx, 'FIRST');
    first.customer.email = ctx.data.identities.customerA.email;
    const verified = await addCheckoutProof({ shop: shopA, payload: first });
    assert.ok(verified.checkoutQuote);
});

for (const firstOrder of [true, false]) {
    test(firstOrder ? 'CO-07 competing first purchases cannot both redeem different first-order coupons' :
        'CO-01 concurrent final redemption leaves a single acceptance and a single counter increment', async t => {
        const ctx = await createLaunchSafetyContext(t);
        const shop_id = ctx.data.shops.shopA._id;
        await createCoupon(ctx, 'OFFERA', firstOrder ? {} : { type: 'PERCENTAGE', usageLimit: 1 });
        if (firstOrder) await createCoupon(ctx, 'OFFERB');
        const a = await prepare(ctx, 'OFFERA');
        const b = await prepare(ctx, firstOrder ? 'OFFERB' : 'OFFERA', firstOrder ? '01711111111' : '01722222222');
        assert.ok(a.checkoutQuote && b.checkoutQuote);
        const replies = await Promise.all([submit(ctx, a), submit(ctx, b)]);
        assert.equal(replies.filter(r => r.status === 201).length, 1, JSON.stringify(replies.map(r => r.body.code)));
        const other = replies.find(r => r.status !== 201);
        assert.ok(['INVALID_PROMOTION', 'CHECKOUT_IN_PROGRESS'].includes(other.body.code), other.text);
        const coupons = await Promotion.find({ shop_id, code: { $in: ['OFFERA', 'OFFERB'] } }).lean();
        const accepted = await Order.find({ shop_id, 'promotion.code': { $in: ['OFFERA', 'OFFERB'] } }).lean();
        assert.equal(accepted.length, 1);
        assert.equal(coupons.reduce((sum, row) => sum + row.usageCount, 0), 1);
        const winner = coupons.find(c => c.usageCount);
        assert.equal(String(accepted[0].promotion.promotionId), String(winner._id));
        assert.equal(accepted[0].promotion.revision, winner.__v);
        assert.equal((await prepare(ctx, 'OFFERA')).checkoutQuote, undefined);
    });
}

test('CO-08 preview cannot consume capacity and a repeated reward is exact on committed lines', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const coupon = await createCoupon(ctx, 'GROUP', { type: 'BUY_X_GET_Y', usageLimit: 1,
        buyXGetY: { buyQuantity: 1, getQuantity: 2, getDiscountPercent: 50 } });
    const invalid = await preview(ctx, coupon.code);
    assert.equal(invalid.status, 400, invalid.text);
    assert.equal((await prepare(ctx, coupon.code, undefined, 2)).checkoutQuote, undefined);
    assert.equal((await Promotion.findById(coupon._id)).usageCount, 0);
    const body = await prepare(ctx, coupon.code, undefined, 6);
    const response = await submit(ctx, body);
    assert.equal(response.status, 201, response.text);
    const order = await Order.findById(response.body.orderId).lean();
    assert.equal(order.pricing.discount, 2400);
    assert.equal(order.items[0].couponDiscount, 2400);
    assert.equal((await Promotion.findById(coupon._id)).usageCount, 1);
});

test('CO-01 aborted redemption is reversible and neither a stale revision nor an expired code can commit', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const row = await createCoupon(ctx, 'LIMIT', { type: 'PERCENTAGE', usageLimit: 1 });
    const promotionSnapshot = { promotionId: row._id, code: row.code, revision: row.__v };
    const redeem = session => redeemPromotion({ session, shopId: row.shop_id, promotionSnapshot });
    await assert.rejects(mongoose.connection.transaction(async session => {
        await redeem(session);
        assert.equal((await Promotion.findById(row._id).session(session)).usageCount, 1);
        throw new Error('Abort after decrementing capacity');
    }), /Abort after/);
    const scope = { shop_id: row.shop_id, _id: row._id };
    assert.equal((await Promotion.findOne(scope)).usageCount, 0);
    await Promotion.updateOne(scope, { $inc: { __v: 1 } });
    await assert.rejects(mongoose.connection.transaction(redeem), { code: 'INVALID_PROMOTION' });
    promotionSnapshot.revision++;
    await Promotion.updateOne(scope, { $set: { expiresAt: new Date() } });
    await assert.rejects(mongoose.connection.transaction(redeem), { code: 'INVALID_PROMOTION' });
    assert.equal((await Promotion.findOne(scope)).usageCount, 0);
});

test('CO-28 category selection survives rename, preview trusts the server and a missing legacy binding requires review', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { productA, productB } = ctx.data.products;
    const a = ctx.vendorAClient();
    const fields = { code: 'BYCATEGORY', name: 'By category', type: 'PERCENTAGE', value: 10,
        appliesTo: { scope: 'CATEGORIES', categories: [productA.product.category] } };
    const created = await a.unsafePost('/api/promotions/admin', fields);
    assert.equal(created.status, 201, created.text);
    const row = created.body.data;
    assert.equal(row.appliesTo.categoryIds.length, 1);
    const renamed = await a.unsafePut('/api/admin/categories/metadata', {
        categoryName: productA.product.category, name: 'New Display Name'
    });
    assert.equal(renamed.status, 200, renamed.text);
    const list = await a.get('/api/promotions/admin');
    const current = list.body.data.find(p => p.code === fields.code);
    assert.deepEqual(current.appliesTo.categoryIds, row.appliesTo.categoryIds);
    assert.deepEqual(current.appliesTo.categories, ['New Display Name']);
    const result = await preview(ctx, fields.code);
    assert.equal(result.status, 200, result.text);
    assert.equal(result.body.data.discountAmount, 120);
    assert.equal(result.body.data.identityPending, true);
    const foreign = await preview(ctx, fields.code, makeCheckoutPayload(productB).items);
    assert.equal(foreign.status, 400, foreign.text);
    await Promotion.updateOne({ _id: row._id, shop_id: row.shop_id }, { $unset: { 'appliesTo.categoryIds': 1 } });
    assert.equal((await preview(ctx, fields.code)).status, 400);
});

test('CO-23 malformed sale scopes, partial edits and unsupported exact amounts never expand to the entire store', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { product } = ctx.data.products.productA;
    const a = ctx.vendorAClient();
    const endpoint = '/api/admin/scheduled-sales';
    const fields = { name: 'Scoped sale', scope: 'selected_products', productIds: [product._id], discountType: 'percentage',
        discountValue: 10, startsAt: new Date(Date.now() - 60000), endsAt: new Date(Date.now() + 3600000) };
    for (const invalid of [{ scope: 'unknown' }, { scope: 'all_products' }, { productIds: [] },
        { productIds: [product._id, 'broken'] }, { discountValue: 101 }]) {
        const result = await a.unsafePost(endpoint, { ...fields, ...invalid });
        assert.equal(result.status, 400, result.text);
    }
    const created = await a.unsafePost(endpoint, fields);
    assert.equal(created.status, 201, created.text);
    const edit = await a.unsafePatch(endpoint + '/' + created.body.data._id, { scope: 'unknown' });
    assert.equal(edit.status, 400, edit.text);
    await Product.updateOne({ shop_id: product.shop_id, _id: product._id }, { $set: { 'variants.0.pricing.price': 1200.01 } });
    const fractional = await a.unsafePost(endpoint, fields);
    assert.equal(fractional.status, 400, fractional.text);
    assert.equal(await ScheduledSale.countDocuments({ shop_id: product.shop_id }), 1);
});

test('CO-22 the actual option wins consistently across projected cards, detail, quote and committed order', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { product, variant } = ctx.data.products.productA;
    const shop = ctx.data.shops.shopA;
    const scope = { shop_id: shop._id };
    const second = { ...variant.toObject(), _id: new mongoose.Types.ObjectId(), sku: 'other-size',
        attributes: [{ _id: new mongoose.Types.ObjectId(), name: 'Size', value: 'Large' }] };
    second.pricing.price = 2000;
    await Product.collection.updateOne({ ...scope, _id: product._id }, { $set: {
        'variants': [{ ...variant.toObject(), pricing: { ...variant.toObject().pricing, price: 800 } }, second]
    } });
    const fields = { ...scope, scope: 'all_products', startsAt: new Date(Date.now() - 60000),
        endsAt: new Date(Date.now() + 3600000), status: 'active' };
    const [fixed, percent] = await ScheduledSale.create([
        { ...fields, name: 'Fixed', discountType: 'fixed', discountValue: 200 },
        { ...fields, name: 'Percent', discountType: 'percentage', discountValue: 20 }
    ]);
    const client = ctx.client();
    const cards = await client.get('/api/storefront/launchshopa/products?limit=10');
    assert.equal(cards.status, 200, cards.text);
    const card = cards.body.data.find(row => row._id === String(product._id));
    assert.equal(card.finalPrice, 600);
    assert.equal(card.scheduledSale.saleId, String(fixed._id));
    assert.equal(card._cardVariants, undefined);
    const detail = await client.get('/api/storefront/launchshopa/products/shop-a-product');
    assert.equal(detail.status, 200, detail.text);
    assert.deepEqual(detail.body.variants.map(v => v.finalPrice), [600, 1600]);
    assert.deepEqual(detail.body.variants.map(v => v.scheduledSale.saleId), [String(fixed._id), String(percent._id)]);
    assert.doesNotMatch(detail.text, /costPrice|buyingPrice|_cardVariants/);
    const payload = cart(ctx);
    payload.items.push({ ...payload.items[0], variantId: second._id });
    const body = await addCheckoutProof({ shop, payload });
    const upcoming = await ScheduledSale.create({ ...fields, name: 'Soon', startsAt: new Date(Date.now() + 45000),
        status: 'scheduled', discountType: 'percentage', discountValue: 50 });
    const quote = await client.unsafePost('/api/storefront/launchshopa/checkout/quote', body);
    assert.equal(quote.status, 200, quote.text);
    assert.equal(quote.body.quote.expiresAt, +upcoming.startsAt);
    assert.deepEqual(quote.body.quote.lines.map(line => line.unitPaisa), [60000, 160000]);
    const purchased = await submit(ctx, { ...body, checkoutQuote: quote.body.quote.token });
    assert.equal(purchased.status, 201, purchased.text);
    const order = await Order.findById(purchased.body.orderId).lean();
    assert.deepEqual(order.items.map(line => line.price), [600, 1600]);
    assert.deepEqual(order.items.map(line => String(line.scheduledSale.saleId)), [String(fixed._id), String(percent._id)]);
});

test('CO-22 expiry at the final pre-commit check rolls back order, stock, coupon and consumed proof', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { product, variant } = ctx.data.products.productA;
    const Attempt = require('../../models/CheckoutAttempt');
    const OTP = require('../../models/OTP');
    const scope = { shop_id: ctx.data.shops.shopA._id };
    const sale = await ScheduledSale.create({ ...scope, name: 'Closing sale', scope: 'all_products',
        discountType: 'percentage', discountValue: 10, startsAt: new Date(Date.now() - 60000),
        endsAt: new Date(Date.now() + 60000), status: 'active' });
    const payload = await prepare(ctx, 'SAVEA');
    assert.ok(payload.checkoutQuote);
    const find = Attempt.findOneAndUpdate;
    let advanced = false;
    t.mock.method(Attempt, 'findOneAndUpdate', function (...args) {
        const query = find.apply(this, args);
        if (args[1]?.$set?.phase !== 'committing') return query;
        const exec = query.exec;
        query.exec = async function (...params) {
            const result = await exec.apply(this, params);
            if (result) {
                advanced = true;
                t.mock.method(Date, 'now', () => +sale.endsAt);
            }
            return result;
        };
        return query;
    });
    const response = await submit(ctx, payload);
    t.mock.restoreAll();
    assert.equal(advanced, true);
    assert.equal(response.body.code, 'QUOTE_EXPIRED', response.text);
    assert.equal(await Order.countDocuments({ ...scope, checkoutIdempotencyKey: payload.checkoutSessionId }), 0);
    assert.equal((await Product.findById(product._id)).variants.id(variant._id).stock, variant.stock);
    assert.equal((await Promotion.findOne({ ...scope, code: 'SAVEA' })).usageCount, 0);
    const proof = await OTP.findOne({ 'metadata.checkoutSessionId': payload.checkoutSessionId });
    assert.ok(proof.verifiedAt && !proof.consumedAt);
    assert.equal(await Attempt.countDocuments({ ...scope, state: 'failed', phase: 'aborted' }), 1);
});
