const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext, Shop } = require('../helpers/launchSafetyHarness');
const Draft = require('../../models/StoreBuilderDraft');

test('a new editor cannot silently overwrite a stale draft, even with the timestamp from bootstrap', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const vendor = ctx.vendorAClient();
    const shop_id = ctx.data.shops.shopA._id;
    const base = '/api/store-builder/admin';
    const save = fields => vendor.unsafePut(base + '/draft', { expectedShopId: shop_id, ...fields });
    const original = await save({ theme: { hero: { title: 'Private draft' } }, basedOnRevision: 0, expectedDraftUpdatedAt: null });
    assert.equal(original.status, 200);
    const changed = await vendor.unsafePatch('/api/admin/basic-store-settings', {
        policies: { privacy: 'New live policy' }, themeRevision: 0
    });
    assert.equal(changed.status, 200);
    const { shop, draft } = (await vendor.get(base + '/bootstrap')).body.bootstrap;
    assert.equal(draft.stale, true);
    const before = await Draft.findOne({ shop_id }).lean();
    const edit = { theme: { ...shop.theme, typography: { headingFont: 'Arial' } },
        basedOnRevision: 1, expectedDraftUpdatedAt: draft.updatedAt };
    for (const input of [edit, { ...edit, recoverFromRevision: 1 }, { ...edit, recoverFromRevision: '0' },
        { ...edit, recoverFromRevision: 0, expectedDraftUpdatedAt: null }]) {
        const denied = await save(input);
        assert.equal(denied.status, 409);
        assert.equal(denied.body.code, 'DRAFT_CONFLICT');
        assert.deepEqual(await Draft.findOne({ shop_id }).lean(), before);
    }
    const recovery = { ...edit, recoverFromRevision: 0,
        theme: { ...draft.theme, policies: shop.theme.policies } };
    const result = await save(recovery);
    assert.equal(result.status, 200);
    assert.equal(result.body.data.basedOnRevision, 1);
    assert.equal(result.body.data.theme.policies.privacy, 'New live policy');
    assert.equal(result.body.data.theme.hero.title, 'Private draft');
    assert.equal((await save(recovery)).status, 409);
    assert.equal((await Shop.findById(shop_id)).themeRevision, 1);
    assert.equal((await Draft.findOne({ shop_id })).theme.hero.title, 'Private draft');
});

test('a policy change during recovery rolls the rejected write back to the exact older draft', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const vendor = ctx.vendorAClient();
    const shop_id = ctx.data.shops.shopA._id;
    const save = fields => vendor.unsafePut('/api/store-builder/admin/draft', { expectedShopId: shop_id, ...fields });
    const original = await save({ theme: { hero: { title: 'Private heading' } }, basedOnRevision: 0, expectedDraftUpdatedAt: null });
    assert.equal(original.status, 200);
    const before = await Draft.findOne({ shop_id }).lean();
    const publishPolicy = privacy => Shop.updateOne({ _id: shop_id },
        { $inc: { themeRevision: 1 }, $set: { 'theme.policies.privacy': privacy } });
    await publishPolicy('First revision');
    const update = Draft.findOneAndUpdate;
    t.mock.method(Draft, 'findOneAndUpdate', async function (...args) {
        const response = await update.apply(this, args);
        await publishPolicy('Second revision');
        return response;
    }, { times: 1 });
    const denied = await save({ theme: { hero: { title: 'Rejected edit' } }, basedOnRevision: 1,
        recoverFromRevision: 0, expectedDraftUpdatedAt: original.body.data.updatedAt });
    assert.equal(denied.status, 409);
    assert.equal(denied.body.code, 'DRAFT_CONFLICT');
    assert.equal((await Shop.findById(shop_id)).themeRevision, 2);
    assert.deepEqual(await Draft.findOne({ shop_id }).lean(), before);
});

test('draft autosaves have independent capacity from publication', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const vendor = ctx.vendorAClient();
    const base = '/api/store-builder/admin';
    const theme = { hero: { title: 'Draft quota check' } };
    let expectedDraftUpdatedAt = null;
    for (let i = 0; i < 61; i++) {
        const saved = await vendor.unsafePut(base + '/draft', { theme, basedOnRevision: 0, expectedDraftUpdatedAt });
        assert.equal(saved.status, 200);
        assert.equal(saved.headers.get('ratelimit-limit'), '240');
        expectedDraftUpdatedAt = saved.body.data.updatedAt;
    }
    const published = await vendor.unsafePatch(base, { theme, expectedRevision: 0, expectedDraftUpdatedAt });
    assert.equal(published.status, 200);
    assert.equal(published.headers.get('ratelimit-limit'), '60');
    assert.ok(Number(published.headers.get('ratelimit-remaining')) > 0);
});
