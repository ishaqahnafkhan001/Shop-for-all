'use strict';

const { Types } = require('mongoose');
const Shop = require('../../models/Shop');
const Attempt = require('../../models/CheckoutAttempt');
const { READ_LIMIT } = require('./checkoutWindow');
const { latest } = require('./checkoutReconciliation');

const unavailable = () => Object.assign(new Error('Checkout lookup unavailable.'), { code: 'CHECKOUT_RETRYABLE' });
const single = Symbol('individual lookup');

// Each caller still owns its read slot. Combine only work already waiting in
// this event loop turn. No timer, cross-turn cache, or open purchase session.
function groupReads(read) {
    let waiting = [];
    let active = 0;
    async function flush() {
        const batch = waiting;
        waiting = [];
        try {
            const answers = batch.length === 1 ? [single] : await read(batch.map(entry => entry.key));
            if (answers.length !== batch.length) throw unavailable();
            for (let i = 0; i < batch.length; i++) batch[i].resolve(answers[i]);
        } catch (error) {
            for (const entry of batch) entry.reject(error);
        } finally {
            active -= batch.length;
        }
    }
    return key => new Promise((resolve, reject) => {
        if (active >= READ_LIMIT) return reject(unavailable());
        active++;
        waiting.push({ key, resolve, reject });
        if (waiting.length === 1) setImmediate(flush);
    });
}

const shopIds = groupReads(async names => {
    const unique = new Set(names);
    const rows = await Shop.find({ subdomain: { $in: [...unique] }, isActive: true })
        .select('_id subdomain isActive').limit(unique.size + 1).lean();
    const found = new Map();
    for (const row of rows) {
        if (!(row._id instanceof Types.ObjectId) || row.isActive !== true ||
            !unique.has(row.subdomain) || found.has(row.subdomain)) throw unavailable();
        found.set(row.subdomain, row._id.toHexString());
    }
    return names.map(name => found.get(name));
});

async function initialGuestShop(subdomain, individual) {
    if (typeof subdomain !== 'string' || !/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(subdomain)) {
        return individual(subdomain);
    }
    const id = await shopIds(subdomain);
    if (id === single) return individual(subdomain);
    return id ? { _id: new Types.ObjectId(id), subdomain } : null;
}

// A majority-visible miss may proceed to the usual transactional checks and
// unique reservation. A hit always loads the receipt individually. No receipt,
// customer data, proof or caller identity is ever part of the combined read.
const scope = row => row._id + '/' + row.shop_id.toHexString();
const present = groupReads(async keys => {
    const wanted = new Map(keys.map(key => [scope(key), key]));
    const rows = await latest(Attempt.find({ $or: [...wanted.values()] })
        .select('_id shop_id').limit(wanted.size + 1));
    const found = new Set();
    for (const row of rows) {
        // MongoDB equality can also match an element of a malformed array.
        if (!(row.shop_id instanceof Types.ObjectId) || typeof row._id !== 'string') throw unavailable();
        const key = scope(row);
        if (!wanted.has(key) || found.has(key)) throw unavailable();
        found.add(key);
    }
    return keys.map(key => found.has(scope(key)));
});

async function initialGuestAttempt(id, individual) {
    if (!(id.shopId instanceof Types.ObjectId) || typeof id._id !== 'string' || !/^[0-9a-f]{64}$/.test(id._id)) {
        return individual(id);
    }
    const found = await present({ _id: id._id, shop_id: id.shopId });
    if (!found) return null;
    const row = await individual(id);
    // A recorded checkout has no TTL. A majority-visible record disappearing
    // between reads must never turn the same key into a fresh purchase.
    if (found === true && !row) throw unavailable();
    if (row && (row._id !== id._id || !(row.shop_id instanceof Types.ObjectId) || !row.shop_id.equals(id.shopId))) {
        throw unavailable();
    }
    return row;
}

module.exports = { initialGuestShop, initialGuestAttempt };
