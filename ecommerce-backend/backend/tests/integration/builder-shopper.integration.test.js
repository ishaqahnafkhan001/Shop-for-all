const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext, createProduct, Product, Shop } = require('../helpers/launchSafetyHarness');
const Collection = require('../../models/Collection');

test('shopper preview loads saved destinations beyond the opening grid, scoped to eligible shop products', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const owner = ctx.vendorAClient();
    const shop = ctx.data.shops.shopA;
    const product = ctx.data.products.productA.product;
    const make = async (slug, category = 'Shop A Category') => (await createProduct({ shop, title: slug, slug, category })).product;
    const draft = await make('draft-linked');
    const member = await make('in-collection');
    const categoryProduct = await make('other-category', 'Second category');
    const inactive = await make('inactive-link');
    await Product.updateOne({ _id: inactive._id }, { $set: { isActive: false } });
    const collection = await Collection.create({ shop_id: shop._id, slug: 'accessories', title: 'Accessories', isActive: true });
    await Product.updateOne({ _id: member._id }, { $set: { collections: [collection._id] } });
    for (let i = 0; i < 10; i += 1) await make('recent-' + i);
    await Shop.updateOne({ _id: shop._id }, { $set: { 'theme.hero.ctaUrl': '/products/' + product.slug } });
    const base = '/api/store-builder/admin';
    const saved = await owner.unsafePut(base + '/draft', { basedOnRevision: 0, expectedDraftUpdatedAt: null, theme: {
        navigation: [
            { label: 'Draft product', url: '/products/' + draft._id },
            { label: 'Inactive', url: '/products/inactive-link' },
            { label: 'Wrong store', url: '/products/' + ctx.data.products.productB.product.slug }
        ]
    } });
    assert.equal(saved.status, 200);
    const response = await owner.get(base + '/bootstrap');
    assert.equal(response.status, 200);
    const { products, previewCatalog } = response.body.bootstrap;
    assert.equal(previewCatalog.products.length, 9);
    assert.ok(previewCatalog.products.every(item => item.title.startsWith('recent-')));
    for (const expected of [product, draft, member, categoryProduct]) {
        const detail = products.find(item => item._id === String(expected._id));
        assert.ok(detail, expected.slug);
        assert.ok(detail.variants[0].attributes.length);
        assert.equal(detail.pricing.buyingPrice, undefined);
        assert.equal(detail.variants[0].pricing.costPrice, undefined);
        assert.ok(previewCatalog.productsById[String(expected._id)]);
    }
    for (const excluded of [inactive, ctx.data.products.productB.product]) {
        assert.equal(products.some(item => item._id === String(excluded._id)), false);
        assert.equal(previewCatalog.productsById[String(excluded._id)], undefined);
    }
});
