'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const crypto = require('node:crypto');
const Job = require('../../models/Job');
const Audit = require('../../models/AuditLog');
const Campaign = require('../../models/CustomerEmailCampaign');
const Recipient = require('../../models/CustomerEmailRecipient');
const Subscription = require('../../models/Subscription');
const { enqueueJob, claimNextJob, completeJob, inputFingerprint, beginHandoff,
    quarantineStale, failJob } = require('../../services/jobQueueService');
const { assertJobEntitlementStillValid } = require('../../services/workers/jobEntitlementService');
const { heartbeat, startProbe, queueMetrics } = require('../../services/workers/health');
const { createLaunchSafetyContext, startTestServer, setShopPlan, User, Product } = require('../helpers/launchSafetyHarness');
const { connectTestDatabase, closeTestDatabase } = require('../helpers/ownedMongo.cjs');

test('EA-15 EA-35 health probes lose readiness on worker stop and disconnected Mongo while liveness survives', async t => {
    await connectTestDatabase();
    const app = await startTestServer();
    const beat = heartbeat({ ownerId: crypto.randomUUID(), snapshot: () => ({ ready: true }) });
    const probe = await startProbe({ ready: beat.ready, host: '127.0.0.1', port: 0 });
    const worker = 'http://127.0.0.1:' + probe.address().port;
    t.after(async () => { probe.close(); await app.close(); await closeTestDatabase(); });
    const check = async (url, status) => {
        const result = await fetch(url);
        assert.equal(result.status, status, url);
        assert.equal(result.headers.get('cache-control'), 'no-store');
        assert.equal((await result.json()).success, status === 200);
    };
    await check(app.baseUrl + '/api/ready', 200);
    await check(worker + '/ready', 503);
    await check(app.baseUrl + '/api/worker-ready', 503);
    await beat.pulse();
    await check(worker + '/ready', 200);
    await check(app.baseUrl + '/api/worker-ready', 200);
    await beat.revoke();
    await check(worker + '/live', 200);
    await check(worker + '/ready', 503);
    await check(app.baseUrl + '/api/worker-ready', 503);
    await closeTestDatabase();
    await check(app.baseUrl + '/api/health', 503);
    await check(app.baseUrl + '/api/ready', 503);
    await check(app.baseUrl + '/api/live', 200);
});

test('PL-20 canonical scoped enqueue conflicts on changed input and deadlines, including transactional duplicates', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const request = { queue: 'support', name: 'support.vendor_email', shop_id: ctx.data.shops.shopA._id,
        idempotencyKey: 'delivery', payload: { fields: [1, 2], nested: { a: true, b: 2 } } };
    const first = await enqueueJob(request);
    const replay = await enqueueJob({ ...request, payload: { nested: { b: 2, a: true }, fields: [1, 2] } });
    assert.equal(String(replay._id), String(first._id));
    assert.equal(replay.payload, undefined);
    for (const changes of [{ payload: { fields: [2, 1], nested: { a: true, b: 2 } } }, { maxAttempts: 9 },
        { runAt: new Date() }]) {
        await assert.rejects(enqueueJob({ ...request, ...changes }), { code: 'JOB_INPUT_CONFLICT' });
        await assert.rejects(Job.db.transaction(session => enqueueJob({ ...request, ...changes, session })),
            { code: 'JOB_INPUT_CONFLICT' });
    }
    assert.equal(await Job.countDocuments({ queue: request.queue }), 1);
    assert.notEqual(String((await enqueueJob({ ...request, shop_id: ctx.data.shops.shopB._id }))._id), String(first._id));
});

test('PL-19 PL-20 worker takeover fences stale completion, rotates tenants and holds unresolved delivery', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const queue = 'support';
    const insert = (shop, key) => enqueueJob({ queue, name: 'support.vendor_email',
        shop_id: shop._id, idempotencyKey: key, payload: { ticketId: shop._id } });
    await insert(shopA, 'first');
    await insert(shopA, 'second');
    await insert(shopB, 'third');
    const claim = afterTenant => claimNextJob({ queues: [queue], verifiedOnly: true, afterTenant });
    const first = await claim();
    assert.equal(first.inputFingerprint, inputFingerprint(first));
    const second = await claim(first.shop_id);
    assert.notEqual(String(second.shop_id), String(first.shop_id));
    const third = await claim();
    await completeJob(second);
    await completeJob(third);
    await Job.updateOne({ _id: first._id }, { $set: { lockedAt: new Date(0) } });
    const takeovers = await Promise.all([claim(), claim()]);
    assert.equal(takeovers.filter(Boolean).length, 1);
    const replacement = takeovers.find(Boolean);
    assert.equal((await completeJob(first)).modifiedCount, 0);
    await assert.rejects(beginHandoff(first));
    await beginHandoff(replacement);
    await Job.updateOne({ _id: replacement._id }, { $set: { lockedAt: new Date(0) } });
    assert.equal(await claim(), null);
    assert.equal((await queueMetrics()).stale, 1);
    assert.equal(await quarantineStale(), 1);
    assert.equal((await queueMetrics()).held, 1);
    assert.equal((await completeJob(replacement)).modifiedCount, 0);
    await Job.collection.insertOne({ name: 'old', status: 'queued', queue, runAt: new Date(0), attempts: 0, maxAttempts: 3 });
    assert.equal(await claim(), null);
    assert.equal((await queueMetrics()).legacy, 1);
    await insert(shopB, 'timeout');
    const uncertain = await claim();
    await beginHandoff(uncertain);
    await failJob(uncertain, new Error('Synthetic timeout'));
    assert.equal((await Job.findById(uncertain._id)).status, 'dead');
    assert.equal(await claim(), null);
});

