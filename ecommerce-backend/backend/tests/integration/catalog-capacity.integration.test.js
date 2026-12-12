'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const http = require('node:http');
const { mongo } = require('mongoose');
const { Product, InventoryLog, createLaunchSafetyContext, setShopPlan } = require('../helpers/launchSafetyHarness');
const CatalogOperation = require('../../models/CatalogOperation');
const CatalogImport = require('../../models/CatalogImport');
const Subscription = require('../../models/Subscription');
const Submission = require('../../models/ProductSubmission');
const LegacySlot = require('../../models/PlanQuotaReservation');
const { admitProducts } = require('../../services/billing/planQuotaReservationService');

const products = '/api/admin/products';
const bulk = products + '/bulk';
const csv = products + '/bulk-import';
const ok = (response, expected = 200) => assert.equal(response.status, expected, response.text);
const waitFor = async predicate => {
    for (let i = 0; i < 200; i++) {
        if (await predicate()) return;
        await delay(25);
    }
    assert.fail('Timed out waiting for a transaction boundary');
};

async function fixture(t, slots = 1) {
    const ctx = await createLaunchSafetyContext(t);
    const plan = ctx.data.plans.growth;
    const shopId = ctx.data.shops.shopA._id;
    await setShopPlan({ shopId, plan });
    const max = plan.limits.productCount;
    const used = () => Product.countDocuments({ shop_id: shopId, isDeleted: { $ne: true }, status: { $ne: 'Archived' } });
    const count = max - slots - await used();
    await Product.collection.insertMany(Array.from({ length: count }, (_, i) => ({
        shop_id: shopId, title: 'Quota fixture ' + i, slug: 'quota-fixture-' + i, isDeleted: false, status: 'Draft'
    })));
    assert.equal(await used(), max - slots);
    const original = ctx.data.products.productA.product._id;
    const revision = async () => (await Subscription.findOne({ shopId }).lean()).capacityRevision;
    const startRevision = await revision();
    const request = (title, vendor = 'vendorA') => {
        const owner = ctx.data.identities[vendor].user;
        const body = { title, description: 'One test product with opening inventory.', images: ['https://example.com/test.png'],
            pricing: { buyingPrice: 1, sellingPrice: 2 }, status: 'Draft', simpleStock: 3 };
        const key = randomUUID();
        const headers = { 'X-Product-Submission': key, 'X-Product-Actor': String(owner._id), 'X-Product-Shop': String(owner.shop_id),
            'X-Product-Fingerprint': createHash('sha256').update(JSON.stringify(body)).digest('hex') };
        return { body, headers, key, submit: () => ctx.makeAuthedClient(ctx.data.identities[vendor]).unsafePost(products, body, { headers }) };
    };
    const archive = async () => {
        ok(await ctx.vendorAClient().unsafePatch(bulk, { productIds: [String(original)], updates: { status: 'Archived' } }));
        assert.equal((await Product.findById(original)).status, 'Archived');
        return (await CatalogOperation.findOne({ shop_id: shopId }).lean())._id;
    };
    const verify = async (title, expected) => {
        const rows = await Product.find({ shop_id: shopId, title }).lean();
        assert.equal(rows.length, expected);
        if (expected) {
            const movements = await InventoryLog.find({ shop_id: shopId, productId: rows[0]._id }).lean();
            assert.equal(movements.length, 1);
            assert.equal(movements[0].change, 3);
            assert.equal(rows[0].variants[0].stock, 3);
        }
    };
    return { ctx, original, max, shopId, used, revision, startRevision, request, archive, verify };
}

