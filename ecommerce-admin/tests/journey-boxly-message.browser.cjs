'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext, createProduct } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { resolvePrebuiltTheme } = require('@scaleup/storefront-theme/prebuilt');

test('Boxly removes unsupported notes after changing sizes and restoring an old gift draft', { timeout: 100000 }, async t => {
    const fixture = await browserFixture(t, { admin: false, storefront: true });
    const ctx = await createLaunchSafetyContext(fixture);
    const shop = ctx.data.shops.shopA;
    const theme = resolvePrebuiltTheme({ presetId: 'boxly' });
    const gift = await createProduct({ shop, title: 'Candle', slug: 'candle' });
    const second = await createProduct({ shop, title: 'Small box', slug: 'small-box' });
    const box = (id, item, messageLimit) => ({
        id, name: id, productId: String(item.product._id), variantId: String(item.variant._id), capacity: 3, messageLimit,
        items: [{ id: 'candle', productId: String(gift.product._id), limit: 2, units: 1 }], wraps: [], cards: []
    });
    theme.homepageSections = [];
    theme.studio = { boxly: { records: [box('large', ctx.data.products.productA, 80), box('small', second, 0)], windows: [] } };
    const published = await ctx.vendorAClient().unsafePatch('/api/store-builder/admin', { theme, expectedRevision: 0 });
    assert.equal(published.status, 200, published.body.error);
    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ viewport: { width: 1280, height: 960 } });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(fixture.storefrontOrigin);
    const tab = n => page.locator('nav[aria-label="Build a box"] button').nth(n - 1).click();
    const add = page.getByRole('button', { name: /^Add box/ });
    const review = page.locator('.bx-tools blockquote');
    await page.getByLabel('Box size').selectOption('large');
    await tab(4);
    await page.locator('.bx-tools textarea').fill('Happy birthday');
    await tab(1);
    await page.getByLabel('Box size').selectOption('small');
    await tab(2);
    await page.getByRole('button', { name: 'Add Candle', exact: true }).click();
    await tab(4);
    await page.getByText('Messages are unavailable for this box.').waitFor();
    await tab(5);
    assert.equal(await review.textContent(), '');
    assert.ok(await add.isEnabled());

    const draftKey = 'scaleup:launchshopa:gift-draft';
    await page.waitForFunction(key => JSON.parse(sessionStorage.getItem(key))?.step === 4, draftKey);
    await page.evaluate(key => {
        const draft = JSON.parse(sessionStorage.getItem(key));
        sessionStorage.setItem(key, JSON.stringify({ ...draft, message: 'Old note' }));
    }, draftKey);
    await page.reload();
    await page.waitForFunction(key => JSON.parse(sessionStorage.getItem(key))?.message === '', draftKey);
    assert.equal(await review.textContent(), '');
    await add.click();
    await page.locator('.journey-saved').waitFor();
    const lines = await page.evaluate(() => JSON.parse(localStorage.getItem('shopforall_cart_launchshopa')));
    assert.equal(lines.find(line => line.selection.role === 'box').selection.message, '');
    assert.equal(lines.find(line => line.selection.role === 'gift')._id, String(gift.product._id));
});
