'use strict';

process.env.OPENAI_API_KEY = 'synthetic-test-key';
process.env.OPENAI_MODEL = 'gpt-synthetic-test';
process.env.AI_ACCOUNTING_VERSION = '2';
process.env.AI_SPENDING_POLICY = JSON.stringify({
    approved: true, model: 'gpt-synthetic-test', tenantMicros: 40, platformMicros: 50,
    tenantConcurrency: 2, platformConcurrency: 4, researchMicros: 5, draftMicros: 3, repairMicros: 3
});

const assert = require('node:assert/strict');
const test = require('node:test');
const { Responses } = require('openai/resources/responses/responses');
const { createLaunchSafetyContext } = require('../helpers/launchSafetyHarness');
const Budget = require('../../models/AiSpendBudget');

test('product SEO context checks remaining shop and platform spend for research plus a draft', async t => {
    const provider = t.mock.method(Responses.prototype, 'create', () => assert.fail('Unexpected provider call'));
    const ctx = await createLaunchSafetyContext(t);
    const vendorA = ctx.vendorAClient(), vendorB = ctx.vendorBClient();
    const available = async vendor => {
        const response = await vendor.get('/api/admin/products/seo-context');
        assert.equal(response.status, 200);
        assert.match(response.headers.get('cache-control'), /no-store/);
        return response.body.webSearchAvailable;
    };

    assert.equal(await available(vendorA), true);
    assert.equal(await Budget.countDocuments(), 0);
    // Eight micros left in each scope is exactly enough for research and the draft.
    const tenant = 'tenant:' + ctx.data.shops.shopA._id;
    await Budget.create([
        { _id: tenant, exposureMicros: 32, attempts: 4, unknown: 0 },
        { _id: 'platform', exposureMicros: 42, attempts: 6, unknown: 0 }
    ]);
    assert.equal(await available(vendorA), true);
    await Budget.updateOne({ _id: tenant }, { $inc: { exposureMicros: 1 } });
    assert.equal(await available(vendorA), false);
    assert.equal(await available(vendorB), true);
    await Budget.updateOne({ _id: 'platform' }, { $inc: { exposureMicros: 1 } });
    assert.equal(await available(vendorB), false);
    assert.equal(provider.mock.callCount(), 0);
});
