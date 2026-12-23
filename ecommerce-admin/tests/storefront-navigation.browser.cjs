'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, createProduct, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');

test('F12–15 real storefront navigation, complete search, reset and pagination', { timeout: 180000 }, async t => {
    const fixture = await browserFixture(t, { admin: false, storefront: true });
    const ctx = await createLaunchSafetyContext(fixture);
    const shop = ctx.data.shops.shopA;
    await Shop.updateOne({ _id: shop._id }, { $set: {
        'theme.header.variant': 'standard',
        'theme.navigation': [{ label: 'Shipping info', url: '/policies/shipping' }],
        'theme.footer.links': Array.from({ length: 7 }, (_, i) => ({ label: 'Support ' + (i + 1), url: '/track' })),
        'theme.homepageSections': [{ id: 'featured', type: 'FeaturedProducts', title: 'Staff picks', settings: { productIds: [String(ctx.data.products.productA.product._id)] }, isEnabled: true }],
    } });
    for (let i = 1; i <= 14; i++) {
        await createProduct({ shop, title: 'Canvas bag ' + i, slug: 'canvas-bag-' + i });
    }

    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const button = name => page.getByRole('button', { name, exact: true });
    const catalog = page.locator('#products');
    const input = catalog.getByRole('textbox', { name: 'Search catalog' });
    await page.goto(fixture.storefrontOrigin + '/');
    await input.waitFor();
    if (await button('Decline').isVisible()) await button('Decline').click();
    await page.locator('footer').getByRole('link', { name: 'Support 7' }).waitFor();
    for (const width of [390, 1023, 1024, 1180, 1279, 1280, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const narrow = width < 1024;
        if (narrow) await button('Open menu').click();
        const link = page.locator(narrow ? 'aside' : 'header').getByRole('link', { name: 'Shipping info' });
        await link.waitFor();
        assert.equal(await link.getAttribute('href'), '/policies/shipping');
        const box = await link.boundingBox();
        assert.ok(box.width > 40 && box.x >= 0 && box.x + box.width <= width, 'Reachable at ' + width);
        if (narrow) await button('Close menu').click();
    }

    await button('Search products').click();
    const dialog = page.getByRole('dialog', { name: 'Search products' });
    const search = dialog.getByRole('textbox', { name: 'Search products' });
    await search.fill('Shop A Product');
    await dialog.getByText('Shop A Product', { exact: true }).waitFor();
    await dialog.getByText('1 result', { exact: true }).waitFor();
    await search.fill('Canvas');
    await dialog.getByText('14 results').waitFor();
    assert.equal(await dialog.getByRole('link').count(), 12);
    await dialog.getByRole('button', { name: 'Next', exact: true }).click();
    await dialog.getByText('Page 2 of 2').waitFor();
    assert.equal(await dialog.getByRole('link').count(), 2);
    await page.route('**/api/storefront/*/products?*', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
    await search.fill('Missingfixtureitem');
    await dialog.getByRole('alert').waitFor();
    assert.equal(await dialog.getByText('No products found').count(), 0);
    await button('Retry search').click();
    await dialog.getByText('No products found').waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });

    await input.fill('Shop A Product');
    await catalog.getByText('Showing 1 product', { exact: true }).waitFor();
    await catalog.getByRole('button', { name: 'Clear all', exact: true }).click();
    assert.equal(await input.inputValue(), '');
    await catalog.getByText('Showing 9 of 15 products').waitFor();
    await button('Next product page').click();
    await catalog.getByText('Showing 6 of 15 products').waitFor();
    await page.waitForFunction(() => {
        const heading = document.querySelector('#products h2');
        const top = heading.getBoundingClientRect().top;
        return heading === document.activeElement && top >= 76 && top <= 180;
    });

    // A new revision must also work when the grid is hidden and the menu overflows.
    await Shop.updateOne({ _id: shop._id }, { $inc: { themeRevision: 1 }, $set: {
        'theme.allProducts.isEnabled': false,
        'theme.mobile.showBottomNavigation': true,
        'theme.navigation': [
            { label: 'Delivery and returns', url: '#', children: [
                { label: 'Delivery options', url: '/policies/shipping' },
                { label: 'Product grid', url: '/#products' },
            ] },
            ...Array.from({ length: 12 }, (_, i) => ({ label: 'Customer service link ' + (i + 1), url: '/track' })),
        ],
    } });
    await page.reload();
    await page.getByRole('heading', { name: 'Staff picks' }).waitFor();
    assert.equal(await catalog.count(), 0);
    assert.equal(await page.locator('a[href="#products"], a[href="/#products"], a[href="/products"]').count(), 0);
    const header = page.locator('header');
    for (const width of [390, 768, 1023, 1024, 1180, 1279, 1280, 1440, 1600]) {
        await page.setViewportSize({ width, height: 900 });
        if (width < 1024) {
            await button('Open menu').click();
            const menu = page.locator('aside');
            await menu.getByRole('link', { name: 'Delivery options' }).waitFor();
            await menu.getByRole('link', { name: 'Customer service link 12' }).click({ trial: true });
            await button('Close menu').click();
        } else {
            await header.getByRole('link', { name: 'Delivery and returns' }).focus();
            await header.getByRole('link', { name: 'Delivery options' }).waitFor();
            await button('Open more navigation links').focus();
            await header.getByRole('menuitem', { name: 'Customer service link 12' }).click({ trial: true });
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.deepEqual(errors, []);
});
