'use strict';

process.env.OPENAI_API_KEY = 'synthetic-test-key';
process.env.OPENAI_MODEL = 'gpt-synthetic-test';
process.env.AI_ACCOUNTING_VERSION = '2';
// Synthetic ceilings used solely by the isolated mocked SDK.
process.env.AI_SPENDING_POLICY = JSON.stringify({
    approved: true, model: 'gpt-synthetic-test', tenantMicros: 400, platformMicros: 500,
    tenantConcurrency: 8, platformConcurrency: 8, draftMicros: 3, repairMicros: 3, researchMicros: 5
});

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { Responses } = require('openai/resources/responses/responses');
const { createLaunchSafetyContext } = require('../helpers/launchSafetyHarness');
const Ledger = require('../../models/AiGenerationRequest');
const Usage = require('../../models/PlanUsage');
const { getAiHealth } = require('../../services/ai/aiHealthService');

const route = '/api/admin/products/ai/content-suggest';
const draft = JSON.stringify({ description: 'A cotton shirt for everyday wear.' });
const usage = { input_tokens: 9, output_tokens: 6, total_tokens: 15 };
const complete = (output_text = draft) => ({ status: 'completed', output_text, usage });
const fixture = async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shopId = ctx.data.shops.shopA._id;
    const vendor = ctx.vendorAClient();
    const input = (extra = {}) => ({
        title: 'Cotton shirt', category: 'Clothing', requestedSections: ['description'], requestId: randomUUID(), ...extra
    });
    return {
        input,
        submit: body => vendor.unsafePost(route, body),
        ledger: body => Ledger.findOne({ shopId, requestId: body.requestId }).lean(),
        quota: () => Usage.findOne({ shopId, metric: 'aiProductCreations' }).lean()
    };
};

test('partially templated product SEO releases the credit and replays the same field origins', async t => {
    const { input, submit, ledger, quota } = await fixture(t);
    const body = input({ title: 'Cup', requestedSections: ['seo'] });
    let calls = 0;
    t.mock.method(Responses.prototype, 'create', async () => {
        calls++;
        return complete(JSON.stringify({ seoTitle: 'Ceramic cup', seoDescription: '' }));
    });
    const result = await submit(body);
    assert.equal(result.body.success, true);
    assert.equal(result.body.meta.source, 'mixed');
    assert.deepEqual(result.body.meta.fallbackFields, ['seoDescription']);
    assert.deepEqual(result.body.meta.fieldOrigins, { seoTitle: 'provider', seoDescription: 'deterministic_fallback' });
    assert.equal(result.body.data.seoTitle, 'Ceramic cup');
    assert.ok(result.body.data.seoDescription.includes('Cup'));
    const row = await ledger(body);
    assert.equal(row.source, 'mixed');
    assert.equal(row.settlement, 'released');
    const replay = await submit(body);
    assert.equal(replay.body.replayed, true);
    assert.deepEqual(replay.body.meta.fieldOrigins, result.body.meta.fieldOrigins);
    assert.equal(calls, 1);
    assert.equal((await quota()).used, 0);
    assert.equal((await quota()).reserved, 0);
});

test('product AI accepts 500 multipart variants and distinguishes excess field and file sizes', async t => {
    const { submit } = await fixture(t);
    let calls = 0, prompt;
    t.mock.method(Responses.prototype, 'create', async request => {
        calls++;
        prompt = request.input[0].content[0].text;
        return complete(JSON.stringify({ seoTitle: 'Shirt', seoDescription: 'A shirt with multiple sizes.' }));
    });
    const multipart = () => {
        const form = new FormData();
        form.set('title', 'Shirt');
        form.set('requestedSections', '["seo"]');
        form.set('requestId', randomUUID());
        return form;
    };
    const form = multipart();
    const variants = Array.from({ length: 500 }, (_, i) => ({
        attributes: [{ name: 'Color', value: 'Color ' + Math.floor(i / 25) }, { name: 'Size', value: 'Size ' + (i % 25) }],
        status: 'active', stock: 1, priceOverride: 100
    }));
    form.set('variants', JSON.stringify(variants));
    assert.ok(Buffer.byteLength(form.get('variants')) > 16 * 1024);
    const rows = JSON.stringify(Array.from({ length: 20 }, (_, i) => ({
        title: 'বিবরণ ' + i, value: 'ক'.repeat(500)
    })));
    assert.ok(Buffer.byteLength(rows) > 16 * 1024);
    form.set('comments', rows);
    form.set('notesVisibility', 'public');
    form.set('specifications', rows);
    const result = await submit(form);
    assert.equal(result.body.success, true, JSON.stringify(result.body));
    assert.match(prompt, /Color 19/);
    assert.match(prompt, /বিবরণ 0/);
    assert.doesNotMatch(prompt, /বিবরণ 19/);
    assert.equal((prompt.match(/"stock":1/g) || []).length, 8);

    const field = multipart();
    field.set('variants', 'x'.repeat(1280 * 1024 + 1));
    const largeField = await submit(field);
    assert.equal(largeField.status, 400);
    assert.equal(largeField.body.errorCode, 'AI_FIELD_TOO_LARGE');
    assert.match(largeField.body.message, /variant/i);
    const tooManyNotes = multipart();
    tooManyNotes.set('comments', 'x'.repeat(48 * 1024 + 1));
    const largeNotes = await submit(tooManyNotes);
    assert.equal(largeNotes.status, 400);
    assert.equal(largeNotes.body.errorCode, 'AI_FIELD_TOO_LARGE');
    assert.match(largeNotes.body.message, /48 KiB/);
    const file = multipart();
    file.set('images', new Blob([Buffer.alloc(5 * 1024 * 1024 + 1)], { type: 'image/png' }), 'large.png');
    const largeFile = await submit(file);
    assert.equal(largeFile.status, 400);
    assert.equal(largeFile.body.errorCode, 'AI_IMAGE_TOO_LARGE');
    assert.match(largeFile.body.message, /5 MiB/);
    assert.equal(calls, 1);
});

