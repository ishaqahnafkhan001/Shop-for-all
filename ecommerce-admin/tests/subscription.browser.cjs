'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const {
    createLaunchSafetyContext, makeCheckoutPayload, addCheckoutProof, createProduct,
    DEFAULT_PASSWORD, Order, Product, InventoryLog
} = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Subscription = require('../../ecommerce-backend/backend/models/Subscription');
const VendorPlan = require('../../ecommerce-backend/backend/models/VendorPlan');
const { runBillingLifecycleCheck } = require('../../ecommerce-backend/backend/services/billing/billingLifecycleService');
const { processDueDowngrades } = require('../../ecommerce-backend/backend/services/billing/subscriptionDowngradeService');
const { executePendingSubscriptionReconciliation } =
    require('../../ecommerce-backend/backend/services/billing/subscriptionReconciliationService');

const options = { timeout: 150000 };
const day = 86400000;
async function setup(t) {
    const fixture = await browserFixture(t);
    // The API captures its exact CORS allowlist on construction. Each
    // independently seeded journey has a new ephemeral browser origin.
    delete require.cache[require.resolve('../../ecommerce-backend/backend/app')];
    const ctx = await createLaunchSafetyContext(fixture);
    const shop = ctx.data.shops.shopA;
    const shopId = shop._id;
    const term = () => Subscription.findOne({ shopId }).lean();
    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ viewport: { width: 1440, height: 980 }, reducedMotion: 'reduce' });
    await context.addCookies([{ name: 'token', value: ctx.vendorAClient().jar.token, domain: 'localhost',
        path: '/', httpOnly: true, sameSite: 'Lax' }]);
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', err => errors.push(err.name));
    fixture.after(() => assert.deepEqual(errors, []));
    const visit = path => page.goto(fixture.origin + '/dashboard/' + path);
    const expire = async () => {
        await Subscription.updateOne({ shopId }, { $set: {
            currentPeriodStart: new Date(Date.now() - 35 * day), currentPeriodEnd: new Date(Date.now() - 5 * day)
        } });
        const result = await runBillingLifecycleCheck();
        assert.equal(result.suspended, 1);
        assert.ok((await term()).restrictions.billing);
    };
    return { ctx, shop, term, page, visit, expire };
}

async function request(page, path, method, click, status) {
    const [response] = await Promise.all([
        page.waitForResponse(r => r.url().endsWith(path) && r.request().method() === method), click()
    ]);
    const body = await response.json();
    assert.equal(response.status(), status, body.code || body.error);
    return body;
}

const planCard = (page, name) => page.locator('#plans article').filter({
    has: page.getByRole('heading', { name, exact: true })
});

test('billing expiry allows a merchant renewal request and only reviewed payment restores the paid tier', options, async t => {
    const { ctx, term, page, visit, expire } = await setup(t);
    await expire();
    await visit('billing');
    await page.getByText('Store access is restricted for billing', { exact: true }).waitFor();
    const quote = await request(page, '/api/admin/billing/invoices', 'POST',
        () => planCard(page, 'Pro').getByRole('button', { name: 'Choose plan' }).click(), 201);
    const invoice = quote.data;
    assert.equal(invoice.planName, 'Pro');
    await page.getByLabel('Transaction ID', { exact: true }).fill('synthetic-' + invoice.id);
    const payment = await request(page, '/invoices/' + invoice.id + '/submit-payment', 'POST',
        () => page.getByRole('button', { name: 'Submit for verification' }).click(), 201);
    await page.getByText('Payment is being reviewed', { exact: true }).waitFor();
    await page.getByText(/New sales remain paused/).waitFor();
    assert.ok((await term()).restrictions.billing);
    const admin = ctx.superAdminClient();
    assert.equal((await admin.unsafePost('/api/auth/step-up', { password: DEFAULT_PASSWORD })).status, 200);
    const path = '/api/super-admin/billing/payments/' + payment.data.id + '/verify';
    assert.equal((await admin.unsafePatch(path, {})).status, 200);
    await page.reload();
    await planCard(page, 'Pro').getByRole('button', { name: 'Renew current plan' }).waitFor();
    const renewed = await term();
    assert.equal(renewed.status, 'active');
    assert.equal(renewed.restrictions.billing, false);
    assert.equal(String(renewed.lastPaidInvoiceId), invoice.id);
});

