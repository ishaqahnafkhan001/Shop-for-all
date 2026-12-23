'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createLaunchSafetyContext, Order, makeCheckoutPayload } = require('../helpers/launchSafetyHarness');
const { sms } = require('../helpers/isolatedAcceptance.cjs');
const Attempt = require('../../models/CheckoutAttempt');

test('an unavailable checkout ring prevents SMS dispatch and preserves a previously issued OTP until recovery', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const client = ctx.client();
    const root = '/api/storefront/launchshopa/checkout';
    const payload = makeCheckoutPayload(ctx.data.products.productA);
    const challenge = { phone: payload.customer.phone, items: payload.items, checkoutSessionId: randomUUID() };
    const original = process.env.SFA_CHECKOUT_KEYS;
    t.after(() => { process.env.SFA_CHECKOUT_KEYS = original; });
    const before = sms.calls;
    delete process.env.SFA_CHECKOUT_KEYS;
    const failed = await client.unsafePost(root + '/send-otp', challenge);
    assert.equal(failed.status, 503);
    assert.equal(failed.body.code, 'CHECKOUT_OTP_UNAVAILABLE');
    assert.equal(sms.calls, before);
    process.env.SFA_CHECKOUT_KEYS = original;
    const malformed = ['SFA_PROOF_KEYS', 'SFA_CHECKOUT_LEGACY_READ_KEY'];
    const unavailable = async (key, post) => {
        const saved = process.env[key];
        try {
            process.env[key] = 'invalid';
            const blocked = await post();
            assert.equal(blocked.status, 503);
            assert.equal(blocked.body.code, 'CHECKOUT_OTP_UNAVAILABLE');
        } finally {
            if (saved === undefined) delete process.env[key];
            else process.env[key] = saved;
        }
    };
    for (const key of malformed) await unavailable(key, () => client.unsafePost(root + '/send-otp', challenge));
    assert.equal(sms.calls, before);
    assert.equal((await client.unsafePost(root + '/send-otp', challenge)).status, 200);
    const verify = () => client.unsafePost(root + '/verify-otp', { ...challenge, otp: sms.lastCode });
    for (const key of malformed) await unavailable(key, verify);
    process.env.SFA_CHECKOUT_KEYS = 'invalid';
    assert.equal((await verify()).status, 503);
    process.env.SFA_CHECKOUT_KEYS = original;
    const result = await verify();
    assert.equal(result.status, 200);
    assert.ok(result.body.phoneVerificationToken && result.body.idempotencyKey);
    assert.equal(sms.calls, before + 1);
});

async function setup(t) {
    const ctx = await createLaunchSafetyContext(t);
    const client = ctx.client();
    const root = '/api/storefront/launchshopa/checkout';
    const payload = makeCheckoutPayload(ctx.data.products.productA);
    const checkoutSessionId = randomUUID();
    const challenge = { phone: payload.customer.phone, items: payload.items, checkoutSessionId };
    assert.equal((await client.unsafePost(root + '/send-otp', challenge)).status, 200);
    const result = await client.unsafePost(root + '/verify-otp', { ...challenge, otp: sms.lastCode });
    assert.equal(result.status, 200);
    const { idempotencyKey, phoneVerificationToken } = result.body;
    assert.match(idempotencyKey, /^checkout-[a-f0-9-]{36}$/);
    const refs = { idempotencyKey, checkoutSessionId };
    const close = (overrides = {}, actor = client) => actor.unsafePost(root + '/recovery',
        { ...refs, closeIfUnstarted: true, ...overrides });
    const body = { ...payload, ...refs, phoneVerificationToken };
    const review = await client.unsafePost(root + '/quote', body);
    assert.equal(review.status, 200, review.text);
    const accepted = { ...body, checkoutQuote: review.body.quote.token };
    const submit = () => client.unsafePost('/api/public/orders', accepted);
    return { ctx, client, root, refs, close, submit };
}

test('exact OTP-issued closure fences a delayed POST when the original never reached reservation', async t => {
    const { ctx, client, root, refs, close, submit } = await setup(t);
    assert.equal((await client.unsafePost(root + '/recovery', refs)).status, 403);
    assert.equal((await close({}, ctx.client())).status, 403);
    assert.equal((await close({ idempotencyKey: 'checkout-' + randomUUID() })).status, 403);
    assert.equal((await close({ checkoutSessionId: randomUUID() })).status, 403);
    assert.equal(await Attempt.countDocuments(), 0);
    assert.equal((await close()).body.code, 'CHECKOUT_NOT_PLACED');
    assert.equal((await close()).body.code, 'CHECKOUT_NOT_PLACED');
    assert.equal((await submit()).status, 403);
    assert.equal(await Order.countDocuments({ checkoutIdempotencyKey: refs.idempotencyKey }), 0);
    assert.equal(await Attempt.countDocuments({ reviewReason: 'closed_before_reservation' }), 1);
});

test('closure cannot supersede a real reservation or disclose a receipt', async t => {
    const { refs, close, submit } = await setup(t);
    assert.equal((await submit()).status, 201);
    const denied = await close();
    assert.equal(denied.status, 403);
    assert.equal(denied.body.orderId, undefined);
    assert.equal((await submit()).status, 200);
    assert.equal(await Order.countDocuments({ checkoutIdempotencyKey: refs.idempotencyKey }), 1);
    assert.equal(await Attempt.countDocuments({ state: 'confirmed' }), 1);
});

test('rotation retains status, discovery, closure and exact replay only for allowed checkout proof versions', async t => {
    const prior = process.env.SFA_CHECKOUT_KEYS;
    t.after(() => { process.env.SFA_CHECKOUT_KEYS = prior; });
    const { client, root, refs, close, submit } = await setup(t);
    const accepted = await submit();
    assert.equal(accepted.status, 201);
    const next = require('node:crypto').randomBytes(32).toString('hex');
    process.env.SFA_CHECKOUT_KEYS = JSON.stringify({ active:'new', keys:{ new:next, ...JSON.parse(prior).keys } });
    assert.equal((await submit()).status, 200);
    assert.equal((await client.unsafePost(root + '/status', refs)).body.orderId, accepted.body.orderId);
    assert.equal((await client.unsafePost(root + '/recovery', refs)).status, 200);
    assert.equal((await close()).status, 403);
    process.env.SFA_CHECKOUT_KEYS = JSON.stringify({ active:'new', keys:{ new:next } });
    assert.equal((await client.unsafePost(root + '/status', refs)).status, 403);
    assert.equal((await client.unsafePost(root + '/recovery', refs)).status, 403);
    assert.equal((await submit()).status, 403);
    assert.equal(await Order.countDocuments({ checkoutIdempotencyKey: refs.idempotencyKey }), 1);
});
