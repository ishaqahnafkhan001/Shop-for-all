const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { createLaunchSafetyContext } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');

test('a Super Admin creates an invitation and the recipient registers and signs in on mobile', { timeout: 90000 }, async t => {
    const origin = 'http://localhost:5188';
    process.env.CORS_ORIGINS = origin;
    const ctx = await createLaunchSafetyContext(t);
    const cwd = path.resolve(__dirname, '..');
    const vite = spawn(process.execPath, [path.join(cwd, 'node_modules/vite/bin/vite.js'), '--host', 'localhost', '--port', '5188', '--strictPort'], {
        cwd, windowsHide: true, stdio: 'ignore', env: { ...process.env, VITE_API_URL: ctx.baseUrl.replace('127.0.0.1', 'localhost') + '/api' }
    });
    t.after(() => vite.kill());
    const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    t.after(() => browser.close());
    for (let i = 0; i < 100; i++) {
        try { if ((await fetch(origin)).ok) break; } catch {}
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    const issuer = await browser.newContext();
    await issuer.addCookies([{ name: 'token', value: ctx.superAdminClient().jar.token, domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
    const page = await issuer.newPage();
    await page.goto(origin + '/super-admin/roles');
    const email = 'registration-browser@launch.example.com';
    await page.getByLabel('Recipient email').fill(email);
    await page.getByRole('button', { name: 'Create invitation link' }).click();
    const url = await page.getByLabel('Registration link for ' + email).inputValue();

    const recipient = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await recipient.goto(url);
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
