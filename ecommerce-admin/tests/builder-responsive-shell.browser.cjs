'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { button, setup } = require('./helpers/builderWorkflow.cjs');

test('responsive builder keeps one draft across wider canvas, section library and phone navigation', { timeout: 150000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const browser = await openBrowser(fixture, ctx);
    const { page, draft } = await setup(t, fixture, ctx, browser);
    page.setDefaultTimeout(15000);
    const canvas = page.locator('#builder-workspace-preview');
    const structure = page.locator('#builder-workspace-structure');
    const inspector = page.locator('#builder-workspace-edit');
    const dock = page.getByRole('navigation', { name: 'Store Builder workspace' });
    const click = name => button(page, name).click();
    const noOverflow = async locator => assert.ok(await locator.evaluate(el => el.scrollWidth <= el.clientWidth + 1),
        'No horizontal overflow at ' + page.viewportSize().width);
    const resize = async (width, height) => {
        await page.setViewportSize({ width, height });
        await canvas.locator('iframe').waitFor();
        await page.waitForFunction(narrow => !!document.querySelector('.sb-dock')?.getClientRects().length === narrow, width < 1280);
        await noOverflow(page.locator('.store-builder-shell'));
        await noOverflow(page.locator('[data-builder-header]'));
    };
    for (const [w, h] of [[1440, 960], [1280, 720]]) {
        await resize(w, h);
        const [left, center, right] = await Promise.all([structure, canvas, inspector].map(el => el.boundingBox()));
        assert.ok(left.x + left.width <= center.x + 1 && center.x + center.width <= right.x + 1);
        assert.ok(center.width >= w / 2);
        await noOverflow(inspector);
    }
    const original = await canvas.boundingBox();
    await click('Close settings panel');
    await inspector.waitFor({ state: 'hidden' });
    assert.ok((await canvas.boundingBox()).width > original.width);
    await click('Open settings panel');
    await click('Preview');
    await structure.waitFor({ state: 'hidden' });
    await inspector.waitFor({ state: 'hidden' });
    await click('Back to editor');
    await inspector.waitFor();
    await click('Open navigation');
    await page.locator('#dashboard-navigation').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#dashboard-navigation').waitFor({ state: 'hidden' });
    assert.equal(await draft(), null);

    for (const [w, h] of [[1024, 768], [768, 1024], [390, 844], [320, 568]]) {
        await resize(w, h);
        await noOverflow(dock);
        const bar = await dock.boundingBox();
        assert.ok(bar.y + bar.height <= h + 1);
        const documentBox = await canvas.boundingBox();
        if (w >= 768) {
            assert.ok(bar.x + bar.width <= documentBox.x + 1);
            await click('Settings');
            const panel = await inspector.boundingBox();
            const editing = await canvas.boundingBox();
            assert.ok(editing.x + editing.width <= panel.x + 1);
            await noOverflow(inspector);
            await click('Done');
        } else {
            assert.ok(documentBox.y + documentBox.height <= bar.y + 1);
            const banner = canvas.frameLocator('iframe').locator('[data-builder-section="hero"]').first();
            await banner.click({ position: { x: 28, y: 10 } });
            await inspector.locator('[data-field-path="hero.bannerSlides.0.title"]').waitFor();
            assert.equal(await dock.isVisible(), false);
            await click('Done');
            await dock.waitFor();
        }
        for (const item of await dock.getByRole('button').all()) {
            const box = await item.boundingBox();
            assert.ok(box.height >= 44 && box.width >= 44);
        }
    }
    await click('Add');
    await inspector.getByRole('button', { name: /^FAQ/ }).click();
    const text = inspector.locator('[data-field-path$=".settings.text"]');
    await text.fill('Delivery takes two working days.');
    await click('Done');
    await dock.waitFor();
    await click('Settings');
    assert.equal(await text.inputValue(), 'Delivery takes two working days.');
    await click('Done');
    await click('Store');
    await structure.waitFor();
    await noOverflow(structure);
    await click('Preview');
    await resize(1440, 960);
    assert.equal(await text.inputValue(), 'Delivery takes two working days.');
    assert.equal((await Shop.findById(ctx.data.shops.shopA._id)).themeRevision, 0);
});
