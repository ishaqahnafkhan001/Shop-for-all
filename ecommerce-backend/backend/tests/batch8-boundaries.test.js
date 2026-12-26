'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { Writable } = require('node:stream');
const { uploadAdmission, uploadStream } = require('../middlewares/uploadAdmission');
const { SharedWindow, quotaReady } = require('../middlewares/trafficLimit');

test('EA-27 multipart rejects unsized and oversubscribed bodies before the parser, releasing capacity exactly once', () => {
    const admit = uploadAdmission({ maxBytes: 10, poolBytes: 15, concurrent: 2 });
    const enter = (size, headers) => {
        const res = Object.assign(new EventEmitter(), {
            status(code) { this.code = code; return this; },
            set() { return this; }, json() {}
        });
        admit({ headers: { 'content-type': 'Multipart/form-data; boundary=a', 'content-length': size, ...headers } },
            res, () => { res.code = 200; });
        return res;
    };
    assert.equal(enter().code, 411);
    assert.equal(enter('3', { 'transfer-encoding': 'chunked' }).code, 411);
    assert.equal(enter('3', { 'content-encoding': 'gzip' }).code, 411);
    assert.equal(enter('11').code, 413);
    const first = enter('10');
    assert.equal(first.code, 200);
    assert.equal(enter('6').code, 503);
    const second = enter('5');
    assert.equal(second.code, 200);
    assert.equal(enter('1').code, 503);
    first.emit('close');
    first.emit('finish');
    assert.equal(enter('10').code, 200);
    assert.equal(enter('1').code, 503);
    second.emit('finish');
    assert.equal(enter('6').code, 503);
});

test('EA-27 a slow media callback expires without automatic resubmission and a late reply cannot release a new slot', async () => {
    const sends = [];
    const send = uploadStream((opts, cb) => {
        assert.equal(opts.timeout, 40);
        sends.push(cb);
        return new Writable({ write(_chunk, _enc, done) { done(); } });
    }, { maxStreams: 1, timeout: 40 });
    const data = Buffer.from('fixture');
    const stalled = send(data, {});
    await assert.rejects(send(data, {}), /capacity/);
    await assert.rejects(stalled, /uncertain/);
    assert.equal(sends.length, 1);
    const next = send(data, {});
    sends[0](null, 'late');
    await assert.rejects(send(data, {}), /capacity/);
    sends[1](null, 'new');
    assert.equal(await next, 'new');
});

test('EA-27 proxy forwards only bounded return uploads and releases both byte and request budgets', async () => {
    const { reserveUpload } = await import('../../../ecommerce-storefront/src/lib/uploadAdmission.mjs');
    const post = (size, path = 'returns') => reserveUpload(new Request('https://example.invalid', {
        method: 'POST', headers: { 'content-type': 'multipart/form-data', 'content-length': String(size) }
    }), [path]);
    assert.equal(post(10, 'login').status, 415);
    assert.equal(post('bad').status, 411);
    const max = 64 * 1024 * 1024;
    assert.equal(post(max + 1).status, 413);
    const first = post(max), second = post(max);
    assert.equal(first.size, String(max));
    assert.equal(post(1).status, 503);
    first.release();
    first.release();
    const fresh = post(max);
    assert.equal(post(1).status, 503);
    fresh.release();
    second.release();
});

test('EA-28 independent limiter clients share one anchored atomic counter per class and refuse a missing store', async t => {
    const db = new Map();
    const provider = () => ({ async eval(script, count, key, window) {
        assert.match(script, /INCR/);
        assert.match(script, /PEXPIRE/);
        assert.equal(count, 1);
        assert.equal(window, 500);
        assert.doesNotMatch(key, /example.invalid/);
        db.set(key, (db.get(key) || 0) + 1);
        return [db.get(key), 40];
    } });
    const windows = ['public', 'public', 'otp'].map(name => new SharedWindow(name, provider));
    for (const store of windows) store.init({ windowMs: 500 });
    const replies = await Promise.all(windows.map(store => store.increment('shopper@example.invalid')));
    assert.deepEqual(replies.map(x => x.totalHits), [1, 2, 1]);
    assert.equal(db.size, 2);
    const broken = new SharedWindow('public', () => ({ async eval() { throw Error('private detail'); } }));
    await assert.rejects(broken.increment('tenant'), { code: 'QUOTA_UNAVAILABLE', message: 'Request quota unavailable.' });
    const previous = process.env;
    process.env = { NODE_ENV: 'production' };
    t.after(() => { process.env = previous; });
    assert.equal(await quotaReady(), false);
});

test('EA-33 production server requests have one explicit API destination and one platform suffix', async () => {
    const { backendApiUrl, platformDomain } = await import('../../../ecommerce-storefront/src/lib/deployment.mjs');
    const prod = { NODE_ENV: 'production', NEXT_PUBLIC_API_URL: 'https://other.example/api' };
    assert.throws(() => backendApiUrl(prod), /API_URL/);
    for (const API_URL of ['http://api.example/api', 'https://api.example/other', 'https://api.example/api?token=x']) {
        assert.throws(() => backendApiUrl({ ...prod, API_URL }), /API_URL/);
    }
    assert.equal(backendApiUrl({ ...prod, API_URL: 'https://service.example/api/' }), 'https://service.example/api');
    assert.equal(platformDomain('shop.example', 'production'), 'shop.example');
    for (const value of ['', 'www..example', 'example.com/path', 'https://shop.example']) {
        assert.throws(() => platformDomain(value, 'production'), /PLATFORM_DOMAIN/);
    }
});

test('B8-LOG cache diagnostics never relay client messages, connection strings or command arguments', async t => {
    const file = require.resolve('../services/cacheService');
    const redis = require.resolve('ioredis');
    const saved = [require.cache[file], require.cache[redis]];
    const env = process.env;
    t.after(() => {
        process.env = env;
        for (const [i, entry] of [file, redis].entries()) {
            if (saved[i]) require.cache[entry] = saved[i];
            else delete require.cache[entry];
        }
    });
    const calls = [];
    t.mock.method(console, 'error', (...args) => calls.push(args));
    process.env = { ...env, REDIS_URL: 'synthetic' };
    const fail = () => { throw Error('private detail'); };
    require.cache[redis] = { exports: class {
        on(_event, callback) { callback(Error('private detail')); }
        get() { fail(); }
        set() { fail(); }
        del() { fail(); }
    } };
    delete require.cache[file];
    const cache = require(file);
    await cache.get('synthetic');
    await cache.set('synthetic', 'value', 120);
    await cache.del('synthetic');
    assert.ok(calls.length >= 3);
    for (const args of calls) {
        assert.equal(args.length, 1);
        assert.match(args[0], /^redis_cache_[a-z_]+$/);
    }
});
