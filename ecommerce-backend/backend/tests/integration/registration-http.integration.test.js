'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { Account, User, Shop, createLaunchSafetyContext, DEFAULT_PASSWORD } = require('../helpers/launchSafetyHarness');
const OTP = require('../../models/OTP');
const Job = require('../../models/Job');
const ShopMembership = require('../../models/ShopMembership');
const Delivery = require('../../models/RegistrationWelcomeDelivery');
const { PURPOSES, createOtp } = require('../../services/otpService');
const { hashRegistrationOtp } = require('../../services/registrationOtpService');

const transports = [];
for (const [service, method] of [
    [require('../../services/mail/mailService'), 'sendMail'],
    [require('../../services/sms/smsProviderService'), 'sendSms']
]) {
    test.mock.method(service, method, async () => {
        transports.push(method);
        throw new Error('Registration must only enqueue');
    });
}
test.afterEach(() => assert.deepEqual(transports, []));
const vendorRoute = '/api/auth/register';
const customerRoute = '/api/auth/register-customer';
const vendor = {
    shopName: 'Registration Fixture', subdomain: 'registration-fixture',
    fullName: 'Welcome Owner', email: 'welcome-owner@example.com',
    phone: '01722000123', password: DEFAULT_PASSWORD
};
const customer = {
    email: vendor.email, fullName: vendor.fullName,
    subdomain: 'launchshopa', password: DEFAULT_PASSWORD
};
const challenge = async (purpose, channel = 'email') => {
    const identifier = channel === 'email' ? vendor.email : '88' + vendor.phone;
    const issued = await createOtp({ identifier, channel, purpose, enforceCooldown: false });
    assert.equal(issued.success, true);
    return {
        otp: issued.otp,
        wrong: issued.otp === '000000' ? '111111' : '000000',
        read: () => OTP.findOne({ identifier, purpose }).lean()
    };
};
const assertOneEnrollment = async channel => {
    const shop = await Shop.findOne({ subdomain: vendor.subdomain });
    const owner = await Account.findOne({ email: vendor.email });
    assert.ok(shop && owner);
    assert.equal(await Shop.countDocuments({ subdomain: vendor.subdomain }), 1);
    assert.equal(await Account.countDocuments({ email: vendor.email }), 1);
    assert.equal(owner.emailVerified, channel === 'email');
    assert.equal(owner.phoneVerified, channel === 'sms');
    const scope = { shop_id: shop._id, account_id: owner._id };
    const membership = await ShopMembership.findOne(scope);
    assert.equal(membership.role, 'VendorAdmin');
    assert.equal(await ShopMembership.countDocuments({ account_id: owner._id }), 1);
    assert.equal(await User.countDocuments({ ...scope, membership_id: membership._id, role: 'VendorAdmin' }), 1);
    const rows = await Delivery.find({ shopId: shop._id, accountId: owner._id }).lean();
    assert.deepEqual(rows.map(row => row.channel).sort(), ['email', 'sms']);
    const jobs = await Job.find({ shop_id: shop._id, queue: 'registration' }).select('+payload').lean();
    assert.deepEqual(jobs.map(job => job.name).sort(), [
        'registration.super_admin_alert', 'registration.vendor_welcome_email', 'registration.vendor_welcome_sms'
    ]);
    for (const row of rows) {
        const job = jobs.find(job => job.name.endsWith('_' + row.channel));
        assert.equal(String(job.payload.deliveryId), String(row._id));
        assert.equal(String(job.payload.accountId), String(owner._id));
    }
};

for (const channel of ['email', 'sms']) {
    test('EA-04 vendor ' + channel + ' persists each rejection then commits one membership and one welcome per channel', async t => {
        const ctx = await createLaunchSafetyContext(t);
        const proof = await challenge(channel === 'email' ? PURPOSES.vendorRegistrationEmail : PURPOSES.vendorRegistrationPhone, channel);
        const send = otp => ctx.client().unsafePost(vendorRoute, { ...vendor, otpChannel: channel, otp });
        assert.equal((await send(proof.wrong)).status, 400);
        assert.equal((await proof.read()).attempts, 1);
        assert.equal(await Account.countDocuments({ email: vendor.email }), 0);
        const results = await Promise.all([send(proof.otp), send(proof.otp)]);
        assert.equal(results.filter(res => res.status === 201).length, 1, results.map(res => res.status).join(','));
        assert.ok(results.every(res => [201, 400, 409].includes(res.status)));
        assert.equal((await send(proof.otp)).status, 400);
        const used = await proof.read();
        assert.ok(used.consumedAt && used.usedAt);
        assert.equal(used.attempts, 1);
        await assertOneEnrollment(channel);
    });
}

