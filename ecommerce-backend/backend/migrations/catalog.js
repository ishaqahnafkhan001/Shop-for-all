'use strict';

const { isDeepStrictEqual } = require('node:util');
const { PLAN_ORDER } = require('../config/subscriptionPlans');
const { parseCustomDomainAssignment } = require('../utils/domainUtils');
const { latest, indexName, fail } = require('./manifest');
const { completeCheckoutFences } = require('./checkoutFenceCoverage');
const DDL_TIMEOUT = 120000;

// Key order is significant. Text indexes appear in listIndexes as _fts/_ftsx.
function matches(spec, actual) {
    const [key, options] = spec;
    if (!actual || actual.v !== 2 || actual.buildUUID || actual.name !== indexName(spec) || actual.hidden || actual.prepareUnique) return false;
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

// Inspect only the identifiers used by constraints. Do not include any row,
// domain, address, token or key value in the operational report.
async function checkRecords(collection, name, blocked) {
    const projection = {
        accounts: { phoneVerified: 1, phone: 1 },
        shops: { customDomain: 1 },
        vendorplans: { slug: 1 },
        jobs: { shop_id: 1, queue: 1, name: 1, idempotencyKey: 1 },
        users: { shop_id: 1, email: 1 },
        checkoutattempts: { shop_id: 1, orderId: 1, activeSession: 1 }
    }[name];
    if (!projection) return;
    const clean = s => typeof s === 'string' && s.length > 0 && s === s.trim();
    const id = value => value?._bsontype === 'ObjectId';
    const reasons = new Map();
    const add = reason => reasons.set(reason, (reasons.get(reason) || 0) + 1);
    for await (const doc of collection.find({}, { projection, batchSize: 500 })) {
        if (name === 'shops') {
            const domain = doc.customDomain?.domain;
            if (doc.customDomain != null && (typeof doc.customDomain !== 'object' || Array.isArray(doc.customDomain))) {
                add('malformed-domain-container');
            } else if (domain != null) {
                try { if (!clean(domain) || parseCustomDomainAssignment(domain) !== domain) add('noncanonical-domain'); }
                catch { add('noncanonical-domain'); }
            }
        }
        if (name === 'accounts' && doc.phoneVerified === true &&
            (!clean(doc.phone) || require('../utils/phoneUtils').normalizeBDPhone(doc.phone) !== doc.phone)) {
            add('noncanonical-verified-phone');
        }
        if (name === 'vendorplans' && !PLAN_ORDER.includes(doc.slug)) add('noncanonical-slug');
        if (name === 'jobs' && (!clean(doc.queue) || !clean(doc.name) ||
            (doc.shop_id != null && !id(doc.shop_id)) ||
            (doc.idempotencyKey != null && doc.idempotencyKey !== '' && !clean(doc.idempotencyKey)))) {
            add('malformed-job-scope');
        }
        if (name === 'users' && (!clean(doc.email) || !/^\S+@\S+\.\S+$/.test(doc.email) || doc.email.toLowerCase() !== doc.email ||
            (Object.hasOwn(doc, 'shop_id') && !id(doc.shop_id)))) add('malformed-user-scope');
        if (name === 'checkoutattempts' && (!id(doc.shop_id) || !id(doc.orderId) ||
            (Object.hasOwn(doc, 'activeSession') && !clean(doc.activeSession)))) add('malformed-checkout-scope');
    }
    for (const [reason, count] of reasons) blocked.push({ name, reason, count });
}

// Compute the impact even for an already active TTL index. Existing expiry is
// reported separately from the effects of enabling a new deletion policy.
async function retentionImpact(collection, name, spec, active, now) {
    const [key, { expireAfterSeconds }] = spec;
    const field = '$' + Object.keys(key)[0];
    const cutoff = new Date(now.getTime() - expireAfterSeconds * 1000);
    const imminent = new Date(cutoff.getTime() + DDL_TIMEOUT);
    const date = { $eq: [{ $type: field }, 'date'] };
    const absent = { $in: [{ $type: field }, ['missing', 'null']] };
    const count = expr => ({ $sum: { $cond: [expr, 1, 0] } });
    // The chapter publisher unsets expiry while a page is live. Reject a
    // published page with a TTL or a staged/withdrawn one without its TTL.
    const published = { $and: [
        { $eq: [{ $type:'$publishedAt' },'date'] },
        { $in: [{ $type:'$withdrawnAt' },['missing','null']] }
    ] };
    const [impact] = await collection.aggregate([{ $group: {
        _id: null,
        ...(name === 'chapterpages' && {
            retainedPages: count({ $and:[published, absent] }),
            expiringPages: count({ $and:[published, date] })
        }),
        eligible: count({ $and: [date, { $lte: [field, cutoff] }] }),
        imminent: count({ $and: [date, { $gt: [field, cutoff] }, { $lte: [field, imminent] }] }),
        malformed: count({ $not: [{ $or: [date, absent] }] }),
        absent: count(absent)
    } }]).toArray();
    const { eligible = 0, imminent: near = 0, malformed = 0, absent: missing = 0,
        retainedPages = 0, expiringPages = 0 } = impact || {};
    // Unsettled AI requests deliberately have no expiry.
    const invalid = malformed + (name === 'aigenerationrequests' ? 0 : missing - retainedPages) + expiringPages;
    return { name, index: indexName(spec), active, expireAfterSeconds, eligible,
        imminent: near, malformed, absent: missing, invalid };
}

async function guardTTL(db, name, spec) {
    const result = await retentionImpact(db.collection(name), name, spec, false, await databaseTime(db));
    if (result.eligible || result.imminent || result.invalid) throw fail('TTL_REVIEW_REQUIRED');
}

async function databaseTime(db) {
    const hello = await db.admin().command({ hello: 1 });
    if (!hello.setName || !hello.isWritablePrimary || !(hello.localTime instanceof Date) ||
        !db.databaseName || ['admin', 'config', 'local'].includes(db.databaseName)) {
        throw fail('WRITABLE_APPLICATION_REPLICA_REQUIRED');
    }
    return hello.localTime;
}

async function inspect(db, { preflight = false, now, release = latest } = {}) {
    const { version, checksum, manifest } = release;
    if (preflight && !now) now = await databaseTime(db);
    const missing = [], blocked = [], retained = [], retention = [];
    for (const [name, specs] of Object.entries(manifest)) {
        const collection = db.collection(name);
        const installed = await list(collection);
        if (preflight && installed.length) await checkRecords(collection, name, blocked);
        for (const spec of specs) {
            const [key, options] = spec;
            const index = indexName(spec);
            const found = installed.find(i => i.name === index);
            const compatible = matches(spec, found);
            if (preflight && options.expireAfterSeconds !== undefined) {
                const impact = await retentionImpact(collection, name, spec, compatible, now);
                retention.push(impact);
                if (impact.invalid) blocked.push({ name, index, reason: 'malformed-expiry', count: impact.invalid });
                if (!compatible && impact.eligible) blocked.push({ name, index, reason: 'immediate-expiry', count: impact.eligible });
                if (!compatible && impact.imminent) blocked.push({ name, index, reason: 'imminent-expiry', count: impact.imminent });
            }
            if (compatible) continue;
            if (found || installed.some(i => JSON.stringify(i.key) === JSON.stringify(key))) {
                blocked.push({ name, index, reason: 'incompatible-options' });
            } else missing.push({ name, index });
            if (preflight && installed.length && options.unique) {
                const count = await duplicateGroups(collection, spec);
                if (count) blocked.push({ name, index, reason: 'duplicate-groups', count });
            }
        }
        for (const i of installed) {
            if (i.name === '_id_' || specs.some(spec => indexName(spec) === i.name)) continue;
            if (i.unique && ((name === 'users' && isDeepStrictEqual(i.key, { email: 1 }))
                || (name === 'jobs' && isDeepStrictEqual(i.key, { idempotencyKey: 1 })))) {
                retained.push({ name, index: i.name, reason: 'legacy-global-unique' });
            } else if (i.unique || i.expireAfterSeconds !== undefined) {
                blocked.push({ name, index: i.name, reason: 'unexpected-constraint' });
            }
        }
    }
    if (manifest.plancheckoutfences && !blocked.some(item => item.name === 'plancheckoutfences') &&
        !await completeCheckoutFences(db)) {
        blocked.push({ name: 'plancheckoutfences', reason: 'inconsistent-plan-fences' });
    }
    return { version, checksum, missing, blocked, retained, retention };
}

module.exports = { matches, list, inspect, guardTTL, databaseTime, DDL_TIMEOUT };
