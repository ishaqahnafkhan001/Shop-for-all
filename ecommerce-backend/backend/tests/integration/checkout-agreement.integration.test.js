'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { randomUUID } = require('node:crypto');
const { mongo } = require('mongoose');
const { createLaunchSafetyContext, makeCheckoutPayload, addCheckoutProof, InventoryLog, Order, Product, Promotion }
    = require('../helpers/launchSafetyHarness');
const OTP = require('../../models/OTP');
const Job = require('../../models/Job');
const ScheduledSale = require('../../models/ScheduledSale');
const { signProof } = require('../../services/identity/proofMac');

async function setup(t, guest = true) {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const { product, variant } = ctx.data.products.productA;
    const client = guest ? ctx.client() : ctx.customerAClient();
    const input = makeCheckoutPayload({ product, variant });
    const fields = guest ? input : {
        items: [{ productId: product._id, variantId: variant._id, quantity: 1 }],
        shipping: { address: { ...input.shippingAddress, phone: '01700000000' } },
        payment: { method: 'COD' }, consent: input.consent
    };
    const scope = { shop_id: shop._id };
    const issue = async (changes = {}) => addCheckoutProof({ shop,
        payload: { ...fields, idempotencyKey: randomUUID(), ...changes } });
    const submit = payload => client.unsafePost(guest ? '/api/public/orders' : '/api/storefront/launchshopa/orders', payload);
    const preview = payload => client.unsafePost('/api/storefront/launchshopa/checkout/quote' + (guest ? '' : '/account'), payload);
    const price = amount => Product.collection.updateOne({ ...scope, _id: product._id },
        { $set: { 'variants.0.pricing.price': amount } });
    const untouched = async payload => {
        assert.equal(await Order.countDocuments({ ...scope, checkoutIdempotencyKey: payload.idempotencyKey }), 0);
        assert.equal((await Product.findById(product._id)).variants.id(variant._id).stock, variant.stock);
        const proof = await OTP.findOne({ 'metadata.checkoutSessionId': payload.checkoutSessionId });
        assert.ok(proof.verifiedAt && !proof.consumedAt);
    };
    return { ctx, scope, price, issue, submit, preview, untouched, shop, product, variant, fields };
}

for (const guest of [true, false]) test('CO-21 ' + (guest ? 'guest' : 'account') +
    ' must approve both higher and lower exact prices and only the accepted agreement replays', async t => {
    const f = await setup(t, guest);
    const input = await f.issue();
    assert.ok(input.checkoutQuote);
    assert.equal((await f.submit({ ...input, checkoutQuote: undefined })).body.code, 'QUOTE_CHANGED');
    await f.price(1300.49);
    const up = await f.submit(input);
    assert.equal(up.status, 409, up.text);
    assert.equal(up.body.quote.totalPaisa, 138049);
    assert.equal(up.body.quote.lines[0].unitPaisa, 130049);
    assert.doesNotMatch(up.text, /buyingPrice|costPrice|phoneVerificationToken|guestContactDigest/);
    await f.untouched(input);
    await f.price(0);
    const down = await f.submit({ ...input, checkoutQuote: up.body.quote.token });
    assert.equal(down.body.quote.totalPaisa, 8000);
    await f.untouched(input);
    const accepted = { ...input, checkoutQuote: down.body.quote.token };
    const placed = await f.submit(accepted);
    assert.equal(placed.status, 201, placed.text);
    assert.equal(placed.body.total, 80);
    const order = await Order.findById(placed.body.orderId).select('+acceptedAgreement').lean();
    assert.ok(order.acceptedAgreement.terms);
    assert.equal(order.acceptedPricing.totalPaisa, 8000);
    assert.equal((await f.submit(input)).body.code, 'CHECKOUT_KEY_CONFLICT');
    await Product.updateOne({ ...f.scope, _id: f.product._id }, { $set: { isDeleted: true, isActive: false } });
    const replay = await f.submit(accepted);
    assert.equal(replay.status, 200);
    assert.equal(replay.body.orderId, placed.body.orderId);
    assert.equal(await InventoryLog.countDocuments({ ...f.scope, referenceId: order._id }), 1);
    assert.equal(await Job.countDocuments({ ...f.scope, 'payload.orderId': order._id,
        name: { $in: ['shop.new_order', 'order.placed_receipt'] } }), 2);
});

test('CO-06 district, delivery mode, address, tenant and guest proof bind the commercial terms', async t => {
    const f = await setup(t);
    const address = { ...f.fields.shippingAddress, city: 'Chittagong' };
    const input = await f.issue({ shippingAddress: address, shippingZone: 'Inside Dhaka' });
    const quote = await f.preview(input);
    assert.equal(quote.status, 200, quote.text);
    assert.equal(quote.body.quote.shippingPaisa, 12000);
    assert.equal((await f.preview({ ...input, shippingAddress: { ...address, city: 'Atlantis' } })).status, 400);
    assert.equal((await f.submit({ ...input, deliveryMethod: 'pickup' })).status, 400);
    assert.equal((await f.submit({ ...input, shippingAddress: { ...address, addressLine: 'Another delivery street' } })).body.code, 'QUOTE_CHANGED');
    const other = await f.issue({ shippingAddress: address });
    assert.equal((await f.submit({ ...other, checkoutQuote: input.checkoutQuote })).body.code, 'QUOTE_CHANGED');
    const foreign = await f.ctx.client().unsafePost('/api/storefront/launchshopb/checkout/quote', input);
    assert.equal(foreign.status, 400);
    await f.untouched(input);
    const placed = await f.submit(input);
    assert.equal(placed.body.total, 1320, placed.text);
});

