'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext, Shop } = require('../helpers/launchSafetyHarness');
const Draft = require('../../models/StoreBuilderDraft');
const Revision = require('../../models/StoreBuilderRevision');
const Asset = require('../../models/StoreBuilderAsset');
const Review = require('../../models/Review');
const { cloudinary } = require('../../config/cloudinary');
const { cleanupExpiredStoreBuilderAssets } = require('../../services/storeBuilder/storeBuilderAssetService');

const admin = '/api/store-builder/admin';
const media = (shop_id, key) => Asset.create({
    shop_id, url: 'https://cdn.example.com/' + key + '.webp', publicId: key,
    status: 'temporary', expiresAt: new Date(Date.now() + 60_000)
});
const expired = () => new Date(Date.now() - 60_000);
const watchDeletes = t => {
    const deleted = [];
    t.mock.method(cloudinary.uploader, 'destroy', async id => {
        deleted.push(id);
        return { result: 'ok' };
    });
    return deleted;
};

test('Replacing an autosaved logo preserves its version until save and keeps the previous logo for Undo', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop_id = ctx.data.shops.shopA._id;
    const vendor = ctx.vendorAClient();
    const deleted = watchDeletes(t);
    const a = await media(shop_id, 'logo-a'), b = await media(shop_id, 'logo-b');
    const save = (logo, expectedDraftUpdatedAt) => vendor.unsafePut(admin + '/draft', {
        theme: { logoUrl: logo.url }, basedOnRevision: 0, expectedDraftUpdatedAt
    });
    const first = await save(a, null);
    assert.equal(first.status, 200, first.body.error);
    const stored = await Draft.findOne({ shop_id }).lean();
    // Reproduce a previous editor build that deletes the upload before saving its replacement.
    const url = admin + '/assets/' + a._id;
    assert.equal((await ctx.vendorBClient().unsafeDelete(url)).status, 404);
    assert.equal((await vendor.unsafeDelete(url)).status, 200);
    assert.deepEqual(await Draft.findOne({ shop_id }).lean(), stored);
    assert.deepEqual(deleted, []);

    const replacement = await save(b, first.body.data.updatedAt);
    assert.equal(replacement.status, 200, replacement.body.error);
    assert.deepEqual(replacement.body.data.assetIds, [String(b._id)]);
    await Asset.updateMany({ shop_id }, { $set: { expiresAt: expired() } });
    const swept = await cleanupExpiredStoreBuilderAssets();
    assert.equal(swept.skipped, 2);
    assert.deepEqual(deleted, []);

    const undo = await save(a, replacement.body.data.updatedAt);
    assert.equal(undo.status, 200, undo.body.error);
    assert.deepEqual(undo.body.data.assetIds, [String(a._id)]);
    const published = await vendor.unsafePatch(admin, {
        expectedRevision: 0, expectedDraftUpdatedAt: undo.body.data.updatedAt, theme: undo.body.data.theme
    });
    assert.equal(published.status, 200, published.body.error);
    assert.equal(published.body.data.theme.logoUrl, a.url);
    assert.equal((await Asset.findById(a._id)).status, 'active');
    await Asset.updateOne({ _id: b._id }, { $set: { expiresAt: expired() } });
    await cleanupExpiredStoreBuilderAssets();
    assert.deepEqual(deleted, ['logo-b']);
    const lost = await vendor.unsafePatch(admin, { expectedRevision: 1, theme: { logoUrl: b.url } });
    assert.equal(lost.status, 400);
    assert.equal(lost.body.code, 'ASSET_UNAVAILABLE');
    assert.equal((await Shop.findById(shop_id)).themeRevision, 1);
});

