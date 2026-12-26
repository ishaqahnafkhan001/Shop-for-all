'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const bcrypt = require('bcryptjs');
const { Account, User, Shop, DEFAULT_PASSWORD, createLaunchSafetyContext, createIdentity } = require('../helpers/launchSafetyHarness');
const { sms } = require('../helpers/isolatedAcceptance.cjs');
const mail = require('../../services/mail/mailService');
const service = require('../../services/passwordResetService');
const PasswordReset = require('../../models/PasswordReset');
const ShopMembership = require('../../models/ShopMembership');
const OTP = require('../../models/OTP');
const { PURPOSES } = require('../../services/otpService');
const { normalizeBDPhone } = require('../../utils/phoneUtils');

const nextPassword = 'Only-For-Test45!';
const customerScope = (identity, shop) => ({
    email: identity.email, audience: 'customer', subdomain: shop.subdomain
});
function captureMail(t) {
    const codes = [];
    t.mock.method(mail, 'sendMail', async ({ text }) => {
        codes.push(text.match(/\b\d{6}\b/)?.[0]);
        return { status: 'accepted' };
    });
    return codes;
}
async function issueProof(scope, codes) {
    const at = codes.length;
    await service.requestPasswordReset(scope);
    assert.equal(codes.length, at + 1);
    const proof = await service.verifyResetOtp({ ...scope, otp: codes.at(-1) });
    assert.ok(proof.success);
    return { ...scope, resetToken: proof.resetToken, password: nextPassword };
}
async function secondMembership(identity, shop) {
    const { account, email, user: first } = identity;
    const user = await User.create({
        role: 'Customer', email, fullName: first.fullName, password: first.password,
        account_id: account._id, shop_id: shop._id
    });
    const membership = await ShopMembership.create({
        account_id: account._id, shop_id: shop._id, role: user.role, legacyUser_id: user._id
    });
    user.membership_id = membership._id;
    await user.save();
    return { account, email, user, membership };
}
async function unchanged(identity, password) {
    const account = await Account.findById(identity.account._id).select('+passwordHash');
    const user = await User.findById(identity.user._id).select('+password');
    assert.ok(account.passwordHash === user.password && await bcrypt.compare(password, account.passwordHash));
    assert.equal(account.authRevision, identity.account.authRevision);
    assert.equal(user.sessionVersion, identity.user.sessionVersion);
}

test('one OTP exchange, one completion, rollback after each proof and credential write', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const codes = captureMail(t);
    const { customerA, customerB } = ctx.data.identities;
    const { shopA, shopB } = ctx.data.shops;
    const scope = customerScope(customerA, shopA);
    const anonymous = ctx.client();
    const known = await anonymous.post('/api/auth/forgot-password', scope);
    const missing = await anonymous.post('/api/auth/forgot-password', { ...scope, email: 'unknown@launch.example.com' });
    assert.equal(known.status, 200);
    assert.equal(missing.status, 200);
    assert.deepEqual(known.body, missing.body);
    for (let i = 0; !codes.length && i < 100; i++) await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(codes.length, 1);
    const verify = input => anonymous.post('/api/auth/verify-reset-otp', { ...input, otp: codes[0] });
    assert.equal((await verify(customerScope(customerA, shopB))).status, 400);
    assert.equal((await verify({ ...scope, audience: 'admin' })).status, 400);
    const verified = await Promise.all([verify(scope), verify(scope)]);
    assert.deepEqual(verified.map(r => r.status).sort(), [200, 400]);
    const proof = verified.find(r => r.status === 200).body.resetToken;
    const complete = extra => anonymous.post('/api/auth/reset-password', {
        ...scope, password: nextPassword, resetToken: proof, ...extra
    });
    assert.equal((await complete({ subdomain: shopB.subdomain })).status, 400);
    for (const [model, method] of [[PasswordReset, 'updateOne'], [Account, 'updateOne'], [User, 'updateMany']]) {
        const original = model[method];
        let invoked = false;
        const fault = t.mock.method(model, method, async function (...args) {
            await original.apply(this, args);
            invoked = true;
            throw new Error('synthetic failure following write');
        });
        try {
            assert.equal((await complete()).status, 500);
            assert.ok(invoked);
        } finally { fault.mock.restore(); }
        await unchanged(customerA, DEFAULT_PASSWORD);
        const record = await PasswordReset.findOne({ email: scope.email });
        assert.ok(!record.consumedAt && record.resetTokenHash && !record.otpHash);
    }
    const responses = await Promise.all([complete(), complete()]);
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 400]);
    assert.equal((await complete()).status, 400);
    const record = await PasswordReset.findOne({ email: scope.email });
    assert.ok(record.consumedAt && !record.resetTokenHash);
    await unchanged(customerB, DEFAULT_PASSWORD);
    const login = password => anonymous.post('/api/auth/login', { email: scope.email, subdomain: scope.subdomain, password });
    assert.ok((await login(DEFAULT_PASSWORD)).status >= 400);
    assert.equal((await login(nextPassword)).status, 200);
});

