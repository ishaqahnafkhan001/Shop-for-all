'use strict';

const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const test = require('node:test');
const { httpPolicy } = require('../middlewares/httpSecurity');
const { issueCsrfToken, createCsrfToken, isValidCsrfToken } = require('../middlewares/csrf');

test('production accepts only literal reviewed HTTPS origins, TLS authority and trusted single-hop proxy metadata', () => {
    const env = { NODE_ENV: 'production', API_HOSTS: 'api.example.com', CORS_ORIGINS: 'https://admin.example.com', TRUSTED_PROXY_IPS: '127.0.0.1' };
    const policy = httpPolicy(env);
    const check = (headers = {}, secure = true, trusted = true) => {
        const fields = { host: 'api.example.com', origin: env.CORS_ORIGINS, ...headers };
        const req = { secure, get: key => fields[key], app: { get: () => () => trusted }, socket: {} };
        return policy.headers(req, { status: status => ({ json: () => status }) }, () => 200);
    };
    assert.deepEqual(policy.trusted, ['127.0.0.1']);
    const good = { 'x-forwarded-host': 'api.example.com', 'x-forwarded-for': '192.0.2.1', 'x-forwarded-proto': 'https' };
    for (const values of [{}, good]) {
        let passed = false;
        policy.headers({ secure: true, get: key => ({ host: 'api.example.com', ...values })[key], app: { get: () => () => true }, socket: {} }, {}, () => { passed = true; });
        assert.equal(passed, true);
    }
    assert.equal(check({}, false), 403);
    assert.equal(check(good, true, false), 403);
    for (const origin of ['null', 'http://admin.example.com', 'https://admin.example.com.other.com', 'https://shop.example.com',
        'http://localhost:5173', 'https://test.localhost', 'http://192.168.1.2:3000', 'https://*.example.com']) {
        assert.equal(check({ origin }), 403);
    }
    for (const CORS_ORIGINS of ['*', 'https://*.example.com', 'https://127.0.0.1', 'https://a.localhost', 'https://192.168.1.2']) {
        assert.throws(() => httpPolicy({ ...env, CORS_ORIGINS }));
    }
    for (const fields of [{ 'x-forwarded-host': 'foreign.example.com' }, { forwarded: 'host=other.example.com' },
        { 'x-forwarded-for': '192.0.2.1, 127.0.0.1' }, { host: 'api.example.com@other.example.com' }, { host: 'api.example.com:123' },
        { 'x-storefront-host': 'tenant.example.com' }, { 'x-shop-subdomain': 'foreign' }]) assert.equal(check(fields), 403);
    assert.throws(() => httpPolicy({ ...env, TRUSTED_PROXY_IPS: '*' }));
    assert.equal(httpPolicy({ NODE_ENV: 'test' }).trusted, false);
});

test('CSRF enforces a dedicated secret, session binding, expiry and production host-only attributes', t => {
    const env = { ...process.env, NODE_ENV: 'production', CSRF_SECRET: randomBytes(32).toString('hex') };
    const previous = process.env;
    process.env = env;
    t.after(() => { process.env = previous; });
    const req = { cookies: { token: 'first' } };
    const token = createCsrfToken(req);
    assert.ok(isValidCsrfToken(token, req));
    assert.equal(isValidCsrfToken(token, { cookies: { token: 'second' } }), false);
    assert.equal(isValidCsrfToken(token + '.other', req), false);
    let cookie;
    issueCsrfToken(req, {
        cookie: (name, value, options) => { cookie = { name, value, ...options }; },
        set() {}, status: () => ({ json() {} })
    });
    assert.equal(cookie.httpOnly && cookie.secure && cookie.partitioned, true);
    assert.equal(cookie.sameSite, 'none');
    assert.equal(cookie.domain, undefined);
    const now = Date.now();
    const clock = t.mock.method(Date, 'now', () => now + 7200001);
    assert.equal(isValidCsrfToken(token, req), false);
    clock.mock.restore();
    env.CSRF_SECRET = randomBytes(32).toString('hex');
    assert.equal(isValidCsrfToken(token, req), false);
    delete env.CSRF_SECRET;
    assert.throws(() => createCsrfToken(req));
});

test('proxy projects explicit paths, methods, selected headers and host-only cookies without forwarding caller authority', async () => {
    const { allowedPath, proxyTarget, projectHeaders, projectResponse } = await import('../../../ecommerce-storefront/src/lib/storefrontProxy.mjs');
    const host = 'merchant.example.com';
    const headers = new Headers({
        host, origin: 'https://' + host, 'x-storefront-host': 'other.example.com',
        'x-forwarded-for': '192.0.2.1', authorization: 'forbidden', 'x-csrf-token': 'sample',
        cookie: 'credential=blocked; token=allowed; csrfToken=csrf; unrelated=blocked'
    });
    const path = ['storefront', host, 'orders'];
    const request = { method: 'POST', headers, url: 'https://' + host + '/api/storefront/' + host + '/orders' };
    assert.equal(allowedPath('POST', path), true);
    assert.equal(allowedPath('PUT', ['auth', 'update-password']), true);
    for (const denied of [['admin', 'customers'], ['auth', 'step-up'], ['auth', 'staff-invitations', 'accept'],
        ['storefront', '..', 'orders'], ['storefront', 'a%2fb', 'orders'], ['storefront', 'a/b', 'orders']]) {
        assert.equal(allowedPath('POST', denied), false);
    }
    assert.deepEqual(Object.fromEntries(projectHeaders(headers)), { cookie: 'token=allowed; csrfToken=csrf', 'x-csrf-token': 'sample' });
    const upstream = new Headers({ 'access-control-allow-origin': '*', 'x-private': 'private' });
    for (const cookie of ['token=ok; HttpOnly', 'csrfToken=ok; HttpOnly', 'token=bad; Domain=example.com', 'other=bad']) {
        upstream.append('set-cookie', cookie);
    }
    const projected = projectResponse(upstream);
    assert.deepEqual(projected.getSetCookie(), ['token=ok; HttpOnly', 'csrfToken=ok; HttpOnly']);
    assert.equal(projected.get('access-control-allow-origin'), null);
    assert.equal(proxyTarget(request, path, 'https://api.example.com/api').hostname, host);
    headers.set('origin', 'https://foreign.example.com');
    assert.equal(proxyTarget(request, path, 'https://api.example.com/api'), null);
    headers.set('x-forwarded-host', 'different.example.com');
    assert.equal(proxyTarget(request, path, 'https://api.example.com/api'), null);
});

test('late restoration cannot replace a newer sign-in, logout or restoration', async () => {
    const { sessionSequence } = await import('../../../packages/http/browser.mjs');
    const state = sessionSequence();
    const stale = state.read();
    const signedIn = state.change();
    assert.equal(state.read(), null);
    assert.equal(state.current(stale), false);
    assert.equal(state.current(signedIn), true);
    state.finish(signedIn);
    const first = state.read();
    const second = state.read();
    assert.equal(state.current(first), false);
    state.invalidate();
    assert.equal(state.current(second), false);
});
