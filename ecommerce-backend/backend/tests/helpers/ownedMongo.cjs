'use strict';

const path = require('node:path');
const { randomBytes } = require('node:crypto');
const mongoose = require('mongoose');

// No caller-supplied URI, hosts, credentials, database names or driver options.
// The run marker lives outside every database a test can sweep.
const replica = owner => 'sfa_' + owner.nonce.slice(0, 16);
const marker = client => client.db('sfa_run_control').collection('owners');
const refuse = () => {
    if (process.argv[1]?.endsWith('.browser.cjs')) {
        throw new Error('Unverified disposable MongoDB. Browser tests also require network isolation for Chrome and frontend child processes. Direct execution is blocked.');
    }
    throw new Error('Unverified disposable MongoDB. Use npm run test:integration:local.');
};
const safeEnvironment = env => {
    if (env.NODE_ENV !== 'test' || Object.keys(env).some(key => /mongo.*uri|mongo.*url/i.test(key))) refuse();
    let owner;
    try { owner = JSON.parse(env.SFA_TEST_OWNER); } catch { refuse(); }
    if (!owner || !Number.isInteger(owner.port) || owner.port < 1024 || owner.port > 65535 ||
        !Number.isInteger(owner.pid) || owner.pid <= 0 ||
        !/^[a-f0-9]{64}$/.test(owner.nonce) || !/^[a-f0-9]{24}$/.test(owner.processId) ||
        typeof owner.dbPath !== 'string' || !path.isAbsolute(owner.dbPath) ||
        !/^sfa-mongo-[a-zA-Z0-9]{6}$/.test(path.basename(owner.dbPath))) refuse();
    if (Object.hasOwn(owner, 'peers')) {
        if (!Array.isArray(owner.peers) || owner.peers.length !== 2) refuse();
        const all = [owner, ...owner.peers];
        for (const peer of owner.peers) {
            if (!peer || Object.hasOwn(peer, 'peers') || peer.nonce !== owner.nonce) refuse();
            safeEnvironment({ ...env, SFA_TEST_OWNER: JSON.stringify(peer) });
            Object.freeze(peer);
        }
        for (const field of ['pid', 'port', 'dbPath', 'processId']) {
            if (new Set(all.map(member => member[field])).size !== 3) refuse();
        }
        Object.freeze(owner.peers);
    }
    return Object.freeze(owner);
};

// Only the isolated process-exit probes incur a cold driver startup while
// their parent is already serving an HTTP fixture on the same replica.
const crashProbe = process.argv[1] === path.join(__dirname, 'checkoutCrashChild.cjs');
const createClient = (owner, database) => new mongoose.mongo.MongoClient(
    'mongodb://127.0.0.1:' + owner.port + '/' + database, {
        directConnection: true, monitorCommands: crashProbe,
        serverSelectionTimeoutMS: crashProbe ? 10000 : 5000,
        connectTimeoutMS: crashProbe ? 5000 : 1500,
        retryWrites: false, ...(owner.processId ? { replicaSet: replica(owner) } : {})
    }
);

// Verify the freshly spawned PID, actual CLI options and database directory
// before the runner sends even the first replica-set initialization command.
async function verifyProcess(client, owner) {
    const admin = client.db('admin');
    const { pid, version } = await admin.command({ serverStatus: 1 });
    const { parsed } = await admin.command({ getCmdLineOpts: 1 });
    if (pid !== owner.pid || !/^7\./.test(version) ||
        parsed?.net?.port !== owner.port || parsed.net.bindIp !== '127.0.0.1' ||
        path.resolve(parsed.storage.dbPath) !== owner.dbPath ||
        (parsed.replication?.replSet || parsed.replication?.replSetName) !== replica(owner)) refuse();
}

// Election-only fixtures require every advertised endpoint to be one of
// three separately owned loopback processes. No seed URI comes from a caller.
async function verifyMembers(owner) {
    const members = [owner, ...owner.peers];
    const hosts = members.map(member => 'localhost:' + member.port).sort();
    let primary;
    for (const member of members) {
        const direct = createClient(member, 'admin');
        try {
            await direct.connect();
            await verifyProcess(direct, member);
            const hello = await direct.db('admin').command({ hello: 1 });
            if (hello.setName !== replica(member) || hello.me !== 'localhost:' + member.port ||
                hello.hosts?.length !== 3 || hello.hosts.slice().sort().some((host, i) => host !== hosts[i]) ||
                hello.arbiters?.length || hello.passives?.length ||
                String(hello.topologyVersion?.processId) !== member.processId ||
                (!hello.isWritablePrimary && !hello.secondary)) refuse();
            if (hello.isWritablePrimary) {
                if (primary) refuse();
                primary = member;
            }
            if (!(await marker(direct).findOne({ _id: member.nonce, pid: owner.pid },
                { readPreference: 'secondaryPreferred' }))) refuse();
        } finally {
            await direct.close();
        }
    }
    if (!primary) refuse();
    return primary;
}

