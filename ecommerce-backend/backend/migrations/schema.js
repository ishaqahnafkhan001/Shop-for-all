'use strict';

const { randomUUID } = require('node:crypto');
const { chain, latest, indexName, fail } = require('./manifest');
const { metadata } = require('./privileges');
const { matches, list, inspect, guardTTL, databaseTime, DDL_TIMEOUT } = require('./catalog');

const lockName = 'schema-writer';
const leaseMs = 300000;
const metadataCollection = db => db.collection(metadata, {
    readPreference: 'primary', readConcern: { level: 'majority' }, writeConcern: { w: 'majority' }
});
const ids = [lockName, ...chain.map(release => release.version)];
const review = () => fail('SCHEMA_REVIEW_REQUIRED');

async function checkLedger(records, database, release, resume = false) {
    if ((await list(records)).some(i => i.name !== '_id_' && (i.unique || i.expireAfterSeconds !== undefined))) {
        throw fail('UNSAFE_MIGRATION_CATALOG');
    }
    if (await records.findOne({ _id: { $nin: ids } })) throw fail('UNKNOWN_MIGRATION');
    const lease = await records.findOne({ _id: lockName });
    if (lease && (!(lease.expires instanceof Date) || typeof lease.owner !== 'string' || !lease.owner ||
        (lease.checksum !== undefined && !chain.some(entry =>
            entry.version === lease.version && entry.checksum === lease.checksum)))) throw fail('INVALID_MIGRATION_LEASE');
    if (lease?.version && lease.version > release.version) throw fail('DOWNGRADE_FORBIDDEN');
    let current;
    for (const stage of chain) {
        const receipt = await records.findOne({ _id: stage.version });
        if (!receipt) continue; // Old runners allowed a fresh cumulative install.
        if (receipt.checksum !== stage.checksum) throw fail('MANIFEST_CHANGED');
        if (stage.version > release.version) throw fail('DOWNGRADE_FORBIDDEN');
        // Older receipts predate per-database identity and may lack these fields.
        if (stage.version >= '003-' || Object.hasOwn(receipt, 'database')) {
            if (receipt.database !== database || receipt.indexCount !== stage.indexCount || receipt.parent !== stage.parent) {
                throw fail('MIGRATION_IDENTITY_MISMATCH');
            }
        }
        if (stage === release) current = receipt;
        else if (receipt.state !== 'verified') throw fail('PRIOR_MIGRATION_INCOMPLETE');
    }
    if (resume && !['building', 'review'].includes(current?.state)) throw fail('RESUME_PRECONDITION_FAILED');
    if (current && !['building', 'review', 'verified'].includes(current.state)) throw review();
    return current;
}

async function verifyInstalled(db, release) {
    await databaseTime(db);
    const records = metadataCollection(db);
    const ready = async () => {
        const receipt = await checkLedger(records, db.databaseName, release);
        if (receipt?.state !== 'verified' || receipt.indexCount !== release.indexCount ||
            receipt.parent !== release.parent || receipt.database !== db.databaseName ||
            !(receipt.verifiedAt instanceof Date) || !receipt.owner || await records.findOne({ _id: lockName })) {
            throw review();
        }
        return receipt.owner;
    };
    const owner = await ready();
    const report = await inspect(db);
    if (report.blocked.length || report.retained.length) throw review();
    if (release === latest) {
        if (report.missing.length) throw review();
    } else {
        // Only a clean 011 catalog qualifies. Reject partial DDL even without
        // a migration receipt, including an empty or unindexed page collection.
        const delta = require('./012-storefront-journeys.json');
        const expected = Object.entries(delta).flatMap(([name, specs]) =>
            specs.map(spec => ({ name, index: indexName(spec) })));
        if (report.missing.length !== expected.length || !expected.every(({ name, index }) =>
            report.missing.some(item => item.name === name && item.index === index))) throw review();
        const pages = await db.listCollections({ name: 'chapterpages' },
            { nameOnly: true, authorizedCollections: false }).toArray();
        if (pages.length) throw review();
    }
    if (owner !== await ready()) throw review();
    return report;
}

const verifyRuntime = db => verifyInstalled(db, latest);

// Called only after the local listener and login checks in config/db.js.
// Pin both ends of this compatibility window. Never fall back from a failed
// verification or accept a building/review receipt for the current version.
async function verifyDevelopmentRuntime(db) {
    const prior = chain.at(-2);
    if (db.databaseName === 'test' && latest.version === '012-storefront-journeys' &&
        prior.version === '011-store-builder-assets' &&
        !await metadataCollection(db).findOne({ _id: latest.version })) {
        await verifyInstalled(db, prior);
        return prior;
    }
    await verifyRuntime(db);
    return latest;
}