test('PL-18 renewed work survives revision changes and expired terms retain order receipts but suppress campaigns atomically', async t => {
    const { data } = await createLaunchSafetyContext(t);
    const shopId = data.shops.shopA._id;
    const campaign = await Campaign.create({ shopId, type: 'plain', sentBy: data.identities.vendorA.user._id,
        subject: 'Example', status: 'queued' });
    const claim = async queue => {
        await enqueueJob({ queue, name: queue === 'customer-email' ? 'customers.bulk_email' : 'order.placed_receipt',
            shop_id: shopId, idempotencyKey: 'change', payload: { campaignId: campaign._id } });
        return claimNextJob({ queues: [queue], verifiedOnly: true });
    };
    const job = await claim('customer-email');
    const receipt = await claim('transactional-email');
    await Subscription.updateOne({ shopId }, { $inc: { entitlementVersion: 1 } });
    const access = await assertJobEntitlementStillValid({ job, feature: 'emailCampaigns' });
    assert.equal(access.revisionChanged, true);
    await Subscription.updateOne({ shopId }, { $set: { currentPeriodEnd: new Date(0) } });
    assert.equal((await assertJobEntitlementStillValid({ job: receipt })).valid, true);
    await assert.rejects(assertJobEntitlementStillValid({ job, feature: 'emailCampaigns' }),
        { code: 'JOB_ENTITLEMENT_SUPPRESSED' });
    assert.equal((await Job.findById(job._id)).status, 'cancelled');
    assert.equal((await Campaign.findById(campaign._id)).status, 'cancelled');
    await Subscription.updateOne({ shopId }, { $set: { 'restrictions.security': true } });
    await assert.rejects(assertJobEntitlementStillValid({ job: receipt }), { code: 'JOB_ENTITLEMENT_SUPPRESSED' });
});

test('PL-21 CO-35 retention and scheduled publication progress past earlier ineligible rows', async t => {
    const { data } = await createLaunchSafetyContext(t);
    const { shopA, shopB } = data.shops;
    const { cleanupExpiredActivityLogs } = require('../../services/billing/activityLogRetentionService');
    const { processOverdueScheduledProducts } = require('../../services/products/scheduledProductService');
    const create = (shop, age) => Audit.create({ shop_id: shop._id, action: 'synthetic', entityType: 'Test',
        createdAt: new Date(Date.now() - age * 86400000) });
    const kept = await create(shopA, 25);
    const expired = await create(shopB, 20);
    await setShopPlan({ shopId: shopB._id, plan: data.plans.beginner });
    assert.equal((await cleanupExpiredActivityLogs({ batchSize: 1 })).deleted, 0);
    assert.equal((await cleanupExpiredActivityLogs({ batchSize: 1 })).deleted, 1);
    assert.ok(await Audit.exists({ _id: kept._id }));
    assert.equal(await Audit.exists({ _id: expired._id }), null);

    await setShopPlan({ shopId: shopA._id, plan: data.plans.beginner });
    await setShopPlan({ shopId: shopB._id, plan: data.plans.pro });
    const a = data.products.productA.product._id, b = data.products.productB.product._id;
    await Product.updateMany({ _id: { $in: [a, b] } }, { $set: {
        status: 'Draft', publicationStatus: 'scheduled', publishAt: new Date(Date.now() - 1000), isActive: false
    } });
    await processOverdueScheduledProducts({ limit: 1 });
    await processOverdueScheduledProducts({ limit: 1 });
    assert.ok((await Product.findById(a)).schedulePlanBlockedAt);
    assert.equal((await Product.findById(b)).status, 'Published');
    await Product.updateOne({ _id: b }, { $set: {
        'planArchive.active': true, publicationStatus: 'scheduled', publishAt: new Date(0), status: 'Archived'
    } });
    await processOverdueScheduledProducts({ limit: 10 });
    assert.equal((await Product.findById(b)).status, 'Archived');
});

test('CO-42 concurrent campaign creation and acknowledgement replay preserve one consented recipient snapshot', async t => {
    const { data } = await createLaunchSafetyContext(t);
    const { createCampaignJob } = require('../../services/customerEmailCampaignService');
    const shopId = data.shops.shopA._id;
    process.env.MARKETING_UNSUBSCRIBE_SECRET = crypto.randomBytes(32).toString('hex');
    process.env.EMAIL_PROVIDER = 'resend';
    process.env.RESEND_FROM = 'synthetic@example.invalid';
    process.env.RESEND_API_KEY = crypto.randomUUID();
    await User.updateOne({ _id: data.identities.customerA.user._id, shop_id: shopId },
        { $set: { 'marketingEmail.consentedAt': new Date() } });
    const request = { shopId, sentBy: data.identities.vendorA.user._id, type: 'plain',
        operationId: crypto.randomUUID(), subject: 'Synthetic', message: 'Preview' };
    const attempts = await Promise.allSettled([createCampaignJob(request), createCampaignJob(request)]);
    assert.ok(attempts.some(r => r.status === 'fulfilled'), String(attempts[0].reason));
    for (const result of attempts) if (result.status === 'rejected') assert.equal(result.reason.statusCode, 409);
    const replay = await createCampaignJob(request);
    assert.equal(replay.replayed, true);
    await assert.rejects(createCampaignJob({ ...request, message: 'Changed' }), { statusCode: 409 });
    assert.equal(await Campaign.countDocuments({ shopId }), 1);
    assert.equal(await Recipient.countDocuments({ shopId }), 1);
    assert.equal(await Job.countDocuments({ shop_id: shopId, queue: 'customer-email' }), 1);
});
