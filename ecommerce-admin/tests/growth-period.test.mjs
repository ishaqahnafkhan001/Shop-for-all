import test from 'node:test';
import assert from 'node:assert/strict';
import { formatGrowthPeriod } from '../src/utils/growthPeriod.js';

const now = new Date('2026-12-21T09:00:00Z');
const from = '2026-12-18T18:00:00Z';

test('closed Dhaka dates exclude the next midnight, even at the month boundary', () => {
    assert.equal(formatGrowthPeriod({ from, to: '2026-12-20T18:00:00Z' }, now),
        'Asia/Dhaka · 19/12/2026 to 20/12/2026');
    assert.equal(formatGrowthPeriod({ from: '2026-10-31T18:00:00Z', to: '2026-11-30T18:00:00Z' }, now),
        'Asia/Dhaka · 01/11/2026 to 30/11/2026');
});

test('current day caveat starts only when a Dhaka instant today is included', () => {
    for (const to of ['2026-12-20T18:00:00.001Z', now]) {
        assert.equal(formatGrowthPeriod({ from, to }, now),
            'Asia/Dhaka · 19/12/2026 to 21/12/2026 · Current-day totals are partial.');
    }
});