async function acquire(db, records, release, emptyOnly) {
    const owner = randomUUID();
    const expires = { $add: ['$$NOW', leaseMs] };
    const now = await databaseTime(db);
    try {
        // Upsert races serialize on MongoDB's unique _id. A crashed process
        // may have verified an earlier receipt before releasing its lease.
        const claim = { owner, checksum: release.checksum, version: release.version };
        if (emptyOnly) {
            // A first start must never take over a previous writer, even an expired one.
            await records.insertOne({ _id: lockName, ...claim, expires: new Date(now.getTime() + leaseMs) });
        } else {
            const eligible = chain.filter(stage => stage.version <= release.version).map(stage => stage.checksum);
            await records.updateOne({
                _id: lockName, expires: { $type: 'date', $lte: now },
                $or: [{ checksum: { $in: eligible } }, { checksum: { $exists: false } }]
            }, [{ $set: { ...claim, expires } }], { upsert: true });
        }
    } catch (error) {
        if (error.code === 11000) throw fail('MIGRATION_LOCKED');
        throw error;
    }
    let lost = false;
    const renew = async session => {
        if (lost) throw fail('MIGRATION_LOCK_LOST');
        const result = await records.updateOne({
            _id: lockName, owner, checksum: release.checksum, $expr: { $gt: ['$expires', '$$NOW'] }
        }, [{ $set: { expires } }], { session });
        if (!result.matchedCount || lost) throw fail('MIGRATION_LOCK_LOST');
    };
    const heartbeat = setInterval(() => renew().catch(() => { lost = true; }), 60000);
    heartbeat.unref();

    // Index DDL cannot be bundled with ledger writes. Serialize each durable
    // transition against lease takeover and re-read actual DDL on every restart.
    const checkpoint = async (progress, { start = false, state = 'building' } = {}) => {
        const session = db.client.startSession();
        try {
            await session.withTransaction(async () => {
                await renew(session);
                const filter = { _id: release.version, checksum: release.checksum,
                    ...(!start && { owner, state: 'building' }) };
                const data = { owner, state, progress, database: db.databaseName,
                    indexCount: release.indexCount, parent: release.parent,
                    ...(start && { startedAt: '$$NOW', verifiedAt: null }),
                    ...(state === 'verified' && { verifiedAt: '$$NOW' }) };
                const result = await records.updateOne(filter, [{ $set: data }], { session, upsert: start });
                if (result.matchedCount + result.upsertedCount !== 1) throw fail('MIGRATION_LOCK_LOST');
            }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary' });
        } finally { await session.endSession(); }
    };
    const releaseLease = async () => {
        clearInterval(heartbeat);
        await records.deleteOne({ _id: lockName, owner });
    };
    return { renew, checkpoint, releaseLease };
}

async function requireEmpty(db, lockedRecords) {
    // An empty collection, a view, or even an incomplete install counts as existing.
    // Never accept a catalog filtered down to the caller's visible collections.
    const names = await db.listCollections({}, { nameOnly: true, authorizedCollections: false }).toArray();
    if (!lockedRecords) {
        if (names.length !== 0) throw review();
    } else if (names.length !== 1 || names[0].name !== metadata ||
        await lockedRecords.findOne({ _id: { $ne: lockName } })) {
        throw review();
    }
}

async function migrate(db, { apply = false, resume, afterCreate, emptyOnly = false } = {}) {
    if (emptyOnly && resume !== undefined) throw review();
    const release = resume === undefined ? latest : chain.find(r => r.version === resume);
    if (!release) throw fail('INVALID_MIGRATION_TARGET');
    await databaseTime(db);
    const records = metadataCollection(db);
    await checkLedger(records, db.databaseName, release, resume !== undefined);
    if (emptyOnly) await requireEmpty(db);
    if (!apply) return inspect(db, { preflight: true, release });
    const lease = await acquire(db, records, release, emptyOnly);
    try {
        // Recheck the complete history after acquiring the exclusive lease.
        await checkLedger(records, db.databaseName, release, resume !== undefined);
        const audit = await inspect(db, { preflight: true, release });
        if (emptyOnly) {
            // A second process might have populated the database since the preview.
            await requireEmpty(db, records);
            if (audit.blocked.length || audit.retained.length || audit.missing.length !== release.indexCount) throw review();
        }
        if (audit.blocked.length) {
            // Re-attestation must invalidate an old success if current data
            // violates a precondition, even when every index already exists.
            await lease.checkpoint({ phase: 'blocked', findings: audit.blocked.length },
                { start: true, state: 'review' });
            return audit;
        }
        let completed = release.indexCount - audit.missing.length;
        await lease.checkpoint({ phase: 'preflight', completed }, { start: true });
        for (const { name, index } of audit.missing) {
            const spec = release.manifest[name].find(entry => indexName(entry) === index);
            const [key, options] = spec;
            const collection = db.collection(name);
            await lease.checkpoint({ phase: 'building', completed, name, index });
            if (options.expireAfterSeconds !== undefined) await guardTTL(db, name, spec);
            await lease.renew();
            await collection.createIndex(key, {
                ...options, name: index, maxTimeMS: DDL_TIMEOUT, writeConcern: { w: 'majority' }
            });
            if (afterCreate) await afterCreate(name, index);
            if (!matches(spec, (await list(collection)).find(i => i.name === index))) throw fail('INDEX_VERIFICATION_FAILED');
            completed++;
        }
        await lease.checkpoint({ phase: 'postflight', completed });
        const result = await inspect(db, { preflight: true, release });
        if (result.blocked.length || result.missing.length || completed !== release.indexCount) throw fail('INDEX_VERIFICATION_FAILED');
        const state = result.retained.length ? 'review' : 'verified';
        await lease.checkpoint({ phase: state, completed }, { state });
        return result;
    } finally { await lease.releaseLease(); }
}

module.exports = { manifest: latest.manifest, VERSION: latest.version, matches, indexName, inspect, migrate,
    verifyRuntime, verifyDevelopmentRuntime };
