'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { createLaunchSafetyContext, Account, User } = require('../helpers/launchSafetyHarness');
const ShopMembership = require('../../models/ShopMembership');
const StaffPermission = require('../../models/StaffPermission');
const { createMembershipArtifacts } = require('../../services/identityService');
const { sign, verify } = require('../../services/identity/session');
const path = '/api/admin/customers';
const login = (ctx, { email, password }) => ctx.client().post('/api/auth/login', { email, password, audience: 'admin' });

test('logout revokes all cookies for the acting user only, independently of key rotation', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const original = process.env.SFA_SESSION_KEYS;
    t.after(() => { process.env.SFA_SESSION_KEYS = original; });
    const { vendorA } = ctx.data.identities;
    const workspace = await createMembershipArtifacts({ account: vendorA.account, role: 'VendorAdmin',
        passwordHash: vendorA.account.passwordHash, shopId: ctx.data.shops.shopB._id, fullName: 'Other workspace' });
    const another = ctx.makeAuthedClient({ account: vendorA.account, user: workspace.legacyUser, membership: workspace.membership });
    const first = ctx.vendorAClient();
    const second = ctx.vendorAClient();
    const old = first.jar.token;
    const next = { active: 'next', keys: { next: randomBytes(32).toString('hex') } };
    process.env.SFA_SESSION_KEYS = JSON.stringify({ ...next, keys: { ...next.keys, ...JSON.parse(original).keys } });
    assert.equal((await first.get(path)).status, 200);
    assert.equal(verify(sign(vendorA)).role, 'VendorAdmin');
    assert.equal((await second.unsafePost('/api/auth/logout', {})).status, 200);
    assert.equal((await second.unsafePost('/api/auth/logout', {})).status, 200);
    assert.equal((await first.get(path)).status, 401);
    assert.equal((await another.get(path)).status, 200);
    process.env.SFA_SESSION_KEYS = JSON.stringify(next);
    assert.throws(() => verify(old));
    assert.equal((await another.get(path)).status, 401);
    delete process.env.SFA_SESSION_KEYS;
    assert.throws(() => sign(vendorA), { code: 'KEYS_UNAVAILABLE' });
});

test('suspension, privilege restoration and conflicting links never revive sessions or auto-merge legacy rows', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { vendorA, vendorB, staffA } = ctx.data.identities;
    const { identityReview } = require('../../migrations/identityReview');
    const db = User.db.db;
    assert.deepEqual(await identityReview(db), []);
    const client = ctx.vendorAClient();
    const staff = ctx.staffAClient();
    const query = { membership_id: staffA.membership._id };
    const product = '/api/admin/products';
    assert.equal((await staff.get(product)).status, 200);
    for (const products of [false, true]) await StaffPermission.updateOne(query, { $set: { 'permissions.products': products } });
    assert.equal((await staff.get(product)).status, 401);
    await StaffPermission.deleteOne(query);
    assert.equal((await login(ctx, staffA)).status, 403);
    assert.equal((await client.get(path)).status, 200);
    for (const status of ['Suspended', 'Active']) {
        await ShopMembership.updateOne({ _id: vendorA.membership._id }, { $set: { status } });
        assert.equal((await client.get(path)).status, 401);
    }
    const fresh = ctx.client();
    assert.equal((await fresh.post('/api/auth/login', { email: vendorA.email, password: vendorA.password })).status, 200);
    assert.equal((await fresh.get(path)).status, 200);
    await User.updateOne({ _id: vendorA.user._id }, { $set: { account_id: vendorB.account._id } });
    assert.equal((await fresh.get(path)).status, 401);
    assert.equal((await login(ctx, vendorA)).status, 401);
    await Account.deleteOne({ _id: vendorA.account._id });
    const before = await User.findById(vendorA.user._id).lean();
    assert.equal((await login(ctx, vendorA)).status, 401);
    const conflicts = await identityReview(db);
    assert.ok(conflicts.some(row => row.name === 'users' && row.count >= 2));
    assert.doesNotMatch(JSON.stringify(conflicts), /@|[a-f0-9]{24}/);
    assert.equal(await Account.countDocuments({ email: vendorA.email }), 0);
    assert.deepEqual(await User.findById(vendorA.user._id).lean(), before);
});
