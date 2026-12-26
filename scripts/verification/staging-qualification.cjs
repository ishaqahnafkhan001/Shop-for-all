'use strict';

// Run only against the reserved synthetic builds. No configurable URL, port,
// path, credential or deployment target is accepted by this command.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { readdirSync, readFileSync, statSync } = require('node:fs');
const http = require('node:http');
const { createRequire } = require('node:module');
const path = require('node:path');
const { buildIdentity } = require('./release-identity.cjs');
const { synthetic, inspect, deployment, checkBuild } = require('./staging-preflight.cjs');
const root = path.resolve(__dirname, '../..');
const admin = path.join(root, 'ecommerce-admin');
const storefront = path.join(root, 'ecommerce-storefront');
const backend = path.join(root, 'ecommerce-backend/backend');
const loopback = '127.0.0.1';
const blocked = { staging: 'BLOCKED', production: 'BLOCKED', deployable: false };
const listeners = new Set();

// local-only already rejects public connections. This standalone process
// further limits connections to the specific servers started by the drill.
function ownServersOnly() {
    const { Socket } = require('node:net');
    const connect = Socket.prototype.connect;
    Socket.prototype.connect = function (...args) {
        const first = Array.isArray(args[0]) ? args[0][0] : args[0];
        assert.ok(first?.host === loopback && listeners.has(Number(first.port)));
        return connect.apply(this, args);
    };
}

function fixtureEnvironment(inherited) {
    const profile = synthetic();
    const env = { ...profile.api, ...profile.nextRuntime, CI: 'true', NEXT_TELEMETRY_DISABLED: '1', DOTENV_CONFIG_QUIET: 'true' };
    for (const key of ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'TMPDIR', 'COMSPEC', 'PATHEXT']) {
        if (inherited[key]) env[key] = inherited[key];
    }
    return env;
}

function checkAdminEntry(dir) {
    const html = readFileSync(path.join(dir, 'dist/index.html'), 'utf8');
    const files = [...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="(\/assets\/[^"]+)"/g)].map(m => m[1]);
    assert.match(html, /<script\b[^>]*type="module"[^>]*src="\/assets\/[^"]+\.js"/);
    assert.ok(files.length);
    for (const file of files) {
        assert.match(file, /^\/assets\/[\w.-]+\.(?:css|js)$/);
        const entry = statSync(path.join(dir, 'dist', file));
        assert.ok(entry.isFile() && entry.size > 0);
    }
    return files.length;
}

