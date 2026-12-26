const crypto = require('crypto');
const { isObjectIdOrHexString } = require('mongoose');
const Job = require('../models/Job');
const Subscription = require('../models/Subscription');
const logger = require('./logger');

const DEFAULT_LOCK_MS = 5 * 60 * 1000;

// A retry must match the original immutable request. Never hash the next
// backoff deadline or the subscription revision observed at enqueue time.
const canonical = value => {
    if (Array.isArray(value)) return value.map(canonical);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
};
function inputFingerprint(job) {
    const request = {
        queue: job.queue, name: job.name, shop: job.shop_id ? String(job.shop_id).toLowerCase() : null,
        payload: job.payload || {}, requestedAt: job.requestedAt || null, maxAttempts: job.maxAttempts
    };
    const serialized = JSON.stringify(request, (key, value) => {
        if (typeof value === 'number' && !Number.isFinite(value)) throw new TypeError('Invalid job input.');
        return value;
    });
    return crypto.createHash('sha256').update(JSON.stringify(canonical(JSON.parse(serialized)))).digest('hex');
}
function compatible(existing, fingerprint, payload) {
    // Read-only historical dead-letter lookup. Never authorize its dispatch.
    if (!existing.inputFingerprint && existing.status === 'dead' && !Object.keys(payload).length) return existing;
    if (!existing.inputFingerprint || existing.inputFingerprint !== fingerprint) {
        throw Object.assign(new Error('Operation key already belongs to another job input.'), {
            statusCode: 409, code: 'JOB_INPUT_CONFLICT'
        });
    }
    const summary = existing.toObject();
    delete summary.inputFingerprint;
    return summary;
}
function owned(job) {
    if (!job.lockId || !job.lockedAt) throw new Error('Job ownership required.');
    return { _id: job._id, shop_id: job.shop_id, queue: job.queue, name: job.name,
        status: 'running', lockedAt: job.lockedAt, lockId: job.lockId,
        $expr: { $gt: ['$lockedAt', { $subtract: ['$$NOW', DEFAULT_LOCK_MS] }] } };
}
const durable = { writeConcern: { w: 'majority' } };
const beginHandoff = async job => {
    const result = await Job.updateOne({ ...owned(job), handoffAt: null },
        { $currentDate: { handoffAt: true } }, durable);
    if (result.modifiedCount !== 1) throw new Error('Lost delivery ownership.');
    job.handoffAt = new Date();
};
const quarantineStale = async () => {
    const stale = { status: 'running', inputFingerprint: { $type: 'string' }, idempotencyKey: { $gt: '' }, lockedAt: { $lte: new Date(Date.now() - DEFAULT_LOCK_MS) },
        $or: [{ handoffAt: { $type: 'date' } }, { $expr: { $gte: ['$attempts', '$maxAttempts'] } }] };
    const jobs = await Job.find(stale).select('_id').sort({ lockedAt: 1, _id: 1 }).limit(50).lean();
    if (!jobs.length) return 0;
    const result = await Job.updateMany({ ...stale, _id: { $in: jobs.map(j => j._id) } },
        { $set: { status: 'dead', lockId: '', lockedAt: null, lastError: 'Submission or exhausted lease requires review.' } }, durable);
    return result.modifiedCount;
};

const getBackoffRunAt = (attempts) => {
    const delayMs = Math.min(15 * 60 * 1000, Math.max(10 * 1000, attempts * attempts * 10 * 1000));
    return new Date(Date.now() + delayMs);
};

const enqueueJob = async ({
    queue,
    name,
    payload = {},
    shop_id = null,
    runAt = null,
    maxAttempts = 5,
    idempotencyKey = '',
    session = null
}) => {
    if (shop_id !== null && !isObjectIdOrHexString(shop_id)) throw new TypeError('Invalid job owner.');
    if (typeof queue !== 'string' || !queue.trim() || typeof name !== 'string' || !name.trim()) {
        throw new TypeError('A job queue and name are required.');
    }
    if (typeof idempotencyKey !== 'string' || (idempotencyKey && !idempotencyKey.trim())) {
        throw new TypeError('Invalid job idempotency key.');
    }
    const scope = { shop_id, queue: queue.trim(), name: name.trim() };
    if (idempotencyKey) scope.idempotencyKey = idempotencyKey.trim();
    const requestedAt = runAt === null ? null : new Date(runAt);
    if ((requestedAt && !Number.isFinite(+requestedAt)) || !Number.isSafeInteger(maxAttempts) || maxAttempts < 1) {
        throw new TypeError('Invalid job schedule or retry policy.');
    }
    const fingerprint = inputFingerprint({ ...scope, payload, requestedAt, maxAttempts });
    // A duplicate insert aborts a transaction. Check existing jobs before
    // inserting and let the caller handle a race by retrying the transaction.
    if (session && scope.idempotencyKey) {
        const existing = await Job.findOne(scope, '+inputFingerprint').session(session);
        if (existing) return compatible(existing, fingerprint, payload);
    }
    try {
        let subscriptionQuery = shop_id
            ? Subscription.findOne({ shopId: shop_id }).select('entitlementVersion').lean()
            : null;
        if (subscriptionQuery && session) subscriptionQuery = subscriptionQuery.session(session);
        const subscription = subscriptionQuery ? await subscriptionQuery : null;
        const data = {
            ...scope,
            payload,
            runAt: requestedAt || new Date(),
            requestedAt, inputFingerprint: fingerprint,
            maxAttempts,
            entitlementVersion: subscription?.entitlementVersion ?? null
        };

        if (session) {
            const [job] = await Job.create([data], { session });
            return job;
        }

        const [job] = await Job.create([data], durable);
        return job;
    } catch (error) {
        if (!session && scope.idempotencyKey && error?.code === 11000 && error.keyPattern?.idempotencyKey === 1) {
            // An old global index can still reject a different tenant until
            // migration. Never return that tenant's job or requeue a prior job.
            const existing = await Job.findOne(scope, '+inputFingerprint');
            if (existing) return compatible(existing, fingerprint, payload);
        }
        throw error;
    }
};

