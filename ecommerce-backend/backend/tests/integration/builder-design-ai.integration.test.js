process.env.OPENAI_API_KEY = 'synthetic-test-key';
process.env.OPENAI_MODEL = 'gpt-synthetic-test';
process.env.AI_ACCOUNTING_VERSION = '2';
process.env.AI_SPENDING_POLICY = JSON.stringify({
    approved: true, model: 'gpt-synthetic-test', tenantMicros: 400, platformMicros: 500,
    tenantConcurrency: 8, platformConcurrency: 8, draftMicros: 3, repairMicros: 3, researchMicros: 5
});
const assert = require('node:assert/strict');
const test = require('node:test');
const { Responses } = require('openai/resources/responses/responses');
const { createLaunchSafetyContext, Shop, setShopPlan } = require('../helpers/launchSafetyHarness');
const Ledger = require('../../models/AiGenerationRequest');
const Draft = require('../../models/StoreBuilderDraft');

test('design AI scopes store context, enforces permissions, settles once, rejects unsafe results and never writes a draft', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const vendor = ctx.vendorAClient();
    const shopId = ctx.data.shops.shopA._id;
    const route = '/api/store-builder/admin/design/ai-suggest';
    const body = { expectedShopId: String(shopId), requestId: crypto.randomUUID(), brief: 'Our latest products', language: 'en', goal: 'discover', target: 'banner' };
    const original = await Shop.findById(shopId).select('theme themeRevision').lean();
    const calls = [];
    const output = { headline: 'See our collection', description: 'Explore products in our store.',
        button: 'View products', layout: 'catalog', palette: 'Royal Blue', explanation: 'Compact cards help people compare products.', url: '/checkout' };
    t.mock.method(Responses.prototype, 'create', async input => {
        calls.push(input);
        return { status: 'completed', output_text: JSON.stringify(output) };
    });
    assert.equal((await ctx.staffAClient().unsafePost(route, body)).status, 403);
    assert.equal((await ctx.vendorBClient().unsafePost(route, body)).status, 409);
    assert.equal((await vendor.unsafePost(route, { ...body, currentTheme: { private: true } })).status, 400);
    assert.equal(calls.length, 0);
    const ok = await vendor.unsafePost(route, body);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.data.meta.source, 'provider');
    assert.equal(ok.body.data.suggestion.url, undefined);
    assert.equal(ok.body.data.suggestion.headline, output.headline);
    assert.equal(calls[0].store, false);
    assert.equal(calls[0].text.format.schema.additionalProperties, false);
    assert.match(calls[0].input[0].content[0].text, /Shop A Product/);
    assert.doesNotMatch(calls[0].input[0].content[0].text, /Shop B Product|buyingPrice|paymentSettings/);
    assert.equal((await vendor.unsafePost(route, body)).body.replayed, true);
    assert.equal((await vendor.unsafePost(route, { ...body, brief: 'Changed request' })).status, 409);
    assert.equal(calls.length, 1);
    assert.equal((await Ledger.findOne({ shopId, requestId: body.requestId })).settlement, 'consumed');
    output.headline = 'Free shipping';
    const rejected = { ...body, requestId: crypto.randomUUID() };
    assert.equal((await vendor.unsafePost(route, rejected)).status, 502);
    assert.equal((await Ledger.findOne({ shopId, requestId: rejected.requestId })).settlement, 'released');
    assert.equal(await Draft.countDocuments({ shop_id: shopId }), 0);
    assert.deepEqual(await Shop.findById(shopId).select('theme themeRevision').lean(), original);
    await setShopPlan({ shopId, plan: ctx.data.plans.beginner });
    assert.equal((await vendor.unsafePost(route, { ...body, requestId: crypto.randomUUID() })).status, 403);
    assert.equal(calls.length, 2);
});
