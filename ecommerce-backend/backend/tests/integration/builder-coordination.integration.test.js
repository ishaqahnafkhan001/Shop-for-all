'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createLaunchSafetyContext, Shop, setShopPlan } = require('../helpers/launchSafetyHarness');
const Draft = require('../../models/StoreBuilderDraft');
const Revision = require('../../models/StoreBuilderRevision');
const admin = '/api/store-builder/admin';
const createDraft = (vendor, title, version = null, basedOnRevision = 0) => vendor.unsafePut(admin + '/draft', {
    theme: { hero: { title } }, expectedDraftUpdatedAt: version, basedOnRevision
});

test('EA-17 publish refuses stale shared drafts and clears only the selected version', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const a = ctx.vendorAClient(), other = ctx.vendorAClient();
    const { shopA, shopB } = ctx.data.shops;
    const tenant = { shop_id: shopA._id };
    const original = await createDraft(a, 'Original draft');
    assert.equal(original.status, 200);
    const changed = await createDraft(other, 'Different tab', original.body.data.updatedAt);
    assert.equal(changed.status, 200);
    const prior = await Draft.findOne(tenant).lean();
    const payload = { theme: original.body.data.theme, expectedRevision: 0, expectedShopId: shopA._id };
    for (const expectedDraftUpdatedAt of [original.body.data.updatedAt, null]) {
        const denied = await a.unsafePatch(admin, { ...payload, expectedDraftUpdatedAt });
        assert.equal(denied.status, 409);
        assert.equal(denied.body.code, 'DRAFT_CONFLICT');
        assert.deepEqual(await Draft.findOne(tenant).lean(), prior);
        assert.equal(await Revision.countDocuments(tenant), 0);
        assert.equal((await Shop.findById(shopA._id)).themeRevision, 0);
    }
    const accepted = await other.unsafePatch(admin, { theme: changed.body.data.theme, expectedRevision: 0,
        expectedDraftUpdatedAt: changed.body.data.updatedAt });
    assert.equal(accepted.status, 200);
    const receipt = accepted.body.data.revisionRecord;
    assert.equal(receipt.revision, 1);
    assert.equal(receipt.changeScope, 'storefront');
    assert.equal(await Draft.countDocuments(tenant), 0);
    const path = admin + '/revisions/' + receipt._id;
    assert.equal((await ctx.vendorBClient().get(path)).status, 404);
    const late = await createDraft(a, 'Later draft', null, 1);
    assert.equal(late.status, 200);
    const restore = await a.unsafePost(path + '/restore', { expectedDraftUpdatedAt: null, expectedRevision: 1 });
    assert.equal(restore.status, 409);
    assert.equal(restore.body.code, 'DRAFT_CONFLICT');
    assert.equal((await Draft.findOne(tenant)).theme.hero.title, 'Later draft');
    assert.equal((await Shop.findById(shopA._id)).themeRevision, 1);
    assert.equal((await Shop.findById(shopB._id)).themeRevision, 0);
    // An older editor cannot identify the current draft. Keep its data intact.
    const legacy = await a.unsafePatch(admin, { expectedRevision: 1, theme: original.body.data.theme });
    assert.equal(legacy.status, 200);
    assert.ok(legacy.body.data.warnings.includes('DRAFT_PRESERVED'));
    assert.equal((await Draft.findOne(tenant)).theme.hero.title, 'Later draft');
});

