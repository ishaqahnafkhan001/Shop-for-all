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

// Keep the wire path real. In particular an ordered MongoDB batch does not
// throw when one update matches zero documents.
for (const guest of [true, false]) test('CO-39 ordered debits preserve repeated-line balances and replay for ' +
    (guest ? 'guest' : 'account'), async t => {
    const f = await setup(t, guest);
    const before = f.variant.stock;
    const reserved = before - 3;
    assert.ok(reserved > 0);
    await Product.collection.updateOne({ ...f.scope, _id: f.product._id },
        { $set: { 'variants.0.inventory.reservedStock': reserved } });
    const items = [1, 2].map(quantity => ({ productId: f.product._id, variantId: f.variant._id, quantity }));
    const payload = await f.issue({ items });
    const bulk = Product.bulkWrite;
    const measured = t.mock.method(Product, 'bulkWrite', async function (ops, options) {
        assert.ok(options.session.inTransaction());
        assert.equal(options.ordered, true);
        assert.ok(options.maxTimeMS > 0 && options.maxTimeMS <= 4000);
        assert.equal(ops.length, 2);
        for (const [i, { updateOne: op }] of ops.entries()) {
            assert.equal(String(op.filter.shop_id), String(f.shop._id));
            const selected = op.filter.variants.$elemMatch;
            assert.equal(String(selected._id), String(f.variant._id));
            assert.equal(selected.stock.$eq, before - i);
            assert.equal(selected.stock.$gte, reserved + items[i].quantity);
            assert.equal(selected['inventory.reservedStock'], reserved);
        }
        return bulk.call(this, ops, options);
    });
    const placed = await f.submit(payload);
    assert.equal(placed.status, 201, placed.text);
    const retry = await f.submit(payload);
    assert.equal(retry.status, 200);
    assert.equal(retry.body.orderId, placed.body.orderId);
    assert.equal(measured.mock.callCount(), 1);
    const rows = await InventoryLog.find({ ...f.scope, referenceId: placed.body.orderId }).sort({ idempotencyKey: 1 }).lean();
    assert.deepEqual(rows.map(r => [r.beforeStock, r.change, r.afterStock]),
        [[before, -1, before - 1], [before - 1, -2, reserved]]);
    const v = (await Product.findById(f.product._id)).variants.id(f.variant._id);
    assert.deepEqual([v.stock, v.inventory.stock, v.inventory.reservedStock], [reserved, reserved, reserved]);
});

test('CO-39 a partial ordered match aborts earlier debits, proof, promotion and movements', async t => {
    const f = await setup(t);
    const items = [1, 2].map(quantity => ({ productId: f.product._id, variantId: f.variant._id, quantity }));
    const payload = await f.issue({ items, promotionCode: 'SAVEA' });
    const bulk = Product.bulkWrite;
    let matched;
    t.mock.method(Product, 'bulkWrite', async function (ops, options) {
        ops[1].updateOne.filter.variants.$elemMatch['inventory.reservedStock'] = 999;
        const result = await bulk.call(this, ops, options);
        matched = result.matchedCount;
        return result;
    }, { times: 1 });
    const denied = await f.submit(payload);
    assert.equal(matched, 1);
    assert.equal(denied.body.code, 'INSUFFICIENT_STOCK');
    await f.untouched(payload);
    assert.equal(await InventoryLog.countDocuments({ ...f.scope, productId: f.product._id, type: 'ORDER' }), 0);
    assert.equal((await Promotion.findOne({ ...f.scope, code: 'SAVEA' })).usageCount, 0);
    assert.equal((await f.submit(payload)).status, 201);
});

