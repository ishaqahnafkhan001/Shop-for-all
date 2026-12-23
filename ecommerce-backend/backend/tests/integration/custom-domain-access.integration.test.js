'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const dns = require('node:dns').promises;
const { createLaunchSafetyContext, Shop, setShopPlan } = require('../helpers/launchSafetyHarness');

const builder = '/api/store-builder/admin';
const verify = builder + '/custom-domain/check';
const save = (vendor, domain, expectedRevision) => vendor.unsafePatch(builder, {
    customDomain: { domain }, expectedRevision, expectedDraftUpdatedAt: null
});

function localResolver(t) {
    const target = 'routing.domain-fixture.example';
    const previous = process.env.CUSTOM_DOMAIN_DNS_TARGET;
    process.env.CUSTOM_DOMAIN_DNS_TARGET = target;
    t.after(() => {
        if (previous === undefined) delete process.env.CUSTOM_DOMAIN_DNS_TARGET;
        else process.env.CUSTOM_DOMAIN_DNS_TARGET = previous;
    });
    const fixture = { txt: '', cname: '', calls: 0, target };
    t.mock.method(dns, 'resolveTxt', async () => {
        fixture.calls++;
        return fixture.txt ? [[fixture.txt]] : [];
    });
    t.mock.method(dns, 'resolveCname', async () => {
        fixture.calls++;
        return fixture.cname ? [fixture.cname] : [];
    });
    t.mock.method(dns, 'resolve4', async () => { fixture.calls++; return []; });
    return fixture;
}

test('a provisioned owner must prove ownership and routing, and a replacement starts a new challenge', async t => {
    const resolver = localResolver(t);
    const ctx = await createLaunchSafetyContext(t);
    const owner = ctx.vendorAClient();
    const route = 'first.shop.example';
    const read = async () => (await owner.get(builder)).body.data.customDomain;
    const first = await save(owner, route, 0);
    assert.equal(first.status, 200);
    assert.equal(first.body.data.customDomain.status, 'PendingVerification');
    const saved = await read();
    assert.equal(saved.domain, route);
    assert.ok(saved.expectedTxtValue);
    assert.equal(resolver.calls, 0);
    const noOwnership = await owner.unsafePost(verify, {});
    assert.equal(noOwnership.status, 400);
    assert.equal(noOwnership.body.data.ownershipVerified, false);
    assert.equal(noOwnership.body.data.routingVerified, false);
    assert.equal((await owner.unsafePost(verify, {})).status, 429);
    assert.equal((await save(ctx.vendorBClient(), route, 0)).status, 400);
    assert.equal((await save(owner, 'second.shop.example', 1)).status, 200);
    resolver.txt = (await read()).expectedTxtValue;
    assert.ok(resolver.txt !== saved.expectedTxtValue);
    const noRoute = await owner.unsafePost(verify, {});
    assert.equal(noRoute.status, 400);
    assert.equal(noRoute.body.data.status, 'RoutingPending');
    assert.equal(noRoute.body.data.ownershipVerified, true);
    assert.equal(noRoute.body.data.routingVerified, false);
    assert.equal((await save(owner, 'third.shop.example', 2)).status, 200);
    resolver.txt = (await read()).expectedTxtValue;
    resolver.cname = resolver.target;
    const ready = await owner.unsafePost(verify, {});
    assert.equal(ready.status, 200);
    assert.equal(ready.body.data.ownershipVerified, true);
    assert.equal(ready.body.data.routingVerified, true);
    assert.equal((await read()).status, 'Verified');
    const changed = await save(owner, 'fourth.shop.example', 3);
    assert.equal(changed.status, 200);
    assert.equal(changed.body.data.customDomain.status, 'PendingVerification');
    assert.equal(changed.body.data.customDomain.ownershipVerified, false);
    assert.equal(changed.body.data.customDomain.routingVerified, false);
});

