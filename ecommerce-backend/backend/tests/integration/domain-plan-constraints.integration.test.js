'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext } = require('../helpers/launchSafetyHarness');
const Shop = require('../../models/Shop');
const Invoice = require('../../models/Invoice');
const Subscription = require('../../models/Subscription');
const VendorPlan = require('../../models/VendorPlan');
const { syncSubscriptionPlans } = require('../../scripts/sync-subscription-plans');
const { ensureDomainVerificationFields } = require('../../controllers/customDomainController');
const dns = require('node:dns').promises;

async function checkUniqueKey(model, key) {
    const indexes = (await model.collection.listIndexes().toArray()).filter(index => Object.hasOwn(index.key, key));
    assert.equal(indexes.length, 1);
    const [index] = indexes;
    assert.deepEqual(index.key, { [key]: 1 });
    assert.equal(index.unique, true);
    assert.equal(index.sparse, undefined);
    assert.equal(index.collation.locale, 'en');
    assert.equal(index.collation.strength, 2);
    assert.deepEqual(index.partialFilterExpression, { [key]: { $type: 'string', $gt: '' } });
}

test('EA-13 missing shop domains coexist and concurrent mixed-case assignments have one owner', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    await checkUniqueKey(Shop, 'customDomain.domain');
    for (const shop of [shopA, shopB]) assert.equal(shop.customDomain.domain, null);
    const assign = (shop, value) => Shop.updateOne({ _id: shop._id }, { $set: { 'customDomain.domain': value } });
    const attempts = await Promise.allSettled([
        assign(shopA, ' https://SHARED.example.com/catalog?search=test '),
        assign(shopB, 'shared.EXAMPLE.com.:443')
    ]);
    assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1);
    assert.equal(attempts.find(result => result.status === 'rejected').reason.code, 11000);
    const [owner] = await Shop.find({ 'customDomain.domain': { $type: 'string', $gt: '' } }).lean();
    assert.equal(owner.customDomain.domain, 'shared.example.com');
    const other = owner._id.equals(shopA._id) ? shopB : shopA;
    // A legacy raw writer cannot acquire the same hostname with different casing.
    await assert.rejects(Shop.collection.updateOne({ _id: other._id },
        { $set: { 'customDomain.domain': 'SHARED.EXAMPLE.COM' } }), { code: 11000 });
    await assign(owner, '  ');
    await assign(other, '');
    assert.equal(await Shop.countDocuments({ 'customDomain.domain': null }), 2);
    await assign(other, 'Shared.example.com');
    assert.equal(await Shop.countDocuments({ 'customDomain.domain': 'SHARED.EXAMPLE.COM' }), 1);
    await assert.rejects(assign(owner, 'bad_domain.com'));
});

test('EA-13 malformed domain assignments cannot replace or silently clear an existing domain', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops;
    const vendor = ctx.vendorAClient();
    const save = domain => vendor.unsafePatch('/api/store-builder/admin', { customDomain: { domain } });
    assert.equal((await save('Tenant.EXAMPLE.com:443')).status, 200);
    const read = () => Shop.findById(shopA._id).select('customDomain themeRevision').lean();
    const original = await read();
    assert.equal(original.customDomain.domain, 'tenant.example.com');
    for (const value of ['https://', '.test.example.com', 'ftp://test.example.com', 'user@shop.example',
        'test.example.com:wrong', 'test.example:65536', '127.0.0.1', 'bad..host.org', 'test.invalid@',
        'https:///test.example', 'foo.localhost', 'not a host', {}, ['foreign.example']]) {
        const response = await save(value);
        assert.equal(response.status, 400, JSON.stringify(value));
        assert.equal(response.body.code, 'INVALID_CUSTOM_DOMAIN');
    }
    assert.deepEqual(await read(), original);
    assert.equal((await save('')).status, 200);
    const cleared = await read();
    assert.equal(cleared.customDomain.domain, null);
    assert.equal(cleared.customDomain.status, 'NotConfigured');
    assert.equal(cleared.customDomain.ownershipVerified, false);
});

