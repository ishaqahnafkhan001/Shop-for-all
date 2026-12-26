import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateReadiness } from '../src/pages/dashboard/StoreBuilder/readiness.js';
import { buildSettingIndex, searchSettings } from '../src/pages/dashboard/StoreBuilder/registry/settingsRegistry.js';
import { addFeaturedPicks, featuredTarget, recommend } from '../src/pages/dashboard/StoreBuilder/guidedSetup.js';
import { STUDIO_IDS } from '@scaleup/storefront-theme';

const capabilities = { colors: { editable: true }, sections: { FeaturedProducts: { editable: true } }, sectionStructure: { editable: true } };
const theme = {
    navigation: [{ label: 'Explore', children: [{ label: 'New arrivals', url: '/' }] }],
    homepageSections: [
        { id: 'past', type: 'FeaturedProducts', isEnabled: false, settings: {} },
        { id: 'fixed', type: 'FeaturedProducts', settings: { isLocked: true, productIds: ['1'] } },
        { id: 'live', type: 'FeaturedProducts', settings: { productIds: ['2'] } },
        { id: 'banner', type: 'Banner', title: 'Winter', settings: {} }
    ]
};

test('Studio search indexes the actual theme controls instead of unsupported standard fields', () => {
    for (const id of STUDIO_IDS) {
        const index = buildSettingIndex({ presentationVariant: id }, [{}], [], [], capabilities);
        for (const path of ['allProducts.title', 'layout.productColumnsMobile', 'hero.variant', 'mobile.stickyCheckoutButton']) {
            assert.equal(index.some(item => item.path === path), false, id + ' / ' + path);
        }
        assert.equal(searchSettings(index, 'Product image fit')[0].path, 'studio.' + id + '.tileFit');
        assert.equal(searchSettings(index, 'Sticky checkout button')[0].path, 'studio.' + id + '.stickyDetails');
        assert.equal(index.some(item => !item.label), false);
    }
});

test('setting search disambiguates slide text from color settings and indexes nested labels', () => {
    const index = buildSettingIndex(theme, [{ title: 'Spring' }, { title: 'Fall' }], [
        { id: 'checkout', title: 'Checkout', fields: [{ path: 'checkout.buttonBackground', label: 'Checkout button background' }] },
        { id: 'hero', title: 'Main banner', fields: [{ path: 'hero.secondaryButtonText', label: 'Secondary button text' }] }
    ], [], capabilities);
    const best = query => searchSettings(index, query)[0].path;
    assert.equal(best('secondary button text'), 'hero.bannerSlides.0.secondaryCtaText');
    assert.equal(best('checkout button colour'), 'colors.checkout.buttonBackground');
    assert.equal(best('new arrivals url'), 'navigation.0.children.0.url');
    assert.equal(best('fall headline'), 'hero.bannerSlides.1.title');
    assert.equal(best('winter link'), 'homepageSections.3.settings.buttonLink');
    assert.deepEqual(searchSettings(index, '   '), []);
});

test('setup preserves hidden and locked offers, keeps existing IDs and never overrides section limits', () => {
    const before = structuredClone(theme);
    const index = featuredTarget(theme, capabilities);
    assert.equal(index, 2);
    const result = addFeaturedPicks(theme, index, ['2', '3'], {}, 'new');
    assert.deepEqual(theme, before);
    assert.deepEqual(result.homepageSections.slice(0, 2), before.homepageSections.slice(0, 2));
    assert.deepEqual(result.homepageSections[2].settings.productIds, ['2', '3']);
    assert.deepEqual(result.homepageSections[2].source.productIds, ['2', '3']);
    assert.equal(featuredTarget({}, { ...capabilities, sectionStructure: { editable: false } }), null);
    assert.equal(featuredTarget({ homepageSections: Array(30).fill(theme.homepageSections[0]) }, capabilities), null);
    assert.equal(featuredTarget({}, capabilities), 0);
    assert.equal(recommend('Furniture')[0], 'General');
});

test('readiness reports incomplete visible blocks and responsive fallbacks without inventing blockers', () => {
    const products = ['1', '2'].map(_id => ({ _id, images: ['image'] }));
    const input = { theme, slides: [{ desktopImage: '/big.png' }], products, issues: [] };
    const report = evaluateReadiness(input);
    assert.equal(report.blocking, 0);
    assert.deepEqual(report.suggestions.map(item => item.path), [
        'logoUrl', 'hero.bannerSlides.0.mobileImage', 'homepageSections.3.settings.desktopImages'
    ]);
    const critical = [{ path: 'navigation.0.children.0.url', message: 'Choose a destination.' }];
    const invalid = evaluateReadiness({ ...input, issues: critical });
    assert.equal(invalid.blocking, 1);
    assert.equal(invalid.passed, report.passed - 1);
    assert.deepEqual(invalid.checks[0].hints, critical);
});