// Both transactions must reach the real capacity write after reading their
// independent snapshots. Release them together without fabricating a result.
async function overlap(t, left, right) {
    const gate = Promise.withResolvers();
    const lock = Subscription.collection.findOneAndUpdate;
    const sessions = new Set();
    const hook = t.mock.method(Subscription.collection, 'findOneAndUpdate', async function (...args) {
        if (args[1].$inc?.capacityRevision === 1) {
            assert.ok(args[2].session.inTransaction());
            sessions.add(args[2].session);
            if (sessions.size === 2) {
                hook.mock.restore();
                gate.resolve();
            }
            await gate.promise;
        }
        return lock.apply(this, args);
    });
    const timer = setTimeout(gate.resolve, 5000);
    try {
        const pair = await Promise.all([left(), right()]);
        assert.equal(sessions.size, 2, 'Both admissions must reach MongoDB');
        const winners = pair.filter(r => r.status === 200 || r.status === 201);
        const losers = pair.filter(r => r.status === 403 || r.status === 409);
        assert.equal(winners.length, 1);
        assert.equal(losers.length, 1, 'Losing response HTTP ' + pair.map(r => r.status).join(', '));
        if (losers[0].status === 409) assert.equal(losers[0].body.code, 'CATALOG_RETRY_REQUIRED');
        assert.doesNotMatch(losers[0].text, /MongoServerError|WriteConflict|TransientTransactionError|E11000/);
        return pair;
    } finally {
        clearTimeout(timer);
        hook.mock.restore();
    }
}

test('two independent creators compete for the last slot and a fresh retry cannot exceed it', async t => {
    const f = await fixture(t);
    const a = f.request('Quota left'), b = f.request('Quota right');
    const pair = await overlap(t, a.submit, b.submit);
    assert.equal(await f.used(), f.max);
    assert.equal(await f.revision(), f.startRevision + 1);
    const [winner, loser] = pair[0].status === 201 ? [a, b] : [b, a];
    await f.verify(winner.body.title, 1);
    await f.verify(loser.body.title, 0);
    await waitFor(async () => (await Submission.findOne({ key: loser.key }))?.state === 'failed');
    ok(await loser.submit(), 403);
    assert.equal((await winner.submit()).body.replayed, true);
    assert.equal(await f.used(), f.max);
    assert.equal(await f.revision(), f.startRevision + 1);
});

test('bulk restoration and product creation arbitrate the same final slot', async t => {
    const f = await fixture(t, 0);
    await f.archive();
    const candidate = f.request('Racing restore');
    const restore = () => f.ctx.vendorAClient().unsafePatch(bulk, { productIds: [String(f.original)], updates: { status: 'Draft' } });
    const [creation, restoration] = await overlap(t, candidate.submit, restore);
    assert.equal(await f.used(), f.max);
    assert.equal(await f.revision(), f.startRevision + 1);
    assert.equal((await Product.findById(f.original)).status, restoration.status === 200 ? 'Draft' : 'Archived');
    await f.verify(candidate.body.title, Number(creation.status === 201));
    if (creation.status === 201) ok(await restore(), 403);
    else ok(await f.request('Replacement denied').submit(), 403);
});

test('CSV restore, editor reactivation and bulk undo hold at capacity and preserve the archived preimage', async t => {
    const f = await fixture(t, 0);
    const operation = await f.archive();
    const vendor = f.ctx.vendorAClient();
    const before = await Product.findById(f.original).lean();
    const row = { id: String(f.original), status: 'Draft' };
    const update = { mode: 'update', operationId: randomUUID(), products: [row] };
    const preview = await vendor.unsafePost(csv, { ...update, dryRun: true });
    ok(preview);
    ok(await f.request('Filled before apply').submit(), 201);
    ok(await vendor.unsafePost(csv, { ...update, expectedVersions: preview.body.versions }), 403);
    ok(await vendor.unsafePost(csv, { ...update, dryRun: true }), 403);
    ok(await vendor.unsafePatch(products + '/' + f.original, { status: 'Published' }), 403);
    ok(await vendor.unsafePost('/api/admin/catalog/activity/' + operation + '/undo', {}), 409);
    assert.equal(await CatalogImport.countDocuments({ shop_id: f.shopId, operationId: update.operationId }), 0);
    assert.ok(!(await CatalogOperation.findById(operation)).undoneAt);
    assert.deepEqual(await Product.findById(f.original).lean(), before);
    assert.equal(await f.used(), f.max);
    assert.equal(await f.revision(), f.startRevision + 1);
});

