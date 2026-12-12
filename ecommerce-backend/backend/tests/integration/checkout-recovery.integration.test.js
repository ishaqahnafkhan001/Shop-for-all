'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { mongo } = require('mongoose');
const {
    InventoryLog, Order, Product, Promotion, User, addCheckoutProof,
    createLaunchSafetyContext, makeCheckoutPayload
} = require('../helpers/launchSafetyHarness');
const ConsentLog = require('../../models/ConsentLog');
const Job = require('../../models/Job');
const OTP = require('../../models/OTP');

const internalMarker = 'synthetic-checkout-storage-fault';
function checkPublicResponse(response) {
    // Never print the body on failure. The error middleware also emits a
    // development stack, so check the production-facing message separately.
    const body = { ...response.body };
    delete body.stack;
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
    return { submit, state, before, assertOneOrder, replay };
}

// Synchronize after both proof reads. MongoDB still performs all real writes,
// uniqueness checks and transaction arbitration on the isolated replica.
async function overlap(t, first, second) {
    const ready = Promise.withResolvers();
    let arrivals = 0;
    const update = OTP.updateOne;
    const hook = t.mock.method(OTP, 'updateOne', async function (...args) {
        if (++arrivals === 2) ready.resolve();
        await ready.promise;
        return update.apply(this, args);
    });
    const timer = setTimeout(() => ready.resolve(), 10000);
    try {
        const responses = await Promise.all([first.submit(), second.submit()]);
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
        assert.ok([200, 201, 202, 503].includes(initial.status), 'Return a resolved order or an explicit retryable outcome.');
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
