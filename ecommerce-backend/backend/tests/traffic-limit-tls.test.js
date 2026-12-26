'use strict';

// Exercise the locked ioredis client and production Express limiter over real
// TLS. The loopback peer models RESP replies, not Redis or its Lua interpreter.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, fork } = require('node:child_process');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const tls = require('node:tls');
const { setTimeout: delay } = require('node:timers/promises');
const { createRequire } = require('node:module');
const Parser = createRequire(require.resolve('ioredis'))('redis-parser');

function identity() {
    const bundled = 'C:/Program Files/Git/usr/bin/openssl.exe';
    const openssl = process.platform === 'win32' && fs.existsSync(bundled) ? bundled : 'openssl';
    const pem = execFileSync(openssl, [
        'req', '-new', '-x509', '-days', '1', '-newkey', 'ec',
        '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-keyout', '-', '-out', '-',
        '-nodes', '-subj', '/CN=quota.invalid', '-addext', 'subjectAltName=IP:127.0.0.1'
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 });
    const at = pem.indexOf('-----BEGIN CERTIFICATE-----');
    if (at < 1) throw Error('No fixture certificate');
    return { cert: pem.slice(at), key: pem.slice(0, at) };
}

async function fixture(t) {
    const pair = identity();
    const password = randomBytes(24).toString('base64') + ':@';
    const clients = new Set(), sockets = new Set();
    const state = { mode: 'accept', clock: 0, counters: new Map(), authentications: 0, requests: 0 };
    const server = tls.createServer(pair, socket => {
        let authenticated = false, selected = false;
        const send = data => socket.write(data + '\r\n');
        function handle([command, ...args]) {
            if (command === 'auth') {
                if (state.mode === 'unprotected') {
                    authenticated = true;
                    return send('-ERR Client sent AUTH, but no password is set');
                }
                authenticated = args[0] === 'fixture' && args[1] === password;
                if (authenticated) state.authentications++;
                return send(authenticated ? '+OK' : '-WRONGPASS invalid fixture');
            }
            if (!authenticated) return send('-NOAUTH authentication required');
            if (command === 'client') return send('+OK');
            if (command === 'info') return send('$0\r\n');
            if (command === 'select') {
                selected = args[0] === '7' && state.mode !== 'wrong-db';
                return send(selected ? '+OK' : '-NOPERM SELECT denied');
            }
            if (command === 'ping') return send('+PONG');
            if (command !== 'eval' || !selected || state.mode === 'denied') return send('-NOPERM private detail');
            const [lua, count, key, millis] = args;
            if (count !== '1' || !lua.includes('INCR') || !lua.includes('PTTL') || !lua.includes('PEXPIRE') ||
                !/^sfa:v1:limit:\w+:[a-f0-9]{64}$/.test(key)) return send('-ERR invalid operation');
            const customer = key.startsWith('sfa:v1:limit:alpha:') || key.startsWith('sfa:v1:limit:beta:');
            if (customer) state.requests++;
            let row = state.counters.get(key);
            if (!row || row.expires <= state.clock) {
                row = { hits: 0, expires: state.clock + Number(millis) };
                state.counters.set(key, row);
            }
            row.hits++;
            if (customer && state.mode === 'drop') return socket.destroy();
            if (customer && state.mode === 'timeout') return;
            if (state.mode === 'malformed') return send('*2\r\n:1\r\n:-1');
            return send('*2\r\n:' + row.hits + '\r\n:' + (row.expires - state.clock));
        }
        const parser = new Parser({ returnReply: handle, returnError: () => socket.destroy() });
        socket.on('data', data => parser.execute(data));
    });
    server.on('connection', socket => {
        sockets.add(socket);
        socket.on('close', () => sockets.delete(socket));
        socket.on('error', () => socket.destroy());
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => {
        for (const child of clients) child.kill();
        for (const socket of sockets) socket.destroy();
        await new Promise(resolve => server.close(resolve));
    });
    state.replica = async ({ trust = true, uppercase = false, correct = true, cache } = {}) => {
        const child = fork(require.resolve('./helpers/quotaClient.cjs'), [], {
            execArgv: ['--require', require.resolve('../../../scripts/verification/local-only.cjs')],
            env: { NODE_ENV: 'production', ...(process.env.SystemRoot && { SystemRoot: process.env.SystemRoot }) },
            stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true
        });
        clients.add(child);
        child.once('exit', () => clients.delete(child));
        const ready = once(child, 'message', { signal: AbortSignal.timeout(8000) });
        child.send({ port: server.address().port, certificate: trust ? pair.cert : null, uppercase, cache,
            password: correct ? password : 'wrong' });
        const [port] = await ready;
        assert.ok(Number.isInteger(port));
        return async (route = 'ready') => {
            const result = await fetch('http://127.0.0.1:' + port + '/' + route,
                { redirect: 'error', signal: AbortSignal.timeout(8000) });
            const body = await result.text();
            assert.ok(!body.includes(password) && !body.includes('private detail'));
            if (route !== 'ready' && result.status === 503) assert.equal(body, 'Request quota unavailable.');
            return result.status;
        };
    };
    return state;
}

test('EA-28 production quota verifies TLS even with a mixed-case URL and rejects untrusted peers and invalid credentials', async t => {
    const peer = await fixture(t);
    assert.equal(await (await peer.replica({ trust: false }))(), 503);
    assert.equal(await (await peer.replica({ correct: false }))(), 503);
    assert.equal(peer.authentications, 0);
    assert.equal(await (await peer.replica({ uppercase: true }))(), 200);
    assert.ok(peer.authentications > 0);
});

test('EA-28 production quota refuses a cache endpoint or credential shared across services', async t => {
    const peer = await fixture(t);
    for (const cache of ['endpoint', 'credential']) {
        const request = await peer.replica({ cache });
        assert.equal(await request(), 503);
        assert.equal(await request('alpha'), 503);
    }
    assert.equal(peer.authentications, 0);
});

test('EA-28 production quota rejects an unprotected endpoint and a refused database selection', async t => {
    const peer = await fixture(t);
    peer.mode = 'unprotected';
    const open = await peer.replica();
    assert.equal(await open(), 503);
    assert.equal(await open('alpha'), 503);
    peer.mode = 'wrong-db';
    const wrong = await peer.replica();
    assert.equal(await wrong(), 503);
    assert.equal(await wrong('alpha'), 503);
    assert.equal(peer.requests, 0);
});

test('EA-28 two production clients share one threshold and keep request classes and expiry independent', async t => {
    const peer = await fixture(t);
    const [a, b] = await Promise.all([peer.replica(), peer.replica()]);
    assert.equal(await a(), 200);
    assert.equal(await b(), 200);
    assert.equal(await a('alpha'), 200);
    peer.clock = 50000;
    assert.deepEqual(await Promise.all([a('alpha'), b('alpha')]), [200, 200]);
    assert.equal(await b('alpha'), 429);
    assert.equal(await a('beta'), 200);
    peer.clock = 60000;
    assert.equal(await b('alpha'), 200);
    assert.equal(peer.requests, 6);
});

test('EA-28 quota admission and readiness fail on script refusal or invalid counters despite PONG', async t => {
    const peer = await fixture(t);
    const a = await peer.replica();
    assert.equal(await a(), 200);
    for (const mode of ['denied', 'malformed']) {
        peer.mode = mode;
        assert.equal(await a(), 503);
        assert.equal(await a('alpha'), 503);
    }
    peer.mode = 'accept';
    assert.equal(await a(), 200);
    assert.equal(await a('beta'), 200);
});

test('EA-28 ambiguous quota charge is not replayed after timeout or connection loss and the client can recover', async t => {
    const peer = await fixture(t);
    const a = await peer.replica();
    assert.equal(await a(), 200);
    const before = peer.authentications;
    for (const mode of ['drop', 'timeout']) {
        peer.mode = mode;
        const start = peer.requests;
        assert.equal(await a('alpha'), 503);
        peer.mode = 'accept';
        const end = Date.now() + 5000;
        while (Date.now() < end && await a() !== 200) await delay(30);
        assert.equal(await a(), 200);
        assert.equal(peer.requests, start + 1);
    }
    assert.ok(peer.authentications > before);
    assert.equal(await a('alpha'), 200);
    assert.equal(await a('alpha'), 429);
    assert.equal(peer.requests, 4);
});
