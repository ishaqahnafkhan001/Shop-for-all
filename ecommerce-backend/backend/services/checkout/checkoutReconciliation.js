'use strict';

const recoveryKeys = require('./recoveryKeys');

const { randomUUID, createHash } = require('node:crypto');
const Attempt = require('../../models/CheckoutAttempt');
const Order = require('../../models/Order');
const { normalizeBDPhone } = require('../../utils/phoneUtils');

const WRITE = { writeConcern: { w: 'majority' }, timeoutMS: 3500 };
const latest = query => query.read('primary').readConcern('majority').setOptions({ timeoutMS: 3500 }).lean();
const hash = fields => createHash('sha256').update(JSON.stringify(fields)).digest('hex');
const contactHashes = (shop, phone) => recoveryKeys.candidates('guest-contact',
    ['recent-guest-contact', String(shop), normalizeBDPhone(phone)]);
const contactHash = (...args) => contactHashes(...args)[0];

function receiptDigest(record) {
    return hash([record._id, String(record.shop_id), String(record.orderId), record.operationId,
        record.actor, record.sessionDigest, record.fingerprint, record.receipt]);
}

const findOrder = attempt => latest(Order.findOne({ shop_id: attempt.shop_id, _id: attempt.orderId })
    .select('_id shop_id customer checkoutIdempotencyKey pricing.total isDeleted +checkoutIdentity shipping.address.phone'));

function matchesOrder(a, order) {
    if (a.phase === 'prepared' || !order || order.isDeleted || a.version !== 1 || !order.checkoutIdempotencyKey ||
        String(order.shop_id) !== String(a.shop_id) || String(order._id) !== String(a.orderId) ||
        hash(['checkout', String(a.shop_id), order.checkoutIdempotencyKey]) !== a._id ||
        String(a.receipt?.orderId) !== String(order._id) || a.receipt.total !== order.pricing?.total) return false;
    if (a.operationId && (String(a.customerId) !== String(order.customer) || a.receiptDigest !== receiptDigest(a))) return false;
    if (a.receipt.order) {
        return order.checkoutIdentity?.mode === 'guest' && String(a.receipt.order._id) === String(order._id)
            && a.receipt.order.pricing?.total === a.receipt.total;
    }
    return order.checkoutIdentity?.mode === 'account' && a.actor === hash(['customer',
        String(order.checkoutIdentity.accountId), String(order.customer)]);
}

// Only the live HTTP owner can hand a reservation to MongoDB for commit.
// A crashed prepared owner is fenced by the sweep before it may resume.
const beginCommit = async (id, order) => {
    const result = await Attempt.findOneAndUpdate({
        _id: id._id, shop_id: id.shopId, orderId: order._id, operationId: id.operationId,
        state: 'pending', phase: 'prepared', reconcileOwner: null,
        $expr: { $gt: ['$reconcileAfter', '$$NOW'] }
    }, { $set: { phase: 'committing' } }, { ...WRITE, returnDocument: 'after' }).select('_id').lean();
    if (!result) throw Object.assign(new Error('Reservation lost'), { code: 'CHECKOUT_IN_PROGRESS' });
};

const terminal = (state, phase) => ({
    $set: { state, phase, decisionAt: new Date() },
    $unset: { activeSession: 1, reconcileOwner: 1, reconcileUntil: 1, reconcileAfter: 1, reviewReason: 1 }
});
const confirm = (id, order) => Attempt.updateOne({ _id: id._id, shop_id: id.shopId, orderId: order._id,
    state: 'pending' }, terminal('confirmed', 'committed'), WRITE);

// Group only known successful commits finishing in this turn. Every branch
// identifies one pending attempt, including its owner. The actual commit,
// preparation, CAS and all replay/reconciliation reads stay independent.
// Missing acknowledgements keep the existing durable recovery path.
const committedOwner = (id, order) => ({
    _id: id._id, shop_id: id.shopId, orderId: order._id, operationId: id.operationId,
    state: 'pending', phase: 'committing'
});
const confirmOwner = filter => Attempt.updateOne(filter, terminal('confirmed', 'committed'), WRITE);
let finished = [];
async function markFinished() {
    const batch = finished;
    finished = [];
    try {
        if (batch.length === 1) {
            await confirmOwner(batch[0].filter);
        } else {
            // Keep retryable one-document writes. Never combine tenant IDs
            // and order IDs into independent lists or modify a newer owner.
            await Attempt.bulkWrite(batch.map(({ filter }) => ({ updateOne: {
                filter, update: terminal('confirmed', 'committed')
            } })), { ...WRITE, ordered: false });
        }
        for (const entry of batch) entry.resolve();
    } catch (error) {
        for (const entry of batch) entry.reject(error);
    }
}
function confirmCommitted(id, order) {
    if (!id.operationId || !id._id || !id.shopId || !order?._id) {
        return Promise.reject(new Error('Missing checkout owner'));
    }
    const filter = committedOwner(id, order);
    if (finished.length >= 24) return confirmOwner(filter);
    return new Promise((resolve, reject) => {
        finished.push({ filter, resolve, reject });
        if (finished.length === 1) setImmediate(markFinished);
    });
}