async function verifyReplica(client, owner) {
    if (owner.peers) {
        const primary = await verifyMembers(owner);
        await verifyProcess(client, primary);
        const hello = await client.db('admin').command({ hello: 1 });
        if (!hello.isWritablePrimary || hello.me !== 'localhost:' + primary.port ||
            String(hello.topologyVersion?.processId) !== primary.processId ||
            !(await marker(client).findOne({ _id: owner.nonce, pid: owner.pid }))) refuse();
        return;
    }
    await verifyProcess(client, owner);
    const hello = await client.db('admin').command({ hello: 1 });
    const address = 'localhost:' + owner.port;
    if (hello.setName !== replica(owner) || !hello.isWritablePrimary ||
        hello.me !== address || hello.hosts?.length !== 1 || hello.hosts[0] !== address ||
        String(hello.topologyVersion?.processId) !== owner.processId ||
        !(await marker(client).findOne({ _id: owner.nonce, pid: owner.pid }))) refuse();
}

// Node isolates suites in separate workers. Reuse the generated name within a
// worker so reconnects preserve indexes and cannot create thousands of tables.
const workerDatabase = 'sfa_fixture_' + randomBytes(12).toString('hex');
let active;
async function connectTestDatabase(handoff) {
    const owner = safeEnvironment(process.env);
    // Require our preload before handing Mongoose a connection. Model.init()
    // may perform collection or index writes immediately on connection.
    if (!require.cache[require.resolve('./isolatedAcceptance.cjs')]?.loaded ||
        active || mongoose.connection.readyState !== 0) refuse();
    let database = workerDatabase;
    // Crash injector must redeem a one-use grant from its live test parent.
    // No URI or caller-selected database is accepted by a normal suite.
    if (handoff !== undefined) {
        if (!process.send || !process.connected || process.argv[1] !== path.join(__dirname, 'checkoutCrashChild.cjs') ||
            !/^sfa_fixture_[a-f0-9]{24}$/.test(handoff?.database) || !/^[0-9a-f]{64}$/.test(handoff?.grant)) refuse();
        database = handoff.database;
    }
    if (owner.peers) await verifyMembers(owner);
    const client = owner.peers ? new mongoose.mongo.MongoClient(
        'mongodb://' + [owner, ...owner.peers].map(m => 'localhost:' + m.port).join(',') + '/' + database,
        { replicaSet: replica(owner), family: 4, retryWrites: false, serverSelectionTimeoutMS: 20000,
            heartbeatFrequencyMS: 500, connectTimeoutMS: 2000 }
    ) : createClient(owner, database);
    try {
        await client.connect();
        await verifyReplica(client, owner);
        if (handoff) {
            const grant = await client.db(database).collection('_checkout_child').deleteOne({
                _id: handoff.grant, parent: process.ppid, child: process.pid, owner: owner.nonce
            });
            if (grant.deletedCount !== 1) refuse();
        }
        mongoose.connection.setClient(client);
        active = { client, database, owner };
    } catch (error) {
        await client.close();
        throw error;
    }
}

async function verifyActiveFixture() {
    const owner = safeEnvironment(process.env);
    const connection = mongoose.connection;
    if (!active || JSON.stringify(owner) !== JSON.stringify(active.owner) ||
        connection.readyState !== 1 || connection.getClient() !== active.client ||
        connection.db.databaseName !== active.database || connection.name !== active.database ||
        connection.host !== (owner.peers ? 'localhost' : '127.0.0.1') || connection.port !== owner.port) refuse();
    const { client, database } = active;
    await verifyReplica(client, owner);
    return client.db(database);
}

async function clearCollections() {
    const fixture = await verifyActiveFixture();
    // Use the checked client and generated name, never a mutable global handle.
    const collections = await fixture.collections();
    await Promise.all(collections.map(collection => collection.deleteMany({})));
}

async function closeTestDatabase() {
    if (active) {
        const { client } = active;
        active = null;
        if (mongoose.connection.getClient() === client) await mongoose.disconnect();
        else await client.close();
    }
}

module.exports = { safeEnvironment, replica, marker, createClient, verifyProcess, verifyReplica,
    connectTestDatabase, clearCollections, closeTestDatabase, verifyActiveFixture };
