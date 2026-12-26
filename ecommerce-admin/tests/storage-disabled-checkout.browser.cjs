'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { addCheckoutProof, createLaunchSafetyContext, InventoryLog, Order, Product, makeCheckoutPayload } =
    require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Attempt = require('../../ecommerce-backend/backend/models/CheckoutAttempt');

function denyStorage() {
    for (const key of ['localStorage', 'sessionStorage']) {
        Object.defineProperty(window, key, {
            configurable: true,
            get() { throw new DOMException('Denied', 'SecurityError'); }
        });
    }
}

async function checkStorage(page) {
    assert.deepEqual(await page.evaluate(() => ['localStorage', 'sessionStorage'].map(key => {
        try { return typeof window[key]; } catch (error) { return error.name; }
    })), ['SecurityError', 'SecurityError']);
}

async function clickAndWait(page, name, url, expected) {
    const response = page.waitForResponse(url);
    await page.getByRole('button', { name, exact: true }).click();
    const result = await response;
    assert.equal(result.status(), expected);
    assert.equal(result.request().method(), 'POST');
    return result;
}

async function lookup(page, url, expected) {
    const result = await clickAndWait(page, 'Find a recent order', url, expected);
    assert.deepEqual(result.request().postDataJSON(), {});
    await page.getByRole('heading', { name: 'Most recent purchase' }).waitFor();
    await page.getByText(/most recent matching purchase in the last 24 hours/).waitFor();
    return result;
}

async function checkReceipt(page, result, id) {
    const body = await result.json();
    assert.deepEqual(Object.keys(body).sort(), ['createdAt', 'idempotent', 'orderId', 'success', 'total']);
    assert.equal(body.orderId, id);
    assert.equal(body.idempotent, true);
    assert.equal(body.success, true);
    assert.ok(body.total > 0 && Number.isFinite(Date.parse(body.createdAt)));
    await page.getByRole('heading', { name: 'Order confirmed' }).waitFor();
    await page.getByText('Full ID: ' + id).waitFor();
    assert.equal(await page.locator('main time').getAttribute('datetime'), body.createdAt);
}