test('password change invalidates sessions and existing reset proofs across memberships', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const codes = captureMail(t);
    const { customerA } = ctx.data.identities;
    const { shopA, shopB } = ctx.data.shops;
    const other = await secondMembership(customerA, shopB);
    const client = ctx.customerAClient();
    const originalA = ctx.customerAClient();
    const originalB = ctx.makeAuthedClient(other);
    const me = async c => (await c.get('/api/auth/me')).body.authenticated;
    assert.ok(await me(originalA));
    assert.ok(await me(originalB));
    const a = await issueProof(customerScope(customerA, shopA), codes);
    const b = await issueProof(customerScope(other, shopB), codes);
    const update = currentPassword => client.unsafePut('/api/auth/update-password', { currentPassword, newPassword: nextPassword });
    assert.equal((await update('wrong')).status, 400);
    await unchanged(customerA, DEFAULT_PASSWORD);
    assert.equal((await update(DEFAULT_PASSWORD)).status, 200);
    for (const previous of [originalA, originalB]) assert.ok(!await me(previous));
    for (const input of [a, b]) assert.ok(!(await service.resetPassword(input)).success);
    const account = await Account.findById(customerA.account._id).select('+passwordHash');
    assert.equal(account.authRevision, customerA.account.authRevision + 1);
    assert.ok(await bcrypt.compare(nextPassword, account.passwordHash));
    for (const { user } of [customerA, other]) {
        const fresh = await User.findById(user._id).select('+password');
        assert.ok(fresh.password === account.passwordHash);
        assert.equal(fresh.sessionVersion, user.sessionVersion + 1);
    }
});

test('platform support recovery has no tenant authority, stale and conflicting identities cannot recover', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const codes = captureMail(t);
    const support = await createIdentity({
        email: 'support@launch.example.com', role: 'SupportAgent', platformRole: 'SupportAgent', fullName: 'Support A'
    });
    const platform = { email: support.email, audience: 'admin' };
    const { shopA } = ctx.data.shops;
    const { customerA, vendorA, staffA } = ctx.data.identities;
    await service.requestPasswordReset({ ...platform, subdomain: shopA.subdomain });
    assert.equal(codes.length, 0);
    const input = await issueProof(platform, codes);
    assert.ok(!(await service.resetPassword({ ...input, subdomain: shopA.subdomain })).success);
    assert.ok((await service.resetPassword(input)).success);
    assert.equal(await ShopMembership.countDocuments({ account_id: support.account._id }), 0);

    const staff = await issueProof({ email: staffA.email, audience: 'admin' }, codes);
    await PasswordReset.updateOne({ email: staffA.email }, { $set: { expiresAt: new Date(0) } });
    assert.ok(!(await service.resetPassword(staff)).success);
    const vendor = await issueProof({ email: vendorA.email, audience: 'admin' }, codes);
    for (const status of ['Suspended', 'Active']) {
        await ShopMembership.updateOne({ _id: vendorA.membership._id }, { $set: { status } });
    }
    assert.ok(!(await service.resetPassword(vendor)).success);
    await User.updateOne({ _id: customerA.user._id }, { $set: { membership_id: vendorA.membership._id } });
    const requests = codes.length;
    await service.requestPasswordReset(customerScope(customerA, shopA));
    assert.equal(codes.length, requests);
    assert.equal(await ShopMembership.countDocuments({ account_id: customerA.account._id }), 1);
});