test('CO-39 a concurrent reservation change during a multi-line debit preserves the entire floor', async t => {
    const f = await setup(t, false);
    const items = [1, 2].map(quantity => ({ productId: f.product._id, variantId: f.variant._id, quantity }));
    const payload = await f.issue({ items });
    const bulk = Product.bulkWrite;
    const raced = t.mock.method(Product, 'bulkWrite', async function (ops, options) {
        await Product.collection.updateOne({ ...f.scope, _id: f.product._id },
            { $set: { 'variants.0.inventory.reservedStock': f.variant.stock - 2 } });
        return bulk.call(this, ops, options);
    }, { times: 1 });
    const denied = await f.submit(payload);
    assert.equal(raced.mock.callCount(), 1);
    assert.equal(denied.body.code, 'INSUFFICIENT_STOCK');
    await f.untouched(payload);
    const v = (await Product.findById(f.product._id)).variants.id(f.variant._id);
    assert.equal(v.inventory.reservedStock, f.variant.stock - 2);
});

for (const guest of [true, false]) test('CO-39 ' + (guest ? 'guest' : 'account') +
    ' checkout commits two scoped and independently keyed jobs in one bounded insert', async t => {
    const f = await setup(t, guest);
    const { inputFingerprint } = require('../../services/jobQueueService');
    const Subscription = require('../../models/Subscription');
    const { entitlementVersion } = await Subscription.findOne({ shopId: f.shop._id }).lean();
    const payload = await f.issue();
    const insert = Job.insertMany;
    let paired = 0;
    t.mock.method(Job, 'insertMany', async function (jobs, options) {
        assert.ok(options.session.inTransaction());
        assert.equal(options.ordered, true);
        assert.ok(options.maxTimeMS > 0 && options.maxTimeMS <= 4000);
        assert.deepEqual(jobs.map(j => [j.name, j.maxAttempts]), [['order.placed_receipt', 3], ['shop.new_order', 5]]);
        for (const job of jobs) {
            assert.equal(String(job.shop_id), String(f.shop._id));
            assert.equal(job.idempotencyKey, job.name + ':' + job.payload.orderId);
            assert.equal(job.entitlementVersion, entitlementVersion ?? null);
            assert.equal(job.inputFingerprint, inputFingerprint(job));
        }
        paired++;
        return insert.call(this, jobs, options);
    });
    const placed = await f.submit(payload);
    assert.equal(placed.status, 201, placed.text);
    const repeated = await f.submit(payload);
    assert.equal(repeated.status, 200);
    assert.equal(repeated.body.orderId, placed.body.orderId);
    assert.equal(paired, 1);
    const order = await Order.findById(placed.body.orderId);
    const jobs = await Job.find({ ...f.scope, 'payload.orderId': order._id })
        .select('+payload +inputFingerprint +requestedAt').lean();
    assert.equal(jobs.length, 2);
    for (const job of jobs) {
        assert.equal(String(job.payload.customerId), String(order.customer));
        assert.equal(job.inputFingerprint, inputFingerprint(job));
        assert.equal(job.status, 'queued');
        assert.equal(job.attempts, 0);
    }
});

test('CO-39 guest inserts enforce COD, consent and atomic rollback before a single valid retry', async t => {
    const f = await setup(t);
    const payload = await f.issue();
    const User = require('../../models/User');
    const ConsentLog = require('../../models/ConsentLog');
    const guests = { ...f.scope, checkoutGuest: true };
    const consents = { ...f.scope, type: 'checkout_policy' };
    const originalGuests = await User.countDocuments(guests);
    const originalConsents = await ConsentLog.countDocuments(consents);
    const checkRollback = async () => {
        await f.untouched(payload);
        assert.equal(await User.countDocuments(guests), originalGuests);
        assert.equal(await ConsentLog.countDocuments(consents), originalConsents);
    };
    // Inject an inconsistent liability after authoritative pricing, at the write boundary.
    const insert = Order.insertMany;
    t.mock.method(Order, 'insertMany', function ([row], options) {
        return insert.call(this, [{ ...row, payment: { ...row.payment, codLiabilityPaisa: 1 } }], options);
    }, { times: 1 });
    assert.equal((await f.submit(payload)).body.code, 'COLLECTION_HOLD');
    await checkRollback();
    const invalidConsent = { ...payload, consent: { ...payload.consent, version: 'x'.repeat(81) } };
    assert.equal((await f.submit(invalidConsent)).body.code, 'CHECKOUT_RETRYABLE');
    await checkRollback();

    const result = await f.submit(payload);
    assert.equal(result.status, 201, result.text);
    const order = await Order.findById(result.body.orderId).select('+acceptedAgreement +checkoutIdentity').lean();
    const policy = await ConsentLog.findOne({ ...consents, order_id: order._id, customer_id: order.customer }).lean();
    assert.equal(policy.version, payload.consent.version);
    assert.equal(order.checkoutIdentity.mode, 'guest');
    assert.ok(order.acceptedAgreement.terms);
    assert.equal(require('../../services/finance/accepted').accepted(order).totalPaisa, order.payment.codLiabilityPaisa);
    for (const row of [order, policy]) {
        assert.equal(row.__v, 0);
        assert.ok(row.createdAt instanceof Date && row.updatedAt instanceof Date);
    }
    assert.equal((await f.submit(payload)).body.orderId, result.body.orderId);
    assert.equal(await User.countDocuments(guests), originalGuests + 1);
    assert.equal(await ConsentLog.countDocuments(consents), originalConsents + 1);
});

