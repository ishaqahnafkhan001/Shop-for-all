'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { Types } = require('mongoose');
const { createLaunchSafetyContext } = require('../helpers/launchSafetyHarness');
const User = require('../../models/User');
const Job = require('../../models/Job');
const Campaign = require('../../models/CustomerEmailCampaign');
const Recipient = require('../../models/CustomerEmailRecipient');
const { claimRecipient } = require('../../services/customerEmailCampaignService');

async function setup(t) {
    const ctx = await createLaunchSafetyContext(t);
    const { identities, shops, products } = ctx.data;
    const shopId = shops.shopA._id;
    const restore = { ...process.env };
    t.after(() => {
        for (const key of ['ADMIN_EMAIL_USER', 'ADMIN_EMAIL_PASS', 'MARKETING_UNSUBSCRIBE_SECRET']) {
            if (restore[key] === undefined) delete process.env[key];
            else process.env[key] = restore[key];
        }
    });
    process.env.ADMIN_EMAIL_USER = 'mail@campaign.invalid';
    process.env.ADMIN_EMAIL_PASS = randomUUID();
    process.env.MARKETING_UNSUBSCRIBE_SECRET = randomBytes(32).toString('hex');
    const changed = await User.updateOne({ _id: identities.customerA.user._id, shop_id: shopId },
        { $set: { 'marketingEmail.consentedAt': new Date() } });
    assert.equal(changed.matchedCount, 1);
    const client = ctx.vendorAClient();
    const input = {
        expectedShopId: String(shopId), expectedUserId: String(identities.vendorA.user._id),
        subject: 'Synthetic subject', message: 'Synthetic body'
    };
    return { ctx, input, client, productId: products.productA.product._id };
}

for (const product of [false, true]) {
    test('campaign rejects missing and changed ' + (product ? 'product' : 'plain') + ' composer context before queueing', async t => {
        const { ctx, input, client, productId } = await setup(t);
        const path = '/api/admin/customers/' + (product ? 'product-' : '') + 'email-campaigns';
        const body = { ...input, operationId: randomUUID(), ...(product && { productId }) };
        const counts = () => Promise.all([Campaign.countDocuments(), Recipient.countDocuments(),
            Job.countDocuments({ queue: 'customer-email' })]);
        const before = await counts();
        for (const delta of [
            { expectedShopId: String(ctx.data.shops.shopB._id) },
            { expectedUserId: String(ctx.data.identities.staffA.user._id) },
            { expectedShopId: undefined }, { expectedUserId: undefined },
            { expectedUserId: [input.expectedUserId] }
        ]) {
            const result = await client.unsafePost(path, { ...body, ...delta });
            assert.equal(result.status, 409);
            assert.equal(result.body.code, 'CAMPAIGN_CONTEXT_CHANGED');
            assert.deepEqual(await counts(), before);
        }
        const accepted = await client.unsafePost(path, body);
        assert.equal(accepted.status, 202, accepted.body.error);
        const replay = await client.unsafePost(path, body);
        assert.equal(replay.status, 202);
        assert.deepEqual(replay.body.data, accepted.body.data);
        assert.deepEqual(await counts(), before.map(n => n + 1));
        const campaign = await Campaign.findById(accepted.body.data.campaignId);
        assert.equal(String(campaign.shopId), input.expectedShopId);
        assert.equal(String(campaign.sentBy), input.expectedUserId);
        assert.equal((await client.unsafePost(path, { ...body, subject: 'Changed' })).status, 409);
    });
}

