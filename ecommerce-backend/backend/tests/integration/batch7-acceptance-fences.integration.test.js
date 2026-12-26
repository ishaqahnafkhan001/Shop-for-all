'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { connection } = require('mongoose');
const { createLaunchSafetyContext, makeCheckoutPayload, addCheckoutProof, InventoryLog }
    = require('../helpers/launchSafetyHarness');
const Subscription = require('../../models/Subscription');
const Plan = require('../../models/VendorPlan');
const Fence = require('../../models/PlanCheckoutFence');
const { syncSubscriptionPlans } = require('../../scripts/sync-subscription-plans');
const { scheduleRollout } = require('../../services/billing/subscriptionReconciliationService');

test('PL-01 a legacy plan edit read before first checkout advances all enrolled guards and rejects stale writes', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const { planId } = await Subscription.findOne({ shopId: shop._id });
    const current = () => Plan.findById(planId).lean();
    const guards = () => Fence.find({ planId }).sort({ slot: 1 }).lean();
    const prepare = () => addCheckoutProof({ shop, payload: {
        ...makeCheckoutPayload(ctx.data.products.productA), idempotencyKey: randomUUID()
    } });
    const client = ctx.client();
    const submit = body => client.unsafePost('/api/public/orders', body);
    const save = previous => connection.transaction(session => Plan.writeDefinition(previous, {
        monthlyPrice: previous.monthlyPrice + 1, rollout: scheduleRollout(1)
    }, session), { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });

    // Synthetic plan from before commercial revisions. An administrator reads
    // this version while there are no guards. The first checkout then commits.
    await Plan.collection.updateOne({ _id: planId }, { $unset: { configRevision: 1, __v: 1 } });
    const before = await current();
    assert.equal(before.configRevision, undefined);
    assert.equal(before.checkoutFenceVersion, undefined);
    assert.equal((await guards()).length, 0);
    const first = await prepare();
    const order = await submit(first);
    assert.equal(order.status, 201, order.text);
    const initial = await guards();
    assert.equal(initial.length, 64);
    assert.ok(initial.every((row, index) => row.slot === index && row.revision === 0));

    const pending = await prepare();
    assert.ok(pending.checkoutQuote);
    const result = await save(before);
    assert.equal(result.configRevision, 1);
    assert.equal(result.checkoutFenceVersion, 1);
    const revised = await guards();
    assert.equal(revised.length, initial.length);
    assert.ok(revised.every((row, i) => row.revision === 1 && !row.stamp.equals(initial[i].stamp)));
    assert.equal(await save(before), null);
    assert.deepEqual(await guards(), revised);
    const stale = await submit(pending);
    assert.equal(stale.status, 409);
    assert.equal(stale.body.code, 'QUOTE_CHANGED');
    assert.equal(stale.body.quote.totalPaisa, 128000);

    // Synchronization preserves rollout identity but must touch every guard.
    const definition = await current();
    await syncSubscriptionPlans();
    const synced = await current();
    assert.equal(synced.configRevision, 1);
    assert.equal(synced.rollout.operationId, definition.rollout.operationId);
    const refreshed = await guards();
    assert.equal(refreshed.length, initial.length);
    assert.ok(refreshed.every((row, i) => row.revision === 1 && !row.stamp.equals(revised[i].stamp)));
    const replay = await submit(first);
    assert.equal(replay.status, 200);
    assert.equal(replay.body.orderId, order.body.orderId);
    assert.equal(await InventoryLog.countDocuments({ shop_id: shop._id, change: -1 }), 1);
});