test('EA-04 a late welcome write failure rolls back all enrollment writes and leaves the code usable once', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const proof = await challenge(PURPOSES.vendorRegistrationEmail);
    const send = () => ctx.client().unsafePost(vendorRoute, { ...vendor, otp: proof.otp });
    const create = Job.create;
    let failedAtEnd = false;
    const fault = t.mock.method(Job, 'create', async function (rows, ...args) {
        if (rows[0]?.name === 'registration.super_admin_alert') {
            failedAtEnd = true;
            throw new Error('Synthetic final enrollment failure');
        }
        return create.call(this, rows, ...args);
    });
    const before = await ShopMembership.countDocuments();
    const first = await send();
    assert.equal(failedAtEnd, true);
    assert.equal(first.status, 500);
    assert.equal((await proof.read()).consumedAt, null);
    assert.equal(await Shop.countDocuments({ subdomain: vendor.subdomain }), 0);
    assert.equal(await Account.countDocuments({ email: vendor.email }), 0);
    assert.equal(await User.countDocuments({ email: vendor.email }), 0);
    assert.equal(await ShopMembership.countDocuments(), before);
    assert.equal(await Job.countDocuments({ queue: 'registration' }), 0);
    assert.equal(await Delivery.countDocuments(), 0);
    fault.mock.restore();
    assert.equal((await send()).status, 201);
    await assertOneEnrollment('email');
});

test('EA-04 customer email proof never authorizes a vendor and failure accounting is bounded under concurrency', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const proof = await challenge(PURPOSES.legacyRegistration);
    const send = otp => ctx.client().unsafePost(customerRoute, { ...customer, otp });
    assert.equal((await ctx.client().unsafePost(vendorRoute, { ...vendor, otp: proof.otp })).status, 400);
    assert.equal((await proof.read()).attempts, 0);
    assert.equal((await send(proof.wrong)).status, 400);
    assert.equal((await proof.read()).attempts, 1);
    const results = await Promise.all(Array.from({ length: 7 }, () => send(proof.wrong)));
    assert.ok(results.every(res => res.status === 400));
    const locked = await proof.read();
    assert.equal(locked.attempts, locked.maxAttempts);
    assert.equal((await send(proof.otp)).status, 400);
    assert.equal(await Account.countDocuments({ email: customer.email }), 0);
    const fresh = await challenge(PURPOSES.legacyRegistration);
    assert.equal((await send(fresh.otp)).status, 201);
    assert.equal((await send(fresh.otp)).status, 400);
    const account = await Account.findOne({ email: customer.email });
    assert.equal(account.emailVerified, true);
    assert.ok(account.emailVerifiedAt);
    const member = await ShopMembership.findOne({ account_id: account._id, shop_id: ctx.data.shops.shopA._id });
    assert.equal(member.role, 'Customer');
    assert.equal((await User.findById(member.legacyUser_id)).emailVerified, true);
    assert.equal(await ShopMembership.countDocuments({ account_id: account._id }), 1);
    assert.equal(await Delivery.countDocuments(), 0);
});

test('EA-04 historical unkeyed email proof uses bounded increments and atomic consumption', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const otp = '410271';
    const old = await OTP.create({ email: customer.email, purpose: PURPOSES.legacyRegistration,
        otpHash: hashRegistrationOtp(customer.email, otp) });
    const send = value => ctx.client().unsafePost(customerRoute, { ...customer, otp: value });
    assert.equal((await send('121212')).status, 400);
    assert.equal((await OTP.findById(old._id)).attempts, 1);
    assert.equal((await send(otp)).status, 201);
    assert.ok((await OTP.findById(old._id)).consumedAt);
    assert.equal((await send(otp)).status, 400);
});
