const Shop = require('../../models/Shop');
const Subscription = require('../../models/Subscription');
const { termPredicate, resolveSubscriptionAccess } = require('./subscriptionAccessResolver');
const { runCriticalGovernanceAction } = require('../platformAuditOutboxService');
const { SUBSCRIPTION_EVENTS, emitSubscriptionEvent } = require('./subscriptionEvents');

const ACTIONS = Object.freeze({
    reactivate: 'reactivate',
    suspend: 'suspend',
    cancel: 'cancel',
    extend: 'extend'
});

const transitionError = (code, message, statusCode = 409, details = {}) => {
    const error = new Error(message);
    error.code = code;
    error.statusCode = statusCode;
    Object.assign(error, details);
    return error;
};

const allowedActionsForSubscription = (subscription) => {
    const status = String(subscription?.status || '');
    const actions = [];
    if (status === 'suspended') actions.push(ACTIONS.reactivate, ACTIONS.cancel);
    if (['active', 'trialing', 'past_due', 'grace'].includes(status)) {
        actions.push(ACTIONS.suspend, ACTIONS.cancel);
    }
    if (status === 'active' && !subscription.pendingPlanEffectiveAt && !subscription.cancelEffectiveAt) actions.push(ACTIONS.extend);
    return [...new Set(actions)];
};

const assertActionAllowed = (subscription, action) => {
    if (!Object.values(ACTIONS).includes(action)) {
        throw transitionError('UNKNOWN_SUBSCRIPTION_ACTION', 'Unknown subscription action.', 400);
    }
    const allowedActions = allowedActionsForSubscription(subscription);
    if (!allowedActions.includes(action)) {
        throw transitionError(
            'INVALID_SUBSCRIPTION_TRANSITION',
            `${action} is not allowed while the subscription is ${subscription.status}.`,
            409,
            { allowedActions }
        );
    }
};

const resolveExtensionEnd = ({ subscription, days, targetDate, now }) => {
    const currentEnd = subscription.currentPeriodEnd
        ? new Date(subscription.currentPeriodEnd)
        : new Date(now);
    let nextEnd;
    if (targetDate) {
        nextEnd = new Date(targetDate);
    } else {
        const extensionDays = Number(days);
        if (!Number.isInteger(extensionDays) || extensionDays < 1 || extensionDays > 365) {
            throw transitionError(
                'INVALID_EXTENSION',
                'Extension days must be an integer between 1 and 365.',
                400
            );
        }
        nextEnd = new Date(currentEnd);
        nextEnd.setUTCDate(nextEnd.getUTCDate() + extensionDays);
    }

    if (!(nextEnd > currentEnd) || !(nextEnd > now) || +nextEnd - currentEnd > 365 * 86400000) {
        throw transitionError(
            'INVALID_EXTENSION',
            'The new period end must be later than the current period end.',
            400
        );
    }
    return nextEnd;
};

