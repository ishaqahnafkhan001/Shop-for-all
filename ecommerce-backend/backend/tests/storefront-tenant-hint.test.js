'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

async function tenantHint(t, domain) {
    const saved = process.env;
    t.after(() => { process.env = saved; });
    process.env = { NODE_ENV: 'production', NEXT_PUBLIC_PLATFORM_DOMAIN: domain };
    const { getCurrentSubdomain } = await import('../../../ecommerce-storefront/src/lib/storefrontTenant.mjs');
    return getCurrentSubdomain;
}

test('EA-33 browser tenant hints match the configured platform and exclude its reserved hosts', async t => {
    const hint = await tenantHint(t, 'qa.invalid');
    assert.equal(hint(), '');
    assert.equal(hint('Merchant.qa.invalid'), 'merchant');
    for (const host of ['qa.invalid', 'www.qa.invalid', 'shop.qa.invalid', 'admin.qa.invalid',
        'api.qa.invalid', 'scaleup.qa.invalid', 'nested.store.qa.invalid']) {
        assert.equal(hint(host), '', host);
    }
    process.env.NEXT_PUBLIC_PLATFORM_DOMAIN = 'scaleup.codes';
    assert.equal(hint('merchant.scaleup.codes'), 'merchant');
    assert.equal(hint('shop.scaleup.codes'), '');
    delete process.env.NEXT_PUBLIC_PLATFORM_DOMAIN;
    assert.throws(() => hint('merchant.scaleup.codes'), /NEXT_PUBLIC_PLATFORM_DOMAIN/);
});

test('EA-33 custom domains keep the complete host and local shops retain a single label', async t => {
    const hint = await tenantHint(t, 'qa.invalid');
    for (const host of ['store.example.invalid', 'www.brand.invalid', 'qa.invalid.example.invalid',
        'shop.notqa.invalid', 'demo.localhost.example.invalid']) {
        assert.equal(hint(host), host);
    }
    assert.equal(hint('launchshopa.localhost'), 'launchshopa');
    for (const host of ['', 'localhost', 'localhost.localhost', '127.0.0.1', '[::1]', 'a.b.localhost',
        'merchant..qa.invalid', 'merchant.qa.invalid/path', 'merchant.qa.invalid:443']) {
        assert.equal(hint(host), '', host);
    }
});
