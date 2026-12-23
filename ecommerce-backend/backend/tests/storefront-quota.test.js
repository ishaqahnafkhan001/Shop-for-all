'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac, randomBytes } = require('node:crypto');
const { httpPolicy } = require('../middlewares/httpSecurity');
const { quotaIp, trafficLimit } = require('../middlewares/trafficLimit');

const proxy = import('../../../ecommerce-storefront/src/lib/storefrontProxy.mjs');
const host = 'merchant.example.com';
const path = '/api/public/orders?lang=bn';
const method = 'POST';
const upstream = 'https://api.example.com/api';
const env = {
    NODE_ENV: 'production', API_HOSTS: 'api.example.com',
    STOREFRONT_PROXY_SECRET: randomBytes(32).toString('hex'),
    SFA_STOREFRONT_EDGE_SECRET: randomBytes(32).toString('hex')
};
const policy = httpPolicy(env);
const egress = '192.0.2.12';
const client = '198.51.100.33';

function edge(ip = client, timestamp = String(Date.now())) {
    const signature = createHmac('sha256', env.SFA_STOREFRONT_EDGE_SECRET)
        .update(JSON.stringify(['sfa-edge-v1', host, timestamp, method, path, ip])).digest('hex');
    return { 'x-sfa-edge-ip': ip, 'x-sfa-edge-timestamp': timestamp, 'x-sfa-edge-signature': signature };
}

async function forward(fields, settings = env, url = path) {
    const { proxyTarget, proxySignature, projectHeaders } = await proxy;
    const request = new Request('https://' + host + url, { method,
        headers: { host, origin: 'https://' + host, 'x-forwarded-for': '203.0.113.50', ...fields } });
    const operation = proxyTarget(request, ['public', 'orders'], upstream);
    const signed = proxySignature(request, operation, settings);
    return signed && { ...Object.fromEntries(projectHeaders(request.headers)),
        'x-storefront-host': operation.hostname, ...signed };
}

function receive(headers, originalUrl = path) {
    const req = { ip: egress, secure: true, originalUrl, method, get: key => ({ host: 'api.example.com', ...headers })[key] };
    let accepted = false;
    policy.headers(req, { status: code => ({ json: () => assert.equal(code, 403) }) }, () => { accepted = true; });
    return accepted ? req : null;
}

test('EA-28 edge attribution is opt-in and requires independent, current, single-address proof', async () => {
    const disabled = { STOREFRONT_PROXY_SECRET: env.STOREFRONT_PROXY_SECRET };
    const legacy = await forward({}, disabled);
    assert.equal(quotaIp(receive(legacy)), egress);
    assert.equal(await forward(edge(), disabled), null);
    for (const secret of ['', 'short', env.STOREFRONT_PROXY_SECRET]) {
        await assert.rejects(forward(edge(), { ...env, SFA_STOREFRONT_EDGE_SECRET: secret }), /ingress configuration/);
    }
    for (const fields of [{}, { 'x-sfa-edge-ip': client }, { ...edge(), 'x-storefront-client-ip': client },
        { ...edge(), 'x-sfa-edge-ip': '203.0.113.1' }, { ...edge(), 'x-sfa-edge-signature': '0'.repeat(64) },
        edge('192.0.2.1,192.0.2.2'), edge('fe80::1%eth0'), edge('invalid'),
        edge(client, String(Date.now() - 61000)), edge(client, String(Date.now() + 90000))]) {
        assert.equal(await forward(fields), null);
    }
    assert.equal(await forward(edge(), env, path + '&changed=1'), null);
    assert.equal(receive({ ...legacy, 'x-storefront-client-ip': client }), null);
    assert.equal(receive({ 'x-storefront-client-ip': client }), null);
    assert.equal(receive(edge()), null);
});

test('EA-28 forwarding binds the verified address to host, target and method without copying ingress headers', async () => {
    const signed = await forward(edge());
    assert.deepEqual(Object.keys(signed).sort(), [
        'x-storefront-client-ip', 'x-storefront-host', 'x-storefront-signature', 'x-storefront-timestamp'
    ]);
    const admitted = receive(signed);
    assert.equal(admitted.storefrontHost, host);
    assert.equal(admitted.ip, egress);
    assert.equal(quotaIp(admitted), client);
    assert.equal(receive(signed, '/api/public/orders'), null);
    assert.equal(receive({ ...signed, 'x-storefront-host': 'other.example.com' }), null);
    assert.equal(receive({ ...signed, 'x-storefront-client-ip': '198.51.100.34' }), null);
    const { signedHost } = await proxy;
    const target = new URL(path, upstream);
    assert.equal(receive({ ...signed, ...signedHost(host, target, 'GET', env.STOREFRONT_PROXY_SECRET, client) }), null);
    assert.equal(receive({ ...signed, ...signedHost(host, target, method, env.STOREFRONT_PROXY_SECRET, 'invalid') }), null);
    delete signed['x-storefront-client-ip'];
    assert.equal(receive(signed), null);
});

test('EA-28 two shoppers on one storefront egress have separate limits, preserving IPv6 grouping and OTP identifiers', async t => {
    const previous = process.env;
    process.env = { ...previous, NODE_ENV: 'test' };
    t.after(() => { process.env = previous; });
    const limiter = trafficLimit('publicWriteLimiter', { windowMs: 60000, limit: 1, legacyHeaders: false });
    const { otpRateLimiter } = require('../middlewares/otpRateLimiter');
    async function charge(address, middleware = limiter, email) {
        const req = receive(await forward(edge(address)));
        req.body = { email };
        return new Promise((resolve, reject) => {
            const response = {
                setHeader() {}, getHeader() {},
                status(code) { this.statusCode = code; return this; },
                send() { resolve({ code: this.statusCode }); }
            };
            middleware(req, response, error => error ? reject(error) : resolve({ code: 200, key: req.rateLimit.key }));
        });
    }
    assert.equal((await charge(client)).code, 200);
    assert.equal((await charge('198.51.100.34')).code, 200);
    assert.equal((await charge(client)).code, 429);
    assert.equal((await charge('2001:db8:1::1')).code, 200);
    assert.equal((await charge('2001:db8:1::2')).code, 429);
    const first = await charge(client, otpRateLimiter, 'Buyer@Example.com');
    assert.equal(first.key, client + ':buyer@example.com');
    assert.notEqual((await charge(client, otpRateLimiter, 'other@example.com')).key, first.key);
    assert.notEqual((await charge('198.51.100.34', otpRateLimiter, 'buyer@example.com')).key, first.key);
});
