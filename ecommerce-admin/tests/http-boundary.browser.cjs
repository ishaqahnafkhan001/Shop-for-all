'use strict';

const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');

test('cross-origin browser cookies survive an open editor, concurrent CSRF rotation and a rejected foreign origin', { timeout: 150000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const { vendorA, customerA } = ctx.data.identities;
    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext();
    const page = await context.newPage();
    const endpoint = '/admin/customers/' + customerA.user._id + '/status';
    await page.goto(fixture.origin + '/login');
    await page.locator('#email').fill(vendorA.email);
    await page.locator('#password').fill(vendorA.password);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL(fixture.origin + '/dashboard');
    const submit = (status, revision, repeat) => page.evaluate(async ({ endpoint, status, revision, repeat }) => {
        const { default: api } = await import('/src/api/api.js');
        return Promise.all(Array.from({ length: repeat }, async () => {
            const response = await api.patch(endpoint, { status, expectedRevision: revision });
            return response.data.statusRevision;
        }));
    }, { endpoint, status, revision, repeat });
    assert.deepEqual(await submit('Suspended', 0, 1), [1]);
    const cookies = (await context.cookies()).filter(cookie => ['token', 'csrfToken'].includes(cookie.name));
    assert.equal(cookies.length, 2);
    for (const cookie of cookies) {
        assert.equal(cookie.httpOnly, true);
        assert.equal(cookie.sameSite, 'Lax');
        assert.equal(cookie.domain, 'localhost');
    }
    assert.equal(await page.evaluate(() => /(?:csrfToken|token)=/.test(document.cookie)), false);
    const seen = [];
    page.on('response', response => {
        if (response.url().endsWith(endpoint) && response.request().method() === 'PATCH') seen.push(response.status());
    });
    const prior = process.env.CSRF_SECRET;
    try {
        process.env.CSRF_SECRET = randomBytes(32).toString('hex');
        assert.deepEqual(await submit('Active', 1, 2), [2, 2]);
    } finally {
        process.env.CSRF_SECRET = prior;
    }
    assert.deepEqual(seen.sort(), [200, 200, 403, 403]);
    const AuditLog = require('../../ecommerce-backend/backend/models/AuditLog');
    assert.equal(await AuditLog.countDocuments({ action: 'customer.status_updated' }), 2);

    const foreign = await context.newPage();
    await foreign.route('http://foreign.localhost/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<main>Foreign</main>' }));
    await foreign.goto('http://foreign.localhost/');
    const api = ctx.baseUrl.replace('127.0.0.1', 'localhost');
    const denied = foreign.waitForEvent('requestfailed', request => request.url().endsWith('/api/auth/csrf-token'));
    const exposed = await foreign.evaluate(url => fetch(url, { credentials: 'include' }).then(() => true, () => false), api + '/api/auth/csrf-token');
    assert.equal(exposed, false);
    assert.ok((await denied).failure());
    const response = await ctx.client().get('/api/auth/csrf-token', { headers: { origin: 'http://foreign.localhost' } });
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
    await context.close();
});
