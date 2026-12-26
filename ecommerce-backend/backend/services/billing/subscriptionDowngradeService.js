const crypto = require('crypto');
const Subscription = require('../../models/Subscription');
const Product = require('../../models/Product');
const Shop = require('../../models/Shop');
const { PLAN_ORDER } = require('../../config/subscriptionPlans');
const {
    getPlanByIdOrNameOrDefault, requirePurchasablePlan,
    getPlanSlug
} = require('./billingPlanService');
const { createPlanWork, buildRetentionSelection } = require('./subscriptionReconciliationService');
const { emitSubscriptionEvent, SUBSCRIPTION_EVENTS } = require('./subscriptionEvents');
const { logPlatformAudit } = require('../platformAuditLogService');
const { termPredicate, resolveSubscriptionAccess } = require('./subscriptionAccessResolver');
const transaction = callback => require('mongoose').connection.transaction(callback,
    { readConcern:{ level:'snapshot' }, writeConcern:{ w:'majority' } });
const changed = () => Object.assign(new Error('Plan or scheduled change requires review.'), { statusCode:409 });

const normalizeIds = (values = []) => [...new Set(
    (Array.isArray(values) ? values : [])
        .map(value => String(value || '').trim())
        .filter(value => /^[a-f\d]{24}$/i.test(value))
)];

const getCurrentPlanKey = (subscription) => (
    subscription.activePlanSlug ||
    subscription.activePlanName ||
    subscription.planId ||
    'starter'
);

const getDowngradePreview = async ({
    shopId,
    targetPlanRef,
    retainedProductIds = []
}) => {
    const subscription = await Subscription.findOne({ shopId });
    if (!subscription) {
        const error = new Error('Subscription not found.');
        error.statusCode = 404;
        throw error;
    }
    if (subscription.status !== 'active' || !resolveSubscriptionAccess({ subscription }).isOperational || subscription.cancelEffectiveAt || subscription.pendingPlanEffectiveAt || subscription.paymentReviewStatus === 'pending_approval') {
        const error = new Error('Plan downgrades can only be scheduled for an active subscription.');
        error.statusCode = 409;
        error.code = 'SUBSCRIPTION_NOT_ACTIVE';
        throw error;
    }

    const [currentPlan, targetPlan, products] = await Promise.all([
        getPlanByIdOrNameOrDefault(getCurrentPlanKey(subscription)),
        requirePurchasablePlan(targetPlanRef),
        Product.find({
            shop_id: shopId,
            isDeleted: { $ne: true },
            $or: [
                { status: { $ne: 'Archived' } },
                { 'planArchive.active': true }
            ]
        }).select('_id title status isActive updatedAt planArchive').limit(10001).lean()
    ]);
    if (products.length > 10000 || !PLAN_ORDER.includes(subscription.activePlanSlug)) throw changed();
    const currentPlanKey = getPlanSlug(currentPlan);
    const targetPlanKey = getPlanSlug(targetPlan);
    if (PLAN_ORDER.indexOf(targetPlanKey) >= PLAN_ORDER.indexOf(currentPlanKey)) {
        const error = new Error('The selected plan is not a downgrade from the current plan.');
        error.statusCode = 400;
        error.code = 'INVALID_DOWNGRADE_TARGET';
        throw error;
    }

    const productLimit = targetPlan.limits?.productCount ?? targetPlan.productLimit ?? null;
    const normalizedRetained = normalizeIds(retainedProductIds);
    const productIdSet = new Set(products.map(product => String(product._id)));
    const invalidRetainedIds = normalizedRetained.filter(id => !productIdSet.has(id));
    if (invalidRetainedIds.length) {
        const error = new Error('One or more retained products do not belong to this shop.');
        error.statusCode = 400;
        error.code = 'INVALID_RETAINED_PRODUCTS';
        throw error;
    }
    if (productLimit !== null && normalizedRetained.length > Number(productLimit)) {
        const error = new Error(`Select no more than ${productLimit} products to retain.`);
        error.statusCode = 400;
        error.code = 'RETAINED_PRODUCT_LIMIT_EXCEEDED';
        throw error;
    }

    const selection = buildRetentionSelection({
        products,
        limit: productLimit,
        retainedProductIds: normalizedRetained
    });
    const retainedSet = new Set(selection.selectedIds.map(String));

    return {
        subscription,
        currentPlan,
        targetPlan,
        effectiveAt: subscription.currentPeriodEnd || new Date(),
        requiresProductSelection: productLimit !== null && products.length > Number(productLimit),
        productCount: products.length,
        productLimit,
        selectedProductCount: normalizedRetained.length,
        availableProducts: products
            .sort((left, right) => {
                const leftSelected = retainedSet.has(String(left._id)) ? 0 : 1;
                const rightSelected = retainedSet.has(String(right._id)) ? 0 : 1;
                return leftSelected - rightSelected || String(left.title || '').localeCompare(String(right.title || ''));
            })
            .map(product => ({
                id: product._id,
                title: product.title,
                status: product.planArchive?.active
                    ? product.planArchive.previousStatus
                    : product.status,
                selectedByDefault: retainedSet.has(String(product._id))
            })),
        retainedProducts: products
            .filter(product => retainedSet.has(String(product._id)))
            .map(product => ({
                id: product._id,
                title: product.title,
                status: product.planArchive?.active
                    ? product.planArchive.previousStatus
                    : product.status
            })),
        productsToArchive: Math.max(0, products.length - selection.selectedIds.length),
        requestedRetainedProductIds: normalizedRetained,
        resolvedRetainedProductIds: selection.selectedIds,
        effects: {
            productLimit,
            imagesPerProduct: targetPlan.limits?.imagesPerProduct ?? null,
            staffLimit: targetPlan.limits?.staffAccounts ?? null,
            customDomainDisabled: targetPlan.features?.customDomain === false,
            storeBuilderDisabled: targetPlan.features?.storeBuilder === false,
            scheduledPublishingPaused: targetPlan.features?.scheduledProductPublishing === false,
            scheduledSalesEnded: targetPlan.features?.scheduledSales === false,
            lowStockAlertsDisabled: targetPlan.features?.lowStockAlerts === false
        }
    };
};

