'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const mongoose = require('mongoose');
const { connectTestDatabase, verifyActiveFixture, safeEnvironment, closeTestDatabase } = require('../helpers/ownedMongo.cjs');
const { migrate, verifyRuntime } = require('../../migrations/schema');
const { chain, latest, indexName } = require('../../migrations/manifest');
const { accepted, createSnapshot } = require('../../services/finance/accepted');

const { BSON } = mongoose.mongo;
const id = () => new mongoose.Types.ObjectId();
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const names = ['orders', 'checkoutattempts', 'inventorylogs', 'financialfacts', 'financeentries', 'jobs'];
const capacity = chain.find(r => r.version === '008-capacity');
const commerce = chain.find(r => r.version === '009-commerce');
const fences = chain.find(r => r.version === '010-checkout-fences');
const assets = chain.find(r => r.version === '011-store-builder-assets');
const needsReview = { code: 'SCHEMA_REVIEW_REQUIRED' };
const priorIncomplete = { code: 'PRIOR_MIGRATION_INCOMPLETE' };
const ledger = db => db.collection('_schemaMigrations');
const receipt = (db, release) => ledger(db).findOne({ _id: release.version });

function complete(report, release) {
    assert.equal(report.version, release.version);
    assert.equal(report.checksum, release.checksum);
    for (const field of ['blocked', 'retained', 'missing']) assert.deepEqual(report[field], []);
}

// Historical releases can only be resumed from an interrupted receipt. Seed
// that initial condition in the owned fixture. Only migrate() can attest it.
async function interrupted(db, release) {
    await ledger(db).insertOne({ _id: release.version, checksum: release.checksum, parent: release.parent,
        indexCount: release.indexCount, database: db.databaseName, state: 'building', owner: 'fixture-interrupted' });
}

async function seed(db) {
    const createdAt = new Date('2026-01-31T18:00:00Z');
    for (const discounted of [true, false]) {
        const shop_id = id(), order_id = id(), customer = id(), productId = id(), variantId = id();
        const item = { productId, variantId, quantity: 2, price: discounted ? 10.49 : 0,
            total: discounted ? 20.98 : 0, couponDiscount: discounted ? 0.01 : 0 };
        const order = { _id: order_id, shop_id, customer, createdAt, status: 'Delivered',
            checkoutIdempotencyKey: 'same-order-key', items: [item],
            payment: { method: 'COD', codLiabilityPaisa: discounted ? 10097 : 8000 },
            shipping: { cost: 80, deliveredAt: createdAt },
            pricing: { subtotal: item.total, discount: item.couponDiscount, shipping: 80, tax: 0,
                total: discounted ? 100.97 : 80 } };
        if (discounted) order.promotion = { code: 'PAISA', discountAmount: 0.01 };
        order.acceptedPricing = createSnapshot(order);
        await db.collection('orders').insertOne(order);
        await db.collection('checkoutattempts').insertMany([
            { _id: 'done-' + shop_id, shop_id, orderId: order_id, state: 'confirmed', phase: 'committed',
                receipt: { totalPaisa: order.acceptedPricing.totalPaisa, orderId: order_id } },
            { _id: 'pending-' + shop_id, shop_id, orderId: id(), state: 'pending', phase: 'committing',
                activeSession: 'shared-session-scope' }
        ]);
        await db.collection('inventorylogs').insertOne({ shop_id, productId, variantId, referenceId: order_id,
            type: 'ORDER', change: -2, beforeStock: 3, afterStock: 1, idempotencyKey: 'same-debit', createdAt });
        await db.collection('financialfacts').insertOne({ shop_id, order_id, key: 'delivery:' + order_id,
            kind: 'delivery', occurredAt: createdAt, snapshot: { items: order.items, pricing: order.pricing } });
        await db.collection('financeentries').insertOne({ shop_id, order_id, revision: 1, event: 'hold',
            kind: 'collection', operationId: 'hold-' + order_id, recordedAt: createdAt });
        await db.collection('jobs').insertOne({ shop_id, queue: 'fixture', name: 'receipt',
            idempotencyKey: 'same-intent', status: 'completed' });
    }
}