const executeSubscriptionAction = async ({
    subscriptionId,
    action,
    reason = '',
    expectedVersion,
    atPeriodEnd = false,
    days,
    targetDate,
    req = null,
    now = new Date()
}) => {
    const current = await Subscription.findById(subscriptionId);
    if (!current) throw transitionError('SUBSCRIPTION_NOT_FOUND', 'Subscription not found.', 404);
    assertActionAllowed(current, action);

    const cleanReason = String(reason || '').trim();
    if ([ACTIONS.suspend, ACTIONS.cancel, ACTIONS.extend].includes(action) && !cleanReason) {
        throw transitionError('REASON_REQUIRED', `A reason is required to ${action} a subscription.`, 400);
    }
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion !== (current.__v ?? 0)) {
        throw transitionError('STALE_SUBSCRIPTION', 'The subscription changed. Reload and try again.', 409);
    }

    const before = {
        status: current.status,
        currentPeriodStart: current.currentPeriodStart || null,
        currentPeriodEnd: current.currentPeriodEnd || null,
        suspensionReason: current.suspensionReason || ''
    };
    const nextPeriodEnd = action === ACTIONS.extend
        ? resolveExtensionEnd({ subscription: current, days, targetDate, now })
        : current.currentPeriodEnd;

    const updated = await runCriticalGovernanceAction({
        mutate: async (session) => {
            const query = termPredicate(current);
            const set = {};
            const unset = {};
            if (action === ACTIONS.reactivate) {
                const prior = current.suspendedFrom;
                if (!current.restrictions?.manual || !['trialing', 'active', 'past_due', 'grace'].includes(prior) ||
                    !resolveSubscriptionAccess({ now, subscription: {
                        ...current.toObject(), status: prior, restrictions: { ...current.restrictions, manual: false }
                    } }).isOperational) {
                    throw transitionError('SUBSCRIPTION_PERIOD_EXPIRED', 'No unexpired original term. Review before renewal.');
                }
                set.status = prior;
                set['restrictions.manual'] = false;
                set.suspensionReason = '';
                unset.suspendedAt = 1;
                unset.suspendedFrom = 1;
            } else if (action === ACTIONS.suspend) {
                set.status = 'suspended';
                set['restrictions.manual'] = true;
                set.suspendedFrom = current.status;
                set.suspendedAt = now;
                set.suspensionReason = cleanReason;
            } else if (action === ACTIONS.cancel) {
                if (typeof atPeriodEnd !== 'boolean') throw transitionError('INVALID_CANCELLATION', 'Invalid cancellation mode.', 400);
                if (atPeriodEnd) {
                    if (!['active', 'trialing'].includes(current.status) ||
                        !resolveSubscriptionAccess({ subscription: current, now }).isOperational ||
                        current.pendingPlanEffectiveAt || current.cancelEffectiveAt) {
                        throw transitionError('INVALID_CANCELLATION', 'Cannot schedule cancellation for this term.');
                    }
                    set.cancelEffectiveAt = current.status === 'trialing' ? current.trialEndsAt : current.currentPeriodEnd;
                } else {
                    set.status = 'cancelled';
                    set.cancelledAt = now;
                    set.cancelEffectiveAt = now;
                }
            } else if (action === ACTIONS.extend) {
                if (!resolveSubscriptionAccess({ subscription: current, now }).isOperational) {
                    throw transitionError('SUBSCRIPTION_PERIOD_EXPIRED', 'A current paid term is required.');
                }
                set.currentPeriodEnd = nextPeriodEnd;
            }

            const subscription = await Subscription.findOneAndUpdate(
                query,
                {
                    $set: set,
                    ...(Object.keys(unset).length ? { $unset: unset } : {}),
                    $inc: { entitlementVersion: 1, __v: 1 }
                },
                { returnDocument: 'after', runValidators: true, session }
            );
            if (!subscription) {
                throw transitionError(
                    'SUBSCRIPTION_TRANSITION_CONFLICT',
                    'Another administrator changed this subscription. Reload and try again.',
                    409
                );
            }

            // Billing never releases a verification, security or platform
            // restriction, nor changes shop approval or identity access.
            const projection = { 'plan.status': ({
                trialing: 'Trialing', active: 'Active', cancelled: 'Cancelled'
            })[subscription.status] || 'PastDue' };
            if (action === ACTIONS.extend) projection['plan.renewsAt'] = nextPeriodEnd;
            const shop = await Shop.updateOne({ _id: subscription.shopId }, { $set: projection }, { session });
            if (!shop.matchedCount) throw transitionError('SHOP_NOT_FOUND', 'Subscription shop missing.');

            return subscription;
        },
        audit: (subscription) => ({
            req,
            action: `billing.subscription_${action}`,
            entityType: 'Subscription',
            entityId: subscription._id,
            shop_id: subscription.shopId,
            message: `Subscription ${action} completed`,
            reason: cleanReason,
            severity: action === ACTIONS.suspend || action === ACTIONS.cancel ? 'warning' : 'info',
            metadata: {
                previousStatus: before.status,
                currentPeriodEnd: subscription.cancelEffectiveAt || null,
                newStatus: subscription.status,
                previousPeriodEnd: before.currentPeriodEnd,
                newPeriodEnd: subscription.currentPeriodEnd || null
            }
        })
    });

    await emitSubscriptionEvent(
        action === ACTIONS.cancel && !atPeriodEnd
            ? SUBSCRIPTION_EVENTS.SUBSCRIPTION_CANCELLED
            : SUBSCRIPTION_EVENTS.SUBSCRIPTION_CHANGED,
        {
            req,
            shopId: updated.shopId,
            subscriptionId: updated._id,
            planKey: updated.activePlanSlug,
            oldValue: before,
            newValue: {
                status: updated.status,
                currentPeriodEnd: updated.currentPeriodEnd || null
            },
            reason: cleanReason,
            affectedResources: ['subscription', 'shop', 'features']
        }
    );

    return updated;
};

module.exports = {
    ACTIONS,
    allowedActionsForSubscription,
    assertActionAllowed,
    executeSubscriptionAction,
    transitionError
};
