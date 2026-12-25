'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createIdentity, createLaunchSafetyContext, Order, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const BadgeApplication = require('../../ecommerce-backend/backend/models/BadgeApplication');
const PlatformNotification = require('../../ecommerce-backend/backend/models/PlatformNotification');

async function openPlatform(t) {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const browser = await openBrowser(fixture, ctx);
    const session = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const admin = ctx.superAdminClient();
    assert.equal((await admin.unsafePost('/api/auth/step-up', {
        password: ctx.data.identities.superAdmin.password
    })).status, 200);
    await session.addCookies([{ name: 'token', value: admin.jar.token, domain: 'localhost', path: '/', httpOnly: true }]);
    const page = await session.newPage();
    page.setDefaultTimeout(15000);
    return { page, ctx, browser, origin: fixture.origin };
}

test('Super Admin workspaces', { timeout: 150000 }, async t => {
    // Keep one frontend origin for the lifetime of the API's CORS configuration.
    const platform = await openPlatform(t);
    await t.test('each sidebar destination loads its workspace and API', () => checkRoutes(platform));
    await t.test('shop details distinguish missing data from an outage and recover without stale controls', () => checkShopRecovery(platform));
    await t.test('partial failures, older notifications and priority links', () => checkOverview(platform));
    await t.test('support drafts and messages stay with their ticket', () => checkSupport(platform));
    await t.test('moderators confirm their identity before a badge decision', () => checkBadgeReview(platform));
    await t.test('a read-only auditor sees permitted details and cannot modify a shop', () => checkAuditor(platform));
});

async function checkRoutes({ page, ctx, origin }) {
    const failures = [];
    page.on('pageerror', error => failures.push(error.message));
    page.on('response', response => {
        const path = new URL(response.url()).pathname;
        if (path.startsWith('/api/') && response.status() >= 400) failures.push([path, response.status()]);
    });
    const navigation = page.getByRole('navigation', { name: 'Platform navigation' });
    const main = page.getByRole('main');
    const destinations = [
        ['Shops', 'shops'],
        ['Subscriptions', 'billing/subscriptions', 'Billing dashboard'],
        ['Payments', 'billing/payments', 'Billing dashboard'],
        ['COD reconciliation', null],
        ['Invoices', 'billing/invoices', 'Billing dashboard'],
        ['Vendor Plans', 'plans'],
        ['Verification', 'vendor-verifications', 'Vendor Verifications'],
        ['Badges', 'badges', 'Trusted Badges'],
        ['Abuse & Risk', 'abuse-reports'],
        ['Domains', 'domains'],
        ['Shipping', 'shipping', 'Shipping Operations'],
        ['Background Jobs', 'jobs'],
        ['Reconciliation', 'reconciliations'],
        ['Lifecycle Monitor', 'lifecycle'],
        ['Alerts', 'alerts', 'Platform Alerts'],
        ['Announcements', 'announcements'],
        ['Support Center', '/support/tickets'],
        ['Feature Flags', 'registry'],
        ['Settings', 'settings', 'Platform Settings'],
        ['Roles & Permissions', 'roles'],
        ['Sessions', 'sessions', 'Platform Sessions'],
        ['Audit Logs', 'audit-logs', 'Platform Audit Logs'],
        ['Reports', 'reports', 'Platform Reports'],
        ['Platform Overview', 'overview']
    ];
    await page.goto(origin + '/super-admin');
    await main.getByRole('heading', { name: 'Platform Overview' }).waitFor();
    assert.equal(await navigation.getByRole('link').count(), destinations.length);
    for (const [name, endpoint, title = name] of destinations) {
        const path = endpoint?.startsWith('/') ? '/api' + endpoint : '/api/super-admin/' + endpoint;
        const loaded = endpoint && page.waitForResponse(response =>
            response.request().method() === 'GET' && new URL(response.url()).pathname === path);
        await navigation.getByRole('link', { name, exact: true }).click();
        if (loaded) assert.equal((await loaded).status(), 200, name);
        await main.getByRole('heading', { name: title, level: 1, exact: true }).waitFor();
        assert.equal(await navigation.locator('a[aria-current="page"]').innerText(), name);
        if (name === 'Shops') {
            const { shopA } = ctx.data.shops;
            await main.locator('a[href="/super-admin/shops/' + shopA._id + '"]').first().click();
            await main.getByRole('heading', { name: shopA.shopName, exact: true }).waitFor();
        }
    }
    assert.deepEqual(failures, []);
}

