'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext, Shop } = require('../helpers/launchSafetyHarness');
const Subscription = require('../../models/Subscription');
const PlatformAnnouncement = require('../../models/PlatformAnnouncement');
const VendorVerification = require('../../models/VendorVerification');
const BadgeApplication = require('../../models/BadgeApplication');

async function activeAdmin(ctx) {
    const admin = ctx.superAdminClient();
    const step = await admin.unsafePost('/api/auth/step-up', { password: ctx.data.identities.superAdmin.password });
    assert.equal(step.status, 200);
    return admin;
}

test('announcement targeting survives editing, publication changes and the existing compound index', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const admin = await activeAdmin(ctx);
    const url = '/api/super-admin/announcements';
    const shopId = String(ctx.data.shops.shopA._id);
    const input = { title: 'Pro plan update', message: 'For this shop', targetPlans: ['pro'],
        targetStatuses: ['active', 'grace'], targetShopId: shopId };
    const visible = async client => {
        const response = await client.get('/api/admin/announcements');
        assert.equal(response.status, 200);
        return response.body.data.map(item => item.title);
    };
    const vendor = ctx.vendorAClient();
    const other = ctx.vendorBClient();
    const created = await admin.unsafePost(url, input);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.deepEqual(created.body.data.targetStatuses, input.targetStatuses);
    assert.deepEqual(await visible(vendor), [input.title]);
    assert.deepEqual(await visible(other), []);
    const path = url + '/' + created.body.data._id;
    const change = { message: 'New content', expectedVersion: 0 };
    const edited = await admin.unsafePatch(path, change);
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    assert.equal(edited.body.data.targetShopId, shopId);
    assert.deepEqual(edited.body.data.targetPlans, ['pro']);
    assert.deepEqual(edited.body.data.targetStatuses, input.targetStatuses);
    assert.equal((await admin.unsafePatch(path, change)).status, 409);
    assert.equal((await admin.unsafePatch(path, { targetShopId: 'typo' })).status, 400);
    assert.equal((await admin.unsafePatch(path, { targetStatuses: [] })).status, 400);
    assert.equal((await admin.unsafePatch(path, { targetPlans: [] })).status, 400);
    assert.deepEqual(await visible(other), []);
    assert.equal((await admin.unsafePatch(path + '/unpublish', {})).status, 200);
    assert.equal((await admin.unsafePatch(path, { message: 'Stale copy', expectedVersion: edited.body.data.version })).status, 409);
    assert.deepEqual(await visible(vendor), []);
    assert.equal((await admin.unsafePatch(path + '/publish', {})).status, 200);
    assert.deepEqual(await visible(vendor), [input.title]);
    assert.equal((await admin.unsafeDelete(path)).status, 200);
    assert.deepEqual(await visible(vendor), []);
    assert.equal((await admin.get(url + '?status=archived')).body.data.length, 1);
    assert.equal((await admin.unsafePost(url, { ...input, targetShopId: 'typo' })).status, 400);
    assert.equal((await admin.unsafePost(url, { title: 'Platform update', message: 'All shops' })).status, 201);
    assert.deepEqual(await visible(other), ['Platform update']);

    // Existing documents can have a status array and no plan array.
    const legacy = await PlatformAnnouncement.collection.insertOne({
        title: 'Legacy', message: 'Message', targetStatuses: ['grace'], audience: 'All', isPublished: true,
        targetAudience: 'plan', __v: 0
    });
    const history = await admin.get(url + '?search=Legacy');
    assert.deepEqual(history.body.data[0].targetStatuses, ['grace']);
    assert.deepEqual(await visible(vendor), ['Platform update']);
    const migrated = await admin.unsafePatch(url + '/' + legacy.insertedId, {
        targetPlans: ['pro'], targetStatuses: ['active']
    });
    assert.equal(migrated.status, 200, JSON.stringify(migrated.body));
    assert.ok((await visible(vendor)).includes('Legacy'));
    await PlatformAnnouncement.insertMany(Array.from({ length: 31 }, (_, i) => ({
        title: 'Unrelated ' + i, message: 'Only for Starter shops', targetPlans: ['starter']
    })));
    assert.deepEqual((await visible(vendor)).sort(), ['Legacy', 'Platform update']);
    assert.equal((await admin.unsafePost(url, { ...input, targetStatuses: ['cancelled'] })).status, 201);
    assert.deepEqual((await visible(vendor)).sort(), ['Legacy', 'Platform update']);
    await PlatformAnnouncement.create({ title: 'Urgent update', severity: 'Critical', message: 'Critical notice' });
    await PlatformAnnouncement.insertMany(Array.from({ length: 5 }, (_, i) => ({
        title: 'Newer ' + i, message: 'Warning', severity: 'Warning'
    })));
    const notices = await visible(vendor);
    assert.equal(notices.length, 5);
    assert.equal(notices[0], 'Urgent update');
});

