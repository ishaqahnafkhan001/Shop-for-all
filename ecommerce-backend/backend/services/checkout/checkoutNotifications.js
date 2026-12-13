'use strict';

const Job = require('../../models/Job');
const { inputFingerprint } = require('../jobQueueService');
const { newOrderRequest } = require('../shopEventNotificationService');
const { orderReceiptRequest } = require('../orders/orderEmailService');

const same = (a, b) => Boolean(a && b && String(a) === String(b));

// Only for a newly inserted order. Recovery and replay return the existing
// receipt before reaching this path. Both durable intents belong to this
// transaction, even when the guest receipt will ultimately be suppressed.
async function enqueueCheckoutNotifications({ shop_id, order, customer, session, admission, checkDeadline }) {
    if (!session?.inTransaction() || !order?._id || !same(order.shop_id, shop_id) ||
        !same(customer?.shop_id, shop_id) || !same(customer?._id, order.customer)) {
        throw new Error('Invalid checkout notification scope.');
    }
    const entitlementVersion = admission.notificationVersion(shop_id, session);
    const requests = [
        orderReceiptRequest({ shopId: shop_id, order, customer, session }),
        newOrderRequest({ shop_id, order, session })
    ].filter(Boolean);
    const scopes = requests.map(({ queue, name, idempotencyKey }) => ({ queue, name, idempotencyKey }));
    const existing = await Job.find({ shop_id, $or: scopes })
        .select('queue name idempotencyKey +inputFingerprint').session(session)
        .setOptions({ timeoutMS: checkDeadline() }).lean();
    const pending = [];
    for (const request of requests) {
        const { queue, name, idempotencyKey, payload, maxAttempts } = request;
        const fingerprint = inputFingerprint(request);
        const found = existing.find(row => row.queue === queue && row.name === name &&
            row.idempotencyKey === idempotencyKey);
        if (found) {
            if (found.inputFingerprint !== fingerprint) {
                throw Object.assign(new Error('Conflicting checkout job.'), { code: 'JOB_INPUT_CONFLICT' });
            }
            continue;
        }
        pending.push({ shop_id, queue, name, idempotencyKey, payload, maxAttempts,
            entitlementVersion, requestedAt: null, runAt: new Date(), inputFingerprint: fingerprint });
    }
    if (!pending.length) return;
    // Job has no document save hooks. Keep schema validation, timestamps,
    // scoped uniqueness and ordered insertion. Never accept a partial write.
    const saved = await Job.insertMany(pending, { session, ordered: true, timeoutMS: checkDeadline() });
    if (saved.length !== pending.length) throw new Error('Incomplete checkout notifications.');
}

module.exports = { enqueueCheckoutNotifications };
