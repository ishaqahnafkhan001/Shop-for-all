'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext } = require('../helpers/launchSafetyHarness');
const User = require('../../models/User');
const Account = require('../../models/Account');
const Membership = require('../../models/ShopMembership');
const StaffPermission = require('../../models/StaffPermission');
const { DEFAULT_STAFF_PERMISSIONS } = require('../../config/staffPermissions');
const StaffInvitation = require('../../models/StaffInvitation');
const SupportStaffInvitation = require('../../models/SupportStaffInvitation');
const SupportStaffProfile = require('../../models/SupportStaffProfile');
const VendorPlan = require('../../models/VendorPlan');
const password = 'Synthetic123!';
const acceptRoute = '/api/auth/staff-invitations/accept';
const inspectRoute = '/api/auth/staff-invitations/inspect';
function inbox(t) {
    const tokens = [];
    t.mock.method(require('../../services/mail/mailService'), 'sendMail', async ({ text }) => {
        tokens.push(text.match(/#token=([A-Za-z0-9_-]{43})/)[1]);
    });
    return tokens;
}
async function issue(client, tokens, data = payload()) {
    const result = await client.unsafePost('/api/admin/users', data);
    assert.equal(result.status, 201, JSON.stringify(result.body));
    assert.equal(result.body.invitation.status, 'pending');
    assert.equal(result.body.user, undefined);
    const token = tokens.at(-1);
    assert.ok(token);
    assert.ok(!JSON.stringify(result.body).includes(token));
    return token;
}
const payload = () => ({ fullName: 'Synthetic Staff', email: 'new-staff@example.com', role: 'VendorStaff', permissions: { ...DEFAULT_STAFF_PERMISSIONS, overview: true } });

test('staff creation, partial permissions, tenant isolation and safe staff listing through real routes', async t => {
    const ctx = await createLaunchSafetyContext(t), client = ctx.vendorAClient();
    const token = await issue(client, inbox(t));
    assert.equal(await Account.countDocuments({ email: payload().email }), 0);
    assert.equal((await ctx.client().unsafePost(inspectRoute, { token })).body.data.existing, false);
    const created = await ctx.client().unsafePost(acceptRoute, { token, password });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const id = created.body.user.id;
    const changed = await client.unsafePatch(`/api/admin/users/${id}/permissions`, { permissions: { orders: false } });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    assert.equal(changed.body.user.permissions.products, true);
    assert.equal(changed.body.user.permissions.orders, false);
    const invalid = await client.unsafePatch(`/api/admin/users/${id}/permissions`, { permissions: { orders: 'false' } });
    assert.equal(invalid.status, 400);
    const foreign = await ctx.vendorBClient().unsafePatch(`/api/admin/users/${id}`, { fullName: 'Changed name' });
    assert.equal(foreign.status, 404);
    const listing = await client.get('/api/admin/users');
    assert.equal(listing.status, 200);
    assert.ok(listing.body.every(user => user.role === 'VendorStaff' && !('password' in user) && !('account_id' in user)));
    const user = await User.findById(id).lean();
    assert.equal((await StaffPermission.findOne({ legacyUser_id: id }).lean()).permissions.orders, user.permissions.orders);
});

test('concurrent permission patches never silently lose unrelated changes', async t => {
    const ctx = await createLaunchSafetyContext(t), client = ctx.vendorAClient();
    const id = ctx.data.identities.staffA.user._id;
    const patches = [{ permissions: { products: false } }, { permissions: { orders: false } }];
    const responses = await Promise.all(patches.map(patch => client.unsafePatch(`/api/admin/users/${id}/permissions`, patch)));
    for (let index = 0; index < responses.length; index++) {
        assert.ok([200, 409].includes(responses[index].status), JSON.stringify(responses[index].body));
        if (responses[index].status === 409) assert.equal((await client.unsafePatch(`/api/admin/users/${id}/permissions`, patches[index])).status, 200);
    }
    const user = await User.findById(id).lean();
    assert.equal(user.permissions.products, false);
    assert.equal(user.permissions.orders, false);
    assert.deepEqual((await StaffPermission.findOne({ legacyUser_id: id }).lean()).permissions, user.permissions);
});

test('failed staff creation rolls back account, user, membership and permission records', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const count = async () => Promise.all([Account.countDocuments(), User.countDocuments(), Membership.countDocuments(), StaffPermission.countDocuments()]);
    const token = await issue(ctx.vendorAClient(), inbox(t));
    const before = await count();
    t.mock.method(StaffPermission, 'create', async () => { throw new Error('Synthetic permission-write failure'); });
    const result = await ctx.client().unsafePost(acceptRoute, { token, password });
    assert.equal(result.status, 500);
    assert.deepEqual(await count(), before);
    assert.equal(await StaffInvitation.countDocuments({ status: 'pending', consumedAt: null }), 1);
});

test('permission-write failure rolls back User and deactivation invalidates old sessions after reactivation', async t => {
    const ctx = await createLaunchSafetyContext(t), client = ctx.vendorAClient();
    const id = ctx.data.identities.staffA.user._id;
    const oldClient = ctx.staffAClient();
    const before = await User.findById(id).lean();
    const mocked = t.mock.method(StaffPermission, 'findOneAndUpdate', async () => { throw new Error('Synthetic permission-write failure'); });
    assert.equal((await client.unsafePatch(`/api/admin/users/${id}`, { permissions: { products: false } })).status, 500);
    assert.deepEqual((await User.findById(id).lean()).permissions, before.permissions);
    mocked.mock.restore();
    assert.equal((await client.unsafeDelete(`/api/admin/users/${id}`)).status, 200);
    assert.equal((await Membership.findById(before.membership_id).lean()).status, 'Suspended');
    assert.equal((await User.findById(id).lean()).sessionVersion, (before.sessionVersion || 0) + 1);
    const endpoint = '/api/admin/users/' + id;
    assert.equal((await client.unsafeDelete(endpoint)).status, 200);
    assert.equal((await User.findById(id)).statusRevision, 1);
    const restore = { status: 'Active', expectedRevision: 1 };
    assert.equal((await client.unsafePatch(endpoint, { status: 'Active' })).status, 400);
    assert.equal((await client.unsafePatch(endpoint, restore)).status, 200);
    assert.equal((await client.unsafePatch(endpoint, restore)).status, 200);
    assert.equal((await User.findById(id)).statusRevision, 2);
    assert.equal((await client.unsafePatch(endpoint, { status: 'Suspended', expectedRevision: 2 })).status, 200);
    assert.equal((await client.unsafePatch(endpoint, restore)).status, 409);
    assert.equal((await Membership.findById(before.membership_id)).status, 'Suspended');
    assert.equal((await client.unsafePatch(endpoint, { status: 'Active', expectedRevision: 3 })).status, 200);
    assert.equal((await oldClient.get('/api/admin/products')).status, 401);
});

test('invitation is bound to email, shop, existing account and purpose and grants no password control to the merchant', async t => {
    const ctx = await createLaunchSafetyContext(t), merchant = ctx.vendorAClient(), tokens = inbox(t);
    const owner = ctx.data.identities.vendorB;
    const hash = (await Account.findById(owner.account._id).select('+passwordHash')).passwordHash;
    const data = { ...payload(), email: owner.email };
    assert.equal((await merchant.unsafePost('/api/admin/users', { ...data, password: owner.password })).status, 400);
    const token = await issue(merchant, tokens, data);
    const stored = await StaffInvitation.findOne({ email: owner.email }).select('+tokenHash').lean();
    assert.ok(!JSON.stringify(stored).includes(token));
    assert.equal(stored.tokenHash.length, 64);
    const browser = ctx.client();
    assert.equal((await browser.unsafePost(inspectRoute, { token })).body.data.existing, true);
    assert.equal((await browser.unsafePost('/api/auth/support-invitations/accept', { token, password })).status, 404);
    assert.equal((await browser.unsafePost(acceptRoute, { token, password: owner.password, shop_id: owner.user.shop_id })).status, 400);
    assert.equal((await browser.unsafePost(acceptRoute, { token, password })).status, 403);
    assert.equal(await Membership.countDocuments({ account_id: owner.account._id }), 1);
    const joined = await browser.unsafePost(acceptRoute, { token, password: owner.password });
    assert.equal(joined.status, 201, JSON.stringify(joined.body));
    const user = await User.findById(joined.body.user.id);
    assert.equal(String(user.account_id), String(owner.account._id));
    assert.equal(String(user.shop_id), String(ctx.data.shops.shopA._id));
    assert.equal(await Membership.countDocuments({ account_id: owner.account._id }), 2);
    assert.equal((await Account.findById(owner.account._id).select('+passwordHash')).passwordHash, hash);
    assert.equal((await ctx.vendorBClient().get('/api/admin/users')).status, 200);
    assert.equal((await browser.unsafePost(acceptRoute, { token, password: owner.password })).status, 404);
});

test('reissue, expiration, failed delivery and inviter revocation all deny membership', async t => {
    const ctx = await createLaunchSafetyContext(t), merchant = ctx.vendorAClient(), tokens = inbox(t);
    const first = await issue(merchant, tokens);
    const expired = await issue(merchant, tokens);
    await StaffInvitation.updateOne({ status: 'pending' }, { $set: { expiresAt: new Date(0) } });
    for (const token of [first, expired]) assert.equal((await ctx.client().unsafePost(acceptRoute, { token, password })).status, 404);
    const token = await issue(merchant, tokens);
    const denied = t.mock.method(require('../../services/mail/mailService'), 'sendMail', async () => { throw Error('synthetic transport failure'); });
    assert.equal((await merchant.unsafePost('/api/admin/users', { ...payload(), email: 'delivery@example.com' })).status, 503);
    denied.mock.restore();
    assert.equal((await StaffInvitation.findOne({ email: 'delivery@example.com' })).status, 'revoked');
    const id = ctx.data.identities.vendorA.membership._id;
    for (const status of ['Suspended', 'Active']) {
        await Membership.updateOne({ _id: id }, { $set: { status } });
        assert.equal((await ctx.client().unsafePost(acceptRoute, { token, password })).status, 404);
    }
    assert.equal(await Account.countDocuments({ email: payload().email }), 0);
});

test('one invitation can create one staff membership even with concurrent acceptance', async t => {
    const ctx = await createLaunchSafetyContext(t), tokens = inbox(t);
    const token = await issue(ctx.vendorAClient(), tokens);
    const responses = await Promise.all([1, 2].map(() => ctx.client().unsafePost(acceptRoute, { token, password })));
    assert.deepEqual(responses.map(r => r.status).sort(), [201, 404]);
    const staff = await User.findOne({ email: payload().email });
    assert.equal(await Membership.countDocuments({ account_id: staff.account_id }), 1);
    assert.equal(await StaffPermission.countDocuments({ account_id: staff.account_id }), 1);
});

test('two invitations racing for one seat cannot exceed capacity and declined grants remain unconsumed', async t => {
    const ctx = await createLaunchSafetyContext(t), merchant = ctx.vendorAClient(), tokens = inbox(t);
    await VendorPlan.updateOne({ _id: ctx.data.plans.pro._id }, { $set: { 'limits.staffAccounts': 2, staffLimit: 2 } });
    await issue(merchant, tokens);
    await issue(merchant, tokens, { ...payload(), email: 'other-new@example.com' });
    const responses = await Promise.all(tokens.map(token => ctx.client().unsafePost(acceptRoute, { token, password })));
    assert.deepEqual(responses.map(r => r.status).sort(), [201, 403]);
    assert.equal(await User.countDocuments({ shop_id: ctx.data.shops.shopA._id, role: 'VendorStaff', status: 'Active' }), 2);
    const token = tokens[responses.findIndex(r => r.status === 403)];
    assert.equal((await ctx.client().unsafePost(acceptRoute, { token, password })).status, 403);
    assert.equal(await StaffInvitation.countDocuments({ status: 'pending', consumedAt: null }), 1);
});

test('support acceptance rolls back every write, checks issuer and consumes exactly once', async t => {
    const ctx = await createLaunchSafetyContext(t), tokens = inbox(t);
    const email = 'support-test@example.com';
    const client = ctx.superAdminClient();
    const issued = await client.unsafePost('/api/support/staff/invitations',
        { email, fullName: 'Synthetic Support', supportRole: 'SupportAgent' });
    assert.equal(issued.status, 201, JSON.stringify(issued.body));
    const token = tokens.at(-1);
    assert.ok(token);
    const acceptSupport = () => ctx.client().unsafePost('/api/auth/support-invitations/accept', { token, password });
    assert.equal((await ctx.client().unsafePost('/api/auth/support-invitations/inspect', { token })).body.data.email, email);
    assert.equal((await ctx.client().unsafePost(acceptRoute, { token, password })).status, 404);
    for (const Model of [Account, User, SupportStaffProfile]) {
        const failure = t.mock.method(Model, 'create', async () => { throw Error('Synthetic rollback'); });
        assert.equal((await acceptSupport()).status, 500);
        failure.mock.restore();
        assert.equal(await User.countDocuments({ email }), 0);
        assert.equal(await Account.countDocuments({ email }), 0);
        assert.equal(await SupportStaffProfile.countDocuments(), 0);
        assert.equal(await SupportStaffInvitation.countDocuments({ email, status: 'pending', consumedAt: null }), 1);
    }
    const responses = await Promise.all([acceptSupport(), acceptSupport()]);
    assert.deepEqual(responses.map(r => r.status).sort(), [201, 404]);
    const agent = await User.findOne({ email });
    assert.equal((await Account.findById(agent.account_id)).platformRole, 'SupportAgent');
    assert.equal(await SupportStaffProfile.countDocuments({ userId: agent._id, account_id: agent.account_id }), 1);
    assert.equal(await Membership.countDocuments({ account_id: agent.account_id }), 0);
    await client.unsafePost('/api/support/staff/invitations', { email: 'support2@example.com', fullName: 'Another Agent' });
    await Account.updateOne({ _id: ctx.data.identities.superAdmin.account._id }, { $set: { status: 'Suspended' } });
    assert.equal((await ctx.client().unsafePost('/api/auth/support-invitations/accept', { token: tokens[1], password })).status, 404);
});

test('authoritative staff grants survive stale user copies and missing grants deny edits', async t => {
    const ctx = await createLaunchSafetyContext(t), client = ctx.vendorAClient();
    const id = ctx.data.identities.staffA.user._id;
    await StaffPermission.updateOne({ legacyUser_id: id }, { $set: { 'permissions.products': false } });
    await User.updateOne({ _id: id }, { $set: { 'permissions.products': true } });
    const list = await client.get('/api/admin/users');
    assert.equal(list.status, 200);
    assert.equal(list.body.find(staff => staff._id === String(id)).permissions.products, false);
    const patch = () => client.unsafePatch('/api/admin/users/' + id + '/permissions', { permissions: { orders: false } });
    assert.equal((await patch()).body.user.permissions.products, false);
    assert.equal((await StaffPermission.findOne({ legacyUser_id: id })).permissions.products, false);
    await StaffPermission.deleteOne({ legacyUser_id: id });
    const before = await User.findById(id).lean();
    assert.equal((await patch()).status, 409);
    assert.equal((await client.get('/api/admin/users')).status, 409);
    assert.deepEqual(await User.findById(id).lean(), before);
    assert.equal(await StaffPermission.countDocuments({ legacyUser_id: id }), 0);
});

test('concurrent requests never reactivate against a previously observed revision', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const id = ctx.data.identities.staffA.user._id;
    const endpoint = '/api/admin/users/' + id;
    const set = (status, expectedRevision) => ctx.vendorAClient().unsafePatch(endpoint, { status, expectedRevision });
    const replies = await Promise.all([set('Suspended', 0), set('Suspended', 0)]);
    assert.ok(replies.some(reply => reply.status === 200));
    assert.ok(replies.every(reply => [200, 409].includes(reply.status)));
    assert.equal((await set('Active', 0)).status, 409);
    const user = await User.findById(id);
    assert.equal(user.statusRevision, 1);
    assert.equal(user.status, 'Suspended');
    assert.equal((await Membership.findById(user.membership_id)).status, user.status);
});

test('invitation proof key rotation permits a retained key and rejects retired keys', async t => {
    const ctx = await createLaunchSafetyContext(t), tokens = inbox(t);
    const token = await issue(ctx.vendorAClient(), tokens);
    const original = process.env.SFA_PROOF_KEYS;
    t.after(() => { process.env.SFA_PROOF_KEYS = original; });
    const next = require('node:crypto').randomBytes(32).toString('hex');
    process.env.SFA_PROOF_KEYS = JSON.stringify({ active: 'next', keys: { next, ...JSON.parse(original).keys } });
    assert.equal((await ctx.client().unsafePost(inspectRoute, { token })).status, 200);
    process.env.SFA_PROOF_KEYS = JSON.stringify({ active: 'next', keys: { next } });
    assert.equal((await ctx.client().unsafePost(acceptRoute, { token, password })).status, 404);
    assert.equal(await Account.countDocuments({ email: payload().email }), 0);
});
