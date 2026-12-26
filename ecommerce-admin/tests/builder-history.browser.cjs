'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Draft = require('../../ecommerce-backend/backend/models/StoreBuilderDraft');
const Revision = require('../../ecommerce-backend/backend/models/StoreBuilderRevision');
const base = '/api/store-builder/admin';
const request = (page, method, suffix = '') => page.waitForResponse(r =>
    r.request().method() === method && new URL(r.url()).pathname === base + suffix);
const action = async (page, name) => {
    await page.getByRole('button', { name: 'More Store Builder actions' }).click();
    await page.getByRole('menuitem', { name }).click();
};
const submit = async page => {
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    const [response] = await Promise.all([request(page, 'PATCH'),
        page.getByRole('button', { name: 'Publish to live store' }).click()]);
    return response;
};
const heading = page => page.getByRole('combobox', { name: /^Heading font/ });
const open = async (context, origin) => {
    const page = await context.newPage();
    page.on('dialog', dialog => dialog.accept());
    await page.goto(origin + '/dashboard/store-builder');
    await page.getByRole('button', { name: 'More Store Builder actions' }).waitFor();
    return page;
};
const setup = async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const { shopA, shopB } = ctx.data.shops;
    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.addCookies([{ name: 'token', value: ctx.vendorAClient().jar.token,
        domain: 'localhost', path: '/', httpOnly: true, sameSite: 'Lax' }]);
    return { context, fixture, ctx, shopA, shopB };
};

test('EA-17 FE-09 FE-27 FE-28 FE-29 visual reset, immediate history, two editors and interrupted publication', { timeout: 240000 }, async t => {
    const { context, fixture, ctx, shopA, shopB } = await setup(t);
    const a = ctx.vendorAClient();
    const initial = await a.unsafePatch(base, { theme: { hero: { title: 'Merchant story' },
        typography: { headingFont: 'Arial' } }, storewideDiscount: 12, expectedRevision: 0 });
    assert.equal(initial.status, 200);
    const seo = await a.unsafePost(base + '/seo/publish', { expectedRevision: 1,
        seo: { title: 'Store page title', googleSiteVerification: 'uniqueVerification' }, searchAliases: ['Launch Shoppe A'] });
    assert.equal(seo.status, 200, seo.body.error);
    const live = id => Shop.findById(id).select('theme themeRevision searchAliases storewideDiscount').lean();
    const owner = { shop_id: shopA._id };
    const before = await live(shopA._id), other = await live(shopB._id);
    const page = await open(context, fixture.origin);
    const [saved] = await Promise.all([request(page, 'PUT', '/draft'), action(page, 'Reset styling')]);
    assert.equal(saved.status(), 200);
    const draft = await Draft.findOne(owner).lean();
    assert.deepEqual(await live(shopA._id), before);
    assert.equal(draft.theme.hero.title, 'Merchant story');
    assert.equal(draft.theme.typography.headingFont, 'Inter');
    const published = await submit(page);
    assert.equal(published.status(), 200);
    const after = await live(shopA._id);
    assert.equal(after.themeRevision, 3);
    await action(page, 'Version history');
    const row = revision => page.getByRole('listitem').filter({ hasText: 'Revision ' + revision }).filter({
        has: page.getByRole('button', { name: 'Preview', exact: true })
    });
    const label = await row(2).innerText();
    const [preview] = await Promise.all([page.waitForResponse(r => r.request().method() === 'GET' &&
        new URL(r.url()).pathname.startsWith(base + '/revisions/')), row(3).getByRole('button', { name: 'Preview' }).click()]);
    assert.deepEqual({ seo: draft.theme.seo.googleSiteVerification, discount: draft.storewideDiscount,
        scope: /SEO/.test(label), preview: preview.status() },
    { seo: 'uniqueVerification', discount: 12, scope: true, preview: 200 });
    assert.equal(after.theme.seo.title, 'Store page title');
    assert.deepEqual(after.searchAliases, ['Launch Shoppe A']);
    const newest = await Revision.findOne({ ...owner, revision: 3 }).lean();
    assert.equal(new URL(preview.url()).pathname, base + '/revisions/' + newest._id);
    await page.setViewportSize({ width: 800, height: 1024 });
    await action(page, 'Version history');
    const [restored] = await Promise.all([request(page, 'POST', '/revisions/' + newest._id + '/restore'),
        row(3).getByRole('button', { name: 'Restore' }).click()]);
    assert.equal(restored.status(), 200);
    const fourth = await live(shopA._id);
    assert.equal(fourth.themeRevision, 4);
    assert.deepEqual(fourth.theme.seo, after.theme.seo);
    assert.equal(fourth.storewideDiscount, 12);
    assert.deepEqual(await live(shopB._id), other);
    await page.close();

    // Both tabs begin without a draft, then one autosaves first.
    const left = await open(context, fixture.origin);
    const right = await open(context, fixture.origin);
    for (const page of [left, right]) {
        await page.getByRole('button', { name: /^Fonts & text/ }).click();
        assert.equal(await heading(page).inputValue(), 'Inter');
    }
    const [newDraft] = await Promise.all([request(right, 'PUT', '/draft'), heading(right).selectOption({ label: 'Arial' })]);
    assert.equal(newDraft.status(), 200);
    const original = await Draft.findOne(owner).lean();
    const [stale] = await Promise.all([request(left, 'PUT', '/draft'), heading(left).selectOption({ label: 'Arial' })]);
    assert.equal(stale.status(), 409);
    await left.getByRole('button', { name: 'Close settings panel' }).click();
    const conflict = await submit(left);
    assert.equal(conflict.status(), 409);
    assert.equal((await conflict.json()).code, 'DRAFT_CONFLICT');
    assert.deepEqual(await Draft.findOne(owner).lean(), original);
    assert.equal(await Revision.countDocuments(owner), 4);
    await right.getByRole('button', { name: 'Close settings panel' }).click();
    // Simulate the loss of the server acknowledgement after commit.
    const api = ctx.baseUrl.replace('127.0.0.1', 'localhost') + base;
    await right.route(api, async route => {
        if (route.request().method() !== 'PATCH') return route.fallback();
        const reply = await route.fetch({ maxRedirects: 0 });
        assert.equal(reply.status(), 200);
        await route.abort('failed');
    });
    await right.getByRole('button', { name: 'Publish', exact: true }).click();
    await right.getByRole('button', { name: 'Publish to live store' }).click();
    await right.getByText(/Publication status is uncertain/).waitFor();
    await right.unroute(api);
    await right.reload();
    await right.getByText(/Revision 5 · Published/).waitFor();
    assert.equal(await Draft.countDocuments(owner), 0);
    assert.equal(await Revision.countDocuments(owner), 5);
    assert.equal((await live(shopA._id)).theme.typography.headingFont, 'Arial');

    // A public policy change invalidates this editor across a focus change.
    assert.equal((await a.unsafePatch('/api/admin/basic-store-settings', {
        expectedShopId: shopA._id, themeRevision: 5, policies: { privacy: 'Current policy' }
    })).status, 200);
    await right.evaluate(() => window.dispatchEvent(new Event('focus')));
    await right.getByText(/Revision 6 · Published/).waitFor();
    await right.setViewportSize({ width: 390, height: 844 });
    await action(right, 'Version history');
    await right.getByText('Revision 5', { exact: true }).waitFor();
    assert.equal((await live(shopA._id)).theme.policies.privacy, 'Current policy');
    assert.deepEqual(await live(shopB._id), other);
});