test('PL-27 explicit research, schema writing and bounded quality repair claim independent budgets before dispatch', async t => {
    const { input, submit, ledger, quota } = await fixture(t);
    const body = input({ webSearchEnabled: true });
    const observations = [];
    t.mock.method(Responses.prototype, 'create', async (request, options) => {
        const row = await ledger(body);
        const attempt = row.attempts.at(-1);
        const account = await quota();
        observations.push({
            phase: attempt.phase, status: row.status, outcome: attempt.outcome,
            reserved: account.reserved, retries: options.maxRetries,
            budgeted: request.max_output_tokens === attempt.reservedOutputTokens &&
                (request.max_tool_calls || 0) === attempt.reservedToolCalls,
            hasTool: !!request.tools
        });
        if (request.tools) return { ...complete('NO_MATCH'), output: [{ type: 'web_search_call', status: 'completed' }] };
        return complete(observations.length === 2 ? '{}' : draft);
    });
    const result = await submit(body);
    assert.equal(result.status, 200);
    assert.equal(result.body.success, true);
    const phases = ['research', 'draft', 'repair'];
    assert.deepEqual(observations, phases.map(phase => ({
        phase, status: 'in_progress', outcome: 'unknown', reserved: 1,
        retries: 0, budgeted: true, hasTool: phase === 'research'
    })));
    assert.equal(result.body.meta.attemptCount, 3);
    const row = await ledger(body);
    assert.deepEqual(row.attemptBudget.map(step => step.phase), phases);
    assert.deepEqual(row.attempts.map(entry => entry.phase), phases);
    assert.equal(new Set(row.attempts.map(entry => entry.attemptId)).size, 3);
    assert.deepEqual(row.attempts.map(entry => entry.totalTokens), [15, 15, 15]);
    assert.deepEqual(row.attempts.map(entry => entry.reportedToolCalls), [1, 0, 0]);
    assert.equal((await getAiHealth()).reportedTokens, 45);
    assert.equal(row.settlement, 'consumed');
    assert.equal((await quota()).used, 1);
    assert.equal((await quota()).reserved, 0);
    assert.equal((await submit(body)).body.replayed, true);
    assert.equal((await submit({ ...body, webSearchEnabled: false })).status, 409);
    assert.equal(observations.length, 3);
});

test('PL-27 incomplete, refused and empty responses retain usage, release the credit and never trigger a second call', async t => {
    const { input, submit, ledger, quota } = await fixture(t);
    let next;
    const calls = [];
    t.mock.method(Responses.prototype, 'create', async request => {
        calls.push(request.tools ? 'research' : 'draft');
        return next;
    });
    for (const [response, expected, research] of [
        [{ ...complete(), status: 'incomplete' }, 'AI_RESPONSE_INCOMPLETE', false],
        [{ ...complete(), output: [{ type: 'message', content: [{ type: 'refusal' }] }] }, 'AI_RESPONSE_REFUSED', false],
        [complete(''), 'AI_RESPONSE_EMPTY', false],
        [{ ...complete(), status: 'incomplete' }, 'AI_RESPONSE_INCOMPLETE', true]
    ]) {
        next = response;
        const body = input({ webSearchEnabled: research });
        const result = await submit(body);
        assert.equal(result.body.success, false);
        assert.equal(result.body.providerCode, expected);
        const row = await ledger(body);
        assert.equal(row.settlement, 'released');
        assert.equal(row.attempts.length, 1);
        assert.equal(row.attempts[0].failureCode, expected);
        assert.equal(row.attempts[0].totalTokens, 15);
        assert.equal((await submit(body)).status, 409);
    }
    assert.deepEqual(calls, ['draft', 'draft', 'draft', 'research']);
    assert.equal((await getAiHealth()).reportedTokens, 60);
    assert.equal((await quota()).used, 0);
    assert.equal((await quota()).reserved, 0);
});

