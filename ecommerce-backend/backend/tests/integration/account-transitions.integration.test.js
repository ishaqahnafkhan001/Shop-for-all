'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const test = require('node:test');
const { createLaunchSafetyContext, createIdentity, User, Account } = require('../helpers/launchSafetyHarness');
const { createMembershipArtifacts } = require('../../services/identityService');
const ShopMembership = require('../../models/ShopMembership');
const StaffPermission = require('../../models/StaffPermission');
const SupportStaffProfile = require('../../models/SupportStaffProfile');
const AuditLog = require('../../models/AuditLog');
const PlatformAuditLog = require('../../models/PlatformAuditLog');

const login = (client, { email, password }, options = {}) =>
    client.post('/api/auth/login', { email, password, ...options });
const addMembership = (identity, shop, role) => createMembershipArtifacts({
    account: identity.account, shopId: shop._id, role, fullName: identity.user.fullName,
    passwordHash: identity.account.passwordHash, permissions: { products: true }
});

// Include hidden fields, timestamps and security revisions in rollback and denial comparisons.
async function fingerprint() {
    const digest = createHash('sha256');
    for (const model of [User, Account, ShopMembership, StaffPermission, SupportStaffProfile, AuditLog, PlatformAuditLog]) {
        digest.update(JSON.stringify(await model.collection.find({}).sort({ _id: 1 }).toArray()));
    }
    return digest.digest('hex');
}
async function verifyRollback(t, model, mutate) {
    const before = await fingerprint();
    const fault = t.mock.method(model.prototype, 'save', async () => { throw new Error('Fixture write failed'); });
    try {
        assert.equal((await mutate()).status, 500);
    } finally {
        fault.mock.restore();
    }
    assert.equal(await fingerprint(), before);
}

test('admin login identifies eligible workspaces only after password verification and rechecks a selection', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { vendorA, customerA } = ctx.data.identities;
    const { shopA, shopB } = ctx.data.shops;
    const staff = await addMembership(vendorA, shopB, 'VendorStaff');
    const client = ctx.client();
    const invalid = await login(client, vendorA, { audience: 'admin', password: 'wrong-password' });
    assert.equal(invalid.status, 401);
    assert.ok(!invalid.body.workspaces && !invalid.cookies.token);
    const choices = await login(client, vendorA, { audience: 'admin' });
    assert.equal(choices.status, 200);
    assert.equal(choices.headers.get('cache-control'), 'no-store');
    assert.equal(choices.cookies.token, undefined);
    assert.deepEqual(choices.body, { requiresWorkspace: true, workspaces: [
        { subdomain: shopA.subdomain, shopName: shopA.shopName, role: 'VendorAdmin' },
        { subdomain: shopB.subdomain, shopName: shopB.shopName, role: 'VendorStaff' }
    ] });
    const selection = { audience: 'admin', subdomain: shopB.subdomain };
    const selected = await login(client, vendorA, selection);
    assert.ok(selected.cookies.token);
    assert.equal(selected.body.user.role, 'VendorStaff');
    assert.equal(selected.body.user.shopId, String(shopB._id));
    assert.equal((await client.get('/api/admin/customers')).status, 403);
    await ShopMembership.updateOne({ _id: staff.membership._id }, { $set: { status: 'Suspended' } });
    const obsolete = await login(ctx.client(), vendorA, selection);
    assert.equal(obsolete.status, 401);
    assert.equal(obsolete.cookies.token, undefined);
    assert.equal((await client.get('/api/admin/customers')).status, 401);
    assert.equal((await login(ctx.client(), vendorA, { audience: 'admin' })).body.user.shopId, String(shopA._id));
    await addMembership(customerA, shopB, 'VendorStaff');
    const mixed = await login(ctx.client(), customerA, { audience: 'admin' });
    assert.equal(mixed.body.user.shopId, String(shopB._id));
    assert.equal((await login(ctx.client(), customerA, { audience: 'admin', subdomain: shopA.subdomain })).status, 401);
});

