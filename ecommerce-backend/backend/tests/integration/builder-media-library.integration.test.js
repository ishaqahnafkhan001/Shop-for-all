'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext } = require('../helpers/launchSafetyHarness');
const { extractThemeAssetUrls } = require('@scaleup/storefront-theme');
const Asset = require('../../models/StoreBuilderAsset');
const { assertThemeAssetOwnership } = require('../../services/storeBuilder/storeBuilderAssetService');

const endpoint = '/api/store-builder/admin/assets';
const asset = (shop_id, name, attrs = {}) => ({
    shop_id, url: 'https://cdn.example.com/' + name, publicId: name, originalName: name + '.webp', status: 'active', ...attrs
});

test('media library pages and searches usable shop uploads without exposing other stores or renewing uploads', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const vendor = ctx.vendorAClient();
    const expiresAt = new Date(Date.now() + 60000);
    const [temporary] = await Asset.insertMany([
        asset(shopA._id, 'draft-logo', { status: 'temporary', expiresAt }),
        asset(shopA._id, 'past-banner', { status: 'retired' }),
        asset(shopA._id, 'season', { originalName: 'Campaign [1].png' }),
        ...Array.from({ length: 22 }, (_, i) => asset(shopA._id, 'banner-' + i)),
        ...['deleted', 'deleting', 'failed'].map(status => asset(shopA._id, status, { status })),
        asset(shopA._id, 'movie', { resourceType: 'video' }),
        asset(shopB._id, 'foreign')
    ]);
    const response = await vendor.get(endpoint + '?shop_id=' + shopB._id);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /no-store/);
    const { images, next } = response.body.data;
    assert.equal(images.length, 24);
    assert.ok(next);
    const rest = await vendor.get(endpoint + '?before=' + next);
    assert.equal(rest.body.data.next, null);
    const all = images.concat(rest.body.data.images);
    assert.equal(new Set(all.map(row => row._id)).size, 25);
    assert.ok(all.every(row => !('shop_id' in row || 'uploadedBy' in row || 'publicId' in row || 'draftId' in row)));
    assert.ok(all.every(row => ['active', 'retired', 'temporary'].includes(row.status)));
    assert.ok(all.every(row => !['foreign.webp', 'movie.webp'].includes(row.originalName)));
    assert.equal((await Asset.findById(temporary._id)).expiresAt.toISOString(), expiresAt.toISOString());
    const search = await vendor.get(endpoint + '?search=' + encodeURIComponent('campaign [1]'));
    assert.deepEqual(search.body.data.images.map(row => row.originalName), ['Campaign [1].png']);
    assert.equal((await vendor.get(endpoint + '?before=bad')).status, 400);
    assert.equal((await ctx.staffAClient().get(endpoint)).status, 403);
    assert.equal((await ctx.customerAClient().get(endpoint)).status, 403);
    assert.equal((await ctx.client().get(endpoint)).status, 401);
});

test('nested page and saved-section media use the same ownership checks and cleanup references', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const [local, foreign] = await Asset.insertMany([
        asset(shopA._id, 'local', { status: 'temporary' }),
        asset(shopB._id, 'foreign')
    ]);
    const theme = {
        customPages: [{ sections: [{ settings: { desktopImages: [local.url] } }] }],
        savedSections: [{ section: { settings: { imageUrl: foreign.url } } }]
    };
    assert.deepEqual(extractThemeAssetUrls(theme).sort(), [foreign.url, local.url].sort());
    await assert.rejects(assertThemeAssetOwnership({ shopId: shopA._id, theme }), { code: 'ASSET_NOT_OWNED' });
    theme.savedSections[0].section.settings.imageUrl = local.url;
    const owned = await assertThemeAssetOwnership({ shopId: shopA._id, theme });
    assert.deepEqual(owned.map(row => String(row._id)), [String(local._id)]);
});
