'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext } = require('../helpers/launchSafetyHarness');
const { getPublicTrustedBadge } = require('../../services/verification/publicTrustedBadgeService');
const { rejectVerification } = require('../../services/vendorVerificationService');
const { processBadgeAnalysisJob, markBadgeAnalysisFailed } = require('../../services/badges/badgeAnalysisService');
const BadgeApplication = require('../../models/BadgeApplication');
const Shop = require('../../models/Shop');
const VendorVerification = require('../../models/VendorVerification');
const { enqueueJob, claimNextJob } = require('../../services/jobQueueService');

test('badge visibility stops on expiry, revocation, invalid dates, phone loss or inactive shop without issuing a badge', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops;
    // Display snapshot only. Neither a badge nor an approval is saved.
    const visible = {
        _id: shopA._id, isActive: true, approvalStatus: 'Approved', badgeStatus: 'active',
        verification: { status: 'approved', phoneVerified: true }, badgeExpiresAt: new Date(Date.now() + 60000)
    };
    assert.equal((await getPublicTrustedBadge(visible)).active, true);
    for (const changes of [
        { badgeExpiresAt: new Date() }, { badgeExpiresAt: new Date(0) }, { badgeRevokedAt: new Date() },
        { badgeStatus: 'revoked' }, { badgeExpiresAt: 'unknown' }, { isActive: undefined },
        { verification: { status: 'approved', phoneVerified: 'false' } },
        { verification: { status: 'rejected', phoneVerified: true } }, { approvalStatus: 'Pending' }
    ]) assert.equal(await getPublicTrustedBadge({ ...visible, ...changes }), null);
    assert.equal((await Shop.findById(shopA._id)).badgeStatus, 'none');
});

test('owner sees the existing revocation and missing phone, while ineligible and staff requests cannot create an application', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shopId = ctx.data.shops.shopA._id;
    const revokedAt = new Date();
    await Shop.updateOne({ _id: shopId }, { $set: {
        badgeStatus: 'revoked', badgeRevokedAt: revokedAt, badgeRevokedReason: 'Fixture review'
    } });
    const vendor = ctx.vendorAClient();
    const result = await vendor.get('/api/admin/badges/status');
    assert.equal(result.status, 200);
    const { shopBadge, eligibility } = result.body.data;
    assert.equal(shopBadge.status, 'revoked');
    assert.equal(shopBadge.revokedAt, revokedAt.toISOString());
    assert.equal(shopBadge.revokedReason, 'Fixture review');
    assert.equal(eligibility.checklist.find(item => item.key === 'verificationApproved').complete, false);
    for (const client of [vendor, ctx.staffAClient()]) {
        assert.equal((await client.unsafePost('/api/admin/badges/request', {})).status, 403);
    }
    assert.equal(await BadgeApplication.countDocuments({ shopId }), 0);
});

test('a stale retry and a delayed failure never reopen a rejected or revoked badge application', async t => {
    const ctx = await createLaunchSafetyContext(t);
    for (const status of ['rejected', 'revoked', 'expired', 'pending_super_admin_review']) {
        const shopId = ctx.data.shops.shopA._id;
        const analysisJobId = new (require('mongoose').Types.ObjectId)();
        const record = await BadgeApplication.create({ shopId, status, analysisJobId });
        const job = { _id: analysisJobId, shop_id: shopId, payload: { applicationId: record._id } };
        await markBadgeAnalysisFailed(job, new Error('Synthetic late failure'));
        assert.equal((await BadgeApplication.findById(record._id)).status, status);
        assert.equal((await processBadgeAnalysisJob(job)).cancelled, true);
        assert.equal((await BadgeApplication.findById(record._id)).status, status);
        if (status !== 'pending_super_admin_review') {
            const result = await ctx.superAdminClient().unsafePost(
                '/api/super-admin/badges/' + record._id + '/rerun-analysis', {}
            );
            assert.equal(result.status, 409);
            assert.equal(result.body.code, 'BADGE_INVALID_STATE');
        }
    }
});

