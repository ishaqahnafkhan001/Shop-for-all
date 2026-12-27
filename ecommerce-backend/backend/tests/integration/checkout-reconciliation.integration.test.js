'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { sign } = require('../../services/identity/session');
const { createLaunchSafetyContext, createClient, makeCheckoutPayload, addCheckoutProof,
    Order, InventoryLog, Promotion } = require('../helpers/launchSafetyHarness');
const { verifyActiveFixture, safeEnvironment } = require('../helpers/ownedMongo.cjs');
const { sms } = require('../helpers/isolatedAcceptance.cjs');
const Attempt = require('../../models/CheckoutAttempt');
const { claim, sweep, reconcileClaim, beginCommit, confirmCommitted } = require('../../services/checkout/checkoutReconciliation');
const Job = require('../../models/Job');

test('CO-39 concurrent commit markers retain exact tenant, operation, phase, majority and recovery boundaries', async t => {
    const { data } = await createLaunchSafetyContext(t);
    const shops = [data.shops.shopA._id, data.shops.shopB._id];
    const records = Array.from({ length: 7 }, (_, i) => ({
        _id: randomBytes(32).toString('hex'), shop_id: shops[i % 2],
        orderId: new Attempt.base.Types.ObjectId(), operationId: randomUUID(), actor: randomUUID(),
        sessionDigest: randomUUID(), activeSession: randomUUID(), proofUntil: new Date(Date.now() + 60000),
        version: 1, receipt: { fixture: true }, fingerprint: randomUUID(),
        state: 'pending', phase: i === 4 ? 'prepared' : 'committing'
    }));
    await Attempt.insertMany(records);
    const mark = (row, changes = {}, order = row.orderId) => confirmCommitted({
        _id: row._id, shopId: row.shop_id, operationId: row.operationId, ...changes
    }, { _id: order });
    const bulk = t.mock.method(Attempt, 'bulkWrite');
    await Promise.all([mark(records[0]), mark(records[1]), mark(records[2], { shopId: shops[1] }),
        mark(records[3], { operationId: records[1].operationId }), mark(records[4]),
        mark(records[5], {}, records[1].orderId)]);
    assert.equal(bulk.mock.callCount(), 1);
    const [operations, options] = bulk.mock.calls[0].arguments;
    assert.equal(operations.length, 6);
    assert.ok(operations.every(op => op.updateOne && !op.updateOne.upsert));
    assert.equal(options.writeConcern.w, 'majority');
    assert.equal(options.maxTimeMS, 3500);
    await mark(records[4]);
    await mark(records[3], { operationId: records[1].operationId });
    await assert.rejects(mark(records[2], { operationId: undefined }), /Missing checkout owner/);
    bulk.mock.mockImplementationOnce(async () => { throw Error('ambiguous response'); });
    const lost = await Promise.allSettled([mark(records[2]), mark(records[6])]);
    assert.ok(lost.every(result => result.status === 'rejected'));
    for (const [i, record] of records.entries()) {
        const current = await Attempt.findById(record._id).lean();
        assert.equal(current.state, i < 2 ? 'confirmed' : 'pending');
        assert.equal(current.phase, i < 2 ? 'committed' : record.phase);
        assert.equal(current.activeSession, i < 2 ? undefined : record.activeSession);
    }
});

async function setup(t) {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const payload = await addCheckoutProof({ shop, payload: {
        ...makeCheckoutPayload(ctx.data.products.productA), idempotencyKey: randomUUID(), promotionCode: 'SAVEA'
    } });
    const post = (client = ctx.client(), body = payload) => client.unsafePost('/api/public/orders', body);
    const age = () => Attempt.updateOne({ shop_id: shop._id }, { $set: { reconcileAfter: new Date(0) } });
    return { ctx, shop, payload, post, age };
}