// The client accepts only a listening server object owned by this process.
// The Host header models the public edge. No redirect is followed.
async function request(server, host, route, method = 'GET', origin, limit = 262144) {
    const address = server.address();
    assert.equal(address.address, loopback);
    listeners.add(address.port);
    const headers = { host, connection: 'close' };
    if (origin) headers.origin = origin;
    const body = method === 'POST' ? '{"fixture":true}' : undefined;
    if (body) headers['content-type'] = 'application/json';
    const req = http.request({ host: loopback, port: address.port, method, headers, path: route,
        agent: false, signal: AbortSignal.timeout(10000) });
    const response = once(req, 'response');
    req.end(body);
    const [res] = await response;
    const chunks = [];
    let size = 0;
    for await (const chunk of res) {
        size += chunk.length;
        assert.ok(size <= limit);
        chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    return { status: res.statusCode, headers: res.headers, bytes, get text() { return bytes.toString('utf8'); } };
}

async function close(server) {
    if (!server.listening) return;
    listeners.delete(server.address().port);
    const closed = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await closed;
}

async function adminChecks(dir, layout, profile, imports) {
    const { adminDelivery, moduleLinks } = require('./staging-admin.cjs');
    return adminDelivery({ dir, layout, profile, request, close, imports: imports || await moduleLinks(dir) });
}

async function workerChecks(layout) {
    const { startProbe } = require(path.join(backend, 'services/workers/health'));
    let ready = false;
    const probe = await startProbe({ ready: async () => ready, host: loopback, port: 0 });
    try {
        const statuses = [];
        for (const value of [false, true, false]) {
            ready = value;
            const res = await request(probe, 'worker.qa.invalid', layout.worker.deploy.healthcheckPath);
            assert.equal(res.headers['cache-control'], 'no-store');
            assert.equal(JSON.parse(res.text).success, value);
            statuses.push(res.status);
        }
        assert.deepEqual(statuses, [503, 200, 503]);
        assert.equal((await request(probe, 'worker.qa.invalid', '/live')).status, 200);
        return statuses;
    } finally {
        await close(probe);
    }
}

// Take the real Next proxy output through the API's current HTTP policy.
// No access to a database, user, order handler or outbound provider follows.
function fixtureUpstream(profile, secret) {
    const { httpPolicy } = require(path.join(backend, 'middlewares/httpSecurity'));
    const policy = httpPolicy({ ...profile.api, STOREFRONT_PROXY_SECRET: secret });
    const app = createRequire(path.join(backend, 'package.json'))('express')();
    app.set('trust proxy', policy.trusted);
    const state = { expected: null, calls: 0, accepted: 0 };
    state.fetch = async (input, init) => {
        state.calls++;
        const expected = state.expected;
        assert.ok(expected);
        const call = new Request(input, init);
        assert.equal(call.url, new URL(expected.route, profile.api.PUBLIC_API_URL).href);
        assert.equal(call.method, expected.method);
        assert.equal(call.redirect, 'manual');
        assert.equal(call.cache, 'no-store');
        if (call.method === 'POST') assert.deepEqual(await call.json(), { fixture: true });
        const headers = new Headers(call.headers);
        headers.set('host', profile.api.API_HOSTS);
        headers.set('x-forwarded-host', profile.api.API_HOSTS);
        headers.set('x-forwarded-proto', 'https');
        headers.set('x-forwarded-port', '443');
        headers.set('x-forwarded-for', '192.0.2.44');
        const req = { method: call.method, originalUrl: expected.route, secure: true, app,
            socket: { remoteAddress: profile.api.TRUSTED_PROXY_IPS }, get: key => headers.get(key) ?? undefined };
        policy.headers(req, { status: () => assert.fail('API refused synthetic forwarding') }, () => state.accepted++);
        assert.equal(req.storefrontHost, expected.host);
        const responseHeaders = { 'cache-control': 'public, max-age=300', 'x-request-id': 'fixture-' + state.calls };
        if (expected.status !== 200) responseHeaders['retry-after'] = '5';
        return Response.json({ fixture: state.calls }, { status: expected.status, headers: responseHeaders });
    };
    return state;
}

async function storefrontChecks(profile) {
    const secret = randomBytes(32).toString('hex');
    process.env.STOREFRONT_PROXY_SECRET = secret;
    const upstream = fixtureUpstream(profile, secret);
    // Only the in-memory fixture above can answer a fetch. The loopback
    // client uses node:http, independently of this replacement.
    globalThis.fetch = upstream.fetch;
    const next = createRequire(path.join(storefront, 'package.json'))('next');
    const app = next({ dev: false, dir: storefront, hostname: loopback });
    const server = http.createServer(app.getRequestHandler());
    try {
        await app.prepare();
        server.listen(0, loopback);
        await once(server, 'listening');
        const rootHost = profile.target.root;
        const login = await request(server, rootHost, '/login');
        assert.equal(login.status, 307);
        assert.equal(login.headers.location, profile.nextBuild.NEXT_PUBLIC_ADMIN_PANEL_URL);
        const merchant = 'merchant.' + rootHost;
        const quote = '/api/storefront/merchant/checkout/quote?lang=bn';
        const replies = [];
        for (const [host, route, method, status] of [
            [rootHost, '/api/auth/check-subdomain?subdomain=merchant', 'GET', 200],
            [merchant, quote, 'POST', 200],
            ['brand.invalid', '/api/storefront/brand.invalid/checkout/quote?lang=bn', 'POST', 200],
            [merchant, quote, 'POST', 429],
            [merchant, quote, 'POST', 503],
            [merchant, quote, 'POST', 200]
        ]) {
            upstream.expected = { host, route, method, status };
            const res = await request(server, host, route, method, 'https://' + host);
            upstream.expected = null;
            replies.push(res.status);
            assert.equal(res.status, status);
            assert.equal(res.headers['x-request-id'], 'fixture-' + replies.length);
            assert.equal(res.headers['retry-after'], status === 200 ? undefined : '5');
            assert.deepEqual(JSON.parse(res.text), { fixture: upstream.calls });
            assert.match(res.headers['cache-control'], /private/);
            assert.match(res.headers['cache-control'], /no-store/);
            assert.equal(res.headers['x-content-type-options'], 'nosniff');
        }
        assert.equal((await request(server, merchant, quote, 'POST', 'https://other.invalid')).status, 403);
        assert.equal((await request(server, merchant, '/api/auth/check-subdomain?subdomain=merchant')).status, 403);
        assert.equal(upstream.calls, 6);
        assert.equal(upstream.accepted, 6);
        return { loginRedirect: login.status, signedForwards: upstream.accepted, replies, refusedBeforeForwarding: 2 };
    } finally {
        await close(server);
        await app.close();
    }
}

async function run() {
    assert.deepEqual(process.argv.slice(2), ['--synthetic']);
    assert.equal(process.versions.node.split('.')[0], '22');
    process.env = fixtureEnvironment(process.env);
    require('./local-only.cjs');
    ownServersOnly();
    for (const folder of [root, backend, admin, storefront]) {
        assert.ok(!readdirSync(folder).some(name => /^\.env(?:\.|$)/i.test(name) && !name.endsWith('.example')));
    }
    const profile = synthetic();
    const layout = deployment();
    assert.ok(inspect(profile, layout).passed);
    const outputs = [buildIdentity('admin'), buildIdentity('deployment')];
    const literals = [checkBuild(admin, true), checkBuild(storefront, false)].map(check => check.matchedPublicSettings);
    const adminAssets = checkAdminEntry(admin);
    const delivery = await adminChecks(admin, layout, profile);
    const readiness = await workerChecks(layout);
    const routing = await storefrontChecks(profile);
    return { ...blocked, passed: true, profile: 'synthetic', outputs, literals, adminAssets, delivery, readiness, routing };
}

if (require.main === module) {
    const fail = () => {
        console.error('Synthetic staging qualification failed. Staging and production remain BLOCKED.');
        process.exit(1);
    };
    setTimeout(fail, 45000).unref();
    run().then(result => console.log(JSON.stringify(result)), fail);
}

module.exports = { fixtureEnvironment, checkAdminEntry, adminChecks, workerChecks };
