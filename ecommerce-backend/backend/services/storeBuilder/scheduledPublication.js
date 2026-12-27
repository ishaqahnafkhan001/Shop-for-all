'use strict';

const { randomUUID } = require('node:crypto');
const Job = require('../../models/Job');
const Shop = require('../../models/Shop');
const Draft = require('../../models/StoreBuilderDraft');
const Account = require('../../models/Account');
const User = require('../../models/User');
const ShopMembership = require('../../models/ShopMembership');
const VendorVerification = require('../../models/VendorVerification');
const { linked, accessible, staffGrant } = require('../identity/session');
const { verificationBlocked } = require('../identity/access');
const { getShopPlanAccess } = require('../billing/planAccessService');
const { logAudit } = require('../auditLogService');
const { enqueueJob, owned, inputFingerprint } = require('../jobQueueService');
const { publishStoreBuilder, buildRevisionFilter, assertFormaEditorVisible, usesChapterPages } = require('./storeBuilderService');
const { draftConflict, draftWriteFilter } = require('./draftConcurrency');
const cache = require('../cacheService');
const logger = require('../logger');

const PUBLICATION_QUEUE = 'store-builder-publication';
const jobScope = shop_id => ({ queue: PUBLICATION_QUEUE, name: 'publish', shop_id });
const open = ['queued', 'running', 'failed'];
const changed = 'The draft or published store changed. Review the current draft and schedule it again.';
const denied = 'The original editor or store no longer has publishing access.';
const cancelled = 'Cancelled by an editor.';
const transactionOptions = { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } };
const problem = (statusCode, code, message) => Object.assign(new Error(message), { statusCode, code });

function readTime(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return null;
    const date = new Date(value);
    const iso = value.includes('.') ? value : value.slice(0, -1) + '.000Z';
    return Number.isFinite(+date) && date.toISOString() === iso ? date : null;
}

// Keep the existing, versioned server draft as the only source of content.
// The draft already pins its media. A discard, replacement or revision change
// invalidates the job, even if a new draft is created in the same millisecond.
const sameDraft = (payload, shop, draft) => Boolean(draft && shop &&
    Number(shop.themeRevision || 0) === payload.expectedRevision &&
    draft.basedOnRevision === payload.expectedRevision &&
    String(draft._id) === payload.draftId &&
    draft.updatedAt?.toISOString() === payload.expectedDraftUpdatedAt);

function describe(job, shop, draft) {
    if (!job) return null;
    const { expectedRevision, expectedDraftUpdatedAt } = job.payload;
    const result = { id: String(job._id), shopId: String(job.shop_id), publishAt: job.requestedAt,
        expectedRevision, expectedDraftUpdatedAt, updatedAt: job.updatedAt };
    if (job.status === 'completed') return { ...result, status: 'published',
        message: 'Scheduled changes were published.', publishedRevision: expectedRevision + 1 };
    if (job.status === 'cancelled') {
        if (job.cancellationReason === cancelled) return { ...result, status: 'cancelled', message: cancelled };
        return { ...result, status: 'skipped', message: job.cancellationReason === changed ? changed : denied };
    }
    if (job.status === 'dead') return { ...result, status: 'failed',
        message: 'Publication failed. Review your draft before scheduling again.' };
    if (!sameDraft(job.payload, shop, draft)) return { ...result, status: 'skipped', message: changed };
    return { ...result, status: 'scheduled', message: job.status === 'failed'
        ? 'Publication will retry automatically.' : 'Changing or discarding this draft will skip publication.' };
}

const currentJob = (shop, session = null) => shop?.storeBuilderScheduleId
    ? Job.findOne({ ...jobScope(shop._id), _id: shop.storeBuilderScheduleId }).select('+payload +requestedAt').session(session).lean()
    : null;
const shopQuery = shopId => Shop.findById(shopId).select('themeRevision +storeBuilderScheduleId').lean();
const draftQuery = shopId => Draft.findOne({ shop_id: shopId }).select('basedOnRevision updatedAt').lean();

