'use strict';

// Standalone operational rehearsal, never an integration-suite preload.
// No command-line inputs or customer database endpoints are accepted.
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { randomBytes, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { withOwnedReplica, grants, clientFor } = require('./runRestrictedMongo.cjs');
const { baseEnvironment, availablePort } = require('./runIsolatedMongo.cjs');
const { replica, verifyReplica } = require('../tests/helpers/ownedMongo.cjs');
const { latest } = require('../migrations/manifest');
const { migrate, verifyRuntime } = require('../migrations/schema');
const { verifyPrivileges } = require('../migrations/privileges');
const mongoose = require('mongoose');

const backend = path.resolve(__dirname, '..');
const root = path.resolve(backend, '../..');
const localOnly = path.join(root, 'scripts/verification/local-only.cjs');
const secret = () => randomBytes(32).toString('hex');
const running = child => child?.pid && child.exitCode === null && child.signalCode === null;
let phase = 'preflight';

async function until(label, check, timeout = 90000) {
    phase = label;
    const end = Date.now() + timeout;
    do {
        if (await check()) return;
        await delay(250);
    } while (Date.now() < end);
    throw Error('Deadline expired.');
}

async function install(admin, owner, database) {
    const create = async (username, privileges) => {
        const auth = { username, password: secret() };
        await admin.db(database).command({ createRole: username, privileges, roles: [] });
        await admin.db(database).command({ createUser: username, pwd: auth.password,
            mechanisms: ['SCRAM-SHA-256'], roles: [username] });
        return auth;
    };
    await verifyReplica(admin, owner);
    const migrator = clientFor(owner, database, await create('schema', grants(database, 'migrate')));
    try {
        await migrator.connect();
        const db = migrator.db(database);
        await verifyPrivileges(db, 'migration');
        assert.equal((await migrate(db)).missing.length, latest.indexCount);
        const applied = await migrate(db, { apply: true });
        assert.equal(applied.blocked.length + applied.retained.length + applied.missing.length, 0);
    } finally { await migrator.close(); }
    const writes = ['shops', 'vendorplans', 'subscriptions', 'banners', 'workerleases', 'jobs', 'platformauditlogs'];
    // Even empty polling lanes issue conditional update commands to claim work.
    const claims = ['platformauditoutboxes', 'scheduledsales', 'checkoutattempts'];
    return create('rehearsal', [...grants(database, 'inspect'), ...[...writes, ...claims].map(collection => ({
        resource: { db: database, collection }, actions: claims.includes(collection) ? ['update'] : ['insert', 'update']
    }))]);
}

async function launch(owner, database, auth, mode, children) {
    const port = await availablePort();
    const ring = () => JSON.stringify({ active: 'fixture', keys: { fixture: secret() } });
    const child = fork(path.join(backend, 'workers/index.js'), [], {
        execArgv: ['--require', localOnly, '--require', path.join(backend, 'tests/helpers/workerRecoveryGate.cjs')],
        cwd: backend, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
        env: {
            ...baseEnvironment(process.env, owner.dbPath), NODE_ENV: 'development', SFA_ISOLATED_DEV: '1',
            DOTENV_CONFIG_QUIET: 'true', SMS_MOCK_MODE: 'true', AI_ACCOUNTING_VERSION: '0',
            SFA_WORKER_REHEARSAL: mode, WORKER_HEALTH_PORT: String(port),
            JWT_SECRET: secret(), CSRF_SECRET: secret(), SFA_SESSION_KEYS: ring(), SFA_PROOF_KEYS: ring(),
            SFA_CHECKOUT_KEYS: ring(), SFA_COURIER_KEYS: ring(), SFA_ASSET_KEYS: ring(),
            COD_EVIDENCE_KEYS: ring(), COD_EVIDENCE_DEDUP_KEY: secret(), MARKETING_UNSUBSCRIBE_SECRET: secret(),
            MONGO_URI: 'mongodb://' + auth.username + ':' + auth.password + '@127.0.0.1:' + owner.port +
                '/' + database + '?directConnection=true&replicaSet=' + replica(owner)
        }
    });
    const marks = new Set();
    child.on('message', name => marks.add(name));
    children.push(child);
    await once(child, 'spawn');
    const probe = async endpoint => {
        assert.ok(running(child));
        const response = await fetch('http://127.0.0.1:' + port + endpoint, {
            redirect: 'error', signal: AbortSignal.timeout(5000)
        }).catch(() => null);
        if (!response?.ok) return false;
        assert.equal(response.headers.get('cache-control'), 'no-store');
        return (await response.json()).success === true;
    };
    await until(mode + ' startup', async () => {
        assert.ok(running(child));
        return marks.has('started') && await probe('/live') && await probe('/ready');
    });
    return { child, probe, marks };
}

async function exercise(admin, owner, database) {
    // No ambient provider or cache settings may reach application modules.
    process.env = { ...baseEnvironment(process.env, owner.dbPath), NODE_ENV: 'development',
        SFA_ISOLATED_DEV: '1', SMS_MOCK_MODE: 'true', AI_ACCOUNTING_VERSION: '0' };
    phase = 'restricted setup';
    const auth = await install(admin, owner, database);
    const client = clientFor(owner, database, auth);
    const children = [];
    try {
        await verifyReplica(admin, owner);
        await client.connect();
        const db = client.db(database);
        await verifyPrivileges(db);
        await verifyRuntime(db);
        mongoose.set('autoIndex', false);
        mongoose.set('autoCreate', false);
        mongoose.connection.setClient(client);
        const { createPlanWork, claimPage, runClaim } = require('../services/billing/subscriptionReconciliationService');
        const { enqueueJob, completeJob, requeueJobs } = require('../services/jobQueueService');
        const { workerReady, queueMetrics } = require('../services/workers/health');
        const { PLAN_DEFINITIONS } = require('../config/subscriptionPlans');
        const id = () => new mongoose.Types.ObjectId();
        const plan = { ...PLAN_DEFINITIONS.beginner, _id: id(), configRevision: 1, isActive: true, __v: 0 };
        const shopId = id(), subscriptionId = id(), operationId = randomUUID();
        const banners = db.collection('banners');
        const subscriptions = db.collection('subscriptions');
        const current = () => subscriptions.findOne({ _id: subscriptionId });
        const beat = () => db.collection('workerleases').findOne({ key: 'scheduler:healthy' });
        const audits = () => db.collection('platformauditlogs').countDocuments({
            shop_id: shopId, entityId: subscriptionId, action: 'billing.reconciliation_completed',
            'metadata.operationId': operationId
        });
        phase = 'synthetic seed';
        await db.collection('vendorplans').insertOne(plan);
        await db.collection('shops').insertOne({ _id: shopId, subdomain: 'fixture', shopName: 'Synthetic',
            isActive: true, approvalStatus: 'Approved' });
        await subscriptions.insertOne({ _id: subscriptionId, shopId, planId: plan._id,
            activePlanSlug: plan.slug, activePlanName: plan.name, entitlementVersion: 1,
            status: 'trialing', trialStartedAt: new Date(), trialEndsAt: new Date(Date.now() + 7 * 86400000),
            planWork: { ...createPlanWork({ plan, operationId }), stage: 'banners' } });
        const rows = Array.from({ length: 33 }, () => ({ _id: id(), title: 'Synthetic',
            shop_id: shopId, isActive: true, images: ['fixture'] }));
        const foreign = { ...rows[0], _id: id(), shop_id: id() };
        await banners.insertMany([...rows, foreign]);
        const request = { queue: 'support', name: 'support.vendor_email', shop_id: shopId,
            payload: { ticketId: id() }, idempotencyKey: randomUUID() };
        const job = await enqueueJob(request);
        const delivery = () => db.collection('jobs').findOne({ _id: job._id });
        assert.equal(await workerReady(), false);

        const first = await launch(owner, database, auth, 'interrupt', children);
        await until('durable handoff and second page write', () => {
            assert.ok(running(first.child));
            return first.marks.has('handoff') && first.marks.has('page');
        });
        const interrupted = await current();
        const claim = await delivery();
        const initialBeat = await beat();
        assert.equal(interrupted.planWork.status, 'running');
        assert.equal(interrupted.planWork.processed, 32);
        assert.ok(interrupted.planWork.cursor.equals(rows[31]._id));
        assert.ok(interrupted.planWork.lease);
        assert.equal(claim.status, 'running');
        assert.ok(claim.handoffAt && claim.lockId);
        assert.equal(await workerReady(), true);
        const firstExit = once(first.child, 'exit');
        assert.ok(first.child.kill('SIGKILL'));
        await firstExit;
        const crashed = Date.now();
        phase = 'durability after abrupt exit';
        assert.equal(await audits(), 0);
        assert.equal(await banners.countDocuments({ shop_id: shopId, isActive: false }), 32);
        assert.equal((await banners.findOne({ _id: rows[32]._id })).isActive, true);
        assert.equal(await claimPage(subscriptionId), null);
        assert.equal((await current()).planWork.lease, interrupted.planWork.lease);
        // Wait out the actual heartbeat. A dead worker can still look fresh.
        await until('expired heartbeat', async () => !await workerReady(), 45000);
        const heartbeatLossMs = Date.now() - crashed;
        assert.ok(Date.now() >= +(await beat()).lockedUntil);
        assert.deepEqual([...first.marks].filter(name => name.startsWith('failed:')), []);
        console.log('Lost worker readiness. Committed cursor retained at 32.');

        // Age only this synthetic handoff. The 90-second plan lease expires
        // naturally and must not be bypassed by the replacement.
        phase = 'expired handoff';
        assert.equal((await db.collection('jobs').updateOne({
            _id: job._id, status: 'running', lockId: claim.lockId, handoffAt: claim.handoffAt
        }, { $set: { lockedAt: new Date(0) } })).modifiedCount, 1);
        await verifyReplica(admin, owner);
        const second = await launch(owner, database, auth, 'replace', children);
        assert.equal(await workerReady(), true);
        assert.notEqual((await beat()).ownerId, initialBeat.ownerId);
        assert.ok(Date.now() < +interrupted.planWork.nextRetryAt);
        assert.equal((await current()).planWork.lease, interrupted.planWork.lease);
        await until('handoff held', async () => (await delivery()).status === 'dead');
        assert.equal((await delivery()).attempts, 1);
        assert.equal((await queueMetrics()).held, 1);
        assert.equal((await completeJob(claim)).modifiedCount, 0);
        assert.equal((await requeueJobs({ _id: job._id })).modifiedCount, 0);
        assert.ok((await enqueueJob(request))._id.equals(job._id));
        await assert.rejects(enqueueJob({ ...request, payload: { ticketId: id() } }), { code: 'JOB_INPUT_CONFLICT' });

        await until('replacement cursor advance', async () => {
            assert.ok(running(second.child));
            const { planWork } = await current();
            if (planWork.processed === 32) return false;
            assert.ok(Date.now() >= +interrupted.planWork.nextRetryAt);
            assert.equal(planWork.processed, 33);
            return true;
        }, 135000);
        const resumedMs = Date.now() - crashed;
        assert.equal(await runClaim(interrupted, interrupted.planWork.lastAttemptAt), null);
        await until('final reconciliation', async () => (await current()).planWork.status === 'completed');
        const final = (await current()).planWork;
        assert.equal(final.operationId, operationId);
        assert.equal(final.processed, 33);
        assert.equal(final.summary.banners, 33);
        assert.equal(final.lease, null);
        assert.equal(final.stage, 'done');
        assert.equal(await claimPage(subscriptionId), null);
        assert.equal(await audits(), 1);
        assert.equal(await banners.countDocuments({ shop_id: shopId, isActive: false, planPreviousActive: true }), 33);
        assert.deepEqual(await banners.findOne({ _id: foreign._id }), foreign);
        assert.equal((await delivery()).attempts, 1);
        assert.equal((await delivery()).status, 'dead');
        assert.equal(await db.collection('jobs').countDocuments({ idempotencyKey: request.idempotencyKey }), 1);
        assert.ok(await second.probe('/ready'));
        const completedMs = Date.now() - crashed;
        phase = 'cooperative shutdown';
        const secondExit = once(second.child, 'exit');
        second.child.send('drain');
        await until('drain', () => !running(second.child), 30000);
        assert.equal((await secondExit)[0], 0);
        assert.deepEqual([...second.marks].filter(name => name.startsWith('failed:')), []);
        assert.equal(await workerReady(), false);
        assert.equal(+(await beat()).lockedUntil, 0);
        await verifyReplica(admin, owner);
        return { release: latest.version, heartbeatLossMs, resumedMs, completedMs,
            committedBeforeLoss: 32, committedAfterResume: final.processed, auditRecords: 1,
            staleCompletions: 0, handoffAttempts: 1, held: 1, gracefulExit: true };
    } finally {
        for (const child of children) if (running(child)) {
            const exit = once(child, 'exit');
            child.kill('SIGKILL');
            await exit;
        }
        await mongoose.disconnect();
        await client.close();
    }
}

async function main() {
    assert.equal(process.versions.node.split('.')[0], '22');
    for (const directory of [root, backend]) {
        assert.ok(!fs.readdirSync(directory).some(name => /^\.env(?:\.|$)/i.test(name) && !name.endsWith('.example')));
    }
    require(localOnly);
    return withOwnedReplica(exercise);
}

main().then(result => console.log(JSON.stringify(result))).catch(error => {
    const frame = error.stack?.split('\n').find(line => line.includes('runWorkerRecovery.cjs:'));
    console.error('Worker rehearsal stopped during', phase, error.name, frame?.match(/:\d+:\d+/)?.[0] || '');
    process.exitCode = 1;
});
