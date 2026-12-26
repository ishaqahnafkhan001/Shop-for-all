'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { randomUUID } = require('node:crypto');
const { addCheckoutProof, createLaunchSafetyContext, makeCheckoutPayload, DEFAULT_PASSWORD,
    Order, InventoryLog, Promotion, Product } = require('../helpers/launchSafetyHarness');
const { authorizeSale } = require('../../services/billing/orderAccess');
const { completeCheckoutFences } = require('../../migrations/checkoutFenceCoverage');
const Plan = require('../../models/VendorPlan');
const Guard = require('../../models/PlanCheckoutFence');
const OTP = require('../../models/OTP');
const Job = require('../../models/Job');

async function fixture(t) {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const { product, variant } = ctx.data.products.productA;
    const planId = ctx.data.plans.pro._id;
    const scope = { shop_id: shopA._id };
    const client = ctx.client();
    const prepare = (promoted = false) => addCheckoutProof({ shop: shopA, payload: {
        ...makeCheckoutPayload({ product, variant, promotionCode: promoted ? 'SAVEA' : undefined }),
        idempotencyKey: randomUUID()
    } });
    const submit = body => client.unsafePost('/api/public/orders', body);
    const plan = () => Plan.findById(planId).lean();
    const guards = () => Guard.find({ planId }).sort({ slot: 1 }).lean();
    const state = async () => ({
        stock: (await Product.findById(product._id)).variants.id(variant._id).stock,
        accepted: await Order.countDocuments(scope),
        logs: await InventoryLog.countDocuments(scope),
        used: (await Promotion.findOne({ ...scope, code: 'SAVEA' })).usageCount,
        notices: await Job.countDocuments({ ...scope, name: { $in: ['shop.new_order', 'order.placed_receipt'] } })
    });
    const admin = ctx.superAdminClient();
    assert.equal((await admin.unsafePost('/api/auth/step-up', { password: DEFAULT_PASSWORD })).status, 200);
    const edit = patch => admin.unsafePost('/api/super-admin/plans', {
        slug: 'pro', expectedVersion: 0, ...patch
    });
    const initial = await prepare();
    assert.ok(initial.checkoutQuote);
    assert.equal((await guards()).length, 0, 'Read-only quotes cannot enroll a plan');
    const first = await submit(initial);
    assert.equal(first.status, 201, first.text);
    assert.equal((await guards()).length, 64);
    assert.ok(await completeCheckoutFences(mongoose.connection.db));
    const preview = body => client.unsafePost('/api/storefront/launchshopa/checkout/quote', body);
    return { planId, shopA, shopB, prepare, preview, submit, state, guards, edit, plan, initial, first };
}

for (const revoke of [false, true]) test('PL-01 an enrolled plan edit during checkout fences ' +
    (revoke ? 'a coupon revocation' : 'a revision with an unchanged payable'), async t => {
    const f = await fixture(t);
    const request = await f.prepare(true);
    assert.ok(request.checkoutQuote);
    const before = await f.state();
    const prior = await f.guards();
    const apply = Guard.updateOne;
    let edited;
    // Force a real authenticated edit to commit between the sale snapshot
    // and its guard write. The transaction has already debited stock here.
    t.mock.method(Guard, 'updateOne', async function (...args) {
        if (!edited) edited = await f.edit(revoke ? { features: { coupons: false } } : { monthlyPrice: 1234 });
        return apply.apply(this, args);
    });
    const result = await f.submit(request);
    assert.equal(edited?.status, 200, edited?.text);
    assert.equal(result.status, revoke ? 403 : 409, result.text);
    assert.equal(result.body.code, revoke ? 'SUBSCRIPTION_INACTIVE' : 'QUOTE_CHANGED');
    if (!revoke) assert.equal(result.body.quote.totalPaisa, 116000);
    const after = await f.guards();
    assert.equal(after.length, prior.length);
    assert.ok(after.every((row, i) => row.revision === 2 && !row.stamp.equals(prior[i].stamp)));
    const proof = await OTP.findOne({ 'metadata.checkoutSessionId': request.checkoutSessionId });
    assert.ok(proof.verifiedAt && !proof.consumedAt && !proof.usedAt);
    const replay = await f.submit(f.initial);
    assert.equal(replay.status, 200, replay.text);
    assert.equal(replay.body.orderId, f.first.body.orderId);
    assert.deepEqual(await f.state(), before);
});

