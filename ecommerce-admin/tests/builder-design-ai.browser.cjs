'use strict';

process.env.OPENAI_API_KEY = 'synthetic-test-key';
process.env.OPENAI_MODEL = 'gpt-synthetic-test';
process.env.AI_ACCOUNTING_VERSION = '2';
process.env.AI_SPENDING_POLICY = JSON.stringify({
    approved: true, model: 'gpt-synthetic-test', tenantMicros: 400, platformMicros: 500,
    tenantConcurrency: 8, platformConcurrency: 8, draftMicros: 3, repairMicros: 3, researchMicros: 5
});
const test = require('node:test');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { base, button, setup, waitFor } = require('./helpers/builderWorkflow.cjs');
const backend = createRequire(require.resolve('../../ecommerce-backend/backend/package.json'));
const { Responses } = backend('openai/resources/responses/responses');

test('assistant reviews AI and local suggestions separately and applies only checked changes to one undoable draft', { timeout: 180000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const original = { id: 'spring', title: 'Original heading', subtitle: 'Original description', primaryCtaLink: '/policies', primaryCtaText: 'View policies' };
    const seed = await ctx.vendorAClient().unsafePatch(base, { theme: { hero: { bannerSlides: [original] } }, expectedRevision: 0 });
    assert.equal(seed.status, 200);
    let calls = 0;
    t.mock.method(Responses.prototype, 'create', async () => {
        calls++;
        return { status: 'completed', output_text: JSON.stringify({
            headline: 'Discover your new favorites', description: 'Explore our catalog.', button: 'Shop now',
            explanation: 'A compact grid makes browsing easier.', layout: 'catalog', palette: 'Royal Blue'
        }) };
    });
    const browser = await openBrowser(fixture, ctx);
    const { page, draft, api } = await setup(t, fixture, ctx, browser);
    const dialog = page.getByRole('dialog', { name: 'AI design assistant' });
    const open = () => button(page, 'AI assistant').click();
    const live = () => Shop.findById(ctx.data.shops.shopA._id).select('theme themeRevision').lean();
    const before = await live();
    await open();
    // Typical first run on an installation without AI credentials. The local
    // template remains available without charging or making a second request.
    await page.route(api + '/design/ai-suggest', route => route.fulfill({
        status: 503, json: { success: false, code: 'AI_NOT_CONFIGURED' }
    }), { times: 1 });
    await button(dialog, 'Generate with AI').click();
    await dialog.getByRole('alert').filter({ hasText: /temporarily unavailable/ }).waitFor();
    await page.setViewportSize({ width: 320, height: 740 });
    await button(dialog, 'Use built-in template').click();
    await dialog.getByText('Built-in template · No AI used').waitFor();
    assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.setViewportSize({ width: 1440, height: 960 });
    assert.equal(calls, 0);
    assert.equal(await draft(), null);
    await open();
    await dialog.getByLabel('AI brief (optional)').fill('Highlight products for everyday use.');
    // The server settled once but the caller received two recovery messages.
    // Retry must replay that operation rather than charging a second credit.
    const ids = [];
    await page.route(api + '/design/ai-suggest', async route => {
        ids.push(route.request().headers()['x-ai-request-id']);
        if (ids.length === 1) await route.fetch();
        if (ids.length > 2) return route.fallback();
        const code = ids.length === 1 ? 'AI_SETTLEMENT_PENDING' : 'AI_RESULT_NOT_ACCEPTED';
        await route.fulfill({ status: 409, json: { success: false, code, error: 'Retry the same operation.' } });
    });
    for (const name of ['Generate with AI', 'Retry request']) {
        const [pending] = await Promise.all([waitFor(page, 'POST', base + '/design/ai-suggest'), button(dialog, name).click()]);
        assert.equal(pending.status(), 409);
        await button(dialog, 'Retry request').waitFor();
        assert.equal(await button(dialog, 'Generate with AI').count(), 0);
        await button(dialog, 'Close assistant').click();
        await dialog.waitFor({ state: 'hidden' });
        await open();
        await button(dialog, 'Retry request').waitFor();
        assert.equal(await dialog.getByLabel('AI brief (optional)').inputValue(), 'Highlight products for everyday use.');
    }
    const [response] = await Promise.all([waitFor(page, 'POST', base + '/design/ai-suggest'), button(dialog, 'Retry request').click()]);
    assert.equal(response.status(), 200, await response.text());
    assert.equal((await response.json()).replayed, true);
    assert.ok(ids[0]);
    assert.deepEqual(ids, Array(3).fill(ids[0]));
    await dialog.getByText('AI suggestion · Review before applying').waitFor();
    assert.equal(calls, 1);
    assert.equal(await draft(), null);
    await dialog.getByLabel('Suggested headline').fill('Everyday favorites');
    await dialog.getByText(/Links to \/policies/).waitFor();
    assert.equal(await dialog.getByRole('checkbox', { name: 'Button text' }).isChecked(), false);
    await dialog.getByRole('checkbox', { name: 'Description' }).uncheck();
    for (const name of ['Store colors', 'Store layout']) await dialog.getByRole('checkbox', { name }).check();
    const [saved] = await Promise.all([waitFor(page, 'PUT'), button(dialog, 'Apply to draft').click()]);
    assert.equal(saved.status(), 200, await saved.text());
    const { theme } = await draft();
    assert.equal(theme.hero.bannerSlides[0].title, 'Everyday favorites');
    assert.equal(theme.hero.bannerSlides[0].subtitle, original.subtitle);
    assert.equal(theme.hero.bannerSlides[0].primaryCtaLink, original.primaryCtaLink);
    assert.equal(theme.hero.bannerSlides[0].primaryCtaText, original.primaryCtaText);
    assert.equal(theme.colors.brand.primary, '#2563eb');
    assert.equal(theme.layout.productColumnsDesktop, 4);
    assert.equal(theme.allProducts.desktopColumns, 4);
    assert.equal(theme.allProducts.spacing, 'Compact');
    const frame = page.locator('#builder-workspace-preview iframe');
    const grid = frame.contentFrame().locator('#products main > .grid').first();
    const layout = () => grid.evaluate(el => {
        const style = getComputedStyle(el);
        return { columns: style.gridTemplateColumns.split(' ').length, gap: style.gap };
    });
    // The normal 1180px preview follows the public responsive breakpoint.
    assert.deepEqual(await layout(), { columns: 3, gap: '16px' });
    await frame.evaluate(el => { el.style.width = '1440px'; });
    assert.deepEqual(await layout(), { columns: 4, gap: '16px' });
    assert.deepEqual(await live(), before);
    await button(page, 'Undo last change').click();
    assert.deepEqual(await layout(), { columns: 3, gap: '20px' });
    assert.ok(await button(page, 'Redo last change').isEnabled());
    assert.ok(await button(page, 'Undo last change').isDisabled());
});
