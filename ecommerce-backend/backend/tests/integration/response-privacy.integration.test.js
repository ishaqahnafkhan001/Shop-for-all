'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext, createIdentity, DEFAULT_PASSWORD, InventoryLog } = require('../helpers/launchSafetyHarness');
const Notification = require('../../models/Notification');
const StaffPermission = require('../../models/StaffPermission');
const PlatformNotification = require('../../models/PlatformNotification');
const SupportTicket = require('../../models/SupportTicket');
const SupportMessage = require('../../models/SupportMessage');
const { createNotification } = require('../../services/notificationService');

const asPlatform = async (ctx, role) => {
    const identity = await createIdentity({
        email: role.toLowerCase() + '@launch.example.com', fullName: role + ' Tester', role, platformRole: role
    });
    return { ...identity, client: ctx.makeAuthedClient(identity) };
};
const ok = response => {
    assert.equal(response.status, 200);
    return response.body;
};
const excludes = (item, fields) => {
    for (const field of fields) assert.equal(Object.hasOwn(item, field), false, 'Unexpected field ' + field);
};

test('customer login and session refresh use public shop identity, merchant access remains available', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const client = ctx.client();
    const { customerA } = ctx.data.identities;
    const { shopA } = ctx.data.shops;
    const loggedIn = ok(await client.post('/api/auth/login', {
        email: customerA.email, password: DEFAULT_PASSWORD, subdomain: shopA.subdomain
    })).user;
    const refreshed = ok(await client.get('/api/auth/me?subdomain=' + shopA.subdomain)).user;
    for (const item of [loggedIn, refreshed]) {
        assert.equal(item.role, 'Customer');
        assert.equal(item.shop.subdomain, shopA.subdomain);
        assert.deepEqual(Object.keys(item.shop).sort(), ['_id', 'id', 'shopName', 'subdomain']);
        excludes(item, ['permissions', 'planAccess', 'effectiveFeatures', 'usage', 'staffNote', 'sessionVersion', 'account_id']);
    }
    const owner = ok(await ctx.vendorAClient().get('/api/auth/me')).user;
    assert.ok(owner.planAccess && owner.effectiveFeatures);
});

test('inventory-only staff see stock counts without buyer contacts, notes or foreign product titles', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops;
    const { customerA } = ctx.data.identities;
    const { productA: { product: productA }, productB: { product: productB } } = ctx.data.products;
    const staff = await createIdentity({
        email: 'inventory@launch.example.com', fullName: 'Inventory Reader', role: 'VendorStaff',
        shop: shopA, permissions: { inventoryRead: true, customers: false, orders: false }
    });
    for (const product of [productA, productB]) {
        await InventoryLog.create({
            shop_id: shopA._id, user: customerA.user._id, productId: product._id,
            variantId: product.variants[0]._id, type: 'ORDER', change: -2, note: customerA.email
        });
    }
    const logs = ok(await ctx.makeAuthedClient(staff).get('/api/admin/inventory/logs')).data;
    assert.ok(logs.some(row => row.productId?.title === productA.title && row.change === -2));
    assert.ok(!JSON.stringify(logs).includes(productB.title));
    for (const row of logs) excludes(row, ['user', 'email', 'note', 'reason', 'referenceId', 'idempotencyKey']);
});

test('inbox applies current topics to delivery, stale metadata, counts, filtering and mutations', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops;
    const { customerA, vendorB } = ctx.data.identities;
    const staff = await createIdentity({
        email: 'inbox@launch.example.com', fullName: 'Inbox Reader', role: 'VendorStaff',
        shop: shopA, permissions: { notifications: true, customers: false, orders: true }
    });
    const client = ctx.makeAuthedClient(staff);
    const base = '/api/admin/notifications';
    const event = {
        shop_id: shopA._id, title: customerA.email, message: customerA.email,
        metadata: { customerEmail: customerA.email, total: 4200 }
    };
    const targeted = { ...event, recipientUserIds: [staff.user._id, vendorB.user._id] };
    assert.equal((await createNotification({ ...targeted, type: 'customer' })).length, 0);
    const sent = await createNotification({ ...targeted, type: 'order' });
    assert.equal(sent.length, 1);
    assert.equal(String(sent[0].recipient_user_id), String(staff.user._id));
    assert.ok(!JSON.stringify(sent).includes(customerA.email));
    const stale = await Notification.create({ ...event, type: 'order', recipient_user_id: staff.user._id });
    const hidden = await Notification.create({ ...event, type: 'customer', recipient_user_id: staff.user._id });
    await Notification.create({ ...event, type: 'order', recipient_user_id: null });
    const rows = ok(await client.get(base)).data;
    assert.equal(rows.length, 2);
    assert.ok(rows.every(n => n.type === 'order' && n.title === 'Order update' && !n.metadata));
    assert.ok(!JSON.stringify(rows).includes(customerA.email));
    assert.equal(ok(await client.get(base + '/unread-count')).data.count, 2);
    assert.equal(ok(await client.get(base + '?type=customer')).data.length, 0);
    const acknowledged = ok(await client.unsafePatch(base + '/' + stale._id + '/read', {})).data;
    assert.ok(acknowledged.readAt && !acknowledged.metadata && !JSON.stringify(acknowledged).includes(customerA.email));
    assert.equal((await client.unsafePatch(base + '/' + hidden._id + '/read', {})).status, 404);
    await StaffPermission.updateOne({ _id: staff.grant._id }, { $set: { 'permissions.orders': false } });
    assert.equal((await client.get(base)).status, 401);
    staff.grant = await StaffPermission.findById(staff.grant._id);
    const limited = ctx.makeAuthedClient(staff);
    assert.equal(ok(await limited.get(base)).data.length, 0);
    assert.equal(ok(await limited.get(base + '/unread-count')).data.count, 0);
    assert.equal(ok(await limited.unsafePatch(base + '/read-all', {})).data.updatedCount, 0);
    assert.equal((await limited.unsafeDelete(base + '/' + stale._id)).status, 404);
});

