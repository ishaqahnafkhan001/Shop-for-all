'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, setShopPlan, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Draft = require('../../ecommerce-backend/backend/models/StoreBuilderDraft');
const Revision = require('../../ecommerce-backend/backend/models/StoreBuilderRevision');

test('Beginner direct editor navigation and reload keep the Store Builder locked with no saved changes', { timeout: 120000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const shopId = ctx.data.shops.shopA._id;
    await setShopPlan({ shopId, plan: ctx.data.plans.beginner });
    const live = () => Shop.findById(shopId).select('theme themeRevision').lean();
    const before = await live();
    const owner = ctx.vendorAClient();
    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addCookies([{ name: 'token', value: owner.jar.token,
        domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
    const page = await context.newPage();
    const editorRequests = [];
    page.on('request', request => {
        if (new URL(request.url()).pathname.startsWith('/api/store-builder/admin')) editorRequests.push(request.method());
    });
    const locked = page.getByRole('heading', { name: 'Customize your store is not available', exact: true });
    await page.goto(fixture.origin + '/dashboard/store-builder');
    await locked.waitFor();
    assert.equal(await page.locator('[data-store-builder-editor]').count(), 0);
    await page.reload();
    await locked.waitFor();
    assert.equal(await page.getByRole('link', { name: 'View settings', exact: true }).getAttribute('href'), '/dashboard/settings');
    assert.deepEqual(editorRequests, []);

    const denied = await owner.get('/api/store-builder/admin/bootstrap');
    assert.equal(denied.status, 403);
    assert.equal(denied.body.code, 'FEATURE_NOT_INCLUDED');
    assert.equal(denied.body.feature, 'storeBuilder');
    assert.equal(denied.body.currentPlan, 'beginner');
    assert.equal(await Draft.countDocuments({ shop_id: shopId }), 0);
    assert.equal(await Revision.countDocuments({ shop_id: shopId }), 0);
    assert.deepEqual(await live(), before);
});
