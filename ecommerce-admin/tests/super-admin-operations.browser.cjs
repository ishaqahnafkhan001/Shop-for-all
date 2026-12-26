const test = require('node:test');
const assert = require('node:assert/strict');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, createIdentity } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const AbuseReport = require('../../ecommerce-backend/backend/models/AbuseReport');
const Job = require('../../ecommerce-backend/backend/models/Job');
const Shop = require('../../ecommerce-backend/backend/models/Shop');
const Subscription = require('../../ecommerce-backend/backend/models/Subscription');

test('Super Admin operational queues, monitoring and audited decisions', { timeout: 100000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const { shopA, shopB } = ctx.data.shops;
    const primary = ctx.superAdminClient();
    assert.equal((await primary.unsafePost('/api/auth/step-up', {
        password: ctx.data.identities.superAdmin.password
    })).status, 200);
    const auditor = await createIdentity({ shop: null, email: 'auditor@launch.example.com', role: 'SecurityAuditor',
        platformRole: 'SecurityAuditor', fullName: 'Launch Auditor' });
    const auditorClient = ctx.makeAuthedClient(auditor);
    assert.equal((await auditorClient.get('/api/super-admin/alerts')).status, 200);
    assert.equal((await auditorClient.get('/api/super-admin/sessions')).status, 403);
    await Job.create({ shop_id: shopA._id, queue: 'fixture', name: 'Synthetic check',
        status: 'running', inputFingerprint: 'fixture-only', idempotencyKey: 'fixture-job',
        lockedAt: new Date(Date.now() - 3600000), lockId: 'expired-fixture' });
    await Subscription.updateOne({ shopId: shopA._id }, { $set: { planWork: {
        status: 'failed', operationId: 'work-123', stage: 'selection', attempts: 6, processed: 3, createdAt: new Date()
    } } });
    await AbuseReport.create([
        { shop_id: shopA._id, reason: 'Open fixture case' },
        { shop_id: shopB._id, reason: 'Closed fixture case', status: 'Resolved' }
    ]);
    await Shop.updateOne({ _id: shopA._id }, { $set: { customDomain: {
        domain: 'pending.example.com', status: 'RoutingPending', ownershipVerified: true,
        dnsTarget: 'target.example.com'
    } } });
    await Shop.updateOne({ _id: shopB._id }, { $set: { customDomain: {
        domain: 'inactive.example.com', status: 'Verified', ownershipVerified: true, routingVerified: true, planInactive: true
    } } });
    const stale = await primary.unsafePatch('/api/super-admin/domains/' + shopA._id, {
        status: 'Verified', expectedDomain: 'old.example.com', reason: 'Stale domain review'
    });
    assert.equal(stale.status, 409);

    const browser = await openBrowser(fixture, ctx);
    const session = await browser.newContext();
    await session.addCookies([{ name: 'token', value: primary.jar.token, domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
    const page = await session.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const visit = path => page.goto(fixture.origin + '/super-admin/' + path);
    const navigate = name => page.getByRole('navigation', { name: 'Platform navigation' })
        .getByRole('link', { name, exact: true }).click();
    const confirm = async name => {
        const dialog = page.getByRole('dialog');
        await dialog.locator('textarea').fill('Reviewed isolated fixture');
        await dialog.getByRole('button', { name, exact: true }).click();
        await dialog.waitFor({ state: 'hidden' });
    };

    await visit('jobs');
    const job = page.getByRole('row').filter({ hasText: 'Synthetic check' });
    await job.getByRole('button', { name: 'Release' }).click();
    await confirm('Release stale lock');
    await job.getByRole('button', { name: 'Retry' }).click();
    await confirm('Queue retry');
    await job.getByText('queued', { exact: true }).waitFor();
    await job.getByRole('button', { name: 'Cancel' }).click();
    await confirm('Cancel job');
    await job.getByText('cancelled', { exact: true }).waitFor();
    await page.getByLabel('Status', { exact: true }).selectOption('dead');
    await page.getByText('No background jobs match these filters.').waitFor();

    await navigate('Reconciliation');
    await page.getByText('No reconciliation match these filters.').waitFor();
    assert.equal(await page.getByLabel('Status', { exact: true }).inputValue(), 'all');
    await page.getByLabel('Shop ID').fill(String(shopA._id));
    await page.getByRole('button', { name: 'Review shop' }).click();
    await page.getByText(/Launch Shop A · No closure hold/).waitFor();
    for (const [name, notice] of [
        ['Pause new orders', 'New orders paused. Continue reviewing obligations.'],
        ['Release order hold', 'Closure hold released. Other restrictions may still apply.']
    ]) {
        await page.getByLabel('Reason for hold change').fill('Isolated review');
        page.once('dialog', dialog => dialog.accept());
        await page.getByRole('button', { name }).click();
        await page.getByText(notice).waitFor();
        await page.getByRole('button', { name: 'Review shop' }).click();
    }
    await page.getByText(/Launch Shop A · No closure hold · Revision 2/).waitFor();
    await page.getByLabel('Reconciliation scope').selectOption('work');
    await page.getByRole('button', { name: 'Retry reconciliation' }).click();
    await confirm('Queue retry');
    await page.locator('article').filter({ hasText: 'work-123' }).getByText('pending', { exact: true }).waitFor();
    await navigate('Shipping');
    await page.getByRole('heading', { name: 'Launch Shop B' }).waitFor();
    await navigate('Lifecycle Monitor');
    await page.getByRole('heading', { name: 'Worker leases' }).waitFor();

    await page.route('**/api/super-admin/alerts', route => route.abort());
    await visit('alerts/');
    await page.getByText('Platform Alerts could not be loaded. Refresh to try again.').waitFor();
    assert.equal(await page.getByText('healthy', { exact: true }).count(), 0);
    await page.unroute('**/api/super-admin/alerts');
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await page.getByText('failed Jobs', { exact: true }).waitFor();
    await navigate('Reports');
    await page.getByText('Net subscription receipts', { exact: true }).waitFor();
    await navigate('Settings');
    await page.getByText('AI usage review', { exact: true }).waitFor();
    await navigate('Feature Flags');
    await page.getByText('customDomain', { exact: true }).waitFor();
    await navigate('Sessions');
    await page.getByText('Your account').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Revoke sessions' }).count(), 1);
    await page.getByRole('button', { name: 'Revoke sessions' }).click();
    await confirm('Revoke sessions');
    await page.locator('article').filter({ hasText: 'Launch Auditor' }).getByText('Session generation 1').waitFor();
    assert.equal((await auditorClient.get('/api/super-admin/alerts')).status, 401);

    await visit('risk?status=Open');
    await page.getByRole('heading', { name: 'Open fixture case' }).waitFor();
    assert.equal(await page.getByText('Closed fixture case').count(), 0);
    await page.getByLabel('Status for Open fixture case').selectOption('Resolved');
    await confirm('Resolved');
    await page.getByText('No risk cases match these filters.').waitFor();

    await visit('domains?status=pending');
    await page.getByText('target.example.com', { exact: true }).waitFor();
    assert.equal(await page.getByText('inactive.example.com').count(), 0);
    await page.locator('article').filter({ hasText: 'pending.example.com' }).getByRole('combobox').selectOption('Verified');
    await page.getByRole('button', { name: 'Save domain' }).click();
    await confirm('Verify domain');
    await page.getByText('No domains found.').waitFor();
    await page.getByLabel('Domain status', { exact: true }).selectOption('all');
    await page.locator('article').filter({ hasText: 'inactive.example.com' }).getByText('Not ready', { exact: true }).waitFor();
    await page.locator('article').filter({ hasText: 'pending.example.com' }).getByText('Ready', { exact: true }).waitFor();
    await navigate('Audit Logs');
    await page.getByPlaceholder('Action filter').fill('domain.status_changed');
    await page.getByRole('row').filter({ hasText: 'domain.status_changed' }).getByRole('button', { name: 'View' }).click();
    await page.getByText('RoutingPending', { exact: true }).waitFor();
    await page.getByText('Verified', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
});
