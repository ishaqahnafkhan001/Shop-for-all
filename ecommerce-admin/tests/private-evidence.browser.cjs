'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const sharp = require('../../ecommerce-backend/backend/node_modules/sharp');

test('support evidence uses authenticated no-store bytes, never a navigation or redirect', { timeout: 120000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const owner = ctx.vendorAClient();
    const body = new FormData();
    body.append('subject', 'Private delivery fixture');
    body.append('description', 'Synthetic owner attachment in the fixture.');
    const png = await sharp({ create: { width: 9, height: 9, channels: 3, background: '#442233' } }).png().toBuffer();
    body.append('attachments', new Blob([png], { type: 'image/png' }), 'fixture.png');
    const created = await owner.unsafePost('/api/admin/support/tickets', body);
    assert.equal(created.status, 201);

    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ acceptDownloads: true, viewport: { width: 1440, height: 1000 } });
    await context.addCookies([{
        name: 'token', value: owner.jar.token, domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax'
    }]);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    let exposed = false;
    let requests = 0;
    let redirected = false;
    const grant = /private-assets\/[\w-]+\.[a-f0-9]{24}\./;
    page.on('console', message => { if (grant.test(message.text())) exposed = true; });
    page.on('request', request => {
        if (request.url().includes('/fixture-redirect')) redirected = true;
        if (!grant.test(request.url())) return;
        requests++;
        if (request.isNavigationRequest() || request.headers().referer) exposed = true;
    });

    await page.goto(fixture.origin + '/dashboard/support');
    await page.getByText('Private delivery fixture', { exact: true }).first().click();
    const button = page.getByRole('button', { name: 'Download attachment 1' });
    await button.waitFor();
    assert.ok(!grant.test(await page.content()));
    const response = page.waitForResponse(row => grant.test(row.url()));
    const downloaded = page.waitForEvent('download');
    await button.click();
    const bytes = await response;
    assert.equal(bytes.status(), 200);
    assert.match(bytes.headers()['cache-control'], /no-store/);
    const file = await downloaded;
    assert.equal(file.suggestedFilename(), 'evidence.png');
    assert.ok((await readFile(await file.path())).equals(png));
    assert.equal(context.pages().length, 1);
    assert.equal(requests, 1);
    assert.ok(!exposed);

    await page.route('**/api/auth/private-assets/*', route => route.fulfill({
        status: 302, headers: { location: fixture.origin + '/fixture-redirect', 'access-control-allow-origin': fixture.origin,
            'access-control-allow-credentials': 'true' }
    }));
    await button.click();
    await page.getByText('Evidence unavailable. Refresh the record and try again.').first().waitFor();
    assert.equal(requests, 2);
    assert.ok(!redirected && !exposed);
});
