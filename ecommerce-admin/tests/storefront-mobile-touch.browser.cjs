'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Order } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { button } = require('./helpers/builderWorkflow.cjs');

const { sms } = require('../../ecommerce-backend/backend/tests/helpers/isolatedAcceptance.cjs');

async function receivesTouch(locator) {
    await locator.waitFor();
    return locator.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    });
}

async function buy(page) {
    if (!page.url().includes('/cart')) await page.locator('a[href="/cart"]:visible').last().tap();
    const proceed = page.getByRole('link', { name: 'Proceed to Checkout' }).first();
    await proceed.waitFor();
    for (const action of ['Increase', 'Decrease']) {
        const control = button(page, action + ' quantity for Shop A Product').first();
        const box = await control.boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44, action + ' should have a 44px touch target');
        await control.tap();
    }
    await proceed.tap();
    const name = page.locator('#checkout-full-name');
    await name.waitFor();
    assert.ok(await receivesTouch(name), 'The first field should be visible without scrolling past checkout information');
    for (const [key, value] of Object.entries({
        'full-name': 'Fixture Guest', email: 'mobile-test@example.invalid', phone: '01712345320', address: '12 Fixture Street'
    })) {
        const input = page.locator('#checkout-' + key);
        await input.tap();
        await input.fill(value);
    }
    await page.locator('#checkout-city').selectOption('Dhaka');
    await page.locator('#checkout-policy-consent').tap();
    await button(page, 'Place Order').tap();
    await button(page, 'Send Code').tap();
    await page.locator('#checkout-modal-otp').waitFor();
    await page.locator('#checkout-modal-otp').fill(sms.lastCode);
    await button(page, 'Verify & review total').tap();
    await button(page, 'Confirm cash on delivery').tap();
    await page.getByRole('heading', { name: 'Order confirmed' }).waitFor();
}

test('Phone consent leaves Add accessible and checkout fits at 320px', { timeout: 180000 }, async t => {
    const fixture = await browserFixture(t, { admin: false, storefront: true });
    const ctx = await createLaunchSafetyContext(fixture);
    const browser = await openBrowser(fixture, ctx);
    const scope = { shop_id: ctx.data.shops.shopA._id };
    const before = await Order.countDocuments(scope);
    for (const storage of ['normal', 'denied', 'full']) {
        const small = storage === 'normal';
        const context = await browser.newContext({ isMobile: true, hasTouch: true, deviceScaleFactor: 2,
            viewport: small ? { width: 320, height: 568 } : { width: 390, height: 844 } });
        if (storage === 'denied') await context.addInitScript(() => Object.defineProperty(window, 'localStorage', {
            get() { throw new DOMException('Denied', 'SecurityError'); }, configurable: true
        }));
        if (storage === 'full') await context.addInitScript(() => {
            Storage.prototype.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
        });
        const page = await context.newPage();
        const tracked = [];
        page.on('request', req => { if (req.url().includes('/analytics/event')) tracked.push(req.url()); });
        await page.goto(fixture.storefrontOrigin + '/products/shop-a-product');
        const choice = button(page, storage === 'full' ? 'Allow analytics' : 'Decline');
        await choice.waitFor();
        page.setDefaultTimeout(15000);
        const add = button(page, 'Add Shop A Product to cart').first();
        assert.ok(await receivesTouch(add), 'Consent must leave Add reachable with storage ' + storage);
        for (const label of ['Decline', 'Allow analytics']) {
            const action = button(page, label);
            const rect = await action.boundingBox();
            assert.ok(rect?.width >= 44 && rect?.height >= 44,
                label + ' needs a 44px touch target on ' + page.viewportSize().width + 'px');
            assert.ok(await receivesTouch(action), label + ' must be reachable with storage ' + storage);
        }
        await page.getByText('Image unavailable', { exact: true }).first().waitFor();
        assert.equal(await page.getByText(/from the admin catalog/i).count(), 0);
        await choice.tap();
        await choice.waitFor({ state: 'hidden' });
        assert.ok(await receivesTouch(add));
        await add.tap();
        if (small) await buy(page);
        assert.deepEqual(tracked, [], 'Tracking requires a saved opt-in');
        await context.close();
    }
    assert.equal(await Order.countDocuments(scope), before + 1);
});
