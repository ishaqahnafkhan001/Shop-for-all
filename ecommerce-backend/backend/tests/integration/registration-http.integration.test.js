'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { Account, User, Shop, createLaunchSafetyContext, DEFAULT_PASSWORD } = require('../helpers/launchSafetyHarness');
const OTP = require('../../models/OTP');
const Job = require('../../models/Job');
const ShopMembership = require('../../models/ShopMembership');
const VendorPlan = require('../../models/VendorPlan');
const Subscription = require('../../models/Subscription');
const { mongo } = require('mongoose');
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

for (const [kind, route, body, purpose] of [
    ['vendor', vendorRoute, vendor, PURPOSES.vendorRegistrationEmail],
    ['customer', customerRoute, customer, PURPOSES.legacyRegistration]
]) {
    test(kind + ' registration fails before delivery or commit when session signing is unavailable', async t => {
        const ctx = await createLaunchSafetyContext(t);
        const keys = process.env.SFA_SESSION_KEYS;
        t.after(() => { process.env.SFA_SESSION_KEYS = keys; });
        delete process.env.SFA_SESSION_KEYS;
        const rejected = await ctx.client().unsafePost('/api/auth/send-otp', {
            email: body.email, channel: 'email', purpose: kind + '_registration'
        });
        assert.equal(rejected.status, 503);
        assert.equal(rejected.body.code, 'REGISTRATION_UNAVAILABLE');
        assert.equal(await OTP.countDocuments({ identifier: body.email }), 0);
        const proof = await challenge(purpose);
        const send = () => ctx.client().unsafePost(route, { ...body, otp: proof.otp });
        const before = await ShopMembership.countDocuments();
        process.env.SFA_SESSION_KEYS = '{}';
        const result = await send();
        assert.equal(result.status, 503);
        assert.equal(result.body.code, 'REGISTRATION_UNAVAILABLE');
        assert.equal(result.cookies.token, undefined);
        assert.equal((await proof.read()).consumedAt, null);
        assert.equal(await Account.countDocuments({ email: body.email }), 0);
        assert.equal(await User.countDocuments({ email: body.email }), 0);
        assert.equal(await ShopMembership.countDocuments(), before);
        assert.equal(await Shop.countDocuments({ subdomain: vendor.subdomain }), 0);
        assert.equal(await Job.countDocuments({ queue: { $in: ['registration', 'notifications'] } }), 0);
        assert.equal(await Delivery.countDocuments(), 0);
        process.env.SFA_SESSION_KEYS = keys;
        const accepted = await send();
        assert.equal(accepted.status, 201);
        assert.ok(accepted.cookies.token);
    });

    test(kind + ' lost commit acknowledgement leaves one enrollment and no unconfirmed cookie', async t => {
        const ctx = await createLaunchSafetyContext(t);
        const proof = await challenge(purpose);
        const send = () => ctx.client().unsafePost(route, { ...body, otp: proof.otp });
        const commit = mongo.ClientSession.prototype.commitTransaction;
        let committedSession;
        const lost = t.mock.method(mongo.ClientSession.prototype, 'commitTransaction', async function (...args) {
            if (!committedSession) {
                await commit.apply(this, args);
                committedSession = this;
            }
            assert.equal(this, committedSession);
            const error = new mongo.MongoNetworkError('Synthetic lost registration reply');
            error.addErrorLabel('UnknownTransactionCommitResult');
            throw error;
        });
        const result = await send();
        assert.equal(lost.mock.callCount(), 3);
        lost.mock.restore();
        assert.equal(result.status, 503);
        assert.equal(result.body.code, 'REGISTRATION_OUTCOME_UNKNOWN');
        assert.equal(result.cookies.token, undefined);
        assert.equal((await send()).status, 400);
        assert.equal(await Account.countDocuments({ email: body.email }), 1);
        if (kind === 'vendor') await assertOneEnrollment('email');
        else assert.equal(await Job.countDocuments({ name: 'shop.customer_registered' }), 1);
    });
}