async function checkShopRecovery({ page, ctx, origin }) {
    const shopId = String(ctx.data.shops.shopA._id);
    const main = page.getByRole('main');
    const visit = () => page.goto(origin + '/super-admin/shops/' + shopId);
    const failOnce = status => page.route('**/api/super-admin/shops/' + shopId,
        route => route.fulfill({ status, json: { success: false } }), { times: 1 });
    await failOnce(404);
    await visit();
    await main.getByText('Shop detail not found.').waitFor();
    await failOnce(503);
    await visit();
    await main.getByRole('alert').filter({ hasText: 'Shop details could not be loaded' }).waitFor();
    assert.equal(await main.getByText('Shop detail not found.').count(), 0);
    await main.getByRole('button', { name: 'Try again' }).click();
    const feature = main.getByRole('button', { name: 'Homepage SEO' });
    await feature.waitFor();
    await page.route('**/api/super-admin/plans',
        route => route.fulfill({ status: 503, json: { success: false } }), { times: 1 });
    await feature.click();
    const dialog = page.getByRole('dialog', { name: 'Disable critical feature' });
    await dialog.getByLabel('Reason').fill('Testing recovery of shop controls');
    await dialog.getByRole('button', { name: 'Disable feature' }).click();
    await main.getByRole('alert').filter({ hasText: 'Plan and feature settings could not be loaded' }).waitFor();
    await main.getByRole('heading', { name: ctx.data.shops.shopA.shopName, exact: true }).waitFor();
    assert.equal(await feature.count(), 0);
    await main.getByRole('button', { name: 'Try again' }).click();
    await main.getByTitle('Click to enable the plan-allowed feature').filter({ hasText: 'Homepage SEO' }).waitFor();
    await feature.click();
    await main.getByTitle('Click to disable for this shop').filter({ hasText: 'Homepage SEO' }).waitFor();
}

async function checkOverview({ page, ctx, origin }) {
    await Shop.collection.insertMany([
        { shopName: 'Suspended store', subdomain: 'suspended-store', isActive: false, approvalStatus: 'Suspended' },
        { shopName: 'Pending store', subdomain: 'pending-store', isActive: false, approvalStatus: 'Pending' }
    ]);
    await Order.updateOne({ _id: ctx.data.orders.orderA._id }, { $set: { 'payment.status': 'Failed' } });
    await PlatformNotification.insertMany(Array.from({ length: 7 }, (_, index) => ({
        type: 'fixture', title: 'Update ' + index, message: 'Test event', createdAt: new Date(Date.now() - index * 1000)
    })));
    const main = page.getByRole('main');
    const refresh = () => main.getByRole('button', { name: 'Refresh', exact: true }).click();
    await page.route('**/api/super-admin/notifications?*', route => route.abort());
    await page.goto(origin + '/super-admin');
    await main.getByText(/Could not load notifications/).waitFor();
    const suspended = main.getByRole('link', { name: 'Suspended shops 1', exact: true });
    await suspended.waitFor();
    assert.equal(await suspended.getAttribute('href'), '/super-admin/shops?status=Suspended');
    await page.unroute('**/api/super-admin/notifications?*');
    await page.route('**/api/super-admin/overview', route => route.abort());
    await refresh();
    await main.getByText(/Could not load the platform overview/).waitFor();
    assert.equal(await main.getByText(/No urgent platform alerts/).count(), 0);
    assert.equal(await main.getByText('Total shops').count(), 0);
    await main.getByText('Notifications (7 unread)').waitFor();
    await main.getByRole('button', { name: 'Next' }).click();
    await main.getByText('Update 6', { exact: true }).waitFor();
    await main.getByRole('button', { name: 'Mark all read' }).click();
    await main.getByText('Notifications', { exact: true }).waitFor();
    assert.equal(await PlatformNotification.countDocuments({ readAt: null }), 0);
    await page.unroute('**/api/super-admin/overview');
    await refresh();
    await main.getByRole('link', { name: /Failed order payments/ }).click();
    await main.getByText(String(ctx.data.orders.orderA._id), { exact: true }).waitFor();
    await page.goBack();
    await suspended.click();
    await main.getByText('Suspended store', { exact: true }).first().waitFor();
    assert.equal(await main.getByText('Pending store', { exact: true }).count(), 0);
}

