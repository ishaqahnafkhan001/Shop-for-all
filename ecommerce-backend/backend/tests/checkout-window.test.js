'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createWindow } = require('../services/checkout/checkoutWindow');

test('CO-39 bounded checkout admits all 100 simultaneous callers in order with 24 active at most', async () => {
    const window = createWindow(24, 96);
    let active = 0, peak = 0;
    const started = [];
    const calls = Array.from({ length: 100 }, async (_, index) => {
        const client = new EventEmitter();
        const release = await window.acquire(client, Date.now() + 6000);
        started.push(index);
        active++;
        peak = Math.max(peak, active);
        try {
            await new Promise(resolve => setImmediate(resolve));
            assert.equal(client.listenerCount('close'), 0);
        } finally {
            active--;
            release();
            release();
        }
    });
    await Promise.all(calls);
    assert.equal(peak, 24);
    assert.deepEqual(started, calls.map((_, i) => i));
    assert.equal(active, 0);
});

test('CO-39 queued disconnect, pressure and elapsed deadlines never start a checkout or release another slot', async () => {
    const window = createWindow(1, 2);
    const client = new EventEmitter();
    const acquire = () => window.acquire(client, Date.now() + 4000);
    const busy = { code: 'CHECKOUT_RETRYABLE' };
    const release = await acquire();
    const gone = new EventEmitter();
    const lost = window.acquire(gone, Date.now() + 1000);
    const next = acquire();
    await assert.rejects(acquire(), busy);
    gone.emit('close');
    await assert.rejects(lost, busy);
    assert.equal(gone.listenerCount('close'), 0);
    await assert.rejects(window.acquire(client, Date.now() + 10), busy);
    await assert.rejects(window.acquire(client, Date.now() - 1), busy);
    assert.equal(client.listenerCount('close'), 1);
    release();
    const finish = await next;
    assert.equal(client.listenerCount('close'), 0);
    const last = acquire();
    release();
    assert.equal(client.listenerCount('close'), 1);
    finish();
    (await last)();
    assert.equal(client.listenerCount('close'), 0);
});

test('CO-39 execution bounds 100 submissions before sessions and drains through failure and unknown commit', async () => {
    const { execution, fault } = require('../services/checkout/checkoutExecution');
    const gate = Promise.withResolvers();
    const full = Promise.withResolvers();
    const counts = { starts: 0, open: 0, peak: 0, aborts: 0, ended: 0, jobs: 0, commits: 0, confirmed: 0 };
    const reservations = new Set();
    const { run, status } = execution({
        checkBuyer: async () => {},
        find: async () => null,
        start: async () => {
            counts.starts++;
            counts.peak = Math.max(counts.peak, ++counts.open);
            return {
                startTransaction() {},
                inTransaction: () => true,
                async abortTransaction() { counts.aborts++; },
                async commitTransaction() {
                    counts.commits++;
                    if (this.key === '1') throw Object.assign(new Error(), { name: 'MongoNetworkError' });
                },
                async endSession() {
                    await new Promise(resolve => setImmediate(resolve));
                    counts.open--;
                    counts.ended++;
                }
            };
        },
        notify: async () => { counts.jobs++; },
        reserve: async id => { reservations.add(id.key); },
        beginCommit: async () => {},
        confirm: async () => { counts.confirmed++; }
    });
    function client(i) {
        const req = { tenantId: 'A', user: { accountId: 'a', _id: 'b' }, get: () => undefined,
            body: { items: [{ productId: 'a'.repeat(24), quantity: 1 }],
                checkoutSessionId: String(i), phoneVerificationToken: 'fixture' } };
        const res = Object.assign(new EventEmitter(), {
            set() {},
            status(code) { this.statusCode = code; return this; },
            json(body) { this.body = body; }
        });
        return { req, res };
    }
    const clients = Array.from({ length: 100 }, (_, i) => client(i));
    const calls = clients.map(({ req, res }) => run({ req, res, guest: false, shopId: req.tenantId,
        async place(session, key, checkDeadline) {
            if (counts.open === 24) full.resolve();
            await gate.promise;
            checkDeadline();
            session.key = key;
            if (key === '0') throw fault('OUT_OF_STOCK');
            return { order: { _id: key, pricing: { total: 1 } }, proofUntil: new Date(Date.now() + 60000) };
        }
    }));
    try {
        await full.promise;
        assert.equal(counts.starts, 24);
        const lookup = client('status');
        await status(lookup.req, lookup.res);
        assert.equal(lookup.res.body.code, 'CHECKOUT_AUTH_EXPIRED');
        assert.equal(counts.starts, 24);
        assert.equal(clients[99].res.listenerCount('close'), 1);
        clients[99].res.destroyed = true;
        clients[99].res.emit('close');
    } finally {
        gate.resolve();
        await Promise.all(calls);
    }
    assert.equal(clients[0].res.body.code, 'INSUFFICIENT_STOCK');
    assert.equal(clients[1].res.body.code, 'CHECKOUT_PENDING');
    assert.equal(clients[99].res.body, undefined);
    for (let i = 2; i < 99; i++) {
        assert.equal(clients[i].res.statusCode, 201);
        assert.equal(clients[i].res.body.orderId, String(i));
    }
    assert.deepEqual(counts, { starts: 99, open: 0, peak: 24, aborts: 1, ended: 99,
        jobs: 98, commits: 99, confirmed: 97 });
    assert.equal(reservations.size, 98);
    assert.ok(reservations.has('1'));
});

