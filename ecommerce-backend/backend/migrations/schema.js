'use strict';

const { randomUUID, createHash } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const { PLAN_ORDER } = require('../config/subscriptionPlans');
const { parseCustomDomainAssignment } = require('../utils/domainUtils');
const original = require('./001-indexes.json');
const manifest = { ...original, ...require('./002-checkout.json') };
const VERSION = '002-checkout';
const checksum = createHash('sha256').update(JSON.stringify(manifest)).digest('hex');
const indexName = ([key, options]) => options.name || Object.entries(key).flat().join('_');
const lockName = 'schema-writer';
const fail = code => Object.assign(new Error(code), { code });

// Key order is significant. Text indexes appear in listIndexes as _fts/_ftsx.
function matches(spec, actual) {
    const [key, options] = spec;
    if (!actual || actual.name !== indexName(spec) || actual.hidden || actual.prepareUnique) return false;
    if (Object.values(key).includes('text')) {
        const weights = Object.fromEntries(Object.keys(key).map(field => [field, 1]));
        if (!isDeepStrictEqual(actual.weights, weights) || actual.default_language !== 'english'
            || actual.language_override !== 'language' || actual.textIndexVersion !== 3
            || JSON.stringify(actual.key) !== JSON.stringify({ _fts: 'text', _ftsx: 1 })) return false;
    } else if (JSON.stringify(actual.key) !== JSON.stringify(key)) return false;
    if (!!actual.unique !== !!options.unique || !!actual.sparse !== !!options.sparse
        || actual.expireAfterSeconds !== options.expireAfterSeconds
        || !isDeepStrictEqual(actual.partialFilterExpression, options.partialFilterExpression)) return false;
    if (!options.collation) return !actual.collation;
    const expected = { caseLevel: false, caseFirst: 'off', numericOrdering: false,
        alternate: 'non-ignorable', maxVariable: 'punct', normalization: false, backwards: false,
        ...options.collation };
    return Object.entries(expected).every(([k, v]) => actual.collation?.[k] === v);
}

async function list(collection) {
    try { return await collection.listIndexes().toArray(); }
    catch (error) {
        if (error.code === 26) return [];
        throw error;
    }
}

async function duplicateGroups(collection, [key, options]) {
    const pipeline = [];
    if (options.partialFilterExpression) pipeline.push({ $match: options.partialFilterExpression });
    if (options.sparse) pipeline.push({ $match: { $or: Object.keys(key).map(k => ({ [k]: { $exists: true } })) } });
    pipeline.push({ $group: {
        _id: Object.keys(key).map(field => ({ $ifNull: ['$' + field, null] })),
        n: { $sum: 1 }
    } }, { $match: { n: { $gt: 1 } } }, { $count: 'count' });
    const [result] = await collection.aggregate(pipeline, {
        allowDiskUse: true, ...(options.collation ? { collation: options.collation } : {})
    }).toArray();
    return result?.count || 0;
}

async function inspect(db, { preflight = false, now = new Date() } = {}) {
    const missing = [], blocked = [], retained = [];
    for (const [name, specs] of Object.entries(manifest)) {
        const collection = db.collection(name);
        const installed = await list(collection);
        if (preflight && installed.length) {
            if (name === 'shops') {
                let count = 0;
                for await (const doc of collection.find({ 'customDomain.domain': { $ne: null } },
                    { projection: { 'customDomain.domain': 1 } })) {
                    const domain = doc.customDomain?.domain;
                    try { if (!domain || typeof domain !== 'string' || parseCustomDomainAssignment(domain) !== domain) count++; }
                    catch { count++; }
                }
                if (count) blocked.push({ name, reason: 'noncanonical-domain', count });
            }
            if (name === 'vendorplans') {
                const count = await collection.countDocuments({ $expr: { $not: [{ $in: ['$slug', PLAN_ORDER] }] } });
                if (count) blocked.push({ name, reason: 'noncanonical-slug', count });
            }
        }
        for (const spec of specs) {
            const [key, options] = spec;
            const index = indexName(spec);
            const found = installed.find(i => i.name === index);
            if (matches(spec, found)) continue;
            if (found || installed.some(i => JSON.stringify(i.key) === JSON.stringify(key))) {
                blocked.push({ name, index, reason: 'incompatible-options' });
            } else missing.push({ name, index });
            if (!preflight || !installed.length) continue;
            if (options.unique) {
                const count = await duplicateGroups(collection, spec);
                if (count) blocked.push({ name, index, reason: 'duplicate-groups', count });
            }
            if (options.expireAfterSeconds !== undefined) {
                const threshold = new Date(now.getTime() - 1000 * options.expireAfterSeconds);
                const count = await collection.countDocuments({ [Object.keys(key)[0]]: { $lte: threshold } });
                if (count) blocked.push({ name, index, reason: 'immediate-expiry', count });
            }
        }
        for (const i of installed) {
            if (i.unique && ((name === 'users' && isDeepStrictEqual(i.key, { email: 1 }))
                || (name === 'jobs' && isDeepStrictEqual(i.key, { idempotencyKey: 1 })))) {
                retained.push({ name, index: i.name, reason: 'legacy-global-unique' });
            }
        }
    }
    return { version: VERSION, checksum, missing, blocked, retained };
}

