const assert = require('node:assert/strict');
const test = require('node:test');
const { Types } = require('mongoose');
const Promotion = require('../models/Promotion');
const { createPromotionSchema, updatePromotionSchema } = require('../validations/promotionValidation');

const base = { name: 'Shop sale', code: 'SAVE10', type: 'PERCENTAGE', value: 10 };

test('promotion input accepts the merchant form and partial activation changes', () => {
    const parsed = createPromotionSchema.parse({
        ...base, code: ' save10 ', name: ' Shop sale ', isActive: true,
        usageLimit: null, startsAt: '2026-04-01T12:00:00.000Z', expiresAt: null, minSubtotal: 0,
        appliesTo: { scope: 'ALL', categories: [] },
        buyXGetY: { buyQuantity: 1, getQuantity: 1, getDiscountPercent: 100 }
    });
    assert.equal(parsed.code, 'SAVE10');
    assert.equal(parsed.name, 'Shop sale');
    assert.deepEqual(updatePromotionSchema.parse({ isActive: false }), { isActive: false });
    assert.deepEqual(updatePromotionSchema.parse({ buyXGetY: { buyQuantity: 2 } }),
        { buyXGetY: { buyQuantity: 2 } });
});

test('promotion input rejects server-owned fields and unknown nested keys on create and patch', () => {
    const id = String(new Types.ObjectId());
    const protectedFields = {
        _id: id, __v: 0, shop_id: id, shopId: id, usageCount: 0, usageRecords: [],
        createdAt: null, updatedAt: null, planInactiveAt: null, planInactiveFor: '', planPreviousActive: false
    };
    const invalid = [
        ...Object.entries(protectedFields).map(([key, value]) => ({ [key]: value })),
        { appliesTo: { scope: 'ALL', shop_id: id } },
        { buyXGetY: { buyQuantity: 1, usageCount: 0 } },
        { 'appliesTo.scope': 'ALL' }, { $set: { name: 'Other' } },
        JSON.parse('{"__proto__":{"name":"Other"}}')
    ];
    for (const fields of invalid) {
        assert.equal(createPromotionSchema.safeParse({ ...base, ...fields }).success, false, JSON.stringify(fields));
        assert.equal(updatePromotionSchema.safeParse({ name: 'Sale', ...fields }).success, false, JSON.stringify(fields));
    }
});

test('promotion input validates scalar types, schedules, references and scope selection', () => {
    const invalid = [
        {}, [], null, { name: ' ' }, { code: 'bad code' }, { isActive: 'false' }, { value: Infinity },
        { minSubtotal: -1 }, { startsAt: '2026-02-31' }, { expiresAt: 0 },
        { usageLimit: 0 }, { usageLimit: 0.5 }, { perCustomerLimit: Number.MAX_SAFE_INTEGER + 1 },
        { appliesTo: { scope: 'PRODUCTS', productIds: ['bad'] } },
        { appliesTo: { scope: 'COLLECTIONS', collectionIds: [] } },
        { appliesTo: { scope: 'CATEGORIES', categories: [' '] } },
        { appliesTo: { scope: 'ALL', categories: ['Shoes'] } },
        { buyXGetY: { getDiscountPercent: 101 } }, { buyXGetY: { getQuantity: 1.5 } }
    ];
    for (const fields of invalid) {
        assert.equal(updatePromotionSchema.safeParse(fields).success, false, JSON.stringify(fields));
    }
});

test('promotion owner is immutable on a persisted document', () => {
    const owner = new Types.ObjectId();
    const promotion = Promotion.hydrate({ ...base, _id: new Types.ObjectId(), shop_id: owner });
    promotion.set('shop_id', new Types.ObjectId());
    assert.equal(String(promotion.shop_id), String(owner));
    assert.equal(promotion.isModified('shop_id'), false);
});

test('promotion model evaluates full business rules after partial edits', async () => {
    const existing = {
        ...base, _id: new Types.ObjectId(), shop_id: new Types.ObjectId(),
        usageCount: 3, usageLimit: 5, startsAt: new Date('2026-01-01'), expiresAt: new Date('2026-02-01')
    };
    for (const patch of [
        { usageLimit: 2 }, { startsAt: '2026-03-01' }, { expiresAt: '2026-01-01' },
        { value: 101 }, { type: 'FIRST_ORDER', value: 101 }, { type: 'FIXED_AMOUNT', value: 0 },
        { type: 'BUY_X_GET_Y' },
        { type: 'BUY_X_GET_Y', buyXGetY: { buyQuantity: 1, getQuantity: 1, getDiscountPercent: 0 } }
    ]) {
        const promotion = Promotion.hydrate(existing);
        promotion.set(patch);
        await assert.rejects(promotion.validate(), { name: 'ValidationError' });
    }
    const free = Promotion.hydrate(existing);
    free.set({ type: 'FREE_SHIPPING' });
    await free.validate();
    assert.equal(free.value, 0);
    assert.equal(free.usageCount, 3);
});