test('delayed retries need a bounded first submission, stable key, provider and unchanged claim state', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const now = new Date();
    const shopId = ctx.data.shops.shopA._id;
    const customerId = ctx.data.identities.customerA.user._id;
    const create = overrides => {
        const campaignId = new Types.ObjectId();
        return Recipient.create({
            campaignId, shopId, customerId, provider: 'resend', email: 'customer@campaign.invalid',
            idempotencyKey: 'campaign/' + campaignId + '/customer/' + customerId,
            firstSubmissionAt: new Date(+now - 60000), nextAttemptAt: new Date(+now - 1),
            attempts: 1, status: 'retryable', ...overrides
        });
    };
    for (const delta of [
        { firstSubmissionAt: new Date(+now - 23 * 3600000) },
        { firstSubmissionAt: new Date(+now + 1) }, { firstSubmissionAt: null },
        { provider: 'smtp' }, { idempotencyKey: 'changed-key' }, { attempts: 0 }
    ]) {
        const row = await create(delta);
        assert.equal(Boolean(await claimRecipient(row, now)), false);
        const held = await Recipient.findById(row._id);
        assert.equal(held.status, 'uncertain');
        assert.equal(held.attempts, row.attempts);
        assert.equal(held.claimId || '', '');
    }
    const stale = await create({});
    await Recipient.updateOne({ _id: stale._id }, { $set: { firstSubmissionAt: null } });
    assert.equal(await claimRecipient(stale, now), null);
    const fresh = await create({});
    const claims = await Promise.all([claimRecipient(fresh, now), claimRecipient(fresh, now)]);
    assert.equal(claims.filter(Boolean).length, 1);
    const [winner] = claims.filter(Boolean);
    assert.equal(winner.attempts, 2);
    assert.equal(winner.idempotencyKey, fresh.idempotencyKey);
    assert.equal(+winner.firstSubmissionAt, +fresh.firstSubmissionAt);
});

test('a queued product campaign holds a changed destination before the isolated transport', async t => {
    const { ctx, input, client, productId } = await setup(t);
    const response = await client.unsafePost('/api/admin/customers/product-email-campaigns',
        { ...input, operationId: randomUUID(), productId });
    assert.equal(response.status, 202);
    const campaignId = response.body.data.campaignId;
    const job = await require('../../services/jobQueueService').claimNextJob({ queues: ['customer-email'] });
    assert.equal(String(job.payload.campaignId), campaignId);
    const changed = await require('../../models/Shop').updateOne({ _id: ctx.data.shops.shopA._id },
        { $set: { subdomain: 'newcampaignstore' } });
    assert.equal(changed.modifiedCount, 1);
    await require('../../services/customerEmailCampaignService').processCustomerEmailCampaignJob(job);
    const row = await Recipient.findOne({ campaignId });
    assert.equal(row.status, 'uncertain');
    assert.match(row.lastError, /destination/);
    assert.equal(row.providerMessageId, '');
    assert.equal((await Campaign.findById(campaignId)).status, 'needs_attention');
});

test('product routing cannot overtake a marketing withdrawal before the last consent read', async t => {
    const { ctx, input, client, productId } = await setup(t);
    const result = await client.unsafePost('/api/admin/customers/product-email-campaigns',
        { ...input, operationId: randomUUID(), productId });
    assert.equal(result.status, 202);
    const job = await require('../../services/jobQueueService').claimNextJob({ queues: ['customer-email'] });
    const Shop = require('../../models/Shop');
    const find = Shop.findById;
    let withdrawals = 0;
    t.mock.method(Shop, 'findById', function (...args) {
        const query = find.apply(this, args);
        const exec = query.exec;
        query.exec = async function (...options) {
            const shop = await exec.apply(this, options);
            const fields = this.projection();
            if (fields?.subdomain && fields?.customDomain && !withdrawals) {
                const withdrawn = await User.updateOne({ _id: ctx.data.identities.customerA.user._id,
                    shop_id: ctx.data.shops.shopA._id }, { $set: { 'marketingEmail.unsubscribedAt': new Date() } });
                withdrawals += withdrawn.modifiedCount;
            }
            return shop;
        };
        return query;
    });
    await require('../../services/customerEmailCampaignService').processCustomerEmailCampaignJob(job);
    assert.equal(withdrawals, 1);
    const row = await Recipient.findOne({ campaignId: result.body.data.campaignId });
    assert.equal(row.status, 'suppressed');
    assert.equal(row.providerMessageId, '');
});