test('customer state is a tenant-local, revisioned operation and old requests and sessions stay revoked', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { customerA, customerB } = ctx.data.identities;
    const { shopB } = ctx.data.shops;
    const other = await addMembership(customerA, shopB, 'Customer');
    const otherClient = ctx.client();
    assert.equal((await login(otherClient, customerA, { subdomain: shopB.subdomain, audience: 'customer' })).status, 200);
    const accountBefore = await Account.findById(customerA.account._id).lean();
    const original = ctx.customerAClient();
    const mine = '/api/storefront/launchshopa/my-orders';
    assert.equal((await original.get(mine)).status, 200);
    const path = '/api/admin/customers/' + customerA.user._id + '/status';
    const patch = body => ctx.vendorAClient().unsafePatch(path, body);
    const suspend = { status: 'Suspended', expectedRevision: 0 };
    const rows = await ctx.vendorAClient().get('/api/admin/customers?page=1');
    assert.equal(rows.status, 200);
    const row = rows.body.data.find(record => record._id === String(customerA.user._id));
    assert.equal(row.statusRevision, 0);
    assert.ok(!row.account_id && !row.membership_id);
    const initial = await fingerprint();
    for (const body of [{}, { status: 'Suspended' }, { ...suspend, status: 'toggle' },
        { ...suspend, expectedRevision: '0' }, { ...suspend, shop_id: shopB._id }, { ...suspend, $set: { role: 'VendorAdmin' } }]) {
        assert.equal((await patch(body)).status, 400);
    }
    assert.equal((await ctx.vendorBClient().unsafePatch(path, suspend)).status, 404);
    assert.equal((await ctx.staffAClient().unsafePatch(path, suspend)).status, 403);
    assert.equal((await ctx.vendorAClient().unsafePatch(path.replace(customerA.user._id, customerB.user._id), suspend)).status, 404);
    assert.equal(await fingerprint(), initial);
    await verifyRollback(t, AuditLog, () => patch(suspend));
    const attempts = await Promise.all([patch(suspend), patch(suspend)]);
    for (const result of attempts) {
        assert.equal(result.status, 200);
        assert.equal(result.body.statusRevision, 1);
    }
    const suspended = await fingerprint();
    assert.equal((await patch(suspend)).status, 200);
    assert.equal((await patch({ status: 'Active', expectedRevision: 0 })).status, 409);
    assert.equal(await fingerprint(), suspended);
    assert.equal((await original.get(mine)).status, 401);
    assert.equal((await otherClient.get('/api/storefront/launchshopb/my-orders')).status, 200);
    const activate = { status: 'Active', expectedRevision: 1 };
    const reactivate = await Promise.all([patch(activate), patch(activate)]);
    assert.deepEqual(reactivate.map(result => result.body.statusRevision), [2, 2]);
    assert.equal((await patch(suspend)).status, 409);
    assert.equal((await original.get(mine)).status, 401);
    const user = await User.findById(customerA.user._id);
    const membership = await ShopMembership.findById(customerA.membership._id);
    assert.equal(user.status, 'Active');
    assert.equal(membership.status, user.status);
    assert.equal(user.sessionVersion, customerA.user.sessionVersion + 2);
    assert.equal(membership.authRevision, customerA.membership.authRevision + 2);
    assert.equal(await AuditLog.countDocuments({ action: 'customer.status_updated' }), 2);
    assert.equal((await ShopMembership.findById(other.membership._id)).authRevision, other.membership.authRevision);
    assert.deepEqual(await Account.findById(customerA.account._id).lean(), accountBefore);
    const fresh = ctx.client();
    assert.equal((await login(fresh, customerA, { subdomain: 'launchshopa', audience: 'customer' })).status, 200);
    assert.equal((await fresh.get(mine)).status, 200);
});

test('missing and foreign customer links require review and never write to a foreign membership', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { customerA, customerB } = ctx.data.identities;
    const path = '/api/admin/customers/' + customerA.user._id + '/status';
    for (const membership_id of [customerB.membership._id, null]) {
        await User.updateOne({ _id: customerA.user._id }, { $set: { membership_id } });
        const before = await fingerprint();
        const denied = await ctx.vendorAClient().unsafePatch(path, { status: 'Suspended', expectedRevision: 0 });
        assert.equal(denied.status, 409);
        assert.equal(denied.body.code, 'IDENTITY_REVIEW_REQUIRED');
        assert.equal(await fingerprint(), before);
    }
});

