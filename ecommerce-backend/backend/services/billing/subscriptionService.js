const Shop = require('../../models/Shop');
const Subscription = require('../../models/Subscription');
const { randomUUID } = require('node:crypto');
const { runCriticalGovernanceAction } = require('../platformAuditOutboxService');
const { PLAN_ORDER, TRIAL_DAYS } = require('../../config/subscriptionPlans');
const { SUBSCRIPTION_EVENTS, emitSubscriptionEvent } = require('./subscriptionEvents');
const { termPredicate } = require('./subscriptionAccessResolver');
const { getPlanSlug, requirePurchasablePlan } = require('./billingPlanService');

const GRACE_DAYS = 3;
const BILLING_SUSPENSION_REASON = 'Billing trial or subscription expired. Payment verification is required.';

const addDays = (date, days) => {
    const copy = new Date(date);
    copy.setDate(copy.getDate() + days);
    return copy;
};

const isBillingSuspension = record => record?.restrictions?.billing === true;

const queryWithSession = (query, session) => (session ? query.session(session) : query);

const isShopRecord = (value) => Boolean(
    value &&
    typeof value === 'object' &&
    value._id &&
    (
        typeof value.toObject === 'function' ||
        Object.prototype.hasOwnProperty.call(value, 'shopName') ||
        Object.prototype.hasOwnProperty.call(value, 'plan')
    )
);

const getShopDocument = async (shopOrId, session) => {
    if (isShopRecord(shopOrId)) return shopOrId;
    return queryWithSession(Shop.findById(shopOrId), session);
};

const getCurrentSubscriptionForShop = async (shopId, options = {}) => {
    return queryWithSession(
        Subscription.findOne({ shopId }).sort({ createdAt: -1 }),
        options.session
    );
};

const DEFAULT_TRIAL_PLAN = 'beginner';

// OTP delivery checks availability without touching sales counters. At
// enrollment the same checks hold both definitions against edits or retirement.
async function selectTrialPlans({ selectedPlanSlug = '', selectedPlanId = '' }, session = null) {
    const invalid = () => Object.assign(new Error('Plan is unavailable.'), { code: 'PLAN_UNAVAILABLE', statusCode: 409 });
    if (typeof selectedPlanSlug !== 'string' || typeof selectedPlanId !== 'string') throw invalid();
    const slug = selectedPlanSlug.trim().toLowerCase();
    const id = selectedPlanId.trim().toLowerCase();
    if ((slug && !PLAN_ORDER.includes(slug)) || (id && !/^[a-f0-9]{24}$/.test(id))) throw invalid();
    const fence = session !== null;
    const effectiveTrialPlan = await requirePurchasablePlan(DEFAULT_TRIAL_PLAN, session, fence);
    const intendedPlanRef = id || slug || DEFAULT_TRIAL_PLAN;
    const intendedPlan = intendedPlanRef === DEFAULT_TRIAL_PLAN || intendedPlanRef === String(effectiveTrialPlan._id)
        ? effectiveTrialPlan
        : await requirePurchasablePlan(intendedPlanRef, session, fence);
    if (slug && intendedPlan.slug !== slug) throw invalid();
    return { effectiveTrialPlan, intendedPlan };
}

