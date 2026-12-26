'use strict';

const { mongo } = require('mongoose');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');
const { safeEnvironment, verifyActiveFixture } = require('../helpers/ownedMongo.cjs');
const { Order, Product, Promotion, InventoryLog, createLaunchSafetyContext, makeCheckoutPayload,
    addCheckoutProof } = require('../helpers/launchSafetyHarness');
const OTP = require('../../models/OTP');
const CheckoutAttempt = require('../../models/CheckoutAttempt');
const Job = require('../../models/Job');

test('a majority-committed checkout survives a real primary election and a lost response', { timeout: 100000 }, async t => {
    const owner = safeEnvironment(process.env);
    assert.equal(owner.peers?.length, 2);
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const { product, variant } = ctx.data.products.productA;
    const key = randomUUID();
    const payload = await addCheckoutProof({ shop, payload: {
        ...makeCheckoutPayload({ product, variant, promotionCode: 'SAVEA' }), idempotencyKey: key
    } });
    const stock = async () => (await Product.findById(product._id)).variants.id(variant._id).inventory.stock;
    const initial = await stock();
    const submit = () => ctx.client().unsafePost('/api/public/orders', payload);
    const commit = mongo.ClientSession.prototype.commitTransaction;
    let changed = false, checks = 0, electionError;
    t.mock.method(mongo.ClientSession.prototype, 'commitTransaction', async function (...args) {
        await commit.apply(this, args);
        try {
            const fixture = await verifyActiveFixture();
            const admin = fixture.admin();
            const hello = await admin.command({ hello: 1 });
            assert.equal(hello.hosts.length, 3);
            assert.equal(hello.me, 'localhost:' + owner.port);
            await admin.command({ replSetStepDown: 45, secondaryCatchUpPeriodSecs: 10 });
            for (; checks < 40; checks++) {
                await delay(250);
                try {
                    const next = await admin.command({ hello: 1 });
                    if (next.isWritablePrimary && next.me !== hello.me) {
                        await verifyActiveFixture();
                        changed = true;
                        break;
                    }
                } catch (error) {
                    if (checks === 39) throw error;
                }
            }
        } catch (error) { electionError = error; }
        const lost = new mongo.MongoNetworkError('Synthetic acknowledgement loss');
        lost.addErrorLabel('UnknownTransactionCommitResult');
        throw lost;
    }, { times: 1 });
    const result = await submit();
    assert.ifError(electionError);
    assert.ok(changed, 'Must observe a different verified primary.');
    assert.equal(result.status, 200);
    const retry = await submit();
    assert.equal(retry.status, 200);
    assert.equal(retry.body.orderId, result.body.orderId);
    const scope = { shop_id: shop._id };
    const orders = await Order.find({ ...scope, checkoutIdempotencyKey: key });
    assert.equal(orders.length, 1);
    const orderId = orders[0]._id;
    assert.equal(String(orderId), result.body.orderId);
    assert.equal(await stock(), initial - 1);
    assert.equal(await InventoryLog.countDocuments({ ...scope, referenceId: orderId, change: -1 }), 1);
    assert.equal((await Promotion.findOne({ ...scope, code: 'SAVEA' })).usageCount, 1);
    assert.equal(await OTP.countDocuments({ 'metadata.checkoutSessionId': payload.checkoutSessionId,
        consumedAt: { $ne: null }, usedAt: { $ne: null } }), 1);
    assert.equal(await CheckoutAttempt.countDocuments({ ...scope, orderId, state: 'confirmed' }), 1);
    for (const name of ['order.placed_receipt', 'shop.new_order']) {
        assert.equal(await Job.countDocuments({ ...scope, name, 'payload.orderId': orderId }), 1);
    }
});

test('extended loss of replication quorum holds the operation until majority visibility returns', { timeout: 90000 }, async t => {
    const { createClient, verifyProcess } = require('../helpers/ownedMongo.cjs');
    const owner = safeEnvironment(process.env);
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const payload = await addCheckoutProof({ shop, payload: {
        ...makeCheckoutPayload({ ...ctx.data.products.productA, promotionCode: 'SAVEA' }), idempotencyKey: randomUUID()
    } });
    const submit = () => ctx.client().unsafePost('/api/public/orders', payload);
    const commit = mongo.ClientSession.prototype.commitTransaction;
    const paused = [];
    let interrupted, started;
    t.mock.method(mongo.ClientSession.prototype, 'commitTransaction', async function (...args) {
        try {
            await verifyActiveFixture();
            for (const member of [owner, ...owner.peers]) {
                const direct = createClient(member, 'admin');
                await direct.connect();
                await verifyProcess(direct, member);
                const admin = direct.db('admin');
                if ((await admin.command({ hello: 1 })).secondary) {
                    await admin.command({ configureFailPoint: 'stopReplProducer', mode: 'alwaysOn' });
                    paused.push(direct);
                } else await direct.close();
            }
            assert.equal(paused.length, 2);
            started = Date.now();
            await delay(1200);
        } catch (error) { interrupted = error; throw error; }
        return commit.apply(this, args);
    }, { times: 1 });
    const filter = { shop_id: shop._id, checkoutIdempotencyKey: payload.idempotencyKey };
    try {
        const response = await submit();
        assert.ifError(interrupted);
        assert.equal(response.status, 202);
        assert.equal(response.body.code, 'CHECKOUT_PENDING');
        await delay(Math.max(1, 14000 - (Date.now() - started)));
        assert.equal(await Order.countDocuments(filter).readConcern('local'), 1);
        assert.equal(await Order.countDocuments(filter).readConcern('majority'), 0);
        assert.ok((await CheckoutAttempt.findOne({ state: 'pending', phase: 'committing' })).activeSession);
        assert.equal((await submit()).body.code, 'CHECKOUT_IN_PROGRESS');
    } finally {
        await Promise.all(paused.map(async direct => {
            try { await direct.db('admin').command({ configureFailPoint: 'stopReplProducer', mode: 'off' }); }
            finally { await direct.close(); }
        }));
    }
    for (let i = 0; i < 80 && !(await Order.countDocuments(filter).readConcern('majority')); i++) await delay(250);
    assert.equal((await submit()).status, 200);
    assert.equal(await Order.countDocuments(filter), 1);
    assert.equal((await Promotion.findOne({ shop_id: shop._id, code: 'SAVEA' })).usageCount, 1);
    assert.equal(await CheckoutAttempt.countDocuments({ shop_id: shop._id, state: 'confirmed' }), 1);
});