const phonePath = '/api/admin/vendor-verification/phone/';
const send = (client, phone) => client.unsafePost(phonePath + 'send-otp', { phone });
const confirm = (client, phone, otp) => client.unsafePost(phonePath + 'verify-otp', { phone, otp });

test('vendor OTP cannot cross owners and a failed projection rolls back the verified phone claim', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { vendorA, vendorB } = ctx.data.identities;
    const { shopA } = ctx.data.shops;
    const client = ctx.vendorAClient();
    const phone = '01712345678';
    assert.equal((await send(client, phone)).status, 200);
    const code = sms.lastCode;
    const key = { purpose: PURPOSES.vendorPhoneVerification, identifier: normalizeBDPhone(phone) };
    assert.equal((await confirm(ctx.vendorBClient(), phone, code)).status, 400);
    for (const model of [Account, User, Shop]) {
        const save = model.prototype.save;
        let invoked = false;
        const fault = t.mock.method(model.prototype, 'save', async function (...args) {
            await save.apply(this, args);
            invoked = true;
            throw new Error('synthetic phone projection failure');
        });
        try {
            assert.equal((await confirm(client, phone, code)).status, 500);
            assert.ok(invoked);
        } finally { fault.mock.restore(); }
        assert.ok(!(await OTP.findOne(key)).consumedAt);
        assert.equal((await Account.findById(vendorA.account._id)).phone, vendorA.account.phone);
        assert.equal((await User.findById(vendorA.user._id)).phone, vendorA.user.phone);
        assert.equal((await Shop.findById(shopA._id)).verification.phoneVerified, shopA.verification.phoneVerified);
    }
    assert.equal((await confirm(client, phone, code)).status, 200);
    assert.equal((await confirm(client, phone, code)).status, 400);
    const account = await Account.findById(vendorA.account._id);
    const user = await User.findById(vendorA.user._id);
    const shop = await Shop.findById(shopA._id);
    assert.ok(account.phoneVerified && user.phoneVerified && shop.verification.phoneVerified);
    assert.equal(account.phone, normalizeBDPhone(phone));
    assert.equal(user.phone, account.phone);
    assert.deepEqual(account.phoneVerifiedAt, shop.verification.phoneVerifiedAt);
    assert.deepEqual(account.phoneVerifiedAt, user.phoneVerifiedAt);
    assert.ok(!(await Account.findById(vendorB.account._id)).phoneVerified);
});

test('two pending vendor challenges compete for a single normalized verified phone claim', async t => {
    const ctx = await createLaunchSafetyContext(t);
    await Account.init();
    const local = '01755555555';
    const canonical = normalizeBDPhone(local);
    const a = ctx.vendorAClient();
    const b = ctx.vendorBClient();
    assert.equal((await send(a, local)).status, 200);
    const codeA = sms.lastCode;
    assert.equal((await send(b, canonical)).status, 200);
    const codeB = sms.lastCode;
    const results = await Promise.all([confirm(a, local, codeA), confirm(b, canonical, codeB)]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    const query = { phoneVerified: true, phone: canonical };
    assert.equal(await Account.countDocuments(query), 1);
    assert.equal(await User.countDocuments(query), 1);
    assert.equal(await OTP.countDocuments({
        identifier: canonical, purpose: PURPOSES.vendorPhoneVerification, consumedAt: { $ne: null }
    }), 1);
});