// Small, fixed synthetic dataset only. A read transaction covers every cursor.
// Preserve BSON types through both the snapshot and readback.
async function snapshot(db) {
    return db.client.withSession(session => session.withTransaction(async () => {
        const rows = {};
        for (const name of names) {
            rows[name] = await db.collection(name).find({}, { session, promoteValues: false })
                .sort({ _id: 1 }).limit(5).toArray();
            assert.equal(rows[name].length, name === 'checkoutattempts' ? 4 : 2);
        }
        return BSON.serialize({ rows });
    }, { readConcern: { level: 'snapshot' } }));
}

async function restore(target, bytes, expected, interrupt = false) {
    assert.equal(digest(bytes), expected, 'snapshot checksum mismatch');
    const { rows } = BSON.deserialize(bytes, { promoteValues: false });
    assert.deepEqual(Object.keys(rows), names);
    await target.client.withSession(session => session.withTransaction(async () => {
        for (const name of names) {
            const collection = target.collection(name);
            assert.equal(await collection.findOne({}, { session }), null, 'restore requires empty collections');
            await collection.insertMany(rows[name], { session });
            if (interrupt && name === 'inventorylogs') throw new Error('interrupted data restore');
        }
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } }));
}

async function assertConstraints(db) {
    for (const name of names) {
        const collection = db.collection(name);
        const row = await collection.findOne(name === 'checkoutattempts' ? { state: 'pending' } : {});
        const duplicate = { ...row, _id: id() };
        // Exercise activeSession uniqueness separately from orderId.
        if (name === 'checkoutattempts') duplicate.orderId = id();
        await assert.rejects(collection.insertOne(duplicate), { code: 11000 });
    }
    const orders = await db.collection('orders').find({}).toArray();
    assert.deepEqual(orders.map(order => accepted(order).totalPaisa).sort((a, b) => a - b), [8000, 10097]);
    for (const { _id: orderId, shop_id, acceptedPricing } of orders) {
        const committed = await db.collection('checkoutattempts').findOne({ shop_id, orderId, phase: 'committed' });
        assert.equal(committed.receipt.totalPaisa, acceptedPricing.totalPaisa);
        const movement = await db.collection('inventorylogs').findOne({ shop_id, referenceId: orderId });
        assert.equal(movement.beforeStock + movement.change, movement.afterStock);
        assert.equal(movement.change, -2);
        assert.equal(await db.collection('financialfacts').countDocuments({ shop_id, order_id: orderId }), 1);
        assert.equal(await db.collection('financeentries').countDocuments({ shop_id, order_id: orderId, event: 'hold' }), 1);
    }
    const planId = id();
    const slots = db.collection('plancheckoutfences');
    await db.client.withSession(async session => {
        session.startTransaction();
        await slots.insertMany([{ planId, slot: 1 }, { planId, slot: 2 }, { planId: id(), slot: 1 }], { session });
        await assert.rejects(slots.insertOne({ planId, slot: 1 }, { session }), { code: 11000 });
        await session.abortTransaction();
    });
    assert.equal(await slots.countDocuments(), 0);
}

async function advanceFences(db) {
    await assert.rejects(verifyRuntime(db), needsReview);
    await interrupted(db, fences);
    const resume = { resume: fences.version };
    const missing = [{ name: 'plancheckoutfences', index: 'planId_1_slot_1' }];
    assert.deepEqual((await migrate(db, resume)).missing, missing);
    await assert.rejects(migrate(db, { ...resume, apply: true, afterCreate: async (name, index) => {
        assert.deepEqual([{ name, index }], missing);
        throw new Error('interrupted fence build');
    } }), /interrupted fence build/);
    // A complete catalog with a pending receipt is still unsafe to boot.
    await assert.rejects(verifyRuntime(db), priorIncomplete);
    assert.equal((await receipt(db, fences)).state, 'building');
    complete(await migrate(db, { resume: fences.version }), fences);
    complete(await migrate(db, { resume: fences.version, apply: true,
        afterCreate: () => assert.fail('Already built before interruption') }), fences);
    const verified = await receipt(db, fences);
    assert.equal(verified.progress.completed, 448);
    assert.equal(verified.state, 'verified');
}

