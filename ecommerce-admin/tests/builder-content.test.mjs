import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultSection, normalizeTheme, resolveEffectiveTheme, validateTheme } from '@scaleup/storefront-theme';
import { convertSection, emptyProductSections, unavailableIds, withoutSelections } from '../src/pages/dashboard/StoreBuilder/sectionEditing.js';
import { getDestinationGroups } from '../src/pages/dashboard/StoreBuilder/storeBuilderLinks.js';
import { evaluateReadiness } from '../src/pages/dashboard/StoreBuilder/readiness.js';

test('changing types starts a valid section with a stable identity and explicit product source', () => {
    const copy = { ...createDefaultSection('TextBlock'), id: 'copy', title: 'Our picks', isEnabled: false,
        sortOrder: 3, settings: { text: 'Original text' }, desktopSettings: { isVisible: false } };
    const converted = convertSection(copy, 'FeaturedProducts');
    const preceding = [0, 1, 2].map(i => ({ ...copy, id: 'before-' + i, sortOrder: i }));
    const saved = normalizeTheme({ homepageSections: [...preceding, converted] }).homepageSections[3];
    for (const field of ['id', 'title', 'isEnabled', 'sortOrder', 'desktopSettings', 'mobileSettings']) {
        assert.deepEqual(saved[field], copy[field]);
    }
    assert.deepEqual(saved.settings.source, { type: 'manual', productIds: [] });
    assert.equal(saved.settings.text, undefined);
    const banner = convertSection(copy, 'Banner');
    banner.settings.desktopImage = '/campaign.png';
    const story = convertSection(banner, 'BrandStory');
    assert.equal(story.settings.variant, 'standard');
    assert.equal(story.settings.text, 'Original text');
    assert.equal(story.settings.imageUrl, '/campaign.png');
    assert.equal(validateTheme({ homepageSections: [story] }).valid, true);
});

test('public links follow plan changes without changing the saved menu, nested links, footer or buttons', () => {
    const about = { label: 'About', url: '/pages/about?details=1' };
    const keep = { label: 'Track', url: '/track' };
    const candidate = {
        navigation: [about, { ...about, label: 'More', children: [about, keep] }, { label: 'Hidden', url: '#', children: [about] }],
        footer: { links: [about, keep] },
        customPages: [{ id: 'about', slug: 'about', title: 'About', sections: [createDefaultSection('TextBlock')] }],
        hero: { title: 'Hello', bannerSlides: [{ id: 'one', primaryCtaLink: '/pages/about', secondaryCtaLink: '/track' }] }
    };
    const resolve = storeBuilderAccess => resolveEffectiveTheme(candidate, { planAccess: { storeBuilderAccess } });
    const before = resolve('full');
    const limited = resolve('limited');
    assert.equal(limited.customPages?.length || 0, 0);
    assert.equal(limited.navigation.some(link => ['Hidden', 'About'].includes(link.label)), false);
    const more = limited.navigation.find(link => link.label === 'More');
    assert.equal(more.url, '#');
    assert.deepEqual(more.children.map(link => link.url), ['/track']);
    assert.deepEqual(limited.footer.links.map(link => link.url), ['/track']);
    assert.equal(limited.hero.ctaUrl, '');
    assert.equal(limited.hero.bannerSlides[0].primaryCtaLink, '');
    assert.equal(limited.hero.bannerSlides[0].secondaryCtaLink, '/track');
    assert.equal(resolveEffectiveTheme({}, { planAccess: { storeBuilderAccess: 'none' },
        branding: { heroCta: { label: 'About', url: '/pages/about' } } }).hero.ctaUrl, '');
    assert.equal(before.navigation[0].url, about.url);
    assert.deepEqual(resolve('full'), before);
});

test('empty automatic rows leave the picker and lower readiness, then return when offers resume', () => {
    const theme = { homepageSections: [{ id: 'offers', title: 'Offers', type: 'FeaturedProducts',
        settings: { source: { type: 'discounted', limit: 4 } } }] };
    for (const hasOffers of [true, false, true]) {
        const emptySections = emptyProductSections(theme.homepageSections, [], hasOffers ? [] : ['offers']);
        const groups = getDestinationGroups({ theme, emptySections });
        assert.equal(groups.Sections.some(row => row.url === '/#section-offers'), hasOffers);
        const state = evaluateReadiness({ theme, products: [], slides: [], issues: [], emptySections });
        const check = state.checks.find(item => item.id === 'sections');
        assert.equal(check.passed, hasOffers);
        if (!hasOffers) assert.match(check.hints[0].message, /No products match/);
    }
});

test('banner links preserve cleared, omitted and configured destinations', () => {
    const sections = [{ buttonLink: '' }, {}, { buttonLink: '/track' }].map((settings, i) => ({ type: 'Banner', id: 'ad' + i, settings }));
    const saved = normalizeTheme({ homepageSections: sections });
    assert.deepEqual(resolveEffectiveTheme(saved).homepageSections.map(item => item.settings.buttonLink), ['', '/', '/track']);
});

test('product limits reject oversized manual and retained lists at the original field before truncation', () => {
    const ids = Array.from({ length: 51 }, (_, i) => String(i + 1).padStart(24, '0'));
    for (const length of [49, 50, 51]) {
        const productIds = ids.slice(0, length);
        const section = { type: 'FeaturedProducts', id: 'picks', settings: { source: { type: 'manual', productIds } } };
        const result = validateTheme({ homepageSections: [section] });
        assert.equal(result.valid, length <= 50);
        if (length <= 50) assert.deepEqual(normalizeTheme({ homepageSections: [section] }).homepageSections[0].settings.productIds, productIds);
        else assert.ok(result.errors.some(item => item.path === 'homepageSections.0.settings.productIds' && item.code === 'TOO_MANY_PRODUCTS'));
    }
    const section = { type: 'FeaturedProducts', id: 'retained', settings: { source: { type: 'newest' }, productIds: ids } };
    const result = validateTheme({ customPages: [{ id: 'guide', slug: 'guide', title: 'Guide', sections: [section] }] });
    assert.ok(result.errors.some(item => item.path === 'customPages.0.sections.0.settings.productIds'));
    const replaced = [...withoutSelections(ids.slice(0, 50), ids[2]), ids[50]];
    assert.equal(validateTheme({ homepageSections: [{ ...section, settings: { productIds: replaced } }] }).valid, true);
});

test('unavailable products and reviews can be identified and removed individually or in bulk', () => {
    const products = [{ _id: 'good' }, { _id: 'unpublished', previewCard: null }];
    const productIds = ['good', 'missing', 'unpublished'];
    const unavailable = unavailableIds(productIds, products);
    assert.deepEqual(unavailable, ['missing', 'unpublished']);
    assert.deepEqual(withoutSelections(productIds, 'missing'), ['good', 'unpublished']);
    assert.deepEqual(withoutSelections(productIds, unavailable), ['good']);
    const theme = { homepageSections: [
        { id: 'picks', type: 'FeaturedProducts', settings: { productIds } },
        { id: 'quotes', type: 'Reviews', settings: { mode: 'selectedReviews', reviewIds: ['lost'] } }
    ] };
    const state = evaluateReadiness({ theme, products, reviews: [], slides: [], issues: [] });
    assert.deepEqual(state.checks.find(item => item.id === 'sections').hints.map(hint => hint.path),
        ['homepageSections.0.settings.productIds', 'homepageSections.1.settings.reviewIds']);
});
