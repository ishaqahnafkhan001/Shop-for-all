const Product = require('../../models/Product');
const ScheduledSale = require('../../models/ScheduledSale');
const Promotion = require('../../models/Promotion');
const Banner = require('../../models/Banner');
const Shop = require('../../models/Shop');
const User = require('../../models/User');
const ShopMembership = require('../../models/ShopMembership');
const CustomerEmailCampaign = require('../../models/CustomerEmailCampaign');
const Subscription = require('../../models/Subscription');
const cache = require('../cacheService');
const { normalizeSourceIdentity } = require('../products/productMediaService');
const { getPlanFeatureValue } = require('../../config/subscriptionFeatures');
const { logPlatformAudit } = require('../platformAuditLogService');

const RECONCILIATION_MAX_ATTEMPTS = 6;
const getReconciliationRetryAt = (attempts, now = new Date()) => {
    const delayMs = Math.min(
        6 * 60 * 60 * 1000,
        Math.max(30 * 1000, (2 ** Math.max(0, Number(attempts) - 1)) * 30 * 1000)
    );
    return new Date(now.getTime() + delayMs);
};

const statusRank = (product = {}) => {
    const status = product.planArchive?.active
        ? product.planArchive.previousStatus
        : product.status;
    if (status === 'Published') return 0;
    if (status === 'Draft') return 1;
    return 2;
};

const compareProductsForRetention = (left, right) => (
    statusRank(left) - statusRank(right) ||
    new Date(right.updatedAt || 0).getTime() - new Date(left.updatedAt || 0).getTime() ||
    String(left._id).localeCompare(String(right._id))
);

const getUniqueMediaSources = (product = {}) => {
    const values = [
        ...((product.videos || []).includes(product.coverMediaId) ? [] : [product.coverMediaId]),
        ...(product.images || []),
        ...(product.variants || []).map(variant => variant.image)
    ];
    const seen = new Set();
    return values.reduce((sources, value) => {
        const raw = String(value || '').trim();
        const identity = normalizeSourceIdentity(raw);
        if (!raw || !identity || seen.has(identity)) return sources;
        seen.add(identity);
        sources.push(raw);
        return sources;
    }, []);
};

const buildRetentionSelection = ({ products = [], limit = null, retainedProductIds = [] }) => {
    const candidates = products.filter(product => (
        product.planArchive?.active || product.status !== 'Archived'
    ));
    const requested = new Set((retainedProductIds || []).map(String));
    const explicitlyRetained = candidates
        .filter(product => requested.has(String(product._id)))
        .sort(compareProductsForRetention);
    const remaining = candidates
        .filter(product => !requested.has(String(product._id)))
        .sort(compareProductsForRetention);
    const ordered = [...explicitlyRetained, ...remaining];
    const keep = limit === null
        ? ordered
        : ordered.slice(0, Math.max(0, Number(limit) || 0));

    return {
        keepIds: new Set(keep.map(product => String(product._id))),
        orderedIds: ordered.map(product => product._id),
        selectedIds: keep.map(product => product._id)
    };
};

const mongoose = require('mongoose');
const { randomUUID } = require('crypto');
const VendorPlan = require('../../models/VendorPlan');
const { mergePlan } = require('./billingPlanService');
const PAGE = 32;
const MAX_PRODUCT_COUNT = 10000;
const LEASE = 90000;
const transaction = callback => mongoose.connection.transaction(callback, {
    readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, maxCommitTimeMS: 4000
});

function createPlanWork({ plan, operationId, reconciliationType = 'plan_change', retainedProductIds = [] }) {
    if (!plan?.slug || !operationId) throw Error('Plan and operation identity required');
    return { operationId, reconciliationType, targetPlanSlug: plan.slug,
        targetRevision: plan.configRevision || 1, retainedProductIds,
        status: 'pending', stage: 'selection', cursor: null, attempts: 0, nextRetryAt: new Date(),
        processed: 0, summary: {}, createdAt: new Date() };
}

function scheduleRollout(revision) {
    return { operationId: randomUUID(), revision, cursor: null, processed: 0, attempts: 0,
        status: 'pending', nextRetryAt: new Date() };
}

