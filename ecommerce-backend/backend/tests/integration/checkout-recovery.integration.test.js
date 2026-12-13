'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { mongo } = require('mongoose');
const {
    InventoryLog, Order, Product, Promotion, User, addCheckoutProof,
    createIdentity, createLaunchSafetyContext, makeCheckoutPayload
} = require('../helpers/launchSafetyHarness');
const ConsentLog = require('../../models/ConsentLog');
const Job = require('../../models/Job');
const OTP = require('../../models/OTP');

const internalMarker = 'synthetic-checkout-storage-fault';
function checkPublicResponse(response) {
    const body = response.body;
    assert.equal(Object.hasOwn(body, "stack"), false);
    assert.equal(/synthetic-checkout-storage-fault|Mongo(Server|Transaction|Network)Error|abortTransaction|commitTransaction|Write\s*Conflict|sfa_fixture_|E11000|buyingPrice|codLiabilityPaisa|verificationTokenHash/i
        .test(JSON.stringify(body)), false, 'Checkout exposed a storage error or an internal field.');
}

async function checkout(ctx, kind) {
    const guest = kind === 'guest';
    const shop = ctx.data.shops.shopA;
    const scope = { shop_id: shop._id };
    const { product, variant } = ctx.data.products.productA;
    const key = randomUUID();
    const input = makeCheckoutPayload({ product, variant, customerEmail: 'recovery@launch.example.com' });
    const fields = guest ? input : {
        items: [{ productId: product._id, variantId: variant._id, quantity: 1 }],
        shipping: { zone: input.shippingZone, address: { ...input.shippingAddress, phone: '01700000000' } },
        payment: { method: 'COD' }, consent: input.consent
    };
    const payload = await addCheckoutProof({ shop, payload: { ...fields, idempotencyKey: key, promotionCode: 'SAVEA' } });
    const path = guest ? '/api/public/orders' : '/api/storefront/launchshopa/orders';
    // Independent cookie jars prevent concurrent CSRF refreshes from racing.
    const submit = () => (guest ? ctx.client() : ctx.customerAClient()).unsafePost(path, payload);
    const proof = { 'metadata.checkoutSessionId': payload.checkoutSessionId };
    const receipt = { ...scope, name: 'order.placed_receipt' };
    const state = async () => {
        const current = (await Product.findById(product._id)).variants.id(variant._id);
        const otp = await OTP.findOne(proof).lean();
        assert.ok(otp?.verifiedAt);
        return {
            orders: await Order.countDocuments(scope),
            users: await User.countDocuments(scope),
            receipts: await Job.countDocuments(receipt),
            consents: await ConsentLog.countDocuments(scope),
            logs: await InventoryLog.countDocuments(scope),
            stock: current.stock, inventory: current.inventory.stock,
            couponUses: (await Promotion.findOne({ ...scope, code: 'SAVEA' })).usageCount,
            consumed: !!otp.consumedAt, used: !!otp.usedAt
        };
    };
    const before = await state();
    const assertOneOrder = async () => {
        const orders = await Order.find({ ...scope, checkoutIdempotencyKey: key }).lean();
        assert.equal(orders.length, 1);
        const [order] = orders;
        assert.equal(order.payment.status, 'Pending');
        assert.equal(order.payment.codLiabilityPaisa, 116000); // 1200 less 10% plus 80 shipping
        assert.equal(await Job.countDocuments({ ...receipt, 'payload.orderId': order._id }), 1);
        assert.equal(await Job.countDocuments({ ...scope, name: 'shop.new_order', 'payload.orderId': order._id }), 1);
        assert.equal(await InventoryLog.countDocuments({ ...scope, referenceId: order._id, change: -1 }), 1);
        assert.equal(await ConsentLog.countDocuments({ ...scope, order_id: order._id, type: 'checkout_policy' }), 1);
        assert.deepEqual(await state(), {
            orders: before.orders + 1, users: before.users + Number(guest),
            receipts: before.receipts + 1, consents: before.consents + 1, logs: before.logs + 1,
            stock: before.stock - 1, inventory: before.inventory - 1, couponUses: before.couponUses + 1,
            consumed: true, used: true
        });
        return String(order._id);
    };
    const replay = async () => {
        const id = await assertOneOrder();
        const retry = await submit();
        assert.equal(retry.status, 200);
        assert.equal(retry.body.idempotent, true);
        assert.equal(retry.body.orderId, id);
        assert.equal(await assertOneOrder(), id);
        checkPublicResponse(retry);
    };
    return { submit, state, before, assertOneOrder, replay, payload, key, path, shop };
}

