'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext, DEFAULT_PASSWORD, createIdentity } = require('../helpers/launchSafetyHarness');
const { evaluateUsageWarnings } = require('../../services/billing/subscriptionWarningService');
const { initializeSubscriptionEventHandlers } = require('../../services/billing/subscriptionEventHandlers');
const { getActivityLogCutoff, cleanupExpiredActivityLogs } = require('../../services/billing/activityLogRetentionService');
const { readSupportQueue } = require('../../services/support/supportAssignmentService');
const SupportTicket = require('../../models/SupportTicket');
const AuditLog = require('../../models/AuditLog');

test('B09 fresh staff login and restoration expose the same scoped permissions', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const client = ctx.client();
    const { staffA } = ctx.data.identities;
    const login = await client.post('/api/auth/login', { email: staffA.email, password: DEFAULT_PASSWORD });
    assert.equal(login.status, 200);
    const session = await client.get('/api/auth/me');
    assert.equal(session.status, 200);
    assert.deepEqual(login.body.user.permissions, session.body.user.permissions);
    assert.equal(login.body.user.permissions.products, true);
    assert.equal(login.body.user.permissions.settings, false);
});

test('B10 and B11 a quota jump creates distinct, idempotent staff notices and read counts reconcile', async t => {
    const ctx = await createLaunchSafetyContext(t);
    initializeSubscriptionEventHandlers();
    const shopId = ctx.data.shops.shopA._id;
    const vendor = ctx.vendorAClient();
    const usage = { staff: { used: 10, limit: 10 } };
    const notices = '/api/admin/notifications';
    await vendor.unsafePatch(notices + '/read-all', {});
    for (let i = 0; i < 2; i++) await evaluateUsageWarnings({ shopId, planKey: 'pro', usage });
    const rows = (await vendor.get(notices)).body.data.filter(row => row.message.includes('10/10 staff'));
    assert.equal(rows.length, 3);
    assert.equal(new Set(rows.map(row => row.message)).size, 3);
    const unread = async () => (await vendor.get(notices + '/unread-count')).body.data.count;
    const start = await unread();
    assert.ok(start >= 3);
    assert.equal((await vendor.unsafePatch(notices + '/' + rows[0]._id + '/read', {})).status, 200);
    assert.equal(await unread(), start - 1);
    assert.equal((await vendor.unsafePatch(notices + '/read-all', {})).status, 200);
    assert.equal(await unread(), 0);
});

test('B12 urgency then service tier sort before pagination and preserve agent scope', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { vendorA, staffA } = ctx.data.identities;
    const ticket = {
        shop_id: ctx.data.shops.shopA._id, createdByUserId: vendorA.user._id,
        subject: 'Synthetic queue', description: 'Verify sort order and scope', status: 'unassigned'
    };
    await SupportTicket.insertMany(Array.from({ length: 26 }, (_, i) => ({ ...ticket, ticketNumber: 'STD-' + i })));
    await SupportTicket.create({ ...ticket, ticketNumber: 'NEW', prioritySupport: true });
    await SupportTicket.create({ ...ticket, ticketNumber: 'URGENT', priority: 'high' });
    await SupportTicket.create({ ...ticket, ticketNumber: 'CRITICAL', priority: 'critical', assignedTo: staffA.user._id });
    const top = await readSupportQueue({ shop_id: ticket.shop_id }, 0, 3);
    assert.deepEqual(top.map(row => row.ticketNumber), ['CRITICAL', 'URGENT', 'NEW']);
    const scoped = await readSupportQueue({ assignedTo: String(staffA.user._id) }, 0, 10);
    assert.deepEqual(scoped.map(row => row.ticketNumber), ['CRITICAL']);
});

test('B13 authenticated customer history is minimal and scoped by shop, customer and account', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const path = '/api/storefront/' + shop.subdomain + '/privacy/data-requests';
    const client = ctx.customerAClient();
    const request = await client.unsafePost(path, { type: 'export', note: 'Private note' });
    assert.equal(request.status, 201);
    const mine = await client.get(path);
    assert.equal(mine.status, 200);
    assert.deepEqual(mine.body.data, [request.body.data]);
    assert.deepEqual(Object.keys(mine.body.data[0]).sort(), ['_id', 'requestedAt', 'status', 'type']);
    const second = await createIdentity({ shop, fullName: 'Another shopper', email: 'other@launch.example.com', role: 'Customer' });
    const theirs = await ctx.makeAuthedClient(second).get(path + '?customer_id=' + ctx.data.identities.customerA.user._id);
    assert.equal(theirs.status, 200);
    assert.deepEqual(theirs.body.data, []);
    for (const actor of [ctx.vendorAClient(), ctx.customerBClient(), ctx.client()]) {
        assert.ok([401, 403, 404].includes((await actor.get(path)).status));
    }
});

test('Pro retention keeps exactly 45 days, hides older entries and prunes only expired rows', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop_id = ctx.data.shops.shopA._id;
    const now = new Date();
    const cutoff = getActivityLogCutoff(45, now).getTime();
    const action = 'retention.fixture';
    await AuditLog.insertMany([-1, 0, 60000].map(delta => ({
        shop_id, action, entityType: 'Product', entityLabel: String(delta), createdAt: new Date(cutoff + delta)
    })));
    const result = await ctx.vendorAClient().get('/api/admin/audit-logs?action=' + action);
    assert.equal(result.status, 200);
    assert.equal(result.body.retention.days, 45);
    assert.deepEqual(result.body.data.map(row => row.entityLabel), ['60000']);
    await cleanupExpiredActivityLogs({ now });
    const kept = await AuditLog.find({ shop_id, action }).sort({ createdAt: 1 }).lean();
    assert.deepEqual(kept.map(row => row.entityLabel), ['0', '60000']);
});
