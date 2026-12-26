import assert from 'node:assert/strict';
import test from 'node:test';
import { planUpdate } from '../src/pages/superadmin/planUpdate.js';

test('plan editor sends the server revision and edited limits without derived permissions or old pricing', () => {
    const before = { slug: 'pro', version: 0, monthlyPrice: 200, limits: { productCount: 500 },
        features: { sales: true, derived: false } };
    const after = { ...before, limits: { productCount: null }, features: { sales: false, derived: true } };
    const registry = [{ key: 'sales', editableCommercially: true }, { key: 'derived', editableCommercially: false }];
    assert.deepEqual(planUpdate(after, before, registry), { slug: 'pro', expectedVersion: 0,
        limits: { productCount: null }, features: { sales: false } });
    assert.throws(() => planUpdate({ ...after, version: 1 }, before, registry));
    assert.throws(() => planUpdate({ ...after, slug: 'growth' }, before, registry));
    assert.equal(planUpdate(before, before, registry), null);
    assert.equal(planUpdate({ ...before, monthlyPrice: 123.45 }, before, registry).monthlyPrice, 123.45);
});
