'use strict';

const boundedTransaction = require('./boundedTransaction');
const mongoose = require('mongoose');
const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const Order = require('../models/Order');
const Shop = require('../models/Shop');
const Job = require('../models/Job');
const Intent = require('../models/ShipmentIntent');
const { loadPathaoShop, preparePathao, sendPathao } = require('./pathaoSyncJobService');
const { createRedxParcel, buildRedxParcelPayload } = require('./redx/redxService');
const { COURIER_CREDENTIAL_SELECT } = require('./courierConfigService');
const adapter = require('./orders/dispatchAdapter');

const LEASE = 60000;
const JOB_LOCK = 300000;
const cancelled = reason => ({ cancelled: true, reason });
const busy = { busy: true };
const stale = () => { throw Object.assign(new Error('Shipment ownership changed.'), { stale: true }); };
const same = (a, b) => String(a) === String(b);
const scope = intent => ({ _id: intent.orderId, shop_id: intent.shop_id });
const lease = intent => ({
    _id: intent._id, shop_id: intent.shop_id, active: true, operationId: intent.operationId,
    state: intent.state, fence: intent.fence, owner: intent.owner, $expr: { $gt: ['$leaseUntil', '$$NOW'] }
});
const transact = fn => boundedTransaction(mongoose.connection, fn, {
    readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, maxCommitTimeMS: 4000, timeoutMS: 10000
});
const checkWrite = async query => {
    if ((await query).matchedCount !== 1) stale();
};

// A write to each lock document makes revocation and takeover conflict with
// this handoff. An in-memory job or a matching operation ID alone is insufficient.
async function locked(job, session) {
    if (!job?.lockId || !(job.lockedAt instanceof Date) || job.queue !== 'courier' ||
        typeof job.payload?.operationId !== 'string' || !job.payload.operationId) stale();
    const current = await Job.findOneAndUpdate({
        _id: job._id, shop_id: job.shop_id, queue: 'courier', name: job.name, status: 'running',
        lockId: job.lockId, lockedAt: job.lockedAt,
        $expr: { $gt: ['$lockedAt', { $subtract: ['$$NOW', JOB_LOCK] }] }
    }, { $currentDate: { updatedAt: true } }, { session, timestamps: false })
        .select('+payload +lockId').lean();
    if (!current || !isDeepStrictEqual(current.payload, job.payload)) stale();
    return current;
}

async function load(job, session, current, intent) {
    const { eligible, verifyRequest } = require('./orders/shipmentIntent');
    const order = await Order.findOne({ ...scope(intent), isDeleted: false,
        shipmentVersion: intent.expectedVersion, shipmentState: intent.state })
        .select('+payment.verifiedCollection').session(session);
    const shop = intent.provider === 'pathao' ? await loadPathaoShop(job.shop_id, session)
        : await Shop.findById(job.shop_id).select(COURIER_CREDENTIAL_SELECT).session(session);
    if (!shop || !order || !['Pending', 'Confirmed', 'Processing'].includes(order.status) ||
        !same(intent.orderId, current.payload.orderId) || !same(intent.jobId, current._id) ||
        (intent.provider === 'pathao' ? current.name !== 'pathao.sync_order' :
            current.name !== 'courier.create_parcel' || current.payload.provider !== 'redx')) {
        throw new Error('Shipment context invalid.');
    }
    if (await eligible(shop, order, session) === false) throw new Error('Shop unavailable.');
    await verifyRequest(intent, current, order, session, shop);
    if (!adapter.available()) throw new Error('No verified dispatch adapter.');
    if (intent.provider === 'redx') {
        buildRedxParcelPayload({ order, shop, shipmentInput: current.payload.shipmentInput });
    }
    return { order, shop, payload: current.payload };
}

const orderProjection = (intent, state, patch, session) => checkWrite(Order.updateOne({
    ...scope(intent), shipmentVersion: intent.expectedVersion, shipmentState: intent.state
}, { $set: { shipmentState: state, ...patch } }, { session }));

