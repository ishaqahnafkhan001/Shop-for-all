'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { createLaunchSafetyContext, Shop, setShopPlan } = require('../helpers/launchSafetyHarness');
const Draft = require('../../models/StoreBuilderDraft');
const Revision = require('../../models/StoreBuilderRevision');
const Asset = require('../../models/StoreBuilderAsset');
const Audit = require('../../models/AuditLog');
const Job = require('../../models/Job');
const { cloudinary } = require('../../config/cloudinary');
const { cleanupExpiredStoreBuilderAssets } = require('../../services/storeBuilder/storeBuilderAssetService');
const queue = require('../../services/jobQueueService');
const { PUBLICATION_QUEUE, processScheduledPublication } = require('../../services/storeBuilder/scheduledPublication');
const { assertJobEntitlementStillValid } = require('../../services/workers/jobEntitlementService');

const admin = '/api/store-builder/admin';
const path = admin + '/schedule';
const future = (ms = 1500) => new Date(Date.now() + ms).toISOString();
const claim = () => queue.claimNextJob({ queues: [PUBLICATION_QUEUE], verifiedOnly: true });
async function due(schedule) {
    await delay(Math.max(0, Date.parse(schedule.publishAt) - Date.now() + 15));
    const job = await claim();
    assert.equal(String(job?._id), schedule.id);
    return job;
}
async function setup(t, logo = false) {
    const ctx = await createLaunchSafetyContext(t);
    const vendor = ctx.vendorAClient();
    const shop_id = ctx.data.shops.shopA._id;
    const asset = logo && await Asset.create({
        shop_id, url: 'https://cdn.example.com/scheduled.webp', publicId: 'scheduled', status: 'temporary',
        expiresAt: new Date(Date.now() + 60000)
    });
    const save = (title, expectedDraftUpdatedAt = null) => vendor.unsafePut(admin + '/draft', {
        theme: { hero: { title }, ...(asset && { logoUrl: asset.url }) },
        expectedDraftUpdatedAt, basedOnRevision: 0
    });
    const response = await save('Scheduled launch');
    assert.equal(response.status, 200, response.body.error);
    const draft = response.body.data;
    const fields = { expectedRevision: 0, expectedDraftUpdatedAt: draft.updatedAt, expectedShopId: String(shop_id) };
    const schedule = async (overrides = {}) => {
        const result = await vendor.unsafePost(path, { ...fields, publishAt: future(), ...overrides });
        assert.equal(result.status, 200, result.body.error);
        return result.body.data;
    };
    const current = async () => (await vendor.get(path)).body.data;
    return { ctx, shop_id, vendor, save, draft, fields, schedule, current, asset };
}

test('publication schedules bind the saved draft and editor, reject wrong tenants and guard cancellation', async t => {
    const { ctx, vendor, shop_id, fields, current } = await setup(t);
    assert.equal(await current(), null);
    assert.equal((await ctx.staffAClient().get(path)).status, 403);
    for (const invalid of [future(-500), '2026-01-10', 'not a time', future(366 * 86400000)]) {
        assert.equal((await vendor.unsafePost(path, { ...fields, publishAt: invalid })).status, 400);
    }
    const request = { ...fields, publishAt: future(90000) };
    for (const field of ['expectedRevision', 'expectedShopId', 'expectedDraftUpdatedAt']) {
        assert.equal((await vendor.unsafePost(path, { ...request, [field]: undefined })).status, 400);
    }
    assert.equal((await vendor.unsafePost(path, { ...request, expectedRevision: 1 })).status, 409);
    assert.equal((await vendor.unsafePost(path, { ...request, expectedDraftUpdatedAt: future() })).status, 409);
    assert.equal((await ctx.vendorBClient().unsafePost(path, request)).status, 409);
    const replies = await Promise.all([vendor.unsafePost(path, request), ctx.vendorAClient().unsafePost(path, request)]);
    assert.deepEqual(replies.map(r => r.status), [200, 200]);
    const scheduled = replies[0].body.data;
    assert.equal(scheduled.id, replies[1].body.data.id);
    assert.equal(scheduled.status, 'scheduled');
    assert.equal(scheduled.shopId, String(shop_id));
    assert.equal((await current()).publishAt, request.publishAt);
    assert.equal(await Job.countDocuments({ queue: PUBLICATION_QUEUE }), 1);
    assert.equal((await vendor.unsafePost(path, { ...request, publishAt: future(62000) })).status, 409);
    assert.equal((await ctx.vendorBClient().get(path)).body.data, null);
    const cancel = path + '/' + scheduled.id;
    assert.equal((await ctx.vendorBClient().unsafeDelete(cancel)).status, 404);
    assert.equal((await vendor.unsafeDelete(cancel)).body.data.status, 'cancelled');
    assert.equal((await current()).status, 'cancelled');
    assert.equal(await claim(), null);
    assert.equal((await Draft.findOne({ shop_id })).updatedAt.toISOString(), fields.expectedDraftUpdatedAt);
    assert.equal(await Revision.countDocuments({ shop_id }), 0);
});

