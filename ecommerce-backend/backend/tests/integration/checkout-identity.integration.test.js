'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { randomUUID } = require('node:crypto');
const {
    Account, Order, Promotion, User, addCheckoutProof, createLaunchSafetyContext, makeCheckoutPayload
} = require('../helpers/launchSafetyHarness');
const Job = require('../../models/Job');
const OTP = require('../../models/OTP');
const ShopMembership = require('../../models/ShopMembership');
const ConsentLog = require('../../models/ConsentLog');
const { checkAuthenticatedBuyer } = require('../../services/checkout/checkoutIdentity');
const { processOrderReceiptJob, notifyCustomerOrderStatus } = require('../../services/orders/orderEmailService');
const { processMarketingConsentJob } = require('../../services/marketing/marketingConsentJobService');
const {
    confirmMarketingConsent, createConfirmToken, parseConfirmToken
} = require('../../services/marketing/marketingPreferenceService');

const guestRequest = async (ctx, email, { optIn = false, promotionCode } = {}) => {
    const payload = makeCheckoutPayload({
        ...ctx.data.products.productA, customerEmail: email, promotionCode
    });
    payload.idempotencyKey = randomUUID();
    payload.consent.marketingEmailOptIn = optIn;
    return addCheckoutProof({ shop: ctx.data.shops.shopA, payload });
};
const orderJob = (order, name = 'order.placed_receipt') =>
    Job.findOne({ name, shop_id: order.shop_id, 'payload.orderId': order._id }).select('+payload').lean();
const neverSend = async () => assert.fail('A private notification escaped the identity boundary.');
const publicPath = '/api/public/orders';

test('guest claims of local and foreign account mailboxes never link orders or authorize notifications', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { customerA, customerB } = ctx.data.identities;
    for (const account of [customerA, customerB]) {
        await Account.updateOne({ _id: account.account._id }, { $set: { emailVerified: true } });
        const before = await User.findById(account.user._id).lean();
        const payload = await guestRequest(ctx, account.email);
        const result = await ctx.client().unsafePost(publicPath, payload);
        assert.equal(result.status, 201, result.body.code);
        assert.doesNotMatch(result.text, /checkoutIdentity|checkoutGuest|guestMarketingEmail|@checkout.invalid/);
        const order = await Order.findById(result.body.orderId).select('+checkoutIdentity').lean();
        assert.equal(order.checkoutIdentity.mode, 'guest');
        assert.equal(order.checkoutIdentity.mailboxDigest, undefined);
        assert.equal((await Order.findById(order._id).lean()).checkoutIdentity, undefined);
        assert.notEqual(String(order.customer), String(account.user._id));
        const owner = await User.findById(order.customer).select('+guestMarketingEmail').lean();
        assert.equal(owner.checkoutGuest, true);
        assert.equal(owner.account_id, undefined);
        assert.equal(owner.membership_id, undefined);
        assert.equal(owner.guestMarketingEmail, undefined);
        assert.match(owner.email, /@checkout\.invalid$/);
        assert.equal(owner.phoneVerified, true);
        assert.equal(owner.phone, order.shipping.address.phone);
        assert.deepEqual(await User.findById(account.user._id).lean(), before);
        const job = await orderJob(order);
        assert.deepEqual(await processOrderReceiptJob(job, neverSend), { skipped: true });
        const forged = { ...order, customer: { _id: owner._id, email: account.email } };
        const status = await notifyCustomerOrderStatus({
            shopId: order.shop_id, order: forged, status: 'Confirmed', send: neverSend
        });
        assert.equal(status.sent, false);
    }
});

