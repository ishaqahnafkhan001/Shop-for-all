'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { connectTestDatabase, closeTestDatabase } = require('../helpers/ownedMongo.cjs');
const { migrate, VERSION, verifyRuntime } = require('../../migrations/schema');

const oid = () => new mongoose.Types.ObjectId();

test('preflight rejects malformed scope, unexpected constraints and expiry risk before application DDL', async t => {
    mongoose.set('autoCreate', false);
    mongoose.set('autoIndex', false);
    await connectTestDatabase();
    t.after(closeTestDatabase);
    const { db } = mongoose.connection;
    const shop = oid();
    const records = db.collection('_schemaMigrations');
    const attempts = db.collection('checkoutattempts');
    await attempts.insertMany(['secret', 'secret', ['secret'], ' '].map(activeSession =>
        ({ shop_id: shop, orderId: oid(), activeSession })));
    await db.collection('shops').insertOne({ customDomain: ['secret'] });
    await db.collection('jobs').insertMany([
        { name: ' ', queue: 'support' },
        { shop_id: 'secret', name: 'send', queue: 'support' },
        { name: 'send', queue: 'support', idempotencyKey: ['secret'] }
    ]);
    await db.collection('users').insertMany([
        { email: 'Secret@Example.test' }, { email: 'secret' }, { email: ['secret'] }
    ]);
    await db.collection('analyticsevents').insertMany([
        { expiresAt: 'secret' }, { expiresAt: [new Date()] }, { expiresAt: null }, {}
    ]);
    const support = db.collection('supportstaffinvitations');
    const now = (await db.admin().command({ hello: 1 })).localTime;
    const future = new Date(now.getTime()+86400000);
    await db.collection('chapterpages').insertMany([
        { publishedAt:now }, { expiresAt:future }, { publishedAt:now, withdrawnAt:now, expiresAt:future },
        {}, { publishedAt:now, withdrawnAt:now }, { publishedAt:now, expiresAt:future }
    ]);
    await support.insertOne({ expiresAt: new Date(now.getTime() - 2592000000 + 90000) });
    await db.collection('aigenerationrequests').insertOne({ status: 'in_progress' });
    await db.collection('upgradeintents').createIndex({ extra: 1 }, { unique: true });
    await attempts.createIndex({ state: 1, reconcileAfter: 1, _id: 1 }, { hidden: true });

    const dry = await migrate(db);
    const has = (name, reason, count) => assert.ok(dry.blocked.some(item => item.name === name &&
        item.reason === reason && item.count === count), name + ' ' + reason);
    assert.equal(JSON.stringify(dry).includes('secret'), false);
    assert.equal(await records.countDocuments(), 0);
    has('checkoutattempts', 'incompatible-options');
    has('checkoutattempts', 'malformed-checkout-scope', 2);
    has('checkoutattempts', 'duplicate-groups', 1);
    has('jobs', 'malformed-job-scope', 3);
    has('users', 'malformed-user-scope', 3);
    has('shops', 'malformed-domain-container', 1);
    has('upgradeintents', 'unexpected-constraint');
    has('supportstaffinvitations', 'imminent-expiry', 1);
    has('analyticsevents', 'malformed-expiry', 4);
    const ai = dry.retention.find(item => item.name === 'aigenerationrequests');
    assert.equal(ai.absent, 1);
    assert.equal(ai.invalid, 0);
    const analytics = dry.retention.find(item => item.name === 'analyticsevents');
    assert.equal(analytics.malformed, 2);
    assert.equal(analytics.absent, 2);
    assert.equal(analytics.active, false);
    const pages = dry.retention.find(item => item.name === 'chapterpages');
    assert.equal(pages.absent,3);
    assert.equal(pages.invalid,3);
    has('chapterpages', 'malformed-expiry', 3);
    assert.equal(dry.retention.length, 11);
    const stopped = await migrate(db, { apply: true, afterCreate: () => assert.fail('Application DDL attempted') });
    assert.deepEqual(stopped, dry);
    assert.equal((await records.findOne({ _id: VERSION })).progress.phase, 'blocked');
    assert.equal((await support.listIndexes().toArray()).length, 1);
    assert.equal(await support.countDocuments(), 1);
    await assert.rejects(verifyRuntime(db), { code: 'SCHEMA_REVIEW_REQUIRED' });
});
