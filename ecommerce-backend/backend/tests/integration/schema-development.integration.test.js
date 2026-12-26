'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { connectTestDatabase, closeTestDatabase } = require('../helpers/ownedMongo.cjs');
const { latest, chain } = require('../../migrations/manifest');
const { migrate, verifyRuntime } = require('../../migrations/schema');
const connectDB = require('../../config/db');

async function developmentFixture(t, previous = false) {
    mongoose.set('autoCreate', false);
    mongoose.set('autoIndex', false);
    await connectTestDatabase();
    t.after(closeTestDatabase);
    // The runner reuses its database across tests. Keep the historical
    // catalog separate from the interrupted first-start case.
    const db = previous ? mongoose.connection.getClient().db(mongoose.connection.name + '_previous')
        : mongoose.connection.db;
    // All operations stay on the owned, randomly named fixture. Only the name
    // reported to startup and the authenticated grants are simulated.
    const actions = ['find', 'listIndexes', 'createCollection', 'insert', 'update', 'remove'];
    const local = {
        databaseName: 'test', client: db.client,
        admin: () => db.admin(),
        collection: (...args) => db.collection(...args),
        listCollections: (...args) => db.listCollections(...args),
        command: async () => ({ authInfo: { authenticatedUsers: [{ user: 'developer' }],
            authenticatedUserPrivileges: [{ resource: { db: '', collection: '' }, actions }] } })
    };
    const open = async () => ({ connection: { db: local } });
    const start = () => connectDB.forApi('127.0.0.1', open, 'fixture');
    const worker = () => connectDB.forWorker('127.0.0.1', 'fixture', open, 'fixture');
    const review = { code: 'SCHEMA_REVIEW_REQUIRED' };
    const prior = process.env.NODE_ENV;
    const flag = process.env.SFA_ISOLATED_DEV;
    t.after(() => {
        process.env.NODE_ENV = prior;
        if (flag === undefined) delete process.env.SFA_ISOLATED_DEV;
        else process.env.SFA_ISOLATED_DEV = flag;
    });
    process.env.NODE_ENV = 'development';
    process.env.SFA_ISOLATED_DEV = '1';
    return { db, local, actions, open, start, worker, review };
}

test('local first start requires an empty catalog, installs once and never repairs drift', async t => {
    const { db, local, actions, start, worker, review } = await developmentFixture(t);
    await assert.rejects(start(), { code: 'DATABASE_ROLE_REVIEW_REQUIRED' });
    assert.deepEqual(await db.listCollections().toArray(), []);
    actions.push('createIndex');
    await assert.rejects(worker(), review);
    assert.deepEqual(await db.listCollections().toArray(), []);
    const unrelated = db.collection('unrelated');
    await db.createCollection('unrelated');
    await assert.rejects(start(), review);
    await unrelated.insertOne({ _id: 'keep' });
    await assert.rejects(start(), review);
    assert.deepEqual(await unrelated.findOne({}), { _id: 'keep' });
    assert.deepEqual((await db.listCollections().toArray()).map(c => c.name), ['unrelated']);
    await unrelated.drop();

    await start();
    const records = db.collection('_schemaMigrations');
    const receipt = await records.findOne({ _id: latest.version });
    assert.equal(receipt.state, 'verified');
    assert.equal(receipt.indexCount, latest.indexCount);
    await worker();
    assert.deepEqual(await records.findOne({ _id: latest.version }), receipt);
    assert.equal((await verifyRuntime(local)).missing.length, 0);
    assert.equal(await records.countDocuments({}), 1);
    await unrelated.insertOne({ _id: 'keep' });
    await start();
    assert.deepEqual(await records.findOne({ _id: latest.version }), receipt);
    assert.deepEqual(await unrelated.findOne({}), { _id: 'keep' });
    await records.updateOne({ _id: latest.version }, { $set: { state: 'building' } });
    await assert.rejects(worker(), review);
    await assert.rejects(start(), review);
    assert.equal((await records.findOne({ _id: latest.version })).state, 'building');
});

