'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { button, setup, waitFor } = require('./helpers/builderWorkflow.cjs');

test('Banner essentials, appearance, product and policy destinations save privately and restore trigger focus', { timeout: 150000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const before = await Shop.findById(ctx.data.shops.shopA._id).select('theme themeRevision').lean();
    const browser = await openBrowser(fixture, ctx);
    const { page, draft } = await setup(t, fixture, ctx, browser);
    await page.getByRole('button', { name: /^(Hero|Main banner)/i }).first().click();
    const field = path => page.locator('[data-field-path="' + path + '"]');
    const headline = field('hero.bannerSlides.0.title');
    await headline.waitFor();
    assert.equal(await field('hero.variant').isVisible(), false);
    assert.equal(await field('hero.bannerSlides.0.secondaryCtaText').isVisible(), false);
    await page.locator('summary').filter({ hasText: /^Appearance/ }).first().click();
    assert.equal(await field('hero.variant').isVisible(), true);
    await headline.fill('See our new arrivals');

    const picker = page.getByRole('dialog', { name: 'Choose destination' });
    const trigger = button(page, 'Primary button link');
    await trigger.click();
    await button(picker, 'Custom URL').click();
    await picker.getByRole('textbox', { name: /^Custom URL/ }).fill('unknown destination');
    assert.ok(await button(picker, 'Use this link').isDisabled());
    await page.keyboard.press('Escape');
    await picker.waitFor({ state: 'hidden' });
    assert.ok(await trigger.evaluate(element => document.activeElement === element));

    await trigger.click();
    await button(picker, 'Categories').click();
    await button(picker, 'Shop A Category').waitFor();
    await button(picker, 'Products').click();
    await picker.getByRole('searchbox', { name: 'Search products' }).fill('Shop A Product');
    const item = button(picker, 'Shop A Product');
    await item.waitFor();
    const [productResponse] = await Promise.all([waitFor(page, 'PUT'), item.click()]);
    assert.equal(productResponse.status(), 200);
    await picker.waitFor({ state: 'hidden' });
    const product = ctx.data.products.productA.product;
    const first = await draft();
    assert.equal(first.theme.hero.bannerSlides[0].title, 'See our new arrivals');
    assert.equal(first.theme.hero.bannerSlides[0].primaryCtaLink, '/products/' + (product.slug || product._id));

    await page.locator('summary').filter({ hasText: /^Advanced settings/ }).first().click();
    await button(page, 'Secondary button link').click();
    await button(picker, 'Policies').click();
    const [policyResponse] = await Promise.all([waitFor(page, 'PUT'), button(picker, 'Refund policy').click()]);
    assert.equal(policyResponse.status(), 200);
    assert.equal((await draft()).theme.hero.bannerSlides[0].secondaryCtaLink, '/policies/refund');
    assert.deepEqual(await Shop.findById(ctx.data.shops.shopA._id).select('theme themeRevision').lean(), before);
});
