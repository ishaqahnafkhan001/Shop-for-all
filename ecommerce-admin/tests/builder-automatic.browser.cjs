'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, createProduct, Order, Product, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Collection = require('../../ecommerce-backend/backend/models/Collection');
const { base, button, setup, waitFor } = require('./helpers/builderWorkflow.cjs');

test('automatic product rows preview live public cards, retain picks and save a private collection selection', { timeout: 150000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const shop = ctx.data.shops.shopA;
    const product = ctx.data.products.productA.product;
    const collection = await Collection.create({ shop_id: shop._id, title: 'Favorites', slug: 'favorites' });
    const latest = (await createProduct({ shop, title: 'Fresh release', slug: 'fresh-release' })).product;
    await Product.updateOne({ _id: latest._id }, { $set: { collections: [collection._id] } });
    await Order.collection.updateOne({ _id: ctx.data.orders.orderA._id }, { $set: { status: 'Delivered' } });
    const source = { type: 'manual', productIds: [String(product._id)] };
    const published = await ctx.vendorAClient().unsafePatch(base, { expectedRevision: 0, theme: {
        homepageSections: [{ id: 'picks', title: 'Our picks', type: 'FeaturedProducts', settings: { source } }]
    } });
    assert.equal(published.status, 200, published.body.error);
    const browser = await openBrowser(fixture, ctx);
    const { page, draft } = await setup(t, fixture, ctx, browser);
    const panel = page.locator('#builder-workspace-preview');
    const frame = panel.frameLocator('iframe');
    const grid = frame.locator('#section-picks');
    const selection = page.getByRole('combobox', { name: 'Product source', exact: true });
    await page.locator('[data-builder-row]').getByText('Our picks', { exact: true }).click();
    await selection.selectOption('newest');
    await page.getByRole('combobox', { name: 'Maximum products' }).selectOption('1');
    await grid.getByText('Fresh release', { exact: true }).first().waitFor();
    assert.doesNotMatch(await grid.innerText(), /Shop A Product/);
    await selection.selectOption('bestSellers');
    await grid.getByText('Shop A Product', { exact: true }).first().waitFor();
    await selection.selectOption('discounted');
    await frame.getByText(/Hidden until products match/).waitFor();
    assert.equal(await grid.count(), 0);
    await selection.selectOption('manual');
    await page.getByText('1 selected', { exact: true }).first().waitFor();
    const [saved] = await Promise.all([waitFor(page, 'PUT'), selection.selectOption('collection')]);
    assert.equal(saved.status(), 200);
    const stored = (await draft()).theme.homepageSections[0].settings.source;
    assert.equal(stored.collectionId, String(collection._id));
    assert.deepEqual(stored.productIds, [String(product._id)]);
    assert.equal(stored.type, 'collection');
    await button(panel, 'Try as shopper').click();
    await grid.getByRole('link', { name: 'View Fresh release' }).click();
    await button(frame, 'Add to Cart').waitFor();
    const live = await Shop.findById(shop._id).select('theme themeRevision').lean();
    assert.equal(live.themeRevision, 1);
    assert.equal(live.theme.homepageSections[0].settings.source.type, 'manual');
});
