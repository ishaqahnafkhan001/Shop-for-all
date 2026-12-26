'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { connectTestDatabase, closeTestDatabase } = require('../helpers/ownedMongo.cjs');
const { migrate, manifest, VERSION, verifyRuntime } = require('../../migrations/schema');
const connectDB = require('../../config/db');

test('EA-14 empty replica, interrupted writer, contested lock, resumption and simultaneous runtime boot', async t => {
    mongoose.set('autoCreate', false);
    mongoose.set('autoIndex', false);
    await connectTestDatabase();
    t.after(closeTestDatabase);
    const { db } = mongoose.connection;
    const before = await db.listCollections().toArray();
    const dry = await migrate(db);
    assert.equal(dry.missing.length, Object.values(manifest).flat().length);
    assert.deepEqual(dry.blocked, []);
    assert.deepEqual(await db.listCollections().toArray(), before);
    await assert.rejects(verifyRuntime(db), { code: 'SCHEMA_REVIEW_REQUIRED' });
    const records = db.collection('_schemaMigrations');
    const previous = { _id: '001-indexes' };
    await records.insertOne({ ...previous, checksum: 'unexpected', state: 'verified' });
    await assert.rejects(migrate(db), { code: 'MANIFEST_CHANGED' });
    const checksum = require('node:crypto').createHash('sha256')
        .update(JSON.stringify(require('../../migrations/001-indexes.json'))).digest('hex');
    await records.updateOne(previous, { $set: { checksum, state: 'building' } });
    await assert.rejects(migrate(db, { apply: true }), { code: 'PRIOR_MIGRATION_INCOMPLETE' });
    await records.updateOne(previous, { $set: { state: 'verified' } });
    await assert.rejects(migrate(db, { apply: true, afterCreate: async () => {
        await assert.rejects(migrate(db, { apply: true }), { code: 'MIGRATION_LOCKED' });
        throw new Error('Simulated interruption');
    } }), /Simulated interruption/);
    assert.equal((await records.findOne({ _id: VERSION })).state, 'building');
    await records.insertOne({ _id: 'schema-writer', owner: 'abandoned', expires: new Date(0) });
    const done = await migrate(db, { apply: true });
    assert.deepEqual(done.blocked, []);
    assert.deepEqual(done.missing, []);
    assert.equal((await records.findOne({ _id: VERSION })).state, 'verified');
    const repeat = await migrate(db, { apply: true, afterCreate: () => assert.fail('Already applied') });
    assert.deepEqual(repeat, done);
    const users = db.collection('users');
    const id = new mongoose.Types.ObjectId();
    await users.insertOne({ email: 'same@example.test', shop_id: id });
    await users.insertOne({ email: 'same@example.test', shop_id: new mongoose.Types.ObjectId() });
    await assert.rejects(users.insertOne({ email: 'same@example.test', shop_id: id }), { code: 11000 });

    // Both entry points await this initializer before starting their loops.
    // Expose read-only catalog handles. No startup DDL is available.
    const reads = [];
    const open = async (_, options) => {
        assert.equal(options.autoCreate, false);
        assert.equal(options.autoIndex, false);
        return { connection: { db: {
            databaseName: db.databaseName,
            client: { startSession(options) {
                assert.deepEqual(options, { snapshot: true });
                return db.client.startSession(options);
            } },
            admin: () => ({ command: command => {
                assert.deepEqual(command, { hello: 1 });
                return db.admin().command(command);
            } }),
            command: async command => {
                assert.deepEqual(command, { connectionStatus: 1, showPrivileges: true });
                return { authInfo: { authenticatedUsers: [{}], authenticatedUserPrivileges: [
                    { resource: { db: db.databaseName, collection: '' }, actions: ['listIndexes', 'find'] }
                ] } };
            },
            collection(name) {
                if (name === '_schemaMigrations') return {
                    findOne: filter => db.collection(name).findOne(filter),
                    listIndexes: () => db.collection(name).listIndexes()
                };
                return {
                    listIndexes() { reads.push(name); return db.collection(name).listIndexes(); },
                    find(filter, options) {
                        assert.ok(['plancheckoutfences', 'vendorplans'].includes(name));
                        assert.ok(options.session.snapshotEnabled && options.maxTimeMS <= 4000);
                        return db.collection(name).find(filter, options);
                    }
                };
            } } } };
    };
    await Promise.all([connectDB(open, 'fixture-api'), connectDB(open, 'fixture-worker')]);
    assert.equal(reads.length, Object.keys(manifest).length * 2);
    await records.updateOne({ _id: VERSION }, { $set: { state: 'building' } });
    await assert.rejects(verifyRuntime(db), { code: 'SCHEMA_REVIEW_REQUIRED' });
    await migrate(db, { apply: true });
    await verifyRuntime(db);
    await records.updateOne({ _id: VERSION }, { $set: { checksum: 'incompatible' } });
    await assert.rejects(migrate(db), { code: 'MANIFEST_CHANGED' });
});
