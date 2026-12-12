'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const { createSupervisor } = require('../services/workers/supervisor');
const { hashRequest } = require('../services/ai/aiOperationIdentity');
const { readAiConfig } = require('../config/ai');

test('PL-19 PL-31 perpetual queue, failed scheduler and slow provider leave sibling timers independent', async t => {
    let queued = 0, scans = 0, mail = 0, failures = 0, clock = Date.now();
    let release;
    const blocker = new Promise(resolve => { release = resolve; });
    const supervisor = createSupervisor({
        clock: () => clock, warn: () => failures++,
        tasks: {
            queue: { every: 4, run: async () => { queued++; return true; }, drain: true },
            publication: { every: 5, run: async () => { scans++; } },
            mail: { every: 5, timeout: 100, run: async () => { mail++; await blocker; } },
            unavailable: { every: 2, run: async () => { throw new Error('synthetic outage'); } }
        }
    });
    supervisor.start();
    t.after(async () => { release(); await supervisor.stop(); });
    for (let i = 0; i < 100 && (failures < 3 || scans < 3 || queued < 3); i++) await delay(10);
    assert.ok(scans >= 3 && queued >= 3 && failures >= 3);
    assert.deepEqual(supervisor.snapshot().failing, ['unavailable']);
    clock += 150;
    assert.deepEqual(supervisor.snapshot().overdue, ['mail']);
    assert.equal(mail, 1);
    assert.equal(await supervisor.stop(10), false);
    assert.equal(supervisor.snapshot().ready, false);
    release();
    assert.equal(await supervisor.stop(200), true);
    const last = scans;
    await delay(20);
    assert.equal(scans, last);
});

test('PL-25 identity covers single, multiple, mixed and ordered images plus actor', () => {
    const file = data => ({ mimetype: 'image/png', buffer: Buffer.from(data) });
    const a = file('one'), b = file('two');
    const hash = (image, images, actor = 'a', order = [0, 1]) =>
        hashRequest({ user: { _id: actor }, body: { imageOrder: order }, files: { image, images } }, 'product.content');
    const before = hash([a], [a, b]);
    assert.equal(before, hash([a], [a, b]));
    for (const value of [hash([b], [a, b]), hash([a], [b, a]), hash([a], [a, b], 'a', [1, 0]),
        hash([a], [a, b], 'b'), hash([], [a, b])]) assert.notEqual(value, before);
});

test('PL-26 invalid disabled AI policy or model fails strict preflight but runtime remains disabled', () => {
    const path = require.resolve('../config/ai');
    const prior = { ...process.env };
    try {
        for (const bad of [{ AI_SPENDING_POLICY: '{' }, { OPENAI_MODEL: 'wrong model' }, { AI_TENANT_CONCURRENCY: 'bogus' }]) {
            assert.throws(() => readAiConfig(bad));
            process.env = { ...prior, ...bad, AI_ACCOUNTING_VERSION: '0' };
            delete require.cache[path];
            const config = require(path).getAiConfig();
            assert.equal(config.apiKey, '');
            assert.equal(config.accountingVersion, 0);
            assert.equal(config.invalid, true);
        }
    } finally {
        process.env = prior;
        delete require.cache[path];
    }
});
