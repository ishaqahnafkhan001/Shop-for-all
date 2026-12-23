'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const Banner = require('../../models/Banner');
const Draft = require('../../models/StoreBuilderDraft');
const { createLaunchSafetyContext, Shop } = require('../helpers/launchSafetyHarness');

test('an old banner migration and a new publish respect campaign dates and never duplicate active banners', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shopId = ctx.data.shops.shopA._id;
    const shopper = ctx.client();
    const owner = ctx.vendorAClient();
    const now = Date.now();
    t.mock.timers.enable({ apis: ['Date'], now });
    const at = delta => new Date(now + delta);
    const base = { shop_id: shopId, images: ['/campaign.png'], isActive: true };
    const campaigns = await Banner.create([
        { ...base, title: 'Expired', endsAt: at(-10000) },
        { ...base, title: 'Current', startsAt: at(-10000), endsAt: at(10000) },
        { ...base, title: 'Future', startsAt: at(10000), endsAt: at(20000) },
        { ...base, title: 'Inactive', isActive: false },
        { ...base, title: 'Launch', type: 'scheduled_product', postLaunchBehavior: 'hide_on_publish',
            scheduledProduct: ctx.data.products.productA.product._id }
    ]);
    const legacy = await Banner.collection.insertOne({ ...base, title: 'Static' });
    const manual = { id: 'manual', type: 'Banner', title: 'Manual', isEnabled: true, settings: { title: 'Manual' } };
    const setSections = (sections, migrated) => Shop.updateOne({ _id: shopId }, { $set: {
        'theme.homepageSections': sections, 'theme.migrations.bannerSectionsV1': migrated, themeRevision: migrated ? 1 : 0
    } });
    const check = async (visible, boundary) => {
        const result = await shopper.get('/api/storefront/launchshopa/bootstrap');
        assert.equal(result.status, 200);
        const { shop, banners, nextBannerAt } = result.body.data;
        const sections = shop.theme.homepageSections.filter(section => section.type === 'Banner' && section.isEnabled);
        assert.deepEqual([...sections, ...banners].map(item => item.title).sort(), visible.slice().sort());
        assert.equal(nextBannerAt, boundary?.toISOString() ?? null);
    };
    await setSections([manual], false);
    await check(['Current', 'Manual', 'Static'], at(10000));

    // Old migrations copied all campaigns into permanently visible theme blocks.
    const copy = (id, title) => ({
        id: 'legacy-banner-' + id, type: 'Banner', title, isEnabled: true,
        settings: { title, sourceBannerId: String(id) }, source: { type: 'legacyBanner', bannerId: String(id) }
    });
    const stale = campaigns.map(banner => copy(banner._id, banner.title));
    await setSections([...stale, copy(legacy.insertedId, 'Edited static'), manual], true);
    await check(['Current', 'Manual', 'Edited static'], at(10000));
    const admin = '/api/store-builder/admin';
    const draft = await Draft.create({
        shop_id: shopId, basedOnRevision: 1,
        theme: { homepageSections: [...stale.slice(0, 3), manual], migrations: { bannerSectionsV1: true } }
    });
    const bootstrap = await owner.get(admin + '/bootstrap');
    assert.equal(bootstrap.status, 200);
    const { theme } = bootstrap.body.bootstrap.shop;
    assert.deepEqual(bootstrap.body.bootstrap.draft.theme.homepageSections.map(s => s.title), ['Manual']);
    assert.equal((await Draft.findById(draft._id).lean()).theme.homepageSections.length, 4);
    assert.deepEqual(theme.homepageSections.filter(s => s.isEnabled).map(s => s.title).sort(), ['Edited static', 'Manual']);
    // Even a stale client sending the old copies must not publish them again.
    const publish = await owner.unsafePatch(admin, {
        theme: { ...theme, homepageSections: [...theme.homepageSections, ...stale.slice(0, 3)] },
        expectedRevision: 1, expectedDraftUpdatedAt: draft.updatedAt
    });
    assert.equal(publish.status, 200, publish.body.error);
    const published = await Shop.findById(shopId).lean();
    assert.equal(published.theme.homepageSections.some(s => ['Expired', 'Current', 'Future', 'Launch'].includes(s.title)), false);
    await check(['Current', 'Manual', 'Edited static'], at(10000));
    t.mock.timers.tick(9999);
    await check(['Current', 'Manual', 'Edited static'], at(10000));
    t.mock.timers.tick(1);
    await check(['Future', 'Manual', 'Edited static'], at(20000));
    t.mock.timers.tick(10000);
    await check(['Manual', 'Edited static'], null);
});
