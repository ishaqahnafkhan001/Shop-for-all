const assert = require('node:assert/strict');
const test = require('node:test');
const Promotion = require('../../models/Promotion');
const Collection = require('../../models/Collection');
const { evaluatePromotion } = require('../../services/promotionService');
const { createLaunchSafetyContext, Order } = require('../helpers/launchSafetyHarness');

const path = '/api/promotions/admin';
const coupon = {
    name: 'Early shopper', code: 'EARLY', type: 'PERCENTAGE', value: 10,
    isActive: true, usageLimit: null, minSubtotal: 0,
    appliesTo: { scope: 'ALL', categories: [] },
    buyXGetY: { buyQuantity: 1, getQuantity: 1, getDiscountPercent: 100 }
};
const snapshot = () => Promotion.find({}).sort({ _id: 1 }).lean();

test('promotion create, update and delete preserve both shops and protected fields on denied writes', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const a = ctx.vendorAClient();
    const b = ctx.vendorBClient();
    const owned = await Promotion.findOne({ shop_id: shopA._id, code: 'SAVEA' });
    const foreign = await Promotion.create({ ...coupon, code: 'SHOPB', shop_id: shopB._id });
    const before = await snapshot();
    for (const protectedFields of [
        { shop_id: shopB._id }, { usageCount: 99 }, { planPreviousActive: true },
        { planInactiveFor: 'trial' }, { _id: foreign._id }, { 'appliesTo.scope': 'ALL' },
        { buyXGetY: { buyQuantity: 2, $inc: { usageCount: 1 } } }
    ]) {
        const create = await a.unsafePost(path, { ...coupon, ...protectedFields });
        assert.equal(create.status, 400, create.text);
        const update = await a.unsafePatch(`${path}/${owned._id}`, { name: 'Rejected', ...protectedFields });
        assert.equal(update.status, 400, update.text);
    }
    assert.equal((await b.unsafePatch(`${path}/${owned._id}`, { isActive: false })).status, 404);
    assert.equal((await a.unsafeDelete(`${path}/${foreign._id}`)).status, 404);
    const staff = ctx.staffAClient();
    assert.equal((await staff.unsafePost(path, coupon)).status, 403);
    assert.equal((await staff.unsafePatch(`${path}/${owned._id}`, { isActive: false })).status, 403);
    assert.equal((await staff.unsafeDelete(`${path}/${owned._id}`)).status, 403);
    assert.deepEqual(await snapshot(), before);
});

test('promotion targets must belong to the current shop on both create and patch', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const { productA, productB } = ctx.data.products;
    const a = ctx.vendorAClient();
    const owned = await Promotion.findOne({ shop_id: shopA._id, code: 'SAVEA' });
    const [collectionA, collectionB] = await Collection.create([shopA, shopB].map(shop => ({
        shop_id: shop._id, title: 'Seasonal', slug: 'seasonal'
    })));
    const before = await snapshot();
    for (const appliesTo of [
        { scope: 'PRODUCTS', productIds: [productA.product._id, productB.product._id] },
        { scope: 'COLLECTIONS', collectionIds: [collectionB._id] },
        { scope: 'CATEGORIES', categories: [productB.product.category] }
    ]) {
        const create = await a.unsafePost(path, { ...coupon, appliesTo });
        assert.equal(create.status, 400, create.text);
        const edit = await a.unsafePatch(`${path}/${owned._id}`, { appliesTo });
        assert.equal(edit.status, 400, edit.text);
    }
    assert.deepEqual(await snapshot(), before);

    const create = await a.unsafePost(path, {
        ...coupon, appliesTo: { scope: 'PRODUCTS', productIds: [productA.product._id] }
    });
    assert.equal(create.status, 201, create.text);
    const url = `${path}/${create.body.data._id}`;
    const target = await a.unsafePatch(url, {
        appliesTo: { scope: 'COLLECTIONS', collectionIds: [collectionA._id] }
    });
    assert.equal(target.status, 200, target.text);
    assert.deepEqual(target.body.data.appliesTo.productIds, []);
    assert.deepEqual(target.body.data.appliesTo.collectionIds, [String(collectionA._id)]);
    const category = await a.unsafePatch(url, {
        appliesTo: { scope: 'CATEGORIES', categories: [productA.product.category.toLowerCase()] }
    });
    assert.equal(category.status, 200, category.text);
    assert.deepEqual(category.body.data.appliesTo.collectionIds, []);
});

