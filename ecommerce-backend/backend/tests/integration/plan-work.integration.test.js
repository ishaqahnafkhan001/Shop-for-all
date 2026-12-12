'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createLaunchSafetyContext, Product, createProduct, makeCheckoutPayload, addCheckoutProof,
    Order, InventoryLog, setShopPlan } = require('../helpers/launchSafetyHarness');
const Subscription = require('../../models/Subscription');
const VendorPlan = require('../../models/VendorPlan');
const User = require('../../models/User');
const ShopMembership = require('../../models/ShopMembership');
const { scheduleDowngrade, cancelScheduledDowngrade, executeScheduledDowngrade } = require('../../services/billing/subscriptionDowngradeService');
const { executePendingSubscriptionReconciliation: tick, createPlanWork, claimPage, runClaim,
    dispatchRollout, scheduleRollout } = require('../../services/billing/subscriptionReconciliationService');

async function fixture(t) {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const shopId = shop._id;
    const read = () => Subscription.findOne({ shopId }).lean();
    const id = (await read())._id;
    const product = ctx.data.products.productA.product;
    const start = async () => {
        const plan = await VendorPlan.findOne({ slug:'pro' }).lean();
        const planWork = createPlanWork({ plan, operationId: randomUUID() });
        await Subscription.updateOne({ shopId }, { $set: { planWork } });
        return planWork;
    };
    return { ctx, shop, shopId, product, id, read, start };
}

test('downgrade intent survives a plan rollout, ignores foreign cancellation and preserves scheduled archival', async t => {
    const { shop, shopId, product, id, read } = await fixture(t);
    await VendorPlan.updateOne({ slug:'starter' }, { $set:{ 'limits.productCount':1, productLimit:1,
        'features.scheduledProductPublishing':false } });
    const second = await createProduct({ shop, title:'Scheduled', slug:'scheduled-item' });
    await Product.updateOne({ _id:second.product._id }, { $set:{ publicationStatus:'scheduled', status:'Draft', publishAt:new Date() } });
    const scheduled = await scheduleDowngrade({ shopId, targetPlanRef:'starter', retainedProductIds:[product._id] });
    const before = await read();
    const operationId = scheduled.reconciliation.operationId;
    assert.equal(await cancelScheduledDowngrade({ shopId, operationId:randomUUID() }), null);
    const rollout = scheduleRollout(2);
    const plan = await VendorPlan.findOneAndUpdate({ slug:'pro' }, { $set:{ configRevision:2, rollout } }, { returnDocument:'after' });
    await Promise.all([dispatchRollout(plan._id, new Date()), dispatchRollout(plan._id, new Date())]);
    assert.equal((await VendorPlan.findById(plan._id)).rollout.processed, 2);
    assert.deepEqual((await read()).reconciliation, before.reconciliation);
    assert.equal(await executeScheduledDowngrade({ subscriptionId:id, operationId }), null);
    const now = new Date(+before.pendingPlanEffectiveAt + 1);
    await executeScheduledDowngrade({ subscriptionId:id, operationId, now });
    const sub = await read();
    assert.equal(sub.activePlanSlug, 'starter');
    assert.equal(sub.planWork.operationId, operationId);
    assert.deepEqual(sub.currentPeriodEnd, before.currentPeriodEnd);
    for (let n=0; n<12 && (await read()).planWork.status !== 'completed'; n++) {
        const claim = await claimPage(id);
        assert.ok(claim);
        await runClaim(claim);
    }
    assert.equal((await read()).planWork.status, 'completed');
    const paused = await Product.findById(second.product._id);
    assert.equal(paused.status, 'Archived');
    assert.equal(paused.isActive, false);
    assert.equal(paused.publicationStatus, 'draft');
    assert.equal(paused.planArchive.active, true);
    assert.equal((await Product.findById(product._id)).status, 'Published');
});

