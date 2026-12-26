'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const ScheduledSale = require('../../models/ScheduledSale');
const { createLaunchSafetyContext, createProduct } = require('../helpers/launchSafetyHarness');

test('F16 initial, filtered and refreshed catalog pages agree at both sale boundaries', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops;
    const { product } = ctx.data.products.productA;
    const client = ctx.client();
    // The oldest item (1,200 BDT) is outside the first page at its regular price.
    for (let i = 1; i <= 10; i++) {
        await createProduct({ shop: shopA, title: 'Ordinary ' + i, slug: 'ordinary-' + i, sellingPrice: 700 + i, stock: i === 3 ? 0 : 20 });
    }
    const now = Date.now();
    t.mock.timers.enable({ apis: ['Date'], now });
    const startsAt = new Date(now + 10000), endsAt = new Date(now + 20000);
    await ScheduledSale.create({
        shop_id: shopA._id, name: 'Half price', scope: 'selected_products', productIds: [product._id],
        discountType: 'percentage', discountValue: 50, startsAt, endsAt, status: 'scheduled'
    });
    const compare = async query => {
        const api = '/api/storefront/launchshopa/';
        const initial = await client.get(api + 'bootstrap?' + query);
        const updated = await client.get(api + 'products?' + query);
        assert.equal(initial.status, 200);
        assert.equal(updated.status, 200);
        const data = initial.body.data;
        assert.deepEqual(data.pagination, updated.body.pagination);
        assert.deepEqual(data.products, updated.body.data);
        return data;
    };
    const query = 'maxPrice=800&sort=priceAsc';
    const before = await compare(query);
    assert.equal(before.pagination.totalItems, 10);
    assert.equal(before.nextSaleAt, startsAt.toISOString());
    assert.equal(before.products[0].finalPrice, 701);
    t.mock.timers.tick(10000);
    const during = await compare(query);
    assert.equal(during.pagination.totalItems, 11);
    assert.equal(during.products[0]._id, String(product._id));
    assert.equal(during.products[0].finalPrice, 600);
    assert.equal(during.nextSaleAt, endsAt.toISOString());
    const pageTwo = await compare(query + '&page=2');
    assert.deepEqual(pageTwo.products.map(item => item.finalPrice), [709, 710]);
    assert.equal((await compare('sort=price_desc&minPrice=650')).pagination.totalItems, 10);
    assert.equal((await compare('sale=true')).pagination.totalItems, 1);
    assert.deepEqual((await compare(query + '&stock=out')).products.map(item => item.finalPrice), [703]);
    assert.equal((await compare(query + '&stock=in')).pagination.totalItems, 10);
    t.mock.timers.tick(10000);
    const after = await compare(query);
    assert.deepEqual(after.products, before.products);
    assert.equal(after.pagination.totalItems, 10);
    assert.equal(after.nextSaleAt, null);
});
