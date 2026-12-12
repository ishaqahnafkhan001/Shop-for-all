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
    return Object.freeze(owner);
};

const createClient = (owner, database) => new mongoose.mongo.MongoClient(
    'mongodb://127.0.0.1:' + owner.port + '/' + database, {
        directConnection: true, serverSelectionTimeoutMS: 5000, connectTimeoutMS: 1500,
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

async function verifyReplica(client, owner) {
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
async function connectTestDatabase() {
    const owner = safeEnvironment(process.env);
    // Require our preload before handing Mongoose a connection. Model.init()
    // may perform collection or index writes immediately on connection.
    if (!require.cache[require.resolve('./isolatedAcceptance.cjs')]?.loaded ||
        active || mongoose.connection.readyState !== 0) refuse();
    const database = workerDatabase;
    const client = createClient(owner, database);
    try {
        await client.connect();
        await verifyReplica(client, owner);
        mongoose.connection.setClient(client);
        active = { client, database, owner };
    } catch (error) {
        await client.close();
        throw error;
    }
}

async function clearCollections() {
    const owner = safeEnvironment(process.env);
    const connection = mongoose.connection;
    if (!active || JSON.stringify(owner) !== JSON.stringify(active.owner) ||
        connection.readyState !== 1 || connection.getClient() !== active.client ||
        connection.db.databaseName !== active.database || connection.name !== active.database ||
        connection.host !== '127.0.0.1' || connection.port !== owner.port) refuse();
    const { client, database } = active;
    await verifyReplica(client, owner);
    // Use the checked client and generated name, never a mutable global handle.
    const collections = await client.db(database).collections();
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
    connectTestDatabase, clearCollections, closeTestDatabase };