const scheduleDowngrade = async ({
    shopId,
    targetPlanRef,
    retainedProductIds = [],
    req = null,
    forceImmediate = false,
    reason = ''
}) => {
    const preview = await getDowngradePreview({
        shopId,
        targetPlanRef,
        retainedProductIds
    });
    if (
        preview.requiresProductSelection &&
        !forceImmediate &&
        preview.requestedRetainedProductIds.length === 0
    ) {
        const error = new Error(
            `Select up to ${preview.productLimit} products to keep before scheduling this downgrade.`
        );
        error.statusCode = 409;
        error.code = 'DOWNGRADE_SELECTION_REQUIRED';
        error.preview = preview;
        throw error;
    }

    const now = new Date();
    const operationId = crypto.randomUUID();
    const effectiveAt = forceImmediate ? now : new Date(preview.effectiveAt);
    const result = await transaction(async session => {
        const sub = await Subscription.findOne({ ...termPredicate(preview.subscription),
            pendingPlanEffectiveAt:null, cancelEffectiveAt:null, paymentReviewStatus:{ $ne:'pending_approval' }
        }).session(session);
        if (!sub || !resolveSubscriptionAccess({ subscription:sub, now }).isOperational) throw changed();
        const plan = await requirePurchasablePlan(preview.targetPlan._id, session, true);
        if (plan.configRevision !== preview.targetPlan.configRevision) throw changed();
        const retained = preview.resolvedRetainedProductIds;
        if (await Product.countDocuments({ shop_id:shopId, _id:{ $in:retained }, isDeleted:{ $ne:true } })
            .session(session) !== retained.length) throw changed();
        sub.pendingPlanId = plan._id;
        sub.pendingPlanName = plan.name;
        sub.pendingPlanSlug = plan.slug;
        sub.pendingPlanEffectiveAt = effectiveAt;
        sub.reconciliation = { operationId, targetPlanId:plan._id, targetPlanName:plan.name,
            targetPlanSlug:plan.slug, targetRevision:plan.configRevision, retainedProductIds:retained,
            status:'pending', attempts:0, maxAttempts:6, reconciliationType:'downgrade', nextRetryAt:effectiveAt,
            scheduledAt:now, forced:Boolean(forceImmediate), requestedBy:req?.user?._id || null,
            requestId:req?.requestId || '', reason:String(reason || '').slice(0,500) };
        await sub.save({ session });
        await logPlatformAudit({ session, strict:true, req, action:'billing.downgrade_scheduled',
            entityType:'Subscription', entityId:sub._id, shop_id:shopId, message:'Plan downgrade scheduled',
            reason, metadata:{ operationId, effectiveAt, targetPlanKey:plan.slug, retainedProductIds:retained } });
        return sub;
    });
    return forceImmediate ? executeScheduledDowngrade({ subscriptionId:result._id, req, now, operationId }) : result;
};

const cancelScheduledDowngrade = async ({ shopId, req = null, reason = '', operationId = req?.body?.operationId }) => {
    if (typeof operationId !== 'string' || !operationId) throw changed();
    return transaction(async session => {
        const sub = await Subscription.findOne({ shopId, 'reconciliation.operationId':operationId,
            'reconciliation.reconciliationType':'downgrade', 'reconciliation.status':{ $in:['pending','failed'] },
            pendingPlanEffectiveAt:{ $gt:new Date() } }).session(session);
        if (!sub) return null;
        sub.pendingPlanId = sub.pendingPlanEffectiveAt = null;
        sub.pendingPlanName = sub.pendingPlanSlug = '';
        sub.reconciliation.status = 'cancelled';
        sub.reconciliation.cancelledAt = new Date();
        sub.reconciliation.reason = String(reason || '').slice(0,500);
        await sub.save({ session });
        await logPlatformAudit({ session, strict:true, req, action:'billing.downgrade_cancelled',
            entityType:'Subscription', entityId:sub._id, shop_id:shopId, message:'Scheduled downgrade cancelled',
            reason, metadata:{ operationId } });
        return sub;
    });
};