// Synchronize after both proof reads. MongoDB still performs all real writes,
// uniqueness checks and transaction arbitration on the isolated replica.
async function overlap(t, first, second) {
    const ready = Promise.withResolvers();
    let arrivals = 0;
    const sessions = new Set();
    const update = OTP.updateOne;
    const hook = t.mock.method(OTP, 'updateOne', async function (...args) {
        // Synchronize the first two distinct requests. Driver-level retries
        // after the barrier must be free to use a new transaction session.
        sessions.add(args[2].session);
        if (++arrivals === 2) {
            hook.mock.restore();
            ready.resolve();
        }
        await ready.promise;
        return update.apply(this, args);
    });
    const timer = setTimeout(() => ready.resolve(), 10000);
    try {
        const responses = await Promise.all([first.submit(), second.submit()]);
        assert.equal(sessions.size, 2);
        assert.equal(arrivals, 2, 'Both independent requests must reach the proof claim.');
        return responses;
    } finally {
        clearTimeout(timer);
        hook.mock.restore();
    }
}

for (const kind of ['guest', 'authenticated']) {
    test(kind + ' checkout rolls back a late failure, preserves proof for retry and redacts storage details', async t => {
        const action = await checkout(await createLaunchSafetyContext(t), kind);
        const insert = InventoryLog.insertMany;
        let injected = false;
        t.mock.method(InventoryLog, 'insertMany', async function (...args) {
            await insert.apply(this, args);
            injected = true;
            throw new Error(internalMarker);
        }, { times: 1 });
        const failed = await action.submit();
        assert.ok(injected, 'The transaction must reach the final inventory log write.');
        assert.ok(failed.status >= 400);
        assert.deepEqual(await action.state(), action.before);
        const retry = await action.submit();
        assert.equal(retry.status, 201);
        assert.equal(retry.body.orderId, await action.assertOneOrder());
        t.diagnostic('Rollback and retry state verified. Fault response HTTP ' + failed.status);
        checkPublicResponse(failed);
    });

    test(kind + ' checkout recovers a lost commit acknowledgement without repeating effects or leaking driver errors', async t => {
        const action = await checkout(await createLaunchSafetyContext(t), kind);
        const commit = mongo.ClientSession.prototype.commitTransaction;
        let injected = false;
        t.mock.method(mongo.ClientSession.prototype, 'commitTransaction', async function (...args) {
            await commit.apply(this, args);
            injected = true;
            const error = new mongo.MongoNetworkError(internalMarker);
            error.addErrorLabel('UnknownTransactionCommitResult');
            throw error;
        }, { times: 1 });
        const initial = await action.submit();
        assert.ok(injected, 'Fault must follow an actual commit.');
        await action.replay();
        t.diagnostic('Single committed order and replay verified. Initial response HTTP ' + initial.status);
        checkPublicResponse(initial);
        assert.equal(initial.status, 200, 'A real committed order must resolve immediately.');
        assert.equal(initial.body.orderId, await action.assertOneOrder());
    });

    test(kind + ' concurrent identical requests have one effect and a stable replay', async t => {
        const action = await checkout(await createLaunchSafetyContext(t), kind);
        const results = await overlap(t, action, action);
        assert.equal(results.filter(result => result.status === 201).length, 1);
        await action.replay();
        t.diagnostic('Single committed order and replay verified. Concurrent responses HTTP ' + results.map(r => r.status).join(' and '));
        for (const response of results) {
            checkPublicResponse(response);
            assert.ok([200, 201, 409].includes(response.status), 'Replay or report the in-flight request.');
            if (response.status === 200) {
                assert.equal(response.body.orderId, results.find(result => result.status === 201).body.orderId);
            }
        }
    });
}

