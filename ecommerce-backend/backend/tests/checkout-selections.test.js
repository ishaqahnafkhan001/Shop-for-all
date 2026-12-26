'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { buildSelections } = require('../services/checkout/selections');
const { buildCheckoutItemsHash } = require('../services/checkout/checkoutOtpService');
const { sanitizeOrderForCustomer } = require('../services/orderPrivacyService');

const request = (kind, recordId, role, productId, data = {}, groupId = 'first') => ({
    productId, variantId: productId + '-v', quantity: 1,
    selection: { kind, groupId, recordId, role, ...data }
});
const jora = { records: [{ id: 'holud', name: 'Gold brocade', occasion: 'Holud', slots: [
    { id: 'garment', name: 'Saree', productIds: ['saree'] },
    { id: 'bangle', name: 'Bala', productIds: ['thin', 'wide'], variantIds: ['thin-v', 'wide-v'] }
] }] };
const base = request('jora', 'holud', 'garment', 'saree');
const piece = request('jora', 'holud', 'bangle', 'thin', { name: 'client claim', fee: -99 });

test('look slots, product and variant are bound to merchant data and optional pieces can be omitted', async () => {
    const resolve = items => buildSelections({ studio: { jora }, items });
    assert.equal((await resolve([base])).length, 1);
    const item = (await resolve([base, piece]))[1];
    assert.equal(item.name, 'Gold brocade');
    assert.equal(item.roleName, 'Bala');
    assert.equal(item.fee, undefined);
    for (const items of [[piece], [base, base], [base, { ...piece, variantId: 'unlisted' }],
        [base, { ...piece, productId: 'unlisted' }], [base, { ...piece, selection: { ...piece.selection, kind: 'unknown' } }]]) {
        await assert.rejects(resolve(items), { code: 'SELECTION_UNAVAILABLE' });
    }
});

test('fit comes from a matching vehicle record including exact trim, never a nearby model', async () => {
    const settings = { vehicles: [
        { id: 'first', make: 'Test', model: 'Trail', year: '2025', trim: 'GX' },
        { id: 'second', make: 'Test', model: 'Trail', year: '2024', trim: 'GX' }
    ], records: [{ id: 'caliper', productId: 'part', number: '101', assembly: 'Front',
        fits: ['first'], excludes: [], universal: false }] };
    const select = async (vehicleId, recordId = 'caliper') => (await buildSelections({
        studio: { pitstop: settings }, items: [request('pitstop', recordId, 'part', 'part', { vehicleId, status: 'forged' })]
    }))[0];
    assert.equal((await select('first')).vehicle, 'Test Trail 2025 GX');
    assert.equal((await select('first')).status, 'confirmed');
    assert.equal((await select('second')).status, 'unverified');
    assert.equal((await select('')).status, 'unverified');
    await assert.rejects(select('foreign'), { code: 'SELECTION_UNAVAILABLE' });
    settings.records[0].excludes.push('second');
    await assert.rejects(select('second'), { code: 'FIT_INCOMPATIBLE' });
    await assert.rejects(select('second', ''), { code: 'FIT_INCOMPATIBLE' });
    settings.records[0].universal = true;
    assert.equal((await select('')).status, 'universal');
    settings.records.length = 0;
    assert.equal((await select('first', '')).status, 'unverified');
});

test('changing a selection changes the cart proof while customer responses omit private data', () => {
    const changed = { ...base, selection: { ...base.selection, groupId: 'second' } };
    assert.notEqual(buildCheckoutItemsHash([base]), buildCheckoutItemsHash([changed]));
    const selection = { ...base.selection, message: 'private', proof: 'private', design: { image: 'private' } };
    const receipt = sanitizeOrderForCustomer({ items: [{ ...base, selection }], pricing: {} });
    assert.equal(receipt.items[0].selection.groupId, 'first');
    assert.doesNotMatch(JSON.stringify(receipt), /private/);
});

test('server fee applies once per printed unit after base markdown and before coupon allocation', () => {
    const { buildOrderLineItem } = require('../services/orders/orderPricingService');
    const product = { _id: 'printed', pricing: { sellingPrice: 1000, discount: 10, buyingPrice: 400 } };
    const variant = { _id: 'small' };
    const item = { quantity: 2, fee: 0 };
    const line = buildOrderLineItem({ product, variant, item, customizationFee: 37.85 });
    assert.equal(line.orderItem.price, 937.85);
    assert.equal(line.promotionItem.price, 937.85);
    assert.equal(line.subtotalPaisa, 187570);
    assert.throws(() => buildOrderLineItem({ product, variant, item, customizationFee: -1 }));
});
