'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { base, button, setup, action, waitFor } = require('./helpers/builderWorkflow.cjs');

test('published and draft comparison uses read-only synchronized documents, custom pages and a phone switcher', { timeout: 180000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const live = await ctx.vendorAClient().unsafePatch(base, {
        theme: {
            hero: { bannerSlides: [{ id: 'hero1', title: 'Published offer', primaryCtaLink: '/' }] },
            homepageSections: Array.from({ length: 8 }, (_, index) => ({
                id: 'section-' + index, type: 'PromoBlock', title: 'Offer ' + index, sortOrder: index, settings: { text: 'Check our dates' }
            })),
            customPages: [{ id: 'our-story', slug: 'about', title: 'Our story', sections: [
                { id: 'about1', type: 'TextBlock', title: 'Workshop', settings: { text: 'Handmade with care' } }
            ] }]
        },
        expectedRevision: 0
    });
    assert.equal(live.status, 200);
    const { page, draft } = await setup(t, fixture, ctx, await openBrowser(fixture, ctx));
    const input = page.frameLocator('#builder-workspace-preview iframe').getByRole('textbox', { name: 'Edit main banner heading inline' }).first();
    await input.click();
    await input.press('Control+a');
    await page.keyboard.type('Draft weekend offer');
    const [saved] = await Promise.all([waitFor(page, 'PUT'), input.press('Enter')]);
    assert.equal(saved.status(), 200);
    const before = (await draft()).updatedAt.toISOString();
    const writes = [];
    page.on('request', request => {
        if (request.url().includes(base) && !['GET', 'OPTIONS'].includes(request.method())) writes.push(request.method());
    });
    await button(page, 'Compare').click();
    const modal = page.getByRole('dialog', { name: 'Compare storefronts' });
    const frame = label => modal.frameLocator('iframe[title="' + label + ' storefront preview"]');
    const left = frame('Published');
    const right = frame('Draft');
    await left.getByText('Published offer', { exact: true }).first().waitFor();
    await right.getByText('Draft weekend offer', { exact: true }).first().waitFor();
    assert.equal(await right.locator('[contenteditable]').count(), 0);
    assert.equal(await left.getByText('Draft weekend offer').count(), 0);
    await left.locator('body').evaluate(body => body.ownerDocument.defaultView.scrollTo(0, 450));
    await page.waitForFunction(() => document.querySelector('iframe[title="Draft storefront preview"]').contentWindow.scrollY > 100);
    await modal.getByLabel('Sync scrolling').uncheck();
    const top = await right.locator('body').evaluate(body => body.ownerDocument.defaultView.scrollY);
    await left.locator('body').evaluate(body => body.ownerDocument.defaultView.scrollTo(0, 0));
    await modal.getByLabel('Compare page').focus();
    assert.equal(await right.locator('body').evaluate(body => body.ownerDocument.defaultView.scrollY), top);
    await modal.getByLabel('Compare page').selectOption({ label: 'Our story' });
    for (const pane of [left, right]) await pane.getByText('Handmade with care').first().waitFor();
    await button(modal, 'Preview Phone').click();
    await modal.locator('[data-preview-device="mobile"]').first().waitFor();
    await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'hidden' });
    assert.ok(await button(page, 'Compare').evaluate(node => node === document.activeElement));

    await page.setViewportSize({ width: 320, height: 750 });
    await action(page, 'Compare');
    await button(modal, 'Draft').waitFor();
    assert.equal(await button(modal, 'Draft').getAttribute('aria-pressed'), 'true');
    await button(modal, 'Published').click();
    await left.getByText('Published offer').first().waitFor();
    assert.ok(await modal.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await button(modal, 'Close comparison').click();
    assert.deepEqual(writes, []);
    assert.equal((await draft()).updatedAt.toISOString(), before);
    assert.equal((await Shop.findById(ctx.data.shops.shopA._id)).themeRevision, 1);
});