test('checkout without Web Storage recovers a lost order, re-verifies expired guest proof and supports signed-in buyers',
    { timeout: 150000 }, async t => {
        const fixture = await browserFixture(t, { admin: false, storefront: true });
        const ctx = await createLaunchSafetyContext(fixture);
        const browser = await openBrowser(fixture, ctx);
        const { sms } = require('../../ecommerce-backend/backend/tests/helpers/isolatedAcceptance.cjs');
        const { product, variant } = ctx.data.products.productA;
        const shop = ctx.data.shops.shopA;
        const scope = { shop_id: shop._id };
        const before = await Order.countDocuments(scope);
        const origin = fixture.storefrontOrigin;
        const recovery = origin + '/api/storefront/launchshopa/checkout/recovery';
        const phone = '01712345678';
        const errors = [];
        let submits = 0, httpStatus, orderId;
        function monitor(page) {
            page.on('pageerror', error => errors.push(error.name));
            page.on('request', request => {
                if (request.method() === 'POST' && /\/api\/(public|storefront\/launchshopa)\/orders$/.test(request.url())) submits++;
            });
        }

        // Hydrate only a synthetic cart. Deny access to both storage APIs
        // before entering any details and on every subsequent document load.
        const item = {
            _id: String(product._id), title: product.title, variantId: String(variant._id),
            sellingPrice: 1200, cartPrice: 1200, quantity: 1
        };
        const context = await browser.newContext({ storageState: {
            cookies: [], origins: [{ origin, localStorage: [{ name: 'shopforall_cart_launchshopa', value: JSON.stringify([item]) }] }]
        } });
        const page = await context.newPage();
        monitor(page);
        await page.goto(origin + '/checkout');
        await page.locator('#checkout-full-name').waitFor();
        await page.evaluate(denyStorage);
        await context.addInitScript(denyStorage);
        await checkStorage(page);
        await page.route(origin + '/api/public/orders', async route => {
            // Keep the owned proxy and request intact. Discard only its reply.
            const target = new URL(route.request().url());
            target.hostname = '127.0.0.1';
            const headers = { ...await route.request().allHeaders(), host: new URL(origin).host };
            const response = await route.fetch({ url: target.href, headers, maxRedirects: 0 });
            httpStatus = response.status();
            orderId = (await response.json()).orderId;
            await route.abort('connectionclosed');
        });
        await page.locator('#checkout-full-name').fill('Fixture Guest');
        await page.locator('#checkout-email').fill('checkout-browser@example.invalid');
        await page.locator('#checkout-phone').fill(phone);
        await page.locator('#checkout-address').fill('12 Fixture Street');
        await page.locator('#checkout-city').selectOption('Dhaka');
        await page.locator('#checkout-policy-consent').check();
        await page.getByRole('button', { name: 'Place Order', exact: true }).click();
        await page.getByRole('button', { name: 'Send Code', exact: true }).click();
        await page.locator('#checkout-modal-otp').waitFor();
        assert.equal(sms.calls, 1);
        await page.locator('#checkout-modal-otp').fill(sms.lastCode);
        await page.getByRole('button', { name: 'Verify & review total' }).click();
        await page.getByRole('button', { name: 'Confirm cash on delivery' }).click();
        await page.getByRole('heading', { name: 'Awaiting order confirmation' }).waitFor();
        assert.equal(httpStatus, 201);
        assert.ok(orderId);
        assert.equal(submits, 1);
        assert.equal(await page.getByRole('button', { name: 'Return to checkout' }).count(), 0);
        assert.ok((await context.cookies()).some(cookie => /^checkoutRecovery_/.test(cookie.name) && cookie.httpOnly));
        await page.reload();
        await checkStorage(page);
        await checkReceipt(page, await lookup(page, recovery, 200), orderId);
        assert.equal(submits, 1);

        // A stale credential alone must no longer disclose a receipt.
        const record = await Attempt.findOne({ ...scope, orderId }).select('_id').lean();
        const expired = await Attempt.collection.updateOne({ _id: record._id, ...scope }, { $set: { proofUntil: new Date(0) } });
        assert.equal(expired.modifiedCount, 1);
        assert.equal((await Attempt.findById(record._id)).proofUntil.valueOf(), 0);
        await page.reload();
        await checkStorage(page);
        const denied = await lookup(page, recovery, 403);
        assert.equal((await denied.json()).code, 'CHECKOUT_AUTH_EXPIRED');
        assert.equal((await denied.text()).includes(orderId), false);
        await context.clearCookies({ name: /^checkoutRecovery_/ });
        await page.getByLabel('Delivery phone').fill(phone);
        await clickAndWait(page, 'Send recovery code', recovery + '/send-otp', 200);
        assert.equal(sms.calls, 2);
        const input = page.getByLabel('Recovery code', { exact: true });
        await input.fill(sms.lastCode === '000000' ? '999999' : '000000');
        const wrong = await clickAndWait(page, 'Verify recovery code', recovery + '/verify-otp', 400);
        assert.equal((await wrong.json()).code, 'INVALID_OTP');
        assert.equal((await wrong.text()).includes(orderId), false);
        await page.getByText(/That code is incorrect or expired/).waitFor();
        await input.fill(sms.lastCode);
        await checkReceipt(page, await clickAndWait(page, 'Verify recovery code', recovery + '/verify-otp', 200), orderId);
        assert.equal(submits, 1);
        assert.equal(await Order.countDocuments(scope), before + 1);
        assert.equal((await Product.findById(product._id)).variants.id(variant._id).stock, variant.stock - 1);
        assert.equal(await InventoryLog.countDocuments({ ...scope, referenceId: orderId, change: -1 }), 1);

        // A second browser starts with neither a cookie nor a marker. Only
        // authenticated membership grants access to its own synthetic receipt.
        const buyer = ctx.data.identities.customerA;
        const inputOrder = makeCheckoutPayload({ product, variant });
        const payload = await addCheckoutProof({ shop, payload: {
            items: [{ productId: product._id, variantId: variant._id, quantity: 1 }],
            shipping: { zone: inputOrder.shippingZone, address: { ...inputOrder.shippingAddress, phone: buyer.user.phone } },
            payment: { method: 'COD' }, consent: inputOrder.consent, idempotencyKey: randomUUID()
        } });
        const receipt = await ctx.customerAClient().unsafePost('/api/storefront/launchshopa/orders', payload);
        assert.equal(receipt.status, 201);
        assert.ok(receipt.body.orderId && receipt.body.orderId !== orderId);
        const fresh = await browser.newContext();
        await fresh.addInitScript(denyStorage);
        const account = await fresh.newPage();
        monitor(account);
        await account.goto(origin + '/checkout');
        await checkStorage(account);
        const unauthorized = await lookup(account, recovery, 403);
        assert.equal((await unauthorized.text()).includes(receipt.body.orderId), false);
        assert.equal((await unauthorized.text()).includes(orderId), false);
        await account.getByRole('link', { name: 'Sign in to your account' }).click();
        await account.locator('input[type="email"]').fill(buyer.email);
        await account.locator('input[type="password"]').fill(buyer.password);
        const history = account.waitForResponse(origin + '/api/storefront/launchshopa/my-orders');
        await clickAndWait(account, 'Sign In', origin + '/api/auth/login', 200);
        assert.equal((await history).status(), 200);
        await account.getByRole('heading', { name: 'My Account' }).waitFor();
        await account.goto(origin + '/checkout');
        await checkStorage(account);
        await checkReceipt(account, await lookup(account, recovery, 200), receipt.body.orderId);
        assert.equal(submits, 1);
        assert.equal(await Order.countDocuments(scope), before + 2);
        assert.deepEqual(errors, []);
    });
