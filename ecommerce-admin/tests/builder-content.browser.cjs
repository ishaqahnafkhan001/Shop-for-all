'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { browserFixture, openBrowser } = require('./helpers/isolatedBrowser.cjs');
const { createLaunchSafetyContext, setShopPlan } = require('../../ecommerce-backend/backend/tests/helpers/launchSafetyHarness');
const Collection = require('../../ecommerce-backend/backend/models/Collection');
const { base, button, setup, waitFor } = require('./helpers/builderWorkflow.cjs');

test('plans, edited sections, large catalogs and stale selections survive an autosave and reload', { timeout: 160000 }, async t => {
    const fixture = await browserFixture(t);
    const ctx = await createLaunchSafetyContext(fixture);
    const shopId = ctx.data.shops.shopA._id;
    const collections = await Collection.insertMany(Array.from({ length: 52 }, (_, i) => ({
        shop_id: shopId, title: 'Title ' + String(i + 1).padStart(2, '0'), slug: 'title-' + (i + 1)
    })));
    const owner = ctx.vendorAClient();
    const ids = Array.from({ length: 51 }, (_, i) => String(i + 1).padStart(24, '0'));
    const stale = productIds => ({ id: 'old', title: 'Old picks', type: 'FeaturedProducts', sortOrder: 3,
        settings: { source: { type: 'manual', productIds } } });
    const oversized = await owner.unsafePut(base + '/draft', {
        theme: { homepageSections: [stale(ids)] }, basedOnRevision: 0, expectedDraftUpdatedAt: null
    });
    assert.equal(oversized.status, 400);
    const published = await owner.unsafePatch(base, { expectedRevision: 0, theme: {
        navigation: [{ label: 'About us', url: '/pages/about' }, { label: 'All offers', url: '/#section-offers' }],
        customPages: [{ id: 'about', title: 'About us', slug: 'about', sections: [
            { id: 'latest', title: 'Latest work', type: 'FeaturedProducts', settings: { source: { type: 'newest' } } }
        ] }],
        homepageSections: [
            { id: 'copy', title: 'Test copy', type: 'TextBlock', settings: { text: 'Hello!' } },
            { id: 'ad', title: 'Test banner', type: 'Banner', sortOrder: 1,
                settings: { title: 'Promotion', buttonText: 'Details', buttonLink: '/policies', variant: 'overlay' } },
            { id: 'coll', title: 'Rows', type: 'FeaturedProducts', sortOrder: 2,
                settings: { source: { type: 'collection', collectionId: String(collections[50]._id), limit: 4 } } },
            stale(ids.slice(0, 50)),
            { id: 'offers', title: 'Offers', type: 'FeaturedProducts', sortOrder: 4, settings: { source: { type: 'discounted', limit: 4 } } }
        ]
    } });
    assert.equal(published.status, 200, published.body.error);
    await setShopPlan({ shopId, plan: ctx.data.plans.starter });
    const { page, draft } = await setup(t, fixture, ctx, await openBrowser(fixture, ctx));
    const frame = page.frameLocator('#builder-workspace-preview iframe').first();
    const pages = page.getByLabel('Preview custom page');
    await page.getByText(/Your custom pages are saved/).first().waitFor();
    assert.equal(await pages.count(), 0);
    assert.equal(await frame.locator('a[href="/pages/about"]').count(), 0);
    await setShopPlan({ shopId, plan: ctx.data.plans.pro });
    await page.reload();
    await pages.waitFor();
    assert.ok((await pages.locator('option').allTextContents()).includes('About us'));
    const rows = page.locator('[data-builder-row]');
    const save = async action => {
        const [response] = await Promise.all([waitFor(page, 'PUT'), action()]);
        assert.equal(response.status(), 200);
        return (await draft()).theme.homepageSections;
    };
    await rows.getByText('Test copy', { exact: true }).click();
    await page.locator('summary').filter({ hasText: 'Change section type' }).first().click();
    const converted = await save(() => page.getByRole('combobox', { name: 'Section type' }).selectOption('FeaturedProducts'));
    assert.equal(converted[0].id, 'copy');
    assert.equal(converted[0].settings.source.type, 'manual');
    await rows.getByText(/Test banner|Promotion/).first().click();
    const cleared = await save(() => button(page, 'Clear Button link').click());
    assert.equal(cleared.find(row => row.id === 'ad').settings.buttonLink, '');
    await rows.getByText('Old picks', { exact: true }).click();
    const available = page.getByRole('checkbox', { name: /Shop A Product/ }).first();
    await available.waitFor();
    assert.ok(await available.isDisabled());
    await button(page, 'Remove unavailable product 00000001').click();
    assert.ok(await available.isEnabled());
    await available.check();
    await page.getByText('50 selected', { exact: true }).first().waitFor();
    const cleaned = await save(() => button(page, 'Clear unavailable products').click());
    assert.deepEqual(cleaned.find(row => row.id === 'old').settings.productIds, [String(ctx.data.products.productA.product._id)]);
    await rows.getByText('Rows', { exact: true }).click();
    const picker = page.getByRole('combobox', { name: 'Collection', exact: true });
    assert.equal(await picker.locator('option:checked').innerText(), 'Title 51');
    await button(page, 'Search all collections').click();
    const dialog = page.getByRole('dialog', { name: 'Choose collection' });
    await dialog.getByRole('searchbox').fill('Title 52');
    const selected = await save(() => button(dialog, 'Title 52').click());
    assert.equal(selected.find(row => row.id === 'coll').settings.source.collectionId, String(collections[51]._id));
    await Collection.create({ shop_id: shopId, title: 'First', slug: 'first' });
    await page.reload();
    await button(page, 'Restore draft').click();
    await rows.getByText('Rows', { exact: true }).click();
    assert.equal(await picker.locator('option:checked').innerText(), 'Title 52');
    await button(page, 'Try as shopper').click();
    await frame.locator('#section-ad').waitFor();
    assert.equal(await frame.locator('#section-ad a').count(), 0);
    await frame.locator('#section-offers').getByText(/No products are available/).waitFor();
});
