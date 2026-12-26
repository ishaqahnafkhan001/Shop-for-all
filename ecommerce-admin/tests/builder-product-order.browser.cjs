'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, createProduct, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { base, button, setup, waitFor } = require('./helpers/builderWorkflow.cjs');

test('phone product ordering updates the manual selection and the preview without changing the live store', { timeout: 150000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const shop = ctx.data.shops.shopA;
    const first = ctx.data.products.productA.product;
    const second = (await createProduct({ shop, title: 'Spring tote', slug: 'spring-tote' })).product;
    const productIds = [String(first._id), String(second._id)];
    const source = { type: 'manual', productIds };
    const published = await ctx.vendorAClient().unsafePatch(base, { expectedRevision: 0, theme: {
        homepageSections: [{ id: 'picks', title: 'Our picks', type: 'FeaturedProducts', settings: { source } }]
    } });
    assert.equal(published.status, 200);
    const { page, draft } = await setup(t, fixture, ctx, await openBrowser(fixture, ctx));
    page.setDefaultTimeout(15000);
    await page.setViewportSize({ width: 320, height: 740 });
    await button(page, 'Store').click();
    await page.locator('[data-builder-row]').getByText('Our picks', { exact: true }).click();
    const picks = page.getByRole('list', { name: 'Featured product order' });
    await picks.getByText('Spring tote').waitFor();
    assert.ok(await picks.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    const [response] = await Promise.all([waitFor(page, 'PUT'), button(picks, 'Move Spring tote up').click()]);
    assert.equal(response.status(), 200);
    assert.match(await picks.getByRole('listitem').first().innerText(), /Spring tote/);
    const saved = (await draft()).theme.homepageSections[0].settings;
    assert.deepEqual(saved.source.productIds, [...productIds].reverse());
    assert.deepEqual(saved.productIds, saved.source.productIds);
    await button(page, 'Done').click();
    const preview = page.frameLocator('#builder-workspace-preview iframe').locator('#section-picks');
    await preview.getByText('Spring tote', { exact: true }).first().waitFor();
    const titles = await preview.innerText();
    assert.ok(titles.includes(first.title) && titles.indexOf('Spring tote') < titles.indexOf(first.title));
    const live = await Shop.findById(shop._id).lean();
    assert.equal(live.themeRevision, 1);
    assert.deepEqual(live.theme.homepageSections[0].settings.source.productIds, productIds);
});
