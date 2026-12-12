'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { connectTestDatabase, closeTestDatabase } = require('../helpers/ownedMongo.cjs');
const { migrate, verifyRuntime } = require('../../migrations/schema');

test('EA-13/14 legacy conflicts, aliases, duplicate groups and immediate expiry stop all builds', async t => {
    mongoose.set('autoCreate', false);
    mongoose.set('autoIndex', false);
    await connectTestDatabase();
    t.after(closeTestDatabase);
    const { db } = mongoose.connection;
    await db.collection('shops').insertMany(['Shop.example.test', 'shop.example.test'].map(domain => ({ customDomain: { domain } })));
    await db.collection('vendorplans').insertMany([{ slug: 'legacy' }, { slug: '' }, {}]);
    await db.collection('jobs').insertMany([{ name: 'x', queue: 'a', idempotencyKey: 'repeat' },
        { name: 'x', queue: 'a', idempotencyKey: 'repeat' }]);
    for (const name of ['analyticsevents', 'supportstaffinvitations', 'upgradeintents']) {
        await db.collection(name).insertOne({ expiresAt: new Date(0) });
    }
    await db.collection('analyticsevents').createIndex({ expiresAt: 1 });
    await db.collection('users').createIndex({ email: 1 }, { unique: true });
    const check = await migrate(db);
    const has = (name, reason, count) => assert.ok(check.blocked.some(b => b.name === name &&
        b.reason === reason && (!count || b.count === count)), name + ' ' + reason);
    has('shops', 'duplicate-groups', 1);
    has('shops', 'noncanonical-domain', 1);
    has('vendorplans', 'noncanonical-slug', 3);
    has('jobs', 'duplicate-groups', 1);
    has('analyticsevents', 'incompatible-options');
    assert.equal(check.blocked.filter(b => b.reason === 'immediate-expiry').length, 3);
    assert.equal(check.retained.length, 1);
    assert.deepEqual((await migrate(db, { apply: true })).blocked, check.blocked);
    assert.equal((await db.collection('users').listIndexes().toArray()).length, 2);
    assert.equal(await db.collection('analyticsevents').countDocuments(), 1);
    await assert.rejects(verifyRuntime(db), { code: 'SCHEMA_REVIEW_REQUIRED' });
});
