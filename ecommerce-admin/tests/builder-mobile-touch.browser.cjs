'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Order } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { button } = require('./helpers/builderWorkflow.cjs');

async function checkMenu(page) {
    await button(page, 'More Store Builder actions').tap();
    const menu = page.getByRole('menu', { name: 'Store Builder actions' });
    const items = await menu.getByRole('menuitem').all();
    assert.ok(items.length > 2);
    for (const item of items) {
        if (await item.isEnabled() && await item.isVisible()) await item.tap({ trial: true });
    }
    await menu.getByRole('menuitem', { name: 'Version history' }).tap();
    const history = page.getByRole('dialog', { name: 'Version history' });
    await history.waitFor();
    await page.keyboard.press('Escape');
    await history.waitFor({ state: 'hidden' });
}

test('Phone editing keeps the selected title visible, actions tappable and test checkout isolated', { timeout: 180000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const browser = await openBrowser(fixture, ctx);
    const scope = { shop_id: ctx.data.shops.shopA._id };
    const before = await Order.countDocuments(scope);
    for (const [width, height] of [[320, 568], [390, 844]]) {
        const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
        await context.addCookies([{ name: 'token', value: ctx.vendorAClient().jar.token,
            domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(fixture.origin + '/dashboard/store-builder');
        await button(page, 'More Store Builder actions').waitFor({ timeout: 60000 });
        page.setDefaultTimeout(12000);
        const preview = page.locator('#builder-workspace-preview');
        const frame = preview.frameLocator('iframe');
        await button(page, 'Store').tap();
        await page.getByRole('searchbox', { name: 'Find Store Builder settings' }).fill('headline');
        await page.getByRole('region', { name: 'Matching settings' }).getByRole('button').first().tap();
        const sheet = page.locator('#builder-workspace-edit');
        const title = sheet.locator('[data-field-path="hero.bannerSlides.0.title"]');
        await title.waitFor();
        await page.waitForFunction(() => document.activeElement?.dataset.fieldPath === 'hero.bannerSlides.0.title');
        await title.tap({ trial: true });
        const heading = frame.getByRole('textbox', { name: 'Edit main banner heading inline' }).first();
        await heading.waitFor();
        const box = await heading.boundingBox();
        const header = await page.locator('[data-builder-header]').boundingBox();
        assert.ok(header.height <= 120 && box.y >= header.y + header.height && box.y + box.height <= (await sheet.boundingBox()).y,
            'The selected headline should fit between the toolbar and the sheet at ' + width);
        if (width === 320) {
            // Model the visual viewport shrinking after focus, without resizing
            // the CSS layout viewport. This is independent of OS keyboard UI.
            await page.evaluate(() => {
                Object.defineProperty(window.visualViewport, 'height', { configurable: true, value: 252 });
                window.visualViewport.dispatchEvent(new Event('resize'));
            });
            await page.waitForFunction(() => {
                const sheet = document.querySelector('#builder-workspace-edit');
                const rect = document.activeElement.getBoundingClientRect();
                return rect.top >= sheet.firstElementChild.getBoundingClientRect().bottom && rect.bottom <= 252;
            });
            await page.evaluate(() => {
                delete window.visualViewport.height;
                window.visualViewport.dispatchEvent(new Event('resize'));
            });
        }
        await checkMenu(page);
        await button(sheet, 'Expand settings panel').tap();
        await checkMenu(page);
        await button(sheet, 'Done').tap();
        await button(page, 'Preview').tap();
        await heading.tap({ trial: true });
        await button(page, 'Try as shopper').tap();
        await frame.getByRole('link', { name: 'View Shop A Product' }).first().tap();
        await button(frame, 'Add Shop A Product to cart').first().tap();
        await button(preview, 'Cart (1)').waitFor();
        if (width === 320) {
            await frame.getByRole('link', { name: 'Proceed to Checkout' }).first().tap();
            await frame.locator('#checkout-full-name').tap();
            await button(preview, 'Back').tap();
        }
        await frame.getByRole('link', { name: 'Checkout', exact: true }).first().tap();
        const field = frame.locator('#checkout-full-name');
        await field.tap();
        await field.fill('Fictional buyer');
        await frame.locator('#checkout-policy-consent').tap();
        const submit = button(frame, 'Complete test checkout');
        assert.equal(await submit.count(), width === 320 ? 1 : 2);
        await submit.last().tap();
        await frame.getByRole('heading', { name: 'Test checkout complete' }).waitFor();
        await button(page, 'Exit test').tap();
        await button(page, 'Try as shopper').waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        assert.deepEqual(errors, []);
        await context.close();
    }
    assert.equal(await Order.countDocuments(scope), before);
});