test('CO-39 a missed sale fence rolls back both counters, the purchase, inventory and proof', async t => {
    const f = await setup(t);
    const payload = await f.issue();
    const Shop = require('../../models/Shop');
    const Subscription = require('../../models/Subscription');
    const counters = async () => {
        const shop = await Shop.findById(f.scope.shop_id).select('+saleFence').lean();
        const sub = await Subscription.findOne({ shopId: shop._id }).select('+saleFence').lean();
        return [shop.saleFence ?? 0, sub.saleFence ?? 0];
    };
    const before = await counters();
    for (const Model of [Subscription, Shop]) {
        const update = Model.collection.updateOne;
        const mock = t.mock.method(Model.collection, 'updateOne', function (filter, write, options) {
            if (write.$inc?.saleFence !== 1) return update.call(this, filter, write, options);
            assert.ok(options.session.inTransaction());
            return { acknowledged: true, matchedCount: 1, modifiedCount: 0 };
        });
        assert.equal((await f.submit(payload)).body.code, 'SUBSCRIPTION_INACTIVE');
        mock.mock.restore();
        await f.untouched(payload);
        assert.deepEqual(await counters(), before);
    }
    assert.equal((await f.submit(payload)).status, 201);
    assert.deepEqual(await counters(), before.map(n => n + 1));
});

test('CO-39 projected catalog retains historical reservation and oversell refusal on both reads', async t => {
    const f = await setup(t);
    const payload = await f.issue();
    const filter = { ...f.scope, _id: f.product._id };
    await Product.collection.updateOne(filter, { $unset: { 'variants.0.inventory.reservedStock': 1 } });
    for (const action of [f.preview, f.submit]) {
        assert.equal((await action(payload)).body.code, 'INVENTORY_REVIEW_REQUIRED');
    }
    await Product.collection.updateOne(filter, { $set: { 'variants.0.inventory.reservedStock': 0,
        'variants.0.inventory.allowOversell': 'true' } });
    for (const action of [f.preview, f.submit]) {
        assert.equal((await action(payload)).body.code, 'PRODUCT_UNAVAILABLE');
    }
    await f.untouched(payload);
});

test('CO-39 a legacy string sibling matching a BSON variant blocks both preview and purchase', async t => {
    const f = await setup(t);
    const payload = await f.issue();
    const filter = { ...f.scope, _id: f.product._id };
    const { variants } = await Product.collection.findOne(filter);
    const alias = { ...variants[0], _id: String(f.variant._id).toUpperCase() };
    await Product.collection.updateOne(filter, { $push: { variants: alias } });
    for (const action of [f.preview, f.submit]) {
        assert.equal((await action(payload)).body.code, 'INVALID_CHECKOUT');
    }
    await f.untouched(payload);
});

