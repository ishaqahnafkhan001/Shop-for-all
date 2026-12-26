import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFinanceAmount, formatFinanceAmount } from '../src/utils/financeAmount.js';
import { isFinanceRole } from '../src/utils/platformAccess.js';

test('finance amounts are exact through the safe paisa range', () => {
    for (const [input, paisa] of [['0.49', 49], ['0.50', 50], ['10.49', 1049], ['10.5', 1050],
        ['1049', 104900], ['90071992547409.91', Number.MAX_SAFE_INTEGER]]) {
        assert.equal(parseFinanceAmount(input), paisa);
        assert.equal(parseFinanceAmount(formatFinanceAmount(paisa).slice(4)), paisa);
    }
    assert.equal(formatFinanceAmount(0), 'BDT 0.00');
    assert.equal(formatFinanceAmount(null), 'Unavailable');
    for (const invalid of ['0', '-0.49', '01', '1.', '.7', '1e3', '10.499', '90071992547409.92', null, 12]) {
        assert.equal(parseFinanceAmount(invalid), null);
    }
});

test('only billing or super admin roles can navigate to the separate COD lookup', () => {
    assert.equal(isFinanceRole({ role: 'BillingAdmin' }), true);
    assert.equal(isFinanceRole({ role: 'SuperAdmin' }), true);
    for (const role of ['VendorAdmin', 'VendorStaff', 'PlatformOps', 'SecurityAuditor', 'Customer', undefined]) {
        assert.equal(isFinanceRole({ role, platformPermissions: ['*'] }), false);
    }
});
