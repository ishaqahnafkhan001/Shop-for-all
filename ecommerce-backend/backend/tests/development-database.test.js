'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const connectDB = require('../config/db');

function configure(t, mode = 'development', local = '1') {
    for (const [key, value] of Object.entries({ NODE_ENV: mode, SFA_ISOLATED_DEV: local })) {
        const prior = process.env[key];
        t.after(() => {
            if (prior === undefined) delete process.env[key];
            else process.env[key] = prior;
        });
        process.env[key] = value;
    }
}

function fixture(databaseName = 'test', users = [{ user: 'developer' }], namespaces = [{ name: 'orders' }]) {
    const commands = [];
    const db = {
        databaseName,
        async command(command) {
            commands.push(command);
            return { authInfo: {
                authenticatedUsers: users,
                authenticatedUserPrivileges: [{ resource: { db: 'other', collection: '' }, actions: ['find'] }]
            } };
        },
        admin: () => ({ command: async () => ({
            setName: 'fixture', isWritablePrimary: true, localTime: new Date()
        }) }),
        listCollections(filter, options) {
            assert.deepEqual(filter, {});
            assert.deepEqual(options, { nameOnly: true, authorizedCollections: false });
            return { toArray: async () => namespaces };
        },
        collection(name) {
            assert.equal(name, '_schemaMigrations');
            return { listIndexes: () => ({ toArray: async () => [] }), findOne: async () => null };
        }
    };
    const open = async (_, options) => {
        assert.equal(options.autoCreate, false);
        assert.equal(options.autoIndex, false);
        return { connection: { db } };
    };
    return { commands, open, db };
}

test('loopback development API refuses even one existing namespace without a verified schema', async t => {
    configure(t);
    for (const entry of [{ name: 'orders' }, { name: '_schemaMigrations' }, { name: 'other', type: 'view' }]) {
        const { commands, open } = fixture('test', undefined, [entry]);
        await assert.rejects(connectDB.forApi('127.0.0.1', open, 'fixture'), { code: 'SCHEMA_REVIEW_REQUIRED' });
        assert.deepEqual(commands, [{ connectionStatus: 1 }]);
    }
});

test('failed catalog enumeration never implies an empty database or leaks driver details', async t => {
    configure(t);
    const { db, open } = fixture();
    db.listCollections = () => { throw Error('private database details'); };
    await assert.rejects(connectDB.forApi('127.0.0.1', open, 'fixture'), /^Error: Database unavailable\./);
});

test('development API still requires exactly one authenticated database user', async t => {
    configure(t);
    for (const users of [[], [{}, {}], null, 'x']) {
        const { open } = fixture('test', users);
        await assert.rejects(connectDB.forApi('127.0.0.1', open, 'fixture'), { code: 'DATABASE_ROLE_REVIEW_REQUIRED' });
    }
});

test('scripts, other databases and public listeners retain role enforcement', async t => {
    configure(t);
    const { commands, open } = fixture();
    const denied = { code: 'DATABASE_ROLE_REVIEW_REQUIRED' };
    await assert.rejects(connectDB(open, 'fixture'), denied);
    await assert.rejects(connectDB.forApi('0.0.0.0', open, 'fixture'), denied);
    await assert.rejects(connectDB.forApi('127.0.0.1', fixture('test2').open, 'fixture'), denied);
    assert.deepEqual(commands, Array(2).fill({ connectionStatus: 1, showPrivileges: true }));
});

function workerFixture({ database = 'test', users = [{ user: 'developer' }], grants } = {}) {
    const { db, open } = fixture(database);
    db.command = async () => ({ authInfo: {
        authenticatedUsers: users,
        authenticatedUserPrivileges: grants ?? [
            { resource: { db: '', collection: '' }, actions: ['find', 'insert', 'update'] }
        ]
    } });
    db.listCollections = () => assert.fail('Worker must never enter the migration path');
    return open;
}

test('only the saved isolated development worker login on loopback can use broader grants', async t => {
    configure(t);
    const denied = { code: 'DATABASE_ROLE_REVIEW_REQUIRED' };
    const host = '127.0.0.1';
    const open = workerFixture();
    await assert.rejects(connectDB.forWorker(host, 'saved', open, 'saved'), { code: 'SCHEMA_REVIEW_REQUIRED' });
    await assert.rejects(connectDB.forWorker(host, 'saved', open, 'override'), denied);
    await assert.rejects(connectDB.forWorker(host, undefined, open, 'saved'), denied);
    await assert.rejects(connectDB.forWorker('0.0.0.0', 'saved', open, 'saved'), denied);
    await assert.rejects(connectDB.forWorker(host, 'saved', workerFixture({ database: 'test2' }), 'saved'), denied);
    await assert.rejects(connectDB(open, 'saved'), denied);
});

test('local worker exception requires one identity and effective queue and lease permissions', async t => {
    configure(t);
    const denied = { code: 'DATABASE_ROLE_REVIEW_REQUIRED' };
    const start = options => connectDB.forWorker('127.0.0.1', 'saved', workerFixture(options), 'saved');
    for (const users of [[], [{}], [{ user: 'one' }, { user: 'two' }], 'x']) {
        await assert.rejects(start({ users }), denied);
    }
    for (const name of ['jobs', 'workerleases']) {
        for (const missing of ['insert', 'find', 'update']) {
            const grants = ['jobs', 'workerleases'].map(collection => ({
                resource: { db: 'test', collection },
                actions: ['find', 'insert', 'update'].filter(action => collection !== name || action !== missing)
            }));
            await assert.rejects(start({ grants }), denied);
        }
    }
    await assert.rejects(start({ grants: [{ resource: { db: 'elsewhere', collection: '' },
        actions: ['find', 'insert', 'update'] }] }), denied);
});

for (const [mode, flag] of [['production', '1'], ['test', '1'], ['development', '0']]) {
    test(`strict API database role for NODE_ENV=${mode} and SFA_ISOLATED_DEV=${flag}`, async t => {
        configure(t, mode, flag);
        const { commands, open } = fixture();
        await assert.rejects(connectDB.forApi('127.0.0.1', open, 'fixture'), { code: 'DATABASE_ROLE_REVIEW_REQUIRED' });
        assert.deepEqual(commands, [{ connectionStatus: 1, showPrivileges: true }]);
        await assert.rejects(connectDB.forWorker('127.0.0.1', 'saved', workerFixture(), 'saved'),
            { code: 'DATABASE_ROLE_REVIEW_REQUIRED' });
    });
}

test('even an authorized production account cannot initialize an empty database', async t => {
    configure(t, 'production');
    const { db, open } = fixture('test', undefined, []);
    db.command = async () => ({ authInfo: { authenticatedUsers: [{}], authenticatedUserPrivileges: [
        { resource: { db: 'test', collection: '' }, actions: ['find', 'listIndexes'] }
    ] } });
    db.listCollections = () => assert.fail('Production must never enter automatic initialization');
    await assert.rejects(connectDB.forApi('127.0.0.1', open, 'fixture'), { code: 'SCHEMA_REVIEW_REQUIRED' });
});