// The administrator writes only the plan and its cursor in one transaction.
// Concurrent scans conflict on the revision and cursor, including empty pages.
async function dispatchRollout(planId, now) {
    const selector = { _id: planId, 'rollout.status': 'pending', 'rollout.nextRetryAt': { $lte: now } };
    const snapshot = await VendorPlan.findOne(selector).lean();
    if (!snapshot) return;
    const revision = snapshot.configRevision;
    const previous = snapshot.rollout;
    const gate = { ...selector, configRevision: revision, 'rollout.operationId': previous.operationId,
        'rollout.cursor': previous.cursor };
    try {
        return await transaction(async session => {
            const plan = await VendorPlan.findOne(gate).session(session).lean();
            if (!plan || plan.rollout.revision !== revision) return;
            const filter = { activePlanSlug: plan.slug, planId };
            if (previous.cursor) filter._id = { $gt: previous.cursor };
            const rows = await Subscription.find(filter).sort({ _id: 1 }).limit(PAGE)
                .select('shopId planWork reconciliation').session(session).lean();
            for (const row of rows) {
                const work = row.planWork;
                if (work?.targetRevision === revision && work.targetPlanSlug === plan.slug) continue;
                const next = createPlanWork({ plan, operationId: previous.operationId + '/' + row._id,
                    reconciliationType: 'quota_change' });
                if (work?.targetPlanSlug === plan.slug) {
                    // An unfinished agreement still requires all chosen listings. A
                    // later rollout may have fewer slots or a removed listing.
                    if (work.status !== 'completed') next.retainedProductIds = work.retainedProductIds || [];
                    next.preferredProductIds = work.retainedProductIds?.length && work.status === 'completed'
                        ? work.retainedProductIds : (work.preferredProductIds || []);
                }
                const changed = await Subscription.updateOne({ ...filter, shopId: row.shopId, _id: row._id },
                    { $set: { planWork: next }, $inc: { entitlementVersion: 1, __v: 1 } }, { session });
                if (!changed.matchedCount) throw Error('Target changed');
            }
            const changed = await VendorPlan.updateOne(gate, { $set: {
                'rollout.cursor': rows.at(-1)?._id || previous.cursor,
                'rollout.status': rows.length === PAGE ? 'pending' : 'completed',
                'rollout.nextRetryAt': now, 'rollout.attempts': 0, 'rollout.error': ''
            }, $inc: { 'rollout.processed': rows.length } }, { session, timestamps: false });
            if (!changed.matchedCount) throw Error('Cursor changed');
            return rows.length;
        });
    } catch {
        const attempts = previous.attempts + 1;
        await VendorPlan.updateOne(gate, { $set: { 'rollout.attempts': attempts, 'rollout.error': 'PAGE_FAILED',
            'rollout.nextRetryAt': getReconciliationRetryAt(attempts, now),
            'rollout.status': attempts >= RECONCILIATION_MAX_ATTEMPTS ? 'failed' : 'pending' } }, { timestamps: false });
        throw Error('Plan rollout page failed');
    }
}

const bump = (work, key, n = 1) => { work.summary[key] = (work.summary[key] || 0) + n; };