test('Published and legacy social images survive retirement, cleanup, previews and full or SEO-only restores', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop_id = ctx.data.shops.shopA._id;
    const vendor = ctx.vendorAClient();
    const deleted = watchDeletes(t);
    const a = await media(shop_id, 'social-a'), b = await media(shop_id, 'social-b');
    const seo = asset => ({
        socialImage: asset.url, socialImageAssetId: String(asset._id), socialImageAlt: 'Store',
        socialImageWidth: 1200, socialImageHeight: 630, socialImageMimeType: 'image/webp'
    });
    const first = await vendor.unsafePost(admin + '/seo/publish', { seo: seo(a), expectedRevision: 0, expectedDraftUpdatedAt: null });
    assert.equal(first.status, 200, first.body.error);
    const second = await vendor.unsafePatch(admin, {
        theme: { seo: seo(b), hero: { title: 'New hero' } }, expectedRevision: 1, expectedDraftUpdatedAt: null
    });
    assert.equal(second.status, 200, second.body.error);
    const [prior, current] = await Revision.find({ shop_id }).sort({ revision: 1 }).lean();
    assert.equal(prior.theme.seo.socialImageAssetId, String(a._id));
    assert.equal(current.theme.seo.socialImageAssetId, String(b._id));
    assert.equal((await Asset.findById(a._id)).status, 'retired');

    // Stored shape produced by passing a BSON ObjectId through the old theme sanitizer.
    const legacy = { buffer: { ...Buffer.from(String(a._id), 'hex') } };
    await Revision.updateOne({ _id: prior._id }, { $set: { 'theme.seo.socialImageAssetId': legacy } });
    await Asset.updateOne({ _id: a._id }, { $set: { cleanupAfter: expired() } });
    assert.equal((await cleanupExpiredStoreBuilderAssets()).skipped, 1);
    assert.deepEqual(deleted, []);

    const restore = (record, expectedRevision) => vendor.unsafePost(admin + '/revisions/' + record._id + '/restore', {
        expectedRevision, expectedDraftUpdatedAt: null
    });
    const same = await restore(current, 2);
    assert.equal(same.status, 200, same.body.error);
    assert.equal(same.body.data.theme.seo.socialImageAssetId, String(b._id));
    const preview = await vendor.get(admin + '/revisions/' + prior._id);
    assert.equal(preview.status, 200);
    assert.equal(preview.body.data.theme.seo.socialImageAssetId, String(a._id));
    const earlier = await restore(prior, 3);
    assert.equal(earlier.status, 200, earlier.body.error);
    assert.equal(earlier.body.data.theme.hero.title, 'New hero');
    assert.equal(earlier.body.data.theme.seo.socialImageAssetId, String(a._id));
    const revived = await Asset.findById(a._id);
    assert.equal(revived.status, 'active');
    assert.equal(revived.retiredAt, null);
    assert.equal(revived.cleanupAfter, null);
    assert.equal((await Asset.findById(b._id)).status, 'retired');

    // Simulate the retention window evicting every snapshot that still uses B.
    await Revision.deleteMany({ shop_id, 'theme.seo.socialImage': b.url });
    await Asset.updateOne({ _id: b._id }, { $set: { cleanupAfter: expired() } });
    assert.equal((await cleanupExpiredStoreBuilderAssets()).deleted, 1);
    assert.deepEqual(deleted, ['social-b']);
});

test('An in-progress media delete rejects reuse and a failed provider call can be retried', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop_id = ctx.data.shops.shopA._id;
    const vendor = ctx.vendorAClient();
    const a = await media(shop_id, 'abandoned');
    await Asset.updateOne({ _id: a._id }, { $set: { expiresAt: expired() } });
    const attempts = [];
    t.mock.method(cloudinary.uploader, 'destroy', async id => {
        attempts.push(id);
        if (attempts.length === 1) throw new Error('Temporary failure');
        return { result: 'ok' };
    });
    assert.equal((await cleanupExpiredStoreBuilderAssets()).failed, 1);
    const response = await vendor.unsafePut(admin + '/draft', {
        theme: { logoUrl: a.url }, basedOnRevision: 0, expectedDraftUpdatedAt: null
    });
    assert.equal(response.body.code, 'ASSET_UNAVAILABLE');
    assert.equal(await Draft.countDocuments({ shop_id }), 0);
    assert.equal((await cleanupExpiredStoreBuilderAssets()).scanned, 0);
    await Asset.updateOne({ _id: a._id }, { $set: { cleanupAfter: expired() } });
    assert.equal((await cleanupExpiredStoreBuilderAssets()).deleted, 1);
    assert.deepEqual(attempts, ['abandoned', 'abandoned']);
});

test('Review picker finds product titles, comments and selected IDs while respecting visibility and shop scope', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const { productA, productB } = ctx.data.products;
    const { customerA, customerB } = ctx.data.identities;
    const vendor = ctx.vendorAClient();
    const data = {
        shop_id: shopA._id, product_id: productA.product._id, user_id: customerA.user._id,
        name: 'A Reviewer', rating: 5, comment: 'Unique feedback'
    };
    const visible = await Review.create(data);
    const foreign = await Review.create({ ...data, shop_id: shopB._id, product_id: productB.product._id, user_id: customerB.user._id });
    const search = async query => {
        const response = await vendor.get(admin + '/reviews?' + query);
        assert.equal(response.status, 200, response.body.error);
        assert.equal(response.body.pagination.total, response.body.data.length);
        return response.body.data;
    };
    for (const query of ['search=unique', 'search=Reviewer', 'search=Shop%20A%20Product', 'ids=' + visible._id + ',' + foreign._id]) {
        const matches = await search(query);
        assert.deepEqual(matches.map(r => r._id), [String(visible._id)]);
        assert.equal(matches[0].product.title, productA.product.title);
        assert.equal(matches[0].product_id, String(productA.product._id));
    }
    const idQuery = 'ids=' + visible._id;
    await Review.updateOne({ _id: visible._id }, { $set: { isVisible: false } });
    assert.deepEqual(await search(idQuery), []);
    await Review.updateOne({ _id: visible._id }, { $set: { isVisible: true, isDeleted: true } });
    assert.deepEqual(await search('search=unique'), []);

    // A missing product leaves the same standalone review as bootstrap, with no foreign product data.
    await Review.updateOne({ _id: visible._id }, { $set: { isDeleted: false, product_id: productB.product._id } });
    const [standalone] = await search(idQuery);
    assert.equal(standalone.product, null);
    assert.equal(standalone.product_id, undefined);
    assert.deepEqual(await search('search=Shop%20B%20Product'), []);
});