test('PL-27 missing, partial or incoherent usage and lost completion telemetry cannot authorize a repair', async t => {
    const { input, submit, ledger, quota } = await fixture(t);
    let calls = 0;
    t.mock.method(Responses.prototype, 'create', async () => {
        calls++;
        if (calls === 1) return { status: 'completed', output_text: '{}' };
        if (calls === 3) return { ...complete('{}'), usage: { output_tokens: 6, total_tokens: 15 } };
        if (calls === 4) return { ...complete('{}'), usage: { ...usage, total_tokens: 5 } };
        return complete('{}');
    });
    const update = Ledger.updateOne;
    t.mock.method(Ledger, 'updateOne', function (filter, mutation, ...args) {
        if (calls === 2 && mutation.$set?.['attempts.$']) throw new Error('Synthetic telemetry loss');
        return update.call(this, filter, mutation, ...args);
    });
    for (let iteration = 1; iteration <= 4; iteration++) {
        const body = input();
        const result = await submit(body);
        assert.equal(calls, iteration);
        assert.equal(result.body.meta.attemptCount, 1);
        assert.equal(result.body.meta.source, 'deterministic_fallback');
        const row = await ledger(body);
        assert.equal(row.attempts.length, 1);
        assert.equal(row.attempts[0].totalTokens, iteration === 3 ? 15 : null);
        assert.equal(row.attempts[0].outcome, iteration === 2 ? 'unknown' : 'response');
        assert.equal(row.settlement, 'released');
    }
    assert.equal((await quota()).used, 0);
    assert.equal((await quota()).reserved, 0);
    assert.equal((await getAiHealth()).unknownTokenAttempts, 3);
});

test('PL-27 a refused ledger claim fails closed before the SDK and cannot debit tenant quota', async t => {
    const { input, submit, ledger, quota } = await fixture(t);
    let calls = 0;
    t.mock.method(Responses.prototype, 'create', async () => { calls++; return complete(); });
    const update = Ledger.updateOne;
    t.mock.method(Ledger, 'updateOne', function (filter, mutation, ...args) {
        if (mutation.$push?.attempts) return Promise.resolve({ modifiedCount: 0 });
        return update.call(this, filter, mutation, ...args);
    });
    const body = input();
    const result = await submit(body);
    assert.equal(result.body.providerCode, 'AI_ATTEMPT_NOT_AUTHORIZED');
    assert.equal(calls, 0);
    const row = await ledger(body);
    assert.equal(row.attempts?.length || 0, 0);
    assert.equal(row.settlement, 'released');
    assert.equal((await quota()).used, 0);
    assert.equal((await quota()).reserved, 0);
});

test('PL-25 real multipart replay rejects changed or reordered image bytes before provider dispatch', async t => {
    const { input, submit } = await fixture(t);
    const sharp = require('sharp');
    const make = background => sharp({ create: { width: 8, height: 8, channels: 3, background } }).png().toBuffer();
    const red = await make('red'), blue = await make('blue');
    const body = input();
    const form = (a, b) => {
        const data = new FormData();
        for (const [key, value] of Object.entries(body)) data.append(key, typeof value === 'string' ? value : JSON.stringify(value));
        for (const file of [a, b]) data.append('images', new Blob([file], { type: 'image/png' }), 'fixture.png');
        return data;
    };
    let calls = 0;
    t.mock.method(Responses.prototype, 'create', async () => { calls++; return complete(); });
    const first = await submit(form(red, blue));
    assert.equal(first.status, 200, first.body?.code);
    assert.equal((await submit(form(red, blue))).body.replayed, true);
    for (const value of [form(blue, red), form(red, red)]) {
        const conflict = await submit(value);
        assert.equal(conflict.status, 409);
        assert.equal(conflict.body.code, 'AI_REQUEST_INPUT_CONFLICT');
    }
    assert.equal(calls, 1);
});

