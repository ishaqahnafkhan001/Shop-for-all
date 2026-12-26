'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { action, base, button, setup, waitFor } = require('./helpers/builderWorkflow.cjs');

test('F06 F18 historical preview is private, the dialog discloses restored offers, and cache warnings remain visible', { timeout: 150000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const owner = ctx.vendorAClient();
    const publish = (expectedRevision, enabled, alias, discount) => owner.unsafePatch(base, {
        theme: { homepageSections: [{ id: 'sale', type: 'PromoBlock', isEnabled: enabled, title: 'Weekend offer',
            settings: { title: 'Weekend offer' } }] },
        expectedRevision, searchAliases: [alias], storewideDiscount: discount
    });
    assert.equal((await publish(0, true, 'Earlier Shop', 35)).status, 200);
    assert.equal((await publish(1, false, 'Current Shop', 5)).status, 200);
    const live = () => Shop.findById(ctx.data.shops.shopA._id).select('themeRevision storewideDiscount searchAliases').lean();
    const before = await live();
    const browser = await openBrowser(fixture, ctx);
    const { page, api } = await setup(t, fixture, ctx, browser);
    await action(page, 'Version history');
    const first = page.getByRole('listitem').filter({ hasText: 'Revision 1' });
    await first.getByRole('button', { name: 'Preview' }).click();
    await page.getByText('Revision 1 loaded as an unpublished draft.').waitFor();
    assert.deepEqual(await live(), before);
    await button(page, 'Publish').click();
    const dialog = page.getByRole('dialog', { name: 'Publish storefront changes?' });
    const summary = await dialog.innerText();
    assert.match(summary, /5% to 35%/);
    assert.match(summary, /Current Shop.* to .*Earlier Shop/);
    assert.match(summary, /Weekend offer.*from hidden to desktop and mobile/);

    // Keep the real persistence path. Only simulate the post-commit cache warning.
    await page.route(api, async route => {
        if (route.request().method() !== 'PATCH') return route.fallback();
        const response = await route.fetch({ maxRedirects: 0 });
        const json = await response.json();
        assert.equal(response.status(), 200);
        json.data.warnings = ['CACHE_INVALIDATION_PENDING'];
        await route.fulfill({ response, json });
    });
    await Promise.all([waitFor(page, 'PATCH', base), button(page, 'Publish to live store').click()]);
    await page.getByText('Published with warnings').waitFor();
    await page.getByText(/Some shoppers may still see the previous version/).waitFor();
    const after = await live();
    assert.equal(after.themeRevision, 3);
    assert.equal(after.storewideDiscount, 35);
    assert.deepEqual(after.searchAliases, ['Earlier Shop']);
    await button(page, 'Dismiss warnings').click();
    assert.equal(await page.getByText('Published with warnings').count(), 0);
});
