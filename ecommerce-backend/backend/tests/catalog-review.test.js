'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { productQuotaState } = require('../services/billing/subscriptionAccessResolver');
const { manualAdjustmentFilter, restockLabel } = require('../services/inventoryQuantity');

test('product quota status exposes only the worker gate, never a lease or operation id', () => {
    for (const status of ['pending', 'running', 'failed']) {
        assert.equal(productQuotaState({ planWork: { status, operationId: 'private' } }),
            status === 'failed' ? 'failed' : 'pending');
    }
    assert.equal(productQuotaState({ planWork: { status: 'completed' } }), 'ready');
    assert.equal(productQuotaState({}), 'ready');
});

test('manual movements include operator restocks, excluding opening and purchase receipts', () => {
    const restock = { type: 'RESTOCK', user: 'staff', idempotencyKey: 'action', change: 10 };
    assert.equal(restockLabel(restock), 'Manual restock');
    for (const reason of ['product_opening', 'csv_opening']) {
        assert.equal(restockLabel({ ...restock, reason, referenceId: 'product' }), 'Opening stock');
    }
    assert.equal(restockLabel({ referenceId: 'purchase' }), 'Product stock added');
    assert.deepEqual(manualAdjustmentFilter(), { $or: [
        { type: 'MANUAL' },
        { type: 'RESTOCK', referenceId: null, user: { $type: 'objectId' }, idempotencyKey: { $type: 'string' } }
    ] });
});