async function productsPage({ work, session, shopId, plan, now }) {
    const base = { shop_id: shopId, isDeleted: { $ne: true } };
    if (work.cursor) base._id = { $gt: work.cursor };
    const products = await Product.find(base).sort({ _id: 1 }).limit(PAGE)
        .select('status isActive updatedAt planArchive coverMediaId images videos variants.image publicationStatus publishAt')
        .session(session).lean();
    const limit = plan.limits.productCount;
    const imageLimit = plan.limits.imagesPerProduct;
    const retained = new Set(work.retainedProductIds.map(String));
    const finishing = products.length < PAGE;
    if (work.stage === 'selection') {
        // Incremental top K. Memory depends on the approved cap, never total catalog size.
        if (limit !== null) {
            if (!Number.isSafeInteger(limit) || limit < retained.size || limit > MAX_PRODUCT_COUNT) throw Error('Retention review required');
            const preferred = new Set((work.preferredProductIds || []).map(String));
            const compare = (a,b) => Number(retained.has(String(b._id))) - Number(retained.has(String(a._id))) ||
                Number(preferred.has(String(b._id))) - Number(preferred.has(String(a._id))) ||
                compareProductsForRetention(a,b);
            const candidates = products.filter(p => p.status !== 'Archived' || p.planArchive?.active).map(p => ({
                _id:p._id, status:p.planArchive?.active ? p.planArchive.previousStatus : p.status, updatedAt:p.updatedAt
            }));
            work.best = [...(work.best || []), ...candidates].sort(compare).slice(0, limit);
            if (finishing) {
                work.keep = work.best.map(p => String(p._id));
                if ([...retained].some(id => !work.keep.includes(id))) throw Error('Selected listing unavailable');
                delete work.best;
            }
        }
    } else {
        const keep = new Set(work.keep || []);
        const updates = [];
        for (const p of products) {
            const selected = limit === null || keep.has(String(p._id));
            const set = {};
            if (work.stage === 'restore') {
                if (!selected || !p.planArchive?.active) continue;
                Object.assign(set, { status: p.planArchive.previousStatus || 'Draft',
                    isActive: p.planArchive.previousIsActive !== false, 'planArchive.active': false,
                    'planArchive.archivedAt': null, 'planArchive.planKey': '', 'planArchive.reconciliationId': '' });
                bump(work,'restored');
            } else {
                if (!selected && p.status !== 'Archived' && !p.planArchive?.active) {
                    Object.assign(set, { status: 'Archived', isActive: false, 'planArchive.active': true,
                        'planArchive.previousStatus': p.status, 'planArchive.previousIsActive': p.isActive !== false,
                        'planArchive.planKey': plan.slug, 'planArchive.archivedAt': now,
                        'planArchive.reconciliationId': work.operationId });
                    bump(work, 'archived');
                }
                if (p.publicationStatus === 'scheduled' && (!selected || !getPlanFeatureValue(plan, 'scheduledProductPublishing'))) {
                    Object.assign(set, { publicationStatus: 'draft', publishAt: null, schedulePlanBlockedAt: now,
                        schedulePlanBlockedReason: 'Plan restriction', 'planPausedPublication.active': true,
                        'planPausedPublication.publishAt': p.publishAt, 'planPausedPublication.pausedAt': now,
                        'planPausedPublication.planKey': plan.slug });
                    bump(work, 'paused');
                }
                const sources = getUniqueMediaSources(p);
                const restricted = imageLimit !== null && sources.length > imageLimit;
                set.entitlementMedia = { restricted, visibleSources: restricted ? sources.slice(0,imageLimit) : sources,
                    restrictedAt: restricted ? now : null, planKey: restricted ? plan.slug : '' };
                if (restricted) bump(work, 'mediaRestricted');
            }
            updates.push({ updateOne: { filter: { _id:p._id, shop_id:shopId }, update:{ $set:set } } });
        }
        if (updates.length) await Product.bulkWrite(updates, { session, ordered:true });
        if (work.stage === 'archive' && products.length && !getPlanFeatureValue(plan, 'lowStockAlerts')) {
            await Product.updateMany({ shop_id:shopId, _id: { $in:products.map(p=>p._id) } },
                { $set: { 'variants.$[v].inventory.lowStockAlertActive':false,
                    'variants.$[v].inventory.lowStockAlertStatus':'not_triggered',
                    'variants.$[v].inventory.lowStockAlertSentAt':null } },
                { session, arrayFilters: [{ 'v.inventory.lowStockAlertStatus': { $in:['queued','failed'] } }] });
        }
    }
    return products;
}

