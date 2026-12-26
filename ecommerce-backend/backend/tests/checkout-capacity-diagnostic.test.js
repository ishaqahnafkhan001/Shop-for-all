'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { recordWave, assess, verdict } = require('./database-indexes/capacity-diagnostic.cjs');

const row = {
    label: 'ramp-100', width: 100, n: 100, count: 100,
    minFreeMiB: 1200, rssPeakMiB: 768, eventLoopMs: { count: 1, p99: 250 },
    poolWaitMs: { n: 100, p99: 500 }, maxInUse: 79, submitMs: { n: 100, p95: 1500 },
    httpRetries: 0, retryExhaustions: 0, hostBusyPct: 94.99
};

test('CO-39 wave counters match pairwise comparison including repeated shops across tiers and waves', () => {
    const shops = Array.from({ length: 100 }, (_, i) => ({ _id: i, tier: i % 3 ? 'pro' : 'starter' }));
    const scheduled = () => ({ pro: { counts: Array(64).fill(0) }, starter: { counts: Array(64).fill(0) } });
    const expected = scheduled(), actual = scheduled(), active = new Set(), unique = new Set();
    for (const width of [2, 5, 10, 25, 50, 100]) {
        const wave = Array.from({ length: width }, (_, i) => ({ shop: shops[i % 7 ? i : 0] }));
        const slot = id => id % 4;
        let peers = 0, collisions = 0, calls = 0;
        for (const [i, { shop }] of wave.entries()) {
            unique.add(String(shop._id));
            expected[shop.tier].counts[slot(shop._id)]++;
            for (const prior of wave.slice(0, i)) {
                if (prior.shop === shop || shop.tier !== prior.shop.tier) continue;
                peers++;
                if (slot(prior.shop._id) === slot(shop._id)) collisions++;
            }
        }
        assert.deepEqual(recordWave(wave, id => { calls++; return slot(id); }, actual, active),
            { peers, collisions });
        assert.deepEqual(active, unique);
        assert.deepEqual(actual, expected);
        assert.equal(calls, new Set(wave.map(w => w.shop)).size);
    }
});

test('CO-39 capacity preserves stop boundaries and reports simultaneous reasons in original priority order', () => {
    assert.deepEqual(assess(row).reasons, []);
    const breach = assess({ ...row, minFreeMiB: 1199, eventLoopMs: { count: 1, p99: 251 },
        maxInUse: 80, submitMs: { n: 101, p95: 1501 }, httpRetries: 1, retryExhaustions: 1, hostBusyPct: 95 });
    assert.deepEqual(breach.reasons, ['memory', 'eventLoop', 'connections', 'latency', 'retries', 'hostCpu']);
    assert.deepEqual(assess({ ...row, rssPeakMiB: 769 }).reasons, ['memory']);
    assert.deepEqual(assess({ ...row, poolWaitMs: { n: 1, p99: 501 } }).reasons, ['connections']);
    assert.equal(verdict([breach]).submissions100, 'HELD');
});

test('CO-39 incomplete or nonfinite measurements cannot clear a capacity step', () => {
    for (const patch of [
        { hostBusyPct: NaN }, { minFreeMiB: Infinity }, { maxInUse: undefined }, { retryExhaustions: null },
        { eventLoopMs: { count: 0, p99: 0 } }, { poolWaitMs: null }, { submitMs: { n: 99, p95: 1 } },
        { count: 99 }, { width: 101 }, { width: 2 }
    ]) {
        const stage = assess({ ...row, ...patch });
        assert.ok(stage.invalid.length);
        assert.ok(stage.reasons.includes('invalidSamples'));
        assert.equal(verdict([stage]).submissions100, 'HELD');
    }
});

test('CO-39 lower-width completion, quota and interrupted reconciliation never qualify 100 submissions', () => {
    const mix = assess({ ...row, label: 'mix-100', width: 2, hostBusyPct: 100 });
    const result = verdict([mix, assess({ ...row, label: 'mix-2000', width: 2 })]);
    assert.equal(result.stage, 'mix-100');
    assert.deepEqual(result.reasons, ['hostCpu']);
    assert.equal(result.submissions100, 'SKIPPED');
    assert.deepEqual(verdict([], 'ramp-100').reasons, ['requestBudget']);
    assert.deepEqual(verdict([]).reasons, ['incomplete']);
    assert.equal(verdict([assess(row)], null, true).submissions100, 'HELD');
    const completed = verdict([assess(row)]);
    assert.equal(completed.submissions100, 'OBSERVED');
    assert.equal(completed.diagnosticOnly, true);
    assert.equal(completed.production, 'BLOCKED');
    assert.equal(completed.staging, 'BLOCKED');
});
