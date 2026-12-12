'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, InventoryLog, Order, Product } =
    require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const ConsentLog = require('../../ecommerce-backend/backend/models/ConsentLog');
const Job = require('../../ecommerce-backend/backend/models/Job');

test('guest checkout recovers a lost acknowledgement after reload, despite storage failure, without a second purchase',
    { timeout: 150000 }, async t => {
        const fixture = await browserFixture(t, { admin: false, storefront: true });
        const ctx = await createLaunchSafetyContext(fixture);
        const browser = await openBrowser(fixture, ctx);
        const { sms } = require('../../ecommerce-backend/backend/tests/helpers/isolatedAcceptance.cjs');
        const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
        const { product, variant } = ctx.data.products.productA;
        const scope = { shop_id: product.shop_id };
        const before = await Order.countDocuments(scope);
        const cart = 'shopforall_cart_launchshopa';
        const marker = 'shopforall_checkout_launchshopa';
        await context.addInitScript(({ cart, item }) => {
            if (!localStorage.getItem(cart)) localStorage.setItem(cart, JSON.stringify([item]));
        }, { cart, item: { _id: String(product._id), title: product.title, variantId: String(variant._id),
            sellingPrice: 1200, cartPrice: 1200, quantity: 1 } });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.name));
        const origin = fixture.storefrontOrigin;
        const status = origin + '/api/storefront/launchshopa/checkout/status';
        let submits = 0, checks = 0, httpStatus, orderId;
        page.on('request', request => { if (request.url() === status) checks++; });
        await page.route(origin + '/api/public/orders', async route => {
            submits++;
            // Playwright's Node transport accepts only numeric loopback or
            // localhost. Keep the same owned Next proxy, headers and POST body.
            const target = new URL(route.request().url());
            target.hostname = '127.0.0.1';
            const headers = { ...await route.request().allHeaders(), host: new URL(origin).host };
            const response = await route.fetch({ url: target.href, headers, maxRedirects: 0 });
            httpStatus = response.status();
            orderId = (await response.json()).orderId;
            // Drop the response only after the actual commit acknowledgement.
            await route.abort('connectionclosed');
        });
        await page.goto(origin + '/checkout');
        await page.locator('#checkout-full-name').fill('Fixture Guest');
        await page.locator('#checkout-email').fill('checkout-browser@example.invalid');
        await page.locator('#checkout-phone').fill('01712345678');
        await page.locator('#checkout-address').fill('12 Fixture Street');
        await page.locator('#checkout-city').selectOption('Dhaka');
        await page.locator('#checkout-policy-consent').check();
        await page.getByRole('button', { name: 'Place Order', exact: true }).click();
        await page.getByRole('button', { name: 'Send Code', exact: true }).click();
        await page.locator('#checkout-modal-otp').waitFor();
        assert.equal(sms.calls, 1);
        assert.ok(/^\d{6}$/.test(sms.lastCode));
        await page.locator('#checkout-modal-otp').fill(sms.lastCode);
        await page.getByRole('button', { name: 'Verify & review total' }).click();
        await page.getByRole('button', { name: 'Confirm cash on delivery' }).click();
        const pending = page.getByRole('heading', { name: 'Awaiting order confirmation' });
        await pending.waitFor();
        assert.equal(httpStatus, 201);
        assert.ok(orderId);
        assert.equal(submits, 1);
        assert.ok((await context.cookies()).some(cookie => /^checkoutRecovery_[a-f0-9]{24}$/.test(cookie.name) && cookie.httpOnly));
        const saved = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)), marker);
        assert.deepEqual(Object.keys(saved).sort(), ['cartKey', 'checkoutSessionId', 'idempotencyKey']);
        assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).length, cart), 1);
        await page.reload();
        await pending.waitFor();
        assert.equal(checks, 0);
        assert.equal(submits, 1);
        assert.equal(await page.getByRole('button', { name: 'Retry the same order' }).count(), 0);
        await page.evaluate(() => {
            window.cleanupDenied = 0;
            Storage.prototype.removeItem = () => { window.cleanupDenied++; throw new DOMException('Denied', 'SecurityError'); };
        });
        const confirmation = page.waitForResponse(status);
        await page.getByRole('button', { name: 'Check order status' }).click();
        const response = await confirmation;
        assert.equal(response.status(), 200);
        assert.equal((await response.json()).orderId, orderId);
        assert.equal((await response.json()).idempotent, true);
        assert.deepEqual(response.request().postDataJSON(), {
            checkoutSessionId: saved.checkoutSessionId, idempotencyKey: saved.idempotencyKey
        });
        await page.getByRole('heading', { name: 'Order Confirmed' }).waitFor();
        await page.getByText('Full ID: ' + orderId).waitFor();
        await page.waitForFunction(key => localStorage.getItem(key) === '[]', cart);
        assert.ok(await page.evaluate(() => window.cleanupDenied > 0));
        assert.equal(submits, 1);
        assert.equal(checks, 1);
        assert.equal(await Order.countDocuments(scope), before + 1);
        const orders = await Order.find({ ...scope, checkoutIdempotencyKey: saved.idempotencyKey }).lean();
        assert.equal(orders.length, 1);
        assert.equal(String(orders[0]._id), orderId);
        assert.equal((await Product.findById(product._id)).variants.id(variant._id).stock, variant.stock - 1);
        assert.equal(await InventoryLog.countDocuments({ ...scope, referenceId: orderId, change: -1 }), 1);
        assert.equal(await ConsentLog.countDocuments({ ...scope, order_id: orderId, type: 'checkout_policy' }), 1);
        for (const name of ['order.placed_receipt', 'shop.new_order']) {
            assert.equal(await Job.countDocuments({ ...scope, name, 'payload.orderId': orders[0]._id }), 1);
        }
        assert.deepEqual(errors, []);
    });