test('FE-27 policy edits and branding advance the public revision and invalidate stale writes', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const a = ctx.vendorAClient();
    const { shopA } = ctx.data.shops;
    const api = '/api/admin/basic-store-settings';
    const first = await a.get(api);
    assert.equal(first.status, 200);
    const patch = await a.unsafePatch(api, { ...first.body.data, policies: { privacy: 'New merchant terms' } });
    assert.equal(patch.status, 200, patch.body.error);
    assert.equal((await Shop.findById(shopA._id)).themeRevision, 1);
    const outdated = await a.unsafePatch(admin, { theme: { policies: { privacy: 'Old terms' } }, expectedRevision: 0 });
    assert.equal(outdated.status, 409);
    assert.equal((await a.unsafePatch(api, first.body.data)).status, 409);
    const branding = await a.unsafePatch('/api/admin/store-branding', {
        expectedVersion: 0, heroTitle: 'Brand new title', heroCtaType: 'NONE'
    });
    assert.equal(branding.status, 200, branding.body.message);
    assert.equal((await a.unsafePatch('/api/admin/store-branding', { expectedVersion: 0, heroTitle: 'Older' })).status, 409);
    const shop = await Shop.findById(shopA._id).lean();
    assert.equal(shop.themeRevision, 2);
    assert.equal(shop.theme.policies.privacy, 'New merchant terms');
    assert.equal(shop.branding.version, 1);
    assert.equal((await a.get(admin + '/bootstrap')).body.data.themeRevision, 2);
});

test('FE-29 homepage SEO revision preview and restore keep the current merchant content and prices', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const a = ctx.vendorAClient();
    const { shopA } = ctx.data.shops;
    const seo = await a.unsafePost(admin + '/seo/publish', {
        seo: { title: 'Earlier search title', googleSiteVerification: 'original' },
        searchAliases: ['Launch Shoppe A'], expectedRevision: 0, expectedDraftUpdatedAt: null
    });
    assert.equal(seo.status, 200, seo.body.error);
    const next = await a.unsafePatch(admin, { expectedRevision: 1, theme: {
        hero: { title: 'New identity' }, seo: { title: 'New title', googleSiteVerification: 'latest' }
    }, storewideDiscount: 12, searchAliases: ['Launch Shopp A'] });
    assert.equal(next.status, 200, next.body.error);
    const history = (await a.get(admin + '/bootstrap')).body.data.revisions;
    assert.equal(history[1].changeScope, 'homepage-seo');
    const path = admin + '/revisions/' + history[1]._id;
    const preview = await a.get(path);
    assert.equal(preview.status, 200);
    assert.equal(preview.body.data.theme.hero.title, 'New identity');
    assert.equal(preview.body.data.storewideDiscount, 12);
    assert.equal(preview.body.data.theme.seo.googleSiteVerification, 'original');
    assert.deepEqual(preview.body.data.searchAliases, ['Launch Shoppe A']);
    assert.equal((await Shop.findById(shopA._id)).themeRevision, 2);
    const restored = await a.unsafePost(path + '/restore', { expectedRevision: 2, expectedDraftUpdatedAt: null });
    assert.equal(restored.status, 200);
    assert.equal(restored.body.data.themeRevision, 3);
    assert.equal(restored.body.data.revisionRecord.changeScope, 'homepage-seo');
    for (const key of ['theme','searchAliases','storewideDiscount']) {
        assert.deepEqual(restored.body.data[key], preview.body.data[key]);
    }
    const draft = await createDraft(a, 'Preserve unpublished hero', null, 3);
    assert.equal(draft.status, 200);
    const old = await Draft.findOne({ shop_id: shopA._id }).lean();
    assert.equal((await a.unsafePatch('/api/admin/basic-store-settings',
        { policies: { privacy: 'Later privacy policy' }, themeRevision: 3 })).status, 200);
    const stale = { expectedRevision: 4, expectedDraftUpdatedAt: draft.body.data.updatedAt };
    assert.equal((await a.unsafePost(path + '/restore', stale)).status, 409);
    assert.equal((await a.unsafePost(admin + '/seo/publish', { ...stale, seo: { title: 'Changed' } })).status, 409);
    assert.equal((await a.unsafePut(admin + '/seo/draft', { ...stale, basedOnRevision: 4 })).status, 409);
    assert.deepEqual(await Draft.findOne({ shop_id: shopA._id }).lean(), old);
    await setShopPlan({ shopId: shopA._id, plan: ctx.data.plans.beginner });
    assert.equal((await a.get(path)).status, 403);
    assert.equal((await a.unsafePost(path + '/restore', stale)).status, 403);
    assert.equal((await Shop.findById(shopA._id)).themeRevision, 4);
});
