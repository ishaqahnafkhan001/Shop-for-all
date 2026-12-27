'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { get } = require('node:http');
const express = require('express');
const cors = require('cors');
const { productCors, paths } = require('../middlewares/productCors');
const { httpPolicy } = require('../middlewares/httpSecurity');
const { validateApiConfiguration } = require('../services/identity/apiConfiguration');
const { releaseConfiguration } = require('../scripts/check-release-config.cjs');

const apiSettings = {
    API_HOSTS: 'api.example.org', PUBLIC_API_URL: 'https://api.example.org/api',
    ADMIN_APP_URL: 'https://admin.example.org', PLATFORM_ROOT_DOMAIN: 'example.org',
    TRUSTED_PROXY_IPS: '192.0.2.9'
};

const key = () => randomBytes(32).toString('hex');
const ring = () => JSON.stringify({ active: 'one', keys: { one: key() } });
function releaseSettings() {
    return {
        NODE_ENV: 'production', ...apiSettings,
        MONGO_URI: 'mongodb://database.example.org/commerce', REDIS_URL: 'rediss://cache.example.org',
        SFA_RATE_LIMIT_REDIS_URL: 'rediss://:' + key() + '@quota.example.org/0',
        SFA_PROOF_KEYS: ring(), SFA_SESSION_KEYS: ring(), SFA_CHECKOUT_KEYS: ring(), SFA_ASSET_KEYS: ring(),
        CSRF_SECRET: key(), STOREFRONT_PROXY_SECRET: key(), MARKETING_UNSUBSCRIBE_SECRET: key(),
        ADMIN_EMAIL_USER: 'mail@example.org', ADMIN_EMAIL_PASS: key(), SUPPORT_EMAIL: 'support@example.org',
        PLATFORM_OWNER_EMAIL: 'owner@example.org', SMS_API_BASE_URL: 'https://sms.example.org', SMS_API_KEY: key(),
        CLOUDINARY_CLOUD_NAME: 'fixture', CLOUDINARY_API_KEY: key(), CLOUDINARY_API_SECRET: key()
    };
}

test('offline production review catches wrong targets, shared cache, bad keys and missing recipients without values', t => {
    const prior = process.env;
    t.after(() => { process.env = prior; });
    const settings = releaseSettings();
    process.env = { ...settings };
    assert.deepEqual(releaseConfiguration().issues, []);
    assert.doesNotThrow(validateApiConfiguration);
    assert.ok(releaseConfiguration().warnings.some(x => x.includes('COD_EVIDENCE_KEYS')));
    const marker = key();
    for (const [name, value] of Object.entries({
        NODE_ENV: 'development', MONGO_URI: 'mongodb://database.example.org/', API_HOSTS: 'wrong.example.org',
        SFA_ISOLATED_DEV: '1', SFA_ASSET_KEYS: marker, SFA_CHECKOUT_KEYS: marker, ADMIN_APP_URL: 'http://localhost',
        REDIS_URL: 'rediss://cache:' + marker + '@quota.example.org/3', SUPER_ADMIN_EMAIL: marker,
        EMAIL_PROVIDER: marker, COD_FINANCE_GRANTS: marker, TRUSTED_PROXY_IPS: '0.0.0.0'
    })) {
        process.env = { ...settings, [name]: value };
        const result = releaseConfiguration();
        assert.ok(result.issues.length, name);
        assert.ok(!JSON.stringify(result).includes(marker));
    }
});

test('offline review and API startup enforce the same production destinations and explicit trusted proxies', t => {
    const prior = process.env;
    t.after(() => { process.env = prior; });
    const settings = releaseSettings();
    const marker = key();
    for (const [name, values] of Object.entries({
        TRUSTED_PROXY_IPS: [undefined, '', ' , ', '::', '0.0.0.0', '*', '192.0.2.9,invalid'],
        API_HOSTS: [undefined, ' ', 'other.example.org'],
        ADMIN_APP_URL: [undefined, 'https://admin.example.org,', 'https://admin.example.org,https://other.example.org',
            'https://admin.example.org/login'],
        PLATFORM_ROOT_DOMAIN: [undefined, 'example.x', 'example.internal', 'example.org,other.org', 'a'.repeat(64) + '.org'],
        PUBLIC_API_URL: [undefined, 'https://api.example.org:444/api', 'http://api.example.org/api',
            'https://other.example.org/api', 'https://api.example.org/shop', 'https://api.example.org/api?test=' + marker,
            'https://' + marker + '@api.example.org/api']
    })) {
        for (const value of values) {
            process.env = { ...settings, [name]: value };
            if (value === undefined) delete process.env[name];
            const issues = releaseConfiguration().issues;
            assert.ok(issues.some(issue => issue.includes(name)), name);
            assert.ok(!JSON.stringify(issues).includes(marker));
            assert.throws(validateApiConfiguration, err => err.message.includes(name) && !err.message.includes(marker));
        }
    }
    process.env = { ...settings, API_HOSTS: 'other.example.org, api.example.org',
        TRUSTED_PROXY_IPS: '192.0.2.9, 2001:db8::9', PUBLIC_API_URL: 'https://api.example.org:443/api/' };
    assert.doesNotThrow(validateApiConfiguration);
    assert.deepEqual(releaseConfiguration().issues, []);
});

