'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');

test('FE-08 search and checkout own keyboard focus across mobile, tablet and desktop', { timeout: 200000 }, async t => {
    const fixture = await browserFixture(t, { admin: false, storefront: true });
    const ctx = await createLaunchSafetyContext(fixture);
    const browser = await openBrowser(fixture, ctx);
    const { product, variant } = ctx.data.products.productA;
    const origin = fixture.storefrontOrigin;
    const item = { _id: String(product._id), title: product.title, variantId: String(variant._id),
        sellingPrice: 1200, cartPrice: 1200, quantity: 1 };
    const context = await browser.newContext({ storageState: { cookies: [], origins: [
        { origin, localStorage: [{ name: 'shopforall_cart_launchshopa', value: JSON.stringify([item]) }] }
    ] } });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const focused = locator => locator.evaluate(el => el.ownerDocument.activeElement === el);
    const button = name => page.getByRole('button', { name, exact: true }).first();
    await page.goto(origin + '/checkout');
    await page.locator('#checkout-full-name').waitFor();
    for (const width of [1440, 820, 390]) {
        await page.setViewportSize({ width, height: 900 });
        const opener = button('Search products');
        await opener.click();
        const dialog = page.getByRole('dialog', { name: 'Search products' });
        const search = dialog.getByRole('textbox', { name: 'Search products' });
        await search.waitFor();
        assert.ok(await focused(search));
        await search.fill('no-matching-fixture');
        await dialog.getByText('No products found').waitFor();
        await page.keyboard.press('Shift+Tab');
        assert.ok(await focused(button('Close search')));
        await page.keyboard.press('Tab');
        assert.ok(await focused(search));
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'detached' });
        assert.ok(await focused(opener));
    }

    await page.goto(origin + '/checkout');
    await page.locator('#checkout-full-name').fill('Fixture Guest');
    await page.locator('#checkout-email').fill('guest-focus@example.invalid');
    await page.locator('#checkout-phone').fill('01712345678');
    await page.locator('#checkout-address').fill('12 Fixture Street');
    await page.locator('#checkout-city').selectOption('Dhaka');
    await page.locator('#checkout-policy-consent').check();
    const order = button('Place Order');
    await order.click();
    const modal = page.getByRole('dialog', { name: 'Verify your phone number' });
    await modal.waitFor();
    assert.ok(await focused(button('Close phone verification')));
    await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'detached' });
    assert.ok(await focused(order));
    await order.click();
    let release;
    const hold = new Promise(resolve => { release = resolve; });
    const otpEndpoint = origin + '/api/storefront/launchshopa/checkout/send-otp';
    const pending = page.waitForRequest(otpEndpoint);
    await page.route(otpEndpoint, async route => {
        await hold;
        assert.equal(route.request().url(), otpEndpoint);
        await route.continue();
    }, { times: 1 });
    await button('Send Code').click();
    try {
        await pending;
        await page.locator('[role=dialog][aria-busy=true]').waitFor();
        await page.keyboard.press('Escape');
        assert.ok(await modal.isVisible());
    } finally {
        release();
    }
    const code = modal.getByRole('textbox', { name: 'Verification code' });
    await code.waitFor();
    assert.ok(await focused(code));
    const { sms } = require('../../ecommerce-backend/backend/tests/helpers/isolatedAcceptance.cjs');
    await code.fill(sms.lastCode === '123456' ? '234567' : '123456');
    await button('Verify & review total').click();
    await modal.getByRole('alert').waitFor();
    assert.equal(await code.getAttribute('aria-describedby'), await modal.getByRole('alert').getAttribute('id'));
    assert.equal(await code.getAttribute('aria-invalid'), 'true');
    await page.keyboard.press('Escape');
    await modal.waitFor({ state: 'detached' });
    await page.close();
});