async function claim(job) {
    const owner = randomUUID();
    return transact(async session => {
        const current = await locked(job, session);
        const intent = await Intent.findOne({ shop_id: current.shop_id, jobId: current._id, active: true,
            operationId: current.payload.operationId }).session(session).lean();
        if (!intent) return cancelled('Shipment intent unavailable.');
        if (intent.state === 'claimed' && intent.leaseUntil > new Date()) return busy;
        if (!['queued', 'claimed'].includes(intent.state)) return cancelled('Shipment already handed off or held.');
        const loaded = await load(job, session, current, intent);
        const filter = { _id: intent._id, state: intent.state, active: true, fence: intent.fence };
        if (intent.state === 'claimed') filter.$expr = { $lte: ['$leaseUntil', '$$NOW'] };
        const claimed = await Intent.findOneAndUpdate(filter, {
            $set: { state: 'claimed', owner, leaseUntil: new Date(Date.now() + LEASE) }, $inc: { fence: 1 }
        }, { session, returnDocument: 'after' }).lean();
        if (!claimed) stale();
        await orderProjection(intent, 'claimed', { 'courierShipment.status': 'syncing',
            ...(intent.provider === 'pathao' ? { pathaoSyncStatus: 'syncing' } : {}) }, session);
        return { intent: claimed, shop: loaded.shop };
    });
}

async function begin(job, claimed) {
    return transact(async session => {
        const current = await locked(job, session);
        const intent = await Intent.findOne(lease(claimed)).session(session).lean();
        if (!intent) stale();
        const context = await load(job, session, current, intent);
        const submitting = await Intent.findOneAndUpdate(lease(intent), { $set: {
            state: 'submitting', submittedAt: new Date(), leaseUntil: new Date(Date.now() + LEASE)
        } }, { session, returnDocument: 'after' }).lean();
        if (!submitting) stale();
        await orderProjection(intent, 'submitting', {}, session);
        return { ...context, intent: submitting };
    });
}

function holdFields(intent) {
    return { 'courierShipment.status': 'failed', 'courierShipment.lastError': 'Shipment requires review.',
        ...(intent.provider === 'pathao' ? { pathaoSyncStatus: 'failed', pathaoLastError: 'Shipment requires review.' } : {}) };
}

async function hold(intent, filter, session, state, reviewReason) {
    await checkWrite(Intent.updateOne(filter, { $set: { state, reviewReason, intervention: true },
        $unset: { owner: 1, leaseUntil: 1 } }, { session }));
    // Keep the intervention even if the order is missing or no longer matches.
    await Order.updateOne({ ...scope(intent), shipmentVersion: intent.expectedVersion, shipmentState: intent.state },
        { $set: { shipmentState: state, ...holdFields(intent) } }, { session });
}

// A rejected preflight from the actual queue runner becomes an operational
// hold before the runner retires the job. No provider call has happened.
async function holdQueued(job) {
    await transact(async session => {
        const current = await locked(job, session);
        const queued = await Intent.findOne({ shop_id: current.shop_id, jobId: current._id, active: true,
            operationId: current.payload.operationId, state: 'queued' }).session(session).lean();
        if (queued) await hold(queued, { _id: queued._id, state: 'queued', active: true }, session,
            'reconciliation_required', 'preflight_failed');
    });
}