async function getPublication(shopId) {
    const shop = await shopQuery(shopId);
    if (!shop?.storeBuilderScheduleId) return null;
    const [job, draft] = await Promise.all([currentJob(shop), draftQuery(shopId)]);
    return describe(job, shop, draft);
}

const stop = reason => ({ status: 'cancelled', cancelledAt: new Date(), cancellationReason: reason,
    lockedAt: null, lockId: '', lastError: '' });

async function schedulePublication(req) {
    const shopId = req.tenantId;
    const { publishAt, expectedRevision, expectedDraftUpdatedAt, expectedShopId } = req.body || {};
    const target = readTime(publishAt);
    const now = Date.now();
    if (!target || +target <= now || +target > now + 365 * 86400000) {
        throw problem(400, 'INVALID_PUBLISH_AT', 'Choose a future publication time within 365 days.');
    }
    if (typeof expectedShopId !== 'string' || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0 ||
        !readTime(expectedDraftUpdatedAt)) {
        throw problem(400, 'DRAFT_VERSION_REQUIRED', 'Wait for a saved draft before scheduling.');
    }
    return Job.db.transaction(async session => {
        const shop = await shopQuery(shopId).select('branding.heroHidden').session(session);
        const draft = await draftQuery(shopId).select('theme').session(session);
        if (!shop || !draft || Number(shop.themeRevision || 0) !== expectedRevision ||
            draft.basedOnRevision !== expectedRevision || draft.updatedAt.toISOString() !== expectedDraftUpdatedAt) throw draftConflict();
        assertFormaEditorVisible(draft.theme, shop.branding);
        if (usesChapterPages(draft.theme)) {
            await require('../assets/chapterPages').validatePages(shopId, draft.theme, { publishAt: target, session });
        }
        const previous = await currentJob(shop, session);
        if (previous && open.includes(previous.status)) {
            if (sameDraft(previous.payload, shop, draft)) {
                if (+previous.requestedAt === +target && previous.payload.userId === String(req.user._id)) {
                    return describe(previous, shop, draft);
                }
                throw problem(409, 'SCHEDULE_EXISTS', 'Cancel the current scheduled publication before choosing another time.');
            }
            await Job.updateOne({ ...jobScope(shopId), _id: previous._id, status: { $in: open } },
                { $set: stop(changed) }, { session });
        }
        const job = await enqueueJob({ ...jobScope(shopId), session, runAt: target, idempotencyKey: randomUUID(),
            payload: { expectedRevision, expectedDraftUpdatedAt, draftId: String(draft._id),
                userId: String(req.user._id), accountId: req.user.accountId, membershipId: req.user.membershipId } });
        // A single shop pointer serializes concurrent schedulers. The draft write
        // fence leaves the editor's version token unchanged.
        const pinned = await Draft.updateOne({ ...draftWriteFilter(shopId, expectedDraftUpdatedAt), _id: draft._id },
            { $set: { scheduledPublicationId: job._id } }, { session, timestamps: false });
        const pointer = await Shop.updateOne(buildRevisionFilter(shopId, expectedRevision),
            { $set: { storeBuilderScheduleId: job._id } }, { session, timestamps: false });
        if (pinned.matchedCount !== 1 || pointer.matchedCount !== 1) throw draftConflict();
        await logAudit({ req, shop_id: shopId, action: 'store_builder.scheduled', entityType: 'ShopTheme',
            entityId: shopId, after: { publishAt: target, expectedRevision, scheduleId: job._id }, session, strict: true });
        return describe(job, shop, draft);
    }, transactionOptions);
}

