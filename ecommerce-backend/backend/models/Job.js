const mongoose = require('mongoose');
const { Schema } = mongoose;

const JOB_STATUSES = ['queued', 'running', 'completed', 'failed', 'dead', 'cancelled'];

const jobSchema = new Schema({
    queue: {
        type: String,
        required: true,
        trim: true,
        index: true
    },
    name: {
        type: String,
        required: true,
        trim: true,
        index: true
    },
    payload: {
        type: Schema.Types.Mixed,
        default: {},
        select: false
    },
    shop_id: {
        type: Schema.Types.ObjectId,
        ref: 'Shop',
        default: null,
        index: true
    },
    inputFingerprint: { type: String, immutable: true, select: false },
    handoffAt: { type: Date, select: false },
    requestedAt: { type: Date, immutable: true, select: false },
    entitlementVersion: {
        type: Number,
        min: 0,
        default: null
    },
    status: {
        type: String,
        enum: JOB_STATUSES,
        default: 'queued',
        index: true
    },
    attempts: {
        type: Number,
        default: 0,
        min: 0
    },
    maxAttempts: {
        type: Number,
        default: 5,
        min: 1
    },
    runAt: {
        type: Date,
        default: Date.now,
        index: true
    },
    lockedAt: {
        type: Date,
        default: null
    },
    lockId: {
        type: String,
        trim: true,
        default: '',
        select: false
    },
    lastError: {
        type: String,
        trim: true,
        maxlength: 2000,
        default: ''
    },
    cancelledAt: {
        type: Date,
        default: null
    },
    cancellationReason: {
        type: String,
        trim: true,
        maxlength: 500,
        default: ''
    },
    idempotencyKey: {
        type: String,
        trim: true,
        minlength: 1,
        default: undefined
    }
}, { timestamps: true });

jobSchema.index({ status: 1, runAt: 1, queue: 1 });
// Platform jobs share the null (including legacy missing) shop namespace.
// Keep unkeyed jobs out of the uniqueness constraint.
jobSchema.index(
    { shop_id: 1, queue: 1, name: 1, idempotencyKey: 1 },
    {
        name: 'job_scope_idempotency_v2',
        unique: true,
        partialFilterExpression: { idempotencyKey: { $type: 'string', $gt: '' } }
    }
);

const Job = mongoose.model('Job', jobSchema);
Job.STATUSES = JOB_STATUSES;

module.exports = Job;
