'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const express = require('express');
const cors = require('cors');
const { productCors, paths } = require('../middlewares/productCors');
const { httpPolicy } = require('../middlewares/httpSecurity');
const { validateApiConfiguration } = require('../services/identity/apiConfiguration');
const { releaseConfiguration } = require('../scripts/check-release-config.cjs');

test('offline production review catches wrong targets, shared cache, bad keys and missing recipients without values', t => {
    const prior = process.env;
    t.after(() => { process.env = prior; });
    const key = () => randomBytes(32).toString('hex');
    const ring = () => JSON.stringify({ active: 'one', keys: { one: key() } });
    const settings = {
        NODE_ENV: 'production', API_HOSTS: 'api.example.org', PUBLIC_API_URL: 'https://api.example.org/api',
        ADMIN_APP_URL: 'https://admin.example.org', PLATFORM_ROOT_DOMAIN: 'example.org',
        MONGO_URI: 'mongodb://database.example.org/commerce', REDIS_URL: 'rediss://cache.example.org',
        SFA_RATE_LIMIT_REDIS_URL: 'rediss://:' + key() + '@quota.example.org/0',
        SFA_PROOF_KEYS: ring(), SFA_SESSION_KEYS: ring(), SFA_CHECKOUT_KEYS: ring(), SFA_ASSET_KEYS: ring(),
        CSRF_SECRET: key(), STOREFRONT_PROXY_SECRET: key(), MARKETING_UNSUBSCRIBE_SECRET: key(),
        ADMIN_EMAIL_USER: 'mail@example.org', ADMIN_EMAIL_PASS: key(), SUPPORT_EMAIL: 'support@example.org',
        PLATFORM_OWNER_EMAIL: 'owner@example.org', SMS_API_BASE_URL: 'https://sms.example.org', SMS_API_KEY: key(),
        CLOUDINARY_CLOUD_NAME: 'fixture', CLOUDINARY_API_KEY: key(), CLOUDINARY_API_SECRET: key()
    };
    process.env = { ...settings };
    assert.deepEqual(releaseConfiguration().issues, []);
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

test('missing or malformed authentication, checkout or proxy settings prevent production startup without leaking values', t => {
    const prior = process.env;
    t.after(() => { process.env = prior; });
    const key = () => randomBytes(32).toString('hex');
    const ring = () => JSON.stringify({ active: 'one', keys: { one: key() } });
    const settings = {
        CSRF_SECRET: key(), STOREFRONT_PROXY_SECRET: key(),
        SFA_PROOF_KEYS: ring(), SFA_SESSION_KEYS: ring(), SFA_CHECKOUT_KEYS: ring()
    };
    process.env = { ...settings };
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
    async function allowed(route, source = origin) {
        const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/admin/' + route, {
            method: 'OPTIONS', headers: { origin: source, 'access-control-request-method': 'POST',
                'access-control-request-headers': 'x-product-actor,x-product-shop,x-product-submission,x-product-fingerprint' }
        });
        const headers = (response.headers.get('access-control-allow-headers') || '').toLowerCase();
        if (headers.includes('x-product-')) {
            assert.equal(response.headers.get('access-control-allow-origin'), origin);
            assert.equal(response.headers.get('access-control-allow-credentials'), 'true');
            assert.deepEqual(response.headers.get('access-control-allow-methods').split(/,\s*/), ['GET', 'POST']);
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
    assert.doesNotMatch(await allowed('users'), /x-product/);
});