const stages = ['selection','archive','restore','staff','sales','discounts','banners','campaigns','shop'];
async function featurePage({ work, session, shopId, plan, now }) {
    const allowed = key => getPlanFeatureValue(plan, key);
    if (work.stage === 'shop') {
        const domain = allowed('customDomain'), badge = allowed('trustSystem');
        const result = await Shop.updateOne({ _id:shopId }, { $set:{
            'customDomain.planInactive':!domain, 'customDomain.planInactiveAt':domain ? null : now,
            badgePlanInactive:!badge, badgePlanInactiveAt:badge ? null : now
        } }, { session });
        if (!result.matchedCount) throw Error('Shop unavailable');
        return [];
    }
    const model = { staff:User, sales:ScheduledSale, discounts:Promotion, banners:Banner, campaigns:CustomerEmailCampaign }[work.stage];
    const filter = model === CustomerEmailCampaign ? { shopId } : { shop_id:shopId };
    if (work.cursor) filter._id = { $gt:work.cursor };
    if (model === User) {
        if (plan.limits.staffAccounts !== 0) return [];
        Object.assign(filter, { role:'VendorStaff', status:'Active' });
    }
    if (model === ScheduledSale && allowed('scheduledSales')) return [];
    if (model === CustomerEmailCampaign && allowed('emailCampaigns')) return [];
    const rows = await model.find(filter).select('_id membership_id account_id statusRevision').sort({ _id:1 }).limit(PAGE).session(session).lean();
    if (!rows.length) return [];
    const group = { ...filter, _id:{ $in:rows.map(p=>p._id) } };
    async function apply(where, fields, inc) {
        const result = await model.updateMany({ ...group, ...where }, { $set:fields, ...(inc && { $inc:inc }) }, { session });
        bump(work, work.stage, result.modifiedCount);
    }
    if (model === User) {
        const fields = { status:'Suspended', planSuspendedAt:now, planSuspendedFor:plan.slug };
        for (const row of rows) {
            if (!row.membership_id || !row.account_id) throw Error('Staff links require review');
            const revision = row.statusRevision ?? 0;
            if (!Number.isSafeInteger(revision) || revision < 0 || revision >= Number.MAX_SAFE_INTEGER) {
                throw Error('Staff status revision requires review');
            }
            const result = await ShopMembership.updateOne({ _id:row.membership_id, account_id:row.account_id,
                legacyUser_id:row._id, shop_id:shopId, role:'VendorStaff', status:'Active' }, { $set:fields }, { session });
            if (!result.matchedCount) throw Error('Staff links require review');
        }
        await apply({}, fields, { sessionVersion:1, statusRevision:1 });
    } else if (model === ScheduledSale) {
        const closed = { processingState:'completed', processingCompletedAt:now };
        await apply({ status:'scheduled' }, { ...closed, status:'plan_blocked' });
        await apply({ status:'active' }, { ...closed, status:'ended', endsAt:now });
    } else if (model === CustomerEmailCampaign) {
        // Never requeue or claim an in-flight provider handoff here.
        await apply({ status:{ $in:['queued','failed'] } }, { status:'cancelled', lastError:'Plan restricted' });
    } else {
        const field = model === Banner ? 'endsAt' : 'expiresAt';
        if (!allowed(model === Banner ? 'scheduledBanners' : 'coupons')) {
            await apply({ isActive:true }, { isActive:false, planInactiveAt:now, planInactiveFor:plan.slug, planPreviousActive:true });
        } else {
            await apply({ planPreviousActive:true, $or:[{ [field]:null },{ [field]:{ $gt:now } }] },
                { isActive:true, planInactiveAt:null, planInactiveFor:'', planPreviousActive:false });
        }
    }
    return rows;
}

async function scheduleSubscriptionReconciliation({ subscriptionId, shopId, operationId, planKey, reconciliationType }) {
    return transaction(async session => {
        const sub = await Subscription.findOne({ shopId, ...(subscriptionId && { _id:subscriptionId }),
            activePlanSlug:planKey }).session(session);
        if (!sub) return null;
        const plan = await VendorPlan.findOne({ _id:sub.planId, slug:planKey }).session(session).lean();
        if (!plan) throw Error('Plan definition required');
        if (sub.planWork?.operationId === operationId || (sub.planWork?.targetPlanSlug === planKey &&
            sub.planWork?.targetRevision === plan.configRevision)) return sub;
        sub.planWork = createPlanWork({ plan, operationId, reconciliationType });
        await sub.save({ session });
        return sub;
    });
}

const due = now => ({ 'planWork.status':{ $in:['pending','running','failed'] },
    'planWork.nextRetryAt':{ $lte:now }, 'planWork.attempts':{ $lt:RECONCILIATION_MAX_ATTEMPTS } });
async function claimPage(subscriptionId, now = new Date()) {
    return Subscription.findOneAndUpdate({ _id:subscriptionId, ...due(now) }, {
        $set:{ 'planWork.status':'running', 'planWork.lease':randomUUID(),
            'planWork.nextRetryAt':new Date(+now + LEASE), 'planWork.lastAttemptAt':now },
        $inc:{ 'planWork.attempts':1 }
    }, { returnDocument:'after', writeConcern:{ w:'majority' } }).lean();
}

