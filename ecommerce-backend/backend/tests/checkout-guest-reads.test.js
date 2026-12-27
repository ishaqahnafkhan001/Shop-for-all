'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Types } = require('mongoose');
const Shop = require('../models/Shop');
const Attempt = require('../models/CheckoutAttempt');
const { initialGuestShop, initialGuestAttempt } = require('../services/checkout/initialGuestReads');
const { READ_LIMIT } = require('../services/checkout/checkoutWindow');

const unexpected = () => assert.fail('Unexpected individual lookup');
const id = () => new Types.ObjectId();
const a = { subdomain: 'alpha', isActive: true, _id: id() };
const b = { subdomain: 'beta', isActive: true, _id: id() };
const first = { _id: 'a'.repeat(64), shopId: a._id };
const second = { _id: 'b'.repeat(64), shopId: b._id };
const scope = key => ({ _id: key._id, shop_id: key.shopId });

function mockFind(t, model, respond) {
    const calls = [];
    t.mock.method(model, 'find', filter => {
        const query = { filter };
        calls.push(query);
        return {
            select(value) { query.fields = value; return this; },
            limit(value) { query.limit = value; return this; },
            read(value) { query.read = value; return this; },
            readConcern(value) { query.concern = value; return this; },
            setOptions(options) { query.options = options; return this; },
            lean() { return respond(query); }
        };
    });
    return calls;
}

test('CO-39 simultaneous guest routes map by exact domain, preserving order, misses and independent identifiers', async t => {
    const calls = mockFind(t, Shop, () => [b, a]);
    const [one, missing, other, again] = await Promise.all(['alpha', 'empty', 'beta', 'alpha']
        .map(name => initialGuestShop(name, unexpected)));
    assert.deepEqual(calls, [{ filter: { subdomain: { $in: ['alpha', 'empty', 'beta'] }, isActive: true },
        fields: '_id subdomain isActive', limit: 4 }]);
    assert.deepEqual(one, { _id: a._id, subdomain: 'alpha' });
    assert.equal(missing, null);
    assert.deepEqual(other, { _id: b._id, subdomain: 'beta' });
    assert.deepEqual(again, one);
    assert.notEqual(again, one);
    assert.notEqual(again._id, one._id);
    assert.notEqual(one._id, a._id);
    const individual = name => name;
    for (const name of ['alpha', 'shop.example.org', 'BETA', 'shop:4555', 'beta ', '..', 'x']) {
        assert.equal(await initialGuestShop(name, individual), name);
    }
    assert.equal(calls.length, 1);
});

test('CO-39 only exact majority presence triggers individual guest receipt reads, including repeat callers', async t => {
    const calls = mockFind(t, Attempt, () => [scope(first)]);
    const reads = [];
    const individual = key => {
        reads.push(key);
        return { ...scope(key), receipt: { marker: reads.length } };
    };
    const wrongShop = { ...first, shopId: b._id };
    const results = await Promise.all([first, second, first, wrongShop]
        .map(key => initialGuestAttempt(key, individual)));
    assert.deepEqual(calls, [{ filter: { $or: [scope(first), scope(second), scope(wrongShop)] },
        fields: '_id shop_id', limit: 4, read: 'primary', concern: 'majority', options: { maxTimeMS: 3500 } }]);
    assert.deepEqual(reads, [first, first]);
    assert.deepEqual(results.map(row => row?.receipt.marker), [1, undefined, 2, undefined]);
    assert.equal(results[1], null);
    assert.equal(results[3], null);
    assert.equal((await initialGuestAttempt(second, individual)).receipt.marker, 3);
    assert.equal(calls.length, 1);
    const disappeared = await Promise.allSettled([first, second].map(key => initialGuestAttempt(key, () => null)));
    assert.equal(disappeared[0].reason.code, 'CHECKOUT_RETRYABLE');
    assert.equal(disappeared[1].value, null);
    assert.equal(await initialGuestAttempt(second, () => null), null);
    await assert.rejects(initialGuestAttempt(first, () => scope(wrongShop)), { code: 'CHECKOUT_RETRYABLE' });
    await assert.rejects(initialGuestAttempt(first, () => ({ ...scope(first), shop_id: [a._id] })), { code: 'CHECKOUT_RETRYABLE' });
});