const createTrialForShop = async (shopOrId, options = {}) => {
    const { session, now = new Date() } = options;
    const shop = await getShopDocument(shopOrId, session);
    if (!shop) throw new Error('Shop not found');

    const existing = await getCurrentSubscriptionForShop(shop._id, { session });
    if (existing) return existing;

    if (!session?.inTransaction()) throw new Error('Trial creation requires a transaction.');
    const { effectiveTrialPlan, intendedPlan } = await selectTrialPlans({
        selectedPlanSlug: options.selectedPlanSlug || options.intendedPlanSlug ||
            (options.intendedPlanId ? '' : options.intendedPlanName || shop.plan?.intendedPlanSlug || shop.plan?.intendedPlanName),
        selectedPlanId: options.intendedPlanId ? String(options.intendedPlanId) : ''
    }, session);
    const trialPlanDetails = effectiveTrialPlan;
    const savedTrialEnd = shop.plan?.trialEndsAt;
    const trialEndsAt = savedTrialEnd || addDays(now, TRIAL_DAYS);

    const [subscription] = await Subscription.create([{
        shopId: shop._id,
        planId: effectiveTrialPlan._id,
        activePlanName: effectiveTrialPlan.name,
        activePlanSlug: effectiveTrialPlan.slug,
        intendedPlanId: intendedPlan._id,
        intendedPlanName: intendedPlan.name,
        intendedPlanSlug: intendedPlan.slug,
        status: 'trialing',
        billingCycle: 'monthly',
        trialStartedAt: now,
        trialEndsAt
    }], { session });

    await queryWithSession(
        Shop.updateOne(
            { _id: shop._id },
            {
                $set: {
                    'plan.name': 'Trial',
                    'plan.status': 'Trialing',
                    'plan.trialEndsAt': trialEndsAt,
                    'plan.productLimit': trialPlanDetails?.limits?.productCount ??
                        trialPlanDetails?.productLimit ??
                        shop.plan?.productLimit ??
                        25,
                    'plan.activePlanName': effectiveTrialPlan.name,
                    'plan.activePlanSlug': effectiveTrialPlan.slug,
                    'plan.intendedPlanName': intendedPlan.name,
                    'plan.intendedPlanSlug': intendedPlan.slug
                }
            }
        ),
        session
    );

    return subscription;
};

const markPendingApproval = async ({
    subscription,
    subscriptionId,
    planId,
    planName = '',
    planSlug = '',
    billingCycle = 'monthly',
    invoiceId = null,
    req = null,
    session = null,
    deferEvents = false
}) => {
    const current = subscription || await Subscription.findById(subscriptionId).session(session);
    if (!current) throw new Error('Subscription not found');
    const previous = {
        status: current.status,
        paymentReviewStatus: current.paymentReviewStatus || 'none',
        pendingPlanSlug: current.pendingPlanSlug || '',
        pendingPlanName: current.pendingPlanName || ''
    };

    current.paymentReviewStatus = 'pending_approval';
    current.paymentReviewStartedAt = new Date();
    current.paymentReviewCompletedAt = null;
    current.pendingPlanId = planId || null;
    current.pendingPlanName = planName || '';
    current.pendingPlanSlug = planSlug || getPlanSlug(planName || 'Starter');
    current.pendingBillingCycle = billingCycle || current.billingCycle || 'monthly';
    current.lastInvoiceId = invoiceId || current.lastInvoiceId || null;
    await current.save({ session });

    const eventPayload = {
        req,
        shopId: current.shopId,
        subscriptionId: current._id,
        planKey: current.activePlanSlug || DEFAULT_TRIAL_PLAN,
        oldValue: previous,
        newValue: {
            status: current.status,
            paymentReviewStatus: current.paymentReviewStatus,
            pendingPlanSlug: current.pendingPlanSlug,
            pendingPlanName: current.pendingPlanName,
            billingCycle: current.billingCycle
        },
        affectedResources: ['subscription', 'payment_approval'],
        metadata: { notifyVendor: false }
    };
    if (deferEvents) current.$locals.deferredSubscriptionEvent = { eventType: SUBSCRIPTION_EVENTS.SUBSCRIPTION_CHANGED, eventPayload };
    else await emitSubscriptionEvent(SUBSCRIPTION_EVENTS.SUBSCRIPTION_CHANGED, eventPayload);

    return current;
};

const ensureSubscriptionExists = async (shopOrId, options = {}) => {
    const { session } = options;
    const shop = await getShopDocument(shopOrId, session);
    if (!shop) throw new Error('Shop not found');

    const existing = await getCurrentSubscriptionForShop(shop._id, { session });
    if (existing) return existing;

    // Never mint a commercial term on a read, or infer paid history from
    // the shop display projection. Only registration creates a trial.
    throw Object.assign(new Error('Subscription missing. Controlled review is required.'), {
        code: 'SUBSCRIPTION_REVIEW_REQUIRED', statusCode: 409
    });
};

