'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createLaunchSafetyContext, Shop, setShopPlan } = require('../helpers/launchSafetyHarness');
const Revision = require('../../models/StoreBuilderRevision');

const base = '/api/store-builder/admin';
const shopUrl = '/api/storefront/launchshopa';
const publicPage = shopUrl + '/bootstrap?customPage=our-story';
const privateCopy = { id: 'private', name: 'Private design', section: {
    id: 'copy', type: 'TextBlock', settings: { text: 'Unpublished offer' }
} };
const page = { id: 'page', title: 'Our story', slug: 'our-story', sections: [
    { id: 'story', type: 'TextBlock', settings: { text: 'Made by hand' } }
] };

test('pages survive draft, publish, removal and restore while saved sections stay private to the shop', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const owner = ctx.vendorAClient();
    const shopper = ctx.client();
    const { productA, productB } = ctx.data.products;
    const theme = { homepageSections: [], navigation: [{ label: page.title, url: '/pages/' + page.slug }],
        savedSections: [privateCopy], customPages: [{ ...page, sections: [...page.sections, {
            id: 'selected', type: 'FeaturedProducts', settings: {
                productIds: [String(productA.product._id), String(productB.product._id)]
            }
        }, {
            id: 'latest', type: 'FeaturedProducts', settings: { source: { type: 'newest', limit: 1 } }
        }, {
            id: 'disabled', type: 'TextBlock', isEnabled: false, settings: { text: 'Disabled content' }
        }] }] };
    const save = await owner.unsafePut(base + '/draft', { basedOnRevision: 0, expectedDraftUpdatedAt: null, theme });
    assert.equal(save.status, 200, JSON.stringify(save.body.error));
    assert.equal(save.body.data.theme.savedSections[0].section.settings.text, 'Unpublished offer');
    assert.equal((await shopper.get(publicPage)).status, 404);
    assert.equal((await ctx.vendorBClient().get(base + '/bootstrap')).body.bootstrap.draft?.theme?.customPages, undefined);
    const publish = await owner.unsafePatch(base, {
        expectedRevision: 0, expectedDraftUpdatedAt: save.body.data.updatedAt, theme: save.body.data.theme
    });
    assert.equal(publish.status, 200, JSON.stringify(publish.body.error));
    const saved = (await owner.get(base + '/bootstrap')).body.bootstrap.shop.theme;
    assert.equal(saved.savedSections[0].name, privateCopy.name);
    assert.equal(saved.customPages[0].sections[0].settings.text, 'Made by hand');

    const home = await shopper.get(shopUrl + '/bootstrap');
    assert.equal(home.body.data.customPage, undefined);
    assert.equal(home.body.data.sectionProducts.selected, undefined);
    const result = await shopper.get(publicPage);
    assert.equal(result.status, 200);
    assert.equal(result.body.data.customPage.sections[0].settings.text, 'Made by hand');
    assert.deepEqual(result.body.data.sectionProducts.selected.map(p => p._id), [String(productA.product._id)]);
    assert.equal(result.body.data.sectionProducts.latest.length, 1);
    assert.equal((await shopper.get('/api/storefront/launchshopb/bootstrap?customPage=our-story')).status, 404);
    assert.equal((await shopper.get(shopUrl + '/bootstrap?customPage=../bad')).status, 404);
    for (const response of [home, result, await shopper.get(shopUrl + '/info'),
        await shopper.get('/api/store-builder/storefront/launchshopa')]) {
        assert.equal(response.status, 200);
        assert.doesNotMatch(JSON.stringify(response.body), /savedSections|Unpublished offer|Private design|Disabled content/);
    }
    const first = await Revision.findOne({ shop_id: ctx.data.shops.shopA._id, revision: 1 }).lean();
    assert.ok(first);
    const remove = await owner.unsafePatch(base, { expectedRevision: 1, theme: {
        ...saved, customPages: [], navigation: [], savedSections: []
    } });
    assert.equal(remove.status, 200);
    const afterRemove = await Shop.findById(ctx.data.shops.shopA._id).lean();
    assert.equal(afterRemove.theme.customPages, undefined);
    assert.equal(afterRemove.theme.savedSections, undefined);
    assert.doesNotMatch(JSON.stringify(afterRemove.theme.extensions || {}), /Private design|Made by hand/);
    assert.equal((await shopper.get(publicPage)).status, 404);
    const restore = await owner.unsafePost(base + '/revisions/' + first._id + '/restore', { expectedRevision: 2 });
    assert.equal(restore.status, 200);
    assert.equal((await shopper.get(publicPage)).body.data.customPage.title, page.title);
    assert.equal((await Shop.findById(ctx.data.shops.shopA._id)).theme.savedSections[0].name, privateCopy.name);
});

test('publishing a complete theme after its last page and library entry are removed clears old document values', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    // Simulate an existing sparse theme before normalizing sections and migrations.
    await Shop.collection.updateOne({ _id: shop._id }, { $set: {
        theme: { homepageSections: [], customPages: [page], savedSections: [privateCopy] }
    } });
    const owner = ctx.vendorAClient();
    const original = (await owner.get(base + '/bootstrap')).body.bootstrap.shop.theme;
    assert.equal(original.customPages[0].title, page.title);
    assert.equal(original.savedSections[0].name, privateCopy.name);
    delete original.customPages;
    delete original.savedSections;
    const save = await owner.unsafePut(base + '/draft', { basedOnRevision: 0, expectedDraftUpdatedAt: null, theme: original });
    assert.equal(save.status, 200);
    assert.equal((await ctx.client().get(publicPage)).status, 200);
    const published = await owner.unsafePatch(base, {
        expectedRevision: 0, expectedDraftUpdatedAt: save.body.data.updatedAt, theme: save.body.data.theme
    });
    assert.equal(published.status, 200, JSON.stringify(published.body.error));
    const current = await Shop.collection.findOne({ _id: shop._id });
    assert.equal(current.theme.customPages, undefined);
    assert.equal(current.theme.savedSections, undefined);
    assert.doesNotMatch(JSON.stringify(current.theme), /Private design|Made by hand/);
    assert.equal((await ctx.client().get(publicPage)).status, 404);
});

test('invalid pages and restricted creation are rejected before a draft or live write', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const owner = ctx.vendorAClient();
    const save = theme => owner.unsafePut(base + '/draft', { theme, basedOnRevision: 0, expectedDraftUpdatedAt: null });
    for (const theme of [
        { customPages: [page, { ...page, id: 'other' }] },
        { customPages: [{ ...page, slug: '../outside' }] },
        { savedSections: [{ ...privateCopy, section: { id: 'unsafe', type: 'Unsupported' } }] }
    ]) {
        assert.equal((await save(theme)).status, 400);
    }
    await setShopPlan({ shopId: ctx.data.shops.shopA._id, plan: ctx.data.plans.starter });
    for (const theme of [{ customPages: [page] }, { savedSections: [privateCopy] }]) {
        assert.equal((await save(theme)).status, 403);
        assert.equal((await owner.unsafePatch(base, { theme, expectedRevision: 0 })).status, 403);
    }
    const bootstrap = (await owner.get(base + '/bootstrap')).body.bootstrap;
    assert.equal(bootstrap.shop.themeRevision, 0);
    assert.ok(!bootstrap.draft);
});
