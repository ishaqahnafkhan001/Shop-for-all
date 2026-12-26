const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext } = require('../helpers/launchSafetyHarness');
const Invitation = require('../../models/SuperAdminInvitation');
const Account = require('../../models/Account');
const User = require('../../models/User');
const { bootstrapSuperAdmin } = require('../../scripts/bootstrap-super-admin');

test('first-admin setup permits exactly one creation and produces a working platform login', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const owner = ctx.data.identities.superAdmin;
    const identity = { fullName: 'Platform Owner', email: 'owner@launch.example.com', password: 'A new test passphrase' };
    await assert.rejects(bootstrapSuperAdmin(identity), /setup is closed/);
    await Account.deleteOne({ _id: owner.account._id });
    await assert.rejects(bootstrapSuperAdmin(identity), /setup is closed/);
    await User.deleteOne({ _id: owner.user._id });
    await assert.rejects(bootstrapSuperAdmin({ ...identity, email: ctx.data.identities.vendorA.email }), /already has an account/);
    const attempts = await Promise.allSettled([identity, { ...identity, email: 'second@launch.example.com' }].map(bootstrapSuperAdmin));
    assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1);
    assert.equal(await Account.countDocuments({ platformRole: 'SuperAdmin' }), 1);
    assert.equal(await User.countDocuments({ role: 'SuperAdmin' }), 1);
    const client = ctx.client();
    const email = attempts.find(result => result.status === 'fulfilled').value;
    const login = await client.post('/api/auth/login', { email, password: identity.password });
    assert.equal(login.body.user.role, 'SuperAdmin');
    assert.equal((await client.get('/api/super-admin/overview')).status, 200);
    await assert.rejects(bootstrapSuperAdmin(identity), /setup is closed/);
});

test('Super Admin registration enforces a current single-use invitation for a new email', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const admin = ctx.superAdminClient();
    assert.equal((await admin.unsafePost('/api/super-admin/registration-invitations',
        { email: 'requires-auth@launch.example.com' })).status, 403);
    assert.equal((await admin.unsafePost('/api/auth/step-up', {
        password: ctx.data.identities.superAdmin.password
    })).status, 200);
    const guest = ctx.client();
    const issue = '/api/super-admin/registration-invitations';
    const register = '/api/auth/super-admin-registration';
    const email = 'invited@launch.example.com';
    const identity = { fullName: 'Invited Admin', password: 'Test-only password 471' };
    assert.equal((await guest.unsafePost(issue, { email })).status, 401);
    assert.equal((await ctx.vendorAClient().unsafePost(issue, { email })).status, 403);
    assert.equal((await admin.unsafePost(issue, { email: ctx.data.identities.vendorA.email })).status, 409);
    const first = await admin.unsafePost(issue, { email });
    assert.equal(first.status, 201, JSON.stringify(first.body));
    const renewed = await admin.unsafePost(issue, { email });
    assert.equal(renewed.status, 201);
    assert.equal((await guest.unsafePost(register + '/verify', { token: first.body.token })).status, 410);
    assert.equal((await guest.unsafePost(register, { ...identity, token: first.body.token })).status, 410);
    const token = renewed.body.token;
    assert.equal((await guest.unsafePost(register + '/verify', { token })).body.email, email);
    assert.equal((await guest.unsafePost(register, { ...identity, password: 'short', token })).status, 400);
    assert.equal((await guest.unsafePost(register, { ...identity, token, email: 'another@launch.example.com' })).status, 400);
    const attempts = await Promise.all([ctx.client(), ctx.client()].map(client =>
        client.unsafePost(register, { ...identity, token })));
    assert.deepEqual(attempts.map(result => result.status).sort(), [201, 410]);
    const login = await guest.post('/api/auth/login', { email, password: identity.password });
    assert.equal(login.body.user.role, 'SuperAdmin');
    assert.equal((await guest.get('/api/super-admin/overview')).status, 200);
    assert.equal(await Account.countDocuments({ email }), 1);
    assert.equal((await guest.unsafePost(register + '/verify', { token })).status, 410);
    const expiring = await admin.unsafePost(issue, { email: 'expired@launch.example.com' });
    await Invitation.updateOne({ _id: 'expired@launch.example.com' }, { expiresAt: new Date(0) });
    assert.equal((await guest.unsafePost(register + '/verify', { token: expiring.body.token })).status, 410);
    assert.equal((await guest.unsafePost(register, { ...identity, token: expiring.body.token })).status, 410);
});

test('inviter logout blocks preview and redemption until a fresh link is issued', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const owner = ctx.data.identities.superAdmin;
    const admin = ctx.superAdminClient();
    const recipient = ctx.client();
    const email = 'private-window@launch.example.com';
    const issue = '/api/super-admin/registration-invitations';
    const register = '/api/auth/super-admin-registration';
    const details = { fullName: 'Second Admin', password: 'Private browser test 112' };
    const invite = async () => {
        assert.equal((await admin.unsafePost('/api/auth/step-up', { password: owner.password })).status, 200);
        const result = await admin.unsafePost(issue, { email });
        assert.equal(result.status, 201);
        return result.body.token;
    };
    const token = await invite();
    const inviterBefore = await User.findById(owner.user._id).lean();
    assert.equal((await recipient.unsafePost(register + '/verify', { token })).body.email, email);
    assert.deepEqual(await User.findById(owner.user._id).lean(), inviterBefore);
    assert.equal((await admin.unsafePost('/api/auth/logout', {})).status, 200);
    const stale = await recipient.unsafePost(register + '/verify', { token });
    assert.equal(stale.status, 410);
    assert.equal(stale.body.email, undefined);
    assert.equal((await recipient.unsafePost(register, { ...details, token })).status, 410);
    assert.equal(await Account.countDocuments({ email }), 0);
    assert.equal((await admin.post('/api/auth/login', { email: owner.account.email, password: owner.password })).status, 200);
    assert.equal((await recipient.unsafePost(register + '/verify', { token })).status, 410);
    const replacement = await invite();
    assert.equal((await recipient.unsafePost(register + '/verify', { token: replacement })).body.email, email);
    assert.equal((await recipient.unsafePost(register, { ...details, token: replacement })).status, 201);
    assert.equal((await admin.get('/api/super-admin/overview')).status, 200);
});