test('both shops can use the same coupon code and independently manage the merchant form', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const a = ctx.vendorAClient();
    const b = ctx.vendorBClient();
    const createA = await a.unsafePost(path, { ...coupon, code: ' early ' });
    const createB = await b.unsafePost(path, coupon);
    assert.equal(createA.status, 201, createA.text);
    assert.equal(createB.status, 201, createB.text);
    const initial = createA.body.data;
    assert.equal(initial.shop_id, String(shopA._id));
    assert.equal(initial.usageCount, 0);
    assert.equal(initial.planPreviousActive, false);
    assert.equal(initial.code, 'EARLY');
    const duplicate = await a.unsafePost(path, coupon);
    assert.equal(duplicate.status, 409, duplicate.text);
    const shopBBefore = await Promotion.find({ shop_id: shopB._id }).lean();
    assert.equal(shopBBefore.length, 1);
    const url = `${path}/${initial._id}`;
    const rename = await a.unsafePatch(url, { code: 'new_early' });
    assert.equal(rename.status, 200, rename.text);
    assert.equal(rename.body.data.code, 'NEW_EARLY');
    for (const isActive of [false, true]) {
        const toggle = await a.unsafePatch(url, { isActive });
        assert.equal(toggle.status, 200, toggle.text);
        assert.equal(toggle.body.data.isActive, isActive);
        assert.equal(toggle.body.data.shop_id, String(shopA._id));
    }
    const buy = await a.unsafePatch(url, { type: 'BUY_X_GET_Y', buyXGetY: { buyQuantity: 2 } });
    assert.equal(buy.status, 200, buy.text);
    assert.deepEqual(buy.body.data.buyXGetY, { ...coupon.buyXGetY, buyQuantity: 2 });
    const list = await a.get(path);
    assert.equal(list.status, 200);
    assert.ok(list.body.data.every(item => item.shop_id === String(shopA._id)));
    // A redemption after the initial read must prevent a stale rename.
    const selector = { _id: initial._id, shop_id: shopA._id };
    const stale = await Promotion.findOne(selector);
    const order = ctx.data.orders.orderA;
    await Order.updateOne({ _id: order._id, shop_id: shopA._id }, {
        $set: { promotion: { code: 'NEW_EARLY', type: 'BUY_X_GET_Y', discountAmount: 10 } }
    });
    await Promotion.updateOne(selector, { $inc: { usageCount: 1 } });
    t.mock.method(Promotion, 'findOne', async () => stale, { times: 1 });
    assert.equal((await a.unsafePatch(url, { code: 'RENAME' })).status, 409);
    assert.equal((await Promotion.findOne(selector)).code, 'NEW_EARLY');

    // The retired-code policy supersedes the earlier observation that deletion
    // reset the aggregate. Check the actor history and the retained counter.
    const evaluation = await evaluatePromotion({
        shopId: shopA._id, code: 'NEW_EARLY', customerId: order.customer, subtotal: 1200
    });
    assert.equal(evaluation.valid, false);
    assert.equal(evaluation.error, 'Coupon usage limit reached for this customer');
    const originalOrder = await Order.findById(order._id).lean();
    const archived = await a.unsafeDelete(url);
    assert.equal(archived.status, 200);
    assert.equal(archived.body.data.archived, true);
    assert.equal(await Promotion.countDocuments({ _id: initial._id, archivedAt: null }), 0);
    assert.equal(await Promotion.countDocuments({ _id: initial._id, archivedAt: { $type: 'date' },
        isActive: false, usageCount: 1 }), 1);
    assert.equal((await a.unsafePatch(url, { isActive: true })).status, 404);
    const replacement = await a.unsafePost(path, { ...coupon, code: 'NEW_EARLY' });
    assert.equal(replacement.status, 409, replacement.text);
    assert.equal((await Promotion.findOne(selector)).usageCount, 1);
    assert.equal((await evaluatePromotion({ shopId: shopA._id, code: 'NEW_EARLY',
        customerId: order.customer, subtotal: 1200 })).valid, false);
    assert.deepEqual(await Order.findById(order._id).lean(), originalOrder);
    assert.deepEqual(await Promotion.find({ shop_id: shopB._id }).lean(), shopBBefore);
});

test('promotion edits validate merged values and preserve server usage during concurrent redemption', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops;
    const a = ctx.vendorAClient();
    const existing = await Promotion.create({
        ...coupon, shop_id: shopA._id, usageCount: 3, usageLimit: 5,
        startsAt: new Date('2026-01-01'), expiresAt: new Date('2026-02-01')
    });
    const url = `${path}/${existing._id}`;
    const initial = await snapshot();
    for (const invalid of [
        { value: 101 }, { type: 'FIRST_ORDER', value: 101 },
        { expiresAt: '2025-12-01' }, { type: 'BUY_X_GET_Y', buyXGetY: { buyQuantity: 0 } }
    ]) {
        const create = await a.unsafePost(path, { ...coupon, code: 'INVALID', startsAt: '2026-01-01', ...invalid });
        assert.equal(create.status, 400, create.text);
        const edit = await a.unsafePatch(url, invalid);
        assert.equal(edit.status, 400, edit.text);
    }
    assert.equal((await a.unsafePatch(url, { usageLimit: 2 })).status, 400);
    assert.equal((await a.unsafePatch(url, { code: 'RENAMED' })).status, 400);
    assert.deepEqual(await snapshot(), initial);
    // Return the pre-redemption snapshot to the management read exactly once.
    const selector = { _id: existing._id, shop_id: shopA._id };
    const stale = await Promotion.findOne(selector);
    await Promotion.updateOne(selector, { $inc: { usageCount: 1 } });
    t.mock.method(Promotion, 'findOne', async () => stale, { times: 1 });
    const conflict = await a.unsafePatch(url, { usageLimit: 3 });
    assert.equal(conflict.status, 409, conflict.text);
    const current = await Promotion.findOne(selector).lean();
    assert.equal(current.usageLimit, 5);
    assert.equal(current.usageCount, 4);
});
