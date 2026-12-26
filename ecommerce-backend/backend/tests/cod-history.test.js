'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { discover } = require('../services/finance/historicalDiscovery');
const { synthetic } = require('../scripts/discover-cod-history');

test('read-only COD dry run covers historical gaps, without tenant data or references', () => {
    const input = synthetic();
    const before = structuredClone(input);
    const salt = Buffer.alloc(32, 9);
    const manifest = discover(input, salt);
    assert.deepEqual(input, before);
    assert.equal(manifest.mode, 'dry-run');
    assert.equal(manifest.plannedWrites, 0);
    assert.equal(manifest.cases.length, 4);
    assert.deepEqual(manifest.counts, {
        DELIVERED_WITHOUT_COLLECTION: 2, DUPLICATE_SETTLEMENT_REFERENCE: 2,
        LEGACY_PAYMENT_CLAIM: 1, MISSING_COD_LIABILITY: 1,
        ZERO_COLLECTION_SHIPMENT: 2, UNSUPPORTED_PAYMENT_METHOD: 1,
        CONFLICTING_PAYMENT_AMOUNT: 1, REFUND_INCONSISTENCY: 1,
        UNMATCHED_ORDER: 1, UNMATCHED_REMITTANCE: 1
    });
    assert.doesNotMatch(JSON.stringify(manifest), /legacy-old|example|synthetic|10\.49/i);
    assert.deepEqual(discover(input, salt), manifest);
    assert.notEqual(discover(input, Buffer.alloc(32, 1)).cases[0].token, manifest.cases[0].token);
    assert.throws(() => discover(input));
});

test('tenant scope, verified zero-value liability and unsupported repair mode', () => {
    const order = { _id: 'one', shop_id: 'a', status: 'Delivered', pricing: { total: 0 },
        payment: { method: 'COD', codLiabilityPaisa: 0 } };
    const shipment = { order_id: 'one', shop_id: 'a', amountPaisa: 0 };
    const inspect = fields => discover({ orders: [order], shipments: [shipment], ...fields }, Buffer.alloc(32, 2));
    assert.equal(inspect({}).cases.length, 0);
    order.pricing.total = 1;
    order.payment.codLiabilityPaisa = 100;
    const result = inspect({ balances: [{ order_id: 'one', shop_id: 'b', collectedPaisa: 100, remittedPaisa: 0, currency: 'BDT' }] });
    assert.equal(result.counts.DELIVERED_WITHOUT_COLLECTION, 1);
    assert.equal(result.counts.UNMATCHED_ORDER, 1);
    assert.equal(result.counts.ZERO_COLLECTION_SHIPMENT, 1);
    const run = flag => spawnSync(process.execPath, [require.resolve('../scripts/discover-cod-history'), flag],
        { windowsHide: true, encoding: 'utf8', env: { SystemRoot: process.env.SystemRoot || '' } });
    assert.equal(run('--apply').status, 1);
    const valid = run('--synthetic');
    assert.equal(valid.status, 0);
    assert.equal(JSON.parse(valid.stdout).plannedWrites, 0);
});