test('guest and authenticated checkout contend for one unit without duplicate orders, receipts or coupon claims', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { product } = ctx.data.products.productA;
    await Product.updateOne({ _id: product._id, shop_id: ctx.data.shops.shopA._id },
        { $set: { 'variants.0.stock': 1, 'variants.0.inventory.stock': 1 } });
    const guest = await checkout(ctx, 'guest');
    const customer = await checkout(ctx, 'authenticated');
    const results = await overlap(t, guest, customer);
    assert.equal(results.filter(result => result.status === 201).length, 1);
    const [winner, loser] = results[0].status === 201 ? [guest, customer] : [customer, guest];
    await winner.assertOneOrder();
    assert.equal((await loser.state()).consumed, false);
    const rejected = results.find(result => result.status !== 201);
    assert.match(rejected.body.error, /stock|available/i);
    checkPublicResponse(rejected);
});

const CheckoutAttempt = require('../../models/CheckoutAttempt');
const { issueRecoveryCookie } = require('../../services/checkout/checkoutExecution');
const cache = require('../../services/cacheService');
const statusPath = '/api/storefront/launchshopa/checkout/status';
const statusBody = ({ key, payload }) => ({ idempotencyKey: key, checkoutSessionId: payload.checkoutSessionId });

function recoveryClient(ctx, action) {
    const client = ctx.client();
    issueRecoveryCookie({ tenantId: action.shop._id, body: action.payload }, {
        set() {},
        cookie(name, value, options) {
            assert.ok(options.httpOnly);
            assert.notEqual(value, action.payload.phoneVerificationToken);
            client.jar[name] = value;
        }
    }, action.payload.phoneVerificationToken, new Date(Date.now() + 60000));
    return client;
}

function denied(response, original) {
    assert.ok([400, 401, 403, 404, 409].includes(response.status), 'Expected denial, got HTTP ' + response.status);
    assert.equal(response.body.orderId, undefined);
    assert.equal(response.text.includes(original), false);
    checkPublicResponse(response);
}