test('mixed CSV only counts active and draft openings and rejects an over-cap restore', async t => {
    const f = await fixture(t);
    const vendor = f.ctx.vendorAClient();
    const batch = { mode: 'create', operationId: randomUUID(), products: [
        { title: 'Counted item', status: 'Draft' }, { title: 'Preserved archive', status: 'Archived' }
    ] };
    const preview = await vendor.unsafePost(csv, { ...batch, dryRun: true });
    ok(preview);
    assert.equal(preview.body.remaining, 1);
    ok(await vendor.unsafePost(csv, batch));
    assert.equal((await vendor.unsafePost(csv, batch)).body.replayed, true);
    const archived = await Product.findOne({ shop_id: f.shopId, title: 'Preserved archive' });
    assert.equal(archived.status, 'Archived');
    ok(await vendor.unsafePatch(bulk, { productIds: [String(archived._id)], updates: { status: 'Published' } }), 403);
    const archivedOnly = { mode: 'create', operationId: randomUUID(), products: [{ title: 'Uncounted archive', status: 'Archived' }] };
    ok(await vendor.unsafePost(csv, { ...archivedOnly, dryRun: true }));
    ok(await vendor.unsafePost(csv, archivedOnly));
    assert.equal(await f.used(), f.max);
    assert.equal(await f.revision(), f.startRevision + 1);
});

test('client disconnect and expired legacy capacity marker cannot release a pending publication', async t => {
    const f = await fixture(t);
    const candidate = f.request('Interrupted publication');
    const client = f.ctx.vendorAClient();
    const csrf = await client.get('/api/auth/csrf-token');
    const cookie = Object.entries(csrf.cookies).map(([key, value]) => key + '=' + value).join('; ');
    const body = JSON.stringify(candidate.body);
    const hold = Promise.withResolvers();
    const complete = Submission.updateOne;
    let pending = false;
    t.mock.method(Submission, 'updateOne', async function (...args) {
        const changed = await complete.apply(this, args);
        if (args[1].$set?.state === 'completed' && args[2]?.session?.inTransaction()) {
            pending = true;
            await hold.promise;
        }
        return changed;
    });
    const marker = await LegacySlot.create({ shopId: f.shopId, resource: 'products', slot: f.max,
        operationId: candidate.key, expiresAt: new Date(Date.now() + 60000) });
    const req = http.request(f.ctx.baseUrl + products, { method: 'POST', headers: {
        ...candidate.headers, cookie, 'X-CSRF-Token': csrf.body.csrfToken, 'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body)
    } });
    req.on('error', () => {}); // The test intentionally disconnects after the complete request body.
    req.end(body);
    try {
        await waitFor(() => pending);
        req.destroy();
        const expired = await LegacySlot.updateOne({ _id: marker._id, shopId: f.shopId }, { $set: { expiresAt: new Date(1) } });
        assert.equal(expired.modifiedCount, 1);
        assert.equal((await Submission.findOne({ key: candidate.key })).state, 'processing');
        assert.equal(await f.used(), f.max - 1);
        assert.equal(await f.revision(), f.startRevision);
        const contender = await f.request('Must not take uncommitted slot').submit();
        ok(contender, 409);
        assert.equal(contender.body.code, 'CATALOG_RETRY_REQUIRED');
    } finally {
        hold.resolve();
        req.destroy();
    }
    await waitFor(async () => (await Submission.findOne({ key: candidate.key }))?.state === 'completed');
    assert.equal((await candidate.submit()).body.replayed, true);
    assert.equal(await f.used(), f.max);
    assert.equal(await f.revision(), f.startRevision + 1);
    await f.verify(candidate.body.title, 1);
    await f.verify('Must not take uncommitted slot', 0);
});

