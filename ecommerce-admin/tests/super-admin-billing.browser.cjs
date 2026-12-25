'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, DEFAULT_PASSWORD, Order } =
    require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Shop = require('../../ecommerce-backend/backend/models/Shop');
const Subscription = require('../../ecommerce-backend/backend/models/Subscription');
const SubscriptionAuditLog = require('../../ecommerce-backend/backend/models/SubscriptionAuditLog');
const VendorPlan = require('../../ecommerce-backend/backend/models/VendorPlan');
const { acquireLease, releaseLease } = require('../../ecommerce-backend/backend/services/workers/distributedLeaseService');

test('platform billing separates order failures from invoices, reviews payments, pages trials and events and saves plan prices', {
    timeout: 150000
}, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const admin = ctx.superAdminClient();
    assert.equal((await admin.unsafePost('/api/auth/step-up', { password: DEFAULT_PASSWORD })).status, 200);
    const vendor = ctx.vendorAClient();
    const { body: { data: invoice } } = await vendor.unsafePost('/api/admin/billing/invoices', {
        planName: 'Pro', billingCycle: 'monthly'
    });
    const transactionId = 'synthetic-' + invoice.id;
    const payment = await vendor.unsafePost('/api/admin/billing/invoices/' + invoice.id + '/submit-payment', {
        provider: 'manual_bank', transactionId, amount: invoice.amount
    });
    assert.equal(payment.status, 201);
    const shopId = ctx.data.shops.shopA._id;
    const failed = await Order.collection.insertOne({
        shop_id: shopId, payment: { status: 'Failed', method: 'CARD' }, pricing: { total: 123 }, createdAt: new Date()
    });
    const orderId = String(failed.insertedId);
    const now = Date.now();
    const day = 86400000;
    const shops = await Shop.collection.insertMany(Array.from({ length: 22 }, (_, index) => ({
        shopName: 'Trial ' + index, subdomain: 'trial-' + index
    })));
    await Subscription.insertMany(Object.values(shops.insertedIds).map((id, index) => ({
        shopId: id, status: 'trialing', activePlanSlug: 'beginner',
        trialStartedAt: new Date(now - day), trialEndsAt: new Date(now + index * day)
    })));
    await SubscriptionAuditLog.insertMany(Array.from({ length: 21 }, (_, index) => ({
        shopId, tenantId: shopId, eventId: 'event-' + index, eventType: 'TrialStarted',
        action: 'subscription.trial_started', correlationId: 'fixture-event-' + index,
        occurredAt: new Date(now - index * 1000)
    })));

    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ viewport: { width: 1440, height: 980 } });
    await context.addCookies([{ name: 'token', value: admin.jar.token, domain: 'localhost',
        path: '/', httpOnly: true, sameSite: 'Lax' }]);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const visit = path => page.goto(fixture.origin + '/super-admin/' + path);
    const click = name => page.getByRole('button', { name, exact: true }).click();
    const waitForText = value => page.getByText(value, { exact: true }).first().waitFor();
    const request = async (suffix, action) => {
        const [response] = await Promise.all([page.waitForResponse(res => res.url().endsWith(suffix)
            && ['PATCH', 'POST'].includes(res.request().method())), action()]);
        assert.equal(response.status(), 200, (await response.json()).error);
        return response.request().postDataJSON();
    };

    await visit('billing');
    await page.getByLabel('Subscription status').selectOption('pending_approval');
    await waitForText('Launch Shop A');
    assert.equal(await page.locator('tbody tr').count(), 1);
    await click('Invoices');
    await page.getByLabel('Search invoice number').fill(invoice.invoiceNumber);
    await waitForText(invoice.invoiceNumber);
    await click('Payment Verification');
    await waitForText(transactionId);
    assert.equal(await page.getByLabel('Search transaction ID').inputValue(), '');
    await click('Verify');
    await page.getByLabel('Admin note').fill('Fixture verification');
    await request('/verify', () => click('Verify payment'));
    await waitForText('No pending manual payments.');
    assert.equal(String((await Subscription.findOne({ shopId })).lastPaidInvoiceId), invoice.id);

    await click('Failed Payments');
    await waitForText(orderId);
    await Promise.all([
        page.waitForResponse(res => res.url().includes('search=' + orderId)),
        page.getByLabel('Search order ID').fill(orderId)
    ]);
    await waitForText(orderId);
    await click('Trial Monitor');
    await waitForText('Page 1 of 2 · 21 total');
    assert.match(await page.locator('tbody tr').first().innerText(), /Trial 1\b/);
    await click('Next');
    await waitForText('Trial 21');
    await click('Subscription Timeline');
    await page.getByLabel('Search subscription events').fill('fixture-event');
    await waitForText('Page 1 of 2 · 21 total');
    await click('Next');
    await waitForText('Correlation: fixture-event-20');
    await page.goBack();
    await waitForText('Correlation: fixture-event-0');
    await page.goBack();
    await waitForText('Trial 21');

    await click('Subscriptions');
    await page.getByLabel('Subscription status').selectOption('active');
    const shopRow = page.locator('tr').filter({ hasText: 'Launch Shop A' });
    await shopRow.getByRole('button', { name: 'Suspend' }).click();
    await page.getByLabel('Reason').fill('Fixture suspension');
    await request('/actions/suspend', () => click('Suspend for billing'));
    await shopRow.waitFor({ state: 'hidden' });
    await page.getByLabel('Subscription status').selectOption('suspended');
    await shopRow.getByRole('button', { name: 'Reactivate' }).click();
    await page.getByLabel('Reason (optional)').fill('Fixture issue resolved');
    const resumed = await request('/actions/reactivate', () => click('Reactivate subscription'));
    assert.equal(resumed.reason, 'Fixture issue resolved');
    assert.equal((await Subscription.findOne({ shopId })).status, 'active');

    const lock = await acquireLease({ key: 'billing-lifecycle' });
    await click('Run lifecycle check');
    await waitForText('A billing lifecycle check is already running.');
    await releaseLease(lock);

    await visit('plans');
    await page.getByLabel('Plan', { exact: true }).selectOption('growth');
    await click('Save plan');
    await waitForText('No plan changes to save.');
    const price = page.getByLabel('Monthly price (BDT)');
    await price.fill('0');
    assert.equal(await price.evaluate(input => input.validity.valid), false);
    await price.fill('2100.25');
    await request('/super-admin/plans', () => click('Save plan'));
    assert.equal((await VendorPlan.findOne({ slug: 'growth' })).monthlyPrice, 2100.25);
    assert.deepEqual(errors, []);
});
