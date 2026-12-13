'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const config = require('../config/ai');
const Ledger = require('../models/AiGenerationRequest');
const Budget = require('../models/AiSpendBudget');

// The health path has only four reads. Keep provider dispatch and database
// connections out of these fixtures, including when configuration is disabled.
function fixture(t, { budget, outcomes = [], policy = true, staleOperations = 0 }) {
    t.mock.method(config, 'getAiConfig', () => ({
        provider: 'openai', model: 'gpt-synthetic', accountingVersion: 2, apiKey: 'fixture-only',
        spendingPolicy: policy ? { platformMicros: 900 } : null
    }));
    const query = value => ({
        select() { return this; },
        sort() { return this; },
        maxTimeMS() { return this; },
        lean: async () => value
    });
    t.mock.method(Ledger, 'aggregate', () => ({ option: async () => outcomes }));
    t.mock.method(Ledger, 'countDocuments', () => ({ maxTimeMS: async () => staleOperations }));
    t.mock.method(Ledger, 'findOne', () => query(null));
    t.mock.method(Budget, 'findById', key => {
        assert.equal(key, 'platform');
        return query(budget);
    });
    return require('../services/ai/aiHealthService').getAiHealth();
}

const held = { exposureMicros: 30, attempts: 3, unknown: 1, active: ['hidden-attempt-id'] };

test('PL-27 a persistent unknown handoff stays visible after the recent attempt window', async t => {
    const health = await fixture(t, { budget: held });
    assert.equal(health.state, 'needs_attention');
    assert.equal(health.spending.reviewRequired, true);
    assert.equal(health.spending.recordedUnknownOutcomes, 1);
    assert.equal(health.spending.inflightOrHeld, 1);
    assert.equal(health.spending.cumulativeExposureMicros, 30);
    assert.equal(health.unknownTokenAttempts, 0);
    assert.deepEqual(health.attempts, {});
    assert.equal(health.providerCost, null);
    assert.doesNotMatch(JSON.stringify(health), /hidden-attempt-id|fixture-only/);
});

test('PL-27 an unclosed slot survives telemetry loss and a later successful response', async t => {
    const health = await fixture(t, {
        budget: { ...held, unknown: 0 },
        outcomes: [{ _id: 'response', count: 1, reportedTokens: 15, unknownTokenAttempts: 0 }]
    });
    assert.equal(health.state, 'needs_attention');
    assert.equal(health.spending.reviewRequired, true);
    assert.equal(health.spending.recordedUnknownOutcomes, 0);
    assert.equal(health.spending.inflightOrHeld, 1);
    assert.equal(health.reportedTokens, 15);
});

test('PL-27 disabling the budget preserves the disabled state and pending review', async t => {
    const health = await fixture(t, { budget: held, policy: false });
    assert.equal(health.state, 'budget_disabled');
    assert.equal(health.spending.approvedCeilingMicros, null);
    assert.equal(health.spending.reviewRequired, true);
});

test('PL-27 a disabled budget still flags overdue operations before any paid admission', async t => {
    const health = await fixture(t, { budget: null, policy: false, staleOperations: 2 });
    assert.equal(health.state, 'budget_disabled');
    assert.equal(health.spending.reviewRequired, true);
    assert.equal(health.staleOperations, 2);
    assert.deepEqual(health.attempts, {});
    assert.equal(health.spending.inflightOrHeld, 0);
    assert.equal(health.spending.recordedUnknownOutcomes, 0);
    assert.equal(health.spending.cumulativeExposureMicros, 0);
    assert.equal(health.providerCost, null);
});

test('PL-27 recent unknown attempts independently require review without altering durable counts', async t => {
    const health = await fixture(t, {
        budget: { ...held, active: [], unknown: 0 },
        outcomes: [{ _id: 'unknown', count: 1, reportedTokens: 0, unknownTokenAttempts: 1 }]
    });
    assert.equal(health.state, 'needs_attention');
    assert.equal(health.spending.reviewRequired, true);
    assert.equal(health.attempts.unknown, 1);
    assert.equal(health.staleOperations, 0);
    assert.equal(health.spending.inflightOrHeld, 0);
    assert.equal(health.spending.recordedUnknownOutcomes, 0);
    assert.equal(health.spending.cumulativeExposureMicros, 30);
});

test('PL-27 cumulative exposure alone does not imply an unknown handoff', async t => {
    const health = await fixture(t, { budget: { ...held, unknown: 0, active: [] } });
    assert.equal(health.state, 'no_recent_attempts');
    assert.equal(health.spending.reviewRequired, false);
    assert.equal(health.spending.cumulativeExposureMicros, 30);
    assert.equal(health.providerCost, null);
});

test('PL-27 malformed durable telemetry is unavailable instead of assuming empty counters', async t => {
    const health = await fixture(t, { budget: { ...held, active: null } });
    assert.equal(health.state, 'telemetry_unavailable');
    assert.equal(health.spending, undefined);
    assert.equal(health.providerCost, null);
});
