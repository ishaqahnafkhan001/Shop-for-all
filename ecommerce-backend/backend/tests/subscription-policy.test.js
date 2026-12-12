'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { PLAN_ORDER } = require('../config/subscriptionPlans');
const { resolveSubscriptionAccess, allowsSubscriptionAction } = require('../services/billing/subscriptionAccessResolver');
const { amountInPaisa } = require('../services/billing/invoiceService');

const now = new Date('2026-12-12T06:00:00Z');
const yesterday = new Date(+now - 86400000);
const prior = new Date(+yesterday - 86400000);
const tomorrow = new Date(+now + 86400000);
const term = { shopId: 'A', status: 'active', activePlanSlug: 'starter', currentPeriodStart: yesterday, currentPeriodEnd: tomorrow };
const allowed = (changes, action = 'sale', shop = { _id: 'A' }) =>
    allowsSubscriptionAction({ subscription: { ...term, ...changes }, shop, now, action });

test('all supported tiers require bounded evidence and reject cancelled, pending-only and malformed terms', () => {
    for (const activePlanSlug of PLAN_ORDER) {
        const state = { activePlanSlug };
        assert.ok(allowed(state));
        assert.ok(allowed({ ...state, paymentReviewStatus: 'pending_approval' }));
        assert.ok(!allowed({ ...state, status: 'pending_approval' }));
        assert.ok(!allowed({ ...state, currentPeriodEnd: null }));
        assert.ok(!allowed({ ...state, currentPeriodStart: null }));
        assert.ok(!allowed({ ...state, currentPeriodStart: tomorrow }));
        assert.ok(!allowed({ ...state, currentPeriodEnd: now }));
        assert.ok(allowed({ ...state, cancelEffectiveAt: tomorrow }));
        assert.ok(!allowed({ ...state, cancelEffectiveAt: now }));
        assert.ok(!allowed({ ...state, status: 'cancelled' }));
        assert.ok(!allowed({ ...state, status: 'suspended', restrictions: { billing: true } }));
    }
    assert.equal(resolveSubscriptionAccess({ subscription: { ...term, activePlanSlug: 'pro-unknown' }, now }).effectivePlan, null);
    assert.ok(!allowed({ activePlanSlug: 'pro-unknown' }));
    assert.ok(!allowed({}, 'operation', { _id: 'B' }));
    assert.ok(!allowed({}, 'future-action'));
});

test('bounded trial and grace keep the original deadline and distinguish payment review', () => {
    const trial = { activePlanSlug: 'beginner', status: 'trialing', trialStartedAt: prior, trialEndsAt: yesterday,
        currentPeriodStart: null, currentPeriodEnd: null, pendingPlanSlug: 'pro', paymentReviewStatus: 'pending_approval' };
    assert.ok(!allowed(trial));
    assert.ok(allowed({ ...trial, trialEndsAt: tomorrow }));
    assert.ok(!allowed({ ...trial, trialEndsAt: null }));
    assert.ok(allowed({ ...trial, status: 'grace', graceEndsAt: tomorrow }));
    assert.ok(!allowed({ ...trial, status: 'grace', graceEndsAt: now }));
    assert.ok(allowed({ status: 'past_due', currentPeriodStart: prior, currentPeriodEnd: yesterday, graceEndsAt: tomorrow }));
    assert.ok(!allowed({ status: 'past_due', currentPeriodStart: prior, currentPeriodEnd: yesterday }));
});

test('obligation policy never grants new commerce, ignores no independent holds and denies unknown actions', () => {
    for (const state of [{ status: 'cancelled' }, { currentPeriodEnd: yesterday },
        { status: 'suspended', restrictions: { billing: true } }]) {
        for (const action of ['billing', 'tracking', 'cancellation', 'return', 'refund', 'fulfillment']) {
            assert.equal(allowed(state, action), !(state.status === 'cancelled' && action === 'fulfillment'));
            for (const hold of ['manual', 'security', 'verification']) {
                assert.ok(!allowed(state, action, { _id: 'A', restrictions: { [hold]: true } }));
                assert.ok(!allowed({ ...state, restrictions: { [hold]: true } }, action));
            }
        }
        assert.ok(!allowed(state));
        assert.ok(!allowed(state, 'operation'));
    }
});

test('billing entry uses the exact shared BDT parser', () => {
    for (const amount of [0, -1, true, '1.00000001', '1e3', ['10'], null, '', '01.2', NaN]) {
        assert.throws(() => amountInPaisa(amount));
    }
    assert.equal(amountInPaisa('99.99'), 9999);
});