test('interrupted page has one lease winner, bounded cursor resume and no stale completion', async t => {
    const { shopId, id, read, start } = await fixture(t);
    await start();
    const docs = Array.from({ length:34 }, (_,i) => ({ shop_id:shopId, title:'Page '+i,
        slug:'page-'+i, status:'Draft', isDeleted:false, isActive:false }));
    await Product.collection.insertMany(docs);
    const stale = await claimPage(id);
    assert.equal(await claimPage(id), null);
    await Subscription.updateOne({ _id:id }, { $set:{ 'planWork.nextRetryAt':new Date(0) } });
    const winner = await claimPage(id);
    assert.notEqual(winner.planWork.lease, stale.planWork.lease);
    assert.equal(await runClaim(stale), null);
    await runClaim(winner);
    const first = (await read()).planWork;
    assert.equal(first.processed, 32);
    assert.ok(first.cursor);
    await tick({ subscriptionId:id });
    const second = (await read()).planWork;
    assert.equal(second.processed, 35);
    assert.equal(second.stage, 'archive');
    assert.equal(await runClaim(winner), null);
});

test('changed plan revision holds an old reconciliation page without touching the listing', async t => {
    const { id, read, start, product } = await fixture(t);
    await start();
    await tick({ subscriptionId:id });
    const previous = await Product.findById(product._id).lean();
    await VendorPlan.updateOne({ slug:'pro' }, { $inc:{ configRevision:1 } });
    await assert.rejects(tick({ subscriptionId:id }), /review/);
    assert.deepEqual(await Product.findById(product._id).lean(), previous);
    const work = (await read()).planWork;
    assert.equal(work.status, 'failed');
    assert.equal(work.attempts, 1);
    assert.ok(work.nextRetryAt > new Date());
});

test('platform rejects unusable quota values before a rollout and preserves explicit unlimited counts', async t => {
    const { ctx } = await fixture(t);
    const client = ctx.superAdminClient();
    const { DEFAULT_PASSWORD } = require('../helpers/launchSafetyHarness');
    assert.equal((await client.unsafePost('/api/auth/step-up', { password:DEFAULT_PASSWORD })).status,200);
    const post = patch => client.unsafePost('/api/super-admin/plans', { slug:'pro', ...patch });
    const read = () => VendorPlan.findOne({ slug:'pro' }).lean();
    const original = await read();
    for (const patch of [
        { limits:{ productCount:10001 } }, { productLimit:10001 }, { limits:{ productCount:2.5 } },
        { limits:{ staffAccounts:0.5 } }, { limits:{ aiProductCreationsPerWeek:-1 } },
        { limits:{ imagesPerProduct:true } }, { staffLimit:'' }, { limits:{ productCount:[2] } },
        { limits:{ productCount:null }, productLimit:1 }
    ]) {
        const result = await post(patch);
        assert.equal(result.status,400,JSON.stringify(result.body));
        assert.equal(result.body.code,'INVALID_PLAN_LIMIT');
    }
    assert.deepEqual(await read(),original);
    assert.equal((await post({ limits:{ productCount:2 } })).status,409);
    const listed = await client.get('/api/super-admin/plans');
    const before = listed.body.data.find(row => row.slug === 'pro');
    let expectedVersion = before.version;
    for (const count of [10000,0,null]) {
        const result = await post({ expectedVersion, limits:{ productCount:count, staffAccounts:null } });
        assert.equal(result.status,200,JSON.stringify(result.body));
        expectedVersion = result.body.data.version;
        assert.equal((await post({ expectedVersion:before.version, limits:{ productCount:3 } })).status,409);
        const plan = await read();
        assert.equal(plan.limits.productCount,count);
        assert.equal(plan.productLimit,count);
        assert.equal(plan.limits.staffAccounts,null);
        assert.equal(plan.staffLimit,null);
        assert.equal(plan.monthlyPrice,original.monthlyPrice);
        assert.equal(plan.rollout.revision,plan.configRevision);
    }
});

