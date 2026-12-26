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
    const catalog = base + '/catalog';
    assert.equal((await ctx.client().get(catalog)).status, 401);
    assert.equal((await ctx.staffAClient().get(catalog)).status, 403);
    const grant = ctx.data.identities.staffA.grant;
    grant.permissions.storeBuilder = true;
    grant.permissions.products = false;
    await grant.save();
    const staff = ctx.staffAClient();
    assert.equal((await staff.get('/api/admin/products')).status, 403);
    const picks = await staff.get(catalog + '?picker=true&category=Second%20category');
    assert.equal(picks.status, 200);
    assert.equal(picks.body.pagination.limit, 10);
    assert.deepEqual(picks.body.products.map(p => p._id), [String(categoryProduct._id)]);
    assert.equal(picks.body.products[0].pricing?.costPrice, undefined);
    const match = await staff.get(catalog + '?shopper=true&search=recent-0&stock=in');
    assert.equal(match.status, 200);
    assert.equal(match.body.pagination.total, 1);
    const [shown] = match.body.products;
    assert.equal(shown.title, 'recent-0');
    assert.equal(shown.previewCard.title, shown.title);
    assert.ok(shown.variants[0].attributes.length);
    assert.equal(shown.variants[0].pricing.costPrice, undefined);
    assert.equal(shown.pricing.buyingPrice, undefined);
    assert.equal(shown.previewCard.pricing?.buyingPrice, undefined);
    const matches = [categoryProduct._id, shown._id, ctx.data.products.productB.product._id, 'invalid'];
    const mixed = await staff.get(catalog + '?shopper=true&search=recent-0&draftMatches=' + matches.join(','));
    assert.equal(mixed.body.pagination.total, 2);
    assert.deepEqual(mixed.body.products.map(p => p._id).sort(), [String(categoryProduct._id), shown._id].sort());
    const filtered = await staff.get(catalog + '?category=Second%20category&stock=in&minPrice=500&sort=priceDesc');
    assert.deepEqual(filtered.body.products.map(p => p._id), [String(categoryProduct._id)]);
    const inCollection = await staff.get(catalog + '?shopper=true&collection=' + collection._id);
    assert.deepEqual(inCollection.body.products.map(p => p._id), [String(member._id)]);
    for (const term of ['inactive-link', ctx.data.products.productB.product.slug, '.*']) {
        const excluded = await staff.get(catalog + '?shopper=true&search=' + encodeURIComponent(term));
        assert.equal(excluded.status, 200);
        assert.deepEqual(excluded.body.products, []);
    }
    assert.equal((await owner.get(catalog + '?page=-1')).status, 400);
    const next = await owner.get(catalog + '?page=2&limit=500&shopId=' + ctx.data.shops.shopB._id);
    assert.equal(next.status, 200);
    assert.equal(next.body.pagination.page, 2);
    assert.equal(next.body.pagination.limit, 9);
    assert.equal(next.body.pagination.total, 14);
    assert.equal(next.body.products.length, 5);
    assert.equal(new Set([...previewCatalog.products, ...next.body.products].map(p => p._id)).size, 14);
    for (const card of next.body.products) {
        assert.equal(card.pricing?.costPrice, undefined);
        assert.equal(card.pricing?.buyingPrice, undefined);
        assert.ok(![String(inactive._id), String(ctx.data.products.productB.product._id)].includes(card._id));
    }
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
