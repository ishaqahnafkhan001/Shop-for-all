'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { base, button, waitFor } = require('./helpers/builderWorkflow.cjs');

test('Hidden branding stays private, publish feedback is visible and banner taps select the visible slide', { timeout: 180000 }, async t => {
    const fixture = await browserFixture(t, { storefront: true });
    const ctx = await createLaunchSafetyContext(fixture);
    const shopId = ctx.data.shops.shopA._id;
    await Shop.updateOne({ _id: shopId }, { $set: { 'theme.hero': {}, branding: {
        version: 1, source: 'explicit', heroTitle: 'Hidden banner', heroHidden: true,
        heroCtaType: 'CUSTOM_URL', heroCtaLabel: 'Read policies', heroCtaUrl: '/policies'
    } } });
    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });
    await context.addCookies([{ name: 'token', value: ctx.vendorAClient().jar.token,
        domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(fixture.origin + '/dashboard/store-builder');
    await button(page, 'More Store Builder actions').waitFor({ timeout: 60000 });
    page.setDefaultTimeout(15000);
    const sheet = page.locator('#builder-workspace-edit');
    const frame = page.frameLocator('#builder-workspace-preview iframe');
    const hero = frame.locator('[data-builder-section="hero"]');
    const mainBanner = async () => {
        await button(page, 'Store').tap();
        await page.locator('#builder-workspace-structure').getByRole('button', { name: /^Main banner/ }).first().tap();
    };
    const headline = index => sheet.locator('[data-field-path="hero.bannerSlides.' + index + '.title"]');
    await mainBanner();
    await headline(0).fill('x'.repeat(153));
    assert.equal((await headline(0).inputValue()).length, 140);
    const subtitle = sheet.locator('[data-field-path="hero.bannerSlides.0.subtitle"]');
    await subtitle.fill('y'.repeat(300));
    assert.equal((await subtitle.inputValue()).length, 280);
    await subtitle.fill('');
    await headline(0).fill('Draft announcement');
    await button(sheet, 'Done').tap();
    await page.getByText('Draft saved', { exact: true }).waitFor();
    assert.equal(await hero.count(), 0);
    const modal = page.getByRole('dialog', { name: 'Publish storefront changes?' });
    await page.setViewportSize({ width: 568, height: 320 });
    await button(page, 'Publish').tap();
    await modal.waitFor();
    assert.equal(await modal.evaluate(d => d.scrollTop), 0);
    await page.route('**' + base, route => route.request().method() === 'PATCH'
        ? route.fulfill({ status: 422, json: { error: 'Check the banner image.' } }) : route.fallback());
    const publish = button(modal, 'Publish to live store');
    await publish.tap();
    const alert = modal.getByRole('alert');
    assert.equal(await alert.innerText(), 'Check the banner image.');
    assert.ok(await alert.evaluate(el => {
        const box = el.getBoundingClientRect(), visible = el.closest('dialog').getBoundingClientRect();
        return box.top >= visible.top - 1 && box.bottom <= visible.bottom + 1;
    }));
    await page.unroute('**' + base);
    const [response] = await Promise.all([waitFor(page, 'PATCH', base), publish.tap()]);
    assert.equal(response.status(), 200);
    await modal.waitFor({ state: 'hidden' });
    assert.equal((await Shop.findById(shopId)).theme.hero.hidden, true);
    const visitor = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const store = await visitor.newPage();
    await store.goto(fixture.storefrontOrigin);
    await store.getByText('Shop A Product', { exact: true }).first().waitFor();
    assert.equal(await store.getByText('Draft announcement', { exact: true }).count(), 0);
    await visitor.close();

    await page.setViewportSize({ width: 360, height: 640 });
    await mainBanner();
    await button(sheet, 'More').tap();
    assert.ok(await button(sheet, 'Delete slide').isDisabled(), 'The last slide must not become a replacement offer');
    await sheet.getByText('Show main banner', { exact: true }).tap();
    await button(sheet, 'Add slide').tap();
    await headline(1).fill('Second promotion');
    await hero.getByText('Second promotion', { exact: true }).waitFor();
    // Stay on the new slide for longer than a public carousel interval.
    await page.waitForTimeout(5250);
    assert.ok(await hero.getByText('Second promotion', { exact: true }).isVisible());
    await button(sheet, 'Done').tap();
    const dot = button(frame, 'Show banner slide 2');
    await dot.waitFor();
    const bounds = await dot.boundingBox();
    assert.ok(bounds.width >= 43 && bounds.height >= 43);
    await dot.tap();
    await hero.getByText('Second promotion', { exact: true }).waitFor();
    assert.ok(await sheet.isHidden());
    await hero.tap({ position: { x: 28, y: 12 } });
    assert.equal(await headline(1).inputValue(), 'Second promotion');
    await sheet.getByRole('tab', { name: /^Slide 1/ }).tap();
    await hero.getByText('Draft announcement', { exact: true }).waitFor();
    await button(sheet, 'More').tap();
    await sheet.getByText('Show this slide', { exact: true }).tap();
    await button(sheet, 'Done').tap();
    await hero.getByText('Second promotion', { exact: true }).waitFor();
    await hero.tap({ position: { x: 28, y: 12 } });
    assert.equal(await headline(1).inputValue(), 'Second promotion');
    await button(sheet, 'More').tap();
    await button(sheet, 'Move slide up').tap();
    await sheet.getByRole('tab', { name: 'Slide 1 · Second promotion', selected: true }).waitFor();
    await button(sheet, 'Delete slide').tap();
    assert.ok(await button(sheet, 'Delete slide').isDisabled());
    await button(sheet, 'Text').tap();
    assert.equal(await headline(0).inputValue(), 'Draft announcement');
    assert.deepEqual(errors, []);
    await context.close();
});

