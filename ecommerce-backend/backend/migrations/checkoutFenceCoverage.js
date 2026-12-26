'use strict';

const { PLAN_ORDER } = require('../config/subscriptionPlans');
const { slots, version } = require('../config/planCheckoutFences');

// One read-only snapshot avoids a false warning across first use or a
// concurrent definition edit. Never create or heal guards during inspection.
async function completeCheckoutFences(db) {
    const session = db.client.startSession({ snapshot: true });
    const read = (name, projection, limit) => db.collection(name)
        .find({}, { projection, session, maxTimeMS: 4000 }).limit(limit + 1).toArray();
    try {
        const plans = await read('vendorplans', { checkoutFenceVersion: 1, configRevision: 1 }, PLAN_ORDER.length);
        if (plans.length > PLAN_ORDER.length) return false;
        const expected = new Map();
        for (const plan of plans) {
            if (plan.configRevision !== undefined &&
                (!Number.isSafeInteger(plan.configRevision) || plan.configRevision < 1)) return false;
            if (plan.checkoutFenceVersion === undefined) continue;
            if (plan.checkoutFenceVersion !== version || plan._id?._bsontype !== 'ObjectId') return false;
            const revision = plan.configRevision === undefined ? 0 : plan.configRevision;
            for (let slot = 0; slot < slots; slot++) expected.set(plan._id + '/' + slot, revision);
        }
        const guards = await read('plancheckoutfences', { planId: 1, slot: 1, revision: 1, stamp: 1 }, expected.size);
        if (guards.length !== expected.size) return false;
        for (const row of guards) {
            if (row.planId?._bsontype !== 'ObjectId' || row.stamp?._bsontype !== 'ObjectId' ||
                !Number.isInteger(row.slot)) return false;
            const key = row.planId + '/' + row.slot;
            if (!expected.has(key) || expected.get(key) !== row.revision) return false;
            expected.delete(key);
        }
        return expected.size === 0;
    } finally {
        await session.endSession();
    }
}

module.exports = { completeCheckoutFences };
