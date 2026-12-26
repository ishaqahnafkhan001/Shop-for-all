'use strict';

// No database endpoint or credential is accepted. The first process creates
// only an ownership marker and one throwaway administrator. All application
// checks run on a verified restart with replica authentication enforced.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { mongo: { MongoClient, ObjectId } } = require('mongoose');
const { availablePort, baseEnvironment } = require('./runIsolatedMongo.cjs');
const { marker, replica, verifyProcess, verifyReplica, safeEnvironment } = require('../tests/helpers/ownedMongo.cjs');
const { latest } = require('../migrations/manifest');
const { migrate, verifyRuntime } = require('../migrations/schema');
const { identityReview } = require('../migrations/identityReview');
const { metadata, verifyPrivileges } = require('../migrations/privileges');

const secret = () => randomBytes(32).toString('hex');
const running = child => child?.pid && child.exitCode === null && child.signalCode === null;
let phase = 'initialization';

function grants(database, role) {
    const grant = (collection, actions) => ({ resource: { db: database, collection }, actions });
    const read = grant('', ['listCollections', 'listIndexes', 'find']);
    const crud = ['insert', 'update', 'remove'];
    if (role === 'inspect') return [read];
    if (role === 'migrate') return [
        read, grant(metadata, ['createCollection', ...crud]),
        ...Object.keys(latest.manifest).map(name => grant(name, ['createCollection', 'createIndex']))
    ];
    if (role === 'api' || role === 'worker') return [
        read, grant(role === 'api' ? 'notifications' : 'jobs', crud),
        ...(role === 'api' ? [grant('plancheckoutfences', ['insert', 'update']), grant('vendorplans', ['update']),
            grant('orders', ['insert'])] : []),
        grant('financeentries', ['insert']), grant('financialfacts', ['insert'])
    ];
    throw Error('Unknown fixture role');
}

function clientFor(owner, database, credentials) {
    return new MongoClient('mongodb://127.0.0.1:' + owner.port + '/' + database, {
        directConnection: true, retryWrites: false, serverSelectionTimeoutMS: 12000, connectTimeoutMS: 2000,
        ...(credentials && { auth: credentials, authSource: database, authMechanism: 'SCRAM-SHA-256' }),
        ...(owner.processId && { replicaSet: replica(owner) })
    });
}

async function waitForPrimary(client, owner) {
    for (let attempt = 0; attempt < 120; attempt++) {
        const hello = await client.db('admin').command({ hello: 1 });
        if (hello.isWritablePrimary && hello.setName === replica(owner)) {
            assert.deepEqual(hello.hosts, ['localhost:' + owner.port]);
            return hello.topologyVersion.processId.toHexString();
        }
        await delay(200);
    }
    throw Error('No owned primary');
}

async function shutdown(child, client, owner) {
    const exit = running(child) ? once(child, 'exit') : null;
    if (exit && client) {
        try {
            await verifyProcess(client, owner);
            if (running(child) && child.pid === owner.pid) {
                await client.db('admin').command({ shutdown: 1, force: true, timeoutSecs: 0 });
            }
        }
        catch { /* shutdown closes the socket before a response */ }
    }
    await client?.close().catch(() => {});
    if (exit) {
        const watchdog = setTimeout(() => { if (running(child)) child.kill(); }, 12000);
        try { await exit; } finally { clearTimeout(watchdog); }
    }
}