test('every delivery phone alias must match proof and guest coupon usage survives a changed email', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const shopId = ctx.data.shops.shopA._id;
    await Promotion.updateOne({ shop_id: shopId, code: 'SAVEA' }, { $set: { perCustomerLimit: 1 } });
    const payload = await guestRequest(ctx, 'one@example.test', { promotionCode: 'SAVEA' });
    const invalid = await ctx.client().unsafePost(publicPath, {
        ...payload, customer: { ...payload.customer, email: 'invalid' }
    });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.code, 'CHECKOUT_CONTACT_INVALID');
    const wrong = { ...payload.shippingAddress, phone: '01722222222' };
    for (const change of [
        { shippingAddress: wrong },
        { shipping: { address: wrong } },
        { shipping: { address: payload.shippingAddress }, shippingAddress: wrong },
        { customer: { ...payload.customer, phone: wrong.phone } },
        { shippingAddress: { ...wrong, phone: [payload.customer.phone] } }
    ]) {
        const result = await ctx.client().unsafePost(publicPath, { ...payload, ...change });
        assert.equal(result.status, 400);
        assert.equal(result.body.code, 'CHECKOUT_CONTACT_MISMATCH');
    }
    const proof = await OTP.findOne({ 'metadata.checkoutSessionId': payload.checkoutSessionId }).lean();
    assert.ok(proof && !proof.usedAt && !proof.consumedAt);
    assert.equal(await User.countDocuments({ shop_id: shopId, checkoutGuest: true }), 0);
    payload.shippingAddress.phone = '+880 1711-111111';
    const accepted = await ctx.client().unsafePost(publicPath, payload);
    assert.equal(accepted.status, 201, accepted.body.code);
    const second = await guestRequest(ctx, 'two@example.test', { promotionCode: 'SAVEA' });
    const rejected = await ctx.client().unsafePost(publicPath, second);
    assert.equal(rejected.status, 400);
    assert.equal(rejected.body.code, 'INVALID_PROMOTION');
    assert.equal(await User.countDocuments({ shop_id: shopId, checkoutGuest: true }), 1);
    assert.equal(await Order.countDocuments({ shop_id: shopId, 'promotion.code': 'SAVEA' }), 1);
});

test('receipt and status delivery require the same verified buyer, membership, tenant and mailbox', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { customerA, customerB } = ctx.data.identities;
    const shop = ctx.data.shops.shopA;
    const { product, variant } = ctx.data.products.productA;
    const buyer = {
        _id: customerA.user._id, accountId: customerA.account._id, membershipId: customerA.membership._id,
        role: 'Customer', shopId: shop._id
    };
    for (const mismatch of [
        { _id: customerB.user._id }, { accountId: customerB.account._id },
        { membershipId: customerB.membership._id }, { shopId: ctx.data.shops.shopB._id },
        { role: 'VendorAdmin' }
    ]) {
        await assert.rejects(checkAuthenticatedBuyer({
            shopId: shop._id, user: { ...buyer, ...mismatch }
        }), { code: 'CHECKOUT_AUTH_EXPIRED' });
    }
    const place = async () => {
        const input = makeCheckoutPayload({ product, variant });
        const payload = await addCheckoutProof({ shop, payload: {
            items: [{ productId: product._id, variantId: variant._id, quantity: 1 }],
            shipping: { zone: input.shippingZone, address: { ...input.shippingAddress, phone: '01700000000' } },
            payment: { method: 'COD' }, consent: input.consent, idempotencyKey: randomUUID()
        } });
        const response = await ctx.customerAClient().unsafePost('/api/storefront/launchshopa/orders', payload);
        assert.equal(response.status, 201, response.body.code);
        return Order.findById(response.body.orderId).lean();
    };
    const unverified = await place();
    await Account.updateOne({ _id: buyer.accountId }, { $set: { emailVerified: true } });
    assert.deepEqual(await processOrderReceiptJob(await orderJob(unverified), neverSend), { skipped: true });
    const order = await place();
    const job = await orderJob(order);
    const sent = [];
    await processOrderReceiptJob(job, async ({ order }) => sent.push(order.customer.email));
    await notifyCustomerOrderStatus({
        shopId: shop._id, order, status: 'Confirmed', send: async mail => sent.push(mail.to)
    });
    assert.deepEqual(sent, [customerA.email, customerA.email]);
    for (const wrong of [
        { ...job, shop_id: ctx.data.shops.shopB._id },
        { ...job, payload: { ...job.payload, customerId: customerB.user._id } }
    ]) {
        await assert.rejects(processOrderReceiptJob(wrong, neverSend), /tenant-scoped order/);
    }
    await ShopMembership.updateOne({ _id: buyer.membershipId }, { $set: { status: 'Suspended' } });
    assert.deepEqual(await processOrderReceiptJob(job, neverSend), { skipped: true });
    await ShopMembership.updateOne({ _id: buyer.membershipId }, { $set: { status: 'Active' } });
    for (const [model, id] of [[Account, buyer.accountId], [User, buyer._id]]) {
        await model.updateOne({ _id: id }, { $set: { email: 'replacement@example.test' } });
    }
    assert.deepEqual(await processOrderReceiptJob(job, neverSend), { skipped: true });
    const status = await notifyCustomerOrderStatus({
        shopId: shop._id, order, status: 'Confirmed', send: neverSend
    });
    assert.equal(status.sent, false);
});