test('scheduled downgrade keeps the merchant choice and pages through reversible archival', options, async t => {
    const { ctx, shop, term, page, visit } = await setup(t);
    await VendorPlan.updateOne({ slug: 'growth' }, { $set: { 'limits.productCount': 1, productLimit: 1 } });
    const other = await createProduct({ shop, title: 'Extra product', slug: 'extra' });
    const kept = ctx.data.products.productA.product;
    await visit('billing');
    await planCard(page, 'Growth').getByRole('button', { name: 'Schedule downgrade' }).click();
    const chooser = page.getByRole('dialog');
    await chooser.getByText('Choose products to keep active').waitFor();
    await chooser.getByRole('checkbox', { name: /Extra product/ }).uncheck();
    await chooser.getByRole('checkbox', { name: /Shop A Product/ }).check();
    await request(page, '/api/admin/billing/downgrade/schedule', 'POST',
        () => page.getByRole('button', { name: 'Confirm scheduled downgrade' }).click(), 202);
    await page.getByText('Downgrade to Growth is scheduled', { exact: true }).waitFor();
    assert.equal(await planCard(page, 'Pro').getByRole('button', { name: 'Renew current plan' }).isEnabled(), false);
    const prior = await term();
    assert.equal(prior.activePlanSlug, 'pro');
    assert.deepEqual(prior.reconciliation.retainedProductIds.map(String), [String(kept._id)]);
    assert.equal((await processDueDowngrades({ now: new Date(+prior.currentPeriodEnd - 1) })).processed, 0);
    assert.equal((await processDueDowngrades({ now: prior.currentPeriodEnd })).completed, 1);
    let work;
    for (let i = 0; i < 20; i++) {
        work = await executePendingSubscriptionReconciliation({ subscriptionId: prior._id });
        assert.ok(work, 'Each remaining stage must be eligible');
        if (work?.status === 'completed') break;
    }
    assert.equal(work?.status, 'completed');
    assert.equal(work.operationId, prior.reconciliation.operationId);
    assert.equal((await Product.findById(kept._id)).status, 'Published');
    assert.ok((await Product.findById(other.product._id)).planArchive.active);
    assert.equal(await Product.countDocuments({ shop_id: shop._id }), 2);
    await page.reload();
    await planCard(page, 'Growth').getByRole('button', { name: 'Renew current plan' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Cancel downgrade' }).count(), 0);
});

test('a full catalog shows the quota refusal and offers no import commit', options, async t => {
    const { page, visit, shop } = await setup(t);
    await VendorPlan.updateOne({ slug: 'pro' }, { $set: { 'limits.productCount': 1, productLimit: 1 } });
    await visit('catalog-tools');
    await page.getByRole('button', { name: 'Import / Export', exact: true }).click();
    await page.getByLabel('Choose catalog CSV').setInputFiles({ name: 'quota.csv', mimeType: 'text/csv',
        buffer: Buffer.from('title,sellingPrice,buyingPrice\nOver quota,100,50') });
    const refusal = await request(page, '/api/admin/products/bulk-import', 'POST',
        () => page.getByRole('button', { name: 'Validate rows' }).click(), 403);
    assert.match(refusal.error, /limit|remaining product slots/i);
    await page.getByText(refusal.error, { exact: true }).first().waitFor();
    assert.equal(await page.getByRole('button', { name: /Apply 1 new products/ }).count(), 0);
    assert.equal(await Product.countDocuments({ shop_id: shop._id }), 1);
});

test('an existing accepted order remains cancellable in the merchant workspace after billing expiry', options, async t => {
    const { page, visit, ctx, shop, expire } = await setup(t);
    const item = ctx.data.products.productA;
    const payload = await addCheckoutProof({ shop, payload: {
        ...makeCheckoutPayload(item), idempotencyKey: randomUUID()
    } });
    const created = await ctx.client().unsafePost('/api/public/orders', payload);
    assert.equal(created.status, 201);
    const id = created.body.orderId;
    const stock = async () => (await Product.findById(item.product._id)).variants.id(item.variant._id).stock;
    const previous = await stock();
    await expire();
    await visit('orders');
    await page.getByRole('button', { name: 'View order ' + id.slice(-6).toUpperCase() }).click();
    await page.getByText('Cancel order', { exact: true }).click();
    await page.getByLabel('Cancellation reason').fill('Fixture buyer cancellation');
    await request(page, '/api/admin/orders/' + id + '/cancel', 'PATCH',
        () => page.getByRole('button', { name: 'Confirm cancellation' }).click(), 200);
    assert.equal((await Order.findById(id)).status, 'Cancelled');
    assert.equal(await stock(), previous + 1);
    assert.equal(await InventoryLog.countDocuments({ referenceId: id, type: 'CANCEL' }), 1);
});
