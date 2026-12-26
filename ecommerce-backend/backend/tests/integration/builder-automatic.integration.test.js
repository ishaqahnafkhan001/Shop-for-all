'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext, createProduct, Order, Product } = require('../helpers/launchSafetyHarness');
const Collection = require('../../models/Collection');
const ScheduledSale = require('../../models/ScheduledSale');
const base = '/api/store-builder/admin';
const row = (id, type, options) => ({ id, type: 'FeaturedProducts', title: id,
    settings: { source: { type, ...options } } });

test('automatic product sections match preview across publish and sale boundaries independently of catalog filters', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const owner = ctx.vendorAClient();
    const client = ctx.client();
    const product = ctx.data.products.productA.product;
    const foreign = ctx.data.products.productB.product;
    const make = async slug => (await createProduct({ shop, title: slug, slug })).product;
    const sale = await make('reduced');
    const collection = await Collection.create({ shop_id: shop._id, title: 'Favorites', slug: 'favorites' });
    await Product.updateOne({ _id: sale._id }, { $set: { 'pricing.discount': 10, collections: [collection._id] } });
    for (let i = 0; i < 10; i++) await make('filler-' + i);
    const latest = await make('newest');
    const inactive = await make('inactive');
    await Product.updateOne({ _id: inactive._id }, { $set: { isActive: false, collections: [collection._id] } });
    await Product.updateOne({ _id: foreign._id }, { $set: { collections: [collection._id] } });
    const order = (item, quantity, status = 'Delivered') => ({
        status, isDeleted: false, shop_id: shop._id, items: [{ productId: item._id, quantity }]
    });
    await Order.collection.insertMany([
        order(inactive, 100), order(foreign, 99), order(latest, 98, 'Returned'), order(latest, 97, 'Cancelled'),
        { ...order(latest, 96), isDeleted: true }, order(product, 2), order(sale, 3), order(product, 2)
    ]);
    const now = Date.now();
    t.mock.timers.enable({ apis: ['Date'], now });
    await ScheduledSale.create({
        shop_id: shop._id, name: 'Today', scope: 'selected_products', productIds: [product._id],
        discountType: 'percentage', discountValue: 50, startsAt: new Date(now - 10000),
        endsAt: new Date(now + 30000), status: 'active'
    });
    const rows = [
        row('latest', 'newest', { limit: 1 }), row('alsoLatest', 'newest', { limit: 2 }),
        row('best', 'bestSellers', { limit: 2 }), row('offers', 'discounted'),
        row('favorites', 'collection', { collectionId: String(collection._id) }),
        row('chosen', 'manual', { productIds: [String(product._id)] }),
        { ...row('hidden', 'newest'), isEnabled: false }
    ];
    const saved = await owner.unsafePut(base + '/draft', { theme: { homepageSections: rows },
        basedOnRevision: 0, expectedDraftUpdatedAt: null });
    assert.equal(saved.status, 200, saved.body.error);
    const publicApi = '/api/storefront/launchshopa/bootstrap?category=Absent&limit=1';
    const before = await client.get(publicApi);
    assert.equal(before.status, 200);
    assert.equal(before.body.data.sectionProducts.latest, undefined);
    const result = await owner.unsafePatch(base, { theme: saved.body.data.theme, expectedRevision: 0,
        expectedDraftUpdatedAt: saved.body.data.updatedAt });
    assert.equal(result.status, 200, result.body.error);
    const response = await client.get(publicApi);
    assert.equal(response.status, 200, JSON.stringify(response.body.error));
    const grids = response.body.data.sectionProducts;
    assert.equal(response.body.data.products.length, 0);
    const ids = products => products.map(item => item._id);
    assert.deepEqual(ids(grids.latest), [String(latest._id)]);
    assert.equal(grids.alsoLatest.length, 2);
    assert.deepEqual(ids(grids.best), [String(product._id), String(sale._id)]);
    assert.deepEqual(ids(grids.offers), [String(sale._id), String(product._id)]);
    assert.equal(grids.offers[1].finalPrice, 600);
    assert.deepEqual(ids(grids.favorites), [String(sale._id)]);
    assert.deepEqual(ids(grids.chosen), [String(product._id)]);
    assert.equal(grids.hidden, undefined);
    for (const [key, query] of [['latest', 'newest'], ['best', 'bestSellers'], ['offers', 'discounted'],
        ['favorites', 'collection&collectionId=' + collection._id]]) {
        const preview = await owner.get(base + '/section-products?type=' + query);
        assert.equal(preview.status, 200);
        assert.ok(preview.body.products.length <= 12);
        const products = preview.body.products.slice(0, grids[key].length);
        assert.deepEqual(products.map(item => item.previewCard), grids[key]);
        for (const detail of products) {
            assert.ok(detail.variants[0].attributes.length);
            assert.equal(detail.pricing.buyingPrice, undefined);
            assert.equal(detail.variants[0].pricing.costPrice, undefined);
        }
    }
    t.mock.timers.tick(30000);
    const expired = await client.get(publicApi);
    assert.deepEqual(ids(expired.body.data.sectionProducts.offers), [String(sale._id)]);
});

test('automatic collections require an active, owned collection and never expose cross-tenant products', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const owner = ctx.vendorAClient();
    const get = query => owner.get(base + '/section-products?type=' + query);
    assert.equal((await get('manual')).status, 400);
    assert.equal((await get('collection&collectionId=invalid')).status, 400);
    for (const shop of [shopA, shopB]) {
        const collection = await Collection.create({
            shop_id: shop._id, title: 'Unavailable', slug: 'unavailable', isActive: shop === shopB
        });
        await Product.updateOne({ _id: ctx.data.products.productA.product._id }, { $set: { collections: [collection._id] } });
        const response = await get('collection&collectionId=' + collection._id);
        assert.equal(response.status, 200);
        assert.deepEqual(response.body.products, []);
        const saved = await owner.unsafePut(base + '/draft', { basedOnRevision: 0, expectedDraftUpdatedAt: null,
            theme: { homepageSections: [row('other', 'collection', { collectionId: String(collection._id) })] } });
        assert.equal(saved.status, 400);
        assert.equal(saved.body.code, 'INVALID_PRODUCT_SOURCE');
    }
});
