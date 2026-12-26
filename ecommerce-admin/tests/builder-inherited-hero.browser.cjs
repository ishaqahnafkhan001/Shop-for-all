'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Asset = require('../../ecommerce-backend/backend/models/StoreBuilderAsset');
const { button, setup, waitFor } = require('./helpers/builderWorkflow.cjs');

test('an inherited banner survives selective assistant edits and an expired balance refreshes on open', { timeout: 150000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const shop_id = ctx.data.shops.shopA._id;
    const image = await Asset.create({ shop_id, url: 'https://cdn.example.com/coat.jpg', publicId: 'coat', status: 'active' });
    await Shop.updateOne({ _id: shop_id }, { $set: { 'theme.hero': {}, branding: {
        version: 1, source: 'explicit', heroTitle: 'Winter collection', heroSubtitle: 'Our winter styles',
        heroImageAssetId: image._id, heroCtaType: 'CUSTOM_URL', heroCtaLabel: 'Read policies', heroCtaUrl: '/policies'
    } } });
    const browser = await openBrowser(fixture, ctx);
    let opening = true, refreshed = 0;
    const { page, draft } = await setup(t, fixture, ctx, {
        async newContext(options) {
            const context = await browser.newContext(options);
            await context.route('**/api/auth/me', async route => {
                if (!opening) {
                    refreshed++;
                    return route.fallback();
                }
                const response = await route.fetch();
                const json = await response.json();
                json.user.planAccess.usage.ai = { available: 0, resetsAt: new Date(Date.now() - 1000).toISOString() };
                await route.fulfill({ response, json });
            });
            return context;
        }
    });
    const frame = page.frameLocator('#builder-workspace-preview iframe');
    const hero = frame.locator('[data-hero-composition]').first();
    await hero.getByText('Winter collection', { exact: true }).waitFor();
    assert.equal(await draft(), null);
    await page.getByRole('button', { name: /^Main banner/i }).first().click();
    assert.equal(await page.locator('[data-field-path="hero.bannerSlides.0.title"]').inputValue(), 'Winter collection');
    await button(page, 'Close settings panel').click();
    opening = false;
    await button(page, 'AI assistant').click();
    const dialog = page.getByRole('dialog', { name: 'AI design assistant' });
    await dialog.locator('button:enabled').filter({ hasText: 'Generate with AI' }).waitFor();
    assert.equal(refreshed, 1);
    await button(dialog, 'Use built-in template').click();
    await dialog.getByText('Current · Winter collection').waitFor();
    await dialog.getByRole('checkbox', { name: 'Description' }).uncheck();
    assert.equal(await dialog.getByRole('checkbox', { name: 'Button text' }).isChecked(), false);
    await dialog.getByLabel('Suggested headline').fill('Snow day');
    const verifyEdit = async (title, action) => {
        const [saved] = await Promise.all([waitFor(page, 'PUT'), action()]);
        assert.equal(saved.status(), 200, await saved.text());
        await hero.getByText(title, { exact: true }).waitFor();
        await hero.getByText('Our winter styles', { exact: true }).waitFor();
        assert.equal(await hero.locator('a[href="/policies"]').first().innerText(), 'Read policies');
        const slide = (await draft()).theme.hero.bannerSlides[0];
        assert.equal(slide.title, title);
        assert.equal(slide.desktopImage, image.url);
        assert.equal(slide.subtitle, 'Our winter styles');
        assert.equal(slide.primaryCtaLink, '/policies');
        assert.equal(slide.primaryCtaText, 'Read policies');
    };
    const undo = async () => {
        const [response] = await Promise.all([waitFor(page, 'DELETE'), button(page, 'Undo last change').click()]);
        assert.equal(response.status(), 200, await response.text());
        await hero.getByText('Winter collection', { exact: true }).waitFor();
        assert.equal(await draft(), null);
    };
    await verifyEdit('Snow day', () => button(dialog, 'Apply to draft').click());
    await undo();
    await verifyEdit('Inline headline', async () => {
        const title = hero.getByRole('textbox', { name: 'Edit main banner heading inline' }).first();
        await title.fill('Inline headline');
        await title.press('Enter');
    });
    await undo();
    await page.getByRole('button', { name: /^Main banner/i }).first().click();
    await verifyEdit('Inspector title', () => page.locator('[data-field-path="hero.bannerSlides.0.title"]').fill('Inspector title'));
    assert.equal((await Shop.findById(shop_id)).themeRevision, 0);
});
