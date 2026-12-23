'use strict';

const { PLAN_ORDER } = require('../../config/subscriptionPlans');

const toPlain = value => value?.toObject ? value.toObject() : value || {};
const toDate = value => value && Number.isFinite(+new Date(value)) ? new Date(value) : null;
const planKey = value => String(value || '').trim().toLowerCase().replace(/[\s-]+/g, '_');

function getEffectivePlanRef({ subscription } = {}) {
    const sub = toPlain(subscription);
    const key = planKey(sub.activePlanSlug || sub.activePlanName || sub.planId?.slug);
    if (PLAN_ORDER.includes(key)) return key;
    if (['trialing', 'pending_approval'].includes(sub.status) &&
        ['', 'trial', 'free_trial', '14_day_trial'].includes(key)) return 'beginner';
    return null;
}

// A revision alone is not a term identity. Include deadlines, ownership,
// cancellation and the paid receipt to fence a previously selected worker row.
function termPredicate(sub) {
    return {
        _id: sub._id, shopId: sub.shopId, status: sub.status, __v: sub.__v ?? null,
        activePlanSlug: sub.activePlanSlug || '', planId: sub.planId || null,
        currentPeriodStart: sub.currentPeriodStart || null, currentPeriodEnd: sub.currentPeriodEnd || null,
        trialEndsAt: sub.trialEndsAt || null, graceEndsAt: sub.graceEndsAt || null,
        lastPaidInvoiceId: sub.lastPaidInvoiceId || null, cancelEffectiveAt: sub.cancelEffectiveAt || null
    };
}

function resolveSubscriptionAccess({ subscription, shop = null, now = new Date() } = {}) {
    const sub = toPlain(subscription);
    const current = toDate(now);
    const trialEndsAt = toDate(sub.trialEndsAt);
    const trialStart = toDate(sub.trialStartedAt);
    const paidStart = toDate(sub.currentPeriodStart || sub.activatedAt);
    const currentPeriodEnd = toDate(sub.currentPeriodEnd);
    const graceEndsAt = toDate(sub.graceEndsAt);
    const cancelEffectiveAt = toDate(sub.cancelEffectiveAt);
    const rawStatus = sub.status || 'missing';
    const legacy = rawStatus === 'pending_approval';
    const effectivePlan = getEffectivePlanRef({ subscription: sub });
    const paymentReviewStatus = legacy ? 'pending_approval' : (sub.paymentReviewStatus || 'none');
    const trial = Boolean(trialStart && trialStart <= current && trialEndsAt && trialStart < trialEndsAt);
    // Bounded legacy paid periods can predate the receipt field. A status
    // string, a pending purchase or a future end alone is never sufficient.
    const paid = Boolean(paidStart && paidStart <= current && currentPeriodEnd && paidStart < currentPeriodEnd);
    const paidActive = paid && currentPeriodEnd > current;
    const trialActive = trial && trialEndsAt > current;
    const cutoff = Boolean(sub.cancelEffectiveAt && (!cancelEffectiveAt || cancelEffectiveAt <= current));
    const independent = [sub.restrictions, shop?.restrictions].some(holds =>
        holds?.manual || holds?.security || holds?.verification) ||
        shop?.isActive === false || shop?.approvalStatus === 'Suspended' ||
        (rawStatus === 'suspended' && !sub.restrictions?.billing);
    let status = rawStatus;
    if (legacy) {
        status = paid && sub.activatedAt ? (paidActive ? 'active' : 'pending_approval_expired')
            : trialActive ? 'trialing' : 'pending_approval_expired';
    }
    if (status === 'trialing' && trialEndsAt && !trialActive) status = 'trial_expired';
    if (status === 'active' && !paidActive) status = 'period_expired';
    if (['past_due', 'grace'].includes(status) && (!graceEndsAt || graceEndsAt <= current)) status = 'grace_expired';
    if (cutoff) status = 'cancelled';
    const isTrialActive = status === 'trialing' && trialActive;
    const graceBase = rawStatus === 'past_due' ? (paid && currentPeriodEnd) : (trial && trialEndsAt);
    const grace = Boolean(['past_due', 'grace'].includes(status) && graceBase &&
        graceBase <= current && graceEndsAt && current < graceEndsAt);
    const isOperational = Boolean(current && effectivePlan && !independent && !sub.restrictions?.billing &&
        (isTrialActive || (status === 'active' && paidActive) || grace));

    return {
        effectivePlan, effectivePlanRef: effectivePlan, subscriptionStatus: status, rawSubscriptionStatus: rawStatus,
        paymentReviewStatus, isTrialActive, isOperational, independentRestriction: independent,
        trialEndsAt, currentPeriodEnd, graceEndsAt, cancelEffectiveAt,
        entitlementVersion: Math.max(0, Number(sub.entitlementVersion) || 0)
    };
}

// Additional commercial check only. Caller must verify actor, shop,
// ownership, existing order and operation-specific proof independently.
function allowsSubscriptionAction({ subscription, shop, now, action } = {}) {
    if (!subscription || (shop?._id && String(shop._id) !== String(subscription.shopId?._id || subscription.shopId))) return false;
    const access = resolveSubscriptionAccess({ subscription, shop, now });
    if (access.independentRestriction) return false;
    // Explicit cancellation retains the existing dispatch hold.
    if (action === 'fulfillment' && access.subscriptionStatus === 'cancelled') return false;
    if (['sale', 'operation'].includes(action)) return access.isOperational;
    if (!['billing', 'tracking', 'cancellation', 'return', 'refund', 'fulfillment'].includes(action)) return false;
    return ['active', 'pending_approval', 'trialing', 'grace', 'past_due', 'suspended', 'cancelled'].includes(access.rawSubscriptionStatus);
}

// This describes the plan worker only. Capacity, shop and permission checks
// still take place inside the transaction which admits the new listing.
function productQuotaState(subscription) {
    const status = subscription?.planWork?.status;
    if (status === 'failed') return 'failed';
    return ['pending', 'running'].includes(status) ? 'pending' : 'ready';
}

module.exports = { productQuotaState, getEffectivePlanRef, resolveSubscriptionAccess, allowsSubscriptionAction, termPredicate };
