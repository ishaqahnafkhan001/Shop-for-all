'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createLaunchSafetyContext, createProduct, setShopPlan, Product, Shop } = require('../helpers/launchSafetyHarness');
const ScheduledSale = require('../../models/ScheduledSale');

test('PITSTOP facets span the full visible catalog, before pagination and after search, stock and sale prices', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const client = ctx.client();
    const ids = [];
    for (let i = 0; i < 16; i++) {
        const { product } = await createProduct({
            shop, title: 'Part ' + String(i).padStart(2, '0'), slug: 'launch-' + i,
            category: i < 10 ? 'Motor' : 'Other', sellingPrice: 600 + 50 * i, stock: i === 4 ? 0 : 20
        });
        ids.push(String(product._id));
    }
    await Product.updateOne({ _id: ctx.data.products.productA.product._id }, { $set: { isActive: false } });
    await Product.updateOne({ _id: ids[15] },
        { $set: { 'variants.0.sku': 'AUX.347' } });
    const records = ids.slice(0, 12).map((productId, i) => ({
        productId, id: 'part' + i, assembly: i % 2 ? 'Body' : 'Brakes', number: 'AX-' + (700 + i),
        fits: i < 6 ? ['nk'] : [], excludes: i < 6 ? ['prev'] : i < 8 ? ['nk'] : [], universal: i >= 8 && i < 10
    }));
    for (const [id, { product }] of Object.entries(ctx.data.products)) {
        records.push({ ...records[0], id, productId: String(product._id), assembly: 'Hidden' });
    }
    await Shop.updateOne({ _id: shop._id }, { $set: {
        'theme.presentationVariant': 'pitstop',
        'theme.studio.pitstop': { records, vehicles: [
            { id: 'nk', model: '300NK', year: '2024' }, { id: 'prev', model: '300NK', year: '2023' }
        ] }
    } });
    const list = async (params = {}, both = false) => {
        const qs = new URLSearchParams({ pitstop: '1', vehicleId: 'nk', limit: 3, sort: 'nameAsc', ...params });
        const base = '/api/storefront/launchshopa/';
        const res = await client.get(base + 'products?' + qs);
        assert.equal(res.status, 200, res.body.error);
        const { data, pagination } = res.body;
        if (both) {
            const bootstrap = await client.get(base + 'bootstrap?' + qs);
            assert.equal(bootstrap.status, 200);
            assert.deepEqual(bootstrap.body.data.pagination, pagination);
            assert.deepEqual(bootstrap.body.data.products, data);
        }
        return { ids: data.map(p => p._id), ...pagination, ...pagination.pitstop };
    };
    const first = await list({}, true);
    assert.equal(first.totalItems, 16);
    assert.equal(first.totalPages, 6);
    assert.deepEqual(first.counts, { confirmed: 6, incompatible: 2, universal: 2, unverified: 6 });
    assert.deepEqual(first.assemblies.map(a => a.name).sort(), ['Body', 'Brakes']);
    const second = await list({ fit: 'confirmed', page: 2 }, true);
    assert.deepEqual(second.ids, ids.slice(3, 6));
    assert.equal(second.totalPages, 2);
    assert.equal(second.hasNextPage, false);
    assert.deepEqual(second.counts, first.counts);
    assert.equal(second.assemblies.find(a => a.name === 'Body').count, 3);
    const brakes = await list({ assembly: 'Brakes', fit: 'incompatible' }, true);
    assert.deepEqual(brakes.ids, [ids[6]]);
    assert.equal(brakes.all, 6);
    assert.deepEqual(brakes.counts, { confirmed: 3, incompatible: 1, universal: 1, unverified: 1 });
    assert.deepEqual((await list({ fit: 'unverified', page: 2 })).ids, ids.slice(13));
    assert.deepEqual((await list({ fit: 'universal', assembly: 'Body' })).ids, [ids[9]]);
    assert.deepEqual((await list({ vehicleId: 'prev', fit: 'incompatible', page: 2 }, true)).ids, ids.slice(3, 6));
    assert.equal((await list({ vehicleId: 'not-owned', fit: 'confirmed' })).totalItems, 0);
    assert.equal((await list({ assembly: 'Hidden' })).totalItems, 0);
    assert.deepEqual((await list({ search: 'AX708' }, true)).ids, [ids[8]]);
    assert.deepEqual((await list({ search: 'aux.347', fit: 'unverified' }, true)).ids, [ids[15]]);
    assert.equal((await list({ search: 'Part', stock: 'in', category: 'Motor' })).all, 9);
    assert.equal((await list({ assembly: 'Brakes', stock: 'in' })).counts.confirmed, 2);
    assert.equal((await list({ sort: 'priceDesc', minPrice: '800', fit: 'unverified' })).ids[0], ids[15]);
    const now = Date.now();
    await ScheduledSale.create({
        shop_id: shop._id, name: 'Fixture part', scope: 'selected_products', productIds: [ids[9]],
        discountType: 'percentage', discountValue: 50, startsAt: new Date(now - 60000), endsAt: new Date(now + 60000), status: 'active'
    });
    const sale = await list({ sort: 'priceAsc', maxPrice: '550', fit: 'universal' }, true);
    assert.deepEqual(sale.ids, [ids[9]]);
    assert.equal(sale.all, 1);
    assert.equal(sale.counts.universal, 1);
    await Shop.updateOne({ _id: shop._id }, { $set: { 'theme.presentationVariant': 'chapter' } });
    assert.equal((await list({ fit: 'universal' })).pitstop, undefined);
    await Shop.updateOne({ _id: shop._id }, { $set: { 'theme.presentationVariant': 'pitstop' } });
    await setShopPlan({ shopId: shop._id, plan: ctx.data.plans.starter });
    const restricted = await list({ fit: 'universal', search: 'AX708' }, true);
    assert.equal(restricted.pitstop, undefined);
    assert.equal(restricted.totalItems, 0);
});