const reference = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,99}$/.test(value);
async function finish(job, intent, result) {
    return transact(async session => {
        await locked(job, session);
        const order = await Order.findOne(scope(intent)).session(session).lean();
        const current = order && !order.isDeleted && order.shipmentVersion === intent.expectedVersion &&
            order.shipmentState === 'submitting' && ['Pending', 'Confirmed', 'Processing'].includes(order.status);
        if (result?.nonAcceptance === true && result.operationId === intent.operationId &&
            reference(result.evidence) && current) {
            await checkWrite(Intent.updateOne(lease(intent), { $set: {
                active: false, state: 'confirmed_failed', failureEvidence: result.evidence
            }, $unset: { owner: 1, leaseUntil: 1 } }, { session }));
            await orderProjection(intent, 'confirmed_failed', holdFields(intent), session);
            return cancelled('Provider non-acceptance confirmed.');
        }
        if (!reference(result)) {
            await hold(intent, lease(intent), session, 'unknown', 'no_verified_acknowledgement');
            return cancelled('Shipment outcome unknown.');
        }
        const state = current ? 'accepted' : 'reconciliation_required';
        await checkWrite(Intent.updateOne(lease(intent), { $set: { state, providerReference: result,
            acceptedAt: new Date(), intervention: !current, ...(!current ? { reviewReason: 'late_acceptance' } : {})
        }, $unset: { owner: 1, leaseUntil: 1 } }, { session }));
        if (order && order.shipmentVersion === intent.expectedVersion && order.shipmentState === 'submitting') {
            const pathao = intent.provider === 'pathao';
            await orderProjection(intent, state, {
                ...(current && order.status === 'Pending' ? { status: 'Confirmed' } : {}),
                shippingProvider: intent.provider, 'shipping.courier': pathao ? 'Pathao' : 'RedX',
                'shipping.trackingId': result, 'courierShipment.provider': intent.provider,
                'courierShipment.trackingId': result, 'courierShipment.status': 'synced',
                'courierShipment.createdAt': new Date(), 'courierShipment.lastSyncedAt': new Date(),
                'courierShipment.lastError': '',
                ...(pathao ? { pathaoConsignmentId: result, isPathaoSynced: true,
                    pathaoSyncStatus: 'synced', pathaoLastError: '' } : {})
            }, session);
        }
        return current ? { accepted: true } : cancelled('Late acceptance requires review.');
    });
}

async function processRedxCreateParcelJob({ shop, order, payload }) {
    const result = await createRedxParcel({ shop, order, shipmentInput: payload.shipmentInput });
    return result.trackingId;
}

async function processCourierJob(job) {
    if (!job?.payload?.operationId) return cancelled('Unbound legacy shipment.');
    let claimed;
    try { claimed = await claim(job); }
    catch (error) {
        if (error.stale) return cancelled('Invalid or stale courier job.');
        return { ...cancelled('Shipment validation requires review.'), blocked: true };
    }
    if (!claimed.intent) return claimed;
    let context, authentication;
    try {
        if (claimed.intent.provider === 'pathao') authentication = await preparePathao(claimed.shop);
        context = await begin(job, claimed.intent);
    } catch {
        // This filter cannot release a committed submitting transition whose acknowledgement was lost.
        await transact(async session => {
            await locked(job, session);
            await hold(claimed.intent, lease(claimed.intent), session, 'reconciliation_required', 'preflight_changed');
        }).catch(() => {});
        return cancelled('Courier preflight changed.');
    }
    // No provider effect in a retriable transaction. No second send even
    // when the reply or the database confirmation disappears.
    const { intent } = context;
    let result;
    try {
        result = await adapter.submit(() => intent.provider === 'pathao'
            ? sendPathao(context, authentication) : processRedxCreateParcelJob(context), intent);
        return await finish(job, intent, result);
    } catch {
        await transact(async session => {
            await hold(intent, lease(intent), session, 'unknown', 'delivery_or_acknowledgement_uncertain');
        }).catch(() => {});
        if (reference(result)) {
            // Late replies are observations only. Never give a stale worker
            // authority over state, tracking, cancellation or a later owner.
            await Intent.updateOne({ _id: intent._id, operationId: intent.operationId,
                shop_id: intent.shop_id, submittedAt: intent.submittedAt,
                state: { $in: ['submitting', 'unknown', 'reconciliation_required'] },
                'lateObservation.reference': null }, { $set: {
                lateObservation: { reference: result, observedAt: new Date(), fence: intent.fence },
                intervention: true
            } }, { writeConcern: { w: 'majority' }, maxTimeMS: 3500 }).catch(() => {});
        }
        return cancelled('Shipment outcome uncertain.');
    }
}

async function recoverExpiredSubmissions(limit = 20) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw Error('Invalid sweep limit.');
    const expired = await Intent.find({ state: 'submitting', active: true, leaseUntil: { $lte: new Date() } })
        .sort({ leaseUntil: 1 }).limit(limit).setOptions({ maxTimeMS: 3500 }).lean();
    let count = 0;
    for (const row of expired) {
        try {
            await transact(session => hold(row, { ...lease(row), $expr: { $lte: ['$leaseUntil', '$$NOW'] } },
                session, 'unknown', 'submission_lease_expired'));
            count++;
        } catch (error) { if (!error.stale) throw error; }
    }
    return count;
}

module.exports = { processCourierJob, holdQueued, recoverExpiredSubmissions };
