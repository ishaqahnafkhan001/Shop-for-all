'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { base, button, waitFor } = require('./helpers/builderWorkflow.cjs');
const { createLaunchSafetyContext, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Draft = require('../../ecommerce-backend/backend/models/StoreBuilderDraft');

test('phone assistant retains retries by page and target and follows the same slide after a move', { timeout: 150000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const owner = ctx.vendorAClient();
    const seed = await owner.unsafePatch(base, { expectedRevision: 0, theme: {
        hero: { bannerSlides: [{ id: 'spring', title: 'Spring collection' }, { id: 'winter', title: 'Winter collection' }] },
        customPages: [{ id: 'about', title: 'About us', slug: 'about', sections: [
            { id: 'team', type: 'TextBlock', title: 'Our team', settings: { text: 'About us' } }
        ] }]
    } });
    assert.equal(seed.status, 200);
    const shopId = ctx.data.shops.shopA._id;
    const live = () => Shop.findById(shopId).select('theme themeRevision').lean();
    const before = await live();
    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await context.addCookies([{ name: 'token', value: owner.jar.token, domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const ids = [];
    const release = Promise.withResolvers();
    const endpoint = base + '/design/ai-suggest';
    await page.route('**' + endpoint, async route => {
        ids.push(route.request().headers()['x-ai-request-id']);
        if (ids.length < 4) return route.fulfill({ status: 409, json: {
            success: false, code: 'AI_SETTLEMENT_PENDING', error: 'Retry the same operation.'
        } });
        await release.promise;
        return route.fulfill({ json: { success: true, data: { suggestion: {
            headline: 'Spring arrivals', description: 'Shop our latest collection.', button: 'Browse spring',
            explanation: 'Spring preview', palette: 'Royal Blue', layout: 'catalog'
        } } } });
    });
    await page.goto(fixture.origin + '/dashboard/store-builder');
    await button(page, 'More Store Builder actions').waitFor({ timeout: 60000 });
    page.setDefaultTimeout(15000);
    const dialog = page.getByRole('dialog', { name: 'AI design assistant' });
    const brief = dialog.getByLabel('AI brief (optional)');
    const target = dialog.getByRole('combobox', { name: /Edit suggestions for/ });
    const retry = button(dialog, 'Retry request');
    const open = async () => { await button(page, 'Assistant').tap(); await dialog.waitFor(); };
    const close = async () => { await button(dialog, 'Close assistant').tap(); await dialog.waitFor({ state: 'hidden' }); };
    const changePage = async label => {
        await button(page, 'Store').tap();
        const picker = page.getByRole('combobox', { name: 'Editing page' });
        await picker.selectOption({ label });
        await picker.waitFor({ state: 'hidden' });
    };
    const request = async text => {
        await brief.fill(text);
        await button(dialog, 'Generate with AI').tap();
        await retry.waitFor();
    };
    await open();
    await request('Spring only');
    await target.selectOption({ label: 'Main banner · Slide 2' });
    await request('Winter only');
    await target.selectOption({ label: 'Main banner · Slide 1' });
    await retry.waitFor();
    assert.equal(await brief.inputValue(), 'Spring only');
    await close();
    await changePage('About us');
    await open();
    assert.equal(await brief.inputValue(), '');
    await request('Our team');
    await close();
    await changePage('Homepage');
    await open();
    await retry.waitFor();
    assert.equal(await brief.inputValue(), 'Spring only');
    try {
        await Promise.all([page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith(endpoint)), retry.tap()]);
        await close();
        await button(page, 'Store').tap();
        await page.locator('#builder-workspace-structure').getByRole('button', { name: /^Main banner/ }).first().tap();
        const sheet = page.locator('#builder-workspace-edit');
        await sheet.getByRole('tab', { name: /^Slide 1/ }).tap();
        await button(sheet, 'More').tap();
        const [moved] = await Promise.all([waitFor(page, 'PUT'), button(sheet, 'Move slide down').tap()]);
        assert.equal(moved.status(), 200);
        await button(sheet, 'Done').tap();
    } finally { release.resolve(); }
    await open();
    await dialog.getByText('Current · Spring collection', { exact: true }).waitFor();
    assert.equal(await dialog.getByText('Main banner · Slide 2', { exact: true }).count(), 1);
    assert.equal(new Set(ids).size, 3);
    assert.ok(ids[0]);
    assert.equal(ids[3], ids[0]);
    await dialog.getByLabel('Suggested headline').fill('Spring specials');
    const [saved] = await Promise.all([waitFor(page, 'PUT'), button(dialog, 'Apply to draft').tap()]);
    assert.equal(saved.status(), 200);
    const draft = await Draft.findOne({ shop_id: shopId }).lean();
    assert.deepEqual(draft.theme.hero.bannerSlides.map(s => [s.id, s.title]),
        [['winter', 'Winter collection'], ['spring', 'Spring specials']]);
    await changePage('About us');
    await open();
    await retry.waitFor();
    assert.equal(await brief.inputValue(), 'Our team');
    assert.deepEqual(await live(), before);
    assert.deepEqual(errors, []);
    await context.close();
});