async function advanceAssets(db) {
    const previous = await receipt(db, fences);
    const library = db.collection('storebuilderassets');
    const shop = id();
    const rows = [shop, id(), shop].map((shop_id, i) => ({
        _id: id(), shop_id, publicId: 'image-' + i, url: 'https://cdn.example.com/' + i, status: 'active'
    }));
    await library.insertMany(rows);
    await assert.rejects(verifyRuntime(db), needsReview);
    if (latest !== assets) await interrupted(db, assets);
    const options = latest === assets ? {} : { resume: assets.version };
    const delta = [{ name: 'storebuilderassets', index: 'shop_id_1__id_-1' }];
    assert.deepEqual((await migrate(db, options)).missing, delta);
    const built = [];
    complete(await migrate(db, { ...options, apply: true,
        afterCreate: (name, index) => built.push({ name, index }) }), assets);
    assert.deepEqual(built, delta);
    assert.equal((await receipt(db, assets)).progress.completed, 449);
    assert.deepEqual(await receipt(db, fences), previous);
    assert.deepEqual(await library.find().sort({ _id: 1 }).toArray(), rows);
    const page = await library.find({ shop_id: shop }).sort({ _id: -1 }).hint(delta[0].index).toArray();
    assert.deepEqual(page, [rows[2], rows[0]]);
    if (latest === assets) {
        complete(await migrate(db, { apply: true,
            afterCreate: () => assert.fail('Asset index already built') }), assets);
    } else {
        complete(await migrate(db, { apply: true }), latest);
    }
}

