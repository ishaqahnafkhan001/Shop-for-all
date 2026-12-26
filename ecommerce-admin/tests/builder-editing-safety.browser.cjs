'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { base, button, waitFor } = require('./helpers/builderWorkflow.cjs');
const { createLaunchSafetyContext, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Draft = require('../../ecommerce-backend/backend/models/StoreBuilderDraft');

test('mobile brand uploads keep newer choices, link actions undo separately and banner images have named controls', { timeout: 150000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const shopId = ctx.data.shops.shopA._id;
    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await context.addCookies([{ name: 'token', value: ctx.vendorAClient().jar.token, domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
    await page.route('https://cdn.example.com/**', r => r.fulfill({ contentType: 'image/png', body: png }));
    await page.goto(fixture.origin + '/dashboard/store-builder');
    await button(page, 'More Store Builder actions').waitFor({ timeout: 60000 });
    page.setDefaultTimeout(12000);
    const sheet = page.locator('#builder-workspace-edit');
    const open = async label => {
        await button(page, 'Store').tap();
        await page.locator('#builder-workspace-structure').getByRole('button', { name: new RegExp('^' + label) }).first().tap();
        await sheet.waitFor();
    };
    const draft = async () => (await Draft.findOne({ shop_id: shopId }).lean()).theme;
    await open('Brand');
    for (const [field, label] of [['logoUrl', 'Upload storefront logo'], ['faviconUrl', 'Upload browser icon'],
        ['checkoutBranding.logoUrl', 'Upload checkout logo']]) {
        if (field.includes('.')) {
            await button(sheet, 'Done').tap();
            await open('Checkout');
        }
        const input = sheet.locator('[data-field-path="' + field + '"]');
        const started = Promise.withResolvers();
        const release = Promise.withResolvers();
        const chosen = 'https://cdn.example.com/' + field + '-choice.png';
        await page.route('**' + base + '/logo', async route => {
            started.resolve();
            await release.promise;
            await route.fulfill({ json: { success: true, data: { url: 'https://cdn.example.com/older.png' } } });
        }, { times: 1 });
        const file = sheet.getByLabel(label, { exact: true });
        try {
            await file.setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png });
            await started.promise;
            const [response] = await Promise.all([waitFor(page, 'PUT'), input.fill(chosen)]);
            assert.equal(response.status(), 200);
        } finally { release.resolve(); }
        await file.waitFor({ state: 'attached' });
        assert.equal(await input.inputValue(), chosen);
        assert.equal(field.split('.').reduce((row, key) => row[key], await draft()), chosen);
    }
    await button(sheet, 'Done').tap();
    await open('Header');
    const add = button(sheet, 'Add link');
    const names = sheet.locator('input[data-field-path^="navigation."][data-field-path$=".label"]');
    await add.waitFor();
    const count = await names.count();
    await add.tap();
    await add.tap();
    await names.nth(count + 1).waitFor();
    await button(page, 'Undo last change').tap();
    await names.nth(count + 1).waitFor({ state: 'detached' });
    assert.equal(await names.count(), count + 1);
    await button(page, 'Undo last change').tap();
    await names.nth(count).waitFor({ state: 'detached' });
    assert.equal(await names.count(), count);
    await button(sheet, 'Done').tap();
    await button(page, 'Add').tap();
    await sheet.getByRole('button', { name: /^Image Banner/i }).first().tap();
    const paste = sheet.locator('[data-field-path$=".settings.mobileImages"]');
    for (const name of ['one', 'two']) {
        await paste.fill('https://cdn.example.com/' + name + '.png');
        await paste.blur();
    }
    const groups = sheet.locator('[data-banner-card]');
    await groups.nth(1).waitFor();
    for (const name of ['Move mobile image 1 up', 'Move mobile image 1 down', 'Delete mobile image 1']) {
        const box = await button(sheet, name).boundingBox();
        assert.ok(box.height >= 44 && box.width >= 44);
    }
    await button(sheet, 'Move mobile image 1 down').tap();
    await groups.first().locator('img[src$="two.png"]').waitFor();
    await button(sheet, 'Delete mobile image 1').tap();
    await groups.nth(1).waitFor({ state: 'detached' });
    await button(page, 'Undo last change').tap();
    await groups.nth(1).waitFor();
    assert.match(await groups.first().locator('img').getAttribute('src'), /two\.png$/);
    assert.deepEqual(errors, []);
    assert.equal((await Shop.findById(shopId)).themeRevision, 0);
    await context.close();
});