for (const kind of ['guest', 'authenticated']) {
    test(kind + ' binds key to tenant, active buyer, contact proof, quote, policy, cart and promotion', async t => {
        const ctx = await createLaunchSafetyContext(t);
        const action = await checkout(ctx, kind);
        const { path, payload } = action;
        const first = await action.submit();
        assert.equal(first.status, 201);
        const original = await action.assertOneOrder();
        const guest = kind === 'guest';
        const client = guest ? recoveryClient(ctx, action) : ctx.customerAClient();
        const status = await client.unsafePost(statusPath, statusBody(action));
        assert.equal(status.status, 200, status.body.code);
        assert.equal(status.body.orderId, original);
        assert.deepEqual(status.body.order, first.body.order);
        assert.equal(status.headers.get('cache-control'), 'no-store');
        for (const change of [
            { promotionCode: 'OTHER' },
            { consent: { ...payload.consent, version: 'changed' } },
            { shipping: { ...payload.shipping, quoteToken: 'different-quote' } },
            { items: [{ ...payload.items[0], quantity: 2 }] }
        ]) {
            const altered = await client.unsafePost(path, { ...payload, ...change });
            denied(altered, original);
            assert.equal(altered.status, 409);
            assert.equal(altered.body.code, 'CHECKOUT_KEY_CONFLICT');
            assert.ok(altered.body.requestId);
        }
        denied(await ctx.client().unsafePost(statusPath, statusBody(action)), original);
        denied(await client.unsafePost(path, { ...payload, phoneVerificationToken: randomUUID() }), original);
        denied(await client.unsafePost(statusPath.replace('shopa', 'shopb'), statusBody(action)), original);
        if (!guest) {
            const peer = ctx.makeAuthedClient(await createIdentity({ shop: action.shop, role: 'Customer',
                fullName: 'Separate customer', email: 'separate@example.test' }));
            denied(await peer.unsafePost(path, payload), original);
            denied(await peer.unsafePost(statusPath, statusBody(action)), original);
            denied(await ctx.customerBClient().unsafePost(path, payload), original);
            const user = ctx.data.identities.customerA.user;
            await User.updateOne({ _id: user._id }, { $set: { status: 'Suspended' } });
            denied(await client.unsafePost(statusPath, statusBody(action)), original);
            denied(await action.submit(), original);
        } else {
            const record = await CheckoutAttempt.findOne({ orderId: original }).lean();
            assert.equal(JSON.stringify(record).includes(payload.phoneVerificationToken), false);
            await CheckoutAttempt.collection.updateOne({ _id: record._id }, { $set: { proofUntil: new Date(0) } });
            denied(await client.unsafePost(statusPath, statusBody(action)), original);
            denied(await action.submit(), original);
            await action.assertOneOrder();
        }
        assert.equal(await Order.countDocuments({ checkoutIdempotencyKey: action.key }), 1);
    });

    test(kind + ' retries a sufficient-stock write conflict, tolerates failed cache and repairs a lost confirmation', async t => {
        const action = await checkout(await createLaunchSafetyContext(t), kind);
        const insert = t.mock.method(InventoryLog, 'insertMany');
        insert.mock.mockImplementationOnce(async () => {
            throw Object.assign(new Error(internalMarker), { code: 112 });
        });
        const marker = t.mock.method(CheckoutAttempt, 'updateOne', async () => {
            throw new Error(internalMarker);
        }, { times: 1 });
        const cacheCall = t.mock.method(cache, 'delPattern', async () => { throw new Error(internalMarker); });
        const result = await action.submit();
        assert.equal(result.status, 201, result.body.code);
        checkPublicResponse(result);
        assert.equal(insert.mock.callCount(), 2);
        assert.equal(marker.mock.callCount(), 1);
        assert.ok(cacheCall.mock.callCount() > 0);
        const orderId = await action.assertOneOrder();
        assert.equal((await CheckoutAttempt.findOne({ orderId })).state, 'pending');
        await action.replay();
        assert.equal((await CheckoutAttempt.findOne({ orderId })).state, 'confirmed');
    });
}

test('unresolved commit retries commit only, keeps a durable pending fence and never starts a second purchase', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const action = await checkout(ctx, 'guest');
    const sessions = new Set();
    const commit = t.mock.method(mongo.ClientSession.prototype, 'commitTransaction', async function () {
        sessions.add(this);
        const error = new mongo.MongoNetworkError(internalMarker);
        error.addErrorLabel('UnknownTransactionCommitResult');
        throw error;
    });
    const result = await action.submit();
    checkPublicResponse(result);
    assert.equal(result.status, 202);
    assert.equal(result.body.code, 'CHECKOUT_PENDING');
    assert.equal(result.body.orderId, undefined);
    assert.equal((await action.submit()).status, 409);
    const status = await recoveryClient(ctx, action).unsafePost(statusPath, statusBody(action));
    assert.equal(status.status, 202);
    assert.equal(status.body.orderId, undefined);
    assert.equal(commit.mock.callCount(), 2);
    assert.equal(sessions.size, 1);
    assert.equal(await CheckoutAttempt.countDocuments({ shop_id: action.shop._id, state: 'pending' }), 1);
    assert.deepEqual(await action.state(), action.before);
});

