'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { connectTestDatabase, clearCollections, closeTestDatabase } = require('../helpers/ownedMongo.cjs');
const Job = require('../../models/Job');
const AnalyticsEvent = require('../../models/AnalyticsEvent');
const SupportStaffInvitation = require('../../models/SupportStaffInvitation');
const UpgradeIntent = require('../../models/UpgradeIntent');
const { enqueueJob } = require('../../services/jobQueueService');
const { hashOpaqueToken } = require('../../services/support/supportUtils');
const { getSupportInvitation, acceptSupportInvitation } = require('../../controllers/supportController');
const { resolveUpgradeIntent } = require('../../services/billing/beginnerConversionService');

const oid = () => new mongoose.Types.ObjectId();
const fixture = () => ({
    queue: 'support', name: 'support.vendor_email', shop_id: oid(), idempotencyKey: 'same-operation'
});

test.before(async () => {
    await connectTestDatabase();
    await Promise.all([Job.init(), AnalyticsEvent.init(), SupportStaffInvitation.init(), UpgradeIntent.init()]);
});
test.beforeEach(clearCollections);
test.after(closeTestDatabase);

test('job uniqueness applies to one tenant, queue, name and nonempty key including platform jobs', async () => {
    const indexes = (await Job.collection.listIndexes().toArray()).filter(i => i.key.idempotencyKey);
    assert.equal(indexes.length, 1);
    const [index] = indexes;
    assert.equal(index.name, 'job_scope_idempotency_v2');
    assert.equal(index.unique, true);
    assert.deepEqual(Object.entries(index.key), [['shop_id', 1], ['queue', 1], ['name', 1], ['idempotencyKey', 1]]);
    assert.deepEqual(index.partialFilterExpression, { idempotencyKey: { $type: 'string', $gt: '' } });

    const first = fixture();
    const second = { ...first, shop_id: oid() };
    const scopes = [first, second, { ...first, shop_id: null }, { ...first, name: 'other' }, { ...first, queue: 'other' }];
    const attempts = await Promise.all(scopes.flatMap(scope => Array.from({ length: 4 }, () => enqueueJob(scope))));
    assert.equal(await Job.countDocuments(), scopes.length);
    for (const [n, scope] of scopes.entries()) {
        const stored = await Job.findOne(scope).lean();
        assert.ok(stored);
        for (const attempt of attempts.slice(n * 4, n * 4 + 4)) {
            assert.equal(String(attempt._id), String(stored._id));
            assert.equal(String(attempt.shop_id), String(scope.shop_id));
        }
        await assert.rejects(Job.create(scope), { code: 11000 });
    }
    const unkeyed = { queue: first.queue, name: first.name, shop_id: first.shop_id };
    await enqueueJob(unkeyed);
    await enqueueJob(unkeyed);
    assert.equal(await Job.countDocuments({ ...unkeyed, idempotencyKey: { $exists: false } }), 2);
    await assert.rejects(enqueueJob({ ...first, idempotencyKey: ' ' }), TypeError);
    await assert.rejects(enqueueJob({ ...first, shop_id: { $ne: null } }), TypeError);
});

test('legacy platform jobs and tenant duplicates retain their original outcome without exposing another tenant', async t => {
    const { queue, name, idempotencyKey } = fixture();
    const legacy = { queue, name, idempotencyKey, status: 'dead', attempts: 5, payload: { private: 'platform' } };
    const { insertedId } = await Job.collection.insertOne(legacy);
    const platform = await enqueueJob({ queue, name, idempotencyKey });
    assert.equal(String(platform._id), String(insertedId));
    const foreign = fixture();
    const duplicate = Object.assign(new Error('Legacy globally unique key'), { code: 11000, keyPattern: { idempotencyKey: 1 } });
    const stub = t.mock.method(Job, 'create', async () => { throw duplicate; });
    await assert.rejects(enqueueJob(foreign), error => error === duplicate);
    stub.mock.restore();

    const other = await enqueueJob(foreign);
    assert.notEqual(String(other._id), String(insertedId));
    await Job.updateOne({ _id: other._id }, { $set: { status: 'completed', attempts: 1 } });
    const session = await mongoose.startSession();
    try {
        await session.withTransaction(async () => {
            const existing = await enqueueJob({ ...foreign, idempotencyKey: '  same-operation ', session });
            assert.equal(String(existing._id), String(other._id));
            assert.equal(existing.status, 'completed');
            assert.equal(existing.payload, undefined);
            assert.equal(existing.lockId, undefined);
        });
    } finally {
        await session.endSession();
    }
    assert.deepEqual(await Job.collection.findOne({ _id: insertedId }), { ...legacy, _id: insertedId });
    assert.equal(await Job.countDocuments(), 2);
});

test('each retention index has one TTL definition and analytics retains its existing 180-day default', async () => {
    for (const [model, seconds] of [[AnalyticsEvent, 0], [SupportStaffInvitation, 2592000], [UpgradeIntent, 0]]) {
        const indexes = (await model.collection.listIndexes().toArray()).filter(index => index.key.expiresAt);
        assert.equal(indexes.length, 1, model.modelName);
        assert.deepEqual(indexes[0].key, { expiresAt: 1 });
        assert.equal(indexes[0].expireAfterSeconds, seconds);
        assert.equal(indexes[0].unique, undefined);
    }
    const lower = new Date();
    const event = await AnalyticsEvent.create({ shop_id: oid(), eventType: 'search', sessionId: 'synthetic' });
    const upper = new Date();
    for (const date of [lower, upper]) date.setDate(date.getDate() + 180);
    assert.ok(event.expiresAt >= lower && event.expiresAt <= upper);
});

test('expired support invitations and upgrade intents deny access while their records still exist', async t => {
    const token = require('node:crypto').randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 3600000);
    const invite = await SupportStaffInvitation.create({
        email: 'test@example.invalid', fullName: 'Test Operator', supportRole: 'SupportAgent',
        invitedBy: oid(), tokenHash: require('../../services/identity/keys').mac('support-invite', token), expiresAt
    });
    const shopId = oid();
    const intent = await UpgradeIntent.create({
        shopId, tokenHash: hashOpaqueToken(token), expiresAt, returnTo: '/dashboard/billing'
    });
    const request = { body: { token } };
    const response = () => ({
        statusCode: 200,
        status(value) { this.statusCode = value; return this; },
        json(value) { this.body = value; return this; }
    });
    const valid = response();
    valid.set = () => valid;
    await getSupportInvitation(request, valid);
    assert.equal(valid.statusCode, 200);
    assert.equal(valid.body.success, true);
    assert.ok(await resolveUpgradeIntent({ shopId, token }));
    assert.equal(await resolveUpgradeIntent({ shopId: oid(), token }), null);

    // Keep the database clock unchanged so the TTL monitor cannot race the
    // assertion. At exact expiry access must end, regardless of deletion lag.
    t.mock.timers.enable({ apis: ['Date'], now: expiresAt.getTime() });
    try {
        for (const handler of [getSupportInvitation, acceptSupportInvitation]) {
            const result = response();
            await handler(handler === acceptSupportInvitation ? { body: { token, password: 'Synthetic!1' } } : request, result);
            assert.equal(result.statusCode, 404);
        }
        assert.equal(await resolveUpgradeIntent({ shopId, token }), null);
    } finally {
        t.mock.timers.reset();
    }
    assert.equal(await SupportStaffInvitation.countDocuments({ _id: invite._id, status: 'pending' }), 1);
    assert.equal(await UpgradeIntent.countDocuments({ _id: intent._id, status: 'active' }), 1);
});
