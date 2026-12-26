'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, DEFAULT_PASSWORD } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Payment = require('../../ecommerce-backend/backend/models/PaymentTransaction');
const Campaign = require('../../ecommerce-backend/backend/models/CustomerEmailCampaign');

test('Shop recovery pages pending billing and shows interrupted campaigns without order hold controls', { timeout: 120000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const shopId = ctx.data.shops.shopA._id;
    const payments = await Payment.insertMany(Array.from({ length: 26 }, () => ({
        shopId, invoiceId: new Payment.base.Types.ObjectId(), amount: 100, provider: 'manual_bank',
        transactionId: randomUUID(), status: 'pending'
    })));
    const campaign = await Campaign.create({
        shopId, sentBy: ctx.data.identities.vendorA.user._id, type: 'plain', status: 'needs_attention',
        subject: 'Synthetic campaign', message: 'Fixture'
    });
    const admin = ctx.superAdminClient();
    assert.equal((await admin.unsafePost('/api/auth/step-up', { password: DEFAULT_PASSWORD })).status, 200);
    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext();
    await context.addCookies([{ name: 'token', value: admin.jar.token, domain: 'localhost', path: '/',
        httpOnly: true, sameSite: 'Lax' }]);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    await page.goto(fixture.origin + '/super-admin/reconciliations');
    const recovery = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Shop recovery' }) });
    const area = recovery.getByLabel('Review area');
    const review = recovery.getByRole('button', { name: 'Review shop' });
    const next = recovery.getByRole('button', { name: 'Next records' });
    const hold = recovery.getByRole('button', { name: /Pause new orders|Release order hold/ });
    const checkReferences = async (rows, reason) => {
        const refs = rows.map(row => String(row._id));
        await recovery.getByText(refs[0], { exact: true }).waitFor();
        assert.deepEqual(await recovery.locator('li code').allTextContents(), refs);
        assert.equal(await recovery.getByText(reason, { exact: true }).count(), rows.length);
        assert.equal(await hold.count(), 0);
        assert.equal(await recovery.getByLabel('Reason for hold change').count(), 0);
    };

    await recovery.getByLabel('Shop ID').fill(String(shopId));
    await review.click();
    await hold.waitFor();
    await area.selectOption('payments');
    await review.click();
    await checkReferences(payments.slice(0, 25), 'Pending billing review');
    await next.click();
    await checkReferences(payments.slice(25), 'Pending billing review');
    assert.equal(await next.count(), 0);
    await area.selectOption('campaigns');
    await review.click();
    await checkReferences([campaign], 'Check campaign delivery status');
    assert.equal(await next.count(), 0);
});
