'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, InventoryLog, Order, Product, Promotion } =
    require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Job = require('../../ecommerce-backend/backend/models/Job');

async function clickPost(page, name, url, status) {
    const [response] = await Promise.all([
        page.waitForResponse(result => result.url() === url && result.request().method() === 'POST'),
        page.getByRole('button', { name, exact: true }).click()
    ]);
    assert.equal(response.status(), status);
    return response;
}

async function checkSummary(page, charge, total) {
    for (const [label, amount] of [['Delivery Charge', charge], ['Total', total]]) {
        await page.getByText(label, { exact: true }).locator('..').getByText('৳ ' + amount, { exact: true }).waitFor();
    }
}

for (const audience of ['account', 'guest', 'guest-publish']) {
    const publish = audience === 'guest-publish';
    test(publish ? 'R13 guest checkout retains address and coupon through theme publication and confirms one order'
        : 'FE-02 ' + audience + ' checkout restores delivery charges when a coupon is retired after review',
        { timeout: 150000 }, async t => {
            const fixture = await browserFixture(t, { admin: false, storefront: true });
            const ctx = await createLaunchSafetyContext(fixture);
            const browser = await openBrowser(fixture, ctx);
            const { sms } = require('../../ecommerce-backend/backend/tests/helpers/isolatedAcceptance.cjs');
            const { product, variant } = ctx.data.products.productA;
            const scope = { shop_id: product.shop_id };
            const merchant = ctx.vendorAClient();
            const code = 'SHIPFREE';
            const created = await merchant.unsafePost('/api/promotions/admin', {
                name: 'Free delivery', code, type: 'FREE_SHIPPING', isActive: true, appliesTo: { scope: 'ALL' }
            });
            assert.equal(created.status, 201);
            const couponId = created.body.data._id;
            const effects = async () => ({
                orders: await Order.countDocuments(scope),
                stock: (await Product.findById(product._id)).variants.id(variant._id).stock,
                debits: await InventoryLog.countDocuments({ ...scope, type: 'ORDER' }),
                notifications: await Job.countDocuments({ ...scope, name: { $in: ['order.placed_receipt', 'shop.new_order'] } }),
                redemptions: (await Promotion.findOne({ ...scope, _id: couponId })).usageCount
            });
            const before = await effects();
            assert.equal(before.redemptions, 0);

            const origin = fixture.storefrontOrigin;
            const cart = 'shopforall_cart_launchshopa';
            const item = { _id: String(product._id), title: product.title, variantId: String(variant._id),
                sellingPrice: 1200, cartPrice: 1200, quantity: 1 };
            const context = await browser.newContext({
                viewport: { width: 1440, height: 1000 },
                storageState: { cookies: [], origins: [{ origin, localStorage: [{ name: cart, value: JSON.stringify([item]) }] }] }
            });
            const page = await context.newPage();
            const errors = [], submits = [];
            page.on('pageerror', error => errors.push(error.name));
            page.on('request', request => {
                if (request.method() === 'POST' && /\/api\/(public|storefront\/launchshopa)\/orders$/.test(request.url())) {
                    submits.push(request.url());
                }
            });
            const signedIn = audience === 'account';
            const buyer = ctx.data.identities.customerA;
            if (signedIn) {
                await page.goto(origin + '/account');
                await page.locator('input[type="email"]').fill(buyer.email);
                await page.locator('input[type="password"]').fill(buyer.password);
                const history = page.waitForResponse(origin + '/api/storefront/launchshopa/my-orders');
                await clickPost(page, 'Sign In', origin + '/api/auth/login', 200);
                assert.equal((await history).status(), 200);
                await page.getByRole('heading', { name: 'My Account' }).waitFor();
            }

            await page.goto(origin + '/checkout');
            await page.locator('#checkout-full-name').fill(signedIn ? 'Customer A' : 'Fixture Guest');
            await page.locator('#checkout-email').fill(signedIn ? buyer.email : 'guest-coupon@example.invalid');
            await page.locator('#checkout-phone').fill(signedIn ? buyer.user.phone : '01712345678');
            await page.locator('#checkout-address').fill('12 Fixture Street');
            await page.locator('#checkout-city').selectOption('Dhaka');
            await page.locator('#checkout-policy-consent').check();
            await checkSummary(page, 80, 1280);
            const input = page.locator('#checkout-coupon-code');
            const feedback = page.locator('#checkout-coupon-feedback');
            await input.fill(code);
            const preview = await clickPost(page, 'Apply', origin + '/api/promotions/storefront/launchshopa/validate', 200);
            assert.equal((await preview.json()).data.freeShipping, true);
            await feedback.filter({ hasText: 'Free delivery estimate' }).waitFor();
            await checkSummary(page, 0, 1200);

            let revisionReads = 0;
            if (publish) {
                page.on('request', request => {
                    if (request.url().includes('/api/storefront/launchshopa/theme-revision')) revisionReads++;
                });
                const published = await merchant.unsafePatch('/api/store-builder/admin', {
                    expectedRevision: 0, theme: { hero: { title: 'New look during checkout' } }
                });
                assert.equal(published.status, 200);
                assert.equal(published.body.data.themeRevision, 1);
                await page.evaluate(() => {
                    window.dispatchEvent(new Event('focus'));
                    document.dispatchEvent(new Event('visibilitychange'));
                });
                assert.equal(await page.locator('#checkout-address').inputValue(), '12 Fixture Street');
                assert.equal(await page.locator('#checkout-policy-consent').isChecked(), true);
                assert.equal(await input.inputValue(), code);
                await feedback.filter({ hasText: 'Free delivery estimate' }).waitFor();
            }

            const previousCalls = sms.calls;
            await page.getByRole('button', { name: 'Place Order', exact: true }).click();
            await page.getByRole('button', { name: 'Send Code', exact: true }).click();
            const otp = page.locator('#checkout-modal-otp');
            await otp.waitFor();
            assert.equal(sms.calls, previousCalls + 1);
            await otp.fill(sms.lastCode);
            const quoteUrl = origin + '/api/storefront/launchshopa/checkout/quote' + (signedIn ? '/account' : '');
            const { quote } = await (await clickPost(page, 'Verify & review total', quoteUrl, 200)).json();
            assert.equal(quote.promotionCode, code);
            assert.equal(quote.shippingPaisa, 0);
            assert.equal(quote.totalPaisa, 120000);
            await page.getByText('Free delivery', { exact: true }).waitFor();
            assert.equal(submits.length, 0);

            const url = origin + (signedIn ? '/api/storefront/launchshopa/orders' : '/api/public/orders');
            if (publish) {
                assert.equal(revisionReads, 0);
                const accepted = await clickPost(page, 'Confirm cash on delivery', url, 201);
                const { orderId, total } = await accepted.json();
                assert.equal(total, 1200);
                await page.getByRole('heading', { name: 'Order Confirmed' }).waitFor();
                assert.deepEqual(submits, [url]);
                assert.equal(sms.calls, previousCalls + 1);
                assert.deepEqual(await effects(), {
                    orders: before.orders + 1, stock: before.stock - 1, debits: before.debits + 1,
                    notifications: before.notifications + 2, redemptions: 1
                });
                assert.equal(await Job.countDocuments({ ...scope, idempotencyKey: 'order.placed_receipt:' + orderId }), 1);
                assert.deepEqual(errors, []);
                return;
            }

            // Archive through the merchant API only after the signed offer is on screen.
            const retired = await merchant.unsafeDelete('/api/promotions/admin/' + couponId);
            assert.equal(retired.status, 200);
            assert.equal(retired.body.data.archived, true);
            const response = await clickPost(page, 'Confirm cash on delivery', url, 400);
            assert.ok(quote.token && response.request().postDataJSON().checkoutQuote === quote.token);
            assert.equal((await response.json()).code, 'INVALID_PROMOTION');
            await page.getByText('Check or remove the coupon before ordering.', { exact: true }).first().waitFor();
            await checkSummary(page, 80, 1280);
            assert.equal(await input.inputValue(), code);
            assert.equal(await feedback.count(), 0);
            const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), cart);
            assert.equal(saved.length, 1);
            assert.equal(saved[0]._id, item._id);
            assert.equal(saved[0].variantId, item.variantId);
            assert.equal(saved[0].quantity, 1);
            assert.equal(await page.evaluate(() => sessionStorage.getItem('shopforall_checkout_launchshopa')), null);
            assert.deepEqual(await effects(), before);
            assert.deepEqual(submits, [url]);
            assert.equal(sms.calls, previousCalls + 1);
            assert.deepEqual(errors, []);
        });
}