async function checkSupport({ page, ctx, origin }) {
    const vendorA = ctx.vendorAClient();
    const vendorB = ctx.vendorBClient();
    const create = async (client, subject) => {
        const response = await client.unsafePost('/api/admin/support/tickets', {
            subject, description: 'Please help with this shop configuration.', category: 'products'
        });
        assert.equal(response.status, 201);
        return response.body.data.ticketNumber;
    };
    const a = await create(vendorA, 'First shop request');
    const b = await create(vendorB, 'Second shop request');
    await page.goto(origin + '/super-admin/support');
    const open = async (number, subject) => {
        await page.getByRole('button', { name: new RegExp(number) }).click();
        await page.getByRole('heading', { name: subject, exact: true }).waitFor();
    };
    const reply = page.getByPlaceholder('Write a reply');
    const note = page.getByPlaceholder('Internal note, hidden from vendor');
    const summary = page.getByPlaceholder('Resolution summary');
    await open(a, 'First shop request');
    await reply.fill('First shop reply');
    await note.fill('Private first shop note');
    await summary.fill('First shop resolution');
    await open(b, 'Second shop request');
    for (const input of [reply, note, summary]) assert.equal(await input.inputValue(), '');
    await open(a, 'First shop request');
    await page.getByRole('button', { name: 'Add internal note' }).click();
    await page.getByText('Private first shop note', { exact: true }).waitFor();
    assert.equal(await reply.inputValue(), 'First shop reply');
    await page.getByRole('button', { name: 'Send reply' }).click();
    await page.getByText('First shop reply', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'In progress' }).click();
    await page.getByText('Status changed to in_progress.', { exact: true }).waitFor();
    const view = async (client, number) => {
        const response = await client.get('/api/admin/support/tickets/' + number);
        assert.equal(response.status, 200);
        return response.body.data.messages.map(message => message.body);
    };
    const messages = await view(vendorA, a);
    assert.ok(messages.includes('First shop reply'));
    assert.ok(!messages.includes('Private first shop note'));
    assert.ok(!messages.includes('First shop resolution'));
    await page.getByRole('button', { name: 'Mark resolved' }).click();
    await page.getByText('First shop resolution', { exact: true }).waitFor();
    assert.ok((await view(vendorA, a)).includes('First shop resolution'));
    assert.ok(!(await view(vendorB, b)).some(body => body.includes('First shop')));
}

async function openAs({ browser, ctx }, role) {
    const identity = await createIdentity({
        shop: null, email: role.toLowerCase() + '@launch.example.com',
        role, platformRole: role, fullName: 'Fixture ' + role
    });
    const session = await browser.newContext();
    const client = ctx.makeAuthedClient(identity);
    await session.addCookies([{ name: 'token', value: client.jar.token, domain: 'localhost', path: '/', httpOnly: true }]);
    const page = await session.newPage();
    page.setDefaultTimeout(12000);
    return { page, identity };
}

async function checkBadgeReview(platform) {
    const { page, identity } = await openAs(platform, 'TrustModerator');
    const record = await BadgeApplication.create({
        shopId: platform.ctx.data.shops.shopA._id, status: 'pending_super_admin_review'
    });
    const url = platform.origin + '/super-admin';
    await page.route('**/api/super-admin/badges?*', route => route.abort());
    await page.goto(url);
    await page.waitForURL(url + '/badges');
    await page.getByText(/Badge applications could not be loaded/).waitFor();
    assert.equal(await page.getByText(/No badge applications/).count(), 0);
    await page.unroute('**/api/super-admin/badges?*');
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await page.getByRole('button', { name: 'Review', exact: true }).click();
    await page.getByRole('button', { name: 'Reject', exact: true }).click();
    const reason = page.getByLabel('Reason', { exact: true });
    const decision = page.getByRole('button', { name: 'Reject request' });
    await reason.fill('Incomplete sales history');
    await decision.click();
    const confirm = page.getByRole('dialog', { name: 'Confirm your identity' });
    const password = confirm.getByLabel('Password', { exact: true });
    await password.fill('cancelled entry');
    await password.press('Escape');
    await confirm.waitFor({ state: 'hidden' });
    assert.equal(await reason.inputValue(), 'Incomplete sales history');
    await decision.click();
    assert.equal(await password.inputValue(), '');
    await password.fill(identity.password);
    await confirm.getByRole('button', { name: 'Confirm identity' }).click();
    await confirm.waitFor({ state: 'hidden' });
    assert.equal((await BadgeApplication.findById(record._id)).status, 'pending_super_admin_review');
    await decision.click();
    await page.getByRole('row').filter({ hasText: 'Launch Shop A' }).getByText('rejected').waitFor();
    assert.equal((await BadgeApplication.findById(record._id)).superAdminReason, 'Incomplete sales history');
}

async function checkAuditor(platform) {
    const { page } = await openAs(platform, 'SecurityAuditor');
    const url = platform.origin + '/super-admin';
    await page.goto(url + '/billing');
    await page.waitForURL(url);
    const main = page.getByRole('main');
    await main.getByText('Total shops', { exact: true }).waitFor();
    assert.equal(await main.getByText(/Net subscription receipts|Subscriptions by plan|Notifications/).count(), 0);
    await page.goto(url + '/shops/' + platform.ctx.data.shops.shopA._id);
    await main.getByRole('heading', { name: 'Launch Shop A' }).waitFor();
    assert.equal(await main.getByRole('button', { name: 'Suspend' }).count(), 0);
    assert.equal(await main.getByText('Plan and Feature Flags').count(), 0);
}