test('CO-39 100 initial receipt reads stay bounded before session admission and status is independent', async () => {
    const { execution } = require('../services/checkout/checkoutExecution');
    const full = Promise.withResolvers();
    const drain = Promise.withResolvers();
    let active = 0, peak = 0, opened = 0, reads = 0;
    const { run, status } = execution({
        checkBuyer: async () => {},
        find: async id => {
            if (id.key === 'lookup') return null;
            reads++;
            peak = Math.max(peak, ++active);
            if (active === 24) full.resolve();
            await drain.promise;
            active--;
            // An existing record with a different actor must never enter a transaction.
            return { version: 1, actor: 'other' };
        },
        start() { opened++; throw new Error('Unexpected transaction'); }
    });
    const client = key => ({
        req: { tenantId: 'test', user: { accountId: 'a', _id: 'b' }, get: () => undefined,
            body: { checkoutSessionId: key, phoneVerificationToken: 'fixture',
                items: [{ productId: 'a'.repeat(24), quantity: 1 }] } },
        res: Object.assign(new EventEmitter(), {
            set() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; }
        })
    });
    const clients = Array.from({ length: 100 }, (_, i) => client(String(i)));
    const tasks = clients.map(({ req, res }) => run({ req, res, shopId: 'test', guest: false }));
    try {
        await full.promise;
        assert.equal(reads, 24);
        const lookup = client('lookup');
        await status(lookup.req, lookup.res);
        assert.equal(lookup.res.body.code, 'CHECKOUT_AUTH_EXPIRED');
        assert.equal(reads, 24);
    } finally {
        drain.resolve();
        await Promise.all(tasks);
    }
    for (const { res } of clients) {
        assert.equal(res.code, 403);
        assert.equal(res.body.code, 'CHECKOUT_AUTH_EXPIRED');
        assert.equal(res.listenerCount('close'), 0);
    }
    assert.deepEqual({ reads, active, peak, opened }, { reads: 100, active: 0, peak: 24, opened: 0 });
});

test('CO-39 pre-session queue wait reduces both transaction and queue deadlines', async t => {
    const { withCheckoutRead, transactionDeadline, acquireTransaction } = require('../services/checkout/checkoutWindow');
    let clock = 10000;
    t.mock.method(Date, 'now', () => clock);
    const res = new EventEmitter();
    const read = withCheckoutRead(res, async () => 'read');
    clock += 2500;
    assert.equal(await read, 'read');
    assert.equal(transactionDeadline(res, 6000) - clock, 3500);
    assert.equal(transactionDeadline(res, 12000) - clock, 9500);
    const second = withCheckoutRead(res, async () => 'unused');
    clock += 1500;
    await assert.rejects(second, { code: 'CHECKOUT_RETRYABLE' });
    const denied = acquireTransaction(new EventEmitter(), clock);
    await assert.rejects(denied, { code: 'CHECKOUT_RETRYABLE' });
});
