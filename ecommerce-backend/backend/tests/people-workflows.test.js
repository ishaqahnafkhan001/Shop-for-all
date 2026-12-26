'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { getPublicTicketFields, prioritySupportFor, derivePriority } = require('../services/support/supportUtils');
const { notificationContent } = require('../services/billing/subscriptionEventHandlers');
const { SUBSCRIPTION_EVENTS } = require('../services/billing/subscriptionEvents');
const { staffPermissionsFor } = require('../services/identity/session');
const { getActivityLogCutoff } = require('../services/billing/activityLogRetentionService');

test('B09 staff session projection contains only the current grant and never grants a different role', () => {
    const permissions = { products: true, orders: false };
    assert.deepEqual(staffPermissionsFor('VendorStaff', permissions), { permissions });
    assert.deepEqual(staffPermissionsFor('VendorStaff', null), { permissions: {} });
    assert.deepEqual(staffPermissionsFor('VendorAdmin', permissions), {});
    assert.deepEqual(staffPermissionsFor('Customer', permissions), {});
});

test('B11 each quota crossing carries its own threshold even with the same observed usage', () => {
    const warning = threshold => notificationContent({
        type: threshold === 100 ? SUBSCRIPTION_EVENTS.QUOTA_REACHED : SUBSCRIPTION_EVENTS.QUOTA_WARNING,
        metadata: { resource: 'staff', threshold, usage: { used: 10, limit: 10 } }
    });
    for (const threshold of [80, 90, 100]) {
        assert.match(warning(threshold).message, new RegExp(threshold + '%'));
        assert.match(warning(threshold).message, /10\/10 staff/);
    }
    assert.equal(warning(100).severity, 'critical');
    assert.doesNotMatch(warning(undefined).message, /undefined|NaN/);
});

test('B12 priority support follows effective, operational entitlement without changing urgency', () => {
    assert.equal(getPublicTicketFields({ prioritySupport: true }).prioritySupport, true);
    const allowed = { plan: { prioritySupport: true }, shopOperational: true, isOperational: true };
    assert.equal(prioritySupportFor(allowed), true);
    for (const denial of [{ plan: {} }, { plan: { prioritySupport: false } }, { isOperational: false }, { shopOperational: false }]) {
        assert.equal(prioritySupportFor({ ...allowed, ...denial }), false);
    }
    const urgency = derivePriority({ category: 'products', requestedPriority: 'normal' });
    assert.equal(urgency, 'normal');
    assert.equal(getPublicTicketFields({ prioritySupport: true, priority: urgency }).prioritySupport, true);
    assert.equal(getPublicTicketFields({}).prioritySupport, false);
    assert.equal(derivePriority({ category: 'security', requestedPriority: 'normal' }), 'critical');
});

test('Pro retention uses a rolling 45-day cutoff with an inclusive lower bound', () => {
    const now = new Date('2026-12-21T09:30:00Z');
    const cutoff = getActivityLogCutoff(45, now);
    assert.equal(cutoff.toISOString(), '2026-11-06T09:30:00.000Z');
});