const activateSubscription = async ({
    subscription, purchasedPlan,
    subscriptionId,
    planId,
    billingCycle = 'monthly',
    invoiceId = null,
    req = null,
    now = new Date(),
    session = null,
    deferEvents = false
}) => {
    const current = subscription || await Subscription.findById(subscriptionId).session(session || null);
    if (!current) throw new Error('Subscription not found');
    if (
        current.status === 'active' &&
        invoiceId &&
        String(current.lastPaidInvoiceId || '') === String(invoiceId)
    ) {
        return current;
    }
    const previous = {
        status: current.status,
        paymentReviewStatus: current.paymentReviewStatus || 'none',
        planKey: current.activePlanSlug || current.pendingPlanSlug || '',
        planName: current.activePlanName || current.pendingPlanName || '',
        currentPeriodEnd: current.currentPeriodEnd || null,
        hadActiveSubscription: Boolean(current.activatedAt || current.currentPeriodStart)
    };

    if (!session?.inTransaction() || !invoiceId || !purchasedPlan ||
        String(planId) !== String(purchasedPlan._id) ||
        String(current.lastInvoiceId) !== String(invoiceId) ||
        current.pendingPlanEffectiveAt || current.cancelEffectiveAt ||
        current.status === 'cancelled' || current.paymentReviewStatus !== 'pending_approval') {
        throw new Error('A current, validated invoice transaction is required.');
    }
    const plan = { ...purchasedPlan, id: purchasedPlan._id };

    const periodDays = billingCycle === 'yearly' ? 365 : 30;
    current.planId = plan.id || null;
    current.activePlanName = plan.name;
    current.activePlanSlug = plan.slug;
    current.status = 'active';
    current.paymentReviewStatus = 'approved';
    current.paymentReviewCompletedAt = now;
    current.billingCycle = billingCycle;
    const paidThrough = current.currentPeriodEnd && new Date(current.currentPeriodEnd);
    // Preserve the purchased end even when an expiry transition won
    // the race after this verifier took its approval timestamp.
    const started = current.currentPeriodStart || current.activatedAt;
    const carriesPaidDays = ['active', 'past_due', 'suspended'].includes(previous.status) &&
        started && started <= now && paidThrough > now;
    const periodBase = carriesPaidDays ? paidThrough : now;
    current.currentPeriodStart = periodBase > now ? current.currentPeriodStart || now : now;
    current.currentPeriodEnd = addDays(periodBase, periodDays);
    current.activatedAt = current.activatedAt || now;
    current.lastPaidInvoiceId = invoiceId || current.lastPaidInvoiceId;
    current.pendingBillingCycle = '';
    current.$locals.purchasedPeriod = { start: periodBase, end: current.currentPeriodEnd };
    current.pendingPlanId = null;
    current.pendingPlanName = '';
    current.pendingPlanSlug = '';
    current.pendingPlanEffectiveAt = null;
    current.set('restrictions.billing', false);
    current.suspendedFrom = undefined;
    if (previous.planKey !== plan.slug) {
        current.planWork = require('./subscriptionReconciliationService').createPlanWork({
            plan, reconciliationType: 'plan_change', operationId: randomUUID()
        });
    }
    current.graceEndsAt = undefined;
    current.suspendedAt = undefined;
    current.suspensionReason = '';
    current.lastInvoiceId = invoiceId || current.lastInvoiceId || null;
    current.entitlementVersion = Math.max(0, Number(current.entitlementVersion) || 0) + 1;
    await current.save({ session });

    const projected = await Shop.updateOne({ _id: current.shopId }, { $set: {
        'plan.name': plan.name,
        'plan.status': 'Active',
        'plan.renewsAt': current.currentPeriodEnd,
        'plan.productLimit': plan.limits.productCount,
        'plan.activePlanName': plan.name,
        'plan.activePlanSlug': plan.slug
    } }, { session });
    if (!projected.matchedCount) throw new Error('Subscription shop missing.');

    const previousPlanIndex = PLAN_ORDER.indexOf(previous.planKey);
    const nextPlanIndex = PLAN_ORDER.indexOf(current.activePlanSlug);
    let eventType = SUBSCRIPTION_EVENTS.SUBSCRIPTION_CHANGED;
    if (previous.status === 'trialing' || (
        previous.paymentReviewStatus === 'pending_approval' &&
        !previous.hadActiveSubscription
    )) {
        eventType = SUBSCRIPTION_EVENTS.TRIAL_CONVERTED;
    } else if (previous.status === 'active' && previous.planKey === current.activePlanSlug) {
        eventType = SUBSCRIPTION_EVENTS.SUBSCRIPTION_RENEWED;
    } else if (previousPlanIndex >= 0 && nextPlanIndex > previousPlanIndex) {
        eventType = SUBSCRIPTION_EVENTS.PLAN_UPGRADED;
    } else if (previousPlanIndex >= 0 && nextPlanIndex < previousPlanIndex) {
        eventType = SUBSCRIPTION_EVENTS.PLAN_DOWNGRADED;
    }

    const eventPayload = {
        req,
        shopId: current.shopId,
        subscriptionId: current._id,
        planKey: current.activePlanSlug,
        oldValue: previous,
        newValue: {
            status: current.status,
            planKey: current.activePlanSlug,
            planName: current.activePlanName,
            billingCycle,
            currentPeriodEnd: current.currentPeriodEnd
        },
        affectedResources: ['subscription', 'plan', 'features', 'quotas'],
        metadata: { billingCycle, invoiceId: current.lastInvoiceId || null }
    };
    if (deferEvents) {
        current.$locals.deferredSubscriptionEvent = { eventType, eventPayload };
    } else {
        await emitSubscriptionEvent(eventType, eventPayload);
    }

    return current;
};

