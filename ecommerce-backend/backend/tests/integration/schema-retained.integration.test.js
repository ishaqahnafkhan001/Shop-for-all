'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { connectTestDatabase, closeTestDatabase } = require('../helpers/ownedMongo.cjs');
const { migrate, VERSION, verifyRuntime } = require('../../migrations/schema');

test('legacy global constraints survive an additive migration and unapproved drift blocks attestation', async t => {
    mongoose.set('autoCreate', false);
    mongoose.set('autoIndex', false);
    await connectTestDatabase();
    t.after(closeTestDatabase);
    const { db } = mongoose.connection;
    const jobs = db.collection('jobs');
    const users = db.collection('users');
    const records = db.collection('_schemaMigrations');
    const current = { _id: VERSION };
    const job = { _id: 'legacy', name: 'send', queue: 'support', idempotencyKey: 'old', status: 'completed' };
    await jobs.insertOne(job);
    await users.insertOne({ email: 'prior@example.test' });
    await jobs.createIndex({ idempotencyKey: 1 }, { unique: true });
    await users.createIndex({ email: 1 }, { unique: true });

    // Drift introduced after a clean audit must be detected on postflight.
    let changed = false;
    await assert.rejects(migrate(db, { apply: true, afterCreate: async () => {
        if (changed) return;
        changed = true;
        await db.collection('shops').insertOne({ customDomain: ['malformed'] });
    } }), { code: 'INDEX_VERIFICATION_FAILED' });
    assert.equal((await records.findOne(current)).progress.phase, 'postflight');
    await assert.rejects(verifyRuntime(db), { code: 'SCHEMA_REVIEW_REQUIRED' });
    const stopped = await migrate(db, { apply: true });
    assert.equal(stopped.blocked[0].reason, 'malformed-domain-container');
    assert.equal((await records.findOne(current)).state, 'review');
    assert.equal(stopped.missing.length, 0);
    assert.deepEqual(stopped.retained.map(item => item.name).sort(), ['jobs', 'users']);
    assert.ok(stopped.retention.every(item => item.active));
    const keys = async collection => (await collection.listIndexes().toArray())
        .filter(index => index.unique).map(index => index.name).sort();
    assert.deepEqual(await keys(jobs), ['idempotencyKey_1', 'job_scope_idempotency_v2']);
    assert.deepEqual(await keys(users), ['email_1', 'shop_id_1_email_1']);
    await assert.rejects(jobs.insertOne({ ...job, _id: 'another', shop_id: new mongoose.Types.ObjectId() }),
        { code: 11000 });
    await assert.rejects(users.insertOne({ shop_id: new mongoose.Types.ObjectId(), email: 'prior@example.test' }),
        { code: 11000 });
    assert.deepEqual(await jobs.findOne({ _id: 'legacy' }), job);
    await assert.rejects(verifyRuntime(db), { code: 'SCHEMA_REVIEW_REQUIRED' });
});
