'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const dns = require('node:dns').promises;
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');

test('a provisioned owner can save and verify a custom hostname with simulated DNS, but restricted staff cannot see it', { timeout: 150000 }, async t => {
    const target = 'routing.fixture.example';
    const domain = 'www.jewellery.example';
    const oldTarget = process.env.CUSTOM_DOMAIN_DNS_TARGET;
    process.env.CUSTOM_DOMAIN_DNS_TARGET = target;
    t.after(() => {
        if (oldTarget === undefined) delete process.env.CUSTOM_DOMAIN_DNS_TARGET;
        else process.env.CUSTOM_DOMAIN_DNS_TARGET = oldTarget;
    });
    let simulatedTxt = '';
    const txt = t.mock.method(dns, 'resolveTxt', async host =>
        host === '_scaleup.' + domain && simulatedTxt ? [[simulatedTxt]] : []);
    const cname = t.mock.method(dns, 'resolveCname', async host => host === domain ? [target] : []);
    t.mock.method(dns, 'resolve4', async () => []);

    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const browser = await openBrowser(fixture, ctx);
    const visit = async client => {
        const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
        await context.addCookies([{ name: 'token', value: client.jar.token,
            domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
        const page = await context.newPage();
        await page.goto(fixture.origin + '/dashboard/domain');
        return page;
    };
    const owner = await visit(ctx.vendorAClient());
    const field = owner.getByPlaceholder('www.example.com');
    await field.waitFor();
    await field.fill(domain);
    const save = owner.getByRole('button', { name: 'Save domain' });
    const saved = owner.waitForResponse(r => r.request().method() === 'PATCH' && r.url().endsWith('/store-builder/admin'));
    await save.click();
    assert.equal((await saved).status(), 200);
    await owner.reload();
    await field.waitFor();
    assert.equal(await field.inputValue(), domain);
    assert.equal(txt.mock.callCount(), 0);
    const screen = () => owner.locator('body').innerText();
    assert.ok((await screen()).includes('_scaleup.' + domain), 'show the exact TXT owner used by the resolver');
    assert.ok((await screen()).includes('DNS verification: Pending'));
    const read = async () => (await Shop.findById(ctx.data.shops.shopA._id).select('customDomain').lean()).customDomain;
    const pending = await read();
    assert.equal(pending.status, 'PendingVerification');
    assert.ok(pending.expectedTxtValue);
    simulatedTxt = pending.expectedTxtValue;
    const checked = owner.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/custom-domain/check'));
    await owner.getByRole('button', { name: 'Check verification' }).click();
    assert.equal((await checked).status(), 200);
    assert.ok(txt.mock.callCount() > 0);
    assert.ok(cname.mock.callCount() > 0);
    await owner.getByText('DNS verification: Complete', { exact: true }).waitFor();
    await owner.reload();
    await owner.getByText('DNS verification: Complete', { exact: true }).waitFor();
    assert.ok((await screen()).includes('HTTPS'));
    assert.equal((await screen()).includes('Browser access: Ready'), false);
    const connected = await read();
    assert.equal(connected.domain, domain);
    assert.equal(connected.status, 'Verified');
    assert.equal(connected.manuallyVerifiedRouting, false);
    await owner.setViewportSize({ width: 375, height: 820 });
    assert.ok(await owner.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await field.fill('new.' + domain);
    assert.equal((await screen()).includes(pending.expectedTxtValue), false);
    assert.equal((await screen()).includes('DNS verification: Complete'), false);
    assert.equal(await owner.getByRole('button', { name: 'Check verification' }).count(), 0);
    await field.fill(domain);
    await owner.getByText('DNS verification: Complete', { exact: true }).waitFor();
    const restricted = await visit(ctx.staffAClient());
    await restricted.getByText('Access not available', { exact: true }).waitFor();
    assert.equal(await restricted.getByPlaceholder('www.example.com').count(), 0);
    assert.equal((await restricted.locator('body').innerText()).includes(domain), false);
    assert.equal(await restricted.locator('a[href="/dashboard/domain"]').count(), 0);
});