test('only an intact 011 development catalog can start without upgrading to 012', async t => {
    const { db, local, open, start, worker, review } = await developmentFixture(t, true);
    const records = db.collection('_schemaMigrations');
    const previous = chain.find(row => row.version === '011-store-builder-assets');
    const building = release => ({
        _id: release.version, checksum: release.checksum, database: local.databaseName,
        indexCount: release.indexCount, parent: release.parent, state: 'building', owner: 'fixture'
    });
    // Install the actual historical catalog through the guarded fixture migrator.
    await records.insertOne(building(previous));
    await migrate(local, { apply: true, resume: previous.version });
    const original = await records.find().toArray();
    const before = await db.listCollections().toArray();
    const check = () => verifyRuntime(local);
    await assert.rejects(check(), review);
    await assert.rejects(connectDB.forApi('0.0.0.0', open, 'fixture'), { code: 'DATABASE_ROLE_REVIEW_REQUIRED' });
    await start();
    await worker();
    assert.equal(connectDB.hasChapterStorage(local), false);
    const pages = require('../../services/assets/chapterPages');
    const res = { set() {}, status(code) { this.code = code; return this; }, json(body) { return body; } };
    const input = { tenantId: 'fixture', planAccess: { storeBuilderAccess: 'full' } };
    const theme = { studio: { chapter: { records: [{ pages: [{ id: 'page' }] }] } } };
    const saved = mongoose.connection.db;
    try {
        mongoose.connection.db = local;
        const response = await pages.upload(input, res);
        assert.equal(res.code, 503);
        assert.equal(response.code, 'CHAPTER_STORAGE_UNAVAILABLE');
        await assert.rejects(pages.validatePages('fixture', theme), { code: 'INVALID_CHAPTER_PAGE' });
        await assert.rejects(pages.publishPages('fixture', {}, theme, {}), { code: 'INVALID_CHAPTER_PAGE' });
        await pages.validatePages('fixture', { studio: { chapter: { records: [{ sample: 'Text excerpt' }] } } });
    } finally { mongoose.connection.db = saved; }
    assert.deepEqual(await records.find().toArray(), original);
    assert.deepEqual(await db.listCollections().toArray(), before);

    await records.insertOne({ _id: 'schema-writer', owner: 'other', expires: new Date(Date.now() + 60000) });
    await assert.rejects(start(), review);
    await records.deleteOne({ _id: 'schema-writer' });
    await records.insertOne(building(latest));
    await assert.rejects(start(), review);
    await assert.rejects(worker(), review);
    await records.deleteOne({ _id: latest.version });

    // A missing original index or an unrecorded partial upgrade both fail closed.
    const collection = local.collection;
    local.collection = (name, ...args) => name === 'storebuilderassets'
        ? { listIndexes: () => ({ toArray: async () => [] }) } : collection(name, ...args);
    await assert.rejects(start(), review);
    local.collection = collection;
    await db.createCollection('chapterpages');
    await assert.rejects(start(), review);
    assert.deepEqual(await records.find().toArray(), original);
    await migrate(local, { apply: true });
    await start();
    assert.equal(connectDB.hasChapterStorage(local), true);
    assert.equal((await check()).missing.length, 0);
});

test('a collection appearing during the locked preflight prevents automatic index creation', async t => {
    await connectTestDatabase();
    t.after(closeTestDatabase);
    const db = mongoose.connection.getClient().db(mongoose.connection.name + '_race');
    const catalog = db.listCollections.bind(db);
    let reads = 0;
    const guarded = {
        databaseName: db.databaseName, client: db.client, admin: () => db.admin(),
        collection: (...args) => db.collection(...args),
        listCollections: (...args) => ({ async toArray() {
            if (++reads === 2) await db.collection('otherWriter').insertOne({ _id: 1 });
            return catalog(...args).toArray();
        } })
    };
    await assert.rejects(migrate(guarded, { apply: true, emptyOnly: true }), { code: 'SCHEMA_REVIEW_REQUIRED' });
    assert.equal(await db.collection('_schemaMigrations').countDocuments({}), 0);
    assert.deepEqual((await catalog().toArray()).map(c => c.name).sort(), ['_schemaMigrations', 'otherWriter']);
});