function ownerOf(claim) {
    return { _id:claim._id, shopId:claim.shopId, 'planWork.operationId':claim.planWork.operationId,
        'planWork.lease':claim.planWork.lease, 'planWork.status':'running' };
}
async function runClaim(claim, now = new Date()) {
    const owner = ownerOf(claim);
    const result = await transaction(async session => {
        const sub = await Subscription.findOne({ ...owner, 'planWork.nextRetryAt':{ $gt:now } }).session(session).lean();
        if (!sub) return null;
        const work = sub.planWork;
        work.summary ??= {};
        const plan = await VendorPlan.findOneAndUpdate({ _id:sub.planId, slug:sub.activePlanSlug,
            configRevision:work.targetRevision }, { $inc:{ salesRevision:1 } },
            { session, timestamps:false, returnDocument:'after' }).lean();
        if (!plan || work.targetPlanSlug !== sub.activePlanSlug || !stages.includes(work.stage)) throw Error('Target review required');
        const context = { session, shopId:sub.shopId, plan:mergePlan(plan), work, now };
        const page = await (stages.indexOf(work.stage) < 3 ? productsPage : featurePage)(context);
        work.processed += page.length;
        work.cursor = page.at(-1)?._id || null;
        if (page.length < PAGE) {
            work.cursor = null;
            work.stage = stages[stages.indexOf(work.stage) + 1] || 'done';
        }
        work.attempts = 0;
        work.lease = null;
        work.lastError = '';
        work.status = work.stage === 'done' ? 'completed' : 'pending';
        work.nextRetryAt = work.status === 'completed' ? null : new Date();
        if (work.status === 'completed') {
            work.completedAt = new Date();
            delete work.keep;
            await logPlatformAudit({ session, strict:true, action:'billing.reconciliation_completed', entityType:'Subscription',
                entityId:sub._id, shop_id:sub.shopId, message:'Plan reconciliation completed',
                metadata:{ operationId:work.operationId, summary:work.summary } });
        }
        const final = await Subscription.updateOne({ ...owner, 'planWork.nextRetryAt':{ $gt:new Date() } },
            { $set:{ planWork:work } }, { session });
        if (!final.matchedCount) throw Error('Lease lost');
        return work;
    });
    if (result) await Promise.allSettled([cache.delPattern('storefront:*:' + claim.shopId + ':*'),
        cache.delPattern('admin:dashboard-overview:' + claim.shopId + ':*'), cache.del('subscription:usage:' + claim.shopId)]);
    return result;
}
async function executePendingSubscriptionReconciliation({ subscriptionId, now = new Date() }) {
    const claim = await claimPage(subscriptionId, now);
    if (!claim) return null;
    try { return await runClaim(claim, now); }
    catch {
        const attempt = claim.planWork.attempts;
        await Subscription.updateOne(ownerOf(claim), { $set:{ 'planWork.status':'failed', 'planWork.lease':null,
            'planWork.lastError':'PAGE_FAILED', 'planWork.nextRetryAt':attempt < RECONCILIATION_MAX_ATTEMPTS ?
                getReconciliationRetryAt(attempt, now) : null } });
        throw Error('Reconciliation page requires retry or review');
    }
}

async function processPendingSubscriptionReconciliations({ limit = 20, now = new Date() } = {}) {
    let completed = 0, failed = 0;
    const plans = await VendorPlan.find({ 'rollout.status':'pending','rollout.nextRetryAt':{ $lte:now } })
        .sort({ 'rollout.nextRetryAt':1, _id:1 }).limit(4).select('_id').lean();
    for (const plan of plans) {
        try { await dispatchRollout(plan._id, now); } catch { failed++; }
    }
    const exhausted = await Subscription.find({ 'planWork.status':'running', 'planWork.nextRetryAt':{ $lte:now },
        'planWork.attempts':{ $gte:RECONCILIATION_MAX_ATTEMPTS } }).limit(PAGE).lean();
    for (const sub of exhausted) {
        await Subscription.updateOne(ownerOf(sub), { $set:{ 'planWork.status':'failed', 'planWork.nextRetryAt':null,
            'planWork.lastError':'LEASE_EXHAUSTED', 'planWork.lease':null } });
        failed++;
    }
    const rows = await Subscription.find(due(now)).select('_id').sort({ 'planWork.nextRetryAt':1, _id:1 })
        .limit(Math.max(1, Math.min(PAGE, limit))).lean();
    for (const row of rows) {
        try {
            const work = await executePendingSubscriptionReconciliation({ subscriptionId:row._id, now:new Date(Math.max(+now, Date.now())) });
            if (work?.status === 'completed') completed++;
        } catch { failed++; }
    }
    return { processed:rows.length, completed, failed };
}
module.exports = { MAX_PRODUCT_COUNT, RECONCILIATION_MAX_ATTEMPTS, getReconciliationRetryAt, compareProductsForRetention,
    getUniqueMediaSources, buildRetentionSelection, createPlanWork, scheduleRollout, dispatchRollout, claimPage, runClaim,
    scheduleSubscriptionReconciliation, executePendingSubscriptionReconciliation, processPendingSubscriptionReconciliations };