async function checkPrevious(records) {
    const old = await records.findOne({ _id: '001-indexes' });
    if (!old) return;
    if (old.checksum !== createHash('sha256').update(JSON.stringify(original)).digest('hex')) throw fail('MANIFEST_CHANGED');
    if (old.state !== 'verified') throw fail('PRIOR_MIGRATION_INCOMPLETE');
}

async function verifyRuntime(db) {
    const records = db.collection('_schemaMigrations');
    await checkPrevious(records);
    const state = await records.findOne({ _id: VERSION });
    if ((state && (state.checksum !== checksum || state.state !== 'verified'))
        || await records.findOne({ _id: lockName })) throw fail('SCHEMA_REVIEW_REQUIRED');
    const report = await inspect(db);
    if (report.blocked.length || report.missing.length || report.retained.length) throw fail('SCHEMA_REVIEW_REQUIRED');
    return report;
}

// A new owner always re-reads the live catalog. No action deletes, alters or
// replaces an existing index. A stopped process can leave additive work behind.
async function migrate(db, { apply = false, afterCreate } = {}) {
    const hello = await db.admin().command({ hello: 1 });
    if (!hello.setName || !hello.isWritablePrimary || ['admin', 'config', 'local'].includes(db.databaseName)) {
        throw fail('WRITABLE_APPLICATION_REPLICA_REQUIRED');
    }
    const records = db.collection('_schemaMigrations', { writeConcern: { w: 'majority' } });
    await checkPrevious(records);
    const prior = await records.findOne({ _id: VERSION });
    if (prior && prior.checksum !== checksum) throw fail('MANIFEST_CHANGED');
    if (!apply) return inspect(db, { preflight: true });
    const owner = randomUUID();
    const expires = () => new Date(Date.now() + 300000);
    try {
        await records.updateOne({ _id: lockName, expires: { $lte: new Date() } },
            { $set: { owner, expires: expires() } }, { upsert: true });
    } catch (error) {
        if (error.code === 11000) throw fail('MIGRATION_LOCKED');
        throw error;
    }
    const renew = async () => {
        const { matchedCount } = await records.updateOne({ _id: lockName, owner, expires: { $gt: new Date() } },
            { $set: { expires: expires() } });
        if (lost || !matchedCount) throw fail('MIGRATION_LOCK_LOST');
    };
    let lost = false;
    const heartbeat = setInterval(() => renew().catch(() => { lost = true; }), 60000);
    heartbeat.unref();
    try {
        const audit = await inspect(db, { preflight: true });
        if (audit.blocked.length) return audit;
        await renew();
        await records.updateOne({ _id: VERSION, checksum },
            { $set: { state: 'building', owner, startedAt: new Date() } }, { upsert: true });
        for (const { name, index } of audit.missing) {
            const [key, options] = manifest[name].find(spec => indexName(spec) === index);
            await renew();
            const collection = db.collection(name);
            if (options.expireAfterSeconds !== undefined) {
                const cutoff = new Date(Date.now() - 1000 * options.expireAfterSeconds);
                if (await collection.findOne({ [Object.keys(key)[0]]: { $lte: cutoff } }, { projection: { _id: 1 } })) {
                    throw fail('TTL_REVIEW_REQUIRED');
                }
            }
            await collection.createIndex(key, { ...options, name: index, writeConcern: { w: 'majority' } });
            if (afterCreate) await afterCreate(name, index);
        }
        const result = await inspect(db, { preflight: true });
        if (result.blocked.length || result.missing.length) throw fail('INDEX_VERIFICATION_FAILED');
        await renew();
        await records.updateOne({ _id: VERSION, checksum, owner }, { $set: {
            state: result.retained.length ? 'review' : 'verified', verifiedAt: new Date()
        } });
        return result;
    } finally {
        clearInterval(heartbeat);
        await records.deleteOne({ _id: lockName, owner });
    }
}
module.exports = { manifest, VERSION, matches, indexName, inspect, migrate, verifyRuntime };