test('announcement edits preserve legacy trials and reject incomplete audiences and invalid schedules', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const admin = await activeAdmin(ctx);
    const url = '/api/super-admin/announcements';
    const input = { title: 'Trial update', message: 'Trial terms' };
    const shopId = ctx.data.shops.shopA._id;
    const vendor = ctx.vendorAClient();
    const other = ctx.vendorBClient();
    const visible = async client => {
        const response = await client.get('/api/admin/announcements');
        assert.equal(response.status, 200);
        return response.body.data.map(item => item.title);
    };
    for (const invalid of [
        { targetAudience: 'shops' }, { targetAudience: 'shop', targetPlans: ['pro'] }, { targetAudience: 'plan' },
        { targetPlan: 'Trial', targetStatuses: ['invalid'] }, { targetPlan: 'Trial', targetStatuses: ['cancelled'] },
        { startAt: 'not a date' }, { expiresAt: '2030-02-30' }, { startAt: '2030-05-05', expiresAt: '2030-05-04' }
    ]) {
        assert.equal((await admin.unsafePost(url, { ...input, ...invalid })).status, 400, JSON.stringify(invalid));
    }
    assert.equal(await PlatformAnnouncement.countDocuments(), 0);
    const incomplete = await PlatformAnnouncement.create({ ...input, targetAudience: 'shop', targetPlans: ['pro'] });
    assert.deepEqual(await visible(vendor), []);
    assert.equal((await admin.unsafePatch(url + '/' + incomplete._id, {
        targetPlan: '', targetPlans: [], targetShopId: null, targetStatuses: []
    })).status, 400);
    assert.deepEqual(await visible(other), []);

    await Subscription.deleteOne({ shopId });
    await Shop.updateOne({ _id: shopId }, { $set: { 'plan.name': 'Pro', 'plan.status': 'Trialing' } });
    const expiresAt = new Date(Date.now() + 86400000).toISOString();
    const legacy = await PlatformAnnouncement.create({ ...input, targetAudience: 'plan', targetPlan: 'Trial', expiresAt });
    const path = url + '/' + legacy._id;
    assert.deepEqual(await visible(vendor), [input.title]);
    const edited = await admin.unsafePatch(path, { message: 'New terms' });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    assert.deepEqual(edited.body.data.targetStatuses, ['trialing']);
    assert.equal(edited.body.data.expiresAt, expiresAt);
    assert.deepEqual(await visible(vendor), [input.title]);
    assert.equal((await admin.unsafePatch(path, { targetStatuses: [] })).status, 400);
    assert.equal((await admin.unsafePatch(path, { expiresAt: 'bad date' })).status, 400);
    assert.equal((await admin.unsafePatch(path, { startAt: '2099-12-31' })).status, 400);
    assert.deepEqual(await visible(other), []);
    assert.equal((await admin.unsafePatch(path, { targetStatuses: [], targetAudience: 'all_vendors' })).status, 200);
    assert.deepEqual(await visible(other), [input.title]);
});

