'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { base, button, setup, waitFor } = require('./helpers/builderWorkflow.cjs');

test('inline editing and drag or keyboard section ordering change the draft only', { timeout: 180000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const published = await ctx.vendorAClient().unsafePatch(base, {
        theme: {
            hero: { bannerSlides: [
                { id: 'hidden', enabled: false, title: 'Old sale' },
                { id: 'current', title: 'Summer sale', subtitle: 'Starts Friday', primaryCtaText: 'Shop', primaryCtaLink: '/' }
            ] },
            navigation: [{ label: 'About us', url: '/policies' }],
            homepageSections: ['First', 'Second', 'Third'].map((title, index) => ({
                id: 'block-' + index, type: 'PromoBlock', title, sortOrder: index, settings: { text: 'Delivery' }
            }))
        }, expectedRevision: 0
    });
    assert.equal(published.status, 200);
    const browser = await openBrowser(fixture, ctx);
    const { page, draft } = await setup(t, fixture, ctx, browser);
    const frame = page.frameLocator('[data-preview-viewport] iframe').first();
    const field = name => frame.getByRole('textbox', { name: 'Edit ' + name + ' inline', exact: true }).first();
    const edit = async (input, value, key = 'Enter') => {
        await input.click();
        await input.press('Control+a');
        await page.keyboard.type(value);
        await input.press(key);
    };
    const title = field('main banner heading');
    await edit(title, 'Cancel this edit', 'Escape');
    assert.equal(await title.textContent(), 'Summer sale');
    for (const invalid of ['x'.repeat(155), 'a'.repeat(139) + '🌟']) {
        await title.fill(invalid);
        await page.getByText(/main banner heading allows 140 characters/).waitFor();
        await title.press('Enter');
        assert.equal(await title.textContent(), 'Summer sale');
    }
    const valid = 'a'.repeat(138) + '🌟';
    await title.fill(valid);
    await title.press('Enter');
    assert.equal(await title.textContent(), valid);
    await button(page, 'Undo last change').click();
    assert.equal(await title.textContent(), 'Summer sale');
    await edit(title, 'Winter offers');
    await button(page, 'Undo last change').click();
    assert.equal(await title.textContent(), 'Summer sale');
    await button(page, 'Redo last change').click();
    await edit(field('main banner subtitle'), 'Starts Saturday');
    await edit(field('primary button'), 'Shop now');
    await edit(field('menu label'), 'Store policies');
    await edit(frame.locator('#section-block-0').getByRole('textbox', { name: 'Edit section text inline' }), 'Free delivery');

    const rows = page.locator('[data-builder-row]');
    const first = button(page, 'Reorder First');
    await first.dragTo(button(page, 'Reorder Third'), { steps: 12 });
    assert.match(await rows.nth(2).innerText(), /First/);
    const [saved] = await Promise.all([waitFor(page, 'PUT'), first.press('ArrowUp')]);
    assert.equal(saved.status(), 200);
    assert.match(await rows.nth(1).innerText(), /First/);
    const stored = await draft();
    assert.deepEqual(stored.theme.homepageSections.map(item => item.title), ['Second', 'First', 'Third']);
    assert.equal(stored.theme.homepageSections[1].settings.text, 'Free delivery');
    assert.equal(stored.theme.hero.bannerSlides[0].title, 'Old sale');
    assert.equal(stored.theme.hero.bannerSlides[1].title, 'Winter offers');
    assert.equal(stored.theme.hero.bannerSlides[1].subtitle, 'Starts Saturday');
    assert.equal(stored.theme.hero.bannerSlides[1].primaryCtaText, 'Shop now');
    assert.equal(stored.theme.navigation[0].label, 'Store policies');
    const live = await Shop.findById(ctx.data.shops.shopA._id).select('theme themeRevision').lean();
    assert.equal(live.themeRevision, 1);
    assert.equal(live.theme.hero.bannerSlides[1].title, 'Summer sale');
    assert.equal(live.theme.homepageSections[0].title, 'First');
});
