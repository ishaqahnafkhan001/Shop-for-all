'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Shop, setShopPlan } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Draft = require('../../ecommerce-backend/backend/models/StoreBuilderDraft');
const Revision = require('../../ecommerce-backend/backend/models/StoreBuilderRevision');

test('EA-17 builder rejects changed actors and recovers a draft across interrupted navigation', { timeout: 240000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const { shopA, shopB } = ctx.data.shops;
    await setShopPlan({ shopId: shopA._id, plan: ctx.data.plans.growth });
    const browser = await openBrowser(fixture, ctx);
    const api = ctx.baseUrl.replace('127.0.0.1', 'localhost') + '/api/store-builder/admin';
    const scope = { shop_id: { $in: [shopA._id, shopB._id] } };
    const live = () => Shop.find({ _id: scope.shop_id }).select('theme themeRevision').sort({ _id: 1 }).lean();
    const before = await live();
    const ownerTab = async () => {
        const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
        const activate = client => context.addCookies([{ name: 'token', value: client.jar.token,
            domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
        await activate(ctx.vendorAClient());
        const page = await context.newPage();
        page.on('dialog', dialog => dialog.accept());
        await page.goto(fixture.origin + '/dashboard/store-builder');
        await page.getByRole('button', { name: /^Fonts & text/ }).waitFor();
        const edit = async () => {
            await page.getByRole('button', { name: /^Fonts & text/ }).click();
            await page.getByRole('combobox', { name: /^Heading font/ }).selectOption({ label: 'Arial' });
        };
        return { context, page, edit, activate };
    };

    // The tab retains shop A's loaded document. Each first write acquires
    // current CSRF proof, so a stale cross-shop request reaches the tenant check.
    for (const [client, status] of [[ctx.vendorBClient(), 409], [ctx.staffAClient(), 403], [null, 401]]) {
        const { context, page, edit, activate } = await ownerTab();
        if (client) await activate(client);
        else await context.clearCookies();
        const [denied] = await Promise.all([page.waitForResponse(r =>
            r.request().method() === 'PUT' && r.url() === api + '/draft'), edit()]);
        assert.equal(denied.status(), status);
        if (status === 409) assert.equal((await denied.json()).code, 'TENANT_CHANGED');
        assert.equal(await Draft.countDocuments(scope), 0);
        await context.close();
    }

    const { page, edit } = await ownerTab();
    // Supply an unavailable upload response at the browser. No provider sees a request.
    await page.route(api + '/logo', route => route.fulfill({
        status: 503, json: { error: 'Logo upload unavailable' },
        headers: { 'Access-Control-Allow-Origin': fixture.origin, 'Access-Control-Allow-Credentials': 'true' }
    }));
    // The editor opens on the banner. Select the logo field explicitly.
    await page.getByRole('button', { name: 'Brand', exact: true }).click();
    await page.getByLabel('Upload storefront logo').setInputFiles({
        name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from('synthetic-media')
    });
    await page.getByText('Logo upload unavailable', { exact: true }).waitFor();
    assert.equal(await Draft.countDocuments(scope), 0);
    const committed = Promise.withResolvers();
    const release = Promise.withResolvers();
    await page.route(api + '/draft', async route => {
        if (route.request().method() !== 'PUT') return route.fallback();
        try {
            const response = await route.fetch({ maxRedirects: 0 });
            committed.resolve(response.status());
            await release.promise;
            await route.abort('failed').catch(() => {}); // navigation can cancel first
        } catch (error) {
            committed.reject(error);
        }
    }, { times: 1 });
    try {
        await edit();
        assert.equal(await committed.promise, 200);
        await page.reload();
    } finally {
        release.resolve();
    }
    await page.getByText('Unpublished draft found', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Restore draft', exact: true }).click();
    await page.getByRole('button', { name: /^Fonts & text/ }).click();
    assert.equal(await page.getByRole('combobox', { name: /^Heading font/ }).inputValue(), 'Arial');
    assert.equal(await Draft.countDocuments(scope), 1);
    assert.equal((await Draft.findOne({ shop_id: shopA._id })).theme.typography.headingFont, 'Arial');
    assert.equal(await Revision.countDocuments(scope), 0);
    assert.deepEqual(await live(), before);
});