test('new quotas honor available prior choices without making completed selections mandatory', async t => {
    const { shop, shopId, product, id, read } = await fixture(t);
    const chosen = await createProduct({ shop, title:'Chosen', slug:'chosen' });
    const old = await createProduct({ shop, title:'Removed', slug:'removed' });
    const plan = await VendorPlan.findOne({ slug:'pro' }).lean();
    const ids = [chosen.product._id,old.product._id];
    const work = createPlanWork({ plan, retainedProductIds:ids, operationId:randomUUID(), reconciliationType:'downgrade' });
    await Subscription.updateOne({ shopId }, { $set:{ planWork:{ ...work, status:'completed', stage:'done' } } });
    await Product.updateOne({ _id:old.product._id }, { $set:{ isDeleted:true } });
    await Product.updateOne({ _id:chosen.product._id }, { $set:{ status:'Draft' } });
    await VendorPlan.updateOne({ _id:plan._id }, { $set:{ 'limits.productCount':1, configRevision:2, rollout:scheduleRollout(2) } });
    await dispatchRollout(plan._id,new Date());
    await tick({ subscriptionId:id });
    const next = (await read()).planWork;
    assert.equal(next.stage,'archive');
    assert.deepEqual(next.keep,[String(chosen.product._id)]);
    await tick({ subscriptionId:id });
    assert.equal((await Product.findById(product._id)).status,'Archived');
    assert.equal((await Product.findById(chosen.product._id)).status,'Draft');
});

test('zero-seat suspension advances staff status and session revisions exactly once', async t => {
    const { ctx, shopId, id, start } = await fixture(t);
    const { user, membership } = ctx.data.identities.staffA;
    await VendorPlan.updateOne({ slug:'pro' }, { $set:{ 'limits.staffAccounts':0 } });
    await start();
    await Subscription.updateOne({ shopId }, { $set:{ 'planWork.stage':'staff' } });
    const before = await User.findById(user._id).lean();
    const claim = await claimPage(id);
    assert.equal((await runClaim(claim)).stage,'sales');
    assert.equal(await runClaim(claim),null);
    const after = await User.findById(user._id).lean();
    assert.equal(after.status,'Suspended');
    assert.equal(after.statusRevision,before.statusRevision+1);
    assert.equal(after.sessionVersion,before.sessionVersion+1);
    assert.equal((await ShopMembership.findById(membership._id)).status,'Suspended');
});

test('effective cancellation rejects new checkout but preserves confirmed recovery, tracking and eligible cancellation', async t => {
    const { ctx, shop, shopId, product } = await fixture(t);
    const client = ctx.client();
    const payload = () => addCheckoutProof({ shop, payload:{ ...makeCheckoutPayload(ctx.data.products.productA), idempotencyKey:randomUUID() } });
    const first = await payload();
    const placed = await client.unsafePost('/api/public/orders', first);
    assert.equal(placed.status, 201);
    const second = await payload();
    await Subscription.updateOne({ shopId }, { $set:{ cancelEffectiveAt:new Date(Date.now()-1) } });
    const stock = async () => (await Product.findById(product._id)).variants[0].stock;
    const balance = await stock();
    const logs = await InventoryLog.countDocuments({ shop_id:shopId });
    const denied = await client.unsafePost('/api/public/orders', second);
    assert.equal(denied.status,403);
    assert.equal(denied.body.code,'SUBSCRIPTION_INACTIVE');
    assert.equal(await stock(),balance);
    assert.equal(await InventoryLog.countDocuments({ shop_id:shopId }),logs);
    assert.equal(await Order.countDocuments({ shop_id:shopId, checkoutIdempotencyKey:second.idempotencyKey }),0);
    const replay = await client.unsafePost('/api/public/orders', first);
    assert.equal(replay.status,200);
    assert.equal(replay.body.orderId,placed.body.orderId);
    const history = await ctx.customerAClient().get('/api/storefront/launchshopa/my-orders');
    assert.equal(history.status, 200);
    const cancel = await ctx.vendorAClient().unsafePatch('/api/admin/orders/'+placed.body.orderId+'/cancel', { reason:'Customer request' });
    assert.equal(cancel.status,200,JSON.stringify(cancel.body));
    assert.equal(await stock(),balance+1);
});