const returnToTrialOrPastDueAfterRejection = async (subscription, options = {}) => {
    const now = options.now || new Date();
    const previous = {
        status: subscription.status,
        paymentReviewStatus: subscription.paymentReviewStatus || 'none',
        pendingPlanSlug: subscription.pendingPlanSlug || '',
        pendingPlanName: subscription.pendingPlanName || ''
    };
    if (subscription.pendingPlanEffectiveAt) throw new Error('Conflicting scheduled change requires review.');
    subscription.pendingPlanId = null;
    subscription.pendingPlanName = '';
    subscription.pendingPlanSlug = '';
    subscription.pendingBillingCycle = '';
    subscription.paymentReviewStatus = 'rejected';
    subscription.paymentReviewCompletedAt = now;

    // Payment rejection is a review result, never a new trial or grace term.
    await subscription.save({ session: options.session });
    const eventPayload = {
        req: options.req || null,
        shopId: subscription.shopId,
        subscriptionId: subscription._id,
        planKey: subscription.activePlanSlug || DEFAULT_TRIAL_PLAN,
        oldValue: previous,
        newValue: { status: subscription.status, pendingPlanSlug: '', graceEndsAt: subscription.graceEndsAt || null },
        reason: options.reason || 'Payment rejected',
        affectedResources: ['subscription', 'payment_approval'],
        metadata: { notifyVendor: false }
    };
    if (options.deferEvents) {
        subscription.$locals.deferredSubscriptionEvent = {
            eventType: SUBSCRIPTION_EVENTS.SUBSCRIPTION_CHANGED,
            eventPayload
        };
    } else {
        await emitSubscriptionEvent(SUBSCRIPTION_EVENTS.SUBSCRIPTION_CHANGED, eventPayload);
    }
    return subscription;
};

const emitDeferredSubscriptionEvent = async (subscription) => {
    const deferred = subscription?.$locals?.deferredSubscriptionEvent;
    if (!deferred) return null;
    delete subscription.$locals.deferredSubscriptionEvent;
    return emitSubscriptionEvent(deferred.eventType, deferred.eventPayload);
};

