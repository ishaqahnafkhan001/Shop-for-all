'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const mail = require('../../ecommerce-backend/backend/services/mail/mailService');

test('merchant invites, recipient enrolls on mobile and a grant edit invalidates the previous session', { timeout: 90000 }, async t => {
    const fixture = await browserFixture(t);
    const { origin } = fixture;
    const ctx = await createLaunchSafetyContext(fixture);
    const browser = await openBrowser(fixture, ctx);
    const email = 'staff-browser@launch.example.com';
    let url;
    t.mock.method(mail, 'sendMail', async message => {
        if (message.to === email) url = message.text.match(/http:\/\/localhost:\d+\/staff-invite#token=[\w-]+/)[0];
    });

    const issuer = await browser.newContext();
    await issuer.addCookies([{ name: 'token', value: ctx.vendorAClient().jar.token,
        domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
    const page = await issuer.newPage();
    await page.goto(origin + '/dashboard/staff');
    await page.getByLabel('Full name', { exact: true }).fill('Synthetic Recipient');
    await page.getByLabel('Email', { exact: true }).fill(email);
    assert.equal(await page.locator('input[type=password]').count(), 0);
    const issuance = page.waitForResponse(r => r.url().endsWith('/api/admin/users') && r.request().method() === 'POST');
    await page.getByRole('button', { name: 'Send invitation' }).click();
    assert.equal((await issuance).status(), 201);
    assert.equal(new URL(url).origin, origin);

    const recipient = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await recipient.goto(url);
    const password = 'SyntheticTest@123';
    await recipient.getByLabel('Choose a password').fill(password);
    assert.equal(recipient.url(), origin + '/staff-invite');
    assert.equal(await recipient.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
    await recipient.getByRole('button', { name: 'Accept invitation' }).click();
    await recipient.getByRole('heading', { name: 'Invitation accepted' }).waitFor();
    await recipient.getByRole('link', { name: 'Sign in' }).click();
    await recipient.getByLabel('Email Address').fill(email);
    await recipient.locator('input[type=password]').first().fill(password);
    await recipient.getByRole('button', { name: 'Sign In', exact: true }).click();
    await recipient.waitForURL(origin + '/dashboard**');
    const products = ctx.baseUrl.replace('127.0.0.1', 'localhost') + '/api/admin/products';
    const access = () => recipient.evaluate(async endpoint =>
        (await fetch(endpoint, { credentials: 'include' })).status, products);
    assert.equal(await access(), 200);

    await page.reload();
    const card = page.getByRole('group', { name: 'Staff member ' + email });
    await card.locator('summary').click();
    const edit = page.waitForResponse(r => r.url().endsWith('/permissions') && r.request().method() === 'PATCH');
    // The controlled field changes only once the permission write commits.
    const box = card.getByRole('checkbox', { name:'Products', exact:true });
    assert.equal(await box.isChecked(), true);
    await box.click();
    assert.equal((await edit).status(), 200);
    await card.getByRole('checkbox', { name:'Products', exact:true, checked:false }).waitFor();
    assert.equal(await box.isChecked(), false);
    assert.equal(await access(), 401);

    // The restricted account can use Overview. Neither login nor the denial
    // recovery link should route it straight back into Products.
    const limited = await (await browser.newContext()).newPage();
    const countReads = [];
    limited.on('request', request => {
        if (request.url().endsWith('/admin/notifications/unread-count')) countReads.push(request.method());
    });
    await limited.goto(origin + '/login');
    await limited.getByLabel('Email Address').fill(email);
    await limited.locator('input[type=password]').first().fill(password);
    await limited.getByRole('button', { name: 'Sign In', exact: true }).click();
    await limited.waitForURL(origin + '/dashboard');
    await limited.goto(origin + '/dashboard/products');
    await limited.getByRole('heading', { name: 'Access not available' }).waitFor();
    assert.equal(await limited.getByRole('button', { name: /^Notifications/ }).count(), 0);
    await limited.getByRole('link', { name: 'Back to dashboard' }).click();
    await limited.waitForURL(origin + '/dashboard');
    assert.deepEqual(countReads, []);

    // A previous merchant's valid API cookie cannot silently choose the workspace
    // when returning from the separate registration origin.
    await page.goto(origin + '/login?signup=created');
    await page.getByLabel('Email Address').waitFor();
    await page.getByText(/Sign in with your new merchant account/).waitFor();
});
