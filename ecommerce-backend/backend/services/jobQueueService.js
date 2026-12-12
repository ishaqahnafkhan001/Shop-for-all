const crypto = require('crypto');
const { isObjectIdOrHexString } = require('mongoose');
const Job = require('../models/Job');
const Subscription = require('../models/Subscription');
const logger = require('./logger');

const DEFAULT_LOCK_MS = 5 * 60 * 1000;

const toErrorMessage = (error) => String(error?.message || error || 'Unknown job error').slice(0, 2000);

const getBackoffRunAt = (attempts) => {
    const delayMs = Math.min(15 * 60 * 1000, Math.max(10 * 1000, attempts * attempts * 10 * 1000));
    return new Date(Date.now() + delayMs);
};

const enqueueJob = async ({
    queue,
    name,
    payload = {},
    shop_id = null,
    runAt = new Date(),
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
    // A duplicate insert aborts a transaction. Check existing jobs before
    // inserting and let the caller handle a race by retrying the transaction.
    if (session && scope.idempotencyKey) {
        const existing = await Job.findOne(scope).session(session);
        if (existing) return existing;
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
            runAt,
            maxAttempts,
            entitlementVersion: subscription?.entitlementVersion ?? null
        };

        if (session) {
            const [job] = await Job.create([data], { session });
            return job;
        }

        return await Job.create(data);
    } catch (error) {
        if (!session && scope.idempotencyKey && error?.code === 11000 && error.keyPattern?.idempotencyKey === 1) {
            // An old global index can still reject a different tenant until
            // migration. Never return that tenant's job or requeue a prior job.
            const existing = await Job.findOne(scope);
            if (existing) return existing;
        }
        throw error;
    }
};

const claimNextJob = async ({ queues = [], lockMs = DEFAULT_LOCK_MS } = {}) => {
    const lockId = crypto.randomUUID();
    const now = new Date();
    const staleLockDate = new Date(Date.now() - lockMs);
    const query = {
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

    return Job.findOneAndUpdate(
        query,
        {
            $set: {
                status: 'running',
                lockedAt: now,
                lockId
            },
            $inc: { attempts: 1 }
        },
        {
            new: true,
            sort: { runAt: 1, createdAt: 1 }
        }
    ).select('+payload +lockId');
};

const completeJob = async (job) => (
    Job.updateOne(
        { _id: job._id, lockId: job.lockId },
        {
            $set: {
                status: 'completed',
                lockedAt: null,
                lockId: '',
                lastError: ''
            }
        }
    )
);

const cancelJob = async (job, reason = 'Cancelled') => (
    Job.updateOne(
        {
            _id: job._id,
            ...(job.lockId ? { lockId: job.lockId } : {})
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
        }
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
        }
    )
);

const failJob = async (job, error) => {
    const attempts = Number(job.attempts || 0);
    const maxAttempts = Number(job.maxAttempts || 5);
    const status = attempts >= maxAttempts ? 'dead' : 'failed';
    const runAt = status === 'dead' ? job.runAt : getBackoffRunAt(attempts);

    await Job.updateOne(
        { _id: job._id, lockId: job.lockId },
        {
            $set: {
                status,
                runAt,
                lockedAt: null,
                lockId: '',
                lastError: toErrorMessage(error)
            }
        }
    );

    logger.warn('job_failed', {
        jobId: job._id,
        queue: job.queue,
        name: job.name,
        attempts,
        maxAttempts,
        status,
        error
    });
};

const requeueJobs = async (query = {}) => (
    Job.updateMany(
        query,
        {
            $set: {
                status: 'queued',
                attempts: 0,
                runAt: new Date(),
                lockedAt: null,
                lockId: '',
                lastError: ''
            }
        }
    )
);

module.exports = {
    enqueueJob,
    claimNextJob,
    completeJob,
    cancelJob,
    cancelJobs,
    failJob,
    requeueJobs
};
