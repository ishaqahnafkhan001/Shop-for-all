'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { setup, base, button } = require('./helpers/builderWorkflow.cjs');

test('live section analytics require consent, cover banner clicks and custom pages, and exclude shopper previews', { timeout: 180000 }, async t => {
    const fixture = await browserFixture(t, { admin: true, storefront: true });
    const ctx = await createLaunchSafetyContext(fixture);
    const seeded = await ctx.vendorAClient().unsafePatch(base, {
        expectedRevision: 0, theme: {
            hero: { bannerSlides: [{ id: 'summer', title: 'Summer sale', primaryCtaText: 'Read the story', primaryCtaLink: '/pages/story' }] },
            customPages: [{ id: 'page', slug: 'story', title: 'Our story', sections: [
                { id: 'work', type: 'TextBlock', title: 'Studio visit', settings: { text: 'From our studio' } }
            ] }]
        }
    });
    assert.equal(seeded.status, 200, seeded.text.slice(0, 250));
    const browser = await openBrowser(fixture, ctx);
    const visitor = await browser.newContext({ viewport: { width: 1400, height: 920 } });
    const live = await visitor.newPage();
    const observation = req => req.url().endsWith('/analytics/event') && req.method() === 'POST' &&
        req.postDataJSON()?.eventType === 'section_activity';
    const events = [];
    live.on('request', req => { if (observation(req)) events.push(req.postDataJSON()); });
    const slide = live.locator('[data-store-slide="summer"]');
    await live.goto(fixture.storefrontOrigin);
    await slide.waitFor();
    await live.waitForTimeout(1050);
    assert.equal(events.length, 0);
    const eventFor = (key, clicked) => live.waitForResponse(res => observation(res.request()) &&
        res.request().postDataJSON().observations.some(item => item.key === key && item.clicked === clicked), { timeout: 12000 });
    const [view] = await Promise.all([eventFor('hero:summer', false), button(live, 'Allow analytics').click()]);
    assert.equal(view.status(), 201);
    const [click, story] = await Promise.all([eventFor('hero:summer', true), eventFor('section:work', false),
        slide.getByRole('link', { name: 'Read the story' }).click()]);
    assert.equal(click.status(), 201);
    assert.equal(story.status(), 201);
    assert.ok(await live.evaluate(() => Object.keys(sessionStorage).some(key => key.startsWith('scaleup:section-click:'))));
    const previewEvents = [];
    const { page } = await setup(t, fixture, ctx, browser);
    page.on('request', req => { if (observation(req)) previewEvents.push(req.url()); });
    await button(page, 'Try as shopper').click();
    await page.locator('#builder-workspace-preview iframe').waitFor();
    await page.waitForTimeout(1050);
    assert.equal(previewEvents.length, 0);
    await button(page, 'Edit').click();
    await button(page, 'Analytics').click();
    const report = page.getByRole('dialog', { name: 'Section analytics' });
    const rows = report.getByRole('list', { name: 'Sections by performance' });
    await rows.getByText('Banner 1 · Summer sale').waitFor();
    await rows.getByText('Studio visit').waitFor();
    await report.getByLabel('Store page').selectOption({ label: 'Our story' });
    assert.equal(await rows.getByRole('listitem').count(), 1);
    await report.getByLabel('Report period').selectOption('7');
    await rows.getByText('Banner 1 · Summer sale').waitFor();
    await page.setViewportSize({ width: 320, height: 740 });
    assert.ok(await report.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await page.keyboard.press('Escape');
    await report.waitFor({ state: 'hidden' });
});