test('vendor trial rejects stale or unresolved plan choices without consuming OTP or creating a shop', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { beginner, pro } = ctx.data.plans;
    const proof = await challenge(PURPOSES.vendorRegistrationEmail);
    const send = selection => ctx.client().unsafePost(vendorRoute, { ...vendor, otp: proof.otp, ...selection });
    const rejected = async selection => {
        const result = await send(selection);
        assert.equal(result.status, 409);
        assert.equal(result.body.code, 'PLAN_UNAVAILABLE');
        assert.equal(result.cookies.token, undefined);
        assert.equal((await proof.read()).consumedAt, null);
        assert.equal(await Shop.countDocuments({ subdomain: vendor.subdomain }), 0);
        assert.equal(await Account.countDocuments({ email: vendor.email }), 0);
        assert.equal(await Job.countDocuments({ queue: 'registration' }), 0);
    };
    await rejected({ selectedPlanId: pro.id, selectedPlanSlug: 'growth' });
    await rejected({ selectedPlanSlug: 'unlisted' });
    const plan = { _id: beginner._id };
    await VendorPlan.collection.updateOne(plan, { $unset: { configRevision: '' } });
    await rejected({ selectedPlanSlug: 'pro' });
    await VendorPlan.collection.updateOne(plan, { $set: { configRevision: 1, currency: 'USD' } });
    await rejected({});
    await VendorPlan.collection.updateOne(plan, { $set: { currency: 'BDT', isActive: false } });
    await rejected({});
    await VendorPlan.collection.updateOne(plan, { $set: { isActive: true } });
    await VendorPlan.collection.updateOne({ _id: pro._id }, { $set: { isActive: false } });
    await rejected({ selectedPlanSlug: 'pro' });
    await VendorPlan.collection.updateOne({ _id: pro._id }, { $set: { isActive: true } });
    await VendorPlan.collection.updateOne(plan, { $set: { slug: 'missing-beginner' } });
    await rejected({});
    const delivery = await ctx.client().unsafePost('/api/auth/send-otp', {
        email: vendor.email, purpose: 'vendor_registration', channel: 'email'
    });
    assert.equal(delivery.status, 409);
    assert.equal(delivery.body.code, 'PLAN_UNAVAILABLE');
    await VendorPlan.collection.updateOne(plan, { $set: { slug: 'beginner' } });
    assert.equal((await send({ selectedPlanId: pro.id })).status, 201);
    const shop = await Shop.findOne({ subdomain: vendor.subdomain });
    const trial = await Subscription.findOne({ shopId: shop._id });
    assert.equal(String(trial.planId), beginner.id);
    assert.equal(String(trial.intendedPlanId), pro.id);
    assert.equal(trial.intendedPlanSlug, 'pro');
});

test('vendor OTP checks the selected plan ID and slug before either channel can issue a challenge', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { beginner, pro } = ctx.data.plans;
    const send = selection => ctx.client().unsafePost('/api/auth/send-otp', {
        email: vendor.email, phone: vendor.phone, purpose: 'vendor_registration', channel: 'email', ...selection
    });
    const before = await OTP.countDocuments();
    for (const choice of [
        { selectedPlanId: pro.id, selectedPlanSlug: 'starter' },
        { selectedPlanId: 'bad-id', channel: 'sms' },
        { selectedPlanId: '000000000000000000000000' }
    ]) {
        const rejected = await send(choice);
        assert.equal(rejected.status, 409);
        assert.equal(rejected.body.code, 'PLAN_UNAVAILABLE');
    }
    await VendorPlan.collection.updateOne({ _id: pro._id }, { $set: { isActive: false } });
    const retired = await send({ selectedPlanId: pro.id, selectedPlanSlug: 'pro', channel: 'sms' });
    assert.equal(retired.status, 409);
    assert.equal(retired.body.code, 'PLAN_UNAVAILABLE');
    assert.equal(await OTP.countDocuments(), before);
    for (const plan of [beginner, pro]) {
        assert.equal((await VendorPlan.findById(plan._id)).salesRevision, plan.salesRevision);
    }
});

