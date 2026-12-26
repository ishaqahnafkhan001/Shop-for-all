'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { fork } = require('node:child_process');
const { randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { verifyActiveFixture, safeEnvironment } = require('../helpers/ownedMongo.cjs');
const { courierContext, redx } = require('../helpers/courierFixture.cjs');
const { claimNextJob } = require('../../services/jobQueueService');
const { processCourierJob, recoverExpiredSubmissions, holdQueued } = require('../../services/courierJobService');
const adapter = require('../../services/orders/dispatchAdapter');
const Job = require('../../models/Job');
const Order = require('../../models/Order');
const Intent = require('../../models/ShipmentIntent');
const Subscription = require('../../models/Subscription');

const claim = () => claimNextJob({ queues: ['courier'] });
async function setup(t, pathao = false) {
    const c = await courierContext(t);
    const result = await c.vendor.unsafePost(c.endpoint + (pathao ? '/pathao' : '/courier'), pathao ? {} : redx(1280));
    assert.equal(result.status, 202);
    return { ...c, read: () => Intent.findOne({ orderId: c.scope._id, active: true }).lean() };
}

test('a renewed subscription and concurrent workers deliver a single operation to the mock carrier', async t => {
    const { scope, calls, read } = await setup(t, true);
    const job = await claim();
    await Subscription.updateOne({ shopId: scope.shop_id }, { $inc: { entitlementVersion: 1 },
        $set: { currentPeriodEnd: new Date(Date.now() + 86400000) } });
    await Promise.all([processCourierJob(job), processCourierJob(job)]);
    assert.equal((await read()).state, 'accepted');
    assert.deepEqual(calls, ['token', ['pathao', 1280]]);
    assert.equal((await Order.findOne(scope)).status, 'Confirmed');
});

test('expired pre-submission owner is fenced and cannot complete a replacement claim', async t => {
    const { read, calls, scope, duringToken } = await setup(t, true);
    const job = await claim();
    let takeOver = false;
    duringToken(async () => {
        if (takeOver) return;
        takeOver = true;
        await Intent.updateOne({ orderId: scope._id, state: 'claimed' }, { $set: { leaseUntil: new Date(0) } });
        await Job.updateOne({ _id: job._id }, { $set: { lockedAt: new Date(0) } });
        await processCourierJob(await claim());
    });
    assert.equal((await processCourierJob(job)).cancelled, true);
    const row = await read();
    assert.equal(row.fence, 2);
    assert.equal(row.state, 'accepted');
    assert.deepEqual(calls, ['token', 'token', ['pathao', 1280]]);
});

for (const scenario of ['timeout', 'unverified', 'stale completion']) {
    test('no automatic retry or replacement after ' + scenario, async t => {
        const { read, vendor, endpoint } = await setup(t);
        const job = await claim();
        let calls = 0;
        t.mock.method(adapter, 'submit', async (_, intent) => {
            calls++;
            if (scenario === 'timeout') throw new Error('Synthetic acknowledgement loss');
            if (scenario === 'unverified') return { nonAcceptance: true, operationId: randomUUID(), evidence: 'unrelated' };
            await Intent.updateOne({ _id: intent._id }, { $set: { leaseUntil: new Date(0) } });
            assert.equal(await recoverExpiredSubmissions(), 1);
            return 'late-mock-reference';
        });
        await processCourierJob(job);
        assert.equal((await read()).state, 'unknown');
        assert.equal((await read()).intervention, true);
        if (scenario === 'stale completion') {
            assert.equal((await read()).lateObservation.reference, 'late-mock-reference');
            assert.equal((await read()).providerReference, undefined);
        }
        await processCourierJob(job);
        assert.equal((await vendor.unsafePost(endpoint + '/pathao', { retry: true })).status, 409);
        assert.equal((await vendor.unsafePost(endpoint + '/courier', redx(1280, true))).status, 409);
        assert.equal(calls, 1);
        assert.equal(await Job.countDocuments({ queue: 'courier' }), 1);
    });
}

test('worker death after independent carrier acceptance enters a durable review hold on restart', { timeout: 60000 }, async t => {
    const { read, vendor, endpoint, calls } = await setup(t);
    const db = await verifyActiveFixture();
    const child = fork(require.resolve('../helpers/checkoutCrashChild.cjs'), [], {
        execArgv: ['--require', require.resolve('../helpers/isolatedAcceptance.cjs')],
        stdio: ['ignore', 'ignore', 'inherit', 'ipc'], windowsHide: true
    });
    const exited = once(child, 'exit');
    t.after(() => { if (child.exitCode == null && !child.killed) child.kill(); });
    const grant = randomBytes(32).toString('hex');
    await db.collection('_checkout_child').insertOne({ _id: grant, parent: process.pid,
        child: child.pid, owner: safeEnvironment(process.env).nonce });
    child.send({ handoff: { database: db.databaseName, grant }, point: 'mock-accepted' });
    assert.equal((await exited)[0], 84);
    const initial = await read();
    assert.equal(initial.state, 'submitting');
    assert.ok(await db.collection('_mock_carrier').findOne({ _id: initial.operationId, accepted: true }));
    await Intent.updateOne({ _id: initial._id }, { $set: { leaseUntil: new Date(0) } });
    await Job.updateOne({ _id: initial.jobId }, { $set: { lockedAt: new Date(0) } });
    assert.equal(await recoverExpiredSubmissions(), 1);
    assert.equal(await recoverExpiredSubmissions(), 0);
    await processCourierJob(await claim());
    const held = await read();
    assert.equal(held.state, 'unknown');
    assert.equal(held.operationId, initial.operationId);
    assert.equal((await vendor.unsafePost(endpoint + '/pathao', {})).status, 409);
    assert.equal(await db.collection('_mock_carrier').countDocuments(), 1);
    assert.deepEqual(calls, []);
});

test('subscription restrictions, changed data or absent adapter cannot reach submission', async t => {
    const { scope, calls, read } = await setup(t);
    const job = await claim();
    const subscription = await Subscription.findOne({ shopId: scope.shop_id });
    await Subscription.collection.updateOne({ _id: subscription._id }, { $set: { status: 'cancelled' } });
    assert.equal((await processCourierJob(job)).blocked, true);
    await Subscription.updateOne({ _id: subscription._id }, { $set: { status: subscription.status } });
    t.mock.method(adapter, 'available', () => false);
    assert.equal((await processCourierJob(job)).blocked, true);
    await holdQueued(job);
    assert.equal((await read()).state, 'reconciliation_required');
    assert.deepEqual(calls, []);
});

test('only attested non-acceptance permits a new generation, old workers cannot resubmit', async t => {
    const { read, vendor, endpoint, calls } = await setup(t);
    const first = await claim();
    t.mock.method(adapter, 'submit', async (_, row) =>
        ({ nonAcceptance: true, operationId: row.operationId, evidence: 'mock-rejection-receipt' }), { times: 1 });
    await processCourierJob(first);
    assert.equal(await read(), null);
    assert.equal((await vendor.unsafePost(endpoint + '/pathao', {})).status, 202);
    const second = await read();
    assert.equal(second.generation, 2);
    assert.notEqual(second.operationId, first.payload.operationId);
    await processCourierJob(first);
    assert.deepEqual(calls, []);
    await processCourierJob(await claim());
    assert.equal((await read()).state, 'accepted');
    assert.deepEqual(calls, ['token', ['pathao', 1280]]);
});
