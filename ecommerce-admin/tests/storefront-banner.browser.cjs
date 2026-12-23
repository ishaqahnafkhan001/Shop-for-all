'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, Shop } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Banner = require('../../ecommerce-backend/backend/models/Banner');

test('F05 F11 an open shop follows campaign windows and cycles only visible banner images', { timeout: 180000 }, async t => {
    const fixture = await browserFixture(t, { admin: false, storefront: true });
    const ctx = await createLaunchSafetyContext(fixture);
    const browser = await openBrowser(fixture, ctx);
    const context = await browser.newContext({ viewport: { width: 390, height: 860 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const shopId = ctx.data.shops.shopA._id;
    const origin = fixture.storefrontOrigin;
    const shared = '/banner-test/shared.svg';
    const mobile = [shared, '/banner-test/second.svg', '/banner-test/third.svg'];
    await page.route(origin + '/banner-test/**', route => route.fulfill({
        contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400" />'
    }));
    await Shop.updateOne({ _id: shopId }, { $set: {
        'theme.migrations.bannerSectionsV1': false,
        'theme.homepageSections': [{
            id: 'gallery', type: 'Banner', title: 'Gallery', isEnabled: true,
            settings: { title: 'Gallery', variant: 'overlay', desktopImages: [shared], mobileImages: mobile,
                focalPoint: { x: 70, y: 40 }, buttonLink: '#products' },
            mobileSettings: { focalPoint: { x: 15, y: 90 } }
        }]
    } });
    const now = Date.now();
    t.mock.timers.enable({ apis: ['Date'], now });
    await page.clock.install({ time: new Date(now) });
    // The Next.js process uses its real clock. Keep both mock advances
    // within the accepted timestamp window for forwarded storefront requests.
    const windowMs = 20000;
    const at = i => new Date(now + i * windowMs);
    const base = { shop_id: shopId, images: [shared], isActive: true };
    await Banner.create([
        { ...base, title: 'Old campaign', endsAt: at(-1) },
        { ...base, title: 'Current campaign', startsAt: at(-1), endsAt: at(1) },
        { ...base, title: 'Next campaign', startsAt: at(1), endsAt: at(2) }
    ]);
    // Wait for the client-side revision watcher as well as the streamed HTML.
    const ready = page.waitForResponse(response => response.url().includes('/theme-revision') && response.ok());
    await page.goto(origin);
    await ready;
    const headings = page.getByRole('heading', { name: / campaign$/ });
    await headings.first().waitFor();
    assert.deepEqual(await headings.allTextContents(), ['Current campaign']);
    const gallery = page.locator('[data-section-variant="overlay"]').filter({
        has: page.getByRole('heading', { name: 'Gallery', exact: true })
    });
    assert.equal(await gallery.count(), 1);
    const img = gallery.locator('img');
    const next = gallery.getByRole('button', { name: 'Next banner image' });
    const checkImage = async (src, position) => {
        await gallery.scrollIntoViewIfNeeded();
        await page.waitForFunction(expected => Array.from(document.images).some(image =>
            image.closest('[data-section-variant="overlay"]') && image.currentSrc === expected), origin + src);
        assert.equal(await img.evaluate(element => getComputedStyle(element).objectPosition), position);
    };
    await checkImage(shared, '15% 90%');
    for (const src of [mobile[1], mobile[2], mobile[0]]) {
        await next.click();
        await checkImage(src, '15% 90%');
    }
    assert.equal(new URL(page.url()).hash, '');
    await page.setViewportSize({ width: 1280, height: 900 });
    await checkImage(shared, '70% 40%');
    assert.equal(await next.count(), 0);

    // No reload or navigation. Advance both server and shopper clocks.
    t.mock.timers.tick(windowMs);
    await page.clock.fastForward(windowMs + 1000);
    await page.getByRole('heading', { name: 'Next campaign', exact: true }).waitFor();
    assert.deepEqual(await headings.allTextContents(), ['Next campaign']);
    t.mock.timers.tick(windowMs);
    await page.clock.fastForward(windowMs + 1000);
    await headings.waitFor({ state: 'hidden' });
    assert.deepEqual(await headings.allTextContents(), []);
    assert.equal(await gallery.count(), 1);
    assert.deepEqual(errors, []);
});