for (const guest of [true, false]) test('CO-39 ' + (guest ? 'guest' : 'account') +
    ' checkout reads one shop per transaction and a retry rechecks the shop hold', async t => {
    const f = await setup(t, guest);
    const payload = await f.issue();
    const Shop = require('../../models/Shop');
    const User = require('../../models/User');
    const find = Shop.collection.findOne;
    const aggregate = Shop.collection.aggregate;
    const sessions = new Map();
    const joins = t.mock.method(Shop.collection, 'aggregate', function (pipeline, options) {
        const tx = options?.session;
        if (tx?.inTransaction()) sessions.set(tx.transaction, (sessions.get(tx.transaction) || 0) + 1);
        return aggregate.apply(this, arguments);
    });
    t.mock.method(Shop.collection, 'findOne', async function (query, options) {
        const tx = options?.session;
        if (tx?.inTransaction()) sessions.set(tx.transaction, (sessions.get(tx.transaction) || 0) + 1);
        return find.apply(this, arguments);
    });
    const preview = await f.preview(payload);
    assert.equal(preview.status, 200, preview.text);
    assert.deepEqual([...sessions.values()], [1]);
    sessions.clear();

    const create = t.mock.method(User, 'create');
    const debit = Product.updateOne;
    let changed = false;
    t.mock.method(Product, 'updateOne', async function (query, update, options) {
        if (!changed && update.$inc?.['variants.$.stock'] === -1) {
            changed = true;
            await Shop.collection.updateOne({ _id: f.shop._id }, { $set: { 'closureReview.held': true } });
            throw Object.assign(new Error('Synthetic snapshot conflict'), { code: 112 });
        }
        return debit.apply(this, arguments);
    });
    const result = await f.submit(payload);
    assert.equal(changed, true);
    assert.equal(result.body.code, 'SUBSCRIPTION_INACTIVE', result.text);
    assert.deepEqual([...sessions.values()], [1, 1]);
    assert.equal(joins.mock.callCount(), guest ? 2 : 0);
    assert.equal(create.mock.callCount(), 0);
    await f.untouched(payload);
});

test('CO-39 a canonical guest submission obtains the subscription and plan in the same shop read', async t => {
    const f = await setup(t);
    const payload = await f.issue();
    const Shop = require('../../models/Shop');
    const Subscription = require('../../models/Subscription');
    const shops = t.mock.method(Shop, 'aggregate');
    const terms = t.mock.method(Subscription, 'aggregate');
    const proofReads = t.mock.method(OTP, 'findOne');
    const proofClaims = t.mock.method(OTP, 'updateOne');
    const result = await f.submit(payload);
    assert.equal(result.status, 201, result.text);
    assert.equal(shops.mock.callCount(), 1);
    assert.equal(terms.mock.callCount(), 0);
    assert.equal(proofReads.mock.callCount(), 0);
    assert.equal(proofClaims.mock.callCount(), 1);
    const replay = await f.submit(payload);
    assert.equal(replay.status, 200, replay.text);
    assert.equal(replay.body.orderId, result.body.orderId);
    assert.equal(shops.mock.callCount(), 1);
    assert.equal(proofClaims.mock.callCount(), 1);
    assert.equal(await Order.countDocuments({ ...f.scope, checkoutIdempotencyKey: payload.idempotencyKey }), 1);
});

test('CO-39 the joined guest proof still checks the cart, verification token, expiry and one-use claim', async t => {
    const f = await setup(t);
    const payload = await f.issue();
    const selector = { 'metadata.checkoutSessionId': payload.checkoutSessionId };
    const invalid = async body => {
        const response = await f.submit(body);
        assert.equal(response.body.code, 'INVALID_OTP', response.text);
        assert.doesNotMatch(response.text, /verificationTokenHash|proofRows/);
        await f.untouched(payload);
    };
    await invalid({ ...payload, items: [{ ...payload.items[0], quantity: 2 }] });
    await invalid({ ...payload, phoneVerificationToken: 'wrong-proof' });
    const original = await OTP.findOne(selector).lean();
    await OTP.updateOne(selector, { $set: { verificationTokenExpiresAt: new Date(0) } });
    await invalid(payload);
    await OTP.updateOne(selector, { $set: { verificationTokenExpiresAt: original.verificationTokenExpiresAt } });
    assert.equal((await f.submit(payload)).status, 201);
    assert.equal((await f.submit({ ...payload, idempotencyKey: randomUUID() })).body.code, 'INVALID_OTP');
    assert.equal(await Order.countDocuments({ ...f.scope, checkoutIdempotencyKey: payload.idempotencyKey }), 1);
});