test('a claimed synthetic analysis reaches review without issuing a badge and replay leaves its result intact', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shopId = ctx.data.shops.shopA._id;
    const record = await BadgeApplication.create({ shopId, status: 'pending_analysis' });
    const queued = await enqueueJob({
        queue: 'badges', name: 'analyze_trusted_badge', shop_id: shopId,
        payload: { applicationId: record._id }, idempotencyKey: 'fixture:' + record._id
    });
    record.analysisJobId = queued._id;
    await record.save();
    const job = await claimNextJob({ queues: ['badges'] });
    assert.equal(String(job._id), String(queued._id));
    await processBadgeAnalysisJob(job);
    const reviewed = await BadgeApplication.findById(record._id);
    assert.equal(reviewed.status, 'pending_super_admin_review');
    assert.equal(reviewed.superAdminDecision, '');
    assert.equal((await processBadgeAnalysisJob(job)).cancelled, true);
    assert.equal((await Shop.findById(shopId)).badgeStatus, 'none');
    const own = await ctx.vendorAClient().get('/api/admin/badges/status');
    const other = await ctx.vendorBClient().get('/api/admin/badges/status');
    assert.equal(own.body.data.latestApplication.status, reviewed.status);
    assert.equal(other.body.data.latestApplication, null);
});

test('rejection of a pre-existing synthetic review clears seller flags immediately and keeps reviewer notes private', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shopId = ctx.data.shops.shopA._id;
    // Seed a historical timestamp only. The fixture has no verified owner phone.
    await Shop.updateOne({ _id: shopId }, { $set: { 'verification.verifiedAt': new Date(0) } });
    const verification = await VendorVerification.findOne({ shop_id: shopId });
    const review = '/api/super-admin/vendor-verifications/' + verification._id + '/reject';
    const reason = { rejectionReason: 'Synthetic incomplete evidence' };
    assert.equal((await ctx.vendorAClient().unsafePatch(review, reason)).status, 403);
    assert.equal((await ctx.superAdminClient().unsafePatch(review, reason)).status, 403);
    const privateNote = 'Synthetic reviewer note';
    await rejectVerification({ verification, reviewer: ctx.data.identities.superAdmin.account,
        ...reason, adminNote: privateNote, skipSideEffects: true });
    const updated = await Shop.findById(shopId).lean();
    assert.equal(updated.verification.status, 'rejected');
    assert.equal(updated.verification.isVendorVerified, false);
    assert.equal(updated.verification.verifiedAt, null);
    const result = await ctx.vendorAClient().get('/api/admin/vendor-verification/status');
    assert.equal(result.status, 200);
    assert.equal(result.body.data.status, 'rejected');
    assert.equal(result.body.data.canSubmit, true);
    assert.equal(result.body.data.rejectionReason, reason.rejectionReason);
    assert.equal(JSON.stringify(result.body).includes(privateNote), false);
});

test('a cached catalog cannot preserve expired public trust labels', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const cache = require('../../services/cacheService');
    const { getStorefrontBootstrap } = require('../../controllers/storeController');
    const cachedShop = { shopName: 'Cached catalog',
        trustedBadge: { active: true }, shopVerification: { isVerified: true, label: 'Verified seller' } };
    const cached = { response: { data: { shop: cachedShop } }, validUntil: Date.now() + 60000 };
    const original = cache.get.bind(cache);
    t.mock.method(cache, 'get', async key => key.startsWith('storefront:bootstrap:') ? cached : original(key));
    const req = { tenantId: ctx.data.shops.shopA._id, query: {} };
    let output;
    await getStorefrontBootstrap(req, {
        status(code) { assert.equal(code, 200); return this; },
        json(result) { output = result; }
    });
    assert.equal(output.data.shop.shopName, 'Cached catalog');
    assert.equal(output.data.shop.trustedBadge, null);
    assert.deepEqual(output.data.shop.shopVerification, { isVerified: false, label: '' });
    assert.equal(cachedShop.trustedBadge.active, true);
});

