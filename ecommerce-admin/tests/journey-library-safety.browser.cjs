'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext, createProduct, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { resolvePrebuiltTheme } = require('@scaleup/storefront-theme/prebuilt');

// During hydration a hidden copy of the server markup can coexist with the
// active list. Keep strict matching on the single visible, accessible status.
const waitForList = page => page.getByRole('status')
    .filter({ hasText: /^Loading saved list…$/, visible: true }).waitFor();

async function setup(t, kind, initial, settings) {
    const fixture = await browserFixture(t, { admin: false, storefront: true });
    const ctx = await createLaunchSafetyContext(fixture);
    const customer = ctx.customerAClient();
    const shop = ctx.data.shops.shopA;
    const theme = resolvePrebuiltTheme({ presetId: kind });
    theme.homepageSections = [];
    theme.studio = { [kind]: await settings(shop, ctx.data.products.productA) };
    await Shop.updateOne({ _id: shop._id }, { $set: { theme } });
    const url = '/api/storefront/launchshopa/library/' + kind;
    assert.equal((await customer.unsafePost(url, initial)).status, 200);
    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ viewport: { width: 1280, height: 960 } });
    const origin = fixture.storefrontOrigin;
    await context.addCookies([{ name: 'token', value: customer.jar.token, url: origin, httpOnly: true, sameSite: 'Lax' }]);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const button = name => page.getByRole('button', { name, exact: true });
    const stored = async () => (await customer.get(url)).body.data;
    return { customer, origin, page, button, stored, url };
}

test('Pitstop protects the existing garage during a slow or failed read, then merges the new selection', { timeout: 100000 }, async t => {
    const initial = { vehicleIds: ['first'], activeVehicleId: 'first' };
    const { page, button, origin, stored, url } = await setup(t, 'pitstop', initial, (_, { product }) => ({
        vehicles: [
            { id: 'first', make: 'CFMOTO', model: '300NK', year: '2025', trim: 'Standard' },
            { id: 'second', make: 'Fixture', model: 'R', year: '2024', trim: 'Sport' }
        ],
        records: [{ id: 'part', productId: String(product._id), number: 'TEST-118', assembly: 'Brakes',
            fits: ['first'], excludes: ['second'] }]
    }));
    const gate = Promise.withResolvers();
    let reads = 0, writes = 0;
    await page.route(origin + url, async route => {
        if (route.request().method() === 'POST') writes++;
        else if (++reads === 1) {
            await gate.promise;
            return route.fulfill({ status: 503, json: { error: 'temporary test outage' } });
        }
        return route.fallback();
    });
    const add = button('+ Fixture R 2024 Sport');
    try {
        await page.goto(origin);
        await waitForList(page);
        await page.locator('button.ps-chip').click();
        assert.ok(await add.isDisabled());
        assert.ok(await button('Browse all parts').isDisabled());
    } finally {
        gate.resolve();
    }
    await button('Reload saved list').waitFor();
    assert.ok(await add.isDisabled());
    assert.equal(writes, 0);
    assert.deepEqual(await stored(), initial);
    await button('Close').click();
    await button('Reload saved list').click();
    await button('CFMOTO 300NK 2025 Standard ▾').click();
    await add.click();
    await button('Fixture R 2024 Sport ▾').waitFor();
    assert.equal(writes, 1);
    assert.deepEqual(await stored(), { vehicleIds: ['first', 'second'], activeVehicleId: 'second' });
});

test('Pitstop waits for authentication and refuses a garage returned for a different session', { timeout: 100000 }, async t => {
    const initial = { vehicleIds: ['first'], activeVehicleId: 'first' };
    const { page, origin, button, url, stored } = await setup(t, 'pitstop', initial, (_, { product }) => ({
        vehicles: [
            { id: 'first', make: 'CFMOTO', model: '300NK', year: '2025', trim: 'Standard' },
            { id: 'second', make: 'Fixture', model: 'R', year: '2024', trim: 'Sport' }
        ],
        records: [{ id: 'part', productId: String(product._id), number: 'TEST-118', assembly: 'Brakes',
            fits: ['first'], excludes: ['second'] }]
    }));
    const auth = Promise.withResolvers();
    await page.route('**/api/auth/me*', async route => { await auth.promise; return route.fallback(); });
    await page.route(origin + url, route => route.fulfill({ json: {
        success: true, customerId: 'another-customer', data: { vehicleIds: ['second'], activeVehicleId: 'second' }
    } }));
    const add = button('+ Fixture R 2024 Sport');
    try {
        await page.goto(origin);
        await waitForList(page);
        await page.locator('button.ps-chip').click();
        assert.ok(await add.isDisabled());
    } finally {
        auth.resolve();
    }
    await button('Reload page').waitFor();
    assert.ok(await add.isDisabled());
    assert.equal(await button('Fixture R 2024 Sport ▾').count(), 0);
    assert.deepEqual(await stored(), initial);
});

test('Chapter waits for a confirmed list, never marks a failed save as saved, and reads again before retrying', { timeout: 100000 }, async t => {
    const initial = { bookIds: ['other'], bookmarks: { other: 1 } };
    const { customer, page, button, origin, stored, url } = await setup(t, 'chapter', initial, async (shop, first) => {
        const second = await createProduct({ shop, title: 'Second book', slug: 'second-book' });
        return { records: [first, second].map(({ product, variant }, i) => ({
            id: i ? 'other' : 'main', productId: String(product._id), author: 'Mina', position: i + 1,
            sample: 'The first page.\n---\nThe second page.',
            editions: [{ id: 'paper', variantId: String(variant._id), format: 'Paperback', edition: 'First' }]
        })) };
    });
    const gate = Promise.withResolvers();
    let writes = 0;
    await page.route(origin + url, async route => {
        if (route.request().method() === 'GET') await gate.promise;
        else if (++writes === 1) return route.fulfill({ status: 503, json: { error: 'test failure' } });
        return route.fallback();
    });
    const reader = page.getByRole('dialog', { name: 'Read sample' });
    try {
        await page.goto(origin);
        await waitForList(page);
        assert.ok(await button('+ Reading list').isDisabled());
        await button('Read sample ↗').click();
        await button('Next →').click();
        assert.ok(await button('Bookmark').isDisabled());
        assert.equal(writes, 0);
    } finally {
        gate.resolve();
    }
    await button('Bookmark').click();
    await reader.getByText(/Could not confirm your changes/).waitFor();
    assert.ok(await button('Bookmark').isDisabled());
    assert.equal(await button('Saved ✓').count(), 0);
    assert.deepEqual(await stored(), initial);

    // Another tab changed the list. The failed replacement must not be replayed.
    const newer = { bookIds: ['other', 'main'], bookmarks: { other: 0 } };
    assert.equal((await customer.unsafePost(url, newer)).status, 200);
    await reader.getByRole('button', { name: 'Reload saved list' }).click();
    await button('Bookmark').click();
    await button('Saved ✓').waitFor();
    assert.equal(writes, 2);
    assert.deepEqual(await stored(), { bookIds: newer.bookIds, bookmarks: { other: 0, main: 1 } });
});