test('a changed checkout price needs fresh consent before one exact COD commitment',
    { timeout: 150000 }, async t => {
        const fixture = await browserFixture(t, { admin: false, storefront: true });
        const ctx = await createLaunchSafetyContext(fixture);
        const browser = await openBrowser(fixture, ctx);
        const { sms } = require('../../ecommerce-backend/backend/tests/helpers/isolatedAcceptance.cjs');
        const previousCalls = sms.calls;
        const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
        const { product, variant } = ctx.data.products.productA;
        const scope = { shop_id: product.shop_id };
        const before = await Order.countDocuments(scope);
        const cart = 'shopforall_cart_launchshopa';
        await context.addInitScript(({ cart, item }) => {
            if (!localStorage.getItem(cart)) localStorage.setItem(cart, JSON.stringify([item]));
        }, { cart, item: { _id: String(product._id), title: product.title, variantId: String(variant._id),
            sellingPrice: 1200, cartPrice: 1200, quantity: 1 } });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.name));
        const origin = fixture.storefrontOrigin;
        await page.goto(origin + '/checkout');
        await page.locator('#checkout-full-name').fill('Fixture Guest');
        await page.locator('#checkout-email').fill('checkout-browser@example.invalid');
        await page.locator('#checkout-phone').fill('01712345678');
        await page.locator('#checkout-address').fill('12 Fixture Street');
        await page.locator('#checkout-city').selectOption('Dhaka');
        await page.locator('#checkout-policy-consent').check();
        await page.getByRole('button', { name: 'Place Order', exact: true }).click();
        await page.getByRole('button', { name: 'Send Code', exact: true }).click();
        await page.locator('#checkout-modal-otp').waitFor();
        assert.equal(sms.calls, previousCalls + 1);
        assert.ok(/^\d{6}$/.test(sms.lastCode));
        await page.locator('#checkout-modal-otp').fill(sms.lastCode);
        await page.getByRole('button', { name: 'Verify & review total' }).click();
        const confirm = page.getByRole('button', { name: 'Confirm cash on delivery' });
        await page.getByText('৳ 1280.00', { exact: true }).waitFor();
        await Product.collection.updateOne({ ...scope, _id: product._id }, { $set: { 'variants.0.pricing.price': 1350.25 } });
        const response = page.waitForResponse(origin + '/api/public/orders');
        await confirm.click();
        assert.equal((await response).status(), 409);
        await page.getByRole('alert').filter({ hasText: 'price changed' }).waitFor();
        await page.getByText('৳ 1430.25', { exact: true }).waitFor();
        assert.equal(await Order.countDocuments(scope), before);
        assert.equal((await Product.findById(product._id)).variants.id(variant._id).stock, variant.stock);
        const accepted = page.waitForResponse(origin + '/api/public/orders');
        await confirm.click();
        const receipt = await accepted;
        assert.equal(receipt.status(), 201);
        const { orderId, total } = await receipt.json();
        assert.equal(total, 1430.25);
        await page.getByRole('heading', { name: 'Order Confirmed' }).waitFor();
        assert.equal(await Order.countDocuments(scope), before + 1);
        assert.equal((await Order.findById(orderId)).acceptedPricing.totalPaisa, 143025);
        assert.equal(await InventoryLog.countDocuments({ ...scope, referenceId: orderId, change: -1 }), 1);
        assert.equal(sms.calls, previousCalls + 1);
        assert.deepEqual(errors, []);
    });