const executeScheduledDowngrade = async ({ subscriptionId, operationId, req = null, now = new Date() }) => {
    const filter = { _id:subscriptionId, 'reconciliation.operationId':operationId,
        'reconciliation.reconciliationType':'downgrade', 'reconciliation.status':{ $in:['pending','failed'] },
        'reconciliation.attempts':{ $lt:6 }, 'reconciliation.nextRetryAt':{ $lte:now },
        pendingPlanEffectiveAt:{ $lte:now } };
    if (!operationId) return null;
    let sub;
    try {
        sub = await transaction(async session => {
            const current = await Subscription.findOne(filter).session(session);
            if (!current) return null;
            const intent = current.reconciliation;
            if (current.paymentReviewStatus === 'pending_approval' || current.cancelEffectiveAt ||
                current.status === 'cancelled' || current.pendingPlanSlug !== intent.targetPlanSlug ||
                !current.pendingPlanId?.equals(intent.targetPlanId)) throw changed();
            const plan = await requirePurchasablePlan(current.pendingPlanId, session, true);
            if (plan.configRevision !== intent.targetRevision || plan.slug !== current.pendingPlanSlug ||
                PLAN_ORDER.indexOf(plan.slug) >= PLAN_ORDER.indexOf(current.activePlanSlug)) throw changed();
            current.planWork = createPlanWork({ plan, operationId, reconciliationType:'downgrade',
                retainedProductIds:[...intent.retainedProductIds] });
            current.planId = plan._id;
            current.activePlanName = plan.name;
            current.activePlanSlug = plan.slug;
            current.pendingPlanId = current.pendingPlanEffectiveAt = null;
            current.pendingPlanName = current.pendingPlanSlug = '';
            current.entitlementVersion++;
            intent.status = 'completed';
            intent.completedAt = now;
            intent.nextRetryAt = null;
            intent.summary = { materialization:'queued' };
            await current.save({ session });
            const update = await Shop.updateOne({ _id:current.shopId }, { $set:{ 'plan.name':plan.name,
                'plan.productLimit':plan.limits.productCount, 'plan.activePlanName':plan.name, 'plan.activePlanSlug':plan.slug } }, { session });
            if (!update.matchedCount) throw changed();
            await logPlatformAudit({ session, strict:true, req, action:'billing.downgrade_effective',
                entityType:'Subscription', entityId:current._id, shop_id:current.shopId, message:'Plan downgrade effective',
                metadata:{ operationId, targetPlanKey:plan.slug } });
            return current;
        });
    } catch (error) {
        await Subscription.updateOne(filter, { $inc:{ 'reconciliation.attempts':1, __v:1 },
            $set:{ 'reconciliation.status':'failed', 'reconciliation.lastError':'DOWNGRADE_REVIEW_REQUIRED',
                'reconciliation.nextRetryAt':new Date(+now + 60000) } });
        throw error;
    }
    if (sub) await emitSubscriptionEvent(SUBSCRIPTION_EVENTS.PLAN_DOWNGRADED, { req, shopId:sub.shopId,
        subscriptionId:sub._id, planKey:sub.activePlanSlug, newValue:{ planKey:sub.activePlanSlug, planName:sub.activePlanName },
        affectedResources:['subscription','plan','features','quotas'], metadata:{ reconciliationSummary:{ operationId } } });
    return sub;
};

const processDueDowngrades = async ({ limit = 20, now = new Date() } = {}) => {
    const due = await Subscription.find({
        'reconciliation.reconciliationType': 'downgrade',
        'reconciliation.status': { $in: ['pending', 'failed'] },
        pendingPlanEffectiveAt: { $lte: now },
        $or: [
            { 'reconciliation.nextRetryAt': null },
            { 'reconciliation.nextRetryAt': { $lte: now } }
        ],
        $expr: {
            $lt: [
                '$reconciliation.attempts',
                { $ifNull: ['$reconciliation.maxAttempts', 6] }
            ]
        }
    }).select('_id reconciliation.operationId').sort({ pendingPlanEffectiveAt: 1 }).limit(limit).lean();

    let completed = 0;
    let failed = 0;
    for (const item of due) {
        try {
            const result = await executeScheduledDowngrade({
                subscriptionId: item._id, operationId: item.reconciliation.operationId,
                now
            });
            if (result) completed += 1;
        } catch {
            failed += 1;
        }
    }
    return { processed: due.length, completed, failed };
};

module.exports = {
    normalizeIds,
    getDowngradePreview,
    scheduleDowngrade,
    cancelScheduledDowngrade,
    executeScheduledDowngrade,
    processDueDowngrades
};