async function cancelPublication(req) {
    const shopId = req.tenantId;
    if (!/^[0-9a-f]{24}$/i.test(req.params.id)) throw problem(404, 'SCHEDULE_NOT_FOUND', 'No publication found.');
    return Job.db.transaction(async session => {
        const shop = await shopQuery(shopId).session(session);
        if (String(shop?.storeBuilderScheduleId) !== req.params.id) throw problem(404, 'SCHEDULE_NOT_FOUND', 'No publication found.');
        const job = await Job.findOneAndUpdate({ ...jobScope(shopId), _id: req.params.id, status: { $in: open } },
            { $set: stop(cancelled) }, { session, returnDocument: 'after' }).select('+payload +requestedAt').lean();
        if (!job) throw problem(409, 'SCHEDULE_FINISHED', 'This publication has already finished.');
        await logAudit({ req, shop_id: shopId, action: 'store_builder.schedule_cancelled', entityType: 'ShopTheme',
            entityId: shopId, metadata: { scheduleId: job._id }, session, strict: true });
        return describe(job);
    }, transactionOptions);
}

// Resolve the current links and capabilities. No login token, passwords or
// permission snapshots are stored in the queued operation.
async function publisher(shop, payload) {
    const [account, user, membership, verification, access] = await Promise.all([
        Account.findById(payload.accountId).select('email status platformRole').lean(),
        User.findOne({ _id: payload.userId, shop_id: shop._id }).select('email fullName role account_id membership_id shop_id status checkoutGuest').lean(),
        ShopMembership.findOne({ _id: payload.membershipId, shop_id: shop._id }).lean(),
        VendorVerification.findOne({ shop_id: shop._id }).select('status verificationDeadline').lean(),
        getShopPlanAccess(shop._id)
    ]);
    if (!linked(account, user, membership) || !['VendorAdmin', 'VendorStaff'].includes(user.role) ||
        !accessible(shop, user.role) || verificationBlocked(shop, verification) ||
        !access.shopOperational || !access.isOperational || !access.features?.storeBuilder) return null;
    if (user.role === 'VendorStaff' && (await staffGrant(user, membership))?.permissions?.storeBuilder !== true) return null;
    return user;
}

async function processScheduledPublication(job) {
    if (job.queue !== PUBLICATION_QUEUE || job.name !== 'publish' || job.inputFingerprint !== inputFingerprint(job) ||
        !job.requestedAt || +job.requestedAt > Date.now() || !await Job.exists(owned(job))) return { busy: true };
    const shopId = job.shop_id;
    const [shop, draft] = await Promise.all([
        Shop.findById(shopId).select('themeRevision +storeBuilderScheduleId createdAt verification suspensionReason restrictions isActive approvalStatus').lean(),
        Draft.findOne({ shop_id: shopId, _id: job.payload.draftId }).lean()
    ]);
    if (String(shop?.storeBuilderScheduleId) !== String(job._id) || !sameDraft(job.payload, shop, draft)) {
        return { cancelled: true, reason: changed };
    }
    const user = await publisher(shop, job.payload);
    if (!user) return { cancelled: true, reason: denied };
    try {
        await publishStoreBuilder({ shopId, req: { user }, theme: draft.theme, searchAliases: draft.searchAliases,
            storewideDiscount: draft.storewideDiscount, scheduledJob: job,
            expectedRevision: job.payload.expectedRevision, expectedDraftUpdatedAt: job.payload.expectedDraftUpdatedAt,
            audit: { action: 'store_builder.published', metadata: { scheduleId: job._id, publishAt: job.requestedAt } } });
    } catch (error) {
        if (error.statusCode === 409) return { cancelled: true, reason: changed };
        if (error.statusCode === 403) return { cancelled: true, reason: denied };
        if (error.statusCode >= 400 && error.statusCode < 500) error.permanent = true;
        throw error;
    }
    // Revision-keyed caches cannot serve a new revision under the previous key.
    await Promise.all([cache.del('storefront:settings:' + shopId),
        cache.delPattern('storefront:settings:' + shopId + ':*'),
        cache.delPattern('storefront:bootstrap:' + shopId + ':*')])
        .catch(() => logger.warn('store_builder_cache_invalidation_pending', { shopId, jobId: job._id }));
    return { committed: true };
}

module.exports = { PUBLICATION_QUEUE, processScheduledPublication, getPublication, schedulePublication, cancelPublication };