test('distinct merchants selecting the same plan concurrently keep separate trials, proofs and welcome jobs', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { beginner, pro } = ctx.data.plans;
    const submissions = await Promise.all([1, 2].map(async number => {
        const email = 'distinct-owner-' + number + '@example.com';
        const subdomain = 'distinct-store-' + number;
        const proof = await createOtp({ identifier: email, channel: 'email', purpose: PURPOSES.vendorRegistrationEmail });
        assert.ok(proof.success);
        const submit = () => ctx.client().unsafePost(vendorRoute, {
            ...vendor, email, subdomain, phone: '0172200090' + number, otp: proof.otp,
            selectedPlanSlug: 'pro', selectedPlanId: pro.id
        });
        return { email, subdomain, submit };
    }));
    const results = await Promise.all(submissions.map(item => item.submit()));
    assert.ok(results.some(result => result.status === 201));
    for (const [index, initial] of results.entries()) {
        const { email, subdomain, submit } = submissions[index];
        let result = initial;
        if (initial.status === 409) {
            // Retry only a confirmed rollback. No retry on uncertain commit.
            assert.equal(initial.body.code, 'REGISTRATION_CONFLICT');
            assert.equal(initial.cookies.token, undefined);
            assert.equal(await Shop.countDocuments({ subdomain }), 0);
            assert.equal((await OTP.findOne({ identifier: email })).consumedAt, null);
            result = await submit();
        }
        assert.equal(result.status, 201);
        assert.ok(result.cookies.token);
        const shop = await Shop.findOne({ subdomain });
        const account = await Account.findOne({ email });
        assert.equal(await ShopMembership.countDocuments({ account_id: account._id, shop_id: shop._id }), 1);
        assert.equal(await Subscription.countDocuments({ shopId: shop._id, planId: beginner._id, intendedPlanId: pro._id }), 1);
        assert.equal(await Delivery.countDocuments({ shopId: shop._id, accountId: account._id }), 2);
        assert.equal(await Job.countDocuments({ shop_id: shop._id, queue: 'registration' }), 3);
        assert.ok((await OTP.findOne({ identifier: email })).consumedAt);
    }
});

test('one lost registration reply retries the same commit and issues a session on confirmation', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const proof = await challenge(PURPOSES.vendorRegistrationEmail);
    const commit = mongo.ClientSession.prototype.commitTransaction;
    let firstSession;
    const replies = t.mock.method(mongo.ClientSession.prototype, 'commitTransaction', async function (...args) {
        await commit.apply(this, args);
        if (firstSession) {
            assert.equal(this, firstSession);
            return;
        }
        firstSession = this;
        const error = new mongo.MongoNetworkError('Synthetic lost first registration reply');
        error.addErrorLabel('UnknownTransactionCommitResult');
        throw error;
    }, { times: 2 });
    const accepted = await ctx.client().unsafePost(vendorRoute, { ...vendor, otp: proof.otp });
    assert.equal(accepted.status, 201);
    assert.equal(replies.mock.callCount(), 2);
    assert.ok(accepted.cookies.token);
    await assertOneEnrollment('email');
});

test('customer notification failure rolls back registration and permits one resubmission', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const proof = await challenge(PURPOSES.legacyRegistration);
    const send = () => ctx.client().unsafePost(customerRoute, { ...customer, otp: proof.otp });
    const create = Job.create;
    const failure = t.mock.method(Job, 'create', async function (rows, ...args) {
        if (rows[0]?.name === 'shop.customer_registered') throw new Error('Synthetic registration queue failure');
        return create.call(this, rows, ...args);
    });
    const rejected = await send();
    assert.equal(rejected.status, 500);
    assert.equal(rejected.cookies.token, undefined);
    assert.equal((await proof.read()).consumedAt, null);
    assert.equal(await Account.countDocuments({ email: customer.email }), 0);
    assert.equal(await User.countDocuments({ email: customer.email }), 0);
    failure.mock.restore();
    assert.equal((await send()).status, 201);
    assert.equal(await Job.countDocuments({ name: 'shop.customer_registered' }), 1);
});