test('unverified registered opt-in issues no private IDs and existing signed consent remains usable', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { customerA, customerB } = ctx.data.identities;
    const { shopA, shopB } = ctx.data.shops;
    const { product, variant } = ctx.data.products.productA;
    const input = makeCheckoutPayload({ product, variant });
    const payload = await addCheckoutProof({ shop: shopA, payload: {
        items: [{ productId: product._id, variantId: variant._id, quantity: 1 }],
        shipping: { zone: input.shippingZone, address: { ...input.shippingAddress, phone: '01700000000' } },
        payment: { method: 'COD' }, consent: { ...input.consent, marketingEmailOptIn: true },
        idempotencyKey: randomUUID()
    } });
    const result = await ctx.customerAClient().unsafePost('/api/storefront/launchshopa/orders', payload);
    assert.equal(result.status, 201, result.body.code);
    const order = await Order.findById(result.body.orderId).lean();
    const sent = [];
    await processMarketingConsentJob(await orderJob(order, 'marketing.confirm_email'), async mail => sent.push(mail));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, customerA.email);
    const token = new URL(sent[0].text.split(' ').at(-1)).searchParams.get('token');
    const scope = parseConfirmToken(token);
    assert.equal(scope.purpose, 'confirm_intent');
    assert.equal(scope.orderId, undefined);
    assert.equal(scope.customerId, undefined);
    assert.equal(await confirmMarketingConsent({ token }), true);
    assert.equal(await confirmMarketingConsent({ token }), false);
    assert.equal(await ConsentLog.countDocuments({
        shop_id: shopA._id, customer_id: customerA.user._id, order_id: order._id, type: 'marketing'
    }), 1);
    assert.deepEqual(await processOrderReceiptJob(await orderJob(order), neverSend), { skipped: true });

    const legacyOrder = ctx.data.orders.orderB;
    await User.updateOne({ _id: customerB.user._id }, { $set: {
        'marketingEmail.pendingOrderId': legacyOrder._id, 'marketingEmail.pendingAt': new Date()
    } });
    const legacy = createConfirmToken({
        shopId: shopB._id, customerId: customerB.user._id, orderId: legacyOrder._id, email: customerB.email
    });
    assert.equal(await confirmMarketingConsent({ token: legacy }), true);
    assert.equal(await confirmMarketingConsent({ token: legacy }), false);
});

test('guest double opt-in uses a neutral one-use intent and never transfers a guest purchase', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { customerA } = ctx.data.identities;
    const shopId = ctx.data.shops.shopA._id;
    for (const email of [customerA.email, 'subscription@example.test']) {
        const payload = await guestRequest(ctx, email, { optIn: true });
        const result = await ctx.client().unsafePost(publicPath, payload);
        assert.equal(result.status, 201, result.body.code);
        const order = await Order.findById(result.body.orderId).lean();
        const marketing = await orderJob(order, 'marketing.confirm_email');
        assert.ok(marketing);
        const sent = [];
        await processMarketingConsentJob(marketing, async message => sent.push(message));
        assert.equal(sent.length, 1);
        assert.equal(sent[0].to, email);
        const mail = JSON.stringify(sent[0]);
        for (const hidden of [order._id, order.customer, 'Guest Buyer', 'Safety Road', '01711111111', '@checkout.invalid']) {
            assert.equal(mail.includes(String(hidden)), false);
        }
        const token = new URL(sent[0].text.split(' ').at(-1)).searchParams.get('token');
        const scope = parseConfirmToken(token);
        assert.equal(scope.purpose, 'confirm_intent');
        assert.equal(scope.orderId, undefined);
        assert.equal(scope.customerId, undefined);
        assert.equal(await confirmMarketingConsent({ token: token + 'X' }), false);
        const before = await User.findOne({ shop_id: shopId, email }).lean();
        assert.ok(!before?.marketingEmail?.consentedAt);
        assert.equal(await confirmMarketingConsent({ token }), true);
        assert.equal(await confirmMarketingConsent({ token }), false);
        const recipient = await User.findOne({ shop_id: shopId, email }).lean();
        assert.ok(recipient.marketingEmail.consentedAt);
        assert.notEqual(String(recipient._id), String(order.customer));
        if (before) assert.equal(String(before._id), String(recipient._id));
        else assert.equal(recipient.account_id, undefined);
        assert.equal(await ConsentLog.countDocuments({
            shop_id: shopId, customer_id: recipient._id, type: 'marketing', order_id: null
        }), 1);
        assert.equal(await Order.countDocuments({ _id: order._id, customer: order.customer }), 1);
        assert.deepEqual(await processOrderReceiptJob(await orderJob(order), neverSend), { skipped: true });
    }
});
