'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { connectTestDatabase, closeTestDatabase } = require('../helpers/ownedMongo.cjs');
const { chain } = require('../../migrations/manifest');
const { migrate, VERSION, verifyRuntime } = require('../../migrations/schema');

const lease = { _id: 'schema-writer' };
const current = { _id: VERSION };
const objId = () => new mongoose.Types.ObjectId();

test('an interrupted historical release needs explicit recovery and a superseded owner cannot finalize', async t => {
    mongoose.set('autoCreate', false);
    mongoose.set('autoIndex', false);
    await connectTestDatabase();
    t.after(closeTestDatabase);
    const { db } = mongoose.connection;
    const records = db.collection('_schemaMigrations');
    const prior = chain[1];
    await records.insertOne({ _id: prior.version, checksum: prior.checksum, state: 'building', owner: 'old-process' });
    await assert.rejects(migrate(db, { apply: true }), { code: 'PRIOR_MIGRATION_INCOMPLETE' });
    await assert.rejects(migrate(db, { apply: true, resume: 'unknown' }), { code: 'INVALID_MIGRATION_TARGET' });
    const inspectPrevious = await migrate(db, { resume: prior.version });
    assert.equal(inspectPrevious.missing.length, 418);
    assert.equal((await records.findOne({ _id: prior.version })).owner, 'old-process');
    const restored = await migrate(db, { apply: true, resume: prior.version });
    assert.equal(restored.version, '002-checkout');
    assert.equal(restored.checksum, prior.checksum);
    assert.equal(restored.missing.length + restored.blocked.length, 0);
    assert.equal((await records.findOne({ _id: prior.version })).progress.completed, 418);
    assert.equal((await migrate(db)).missing.length, chain.at(-1).indexCount - 418);
    await assert.rejects(verifyRuntime(db), { code: 'SCHEMA_REVIEW_REQUIRED' });

    // A historical fence remains unassigned. The new partial unique constraint
    // protects only nonempty active contexts, without granting a legacy replay.
    const attempts = db.collection('checkoutattempts');
    const tenant = objId();
    const historical = { _id: 'legacy', shop_id: tenant, orderId: objId(), state: 'pending' };
    await attempts.insertOne(historical);
    // A verified prior receipt can be followed by a crash before lease release.
    await records.insertOne({ ...lease, version: prior.version, checksum: prior.checksum,
        owner: 'interrupted-after-verify', expires: new Date(0) });
    let winner;
    await assert.rejects(migrate(db, { apply: true, afterCreate: async (name, index) => {
        const stale = await records.findOne(current);
        assert.equal(stale.state, 'building');
        assert.deepEqual(stale.progress, { phase: 'building', completed: 418, name, index });
        await assert.rejects(migrate(db, { apply: true }), { code: 'MIGRATION_LOCKED' });
        await assert.rejects(verifyRuntime(db), { code: 'SCHEMA_REVIEW_REQUIRED' });
        await records.updateOne({ ...lease, owner: stale.owner }, { $set: { expires: new Date(0) } });
        const result = await migrate(db, { apply: true });
        assert.equal(result.blocked.length + result.missing.length, 0);
        winner = await records.findOne(current);
        assert.notEqual(winner.owner, stale.owner);
        assert.equal(winner.progress.phase, 'verified');
    } }), { code: 'MIGRATION_LOCK_LOST' });
    assert.ok(winner);
    assert.deepEqual(await records.findOne(current), winner);
    assert.deepEqual(await attempts.findOne({ _id: historical._id }), historical);
    await verifyRuntime(db);
    await assert.rejects(migrate(db, { apply: true, resume: prior.version }), { code: 'DOWNGRADE_FORBIDDEN' });

    const pending = { shop_id: tenant, state: 'pending', activeSession: 'session-a' };
    await attempts.insertOne({ ...pending, _id: 'one', orderId: objId() });
    await assert.rejects(attempts.insertOne({ ...pending, _id: 'two', orderId: objId() }), { code: 11000 });
    await attempts.insertOne({ ...pending, _id: 'foreign', shop_id: objId(), orderId: objId() });

    // A complete live catalog cannot substitute for the durable receipt.
    await records.deleteOne(current);
    await assert.rejects(verifyRuntime(db), { code: 'SCHEMA_REVIEW_REQUIRED' });
    await migrate(db, { apply: true, afterCreate: () => assert.fail('Catalog is already complete') });
    await verifyRuntime(db);
    await records.updateOne(current, { $set: { parent: 'changed' } });
    await assert.rejects(migrate(db, { apply: true }), { code: 'MIGRATION_IDENTITY_MISMATCH' });
    await assert.rejects(verifyRuntime(db), { code: 'MIGRATION_IDENTITY_MISMATCH' });
    await records.updateOne(current, { $set: { parent: chain.at(-1).parent } });
    await records.insertOne({ _id: '999-unknown', state: 'verified' });
    await assert.rejects(verifyRuntime(db), { code: 'UNKNOWN_MIGRATION' });
    await assert.rejects(migrate(db, { apply: true }), { code: 'UNKNOWN_MIGRATION' });
});
