import assert from 'node:assert/strict';
import test from 'node:test';
import { getBuilderLinkIssues, getDestinationGroups, productLinkOptions } from '../src/pages/dashboard/StoreBuilder/storeBuilderLinks.js';

test('link picker uses storefront slugs, supports older products, and never lists unavailable cards', () => {
    const products = [
        { _id: 'legacy', title: 'Older' },
        { _id: 'a', title: 'Trainers', slug: 'white-shoes', images: [{ url: '/shoe.webp' }] },
        { _id: 'a', title: 'Trainers', slug: 'white-shoes', images: [{ url: '/shoe.webp' }] },
        { _id: 'x', title: 'Hidden', previewCard: null },
        { _id: 'gone', isDeleted: true }
    ];
    const rows = productLinkOptions(products);
    assert.deepEqual(rows.map(item => item.url), ['/products/legacy', '/products/white-shoes']);
    assert.equal(rows[1].image, '/shoe.webp');
    assert.equal(rows[1].product.title, 'Trainers');
});

test('link picker resolves category names, public collections, core pages and policy routes', () => {
    const groups = getDestinationGroups({
        categories: ['Canvas Shoes', 'A & B', 'Canvas Shoes'],
        categoryDetails: [{ name: 'Canvas Shoes', slug: 'canvas-shoes', coverImage: { url: '/category.webp' } }],
        collections: [{ slug: 'new-arrivals', title: 'New arrivals' }, { slug: 'old', isActive: false }]
    });
    assert.deepEqual(groups.Categories.map(item => item.url), ['/categories/canvas-shoes', '/categories/A%20%26%20B']);
    assert.equal(groups.Categories[0].image, '/category.webp');
    assert.deepEqual(groups.Collections.map(item => item.url), ['/collections/new-arrivals']);
    assert.ok(groups.Policies.some(item => item.url === '/policies/refund'));
    assert.ok(groups.Pages.some(item => item.url === '/track'));
    assert.ok(groups.Sections.some(item => item.url === '/#products'));
});

test('section destinations are stable across reordering and flag removed and device-hidden targets in every editor', () => {
    const target = '/#section-sale';
    const theme = {
        allProducts: { isEnabled: false },
        hero: { bannerSlides: [{ primaryCtaLink: target, secondaryCtaLink: target }] },
        navigation: [{ label: 'Sale', url: target, children: [{ label: 'Offer', url: target }] }],
        footer: { links: [{ label: 'Deals', url: target }] },
        homepageSections: [
            { id: 'sale', type: 'PromoBlock', title: 'Sale' },
            { id: 'banner', type: 'Banner', title: 'Deals', settings: { buttonLink: target } },
            { id: 'disabled', isEnabled: false },
            { id: 'desktop', mobileSettings: { isVisible: false } },
            { id: 'mobile', desktopSettings: { isVisible: false } }
        ]
    };
    assert.deepEqual(getDestinationGroups({ theme }).Sections.map(item => item.url), [target, '/#section-banner']);
    theme.homepageSections.reverse();
    assert.deepEqual(getBuilderLinkIssues(theme), []);
    theme.homepageSections.at(-1).isEnabled = false;
    const expected = ['hero.bannerSlides.0.primaryCtaLink', 'hero.bannerSlides.0.secondaryCtaLink',
        'homepageSections.3.settings.buttonLink', 'navigation.0.url', 'navigation.0.children.0.url', 'footer.links.0.url'];
    assert.deepEqual(getBuilderLinkIssues(theme).map(issue => issue.path), expected);
    theme.homepageSections.pop();
    assert.deepEqual(getBuilderLinkIssues(theme).map(issue => issue.path), expected);
});