test('CO-39 malformed, foreign or duplicate rows and read failures never become a miss or leak across batches', async t => {
    let rows;
    const reply = () => {
        if (rows instanceof Error) throw rows;
        return rows;
    };
    mockFind(t, Shop, reply);
    mockFind(t, Attempt, reply);
    const denied = async tasks => {
        const completed = await Promise.allSettled(tasks);
        assert.deepEqual(completed.map(x => x.status), ['rejected', 'rejected']);
    };
    for (rows of [[a, a], [{ ...a, isActive: [true] }], [{ ...a, subdomain: ['alpha'] }],
        [{ ...a, _id: 'not-an-object-id' }], [{ ...a, subdomain: 'wrong' }], new Error('lookup')]) {
        await denied(['alpha', 'beta'].map(name => initialGuestShop(name, unexpected)));
    }
    const row = scope(first);
    for (rows of [[row, row], [{ ...row, shop_id: [a._id] }], [{ ...row, shop_id: b._id }],
        [{ ...row, _id: [first._id] }], new Error('lookup')]) {
        await denied([first, second].map(key => initialGuestAttempt(key, unexpected)));
    }
    rows = [];
    assert.deepEqual(await Promise.all([first, second].map(key => initialGuestAttempt(key, unexpected))), [null, null]);
});

test('CO-39 bounded initial reads never reuse a lookup already dispatched in a prior turn', async t => {
    const started = Promise.withResolvers();
    const pending = Promise.withResolvers();
    const calls = mockFind(t, Shop, () => {
        started.resolve();
        return pending.promise;
    });
    const firstWave = Array.from({ length: READ_LIMIT }, () => initialGuestShop('alpha', unexpected));
    await started.promise;
    try {
        await assert.rejects(initialGuestShop('alpha', unexpected), { code: 'CHECKOUT_RETRYABLE' });
        assert.equal(calls.length, 1);
    } finally {
        pending.resolve([a]);
        const results = await Promise.all(firstWave);
        assert.equal(results.length, READ_LIMIT);
        assert.ok(results.every(shop => shop._id.equals(a._id)));
    }
    await Promise.all([initialGuestShop('alpha', unexpected), initialGuestShop('alpha', unexpected)]);
    assert.equal(calls.length, 2);
});

test('CO-39 only the first admission uses the guest probe, retries and status always look up directly', async t => {
    const { execution, fault, issueRecoveryCookie } = require('../services/checkout/checkoutExecution');
    const { EventEmitter } = require('node:events');
    const { randomBytes } = require('node:crypto');
    const prior = process.env;
    t.after(() => { process.env = prior; });
    process.env = { ...prior, SFA_CHECKOUT_KEYS: JSON.stringify({
        active: 'fixture', keys: { fixture: randomBytes(32).toString('hex') }
    }) };
    const reads = [];
    const runner = execution({
        async initialGuest() { reads.push('initial'); return null; },
        async find() { reads.push('direct'); return null; },
        async start() {
            return {
                startTransaction() {}, inTransaction: () => true,
                async abortTransaction() {}, async endSession() {}
            };
        }
    });
    const req = { tenantId: a._id, get: () => undefined, cookies: {},
        body: { items: [{ productId: id().toHexString(), quantity: 1 }],
            checkoutSessionId: 'guest-fixture', phoneVerificationToken: 'fixture' } };
    const res = Object.assign(new EventEmitter(), {
        set() {}, status(code) { this.code = code; return this; },
        json(body) { this.body = body; }, cookie(name, value) { req.cookies[name] = value; }
    });
    let placed = 0;
    await runner.run({ req, res, guest: true, shopId: req.tenantId,
        async place() {
            if (++placed === 1) throw fault(112);
            throw fault('OUT_OF_STOCK');
        }
    });
    assert.equal(res.body.code, 'INSUFFICIENT_STOCK');
    assert.deepEqual(reads, ['initial', 'direct', 'direct', 'direct']);
    issueRecoveryCookie(req, res, req.body.phoneVerificationToken, Date.now() + 60000);
    await runner.status(req, res);
    assert.equal(res.body.code, 'CHECKOUT_AUTH_EXPIRED');
    assert.deepEqual(reads, ['initial', 'direct', 'direct', 'direct', 'direct']);
});
