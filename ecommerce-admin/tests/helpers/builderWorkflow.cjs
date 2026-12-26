'use strict';

const assert = require('node:assert/strict');
const Draft = require('../../../ecommerce-backend/backend/models/StoreBuilderDraft');

const base = '/api/store-builder/admin';
const button = (page, name) => page.getByRole('button', { name, exact: true });
const waitFor = (page, method, path = base + '/draft') => page.waitForResponse(r =>
    r.request().method() === method && new URL(r.url()).pathname === path);
const action = async (page, name) => {
    await button(page, 'More Store Builder actions').click();
    await page.getByRole('menuitem', { name, exact: true }).click();
};
async function setup(t, fixture, ctx, browser) {
    const shop = ctx.data.shops.shopA;
    const owner = ctx.vendorAClient();
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
    await context.addCookies([{ name: 'token', value: owner.jar.token,
        domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    t.after(() => assert.deepEqual(errors, []));
    page.on('dialog', dialog => dialog.accept());
    await page.goto(fixture.origin + '/dashboard/store-builder');
    await button(page, 'More Store Builder actions').waitFor({ timeout: 60000 });
    const draft = () => Draft.findOne({ shop_id: shop._id }).lean();
    const api = ctx.baseUrl.replace('127.0.0.1', 'localhost') + base;
    return { page, draft, api, fixture };
}

module.exports = { action, base, button, setup, waitFor };
