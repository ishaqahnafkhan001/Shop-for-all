'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { PLATFORM_ROLES } = require('../config/platformPermissions');
const { authorizePlanChange, RECENT_AUTH_MAX_AGE_MS } = require('../middlewares/platformAuthorization');

test('PL-10 mutation gate checks all platform roles, linked account and explicit recent authentication', () => {
    const authTime = Date.now();
    const actor = { role: 'BillingAdmin', accountId: 'account', _id: 'user', authTime };
    const check = (user, platformAuthTime) => {
        const res = { status(code) { this.code = code; return this; }, json() { return this.code; } };
        const req = { user: user && { ...user, sessionFormat: 2 }, platformAuthTime };
        if (user?._id && user.accountId && PLATFORM_ROLES.includes(user.role)) {
            require('../services/identity/access').bind(req);
        }
        return authorizePlanChange(req, res, () => 'changed');
    };
    assert.equal(check(null, authTime), 401);
    for (const role of [...PLATFORM_ROLES, 'VendorAdmin', 'Customer', 'Unknown', 'constructor', ['BillingAdmin']]) {
        assert.equal(check({ ...actor, role }, authTime),
            ['SuperAdmin', 'BillingAdmin'].includes(role) ? 'changed' : 403, String(role));
    }
    for (const key of ['accountId', '_id', 'authTime']) {
        assert.equal(check({ ...actor, [key]: null }, authTime), 403);
    }
    assert.equal(check(actor, undefined), 403);
    for (const value of [0, -1, NaN, Infinity, authTime + 60000, authTime - RECENT_AUTH_MAX_AGE_MS - 1]) {
        assert.equal(check({ ...actor, authTime: value }, value), 403);
    }
});