test('late movement failure releases only the aborted transaction and lost commit acknowledgment replays one slot', async t => {
    const f = await fixture(t);
    const candidate = f.request('Admission rollback');
    const insert = InventoryLog.insertMany;
    let injected = false;
    t.mock.method(InventoryLog, 'insertMany', async function (...args) {
        await insert.apply(this, args);
        injected = true;
        throw new Error('Synthetic opening movement failure');
    }, { times: 1 });
    ok(await candidate.submit(), 500);
    assert.ok(injected);
    assert.equal(await f.used(), f.max - 1);
    assert.equal(await f.revision(), f.startRevision);
    assert.equal(await InventoryLog.countDocuments({ shop_id: f.shopId }), 0);
    await waitFor(async () => (await Submission.findOne({ key: candidate.key }))?.state === 'failed');
    const commit = mongo.ClientSession.prototype.commitTransaction;
    let lost = false;
    t.mock.method(mongo.ClientSession.prototype, 'commitTransaction', async function (...args) {
        await commit.apply(this, args);
        lost = true;
        const error = new mongo.MongoNetworkError('Synthetic lost product response');
        error.addErrorLabel('UnknownTransactionCommitResult');
        throw error;
    }, { times: 1 });
    ok(await candidate.submit(), 201);
    assert.ok(lost);
    assert.equal((await candidate.submit()).body.replayed, true);
    assert.equal(await f.used(), f.max);
    assert.equal(await f.revision(), f.startRevision + 1);
    await f.verify(candidate.body.title, 1);
});

test('tenant capacity is isolated and direct admission rejects a missing transaction or foreign listing', async t => {
    const f = await fixture(t, 0);
    const foreignShop = f.ctx.data.shops.shopB._id;
    await setShopPlan({ shopId: foreignShop, plan: f.ctx.data.plans.growth });
    const foreign = f.ctx.data.products.productB.product;
    const rows = [foreign];
    await assert.rejects(admitProducts({ shopId: f.shopId, rows }), { code: 'PLAN_REVIEW_REQUIRED' });
    await assert.rejects(Product.db.transaction(session => admitProducts({ shopId: f.shopId, rows, session })),
        { code: 'PLAN_REVIEW_REQUIRED' });
    ok(await f.request('Tenant A capacity denied').submit(), 403);
    ok(await f.request('Tenant B remaining capacity', 'vendorB').submit(), 201);
    assert.equal(await f.used(), f.max);
    assert.equal(await f.revision(), f.startRevision);
    assert.equal(await Product.countDocuments({ shop_id: foreignShop, title: 'Tenant B remaining capacity' }), 1);
    assert.equal(await Product.countDocuments({ shop_id: f.shopId, title: 'Tenant B remaining capacity' }), 0);
});

test('manual and CSV reactivation cannot outrun plan work or restore a plan-owned archive', async t => {
    const f = await fixture(t, 0);
    await f.archive();
    const vendor = f.ctx.vendorAClient();
    const operationId = randomUUID();
    const csvBody = { mode: 'update', operationId,
        products: [{ id: String(f.original), status: 'Published' }] };
    const reactivate = () => vendor.unsafePatch(products + '/' + f.original, { status: 'Published' });
    const pending = { operationId: randomUUID(), retainedProductIds: [String(f.original)] };
    const applyWork = status => Subscription.updateOne({ shopId: f.shopId },
        { $set: { planWork: { ...pending, status } } });
    for (const status of ['pending', 'running', 'failed']) {
        await applyWork(status);
        ok(await reactivate(), 409);
        ok(await vendor.unsafePost(csv, { ...csvBody, dryRun: true }), 409);
        ok(await vendor.unsafePost(csv, csvBody), 409);
        assert.equal((await Product.findById(f.original)).status, 'Archived');
        assert.equal(await f.revision(), f.startRevision);
        assert.deepEqual((await Subscription.findOne({ shopId: f.shopId }).lean()).planWork, { ...pending, status });
    }
    await applyWork('completed');
    ok(await vendor.unsafePost(csv, { ...csvBody, dryRun: true }));
    await Product.updateOne({ _id: f.original, shop_id: f.shopId }, { $set: {
        'planArchive.active': true, 'planArchive.previousStatus': 'Published',
        'planArchive.reconciliationId': pending.operationId
    } });
    ok(await reactivate(), 409);
    ok(await vendor.unsafePost(csv, csvBody), 409);
    const after = await Product.findById(f.original).lean();
    assert.equal(after.planArchive.active, true);
    assert.equal(after.planArchive.reconciliationId, pending.operationId);
    assert.equal(after.status, 'Archived');
    assert.equal(await f.used(), f.max - 1);
    assert.equal(await f.revision(), f.startRevision);
});