test('CO-39 only a proven empty sale set skips guest submit sale reads, scoped to the current shop', async t => {
    const f = await setup(t);
    await ScheduledSale.create({ shop_id: f.ctx.data.shops.shopB._id, name: 'Other shop', scope: 'all_products',
        discountType: 'percentage', discountValue: 10, startsAt: new Date(Date.now() - 30000),
        endsAt: new Date(Date.now() + 60000), status: 'active' });
    const active = t.mock.method(ScheduledSale, 'find');
    const future = t.mock.method(ScheduledSale, 'findOne');
    const payload = await f.issue();
    assert.ok(payload.checkoutQuote);
    // The separate quote path still runs both original reads.
    assert.equal(active.mock.callCount(), 1);
    assert.equal(future.mock.callCount(), 1);
    const accepted = await f.submit(payload);
    assert.equal(accepted.status, 201, accepted.text);
    assert.equal(accepted.body.total, 1280);
    assert.equal(active.mock.callCount(), 1);
    assert.equal(future.mock.callCount(), 1);
});

test('CO-39 future sales retain both checkout reads and a newly active sale invalidates an old quote', async t => {
    const f = await setup(t);
    const startsAt = new Date(Date.now() + 60000);
    const sale = await ScheduledSale.create({ ...f.scope, name: 'Upcoming sale', scope: 'all_products',
        discountType: 'percentage', discountValue: 10, startsAt, endsAt: new Date(+startsAt + 60000), status: 'scheduled' });
    const payload = await f.issue();
    const preview = await f.preview(payload);
    assert.equal(preview.body.quote.expiresAt, +startsAt);
    const active = t.mock.method(ScheduledSale, 'find');
    const future = t.mock.method(ScheduledSale, 'findOne');
    const badQuote = await f.submit({ ...payload, checkoutQuote: 'invalidated' });
    assert.equal(badQuote.body.code, 'QUOTE_CHANGED', badQuote.text);
    assert.equal(badQuote.body.quote.expiresAt, +startsAt);
    assert.equal(active.mock.callCount(), 1);
    assert.equal(future.mock.callCount(), 1);
    await ScheduledSale.updateOne({ ...f.scope, _id: sale._id }, { $set: {
        startsAt: new Date(Date.now() - 10000), status: 'active'
    } });
    const changed = await f.submit(payload);
    assert.equal(changed.body.code, 'QUOTE_CHANGED', changed.text);
    assert.equal(changed.body.quote.lines[0].saleId, String(sale._id));
    assert.equal(active.mock.callCount(), 2);
    assert.equal(future.mock.callCount(), 2);
    await f.untouched(payload);
});

test('CO-39 a quote that exhausts its budget during cleanup returns retryable without using the proof', async t => {
    const f = await setup(t);
    const payload = await f.issue();
    const original = mongo.ClientSession.prototype.abortTransaction;
    const clock = Date.now;
    const aborted = t.mock.method(mongo.ClientSession.prototype, 'abortTransaction', async function (...args) {
        const result = await original.apply(this, args);
        t.mock.method(Date, 'now', () => clock() + 6001);
        return result;
    }, { times: 1 });
    const response = await f.preview(payload);
    assert.equal(aborted.mock.callCount(), 1);
    assert.equal(response.status, 503, response.text);
    assert.equal(response.body.code, 'CHECKOUT_RETRYABLE');
    assert.equal(response.body.quote, undefined);
    await f.untouched(payload);
});