test('inventory reporting requires paid capability on every analytics surface', async t => {
    const { ctx, shopId } = await fixture(t);
    const client = ctx.vendorAClient();
    const { grant } = ctx.data.identities.staffA;
    const refresh = async () => ctx.makeAuthedClient({ ...ctx.data.identities.staffA,
        grant: await require('../../models/StaffPermission').findById(grant._id).lean() });
    grant.permissions.inventoryRead = true;
    await grant.save();
    const inventoryOnly = await refresh();
    for (const path of ['revenue','revenue/analytics','top-products']) {
        const allowed = await client.get('/api/admin/inventory/'+path+'?month=3&year=2025');
        assert.equal(allowed.status,200,JSON.stringify(allowed.body));
        assert.equal((await inventoryOnly.get('/api/admin/inventory/'+path)).status,403);
    }
    grant.permissions.inventoryRead = false;
    grant.permissions.analytics = true;
    await grant.save();
    assert.equal((await inventoryOnly.get('/api/admin/inventory/top-products')).status,401);
    const analyticsOnly = await refresh();
    assert.equal((await analyticsOnly.get('/api/admin/inventory/top-products')).status,403);
    grant.permissions.inventoryRead = true;
    await grant.save();
    assert.equal((await analyticsOnly.get('/api/admin/inventory/top-products')).status,401);
    const permitted = await refresh();
    assert.equal((await permitted.get('/api/admin/inventory/top-products?month=3&year=2025')).status,200);
    await setShopPlan({ shopId, plan:ctx.data.plans.beginner });
    for (const path of ['revenue','revenue/analytics','top-products']) {
        const denied = await client.get('/api/admin/inventory/'+path);
        assert.equal(denied.status,403);
        assert.equal((await permitted.get('/api/admin/inventory/'+path)).status,403);
    }
});

test('platform retry binds operation and version, discloses progress without lease and leaves cancelled intent alone', async t => {
    const { ctx, id, shopId, read, start } = await fixture(t);
    const { operationId } = await start();
    await Subscription.updateOne({ shopId }, { $set:{ 'planWork.status':'failed', 'planWork.lease':'synthetic-lease',
        'planWork.attempts':6, 'reconciliation.status':'cancelled' } });
    const before = await read();
    const client = ctx.superAdminClient();
    const path = '/api/super-admin/reconciliations';
    const list = await client.get(path + '?scope=work&status=failed');
    assert.equal(list.status,200);
    const row = list.body.data.find(x => x.operationId === operationId);
    assert.equal(row.summary.stage,'selection');
    assert.doesNotMatch(JSON.stringify(row), /synthetic-lease/);
    const body = { scope:'work', reason:'Resume reviewed cursor', operationId, expectedVersion:row.version };
    const post = patch => client.unsafePost(path + '/' + id + '/retry', { ...body, ...patch });
    assert.equal((await post({})).body.code, 'RECENT_AUTH_REQUIRED');
    const { DEFAULT_PASSWORD } = require('../helpers/launchSafetyHarness');
    assert.equal((await client.unsafePost('/api/auth/step-up', { password:DEFAULT_PASSWORD })).status,200);
    assert.equal((await post({ operationId:randomUUID() })).status,409);
    assert.equal((await post({ expectedVersion:row.version+1 })).status,409);
    assert.deepEqual(await read(),before);
    const ok = await post({});
    assert.equal(ok.status,200,JSON.stringify(ok.body));
    assert.equal((await read()).planWork.status,'pending');
    assert.deepEqual((await read()).reconciliation,before.reconciliation);
    assert.equal((await post({})).status,409);
});
