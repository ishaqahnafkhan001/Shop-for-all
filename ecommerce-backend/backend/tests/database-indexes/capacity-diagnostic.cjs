'use strict';

// Count earlier requests in the same tier and slot. A repeated shop
// contributes traffic but cannot be its own peer. Reset counts every wave.
function recordWave(wave, slotFor, scheduled, active) {
    const tiers = new Map(), repeats = new Map();
    let peers = 0, collisions = 0;
    for (const { shop } of wave) {
        const tier = shop.tier;
        if (!tiers.has(tier)) tiers.set(tier, { total: 0, slots: new Map() });
        const bucket = tiers.get(tier);
        if (!repeats.has(shop)) repeats.set(shop, { slot: slotFor(shop._id), count: 0 });
        const own = repeats.get(shop);
        const sameSlot = bucket.slots.get(own.slot) || 0;
        peers += bucket.total - own.count;
        collisions += sameSlot - own.count;
        bucket.total++;
        bucket.slots.set(own.slot, sameSlot + 1);
        own.count++;
        scheduled[tier].counts[own.slot]++;
        active.add(String(shop._id));
    }
    return { peers, collisions };
}

const positiveCount = value => Number.isSafeInteger(value) && value > 0;
const measured = value => Number.isFinite(value) && value >= 0;

// Evaluate only the mixed and ramp stages, all of which require every
// buyer to succeed. Preserve the original threshold order for CEILING.
function assess(row) {
    const invalid = [];
    if (!positiveCount(row.width) || !positiveCount(row.n) || row.width > row.n ||
        row.count !== row.n || (row.label === 'ramp-100' && (row.width !== 100 || row.n !== 100))) {
        invalid.push('requests');
    }
    if (!measured(row.minFreeMiB) || !measured(row.rssPeakMiB) || !row.rssPeakMiB) invalid.push('memory');
    if (!positiveCount(row.eventLoopMs?.count) || !measured(row.eventLoopMs?.p99)) invalid.push('eventLoop');
    if (!positiveCount(row.poolWaitMs?.n) || !measured(row.poolWaitMs?.p99) ||
        !positiveCount(row.maxInUse)) invalid.push('connections');
    if (!positiveCount(row.submitMs?.n) || row.submitMs.n !== row.n + row.httpRetries ||
        !measured(row.submitMs?.p95)) invalid.push('latency');
    if (!Number.isSafeInteger(row.httpRetries) || row.httpRetries < 0 ||
        !Number.isSafeInteger(row.retryExhaustions) || row.retryExhaustions < 0) invalid.push('retries');
    if (!measured(row.hostBusyPct) || row.hostBusyPct > 100) invalid.push('hostCpu');

    const reasons = [];
    if (row.minFreeMiB < 1200 || row.rssPeakMiB > 768) reasons.push('memory');
    if (row.eventLoopMs?.p99 > 250) reasons.push('eventLoop');
    if (row.poolWaitMs?.p99 > 500 || row.maxInUse >= 80) reasons.push('connections');
    if (row.submitMs?.p95 > 1500) reasons.push('latency');
    if (row.retryExhaustions) reasons.push('retries');
    if (row.hostBusyPct >= 95) reasons.push('hostCpu');
    if (invalid.length) reasons.push('invalidSamples');
    return { stage: row.label, width: row.width, reasons, invalid };
}

// Reconciliation can succeed after the ramp has stopped. A lower-width
// diagnostic, even with 100 individual purchases, cannot substitute for it.
function verdict(stages, skippedForQuota = null, incomplete = false) {
    const stop = stages.find(stage => stage.reasons.length);
    const target = stages.find(stage => stage.stage === 'ramp-100');
    const reasons = stop?.reasons.slice() || [];
    if (skippedForQuota) reasons.push('requestBudget');
    if (incomplete || (!target && !reasons.length)) reasons.push('incomplete');
    return {
        stage: stop?.stage ?? skippedForQuota ?? stages.at(-1)?.stage ?? null,
        reasons, stages,
        submissions100: !target ? 'SKIPPED' : reasons.length ? 'HELD' : 'OBSERVED',
        diagnosticOnly: true, staging: 'BLOCKED', production: 'BLOCKED'
    };
}

module.exports = { recordWave, assess, verdict };
