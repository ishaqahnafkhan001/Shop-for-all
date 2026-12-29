import assert from 'node:assert/strict';
import test from 'node:test';
import {
    buildProductSeoPreview, fillMissingProductSeo, productSeoErrors, scoreProductSeo, slugifyForSeo
} from '../src/utils/seoHealth.js';

const product = {
    title: 'Blue cotton shirt with button-down collar for everyday wear',
    description: 'A cotton shirt with long sleeves and buttons.', imageAltText: 'A blue shirt',
    status: 'Published', category: 'Clothing', pricing: { sellingPrice: 500 }, defaultStock: 0
};
const shop = {
    shopName: 'Dhaka Home & Decor', subdomain: 'dhaka', platformDomain: 'example.test',
    showPlatformBranding: false, theme: { seo: { searchEngineVisibility: true } }
};

test('SEO preview uses the storefront title, verified domain, publication state and real field sources', () => {
    const customDomain = { domain: 'dhaka.shop', status: 'Verified', ownershipVerified: true, routingVerified: true };
    const preview = (fields = {}, store = {}) => buildProductSeoPreview({
        product: { ...product, ...fields }, shop: { ...shop, customDomain, ...store }
    });
    assert.equal(preview().title, 'Dhaka Home & Decor | Blue cotton shirt with button-down collar for…');
    assert.equal(preview().description, product.description);
    assert.deepEqual(preview().source, { title: 'Product title', description: 'Product description' });
    const manual = preview({ seo: { title: 'Shirt', description: 'Blue shirt' }, slug: 'Shirt' }, { showPlatformBranding: true });
    assert.equal(manual.title, 'Dhaka Home & Decor | Shirt | Scaleup');
    assert.equal(manual.url, 'https://dhaka.shop/products/shirt');
    assert.equal(manual.canonical, 'Confirmed on save');
    assert.deepEqual(manual.source, { title: 'SEO title', description: 'SEO description' });
    for (const changes of [{ planInactive: true }, { routingVerified: false }, { ownershipVerified: false }]) {
        assert.equal(preview({ slug: 'shirt' }, { customDomain: { ...customDomain, ...changes } }).url,
            'https://dhaka.example.test/products/shirt');
    }
    assert.match(preview({ status: 'Draft' }).indexing, /unpublished/);
    assert.match(preview({ publicationStatus: 'scheduled' }).indexing, /scheduled/);
    assert.match(preview({ isActive: false }).indexing, /hidden from shoppers/);
    assert.match(preview({}, { theme: { seo: { searchEngineVisibility: false } } }).indexing, /disabled/);
    assert.match(buildProductSeoPreview({ product }).indexing, /Check store visibility/);
    assert.match(buildProductSeoPreview({ product }).url, /^\/products\//);
});

test('Bangla slug suggestions stay editable and do not rewrite a previously saved URL', () => {
    assert.equal(slugifyForSeo('নীল সুতির শাড়ি ২০২৬'), 'nil-sutir-shari-2026');
    assert.equal(slugifyForSeo('  Cotton---Shirt    ২০২৬ '), 'cotton-shirt-2026');
    assert.equal(slugifyForSeo('x'.repeat(90)).length, 80);
    const originalSlug = 'x'.repeat(93);
    for (const slug of ['', originalSlug]) {
        const edited = { ...product, slug };
        assert.deepEqual(productSeoErrors(edited, { originalSlug }), {});
        assert.equal(buildProductSeoPreview({ product: edited, shop, originalSlug }).canonical,
            'https://dhaka.example.test/products/' + originalSlug);
    }
    assert.equal(buildProductSeoPreview({ product: { ...product, slug: 'new' }, shop, originalSlug }).canonical, 'Confirmed on save');
});

test('listing completeness rejects invalid metadata without treating recommendations as hard limits', () => {
    const score = patch => scoreProductSeo({ product: { ...product, ...patch }, hasImage: true });
    for (const length of [165, 170]) {
        assert.equal(score({ seo: { title: 't'.repeat(70), description: 'd'.repeat(length) } }).score, 100);
    }
    for (const [patch, key] of [
        [{ seo: { title: 'x'.repeat(71) } }, 'seoTitle'],
        [{ seo: { description: 'x'.repeat(171) } }, 'seoDescription'],
        [{ imageAltText: 'x'.repeat(161) }, 'imageAltText'],
        [{ slug: '---' }, 'slug'], [{ slug: 'a'.repeat(81) }, 'slug']
    ]) {
        assert.ok(score(patch).score < 100);
        assert.deepEqual(Object.keys(score(patch).errors), [key]);
    }
    assert.ok(score({ defaultStock: -1 }).score < 100);
    assert.ok(score({ defaultStock: 0.5 }).score < 100);
});

test('local SEO generation fills only blank fields and preserves approved wording', () => {
    const title = 'My custom SEO title';
    const filled = fillMissingProductSeo({ ...product, seo: { title, description: '  ' } });
    assert.deepEqual(filled, { title, description: product.description });
    assert.deepEqual(fillMissingProductSeo({ ...product, category: 'Changed', seo: filled }), filled);
    const long = fillMissingProductSeo({ ...product, title: 't'.repeat(90), description: 'd'.repeat(200) });
    assert.equal(long.title.length, 70);
    assert.equal(long.description.length, 160);
});

test('local generation keeps Bangla wording, readable URL tokens and space for storefront branding', () => {
    const title = 'কাচের মসলার বয়াম';
    const { titleRoom } = buildProductSeoPreview({ product, shop });
    assert.equal(titleRoom, 49);
    assert.equal(slugifyForSeo(title), 'kacher-moslar-boyam');
    assert.equal(slugifyForSeo('Nodi GJ-350+'), 'nodi-gj-350-plus');
    assert.equal(slugifyForSeo('নীল ও হলুদ নকশার টোট ব্যাগ'), 'nil-o-holud-nokshar-tot-byag');
    assert.deepEqual(fillMissingProductSeo({ title, category: 'Kitchen storage' }, titleRoom), {
        title, description: title + ' অনলাইনে কিনুন।'
    });
    assert.equal(fillMissingProductSeo({ title: 'Glass Spice Jar', category: 'Kitchen storage' }, 20).title, 'Glass Spice Jar');
});