const claimNextJob = async ({ queues = [], lockMs = DEFAULT_LOCK_MS, verifiedOnly = false, afterTenant } = {}) => {
    const lockId = crypto.randomUUID();
    const now = new Date();
    const staleLockDate = new Date(Date.now() - lockMs);
    const query = {
        handoffAt: null,
        ...(verifiedOnly ? { inputFingerprint: { $type: 'string' }, idempotencyKey: { $gt: '' } } : {}),
        $expr: { $lt: ['$attempts', '$maxAttempts'] },
        $and: [
            queues.length ? { queue: { $in: queues } } : {},
            {
                $or: [
                    { status: 'queued', runAt: { $lte: now } },
                    { status: 'failed', runAt: { $lte: now } },
                    { status: 'running', lockedAt: { $lte: staleLockDate } }
                ]
            }
        ]
    };

    const claim = (scope, sort) => Job.findOneAndUpdate(
        scope,
        {
            $set: {
                status: 'running',
                lockedAt: now,
                lockId
            },
            $inc: { attempts: 1 }
        },
        {
            ...durable, returnDocument: 'after', sort
        }
    ).select('+payload +lockId +inputFingerprint +requestedAt +handoffAt');
    const oldest = { runAt: 1, createdAt: 1, _id: 1 };
    if (afterTenant === undefined) return claim(query, oldest);
    const tenantOrder = { shop_id: 1, ...oldest };
    const next = await claim({ ...query, shop_id: afterTenant === null ? { $type: 'objectId' } : { $gt: afterTenant } }, tenantOrder);
    return next || claim(query, tenantOrder);
};

const completeJob = async (job, session = null) => (
    Job.updateOne(
        owned(job),
        {
            $set: {
                status: 'completed',
                lockedAt: null,
                lockId: '',
                lastError: ''
            }
        }, session ? { session } : durable
    )
);

const cancelJob = async (job, reason = 'Cancelled') => (
    Job.updateOne(
        owned(job),
        {
            $set: {
                status: 'cancelled',
                cancelledAt: new Date(),
                cancellationReason: String(reason || 'Cancelled').slice(0, 500),
                lockedAt: null,
                lockId: '',
                lastError: ''
            }
        }, durable
    )
);

const cancelJobs = async (query = {}, reason = 'Cancelled') => (
    Job.updateMany(
        {
            ...query,
            status: { $in: ['queued', 'failed', 'running'] }
        },
        {
            $set: {
                status: 'cancelled',
                cancelledAt: new Date(),
                cancellationReason: String(reason || 'Cancelled').slice(0, 500),
                lockedAt: null,
                lockId: '',
                lastError: ''
            }
        }, durable
    )
);

const failJob = async (job, error) => {
    const attempts = Number(job.attempts || 0);
    const maxAttempts = Number(job.maxAttempts || 5);
    const status = job.handoffAt || attempts >= maxAttempts || error?.permanent ? 'dead' : 'failed';
    const runAt = status === 'dead' ? job.runAt : getBackoffRunAt(attempts);

    await Job.updateOne(
        owned(job),
        {
            $set: {
                status,
                runAt,
                lockedAt: null,
                lockId: '',
                lastError: job.handoffAt ? 'Provider outcome requires review.' : 'Worker attempt failed.'
            }
        }, durable
    );

    logger.warn('job_failed', {
        jobId: job._id,
        queue: job.queue,
        name: job.name,
        attempts,
        maxAttempts,
        status
    });
};

const requeueJobs = async (query = {}) => (
    Job.updateMany(
        { $and: [query, { queue: { $ne: 'courier' } }], status: 'failed', inputFingerprint: { $type: 'string' }, handoffAt: null },
        {
            $set: {
                status: 'queued',
                attempts: 0,
                runAt: new Date(),
                lockedAt: null,
                lockId: '',
                lastError: ''
            }
        }, durable
    )
);

const deferJob = (job, delay = 1000) => Job.updateOne(owned(job), {
    $set: { status: 'queued', lockedAt: null, lockId: '', runAt: new Date(Date.now() + delay) },
    $inc: { attempts: -1 }
}, durable);

module.exports = {
    inputFingerprint, owned, beginHandoff, quarantineStale, deferJob,
    enqueueJob,
    claimNextJob,
    completeJob,
    cancelJob,
    cancelJobs,
    failJob,
    requeueJobs
};