test('EA-13 stale domain initialization and late DNS results cannot restore a replaced challenge', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops;
    const filter = { _id: shopA._id };
    const assign = domain => Shop.findOneAndUpdate(filter, { $set: {
        'customDomain.domain': domain, 'customDomain.verificationToken': '',
        'customDomain.expectedTxtValue': '', 'customDomain.status': 'PendingVerification'
    } }, { returnDocument: 'after' });
    const stale = await assign('old.example');
    await assign('current.example');
    await assert.rejects(ensureDomainVerificationFields(stale), { code: 'DOMAIN_CHANGED' });
    const lookup = t.mock.method(dns, 'resolveTxt', async () => {
        await Shop.updateOne(filter, { $set: {
            'customDomain.verificationToken': 'replacement', 'customDomain.expectedTxtValue': 'replacement-txt'
        } });
        return [];
    });
    const result = await ctx.vendorAClient().unsafePost('/api/store-builder/admin/custom-domain/check', {});
    assert.ok(lookup.mock.callCount() > 0);
    assert.equal(result.status, 409);
    assert.equal(result.body.code, 'DOMAIN_CHANGED');
    const { customDomain } = await Shop.findById(shopA._id).lean();
    assert.equal(customDomain.domain, 'current.example');
    assert.equal(customDomain.verificationToken, 'replacement');
    assert.equal(customDomain.expectedTxtValue, 'replacement-txt');
    assert.equal(customDomain.status, 'PendingVerification');
});

test('EA-13 canonical plan keys are unique and legacy alias seeding preserves invoice snapshots', async t => {
    const ctx = await createLaunchSafetyContext(t);
    await checkUniqueKey(VendorPlan, 'slug');
    const starter = ctx.data.plans.starter;
    for (const slug of [null, undefined, '', '   ', 'growth-copy', 'premium']) {
        await assert.rejects(VendorPlan.create({ name: 'Unexpected', slug }), { name: 'ValidationError' });
    }
    await assert.rejects(VendorPlan.updateOne({ _id: starter._id }, { $set: { slug: ' ' } }), { name: 'ValidationError' });
    await assert.rejects(VendorPlan.create({ name: 'Second', slug: '  StarTER ' }), { code: 11000 });
    await assert.rejects(VendorPlan.collection.insertOne({ name: 'Legacy', slug: 'STARTER' }), { code: 11000 });

    const shopId = ctx.data.shops.shopA._id;
    const subscription = await Subscription.findOne({ shopId });
    const invoice = await Invoice.create({ shopId, subscriptionId: subscription._id, planId: starter._id,
        invoiceNumber: 'INV-LEGACY-SNAPSHOT', amount: 455, planSlug: 'starter-legacy', planName: 'Original Name' });
    const snapshot = await Invoice.findById(invoice._id).lean();
    await VendorPlan.collection.updateOne({ _id: starter._id }, { $unset: { slug: '' }, $set: { monthlyPrice: 455 } });
    await syncSubscriptionPlans({ dryRun: true, logger: { log() {} } });
    assert.equal((await VendorPlan.findById(starter._id).lean()).slug, undefined);
    await syncSubscriptionPlans();
    const seeded = await VendorPlan.findOne({ slug: 'starter' }).lean();
    assert.ok(seeded._id.equals(starter._id));
    assert.equal(seeded.monthlyPrice, 455);
    assert.deepEqual(await Invoice.findById(invoice._id).lean(), snapshot);

    await VendorPlan.collection.insertOne({ name: 'STARTER', slug: '' });
    const read = () => VendorPlan.find().sort({ _id: 1 }).lean();
    const before = await read();
    await assert.rejects(syncSubscriptionPlans(), /Duplicate legacy plan/);
    assert.deepEqual(await read(), before);
});
