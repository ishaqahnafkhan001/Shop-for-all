'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { createLaunchSafetyContext, Shop } = require('../helpers/launchSafetyHarness');

test('signed forwarding binds tenant, method and path to current verified domain ownership before login or protected reads', async t => {
    const secret = randomBytes(32).toString('hex');
    const previous = process.env.STOREFRONT_PROXY_SECRET;
    process.env.STOREFRONT_PROXY_SECRET = secret;
    t.after(() => {
        if (previous === undefined) delete process.env.STOREFRONT_PROXY_SECRET;
        else process.env.STOREFRONT_PROXY_SECRET = previous;
    });
    const ctx = await createLaunchSafetyContext(t);
    const { signedHost } = await import('../../../../ecommerce-storefront/src/lib/storefrontProxy.mjs');
    const headers = (host, path, method = 'GET') => ({
        'x-storefront-host': host, ...signedHost(host, new URL(path, ctx.baseUrl), method, secret)
    });
    const domain = 'verified.example.com';
    const subdomain = 'launchshopa.scaleup.codes';
    const client = ctx.client();
    const login = '/api/auth/login';
    const mine = '/api/storefront/launchshopa/my-orders';
    const { email, password } = ctx.data.identities.customerA;
    const body = { email, password, subdomain: 'launchshopa' };
    const signed = headers(subdomain, login, 'POST');
    const before = { ...client.jar };
    assert.equal((await client.post(login, body, { headers: { 'x-storefront-host': subdomain } })).status, 403);
    assert.equal((await client.post(login, body, { headers: headers(subdomain, mine, 'POST') })).status, 403);
    assert.equal((await client.post(login, body, { headers: headers(subdomain, login, 'GET') })).status, 403);
    assert.equal((await client.post(login, body, { headers: headers('launchshopb.scaleup.codes', login, 'POST') })).status, 403);
    assert.equal((await client.post(login, { ...body, audience: 'admin' }, { headers: signed })).status, 403);
    assert.deepEqual(client.jar, before);
    assert.equal((await client.post(login, body, { headers: signed })).status, 200);
    assert.equal((await client.get(mine, { headers: headers(subdomain, mine) })).status, 200);
    assert.equal((await client.get(mine, { headers: headers('launchshopb.scaleup.codes', mine) })).status, 404);
    const custom = '/api/storefront/' + domain + '/my-orders';
    const get = () => client.get(custom, { headers: headers(domain, custom) });
    assert.equal((await get()).status, 404);
    const shop = { _id: ctx.data.shops.shopA._id };
    await Shop.updateOne(shop, { $set: {
        'customDomain.domain': domain, 'customDomain.status': 'Verified',
        'customDomain.ownershipVerified': true, 'customDomain.routingVerified': true
    } });
    assert.equal((await get()).status, 200);
    assert.equal((await client.get(mine, { headers: headers(domain, mine) })).status, 404);
    await Shop.updateOne(shop, { $set: { 'customDomain.ownershipVerified': false } });
    assert.equal((await get()).status, 404);
});
