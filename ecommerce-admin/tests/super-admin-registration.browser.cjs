const test = require('node:test');
const assert = require('node:assert/strict');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');

test('a Super Admin creates an invitation and the recipient registers and signs in on mobile', { timeout: 90000 }, async t => {
    const fixture = await browserFixture(t);
    const { origin } = fixture;
    const ctx = await createLaunchSafetyContext(fixture);
    const browser = await openBrowser(fixture, ctx);
    const issuer = await browser.newContext();
    const primary = ctx.superAdminClient();
    assert.equal((await primary.unsafePost('/api/auth/step-up', {
        password: ctx.data.identities.superAdmin.password
    })).status, 200);
    await issuer.addCookies([{ name: 'token', value: primary.jar.token, domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
    const page = await issuer.newPage();
    await page.goto(origin + '/super-admin/roles');
    const email = 'registration-browser@launch.example.com';
    await page.getByLabel('Recipient email').fill(email);
    await page.getByRole('button', { name: 'Create invitation link' }).click();
    await page.getByText('Stay signed in until registration is complete.').waitFor();
    const first = await page.getByLabel('Registration link for ' + email).inputValue();
    const signedIn = await issuer.newPage();
    await signedIn.goto(first);
    await signedIn.getByText('Open the invitation in a private window').waitFor();
    assert.equal(await signedIn.getByRole('button', { name: /sign out/i }).count(), 0);
    assert.equal(await signedIn.getByRole('link', { name: 'Back to Roles & Permissions' }).getAttribute('href'), '/super-admin/roles');

    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.getByLabel('Recipient email').fill(email);
    await page.getByRole('button', { name: 'Create invitation link' }).click();
    const url = await page.getByLabel('Registration link for ' + email).inputValue();

    const recipient = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await recipient.goto(first);
    await recipient.getByRole('button', { name: 'Verify invitation' }).click();
    await recipient.getByRole('alert').filter({ hasText: 'new link' }).waitFor();
    assert.equal(await recipient.locator('#invite').inputValue(), '');
    assert.equal(new URL(recipient.url()).hash, '');
    assert.equal(await recipient.locator('#new-password').count(), 0);
    await recipient.getByLabel('Invitation link or code').fill(url);
    await recipient.getByRole('button', { name: 'Verify invitation' }).click();
    await recipient.getByLabel('Full name').fill('Browser Admin');
    await recipient.locator('#new-password').fill('Browser test password 646');
    await recipient.getByLabel('Confirm password').fill('Browser test password 646');
    assert.equal(await recipient.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
    await recipient.getByRole('button', { name: 'Create Super Admin account' }).click();
    await recipient.getByRole('heading', { name: 'Your account is ready' }).waitFor();
    await recipient.getByRole('link', { name: 'Sign in to Scaleup' }).click();
    await recipient.getByLabel('Email Address').fill(email);
    await recipient.locator('#password').fill('Browser test password 646');
    await recipient.getByRole('button', { name: 'Sign In', exact: true }).click();
    await recipient.waitForURL(origin + '/super-admin');
});