async function exercise(admin, owner, database) {
    const counters = { roles: 0, denied: 0, startup: 0, indexes: 0 };
    const accounts = new Map();
    const forbidden = async command => {
        await assert.rejects(command, error => error.code === 13);
        counters.denied++;
    };
    phase = 'creating scoped roles';
    await verifyReplica(admin, owner);
    for (const name of ['inspect', 'migrate', 'api', 'worker']) {
        const auth = { username: name, password: secret() };
        await admin.db(database).command({ createRole: name, privileges: grants(database, name), roles: [] });
        await admin.db(database).command({ createUser: name, pwd: auth.password, roles: [name], mechanisms: ['SCRAM-SHA-256'] });
        accounts.set(name, auth);
    }
    const withRole = async (name, action) => {
        await verifyReplica(admin, owner);
        const client = clientFor(owner, database, accounts.get(name));
        try {
            await client.connect();
            assert.equal(await waitForPrimary(client, owner), owner.processId);
            const db = client.db(database);
            if (name) {
                const { authInfo } = await db.command({ connectionStatus: 1 });
                assert.deepEqual(authInfo.authenticatedUsers, [{ user: name, db: database }]);
                counters.roles++;
            }
            return await action(db);
        } finally { await client.close(); }
    };

    phase = 'rejecting anonymous and administrative access';
    await withRole(null, db => forbidden(() => db.collection('users').findOne({})));
    await assert.rejects(verifyPrivileges(admin.db(database)), { code: 'DATABASE_ROLE_REVIEW_REQUIRED' });
    phase = 'read-only inspection';
    await withRole('inspect', async db => {
        await verifyPrivileges(db, 'inspection');
        assert.equal((await migrate(db)).missing.length, latest.indexCount);
        await forbidden(() => db.collection(metadata).insertOne({ _id: 'blocked' }));
        await forbidden(() => db.collection('jobs').createIndex({ blocked: 1 }));
    });

    phase = 'restricted schema installation';
    await withRole('migrate', async db => {
        await verifyPrivileges(db, 'migration');
        await assert.rejects(verifyPrivileges(db, 'runtime'), { code: 'DATABASE_ROLE_REVIEW_REQUIRED' });
        await forbidden(() => db.collection('users').insertOne({ _id: 'blocked' }));
        const applied = await migrate(db, { apply: true, afterCreate: () => { counters.indexes++; } });
        assert.equal(counters.indexes, latest.indexCount);
        assert.equal(applied.blocked.length + applied.retained.length + applied.missing.length, 0);
        await migrate(db, { apply: true, afterCreate: () => assert.fail('Unexpected repeat DDL') });
        assert.deepEqual(await identityReview(db), []);
    });

    for (const role of ['api', 'worker']) {
        phase = 'restricted ' + role + ' checks';
        await withRole(role, async db => {
            await verifyPrivileges(db, 'runtime');
            await verifyRuntime(db);
            counters.startup++;
            const collection = db.collection(role === 'api' ? 'notifications' : 'jobs');
            const { insertedId } = await collection.insertOne({ fixture: true });
            assert.ok((await collection.findOne({ _id: insertedId })).fixture);
            assert.equal((await collection.updateOne({ _id: insertedId }, { $set: { accepted: true } })).matchedCount, 1);
            assert.equal((await collection.deleteOne({ _id: insertedId })).deletedCount, 1);
            await forbidden(() => db.createCollection('not_authorized'));
            await forbidden(() => collection.createIndex({ forbidden: 1 }));
            await forbidden(() => db.collection(metadata).updateOne({ _id: latest.version }, { $set: { probe: true } }));
            await forbidden(() => db.collection('accounts').insertOne({ _id: 'blocked' }));
            await forbidden(() => db.client.db(database + '_other').collection('users').findOne({}));
            const slots = db.collection('plancheckoutfences');
            const key = { planId: new ObjectId(), slot: 0 };
            if (role === 'api') {
                await db.client.withSession(async session => {
                    session.startTransaction({ readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
                    await slots.insertOne({ ...key, revision: 1, stamp: new ObjectId() }, { session });
                    const changed = await slots.updateOne(key, { $set: { stamp: new ObjectId() } }, { session });
                    assert.equal(changed.modifiedCount, 1);
                    await assert.rejects(slots.insertOne({ ...key, revision: 1, stamp: new ObjectId() }, { session }),
                        { code: 11000 });
                    await session.abortTransaction();
                });
                assert.equal(await slots.countDocuments(key), 0);
            } else {
                await forbidden(() => slots.insertOne(key));
                await forbidden(() => slots.updateOne(key, { $set: { stamp: new ObjectId() } }));
            }
            await forbidden(() => slots.deleteOne(key));
            for (const name of ['financeentries', 'financialfacts']) {
                const facts = db.collection(name);
                const { insertedId } = await facts.insertOne({
                    fixture: role, shop_id: new ObjectId(), order_id: new ObjectId(), revision: 1,
                    operationId: role, event: 'fixture', key: role
                });
                await forbidden(() => facts.updateOne({ _id: insertedId }, { $set: { probe: true } }));
                await forbidden(() => facts.deleteOne({ _id: insertedId }));
                assert.equal((await facts.findOne({ _id: insertedId })).fixture, role);
            }
        });
    }
    await verifyReplica(admin, owner);
    return { release: latest.version, ...counters };
}

function validateInput(args, env) {
    if (args.length || !path.isAbsolute(env.SFA_TEST_MONGOD || '') || env.NODE_ENV === 'production' ||
        Object.keys(env).some(key => /mongo.*uri|mongo.*url|^SFA_(?:MIGRATION_|TEST_OWNER)/i.test(key))) {
        throw Error('Unexpected input');
    }
    return env.SFA_TEST_MONGOD;
}

async function run(onReplica = exercise) {
    const binary = validateInput(process.argv.slice(2), process.env);
    if (!(await fs.stat(binary)).isFile()) throw Error('Expected a trusted binary');
    const port = await availablePort();
    const root = await fs.realpath(os.tmpdir());
    const dbPath = await fs.mkdtemp(path.join(root, 'sfa-mongo-'));
    const created = await fs.lstat(dbPath);
    const owner = { dbPath, port, nonce: secret() };
    const keyPath = path.join(dbPath, 'member.key');
    const credentials = { username: 'fixtureAdmin', password: secret() };
    let child, admin, interrupted = false;
    const interrupt = () => {
        interrupted = true;
        if (running(child)) child.kill();
    };
    const launch = async secure => {
        assert.equal(interrupted, false);
        child = spawn(binary, [
            '--bind_ip', '127.0.0.1', '--port', String(port), '--dbpath', dbPath,
            '--replSet', replica(owner), '--wiredTigerCacheSizeGB', '0.25',
            ...(secure ? ['--auth', '--keyFile', keyPath] : []),
            ...(process.platform === 'win32' ? [] : ['--nounixsocket'])
        ], { cwd: dbPath, env: baseEnvironment(process.env, dbPath), windowsHide: true, stdio: 'ignore' });
        await once(child, 'spawn');
        owner.pid = child.pid;
        admin = clientFor(owner, 'admin', secure ? credentials : undefined);
        await admin.connect();
        await verifyProcess(admin, owner);
        assert.ok(running(child));
    };
    process.on('SIGINT', interrupt);
    process.on('SIGTERM', interrupt);
    try {
        phase = 'private bootstrap';
        await launch(false);
        await admin.db('admin').command({ replSetInitiate: {
            _id: replica(owner), members: [{ _id: 0, host: 'localhost:' + owner.port }]
        } });
        owner.processId = await waitForPrimary(admin, owner);
        await marker(admin).insertOne({ _id: owner.nonce, pid: owner.pid });
        await verifyReplica(admin, owner);
        await admin.db('admin').command({
            createUser: credentials.username, pwd: credentials.password, roles: ['root'], mechanisms: ['SCRAM-SHA-256']
        });
        const priorPid = owner.pid;
        await shutdown(child, admin, owner);
        child = admin = null;
        phase = 'authenticated restart';
        await fs.writeFile(keyPath, randomBytes(64).toString('base64'), { mode: 0o600, flag: 'wx' });
        await launch(true);
        const restartId = await waitForPrimary(admin, owner);
        assert.notEqual(restartId, owner.processId);
        owner.processId = restartId;
        assert.equal((await marker(admin).updateOne({ _id: owner.nonce, pid: priorPid }, { $set: { pid: owner.pid } })).matchedCount, 1);
        safeEnvironment({ NODE_ENV: 'test', SFA_TEST_OWNER: JSON.stringify(owner) });
        await verifyReplica(admin, owner);
        const report = await onReplica(admin, owner, 'sfa_fixture_' + randomBytes(12).toString('hex'));
        phase = 'cleanup';
        return report;
    } finally {
        await shutdown(child, admin, owner);
        process.off('SIGINT', interrupt);
        process.off('SIGTERM', interrupt);
        const current = await fs.lstat(dbPath);
        if (!current.isDirectory() || current.dev !== created.dev || current.ino !== created.ino ||
            !/^sfa-mongo-[a-zA-Z0-9]{6}$/.test(path.basename(dbPath)) || path.dirname(dbPath) !== root ||
            await fs.realpath(dbPath) !== dbPath) throw Error('Directory changed');
        await fs.rm(dbPath, { recursive: true, maxRetries: 5 });
    }
}

if (require.main === module) run().then(report => console.log(JSON.stringify(report))).catch(error => {
    const code = Number.isInteger(error.code) ? error.code : 'aborted';
    console.error('Restricted replica exercise stopped during', phase, code);
    process.exitCode = 1;
});

module.exports = { validateInput, withOwnedReplica: run, grants, clientFor };
