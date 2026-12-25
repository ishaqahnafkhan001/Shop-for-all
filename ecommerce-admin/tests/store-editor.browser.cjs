'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, setShopPlan, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Draft = require('../../ecommerce-backend/backend/models/StoreBuilderDraft');
const Revision = require('../../ecommerce-backend/backend/models/StoreBuilderRevision');

test('Starter Store Builder autosaves typography privately and publishes one revision without adding sections', { timeout: 120000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const { shopA, shopB } = ctx.data.shops;
    await setShopPlan({ shopId: shopA._id, plan: ctx.data.plans.starter });
    const live = id => Shop.findById(id).select('theme themeRevision').lean();
    const before = await live(shopA._id);
    const other = await live(shopB._id);
    const owner = { shop_id: shopA._id };
    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.addCookies([{
        name: 'token', value: ctx.vendorAClient().jar.token,
        domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax'
    }]);
    const page = await context.newPage();
    let pageErrors = 0;
    page.on('pageerror', () => { pageErrors++; });
    const waitForApi = (method, pathname) => page.waitForResponse(response =>
        response.request().method() === method && new URL(response.url()).pathname === pathname);
    const heading = page.getByRole('combobox', { name: /^Heading font/ });
    const selectTypography = () => page.getByRole('button', { name: /^Fonts & text/ }).click();
    await page.goto(fixture.origin + '/dashboard/store-builder');
    await selectTypography();
    assert.equal(await heading.inputValue(), 'Inter');
    const [saved] = await Promise.all([
        waitForApi('PUT', '/api/store-builder/admin/draft'),
        heading.selectOption({ label: 'Arial' })
    ]);
    assert.equal(saved.status(), 200, 'Typography autosave should be allowed on Starter.');
    const draft = await Draft.findOne(owner).lean();
    assert.equal(draft.theme.typography.headingFont, 'Arial');
    assert.deepEqual(draft.theme.homepageSections, []);
    assert.deepEqual(await live(shopA._id), before);

    await page.getByRole('button', { name: 'Close settings panel' }).click();
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await page.getByRole('heading', { name: 'Publish storefront changes?' }).waitFor();
    const [published] = await Promise.all([
        waitForApi('PATCH', '/api/store-builder/admin'),
        page.getByRole('button', { name: 'Publish to live store' }).click()
    ]);
    assert.equal(published.status(), 200, 'Starter typography publish should succeed.');
    const persisted = await live(shopA._id);
    assert.equal(persisted.themeRevision, 1);
    assert.equal(persisted.theme.typography.headingFont, 'Arial');
    assert.deepEqual(persisted.theme.homepageSections, []);
    assert.equal(persisted.theme.hero.title, before.theme.hero.title);
    assert.equal(await Revision.countDocuments(owner), 1);
    assert.equal(await Draft.countDocuments(owner), 0);
    assert.deepEqual(await live(shopB._id), other);
    await page.getByRole('heading', { name: 'Publish storefront changes?' }).waitFor({ state: 'hidden' });
    await page.reload();
    await selectTypography();
    assert.equal(await heading.inputValue(), 'Arial');
    assert.equal(pageErrors, 0);
});
