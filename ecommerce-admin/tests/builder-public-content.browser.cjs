'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, setShopPlan, Product } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const { resetMemoryCacheForTests } = require('../../ecommerce-backend/backend/services/cacheService');

test('Public navigation follows plan access and offers remain reachable when the final discount ends', { timeout: 120000 }, async t => {
    const fixture = await browserFixture(t, { admin: false, storefront: true });
    const ctx = await createLaunchSafetyContext(fixture);
    const shopId = ctx.data.shops.shopA._id;
    const productId = ctx.data.products.productA.product._id;
    await Product.updateOne({ _id: productId }, { $set: { 'pricing.discount': 20 } });
    const published = await ctx.vendorAClient().unsafePatch('/api/store-builder/admin', {
        expectedRevision: 0,
        theme: {
            navigation: [{ label: 'About us', url: '/pages/about' }, { label: 'All offers', url: '/#section-offers' }],
            footer: { links: [{ label: 'Read more', url: '/pages/about' }] },
            customPages: [{ id: 'about', title: 'About us', slug: 'about', sections: [
                { id: 'text', title: 'Latest work', type: 'TextBlock', settings: { text: 'Our workshop' } }
            ] }],
            homepageSections: [
                { id: 'ad', title: 'Test banner', type: 'Banner',
                    settings: { title: 'Promotion', buttonText: 'See details', buttonLink: '', variant: 'overlay' } },
                { id: 'offers', title: 'Offers', type: 'FeaturedProducts', sortOrder: 1,
                    settings: { source: { type: 'discounted', limit: 4 } } }
            ]
        }
    });
    assert.equal(published.status, 200, published.body.error);
    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ viewport: { width: 390, height: 840 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    const section = page.locator('#section-offers');
    for (const [index, plan] of ['pro', 'starter', 'pro'].entries()) {
        await setShopPlan({ shopId, plan: ctx.data.plans[plan] });
        // Fixture updates bypass the application's normal cache invalidation.
        resetMemoryCacheForTests();
        await page.goto(fixture.storefrontOrigin);
        // The streamed page can briefly retain a hidden copy outside <main>.
        // Require one visible destination in the store and wait for the hidden
        // fragment to detach before checking uniqueness across the document.
        await page.locator('main #section-offers').waitFor({ state: 'visible' });
        await page.locator('[hidden] #section-offers').first().waitFor({ state: 'detached' });
        for (const area of ['header', 'footer']) {
            const links = page.locator(area + ' a[href*="/pages/about"]');
            assert.equal((await links.count()) > 0, plan === 'pro', area + ' links for ' + plan);
        }
        assert.ok(await page.locator('a[href*="#section-offers"]').count());
        assert.equal(await section.count(), 1);
        assert.equal(await page.locator('#section-ad a').count(), 0);
        if (index === 0) {
            assert.match(await section.innerText(), /Shop A Product/);
        } else {
            assert.match(await section.innerText(), /No products are available/);
            await section.getByRole('link', { name: 'Browse all products' }).waitFor();
        }
        await page.goto(fixture.storefrontOrigin + '/pages/about');
        await page.getByText(plan === 'pro' ? 'Our workshop' : '404', { exact: true }).first().waitFor();
        const body = await page.locator('body').innerText();
        assert.equal(body.includes('Our workshop'), plan === 'pro');
        assert.equal(body.includes('404'), plan !== 'pro');
        if (index === 0) await Product.updateOne({ _id: productId }, { $set: { 'pricing.discount': 0 } });
    }
    await context.close();
});
