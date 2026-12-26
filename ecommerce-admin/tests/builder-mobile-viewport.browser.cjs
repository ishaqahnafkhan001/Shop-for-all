'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { button } = require('./helpers/builderWorkflow.cjs');

test('Mobile editing keeps sections, fields and manual preview choices in view through rotation', { timeout: 150000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ viewport: { width: 568, height: 320 }, hasTouch: true });
    await context.addCookies([{ name: 'token', value: ctx.vendorAClient().jar.token,
        domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.goto(fixture.origin + '/dashboard/store-builder');
    await button(page, 'More Store Builder actions').waitFor({ timeout: 60000 });
    page.setDefaultTimeout(10000);
    const canvas = page.locator('#builder-workspace-preview');
    const sheet = page.locator('#builder-workspace-edit');
    const structure = page.locator('#builder-workspace-structure');
    const dock = page.getByRole('navigation', { name: 'Store Builder workspace' });
    const resize = (width, height) => page.setViewportSize({ width, height });
    const select = async label => {
        await button(page, 'Store').tap();
        await structure.getByRole('button', { name: new RegExp('^' + label) }).first().tap();
        await sheet.getByRole('heading', { name: label, exact: true }).first().waitFor();
        assert.ok(await button(sheet, 'Back to Store').isVisible());
    };
    const footerVisible = () => page.waitForFunction(() => {
        const frame = document.querySelector('#builder-workspace-preview iframe');
        const footer = frame.contentDocument.querySelector('[data-builder-section="footer"]');
        if (!footer) return false;
        const rect = frame.getBoundingClientRect();
        const y = rect.top + footer.getBoundingClientRect().top * rect.width / frame.offsetWidth;
        return y >= document.querySelector('[data-builder-header]').getBoundingClientRect().bottom - 1 &&
            y + 40 <= document.querySelector('#builder-workspace-edit').getBoundingClientRect().top;
    });

    await canvas.locator('iframe').waitFor();
    assert.ok((await dock.boundingBox()).width <= (await canvas.boundingBox()).x + 1);
    assert.ok(320 - (await canvas.locator('iframe').boundingBox()).y >= 100);
    for (const item of await dock.getByRole('button').all()) {
        const box = await item.boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44 && box.y + box.height <= 321);
    }
    for (const [w, h] of [[667, 375], [320, 568], [390, 844]]) {
        await resize(w, h);
        await select('Footer');
        await footerVisible();
        await button(sheet, 'Expand settings panel').tap();
        await footerVisible();
        await button(sheet, 'Done').tap();
    }

    await select('Main banner');
    const title = sheet.locator('[data-field-path="hero.bannerSlides.0.title"]');
    const checkField = async (w, h, visible, warning = false) => {
        await resize(w, h);
        await title.focus();
        await page.evaluate(height => {
            Object.defineProperty(window.visualViewport, 'height', { configurable: true, value: height });
            window.visualViewport.dispatchEvent(new Event('resize'));
        }, visible);
        await page.waitForFunction(() => {
            const editor = document.querySelector('#builder-workspace-edit');
            const rect = document.activeElement.getBoundingClientRect();
            return document.activeElement.dataset.fieldPath === 'hero.bannerSlides.0.title' &&
                rect.top >= editor.firstElementChild.getBoundingClientRect().bottom &&
                rect.bottom <= window.visualViewport.height;
        });
        if (warning) {
            const retry = await button(page, 'Retry save').boundingBox();
            assert.ok(retry && retry.y >= 0 && retry.y + retry.height <= visible);
        }
        await page.evaluate(() => {
            delete window.visualViewport.height;
            window.visualViewport.dispatchEvent(new Event('resize'));
        });
    };
    for (const dims of [[568, 320, 148], [667, 375, 170], [844, 390, 191]]) await checkField(...dims);
    const saveRoute = '**/api/store-builder/admin/draft';
    await page.route(saveRoute, route => route.request().method() === 'PUT'
        ? route.fulfill({ status: 503, json: { error: 'Save unavailable' } }) : route.fallback());
    await resize(390, 844);
    await title.fill('Keep this visible');
    await button(page, 'Retry save').waitFor();
    for (const dims of [[320, 568, 280], [320, 568, 288], [360, 640, 308], [844, 390, 280]]) {
        await checkField(...dims, true);
    }
    await page.unroute(saveRoute);
    await button(page, 'Retry save').tap();
    await page.getByText('Draft saved', { exact: true }).waitFor();
    assert.equal(await title.inputValue(), 'Keep this visible');
    await button(sheet, 'Done').tap();
    await resize(390, 844);
    await button(canvas, 'Preview device and zoom').tap();
    await button(canvas, 'Preview Desktop').tap();
    for (const [w, h] of [[844, 390], [390, 844]]) {
        await resize(w, h);
        await page.waitForFunction(width => window.innerWidth === width, w);
        assert.equal(await button(canvas, 'Preview Desktop').getAttribute('aria-pressed'), 'true');
        assert.equal(await canvas.locator('[data-preview-device]').getAttribute('data-preview-device'), 'desktop');
    }
    assert.deepEqual(errors, []);
    await context.close();
});