test('shop feature overrides persist, require reasons and respect shared override keys', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const admin = await activeAdmin(ctx);
    const url = '/api/super-admin/shops';
    const path = url + '/' + ctx.data.shops.shopA._id;
    const keys = ['homepageSeo', 'dashboardTopProducts', 'lowStockAlerts', 'emailCampaigns', 'privacyRequests', 'activityLogs'];
    const toggle = value => admin.unsafePatch(path + '/feature-flags', {
        featureFlags: Object.fromEntries(keys.map(key => [key, value])), reason: 'Support case'
    });
    assert.equal((await admin.unsafePatch(path + '/feature-flags', { featureFlags: { homepageSeo: false } })).status, 400);
    assert.equal((await admin.unsafePatch(path + '/feature-flags', { featureFlags: { storeBuilderFull: false } })).status, 400);
    for (const enabled of [false, true]) {
        const result = await toggle(enabled);
        assert.equal(result.status, 200, JSON.stringify(result.body));
        const shop = (await admin.get(path)).body.data.shop;
        for (const key of keys) {
            assert.equal(shop.featureEntitlements[key].requiresDisableReason, true, key);
            assert.equal(shop.featureEntitlements[key].overrideKey, key);
            assert.equal(shop.featureEntitlements[key].shopOverride, enabled, key);
            assert.equal(shop.effectiveFeatures[key], enabled, key);
        }
    }
    assert.equal((await admin.unsafePatch(path + '/status', { status: 'Suspended', reason: 'Review pending' })).status, 200);
    const suspended = await admin.get(url + '?status=Suspended');
    assert.deepEqual(suspended.body.data.map(shop => shop._id), [String(ctx.data.shops.shopA._id)]);
    assert.equal((await admin.unsafePatch(path + '/status', { status: 'Approved' })).status, 200);
    assert.equal((await admin.get(url + '?status=Suspended')).body.data.length, 0);
});

test('verification deadlines skip approved cases, and review decisions respect the current case state', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const admin = await activeAdmin(ctx);
    const verified = await VendorVerification.findOne({ shop_id: ctx.data.shops.shopA._id });
    await VendorVerification.updateOne({ _id: verified._id }, { verificationDeadline: new Date(0) });
    const url = '/api/super-admin/vendor-verifications';
    assert.equal((await admin.get(url + '?expired=true')).body.data.length, 0);
    const path = url + '/' + verified._id;
    assert.equal((await admin.unsafePatch(path + '/approve', {})).status, 409);
    const decision = await admin.unsafePatch(path + '/reject', { rejectionReason: 'Needs resubmission' });
    assert.equal(decision.status, 200, JSON.stringify(decision.body));
    assert.equal((await admin.get(url + '?expired=true')).body.data.length, 1);
    assert.equal((await admin.unsafePatch(path + '/approve', {})).status, 200);
    assert.equal((await admin.get(path)).body.data.status, 'approved');
});

test('badge queue, detail, rejection and stale decisions operate on the selected application', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const admin = await activeAdmin(ctx);
    const record = await BadgeApplication.create({ shopId: ctx.data.shops.shopA._id, status: 'pending_super_admin_review' });
    const url = '/api/super-admin/badges';
    const path = url + '/' + record._id;
    assert.equal((await admin.get(url + '?status=pending_super_admin_review')).body.data[0].id, String(record._id));
    assert.equal((await admin.get(path)).body.data.shop.subdomain, ctx.data.shops.shopA.subdomain);
    const action = { reason: 'Insufficient review history' };
    assert.equal((await admin.unsafePatch(path + '/approve', action)).status, 409);
    const rejected = await admin.unsafePatch(path + '/reject', action);
    assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
    assert.equal((await admin.get(path)).body.data.status, 'rejected');
    assert.equal((await admin.unsafePatch(path + '/reject', action)).status, 409);
});
