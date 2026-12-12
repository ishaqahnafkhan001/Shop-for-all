'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { createLaunchSafetyContext, createIdentity, User } = require('../helpers/launchSafetyHarness');
const Subscription = require('../../models/Subscription');
const SupportTicket = require('../../models/SupportTicket');
const Profile = require('../../models/SupportStaffProfile');
const { processSupportJob } = require('../../services/support/supportNotificationService');
const { bind, permits } = require('../../services/identity/access');

async function fingerprint() {
    const digest = createHash('sha256');
    for (const collection of (await User.db.db.collections()).sort((a,b) => a.collectionName.localeCompare(b.collectionName))) {
        for await (const row of collection.find().sort({ _id: 1 })) digest.update(collection.collectionName + JSON.stringify(row));
    }
    return digest.digest('hex');
}

test('authorization rejects unbound actors, tenant changes, foreign resources and mismatched customer ownership', () => {
    const req = { tenantId: 'a', user: { sessionFormat: 2, role: 'Customer', id: 'x', _id: 'x', shopId: 'a',
        accountId: 'account', membershipId: 'membership', permissions: {} } };
    const policy = { roles: ['Customer'], owner: 'x', resourceShop: 'a' };
    assert.equal(permits(req, policy), false);
    bind(req);
    assert.ok(permits(req, policy));
    assert.equal(permits(req, { ...policy, owner: 'y' }), false);
    assert.equal(permits(req, { ...policy, resourceShop: 'b' }), false);
    req.tenantId = 'b';
    assert.equal(permits(req, policy), false);
});

test('inventory writes during billing recovery and restricted staff writes leave every collection unchanged', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shopId = ctx.data.shops.shopA._id;
    const payload = { productId: ctx.data.products.productA.product._id, quantity: 2, type: 'add' };
    const path = '/api/admin/inventory/stock';
    const before = await fingerprint();
    assert.equal((await ctx.staffAClient().unsafePatch(path, payload)).status, 403);
    assert.equal(await fingerprint(), before);
    await Subscription.updateOne({ shopId }, { $set: { status: 'expired', currentPeriodEnd: new Date(1) } });
    const expired = await fingerprint();
    const denied = await ctx.vendorAClient().unsafePatch(path, payload);
    assert.equal(denied.status, 403);
    assert.equal(denied.body.code, 'SUBSCRIPTION_INACTIVE');
    assert.equal(await fingerprint(), expired);
    assert.equal((await ctx.vendorAClient().get('/api/admin/billing/current')).status, 200);
});

test('support worker cancels foreign, reassigned, historical and revoked recipients before delivery', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const { account, user } = await createIdentity({ email: 'tickets@example.com', fullName: 'Support Worker',
        role: 'SupportAgent', platformRole: 'SupportAgent' });
    const profile = await Profile.create({ userId: user._id, account_id: account._id, supportRole: user.role });
    const ticket = await SupportTicket.create({ ticketNumber: 'SYN-320', shop_id: shopA._id,
        createdByUserId: ctx.data.identities.vendorA.user._id, assignedTo: user._id, subject: 'Example', description: 'Example' });
    const job = { name: 'support.staff_email', shop_id: shopA._id, payload: { ticketId: ticket._id, userId: user._id } };
    const reject = async input => {
        const before = await fingerprint();
        assert.equal((await processSupportJob(input)).cancelled, true);
        assert.equal(await fingerprint(), before);
    };
    await reject({ ...job, shop_id: shopB._id });
    await reject({ ...job, payload: { userId: user._id } });
    await Profile.updateOne({ _id: profile._id }, { $set: { isActive: false } });
    await reject(job);
    await Profile.updateOne({ _id: profile._id }, { $set: { isActive: true } });
    await SupportTicket.updateOne({ _id: ticket._id }, { $set: { assignedTo: null } });
    await reject(job);
});