async function createSupport(ctx, role) {
    const identity = await createIdentity({ role, platformRole: role, fullName: role, email: role.toLowerCase() + '@fixture.example.com' });
    const profile = await SupportStaffProfile.create({
        userId: identity.user._id, account_id: identity.account._id, supportRole: role
    });
    const client = ctx.client();
    assert.equal((await login(client, identity)).status, 200);
    return { ...identity, profile, client };
}

test('support permissions isolate capacity from privilege changes and atomic role/status changes revoke sessions', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const admin = ctx.client();
    assert.equal((await login(admin, ctx.data.identities.superAdmin)).status, 200);
    const lead = await createSupport(ctx, 'SupportLead');
    const agent = await createSupport(ctx, 'SupportAgent');
    const path = '/api/support/staff/' + agent.profile._id;
    const deactivate = { isActive: false, expectedRevision: 0 };
    const before = await fingerprint();
    assert.equal((await ctx.superAdminClient().unsafePatch(path, deactivate)).status, 403);
    assert.equal((await lead.client.unsafePatch(path, deactivate)).status, 403);
    assert.equal((await lead.client.unsafePatch(path + '/availability', { ...deactivate, manualStatus: 'away' })).status, 400);
    assert.equal((await lead.client.unsafePatch(path + '/capacity', { ...deactivate, supportRole: 'SupportLead' })).status, 400);
    assert.equal((await admin.unsafePatch(path, { ...deactivate, isActive: 'false' })).status, 400);
    assert.equal((await admin.unsafePatch(path, { ...deactivate, supportRole: 'SuperAdmin' })).status, 400);
    assert.equal(await fingerprint(), before);
    await verifyRollback(t, PlatformAuditLog, () => admin.unsafePatch(path, deactivate));
    assert.equal((await agent.client.get('/api/support/dashboard')).status, 200);
    assert.equal((await admin.unsafePatch(path, deactivate)).status, 200);
    const suspended = await fingerprint();
    assert.equal((await admin.unsafePatch(path, deactivate)).status, 200);
    assert.equal(await fingerprint(), suspended);
    assert.equal((await agent.client.get('/api/support/dashboard')).status, 401);
    assert.equal((await admin.unsafePatch(path, { isActive: true, expectedRevision: 0 })).status, 409);
    assert.equal((await admin.unsafePatch(path, { isActive: true, expectedRevision: 1 })).status, 200);
    assert.equal((await agent.client.get('/api/support/dashboard')).status, 401);
    const fresh = ctx.client();
    assert.equal((await login(fresh, agent)).status, 200);
    assert.equal((await fresh.get('/api/support/dashboard')).status, 200);
    const change = await admin.unsafePatch(path, { supportRole: 'TechnicalSupport', expectedRevision: 2 });
    assert.equal(change.status, 200);
    assert.equal((await fresh.get('/api/support/dashboard')).status, 401);
    assert.equal((await User.findById(agent.user._id)).role, 'TechnicalSupport');
    assert.equal((await Account.findById(agent.account._id)).platformRole, 'TechnicalSupport');
    assert.equal((await SupportStaffProfile.findById(agent.profile._id)).supportRole, 'TechnicalSupport');
    assert.equal((await lead.client.unsafePatch(path + '/capacity', { maximumActiveTickets: 8, expectedRevision: 3 })).status, 200);
    assert.equal((await lead.client.unsafePatch(path + '/availability', { manualStatus: 'away', expectedRevision: 4 })).status, 200);
    assert.equal(await PlatformAuditLog.countDocuments({ action: 'support.staff_updated' }), 5);
    await SupportStaffProfile.updateOne({ _id: agent.profile._id }, { $set: { userId: ctx.data.identities.customerA.user._id } });
    const crossLinked = await fingerprint();
    assert.equal((await admin.unsafePatch(path, { ...deactivate, expectedRevision: 5 })).status, 409);
    assert.equal(await fingerprint(), crossLinked);
});