test('definitive transaction abort at commit releases only the failed reservation before retry', async t => {
    const action = await checkout(await createLaunchSafetyContext(t), 'authenticated');
    const commit = t.mock.method(mongo.ClientSession.prototype, 'commitTransaction');
    commit.mock.mockImplementationOnce(async function () {
        await this.abortTransaction();
        const error = new mongo.MongoServerError({ message: internalMarker });
        error.addErrorLabel('TransientTransactionError');
        throw error;
    });
    const result = await action.submit();
    assert.equal(result.status, 201);
    assert.equal(commit.mock.callCount(), 2);
    assert.equal(await CheckoutAttempt.countDocuments({ shop_id: action.shop._id }), 1);
    await action.replay();
});

test('three competing purchases consume two units with two complete orders and no third claim', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { product } = ctx.data.products.productA;
    await Product.updateOne({ _id: product._id }, { $set: { 'variants.0.stock': 2, 'variants.0.inventory.stock': 2 } });
    const actions = [];
    for (const kind of ['guest', 'authenticated', 'guest']) actions.push(await checkout(ctx, kind));
    const results = await Promise.all(actions.map(action => action.submit()));
    assert.deepEqual(results.map(r => r.status).sort(), [201, 201, 409]);
    const loser = results.findIndex(r => r.status === 409);
    assert.equal(results[loser].body.code, 'INSUFFICIENT_STOCK');
    const { before } = actions[0];
    const state = await actions[loser].state();
    assert.equal(state.consumed, false);
    assert.equal(state.orders - before.orders, 2);
    assert.equal(state.receipts - before.receipts, 2);
    assert.equal(state.couponUses - before.couponUses, 2);
    assert.equal(state.logs - before.logs, 2);
    assert.equal(state.stock, 0);
    assert.equal(state.inventory, 0);
    for (const [i, action] of actions.entries()) {
        assert.equal((await action.state()).used, i !== loser);
        checkPublicResponse(results[i]);
    }
});

test('cart bounds, pre-commit intent rollback and post-commit notification outage preserve exactly one effect', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const action = await checkout(ctx, 'guest');
    const line = action.payload.items[0];
    for (const [lines, quantity] of [[1, 101], [51, 1], [6, 100]]) {
        const input = { ...action.payload, items: Array(lines).fill({ ...line, quantity }) };
        const result = await ctx.client().unsafePost(action.path, input);
        assert.equal(result.status, 400);
        assert.equal(result.body.code, 'CHECKOUT_LIMIT');
    }
    const { processShopEventJob } = require('../../services/shopEventNotificationService');
    const save = Job.insertMany;
    let injected = false;
    const hook = t.mock.method(Job, 'insertMany', async function (...args) {
        if (args[0].some(row => row.name === 'shop.new_order')) {
            assert.equal(args[1].ordered, true);
            assert.ok(args[1].session.inTransaction());
            assert.deepEqual(args[0].map(r => r.name), ['order.placed_receipt', 'shop.new_order']);
            // Prove even a partially applied batch is rolled back.
            await save.call(this, [args[0][0]], args[1]);
            injected = true;
            throw new Error(internalMarker);
        }
        return save.apply(this, args);
    });
    const failed = await action.submit();
    hook.mock.restore();
    assert.equal(injected, true);
    assert.equal(failed.status, 503);
    checkPublicResponse(failed);
    assert.deepEqual(await action.state(), action.before);
    const result = await action.submit();
    assert.equal(result.status, 201);
    const orderId = await action.assertOneOrder();
    const job = await Job.findOne({ shop_id: action.shop._id, name: 'shop.new_order', 'payload.orderId': new mongo.ObjectId(orderId) })
        .select('+payload').lean();
    assert.ok(job);
    const outage = t.mock.method(Order, 'findOne', () => { throw new Error(internalMarker); });
    await assert.rejects(processShopEventJob(job), new RegExp(internalMarker));
    outage.mock.restore();
    await action.replay();
});