const failKnown = (id, order) => Attempt.updateOne({ _id: id._id, shop_id: id.shopId, orderId: order._id,
    actor: id.actor, operationId: id.operationId, state: 'pending', reconcileOwner: null },
terminal('failed', 'aborted'), WRITE);

async function claim(now = new Date()) {
    const owner = randomUUID();
    return Attempt.findOneAndUpdate({
        state: 'pending',
        $and: [
            { $or: [{ reconcileAfter: { $lte: now } }, { reconcileAfter: null }] },
            { $or: [{ reconcileUntil: { $lte: now } }, { reconcileUntil: null }] }
        ]
    }, {
        $inc: { reconcileFence: 1 },
        $set: { reconcileOwner: owner, reconcileUntil: new Date(now.getTime() + 30000) }
    }, { ...WRITE, sort: { reconcileAfter: 1, _id: 1 }, returnDocument: 'after' }).lean();
}

async function reconcileClaim(a) {
    const order = await findOrder(a);
    const filter = { _id: a._id, shop_id: a.shop_id, orderId: a.orderId, state: 'pending',
        operationId: a.operationId ?? null, phase: a.phase ?? null, reconcileOwner: a.reconcileOwner,
        reconcileFence: a.reconcileFence, $expr: { $gt: ['$reconcileUntil', '$$NOW'] } };
    let update, decision;
    if (matchesOrder(a, order) && a.phase !== 'prepared') {
        decision = 'committed';
        update = terminal('confirmed', 'committed');
    } else if (!order && a.phase === 'prepared' && a.operationId && a.receiptDigest === receiptDigest(a)) {
        // No commit could have been issued without moving out of prepared.
        // This CAS prevents that transition forever for this operation.
        filter.$expr = { $and: [filter.$expr, { $lte: ['$reconcileAfter', '$$NOW'] }] };
        filter.receiptDigest = a.receiptDigest;
        decision = 'abandoned';
        update = terminal('abandoned', 'abandoned');
    } else {
        decision = !order && a.phase === 'committing' ? 'unknown' : 'inconsistent';
        update = { $set: { reviewReason: decision, reconcileAfter: new Date(Date.now() + 300000) },
            $unset: { reconcileOwner: 1, reconcileUntil: 1 } };
    }
    const result = await Attempt.updateOne(filter, update, WRITE);
    return result.modifiedCount === 1 ? decision : 'stale';
}

async function sweep({ limit = 20 } = {}) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError('Invalid checkout batch size');
    const counts = { scanned: 0, committed: 0, abandoned: 0, unknown: 0, inconsistent: 0, stale: 0 };
    const until = Date.now() + 5000;
    while (counts.scanned < limit && Date.now() < until) {
        const row = await claim();
        if (!row) break;
        counts.scanned++;
        counts[await reconcileClaim(row)]++;
    }
    return counts;
}

async function reviewQueue(req, res) {
    res.set('Cache-Control', 'no-store');
    if (!req.platformAuthTime || req.platformAuthTime !== req.user?.authTime || !req.user.accountId) {
        return res.status(403).json({ success: false, code: 'RECENT_AUTH_REQUIRED', requestId: req.id });
    }
    const { after } = req.query;
    if (after !== undefined && (typeof after !== 'string' || !/^[a-f0-9]{64}$/.test(after))) {
        return res.status(400).json({ success: false, code: 'INVALID_CURSOR', requestId: req.id });
    }
    const rows = await latest(Attempt.find({ state: 'pending', reviewReason: { $in: ['unknown', 'inconsistent'] },
        ...(after ? { _id: { $gt: after } } : {}) }).sort({ _id: 1 }).limit(50)
        .select('_id shop_id orderId operationId reviewReason createdAt reconcileAfter'));
    return res.json({ success: true, data: rows, next: rows.length === 50 ? rows.at(-1)._id : null });
}

module.exports = { WRITE, latest, contactHash, contactHashes, receiptDigest, findOrder, matchesOrder, beginCommit, confirmCommitted,
    confirm, failKnown, claim, reconcileClaim, sweep, reviewQueue };