test('shop directory readers cannot retrieve unrelated billing, risk, verification, audit or SuperAdmin events', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops;
    const support = await asPlatform(ctx, 'SupportAgent');
    const auditor = await asPlatform(ctx, 'SecurityAuditor');
    const admin = ctx.superAdminClient();
    const path = '/api/super-admin/shops';
    const item = path + '/' + shopA._id;
    const first = ok(await support.client.get(path)).data[0];
    const detail = ok(await support.client.get(item)).data;
    assert.equal(detail.shop.shopName, shopA.shopName);
    const forbidden = ['billing', 'verification', 'domain', 'owner', 'abuseReports', 'recentAuditLogs',
        'subscription', 'effectiveFeatures', 'plan', 'featureFlags', 'suspensionReason', 'customDomain'];
    for (const obj of [first, detail, detail.shop]) excludes(obj, forbidden);
    const read = ok(await auditor.client.get(item)).data;
    assert.ok(read.verification && Array.isArray(read.recentAuditLogs));
    excludes(read, ['billing', 'abuseReports', 'owner', 'domain']);
    const full = ok(await admin.get(item)).data;
    assert.ok(full.billing && full.verification && full.owner && full.abuseReports && full.recentAuditLogs);
    const event = await PlatformNotification.create({
        type: 'billing', title: 'Internal event', message: 'Restricted billing event',
        metadata: { marker: 'private billing payload' }
    });
    const inbox = '/api/super-admin/notifications';
    assert.equal(ok(await auditor.client.get(inbox)).data.length, 0);
    assert.equal((await auditor.client.unsafePatch(inbox + '/' + event._id + '/read', {})).status, 404);
    const own = ok(await admin.get(inbox)).data.find(row => row._id === String(event._id));
    assert.ok(own && !own.metadata);
    const overview = ok(await auditor.client.get('/api/super-admin/overview')).data;
    excludes(overview, ['subscriptionRevenue', 'approvedPayments', 'failedPayments', 'subscriptionsByPlan']);
});

test('support queue readers inherit assigned access, agents see only their own cases and no internal notes', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops;
    const agent = await asPlatform(ctx, 'SupportAgent');
    const lead = await asPlatform(ctx, 'SupportLead');
    const tech = await asPlatform(ctx, 'TechnicalSupport');
    const data = {
        shop_id: shopA._id, createdByUserId: ctx.data.identities.vendorA.user._id,
        subject: 'Fixture', description: 'Synthetic support ticket',
        status: 'assigned', diagnostics: { marker: 'private diagnostic data' }
    };
    const ticket = await SupportTicket.create({ ...data, ticketNumber: 'T-A', assignedTo: agent.user._id });
    const other = await SupportTicket.create({ ...data, ticketNumber: 'T-B', assignedTo: tech.user._id });
    await SupportMessage.create({
        ticketId: ticket._id, senderUserId: lead.user._id, body: 'Restricted internal note',
        isInternalNote: true, messageType: 'internal_note'
    });
    const base = '/api/support/tickets';
    const mine = ok(await agent.client.get(base)).data;
    assert.equal(mine.length, 1);
    assert.equal(mine[0].ticketNumber, ticket.ticketNumber);
    assert.equal((await agent.client.get(base + '/' + other.ticketNumber)).status, 404);
    const agentView = ok(await agent.client.get(base + '/' + ticket.ticketNumber)).data;
    assert.equal(agentView.messages.length, 0);
    assert.ok(!agentView.ticket.diagnostics);
    const dashboard = ok(await agent.client.get('/api/support/dashboard')).data;
    assert.equal(dashboard.counts.open, 1);
    assert.deepEqual(dashboard.staff, []);
    for (const reader of [lead, tech]) {
        assert.equal(ok(await reader.client.get(base)).data.length, 2);
        const detail = ok(await reader.client.get(base + '/' + ticket.ticketNumber)).data;
        assert.equal(detail.messages[0].body, 'Restricted internal note');
        assert.ok(!detail.ticket.diagnostics);
        assert.equal(ok(await reader.client.get('/api/support/dashboard')).data.counts.open, 2);
    }
});
