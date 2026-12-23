'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const express = require('express');
const { httpPolicy } = require('../middlewares/httpSecurity');
const { csrfProtection } = require('../middlewares/csrf');
const { createConfirmToken, createUnsubscribeToken } = require('../services/marketing/marketingPreferenceService');

const origin = 'https://api.example.com';
const env = { NODE_ENV: 'production', API_HOSTS: 'api.example.com,other.example.com',
    PUBLIC_API_URL: origin + '/api', CORS_ORIGINS: 'https://admin.example.com' };

test('signed forms accept a same-origin POST only on the configured API authority without widening CORS', () => {
    const policy = httpPolicy(env);
    const check = (value, path, host = 'api.example.com', method = 'POST') => {
        const req = { path, method, secure: true, get: k => ({ origin: value, host })[k] };
        let result = 403;
        policy.headers(req, { status: () => ({ json() {} }) }, () => { result = 200; });
        return result;
    };
    for (const path of ['/api/public/marketing/confirm', '/api/public/marketing/unsubscribe']) {
        assert.equal(check(origin, path), 200);
        assert.equal(check(origin, path, 'other.example.com'), 403);
        assert.equal(check(origin, path, 'api.example.com', 'PUT'), 403);
        for (const value of ['null', 'http://api.example.com', origin + '.other.com', 'https://other.example.com']) {
            assert.equal(check(value, path), 403);
        }
        assert.equal(check(origin, path + '/extra'), 403);
    }
    assert.equal(check(origin, '/api/admin/marketing'), 403);
    policy.cors.origin(origin, (err, allowed) => assert.equal(allowed, false));
});

test('marketing forms send only a body token, preserve origin without a URL referrer and validate purpose', async t => {
    const previous = process.env.MARKETING_UNSUBSCRIBE_SECRET;
    process.env.MARKETING_UNSUBSCRIBE_SECRET = randomBytes(32).toString('hex');
    t.after(() => {
        if (previous === undefined) delete process.env.MARKETING_UNSUBSCRIBE_SECRET;
        else process.env.MARKETING_UNSUBSCRIBE_SECRET = previous;
    });
    const app = express();
    app.use(csrfProtection);
    app.use('/api/public/marketing', require('../routes/marketingRoutes'));
    const server = app.listen(0, '127.0.0.1');
    await require('node:events').once(server, 'listening');
    t.after(() => server.close());
    const base = 'http://127.0.0.1:' + server.address().port;
    const shopId = 'a'.repeat(24);
    const confirm = createConfirmToken({ shopId, intentId: 'b'.repeat(24), email: 'fixture@example.com' });
    const unsubscribe = createUnsubscribeToken({ shopId, customerId: 'c'.repeat(24) });
    for (const [name, valid, wrong] of [['confirm', confirm, unsubscribe], ['unsubscribe', unsubscribe, confirm]]) {
        const path = '/api/public/marketing/' + name;
        const response = await fetch(base + path + '?token=' + valid);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('referrer-policy'), 'strict-origin');
        assert.equal(response.headers.get('cache-control'), 'no-store');
        const html = await response.text();
        assert.ok(html.includes('action="' + path + '"'));
        assert.ok(html.includes('type="hidden" name="token"'));
        const rejected = await fetch(base + path, { method: 'POST', body: new URLSearchParams({ token: wrong }) });
        assert.equal(rejected.status, 400);
        assert.equal(rejected.headers.get('referrer-policy'), 'no-referrer');
    }
});
