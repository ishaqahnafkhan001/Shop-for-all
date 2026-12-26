'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');

test('published custom pages render with shared navigation, canonical URLs, sections and live product links', { timeout: 180000 }, async t => {
    const fixture = await browserFixture(t, { admin: false, storefront: true });
    const ctx = await createLaunchSafetyContext(fixture);
    const section = { id: 'copy', type: 'TextBlock', title: 'Our workshop', settings: { text: 'We build everything by hand.' } };
    const published = await ctx.vendorAClient().unsafePatch('/api/store-builder/admin', {
        expectedRevision: 0,
        theme: {
            navigation: [{ label: 'About us', url: '/pages/about' }],
            footer: { links: [{ label: 'Contact us', url: '/pages/contact' }] },
            homepageSections: [],
            customPages: [
                { id: 'about', title: 'About us', slug: 'about', sections: [
                    section,
                    { id: 'latest', type: 'FeaturedProducts', title: 'Latest work', sortOrder: 1, settings: { source: { type: 'newest', limit: 1 } } },
                    { id: 'hidden', type: 'TextBlock', isEnabled: false, settings: { text: 'Hidden section' } }
                ] },
                { id: 'contact', title: 'Contact us', slug: 'contact', sections: [
                    { ...section, id: 'address', title: 'Our office', settings: { text: 'Find us in Dhaka.' } }
                ] }
            ],
            savedSections: [{ id: 'saved', name: 'For later', section: { ...section, settings: { text: 'Private work' } } }]
        }
    });
    assert.equal(published.status, 200, JSON.stringify(published.body.error));
    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const origin = fixture.storefrontOrigin;
    await page.goto(origin);
    const decline = page.getByRole('button', { name: 'Decline', exact: true });
    if (await decline.isVisible()) await decline.click();
    await page.locator('header').getByRole('link', { name: 'About us', exact: true }).click();
    const about = page.locator('[data-store-page="about"]');
    await about.getByRole('heading', { name: 'About us', level: 1 }).waitFor();
    await about.getByText('We build everything by hand.').waitFor();
    await about.getByRole('link', { name: 'View Shop A Product' }).waitFor();
    assert.equal(await about.getByRole('link', { name: 'View all', exact: true }).getAttribute('href'), '/#products');
    assert.equal(await page.locator('#products').count(), 0);
    assert.equal(await about.getByText('Hidden section').count(), 0);
    await page.locator('link[rel="canonical"][href$="/pages/about"]').waitFor({ state: 'attached' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('footer summary').filter({ hasText: 'Support' }).click();
    const contactLink = page.locator('footer').getByRole('link', { name: 'Contact us', exact: true });
    assert.equal(await contactLink.getAttribute('href'), '/pages/contact');
    await contactLink.click();
    const contact = page.locator('[data-store-page="contact"]');
    await contact.getByText('Find us in Dhaka.').waitFor();
    assert.equal(await about.count(), 0);
    const direct = await page.reload();
    assert.equal(direct.status(), 200);
    await contact.getByRole('heading', { name: 'Contact us', level: 1 }).waitFor();
    assert.doesNotMatch(await direct.text(), /Private work|We build everything by hand/);
    await page.goto(origin + '/pages/does-not-exist');
    await page.locator('meta[name="robots"][content*="noindex"]').first().waitFor({ state: 'attached' });
    assert.equal(await page.locator('[data-store-page]').count(), 0);
    assert.deepEqual(errors, []);
});