test('a net-zero CSV swap cannot introduce an unselected listing during reconciliation', async t => {
    const f = await fixture(t, 0);
    await f.archive();
    ok(await f.request('Outgoing listing').submit(), 201);
    const outgoing = await Product.findOne({ shop_id: f.shopId, title: 'Outgoing listing' }).lean();
    const vendor = f.ctx.vendorAClient();
    const swap = { mode: 'update', operationId: randomUUID(), products: [
        { id: String(f.original), status: 'Draft' },
        { id: String(outgoing._id), status: 'Archived' }
    ] };
    const preview = await vendor.unsafePost(csv, { ...swap, dryRun: true });
    ok(preview);
    const commit = () => vendor.unsafePost(csv, { ...swap, expectedVersions: preview.body.versions });
    await Subscription.updateOne({ shopId: f.shopId }, { $set: {
        planWork: { operationId: randomUUID(), status: 'running', stage: 'archive' }
    } });
    ok(await vendor.unsafePost(csv, { ...swap, dryRun: true }), 409);
    ok(await commit(), 409);
    assert.equal((await Product.findById(f.original)).status, 'Archived');
    assert.equal((await Product.findById(outgoing._id)).status, 'Draft');
    assert.equal(await CatalogImport.countDocuments({ shop_id: f.shopId, operationId: swap.operationId }), 0);
    assert.equal(await f.revision(), f.startRevision + 1);
    await Subscription.updateOne({ shopId: f.shopId }, { $set: { 'planWork.status': 'completed' } });
    ok(await commit());
    assert.equal((await Product.findById(f.original)).status, 'Draft');
    assert.equal((await Product.findById(outgoing._id)).status, 'Archived');
    assert.equal(await f.used(), f.max);
    assert.equal(await f.revision(), f.startRevision + 2);
});

test('a final-slot decision rejected after a plan limit changes cannot leave an orphan opening or stale receipt', async t => {
    const f = await fixture(t);
    const candidate = f.request('Repriced capacity');
    const model = require('../../models/VendorPlan');
    const insert = Product.create;
    let changed = false;
    // Change the synthetic capacity between the advisory read and admission.
    // Do not alter the canonical definitions, pricing or trial duration.
    const lock = Subscription.collection.findOneAndUpdate;
    t.mock.method(Subscription.collection, 'findOneAndUpdate', async function (...args) {
        if (!changed && args[1].$inc?.capacityRevision === 1) {
            const result = await model.updateOne({ _id: f.ctx.data.plans.growth._id },
                { $set: { 'limits.productCount': f.max - 1 } });
            changed = result.modifiedCount === 1;
        }
        return lock.apply(this, args);
    });
    let openings = 0;
    t.mock.method(Product, 'create', async function (...args) {
        openings++;
        return insert.apply(this, args);
    });
    const result = await candidate.submit();
    assert.equal(changed, true);
    assert.equal(result.status, 409, result.text);
    assert.equal(result.body.code, 'CATALOG_RETRY_REQUIRED');
    assert.equal(openings, 0);
    await waitFor(async () => (await Submission.findOne({ key: candidate.key }))?.state === 'failed');
    ok(await candidate.submit(), 403);
    assert.equal(await f.used(), f.max - 1);
    assert.equal(await f.revision(), f.startRevision);
    assert.equal(await InventoryLog.countDocuments({ shop_id: f.shopId }), 0);
    await f.verify(candidate.body.title, 0);
});