test('CO-21 a concurrent price edit invalidates the purchase snapshot before stock commits', async t => {
    const f = await setup(t);
    const input = await f.issue();
    const update = Product.updateOne;
    let changed = false;
    t.mock.method(Product, 'updateOne', async function (...args) {
        if (!changed && args[1].$inc?.['variants.$.stock'] === -1) {
            changed = true;
            await f.price(1500);
        }
        return update.apply(this, args);
    });
    const result = await f.submit(input);
    assert.equal(changed, true);
    assert.equal(result.body.code, 'QUOTE_CHANGED', result.text);
    assert.equal(result.body.quote.totalPaisa, 158000);
    await f.untouched(input);
});

test('CO-21 expiry, a removed sale and a revoked coupon preserve stock and unspent proof', async t => {
    const f = await setup(t);
    const sale = await ScheduledSale.create({ ...f.scope, name: 'Short sale', scope: 'all_products',
        discountType: 'percentage', discountValue: 10, startsAt: new Date(Date.now() - 30000),
        endsAt: new Date(Date.now() + 60000), status: 'active' });
    const input = await f.issue({ promotionCode: 'SAVEA' });
    const terms = JSON.parse(Buffer.from(input.checkoutQuote.split('.')[0], 'base64url').toString());
    const encoded = Buffer.from(JSON.stringify([terms[0], terms[1], Date.now() - 10000, Date.now() - 1])).toString('base64url');
    const expired = encoded + '.' + signProof('checkout-agreement-v1', encoded);
    const timeout = await f.submit({ ...input, checkoutQuote: expired });
    assert.equal(timeout.body.code, 'QUOTE_EXPIRED');
    assert.ok(timeout.body.quote.token && timeout.body.quote.expiresAt > Date.now());
    await ScheduledSale.updateOne({ _id: sale._id }, { $set: { endsAt: new Date(Date.now() - 1) } });
    const changed = await f.submit(input);
    assert.equal(changed.body.code, 'QUOTE_CHANGED', changed.text);
    assert.equal(changed.body.quote.lines[0].saleId, null);
    await Promotion.updateOne({ ...f.scope, code: 'SAVEA' }, { $set: { isActive: false } });
    assert.equal((await f.submit({ ...input, checkoutQuote: changed.body.quote.token })).body.code, 'INVALID_PROMOTION');
    await f.untouched(input);
    assert.equal((await Promotion.findOne({ ...f.scope, code: 'SAVEA' })).usageCount, 0);
});

test('CO-21 a lost acknowledgement resolves the original receipt after expiry without another debit', async t => {
    const f = await setup(t);
    const input = await f.issue();
    const commit = mongo.ClientSession.prototype.commitTransaction;
    const clock = Date.now;
    let lost = false;
    t.mock.method(mongo.ClientSession.prototype, 'commitTransaction', async function (...args) {
        const result = await commit.apply(this, args);
        if (lost) return result;
        lost = true;
        t.mock.method(Date, 'now', () => clock() + 301000);
        throw Object.assign(new Error('Simulated lost response'), { name: 'MongoNetworkError' });
    });
    const result = await f.submit(input);
    assert.ok(lost);
    assert.ok(result.body.orderId, result.text);
    const replay = await f.submit(input);
    assert.equal(replay.body.orderId, result.body.orderId, replay.text);
    assert.equal(await InventoryLog.countDocuments({ ...f.scope, referenceId: result.body.orderId }), 1);
});

test('CO-21 concurrent plan revision aborts stale terms, even when the payable stays the same', async t => {
    const f = await setup(t);
    const input = await f.issue();
    const VendorPlan = require('../../models/VendorPlan');
    const original = VendorPlan.updateOne;
    let edited = false;
    t.mock.method(VendorPlan, 'updateOne', async function (filter, patch, options) {
        if (!edited && patch.$inc?.salesRevision && options.session) {
            edited = true;
            await VendorPlan.collection.updateOne({ _id: filter._id }, { $inc: { configRevision: 1 } });
        }
        return original.call(this, filter, patch, options);
    });
    const result = await f.submit(input);
    assert.equal(edited, true);
    assert.equal(result.body.code, 'QUOTE_CHANGED', result.text);
    assert.equal(result.body.quote.totalPaisa, 128000);
    await f.untouched(input);
});

test('FE-01 checkout refuses missing, foreign and archived variant selections before acceptance', async t => {
    const f = await setup(t);
    for (const variantId of [undefined, f.ctx.data.products.productB.variant._id]) {
        const payload = await f.issue({ items: [{ product: f.product._id, variantId, quantity: 1 }] });
        assert.equal(payload.checkoutQuote, undefined);
        assert.equal((await f.submit(payload)).status, 400);
        await f.untouched(payload);
    }
    const input = await f.issue();
    await Product.collection.updateOne({ _id: f.product._id }, { $set: { 'variants.0.status': 'archived' } });
    assert.equal((await f.submit(input)).status, 400);
    await f.untouched(input);
});