test('EA-14 commerce upgrade resumes partial DDL and restores a consistent BSON snapshot without replacing receipts', async t => {
    mongoose.set('autoCreate', false);
    mongoose.set('autoIndex', false);
    await connectTestDatabase();
    t.after(closeTestDatabase);
    const db = await verifyActiveFixture();
    const owner = safeEnvironment(process.env);
    const started = Date.now();
    await interrupted(db, capacity);
    complete(await migrate(db, { apply: true, resume: capacity.version }), capacity);
    const previous = await receipt(db, capacity);
    assert.equal(previous.progress.completed, 440);
    assert.equal(previous.state, 'verified');
    await seed(db);
    await assert.rejects(verifyRuntime(db), needsReview);
    const original = await snapshot(db);
    const expected = digest(original);
    const file = path.join(owner.dbPath, db.databaseName + '.bson');
    await fs.writeFile(file, original, { flag: 'wx', mode: 0o600 });

    await interrupted(db, commerce);
    const resume = { resume: commerce.version };
    const dry = await migrate(db, resume);
    assert.deepEqual(dry.blocked, []);
    // Builds walk the cumulative collection order, not the delta's file order.
    const delta = require('../../migrations/009-commerce.json');
    assert.deepEqual(dry.missing, Object.keys(commerce.manifest)
        .flatMap(name => (delta[name] || []).map(spec => ({ name, index: indexName(spec) }))));
    assert.equal(dry.missing.length, 7);
    const built = [];
    await assert.rejects(migrate(db, { ...resume, apply: true, afterCreate: async (name, index) => {
        built.push({ name, index });
        await assert.rejects(migrate(db, { ...resume, apply: true }), { code: 'MIGRATION_LOCKED' });
        await assert.rejects(verifyRuntime(db), priorIncomplete);
        throw new Error('interrupted commerce build');
    } }), /interrupted commerce build/);
    await assert.rejects(verifyRuntime(db), priorIncomplete);
    const pending = await receipt(db, commerce);
    assert.equal(pending.state, 'building');
    assert.equal(pending.progress.completed, 440);
    assert.deepEqual((await migrate(db, { resume: commerce.version })).missing, dry.missing.slice(1));
    complete(await migrate(db, { apply: true, resume: commerce.version,
        afterCreate: (name, index) => built.push({ name, index }) }), commerce);
    assert.deepEqual(built, dry.missing);
    const upgraded = await receipt(db, commerce);
    assert.equal(upgraded.progress.completed, 447);
    assert.equal(upgraded.state, 'verified');
    assert.notEqual(upgraded.owner, pending.owner);

    await advanceFences(db);
    await advanceAssets(db);
    complete(await verifyRuntime(db), latest);
    await assert.rejects(migrate(db, { resume: capacity.version, apply: true }), { code: 'DOWNGRADE_FORBIDDEN' });
    assert.deepEqual(await receipt(db, capacity), previous);
    assert.deepEqual(await receipt(db, commerce), upgraded);
    assert.equal(digest(await snapshot(db)), expected);
    const upgradedAt = Date.now();

    // No URI, database or archive path is accepted from the caller. Extra
    // namespaces derive from the private verified worker on the same replica.
    const source = await verifyActiveFixture();
    assert.match(source.databaseName, /^sfa_fixture_[a-f0-9]{24}$/);
    const wrong = source.client.db(source.databaseName + '_mismatch');
    await ledger(wrong).insertOne(await receipt(source, latest));
    await assert.rejects(verifyRuntime(wrong), { code: 'MIGRATION_IDENTITY_MISMATCH' });
    await assert.rejects(migrate(wrong, { apply: true }), { code: 'MIGRATION_IDENTITY_MISMATCH' });

    const conflict = source.client.db(source.databaseName + '_conflict');
    const planId = id();
    await conflict.collection('plancheckoutfences').insertMany([{ planId, slot: 1 }, { planId, slot: 1 }]);
    const stopped = await migrate(conflict, { apply: true, afterCreate: () => assert.fail('Data requires review') });
    assert.deepEqual(stopped.blocked, [{ name: 'plancheckoutfences', index: 'planId_1_slot_1',
        reason: 'duplicate-groups', count: 1 }]);
    assert.equal((await receipt(conflict, latest)).state, 'review');
    await assert.rejects(verifyRuntime(conflict), needsReview);
    assert.equal(await conflict.collection('plancheckoutfences').countDocuments(), 2);

    const target = source.client.db(source.databaseName + '_restore');
    assert.deepEqual(await target.listCollections().toArray(), []);
    await assert.rejects(verifyRuntime(target), needsReview);
    complete(await migrate(target, { apply: true }), latest);
    const destinationReceipt = await receipt(target, latest);
    assert.equal(destinationReceipt.database, target.databaseName);
    assert.notEqual(destinationReceipt.owner, (await receipt(source, latest)).owner);
    const bytes = await fs.readFile(file);
    await assert.rejects(restore(target, bytes.subarray(1), expected), /snapshot checksum mismatch/);
    await assert.rejects(restore(target, bytes, expected, true), /interrupted data restore/);
    for (const name of names) assert.equal(await target.collection(name).countDocuments(), 0);
    await restore(target, bytes, expected);
    await assert.rejects(restore(target, bytes, expected), /restore requires empty collections/);
    await assertConstraints(target);
    complete(await migrate(target), latest);
    complete(await verifyRuntime(target), latest);
    assert.deepEqual(await receipt(target, latest), destinationReceipt);
    assert.equal(digest(await snapshot(target)), expected);
    assert.equal(digest(await snapshot(source)), expected);
    // Separately exercise recovery of an enrolled plan on the new release.
    // A verified schema receipt alone must never hide a partial plan restore.
    const parent = { _id: id(), name: 'Pro', slug: 'pro', configRevision: 8, checkoutFenceVersion: 1 };
    const slots = Array.from({ length: 64 }, (_, slot) => ({
        _id: id(), planId: parent._id, slot, revision: parent.configRevision, stamp: id()
    }));
    const planBackup = BSON.serialize({ parent, slots });
    const backup = BSON.deserialize(planBackup);
    await target.collection('vendorplans').insertOne(backup.parent);
    const guards = target.collection('plancheckoutfences');
    await guards.insertMany(backup.slots.slice(0, 63));
    await assert.rejects(verifyRuntime(target), needsReview);
    const partial = await migrate(target);
    assert.deepEqual(partial.blocked, [{ name: 'plancheckoutfences', reason: 'inconsistent-plan-fences' }]);
    assert.equal(await guards.countDocuments(), 63);
    assert.deepEqual(await receipt(target, latest), destinationReceipt);
    await guards.insertOne(backup.slots[63]);
    complete(await verifyRuntime(target), latest);
    const restored = BSON.serialize({ parent: await target.collection('vendorplans').findOne({ _id: parent._id }),
        slots: await guards.find().sort({ slot: 1 }).toArray() });
    assert.equal(digest(restored), digest(planBackup));
    t.diagnostic(JSON.stringify({ version: latest.version, restoredSlots: 64, planSnapshot: digest(restored), indexes: latest.indexCount, rows: 14, collections: names.length,
        sha256: expected, bytes: bytes.length, upgradeFixtureMs: upgradedAt - started, restoreFixtureMs: Date.now() - upgradedAt }));
});
