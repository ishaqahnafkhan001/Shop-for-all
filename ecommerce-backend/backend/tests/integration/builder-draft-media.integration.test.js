'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext, Shop } = require('../helpers/launchSafetyHarness');
const Draft = require('../../models/StoreBuilderDraft');
const Asset = require('../../models/StoreBuilderAsset');

for (const seo of [false, true]) {
    test((seo ? 'SEO' : 'Builder') + ' draft receipts with images match storage across consecutive edits', async t => {
        const ctx = await createLaunchSafetyContext(t);
        const { shopA } = ctx.data.shops;
        const tenant = { shop_id: shopA._id };
        const vendor = ctx.vendorAClient();
        const logoUrl = 'https://cdn.example.com/test-logo.webp';
        const asset = await Asset.create({
            ...tenant, url: logoUrl, publicId: 'test-logo', status: 'temporary', expiresAt: new Date(Date.now() + 60000)
        });
        if (seo) await Shop.updateOne({ _id: shopA._id }, { $set: { 'theme.logoUrl': logoUrl } });
        const admin = '/api/store-builder/admin';
        const save = (title, expectedDraftUpdatedAt) => vendor.unsafePut(admin + (seo ? '/seo' : '') + '/draft', {
            ...(seo ? { seo: { title } } : { theme: { logoUrl, hero: { title } } }),
            basedOnRevision: 0, expectedDraftUpdatedAt
        });
        const original = await save('First version', null);
        assert.equal(original.status, 200, original.body.error);
        const version = original.body.data.updatedAt;
        const stored = await Draft.findOne(tenant).lean();
        assert.deepEqual(stored.assetIds.map(String), [String(asset._id)]);
        assert.equal(version, stored.updatedAt.toISOString());
        const second = await save('Latest version', version);
        assert.equal(second.status, 200, second.body.error);
        const receipt = second.body.data;
        assert.notEqual(receipt.updatedAt, version);
        assert.equal(receipt.updatedAt, (await Draft.findOne(tenant)).updatedAt.toISOString());
        const stale = await save('Stale tab', version);
        assert.equal(stale.status, 409);
        assert.equal(stale.body.code, 'DRAFT_CONFLICT');
        const publish = { expectedRevision: 0, expectedDraftUpdatedAt: receipt.updatedAt };
        const result = seo
            ? await vendor.unsafePost(admin + '/seo/publish', { ...publish, seo: receipt.seo })
            : await vendor.unsafePatch(admin, { ...publish, theme: receipt.theme });
        assert.equal(result.status, 200, result.body.error);
        const { theme } = await Shop.findById(shopA._id).lean();
        assert.equal((seo ? theme.seo : theme.hero).title, 'Latest version');
    });
}