test('a recheck withdraws access on lost proof and recovers only after fresh proof at the current hostname', async t => {
    const resolver = localResolver(t);
    const ctx = await createLaunchSafetyContext(t);
    const owner = ctx.vendorAClient();
    const guest = ctx.client();
    const domain = 'www.lifecycle.example';
    const route = hostname => guest.get('/api/storefront/' + hostname + '/bootstrap');
    const unavailable = async () => {
        const response = await route(domain);
        assert.equal(response.status, 404);
        assert.equal(response.body.data, undefined);
    };
    const servingOwner = async () => {
        const response = await route(domain);
        assert.equal(response.status, 200);
        assert.equal(response.body.data.shop.subdomain, 'launchshopa');
        assert.equal(JSON.stringify(response.body).includes(resolver.txt), false);
        assert.equal(JSON.stringify(response.body).includes('verificationToken'), false);
    };
    const saved = await save(owner, domain, 0);
    assert.equal(saved.status, 200);
    await unavailable();
    const first = (await owner.get(builder)).body.data.customDomain;
    resolver.txt = first.expectedTxtValue;
    resolver.cname = resolver.target;
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
    const check = () => owner.unsafePost(verify, {});
    assert.equal((await check()).status, 200);
    await servingOwner();
    const calls = resolver.calls;
    t.mock.timers.tick(29999);
    assert.equal((await check()).status, 429);
    assert.equal(resolver.calls, calls);
    t.mock.timers.tick(1);
    resolver.txt = '';
    const lost = await check();
    assert.equal(lost.status, 400);
    assert.equal(lost.body.data.ownershipVerified, false);
    assert.equal(lost.body.data.routingVerified, false);
    assert.equal(lost.body.data.verifiedAt, null);
    await unavailable();
    assert.equal((await route('launchshopa')).status, 200);
    t.mock.timers.tick(30000);
    resolver.txt = first.expectedTxtValue;
    resolver.cname = 'moved.fixture.example';
    assert.equal((await check()).body.data.status, 'RoutingPending');
    await unavailable();
    t.mock.timers.tick(30000);
    resolver.cname = resolver.target;
    assert.equal((await check()).status, 200);
    await servingOwner();
    assert.equal((await save(owner, '', 1)).status, 200);
    await unavailable();
    assert.equal((await save(ctx.vendorBClient(), domain, 0)).status, 200);
    assert.equal((await ctx.vendorBClient().unsafePost(verify, {})).status, 400);
    await unavailable();
    const second = (await ctx.vendorBClient().get(builder)).body.data.customDomain;
    assert.ok(second.expectedTxtValue && second.expectedTxtValue !== first.expectedTxtValue);
    resolver.txt = second.expectedTxtValue;
    t.mock.timers.tick(30000);
    assert.equal((await ctx.vendorBClient().unsafePost(verify, {})).status, 200);
    const reassigned = await route(domain);
    assert.equal(reassigned.status, 200);
    assert.equal(reassigned.body.data.shop.subdomain, 'launchshopb');
    await setShopPlan({ shopId: ctx.data.shops.shopB._id, plan: ctx.data.plans.starter });
    assert.equal((await route(domain)).status, 423);
    assert.equal((await route('launchshopb')).status, 200);
});

const publishOverRecheck = async (t, mode) => {
    const resolver = localResolver(t);
    const ctx = await createLaunchSafetyContext(t);
    const owner = ctx.vendorAClient();
    const domain = 'www.recheck.example';
    const route = '/api/storefront/' + domain + '/bootstrap';
    const guest = ctx.client();
    assert.equal((await save(owner, domain, 0)).status, 200);
    resolver.txt = (await owner.get(builder)).body.data.customDomain.expectedTxtValue;
    resolver.cname = resolver.target;
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
    assert.equal((await owner.unsafePost(verify, {})).status, 200);
    assert.equal((await guest.get(route)).status, 200);
    t.mock.timers.tick(30000);
    resolver.txt = '';
    // Interleave two HTTP requests at the database write, leaving the actual query intact.
    const original = Shop.findOneAndUpdate;
    let recheckStatus;
    t.mock.method(Shop, 'findOneAndUpdate', function (filter, update, ...rest) {
        const query = original.call(this, filter, update, ...rest);
        if (update?.$set?.themeRevision === 2 && !recheckStatus) {
            const execute = query.exec;
            query.exec = async function (...args) {
                recheckStatus = (await ctx.vendorAClient().unsafePost(verify, {})).status;
                return execute.apply(this, args);
            };
        }
        return query;
    });
    const version = { expectedRevision: 1, expectedDraftUpdatedAt: null };
    const publish = mode === 'seo'
        ? await owner.unsafePost(builder + '/seo/publish', { ...version, seo: { title: 'Rechecked store' } })
        : await owner.unsafePatch(builder, mode === 'unchanged hostname'
            ? { ...version, customDomain: { domain } }
            : version);
    assert.equal(recheckStatus, 400);
    assert.equal(publish.status, 200);
    assert.equal((await guest.get(route)).status, 404, 'lost proof stays unavailable after unrelated publication');
    const current = (await owner.get(builder)).body.data.customDomain;
    assert.equal(current.status, 'PendingVerification');
    assert.equal(current.ownershipVerified, false);
    assert.equal(current.routingVerified, false);
    assert.equal(current.verifiedAt, null);
};

for (const mode of ['theme', 'seo', 'unchanged hostname']) {
    test(mode + ' publish overlapping a failed recheck does not restore verification', t => publishOverRecheck(t, mode));
}

test('restricted staff, store-disabled Pro and starter accounts cannot provision or check a domain', async t => {
    const resolver = localResolver(t);
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const staff = ctx.staffAClient();
    assert.equal((await staff.get(builder)).status, 403);
    const denied = async vendor => {
        assert.equal((await save(vendor, 'blocked.shop.example', 0)).status, 403);
        assert.equal((await vendor.unsafePost(verify, {})).status, 403);
    };
    await denied(staff);
    await Shop.updateOne({ _id: shopA._id }, { $set: { 'featureFlags.customDomain': false } });
    await denied(ctx.vendorAClient());
    await setShopPlan({ shopId: shopB._id, plan: ctx.data.plans.starter });
    await denied(ctx.vendorBClient());
    assert.equal(resolver.calls, 0);
    assert.equal(await Shop.countDocuments({ 'customDomain.domain': 'blocked.shop.example' }), 0);
});