test('missing or malformed authentication, checkout or proxy settings prevent production startup without leaking values', t => {
    const prior = process.env;
    t.after(() => { process.env = prior; });
    const settings = {
        CSRF_SECRET: key(), STOREFRONT_PROXY_SECRET: key(),
        SFA_PROOF_KEYS: ring(), SFA_SESSION_KEYS: ring(), SFA_CHECKOUT_KEYS: ring()
    };
    process.env = { ...settings, ...apiSettings, NODE_ENV: 'production' };
    validateApiConfiguration();
    for (const name of Object.keys(settings)) {
        delete process.env[name];
        assert.throws(validateApiConfiguration, new RegExp(name));
        process.env[name] = 'bad-input';
        assert.throws(validateApiConfiguration, err => err.message.includes(name) && !err.message.includes('bad-input'));
        process.env[name] = settings[name];
    }
    process.env.SFA_CHECKOUT_LEGACY_READ_KEY = 'invalid';
    assert.throws(validateApiConfiguration, /historical read key/);
});

test('the production HTTP boundary accepts a health probe only with the configured host and trusted TLS forwarding', async t => {
    const policy = httpPolicy({ ...apiSettings, NODE_ENV: 'production', TRUSTED_PROXY_IPS: '127.0.0.1' });
    const app = express();
    app.set('trust proxy', policy.trusted);
    app.use(policy.headers);
    app.get('/api/health', (_req, res) => res.sendStatus(200));
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => server.close());
    const probe = headers => new Promise((resolve, reject) => {
        get({ host: '127.0.0.1', port: server.address().port, path: '/api/health', headers, agent: false }, res => {
            res.resume();
            resolve(res.statusCode);
        }).on('error', reject);
    });
    const forwarded = { host: apiSettings.API_HOSTS, 'x-forwarded-proto': 'https' };
    assert.equal(await probe(forwarded), 200);
    assert.equal(await probe({ host: apiSettings.API_HOSTS }), 403);
    assert.equal(await probe({ ...forwarded, host: 'other.example.org' }), 403);
    app.set('trust proxy', ['192.0.2.9']);
    assert.equal(await probe(forwarded), 403);
});

test('only the designated admin and product endpoints receive the product submission preflight headers', async t => {
    const origin = 'https://admin.example.org';
    const env = { NODE_ENV: 'production', ADMIN_APP_URL: origin, CORS_ORIGINS: 'https://other.example.org',
        API_HOSTS: 'api.example.org' };
    const policy = httpPolicy(env);
    const app = express();
    app.options(paths, productCors(policy.cors, env));
    app.use(cors(policy.cors));
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => server.close());
    async function allowed(route, source = origin, method = 'POST') {
        const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/admin/' + route, {
            method: 'OPTIONS', headers: { origin: source, 'access-control-request-method': method,
                'access-control-request-headers': method === 'PATCH'
                    ? 'x-product-actor,x-product-shop,x-csrf-token'
                    : 'x-product-actor,x-product-shop,x-product-submission,x-product-fingerprint' }
        });
        const headers = (response.headers.get('access-control-allow-headers') || '').toLowerCase();
        if (headers.includes('x-product-')) {
            assert.equal(response.headers.get('access-control-allow-origin'), origin);
            assert.equal(response.headers.get('access-control-allow-credentials'), 'true');
            assert.deepEqual(response.headers.get('access-control-allow-methods').split(/,\s*/),
                method === 'PATCH' ? ['PATCH'] : ['GET', 'POST']);
        }
        return headers;
    }
    for (const route of ['products', 'product-submissions/id', 'product-drafts/id/photos', 'product-drafts/id/photos/key']) {
        const headers = await allowed(route);
        for (const name of ['actor', 'shop', 'submission', 'fingerprint']) assert.ok(headers.includes('x-product-' + name));
        assert.ok(headers.includes('x-csrf-token'));
        assert.doesNotMatch(await allowed(route, env.CORS_ORIGINS), /x-product/);
        assert.doesNotMatch(await allowed(route, 'https://foreign.example.org'), /x-product/);
    }
    const edit = 'products/65a21e138a32c8b78f468b12';
    const headers = await allowed(edit, origin, 'PATCH');
    for (const name of ['x-product-actor', 'x-product-shop', 'x-csrf-token']) assert.ok(headers.includes(name));
    assert.doesNotMatch(headers, /x-product-(?:submission|fingerprint)/);
    assert.doesNotMatch(await allowed(edit, env.CORS_ORIGINS, 'PATCH'), /x-product/);
    assert.doesNotMatch(await allowed(edit, origin, 'DELETE'), /x-product/);
    assert.doesNotMatch(await allowed('products/bulk', origin, 'PATCH'), /x-product/);
    assert.doesNotMatch(await allowed('users'), /x-product/);
});