test('current worker lease publishes exactly once, promotes pinned media and records the original editor', async t => {
    const { ctx, vendor, shop_id, schedule, current, asset } = await setup(t, true);
    const scheduled = await schedule();
    t.mock.method(cloudinary.uploader, 'destroy', async () => assert.fail('scheduled media must remain pinned'));
    await Asset.updateOne({ _id: asset._id }, { $set: { expiresAt: new Date(0) } });
    await cleanupExpiredStoreBuilderAssets({ limit: 10 });
    assert.equal((await Asset.findById(asset._id)).status, 'temporary');
    assert.equal((await Shop.findById(shop_id)).themeRevision, 0);
    const job = await due(scheduled);
    assert.equal(await claim(), null);
    const outcomes = await Promise.all([processScheduledPublication(job), processScheduledPublication(job)]);
    assert.equal(outcomes.filter(outcome => outcome.committed).length, 1);
    assert.equal((await processScheduledPublication(job)).busy, true);
    const shop = await Shop.findById(shop_id);
    assert.equal(shop.themeRevision, 1);
    assert.equal(shop.theme.hero.title, 'Scheduled launch');
    assert.equal(shop.theme.logoUrl, asset.url);
    assert.equal((await Asset.findById(asset._id)).status, 'active');
    assert.equal(String(shop.lastPublishedBy), String(ctx.data.identities.vendorA.user._id));
    assert.equal(await Revision.countDocuments({ shop_id }), 1);
    assert.equal(await Audit.countDocuments({ shop_id, action: 'store_builder.published' }), 1);
    assert.equal(await Draft.countDocuments({ shop_id }), 0);
    assert.equal((await current()).status, 'published');
    assert.equal((await current()).publishedRevision, 1);
    assert.equal((await vendor.unsafeDelete(path + '/' + scheduled.id)).status, 409);
});

test('undoing the last edit removes only the scheduled draft and a due worker cannot publish it', async t => {
    const { vendor, shop_id, schedule, current, fields } = await setup(t);
    const scheduled = await schedule();
    const token = (await vendor.get('/api/auth/csrf-token')).body.csrfToken;
    const remove = version => vendor.delete(admin + '/draft', {
        headers: { 'x-csrf-token': token },
        body: { expectedShopId: fields.expectedShopId, expectedDraftUpdatedAt: version }
    });
    assert.equal((await remove('2001-01-01T00:00:00.000Z')).status, 409);
    assert.equal((await current()).status, 'scheduled');
    assert.equal((await remove(fields.expectedDraftUpdatedAt)).status, 200);
    assert.equal((await current()).status, 'skipped');
    assert.equal((await processScheduledPublication(await due(scheduled))).cancelled, true);
    assert.equal((await Shop.findById(shop_id)).themeRevision, 0);
    assert.equal(await Revision.countDocuments({ shop_id }), 0);
});

test('editing a scheduled draft skips it, permits replacement and prevents a cancelled claim from committing', async t => {
    const { vendor, shop_id, save, draft, schedule, current } = await setup(t);
    const previous = await schedule({ publishAt: future(90000) });
    const edited = await save('Different tab', draft.updatedAt);
    assert.equal(edited.status, 200);
    assert.equal((await current()).status, 'skipped');
    const replacement = await schedule({ expectedDraftUpdatedAt: edited.body.data.updatedAt });
    assert.notEqual(replacement.id, previous.id);
    assert.equal((await Job.findById(previous.id)).status, 'cancelled');
    const job = await due(replacement);
    const complete = queue.completeJob;
    t.mock.method(queue, 'completeJob', async (...args) => {
        const result = await vendor.unsafeDelete(path + '/' + replacement.id);
        assert.equal(result.status, 200);
        return complete(...args);
    });
    assert.equal((await processScheduledPublication(job)).cancelled, true);
    assert.equal((await current()).status, 'cancelled');
    assert.equal((await Shop.findById(shop_id)).themeRevision, 0);
    assert.equal((await Draft.findOne({ shop_id })).theme.hero.title, 'Different tab');
    assert.equal(await Revision.countDocuments({ shop_id }), 0);
});

test('revoked editor authority and plan changes prevent scheduled writes without removing the draft', async t => {
    const { vendor, ctx, shop_id, schedule, current } = await setup(t);
    const identity = ctx.data.identities.staffA;
    identity.grant.permissions.storeBuilder = true;
    await identity.grant.save();
    const template = await schedule({ publishAt: future(90000) });
    await vendor.unsafeDelete(path + '/' + template.id);
    const created = await ctx.staffAClient().unsafePost(path, { expectedShopId: template.shopId, expectedRevision: 0,
        expectedDraftUpdatedAt: template.expectedDraftUpdatedAt, publishAt: future() });
    assert.equal(created.status, 200, created.body.error);
    identity.grant.permissions.storeBuilder = false;
    await identity.grant.save();
    const job = await due(created.body.data);
    const denied = await processScheduledPublication(job);
    assert.ok(denied.cancelled);
    await queue.cancelJob(job, denied.reason);
    assert.equal((await current()).status, 'skipped');
    const next = await schedule();
    await setShopPlan({ shopId: shop_id, plan: ctx.data.plans.beginner });
    const blocked = await due(next);
    await assert.rejects(assertJobEntitlementStillValid({ job: blocked, feature: 'storeBuilder' }),
        error => error.code === 'JOB_ENTITLEMENT_SUPPRESSED');
    assert.equal((await Job.findById(blocked._id)).status, 'cancelled');
    assert.equal((await Shop.findById(shop_id)).themeRevision, 0);
    assert.equal(await Draft.countDocuments({ shop_id }), 1);
});
