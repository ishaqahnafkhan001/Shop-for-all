'use strict';

process.env.OPENAI_API_KEY = 'synthetic-test-key';
process.env.OPENAI_MODEL = 'gpt-synthetic-test';
process.env.AI_ACCOUNTING_VERSION = '2';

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
