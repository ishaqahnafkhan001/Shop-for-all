'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');

test('verified operators select a workspace and explicitly suspend and restore a customer in that shop', { timeout: 150000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const { shopA, shopB } = ctx.data.shops;
    const { vendorA, customerA } = ctx.data.identities;
    const { createMembershipArtifacts } = require('../../ecommerce-backend/backend/services/identityService');
    await createMembershipArtifacts({
        account: vendorA.account, shopId: shopB._id, role: 'VendorStaff', fullName: vendorA.user.fullName,
        passwordHash: vendorA.account.passwordHash, permissions: { products: true }
    });

    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(fixture.origin + '/login');
    await page.locator('#email').fill(vendorA.email);
    await page.locator('#password').fill(vendorA.password);
    await page.locator('button[type="submit"]').click();
    const selector = page.getByRole('combobox', { name: 'Workspace' });
    await selector.waitFor();
    assert.equal(await selector.locator('option').count(), 3);
    assert.equal((await context.cookies()).some(cookie => cookie.name === 'token'), false);
    await selector.selectOption(shopA.subdomain);
    await page.getByRole('button', { name: 'Open workspace' }).click();
    await page.waitForURL(fixture.origin + '/dashboard');
    const token = (await context.cookies()).find(cookie => cookie.name === 'token');
    assert.ok(token?.httpOnly);
    await page.goto(fixture.origin + '/dashboard/customers');
    const action = verb => page.getByRole('button', { name: verb + ' shop access for ' + customerA.user.fullName });
    const original = ctx.customerAClient();
    const mine = '/api/storefront/launchshopa/my-orders';
    assert.equal((await original.get(mine)).status, 200);
    await action('Suspend').waitFor();
    for (const [verb, status, expectedRevision] of [['Suspend', 'Suspended', 0], ['Reactivate', 'Active', 1]]) {
        page.once('dialog', dialog => dialog.accept());
        const [response] = await Promise.all([
            page.waitForResponse(res => res.url().endsWith('/api/admin/customers/' + customerA.user._id + '/status') &&
                res.request().method() === 'PATCH'),
            action(verb).click()
        ]);
        assert.equal(response.status(), 200);
        assert.deepEqual(response.request().postDataJSON(), { status, expectedRevision });
        assert.equal((await original.get(mine)).status, 401);
    }
    await action('Suspend').waitFor();
    await context.close();
});