const transaction = async t => {
    const session = await mongoose.startSession();
    t.after(async () => {
        if (session.inTransaction()) await session.abortTransaction().catch(() => {});
        await session.endSession();
    });
    session.startTransaction({ readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    return session;
};

test('CO-39 two shops on one plan can hold independent admission writes before either commits', async t => {
    const f = await fixture(t);
    const previous = await f.guards();
    const original = await f.plan();
    const a = await transaction(t), b = await transaction(t);
    const first = await authorizeSale(f.shopA._id, a);
    const second = await authorizeSale(f.shopB._id, b);
    const slots = [Guard.slotFor(f.shopA._id), Guard.slotFor(f.shopB._id)].sort((x, y) => x - y);
    assert.notEqual(slots[0], slots[1]);
    await first.fence();
    await second.fence();
    await b.commitTransaction();
    await a.commitTransaction();
    assert.deepEqual(await f.plan(), original);
    const current = await f.guards();
    assert.deepEqual(current.filter((row, i) => !row.stamp.equals(previous[i].stamp)).map(r => r.slot), slots);
});

test('PL-01 a stale plan writer and a colliding slot must both retry against the committed admission', async t => {
    const f = await fixture(t);
    const plan = await f.plan();
    const editor = await transaction(t), other = await transaction(t);
    const stale = await Plan.findById(f.planId).session(editor).lean();
    const old = await Plan.findById(f.planId).session(other).lean();
    const alias = new mongoose.Types.ObjectId('ffffff' + String(f.shopA._id).slice(6));
    assert.notEqual(String(alias), String(f.shopA._id));
    assert.equal(Guard.slotFor(alias), Guard.slotFor(f.shopA._id));
    const purchase = await f.submit(await f.prepare());
    assert.equal(purchase.status, 201, purchase.text);
    const conflict = error => error.code === 112 && error.hasErrorLabel('TransientTransactionError');
    await assert.rejects(Plan.writeDefinition(stale, { monthlyPrice: 1234 }, editor), conflict);
    await assert.rejects(Plan.fenceCheckout(old, alias, other), conflict);
    assert.deepEqual(await f.plan(), plan);
    assert.ok(await completeCheckoutFences(mongoose.connection.db));
});

test('EA-14 coverage distinguishes a pre-versioned plan from a broken revision and incomplete restore', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const key = { _id: ctx.data.plans.pro._id };
    const db = mongoose.connection.db;
    await Plan.collection.updateOne(key, { $unset: { configRevision: 1 } });
    assert.equal(await completeCheckoutFences(db), true);
    await Plan.collection.updateOne(key, { $set: { configRevision: 0 } });
    assert.equal(await completeCheckoutFences(db), false);
    await Plan.collection.updateOne(key, { $set: { configRevision: 1, checkoutFenceVersion: 1 } });
    assert.equal(await completeCheckoutFences(db), false);
    await Guard.insertMany(Guard.slots.map(slot => ({
        planId: key._id, slot, revision: 1, stamp: new mongoose.Types.ObjectId()
    })));
    assert.equal(await completeCheckoutFences(db), true);
    await Guard.collection.updateOne({ planId: key._id, slot: 63 }, { $inc: { revision: 1 } });
    assert.equal(await completeCheckoutFences(db), false);
});

test('PL-01 missing guard blocks purchase and rolls back the complete definition edit without auto-repair', async t => {
    const f = await fixture(t);
    const prior = await f.plan();
    const request = await f.prepare();
    const before = await f.state();
    await assert.rejects(Plan.updateOne({ _id: f.planId }, { $unset: { checkoutFenceVersion: 1 } }),
        { code: 'PLAN_REVIEW_REQUIRED' });
    const bypass = await Plan.updateOne({ _id: f.planId }, { $set: { 'features.coupons': false } });
    assert.equal(bypass.matchedCount, 0);
    // Corrupt only this disposable replica. The runtime roles have no removal grant.
    await Guard.collection.deleteOne({ planId: f.planId, slot: Guard.slotFor(f.shopA._id) });
    assert.equal(await completeCheckoutFences(mongoose.connection.db), false);
    const remaining = await f.guards();
    const denied = await f.submit(request);
    assert.equal(denied.status, 409, denied.text);
    assert.equal(denied.body.code, 'PLAN_REVIEW_REQUIRED');
    const edit = await f.edit({ monthlyPrice: 1234 });
    assert.equal(edit.status, 409, edit.text);
    assert.equal(edit.body.code, 'PLAN_REVIEW_REQUIRED');
    assert.deepEqual(await f.plan(), prior);
    assert.deepEqual(await f.guards(), remaining);
    assert.deepEqual(await f.state(), before);
});

test('CO-39 sale admission binds the joined plan to its exact tenant, slug and live revision', async t => {
    const f = await fixture(t);
    const Subscription = require('../../models/Subscription');
    const shopId = f.shopA._id;
    const plan = await f.plan();
    const lookup = t.mock.method(Plan, 'findOne');
    const fresh = await transaction(t);
    const terms = await authorizeSale(shopId, fresh);
    assert.deepEqual(terms.pricingPolicy.slice(0, 2), [String(plan._id), plan.configRevision]);
    assert.equal(lookup.mock.callCount(), 0, 'canonical plan needs no second lookup');
    await fresh.abortTransaction();

    const before = await f.state();
    const request = await f.prepare();
    await Subscription.collection.updateOne({ shopId }, { $set: { activePlanSlug: 'starter' } });
    const denied = await f.submit(request);
    assert.equal(denied.body.code, 'SUBSCRIPTION_INACTIVE', denied.text);
    assert.deepEqual(await f.state(), before);
    const proof = await OTP.findOne({ 'metadata.checkoutSessionId': request.checkoutSessionId });
    assert.ok(proof.verifiedAt && !proof.consumedAt && !proof.usedAt);
    const other = await transaction(t);
    const neighbor = await authorizeSale(f.shopB._id, other);
    assert.equal(neighbor.pricingPolicy[0], String(plan._id));
});

test('CO-39 legacy plan text retains the original scoped lookup and cannot silently select a different plan', async t => {
    const f = await fixture(t);
    const Subscription = require('../../models/Subscription');
    const shopId = f.shopA._id;
    const original = await f.plan();
    await Subscription.collection.updateOne({ shopId }, { $set: { planId: String(f.planId) } });
    const lookup = t.mock.method(Plan, 'findOne');
    const tx = await transaction(t);
    const terms = await authorizeSale(shopId, tx);
    assert.equal(lookup.mock.callCount(), 1);
    assert.equal(terms.pricingPolicy[0], String(f.planId));
    assert.equal(terms.pricingPolicy[1], original.configRevision);
    await tx.abortTransaction();
    await Subscription.collection.updateOne({ shopId }, { $set: { planId: String(new mongoose.Types.ObjectId()) } });
    const retry = await transaction(t);
    await assert.rejects(authorizeSale(shopId, retry), { code: 'SUBSCRIPTION_INACTIVE' });
});

test('CO-39 matching legacy plan fields still require the model lookup on quote and purchase', async t => {
    const f = await fixture(t);
    const Subscription = require('../../models/Subscription');
    const shopId = f.shopA._id;
    const request = await f.prepare();
    const before = await f.state();
    const original = await f.plan();
    const lookup = t.mock.method(Plan, 'findOne');
    async function check() {
        for (const send of [f.preview, f.submit]) {
            const calls = lookup.mock.callCount();
            const result = await send(request);
            assert.equal(result.body.code, 'SUBSCRIPTION_INACTIVE', result.text);
            assert.ok(lookup.mock.callCount() > calls);
            assert.deepEqual(await f.state(), before);
            const proof = await OTP.findOne({ 'metadata.checkoutSessionId': request.checkoutSessionId });
            assert.ok(proof.verifiedAt && !proof.consumedAt && !proof.usedAt);
        }
    }
    const slug = ' Pro ';
    await Plan.collection.updateOne({ _id: f.planId }, { $set: { slug } });
    await Subscription.collection.updateOne({ shopId }, { $set: { activePlanSlug: slug } });
    await check();
    // Distinct BSON types with the same printed ID must never be interchangeable.
    const textId = String(new mongoose.Types.ObjectId());
    await Plan.collection.insertOne({ ...original, _id: textId, name: 'Legacy plan' });
    await Subscription.collection.updateOne({ shopId }, { $set: { activePlanSlug: original.slug, planId: textId } });
    await check();
});