test('PL-27 cumulative platform and tenant ceilings, unknown concurrency and rollback use separate durable counters', async t => {
    const { data } = await createLaunchSafetyContext(t);
    const { admitSpend, settleSpend } = require('../../services/ai/spendBudget');
    const Budget = require('../../models/AiSpendBudget');
    const { shopA, shopB } = data.shops;
    const policy = { ...require('../../config/ai').getAiConfig().spendingPolicy,
        tenantMicros: 6, platformMicros: 9, tenantConcurrency: 1, platformConcurrency: 2 };
    const attempt = () => ({ attemptId: randomUUID(), phase: 'draft', model: policy.model });
    const claim = async () => true;
    const dispatch = (shop, input) => admitSpend({ shopId: shop._id, policy, attempt: input, claim });
    const finish = (shop, input, outcome) => settleSpend({ shopId: shop._id, attempt: { ...input, outcome }, record: async () => true });
    const denied = { code: 'AI_BUDGET_UNAVAILABLE' };
    await assert.rejects(admitSpend({ shopId: shopA._id, policy: null, attempt: attempt(), claim }), denied);
    await assert.rejects(admitSpend({ shopId: shopA._id, policy, attempt: attempt(), claim: async () => {
        throw new Error('Lost ledger claim');
    } }), /Lost ledger claim/);
    assert.equal((await Budget.findById('platform')).exposureMicros, 0);
    const a = [attempt(), attempt()];
    const results = await Promise.allSettled(a.map(value => dispatch(shopA, value)));
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
    await finish(shopA, a[results.findIndex(r => r.status === 'fulfilled')], 'failed');
    const next = attempt();
    await dispatch(shopA, next);
    await finish(shopA, next, 'response');
    await assert.rejects(dispatch(shopA, attempt()), denied);
    assert.equal((await Budget.findById('platform')).exposureMicros, 6);
    const b = attempt();
    await dispatch(shopB, b);
    await finish(shopB, b, 'unknown');
    const blocked = await Budget.findById('platform');
    assert.deepEqual([...blocked.active], [b.attemptId]);
    assert.equal(blocked.unknown, 1);
    assert.equal(blocked.exposureMicros, 9);
    assert.equal(blocked.attempts, 3);
    await assert.rejects(dispatch(shopB, attempt()), denied);
    assert.equal((await Budget.findById('tenant:' + shopB._id)).attempts, 1);
});

test('PL-27 missing usage and billable failed response consume full conservative exposure without consuming success credits', async t => {
    const { input, submit, quota, ledger } = await fixture(t);
    const Budget = require('../../models/AiSpendBudget');
    t.mock.method(Responses.prototype, 'create', async () => ({ status: 'incomplete' }));
    const body = input();
    await submit(body);
    const record = await ledger(body);
    assert.equal(record.attempts[0].reservedMicros, 3);
    assert.equal(record.attempts[0].totalTokens, null);
    assert.equal((await Budget.findById('platform')).exposureMicros, 3);
    assert.equal((await Budget.findById('tenant:' + record.shopId)).exposureMicros, 3);
    assert.equal((await quota()).used, 0);
});

test('PL-27 platform settings surface held budget after the 24-hour attempt window', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const Budget = require('../../models/AiSpendBudget');
    const shopId = ctx.data.shops.shopA._id;
    const old = new Date(Date.now() - 25 * 3600000);
    const attemptId = randomUUID();
    await Ledger.create({
        shopId, requestId: randomUUID(), feature: 'product.content', accountingVersion: 2, createdAt: old,
        status: 'failed', settlement: 'released', receiptPrunedAt: old, providerOutcome: 'unknown',
        attempts: [{ attemptId, provider: 'openai', startedAt: old, endedAt: old, outcome: 'unknown', reservedMicros: 3 }]
    });
    await Budget.create({ _id: 'platform', active: [attemptId], unknown: 1, attempts: 1, exposureMicros: 3 });
    const before = await Budget.findById('platform').lean();
    const path = '/api/super-admin/settings';
    assert.equal((await ctx.vendorAClient().get(path)).status, 403);
    const response = await ctx.superAdminClient().get(path);
    assert.equal(response.status, 200);
    const health = response.body.data.aiHealth;
    assert.equal(health.state, 'needs_attention');
    assert.equal(health.spending.reviewRequired, true);
    assert.equal(health.spending.recordedUnknownOutcomes, 1);
    assert.equal(health.spending.inflightOrHeld, 1);
    assert.deepEqual(health.attempts, {});
    assert.equal(health.unknownTokenAttempts, 0);
    assert.equal(health.reportedTokens, 0);
    assert.equal(health.lastAttemptAt, null);
    assert.equal(health.providerCost, null);
    assert.equal(JSON.stringify(health).includes(attemptId), false);
    assert.deepEqual(await Budget.findById('platform').lean(), before);
});