for (const [index, point] of ['prepared', 'commit', 'acknowledgement'].entries()) {
    test('abrupt checkout server termination at ' + point + ' preserves one purchase boundary', { timeout: 60000 }, async t => {
        const { post, age, shop, payload, ctx } = await setup(t);
        const db = await verifyActiveFixture();
        const child = fork(require.resolve('../helpers/checkoutCrashChild.cjs'), [], {
            execArgv: ['--require', require.resolve('../helpers/isolatedAcceptance.cjs')],
            stdio: ['ignore', 'ignore', 'inherit', 'ipc'], windowsHide: true
        });
        const exited = once(child, 'exit');
        t.after(() => { if (child.exitCode == null && !child.killed) child.kill(); });
        const grant = randomBytes(32).toString('hex');
        await db.collection('_checkout_child').insertOne({ _id: grant, parent: process.pid,
            child: child.pid, owner: safeEnvironment(process.env).nonce });
        const ready = once(child, 'message');
        child.send({ handoff: { database: db.databaseName, grant }, point });
        const [base] = await Promise.race([ready, exited]);
        assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
        const started = once(child, 'message');
        await assert.rejects(post(createClient(base)), /fetch failed|socket/i);
        assert.equal((await exited)[0], 81 + index);
        // Only the disposable server can abort the orphan transaction. This
        // shortens its normal lifetime after the child has already exited.
        const [{ lsid }] = await Promise.race([started, exited]);
        assert.match(lsid, /^[a-f0-9]{32}$/);
        const { UUID } = require('mongoose').mongo;
        if (point !== 'acknowledgement') await db.admin().command({ killSessions: [{ id: new UUID(lsid) }] });
        const a = await Attempt.findOne({ shop_id: shop._id }).lean();
        assert.equal(a.phase, index === 0 ? 'prepared' : 'committing');
        assert.equal((await sweep()).scanned, 0);
        await age();
        const first = await claim();
        assert.ok(first);
        assert.equal(await claim(), null);
        await Attempt.updateOne({ _id: a._id }, { $set: { reconcileUntil: new Date(0) } });
        const second = await claim();
        assert.equal(second.reconcileFence, first.reconcileFence + 1);
        assert.equal(await reconcileClaim(first), 'stale');
        const decision = await reconcileClaim(second);
        if (point === 'prepared') {
            assert.equal(decision, 'abandoned');
            await assert.rejects(beginCommit({ ...a, shopId: shop._id }, { _id: a.orderId }), /Reservation lost/);
            assert.equal(await Order.countDocuments({ shop_id: shop._id, checkoutIdempotencyKey: payload.idempotencyKey }), 0);
            assert.equal((await post()).status, 201);
            assert.equal((await Attempt.findById(a._id)).previousOperation, a.operationId);
        } else if (decision === 'unknown') {
            assert.equal(point, 'commit');
            assert.ok((await Attempt.findById(a._id)).activeSession);
            assert.equal((await post()).body.code, 'CHECKOUT_IN_PROGRESS');
            assert.notEqual((await post(ctx.client(), { ...payload, idempotencyKey: randomUUID() })).status, 201);
            assert.equal(await Attempt.countDocuments({ shop_id: shop._id }), 1);
            return;
        } else {
            assert.equal(decision, 'committed');
            assert.equal((await post()).body.orderId, String(a.orderId));
        }
        const scope = { shop_id: shop._id };
        assert.equal(await Order.countDocuments({ ...scope, checkoutIdempotencyKey: payload.idempotencyKey }), 1);
        assert.equal(await InventoryLog.countDocuments({ ...scope, change: -1 }), 1);
        assert.equal((await Promotion.findOne({ ...scope, code: 'SAVEA' })).usageCount, 1);
        assert.equal(await Job.countDocuments({ ...scope, name: 'shop.new_order' }), 1);
    });
}

test('live checkout races two reconcilers and corrupted receipts only reach restricted review', async t => {
    const { ctx, age, post, shop, payload } = await setup(t);
    const update = Attempt.findOneAndUpdate;
    let race;
    t.mock.method(Attempt, 'findOneAndUpdate', function (...args) {
        const query = update.apply(this, args);
        if (args[0].phase === 'prepared') {
            const lean = query.lean;
            query.lean = async function () {
                await age();
                race = await Promise.all([sweep(), sweep()]);
                return lean.call(this);
            };
        }
        return query;
    }, { times: 1 });
    assert.equal((await post()).status, 409);
    assert.equal(race[0].abandoned + race[1].abandoned, 1, JSON.stringify(race));
    assert.equal(await Order.countDocuments({ shop_id: shop._id, checkoutIdempotencyKey: payload.idempotencyKey }), 0);
    assert.equal((await post()).status, 201);
    await Attempt.collection.updateOne({ shop_id: shop._id }, { $set: { state: 'pending', phase: 'committing',
        'receipt.total': 1, reconcileAfter: new Date(0) } });
    assert.equal((await sweep()).inconsistent, 1);
    assert.equal((await post()).status, 403);
    const path = '/api/super-admin/checkout-reconciliation';
    assert.equal((await ctx.client().get(path)).status, 401);
    assert.equal((await ctx.customerAClient().get(path)).status, 403);
    const { user, account } = ctx.data.identities.superAdmin;
    const client = ctx.client();
    const auth = authTime => sign({ user, account , authTime });
    client.jar.token = auth(1);
    assert.equal((await client.get(path)).status, 403);
    client.jar.token = auth(Date.now());
    const result = await client.get(path);
    assert.equal(result.status, 200);
    assert.equal(result.body.data[0].reviewReason, 'inconsistent');
    assert.doesNotMatch(result.text, /phone|actor|fingerprint|contact|receipt|proof|cookie/i);
});

test('expired and missing browsers can only discover a guest receipt with fresh tenant-bound proof', async t => {
    const { ctx, post, payload, shop } = await setup(t);
    const browser = ctx.client();
    const result = await post(browser);
    assert.equal(result.status, 201);
    const path = '/api/storefront/launchshopa/checkout/recovery';
    const guest = ctx.client();
    assert.equal((await guest.unsafePost(path, {})).status, 403);
    assert.equal((await ctx.customerAClient().unsafePost(path, {})).status, 403);
    await Attempt.collection.updateOne({ shop_id: shop._id }, { $set: { proofUntil: new Date(0) } });
    assert.equal((await browser.unsafePost(path, {})).status, 403);
    const phone = payload.customer.phone;
    const request = await guest.unsafePost(path + '/send-otp', { phone });
    assert.equal(request.status, 200);
    const input = { phone, requestId: request.body.requestId, otp: sms.lastCode };
    assert.equal((await guest.unsafePost(path.replace('shopa', 'shopb') + '/verify-otp', input)).status, 400);
    const found = await guest.unsafePost(path + '/verify-otp', input);
    assert.equal(found.status, 200);
    assert.equal(found.body.orderId, result.body.orderId);
    assert.deepEqual(Object.keys(found.body).sort(), ['createdAt', 'idempotent', 'orderId', 'success', 'total']);
    assert.equal((await guest.unsafePost(path + '/verify-otp', input)).status, 400);
});
