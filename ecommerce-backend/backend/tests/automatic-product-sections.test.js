'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeTheme, validateTheme } = require('@scaleup/storefront-theme');
const { normalizeDynamicSections } = require('../services/themeSectionService');

const fixture = source => ({ homepageSections: [{ id: 'new', type: 'FeaturedProducts', settings: { source } }] });

test('product sources keep their limits, collection and manual picks across theme migrations', () => {
    for (const type of ['manual', 'newest', 'bestSellers', 'discounted', 'collection']) {
        const source = { type, productIds: ['one', 'two'],
            ...(type !== 'manual' && { limit: 6 }),
            ...(type === 'collection' && { collectionId: '123456789012345678901234' }) };
        assert.equal(validateTheme(fixture(source)).valid, true);
        const rows = normalizeDynamicSections(normalizeTheme(fixture(source)).homepageSections);
        assert.deepEqual(rows[0].settings.source, source);
        assert.deepEqual(rows[0].source, source);
        assert.deepEqual(rows[0].settings.productIds, source.productIds);
    }
});

test('invalid source types, sizes and collection references point back to the right editor', () => {
    for (const [source, field] of [
        [{ type: 'arbitrary' }, 'type'],
        [{ type: 'collection' }, 'collectionId'],
        [{ type: 'collection', collectionId: { $ne: null } }, 'collectionId'],
        ...[0, 13, 3.5, '3'].map(limit => [{ type: 'bestSellers', limit }, 'limit'])
    ]) {
        const result = validateTheme(fixture(source));
        assert.equal(result.valid, false);
        assert.equal(result.errors[0].path, 'homepageSections.0.settings.source.' + field);
    }
    assert.equal(normalizeTheme(fixture({ type: 'newest' })).homepageSections[0].source.limit, 8);
    assert.equal(normalizeTheme(fixture({ type: 'newest', limit: 500 })).homepageSections[0].source.limit, 12);
});
