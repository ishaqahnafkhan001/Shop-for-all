import assert from 'node:assert/strict';
import test from 'node:test';
import { firstListedPrice, productAiOptions, productOptionsState, productTagError } from '../src/utils/productEditor.js';
import { productPricing, preventAccidentalSubmit } from '../src/utils/productPricing.js';

test('a partial or duplicate option blocks submission and the variant counter includes the boundary', () => {
    const sizes = n => ({ name: ' Size ', options: Array.from({ length: n }, (_, i) => String(i)) });
    const colors = { ...sizes(10), name: 'Color' };
    assert.equal(productOptionsState([{ name: '', options: [] }]).error, '');
    assert.match(productOptionsState([sizes(0)]).error, /unfinished/);
    assert.match(productOptionsState([sizes(2), { ...colors, name: 'size' }]).error, /unique/);
    assert.equal(productOptionsState([colors, sizes(50)]).error, '');
    assert.match(productOptionsState([colors, sizes(50), { name: 'Model', options: ['A', 'B'] }]).error, /1000.*500/);
    assert.match(productTagError('a,'.repeat(31)), /30/);
    assert.match(productTagError(['b'.repeat(51)]), /50/);
    assert.equal(productTagError(' শার্ট, Cotton '), '');
});

test('AI option summary lists active choices without SKUs, costs or duplicate values', () => {
    const row = { attributes: [{ name: 'size', value: 'XL' }], sku: 'private', pricing: { costPrice: 10 } };
    const variants = [row, row, { ...row, isActive: false }, { status: 'inactive', attributes: [{ name: 'size', value: 'S' }] }];
    assert.deepEqual(productAiOptions(variants), { count: 2, groups: [{ name: 'size', values: ['XL'] }] });
    assert.equal(firstListedPrice('', undefined, null, '12.5'), 12.5);
    assert.equal(firstListedPrice(0, 12), 0);
});

test('editor matches exact checkout amounts and flags below-cost and unrepresentable variant discounts', () => {
    const price = { sellingPrice: '100.50', buyingPrice: 51, discount: 50 };
    assert.deepEqual(productPricing(price), { finalPrice: 50.25, profit: -0.75, error: '', losses: 0 });
    assert.equal(productPricing({ ...price, sellingPrice: '100.001' }).finalPrice, null);
    assert.match(productPricing({ ...price, buyingPrice: 200 }).error, /buying price/);
    assert.match(productPricing({ ...price, sellingPrice: '100.01' }).error, /paisa/);
    assert.match(productPricing(price, [{ price: '120.01' }]).error, /variant 1/);
    assert.match(productPricing(price, [{ pricing: { compareAtPrice: '10.123' } }]).error, /variant 1/);
    assert.equal(productPricing(price, [{ status: 'inactive' }, { price: '0' }, { pricing: { price: 100, costPrice: 10 } }]).losses, 1);
    assert.equal(productPricing({ ...price, sellingPrice: '' }).finalPrice, null);
});

test('Enter in a form field cannot publish while typing and composing text or selecting buttons still works', () => {
    let prevented = 0;
    const enter = (tagName, type, isComposing = false) => preventAccidentalSubmit({
        key: 'Enter', target: { tagName, type }, nativeEvent: { isComposing }, preventDefault() { prevented++; }
    });
    enter('INPUT', 'number');
    enter('INPUT', 'text');
    enter('INPUT', 'text', true);
    enter('TEXTAREA', 'textarea');
    enter('BUTTON', 'submit');
    assert.equal(prevented, 2);
});