async function applyDeadline(sub, next, { now = new Date(), req = null } = {}) {
    const expected = {
        grace: ['trialing', 'pending_approval'], past_due: ['active', 'pending_approval'],
        suspended: ['past_due', 'grace'], cancelled: ['active', 'trialing', 'past_due', 'grace', 'suspended']
    };
    if (!expected[next]?.includes(sub.status)) return null;
    const deadline = next === 'grace' ? sub.trialEndsAt : next === 'past_due' ? sub.currentPeriodEnd
        : next === 'cancelled' ? sub.cancelEffectiveAt : sub.graceEndsAt;
    if (!deadline || !(deadline <= now)) return null;
    const changes = { status: next };
    if (['grace', 'past_due'].includes(next)) {
        const start = next === 'grace' ? sub.trialStartedAt : sub.currentPeriodStart || sub.activatedAt;
        if (!start || !(start < deadline)) throw new Error('Term evidence requires review.');
        // Anchor the existing three-day window to the contractual deadline.
        changes.graceEndsAt = addDays(deadline, GRACE_DAYS);
        if (changes.graceEndsAt <= now) changes.status = 'suspended';
    }
    if (changes.status === 'suspended') {
        changes['restrictions.billing'] = true;
        changes.suspendedAt = now;
        changes.suspensionReason = BILLING_SUSPENSION_REASON;
    }
    if (next === 'cancelled') changes.cancelledAt = deadline;
    let result;
    try {
        result = await runCriticalGovernanceAction({
            mutate: async session => {
                const updated = await Subscription.findOneAndUpdate(termPredicate(sub), {
                    $set: changes, $inc: { entitlementVersion: 1, __v: 1 }
                }, { returnDocument: 'after', session, runValidators: true });
                if (!updated) throw Object.assign(new Error('Term changed.'), { code: 'STALE_TERM' });
                const projected = await Shop.updateOne({ _id: updated.shopId }, {
                    $set: { 'plan.status': next === 'cancelled' ? 'Cancelled' : 'PastDue' }
                }, { session });
                if (!projected.matchedCount) throw new Error('Subscription shop missing.');
                return updated;
            },
            audit: updated => ({
                req, action: 'billing.term_' + updated.status, entityType: 'Subscription', entityId: sub._id,
                shop_id: sub.shopId, message: 'Subscription deadline reached',
                metadata: { previousStatus: sub.status, newStatus: updated.status, previousPeriodEnd: deadline }
            })
        });
    } catch (err) {
        if (err.code === 'STALE_TERM') return null;
        throw err;
    }
    const type = next === 'cancelled' ? SUBSCRIPTION_EVENTS.SUBSCRIPTION_CANCELLED :
        next === 'grace' ? SUBSCRIPTION_EVENTS.TRIAL_ENDED : SUBSCRIPTION_EVENTS.SUBSCRIPTION_EXPIRED;
    await emitSubscriptionEvent(type, {
        req, shopId: sub.shopId, subscriptionId: sub._id, planKey: sub.activePlanSlug,
        oldValue: { status: sub.status }, newValue: { status: result.status, graceEndsAt: result.graceEndsAt },
        affectedResources: ['subscription']
    });
    return result;
}

const enterGracePeriod = (sub, options) => applyDeadline(sub, 'grace', options);
const markPastDue = (sub, options) => applyDeadline(sub, 'past_due', options);
const suspendForBilling = (sub, options) => applyDeadline(sub, 'suspended', options);
const cancelSubscription = (sub, options) => applyDeadline(sub, 'cancelled', options);

module.exports = {
    TRIAL_DAYS,
    GRACE_DAYS,
    BILLING_SUSPENSION_REASON,
    addDays,
    isBillingSuspension,
    getCurrentSubscriptionForShop,
    selectTrialPlans,
    createTrialForShop,
    ensureSubscriptionExists,
    activateSubscription,
    emitDeferredSubscriptionEvent,
    markPendingApproval,
    returnToTrialOrPastDueAfterRejection,
    markPastDue,
    enterGracePeriod,
    suspendForBilling,
    cancelSubscription
};
