'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { resolvePrebuiltTheme } = require('@scaleup/storefront-theme/prebuilt');
const { studioOptions } = require('@scaleup/storefront-theme');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { button } = require('./helpers/builderWorkflow.cjs');

test('Phone preview switches banners without opening the inspector and follows the selected slide in every layout', { timeout: 180000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const shop = ctx.data.shops.shopA;
    const browser = await openBrowser(fixture, ctx);
    for (const [key, value] of Object.entries({
        ATELIER_EDITORIAL_ROLLOUT: 'allowlist',
        ATELIER_EDITORIAL_TEST_SHOP_IDS: String(shop._id)
    })) {
        const previous = process.env[key];
        process.env[key] = value;
        t.after(() => {
            if (previous === undefined) delete process.env[key];
            else process.env[key] = previous;
        });
    }
    const errors = [];
    for (const kind of ['reference', 'atelier-editorial', 'neon-gaming', 'hidden']) {
        const neon = kind === 'hidden' || kind === 'neon-gaming';
        const presetId = neon ? 'neon-gaming' : kind;
        const theme = kind === 'reference' ? {} : resolvePrebuiltTheme({ presetId });
        if (neon) theme.studio = { [presetId]: studioOptions(presetId, {}) };
        const slides = ['First campaign', 'Second campaign'].map((title, index) => ({
            title, id: 'campaign-' + index, enabled: true, subtitle: 'Description ' + index,
            primaryCtaText: 'Browse', primaryCtaLink: '/#products'
        }));
        theme.hero = { ...theme.hero, ...slides[0], bannerSlides: slides, hidden: kind === 'hidden' };
        theme.allProducts = { ...theme.allProducts, isEnabled: true };
        theme.homepageSections = [];
        await Shop.updateOne({ _id: shop._id }, { $set: { theme } });
        const context = await browser.newContext({
            viewport: { width: kind === 'reference' ? 320 : 390, height: 844 },
            isMobile: true, hasTouch: true, reducedMotion: 'reduce'
        });
        try {
            await context.addCookies([{ name: 'token', value: ctx.vendorAClient().jar.token,
                domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
            const page = await context.newPage();
            page.on('pageerror', error => errors.push(error.message));
            await page.goto(fixture.origin + '/dashboard/store-builder');
            await button(page, 'More Store Builder actions').waitFor({ timeout: 60000 });
            const sheet = page.locator('#builder-workspace-edit');
            const frame = page.frameLocator('#builder-workspace-preview iframe');
            const hero = frame.locator('[data-builder-section="hero"]');
            if (kind === 'hidden') {
                await frame.locator('[data-builder-section="allProducts"]').waitFor();
                assert.equal(await hero.count(), 0, 'A hidden Neon banner cannot leave an Edit banner cue');
                continue;
            }
            if (kind === 'reference') {
                await button(page, 'Preview device and zoom').tap();
                await button(page, 'Preview Desktop').tap();
                await page.locator('[data-preview-device="desktop"]').waitFor();
                if (await button(page, 'Preview Desktop').isVisible()) await button(page, 'Preview device and zoom').tap();
            }
            if (kind === 'atelier-editorial') await hero.locator('.atelier-slide-controls').waitFor();
            const second = neon ? hero.locator('.su-slides button').nth(1) : button(hero, 'Show banner slide 2');
            await second.waitFor();
            await page.waitForFunction(() => {
                const doc = document.querySelector('#builder-workspace-preview iframe')?.contentDocument;
                const scale = doc?.getElementById('storefront-preview-root')?.style.getPropertyValue('--sb-slide-target');
                return parseFloat(scale) >= (window.innerWidth === 320 ? 150 : 44);
            });
            const box = await second.boundingBox();
            assert.ok(box.width >= 43 && box.height >= 43, kind + ' needs a full tap target');
            await second.tap();
            await hero.locator('h1').filter({ hasText: 'Second campaign' }).waitFor();
            assert.ok(await sheet.isHidden(), kind + ' slide navigation should leave the panel closed');
            await hero.press('Enter');
            assert.equal(await sheet.locator('[data-field-path="hero.bannerSlides.1.title"]').inputValue(), 'Second campaign');
            await sheet.getByRole('tab', { name: /^Slide 1/ }).tap();
            await hero.locator('h1').filter({ hasText: 'First campaign' }).waitFor();
        } finally {
            await context.close();
        }
    }
    assert.deepEqual(errors, []);
});
