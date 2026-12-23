'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { mongo } = require('mongoose');
const {
    createLaunchSafetyContext, makeCheckoutPayload, addCheckoutProof, Product, Order, InventoryLog
} = require('../helpers/launchSafetyHarness');
const CatalogImport = require('../../models/CatalogImport');
const CatalogOperation = require('../../models/CatalogOperation');
const InventoryMutation = require('../../models/InventoryMutation');
const Job = require('../../models/Job');
const OTP = require('../../models/OTP');
const ReturnRequest = require('../../models/ReturnRequest');
const { PUBLIC_PRODUCT_CARD_PROJECT, sanitizePublicProduct } = require('../../services/publicProductSerializer');
const { buildReturnItems, total } = require('../../services/returns/refundValue');

const stockRoute = '/api/admin/inventory/stock';
const importRoute = '/api/admin/products/bulk-import';
const ok = response => assert.equal(response.status, 200, JSON.stringify(response.body));

async function setup(t) {
    const ctx = await createLaunchSafetyContext(t);
    const shop = ctx.data.shops.shopA;
    const { product, variant } = ctx.data.products.productA;
    const scope = { shop_id: shop._id, productId: product._id, variantId: variant._id };
    const selection = { productId: String(product._id), variantId: String(variant._id) };
    const read = () => Product.findOne({ _id: product._id, shop_id: shop._id }).lean();
    const setReservation = reserved => Product.collection.updateOne({ _id: product._id, shop_id: shop._id },
        reserved === undefined ? { $unset: { 'variants.0.inventory.reservedStock': 1 } } :
            { $set: { 'variants.0.inventory.reservedStock': reserved } });
    const adjust = (quantity, fields = {}) => ctx.vendorAClient().unsafePatch(stockRoute, {
        ...selection, quantity, idempotencyKey: randomUUID(), ...fields
    });
    const buy = async (quantity = 1, guest = true) => {
        const input = makeCheckoutPayload({ product, variant, customerEmail: randomUUID() + '@launch.example.com' });
        input.items[0].quantity = quantity;
        const fields = guest ? input : {
            items: [{ ...selection, quantity }],
            shipping: { zone: input.shippingZone, address: { ...input.shippingAddress, phone: '01700000000' } },
            payment: { method: 'COD' }, consent: input.consent
        };
        const body = await addCheckoutProof({ shop, payload: { ...fields, idempotencyKey: randomUUID() } });
        const result = await (guest ? ctx.client() : ctx.customerAClient()).unsafePost(
            guest ? '/api/public/orders' : '/api/storefront/launchshopa/orders', body);
        if (result.status >= 400) {
            const proof = await OTP.findOne({ 'metadata.checkoutSessionId': body.checkoutSessionId }).lean();
            assert.ok(proof?.verifiedAt && !proof.consumedAt && !proof.usedAt, 'inventory denial rolled back the proof');
        }
        return result;
    };
    const report = async () => {
        const doc = await read();
        const [projection] = await Product.aggregate([{ $match: { _id: product._id, shop_id: shop._id } },
            { $project: PUBLIC_PRODUCT_CARD_PROJECT }]);
        const publicView = sanitizePublicProduct(doc);
        assert.equal(projection.totalStock, publicView.totalStock);
        assert.equal(publicView.variants[0].inventory, undefined);
        return projection.totalStock;
    };
    const reconcile = async (types, expected) => {
        const current = (await read()).variants[0];
        const history = await InventoryLog.find(scope).sort({ createdAt: 1, _id: 1 }).lean();
        assert.deepEqual(history.map(m => m.type), types);
        let stock = variant.stock;
        const keys = new Set();
        for (const movement of history) {
            assert.equal(movement.beforeStock, stock);
            stock += movement.change;
            assert.ok(Number.isSafeInteger(stock) && stock >= 0);
            assert.equal(movement.afterStock, stock);
            assert.ok(movement.reason && movement.idempotencyKey && !keys.has(movement.idempotencyKey));
            keys.add(movement.idempotencyKey);
            if (movement.type === 'ORDER') {
                const order = await Order.findOne({ _id: movement.referenceId, shop_id: scope.shop_id }).lean();
                assert.equal(order.items.length, 1);
                assert.equal(String(order.items[0].variantId), selection.variantId);
                assert.equal(order.items[0].quantity, -movement.change);
            }
        }
        assert.equal(stock, expected);
        assert.equal(current.stock, stock);
        assert.equal(current.inventory.stock, stock);
    };
    return { ctx, scope, selection, adjust, buy, read, report, reconcile, setReservation,
        vendor: ctx.vendorAClient(), productRoute: '/api/admin/products/' + product._id };
}

test('guest and customer checkout respect the same reserved floor as public views and manual stock', async t => {
    const f = await setup(t);
    await f.setReservation(19);
    assert.equal(await f.report(), 1);
    for (const guest of [true, false]) {
        const denied = await f.buy(2, guest);
        assert.equal(denied.status, 409);
        assert.equal(denied.body.code, 'INSUFFICIENT_STOCK');
    }
    assert.equal((await f.adjust(-2)).status, 400);
    await f.reconcile([], 20);
    assert.equal((await f.buy(1, false)).status, 201);
    assert.equal(await f.report(), 0);
    await f.reconcile(['ORDER'], 19);
    assert.equal((await f.read()).variants[0].inventory.reservedStock, 19);
});

test('missing, malformed and overcommitted reservations block sales and adjustments pending review', async t => {
    const f = await setup(t);
    for (const reserved of [undefined, null, 20.5, -1, 21]) {
        await f.setReservation(reserved);
        const before = await f.read();
        assert.equal(await f.report(), 0);
        assert.equal((await f.adjust(1)).body.code, 'INVENTORY_REVIEW_REQUIRED');
        const response = await f.buy();
        assert.equal(response.status, 409);
        assert.equal(response.body.code, 'INVENTORY_REVIEW_REQUIRED');
        assert.deepEqual(await f.read(), before);
    }
    await f.reconcile([], 20);
});

test('the last unreserved unit supports a single buyer under mixed checkout contention', async t => {
    const f = await setup(t);
    await f.setReservation(19);
    const outcomes = await Promise.all([f.buy(), f.buy(1, false), f.buy(), f.buy()]);
    assert.equal(outcomes.filter(result => result.status === 201).length, 1);
    for (const denied of outcomes.filter(result => result.status !== 201)) {
        assert.equal(denied.status, 409);
        assert.equal(denied.body.code, 'INSUFFICIENT_STOCK');
    }
    await f.reconcile(['ORDER'], 19);
    assert.equal(await f.report(), 0);
});

for (const race of ['adjustment', 'archival']) {
    test('checkout rechecks variant eligibility after a concurrent ' + race, async t => {
        const f = await setup(t);
        await f.setReservation(19);
        // Interleave another HTTP request after checkout's snapshot and before
        // its debit. MongoDB arbitrates the real write and retry.
        const write = Product.updateOne;
        let raced;
        t.mock.method(Product, 'updateOne', async function (...args) {
            if (!raced && args[1].$inc?.['variants.$.stock'] === -1) {
                raced = race === 'adjustment' ? await f.adjust(-1) : await f.vendor.unsafePatch(f.productRoute, {
                    variants: [{ _id: f.selection.variantId, status: 'archived' }]
                });
            }
            return write.apply(this, args);
        });
        const checkout = await f.buy();
        ok(raced);
        assert.equal(checkout.status, race === 'adjustment' ? 409 : 400);
        assert.equal(await f.report(), 0);
        await f.reconcile(race === 'adjustment' ? ['MANUAL'] : [], race === 'adjustment' ? 19 : 20);
    });
}

test('cancellation credits the exact soft-deleted inventory tombstone once and leaves visibility unchanged', async t => {
    const f = await setup(t);
    await f.setReservation(3);
    const placed = await f.buy(2);
    assert.equal(placed.status, 201);
    ok(await f.vendor.unsafePatch(f.productRoute, { variants: [{ _id: f.selection.variantId, status: 'archived' }] }));
    ok(await f.vendor.unsafeDelete(f.productRoute));
    const route = '/api/admin/orders/' + placed.body.orderId + '/cancel';
    const cancel = client => client.unsafePatch(route, { reason: 'Customer changed order' });
    const before = await f.read();
    assert.equal((await cancel(f.ctx.vendorBClient())).status, 404);
    assert.deepEqual(await f.read(), before);
    ok(await cancel(f.vendor));
    assert.equal((await cancel(f.vendor)).status, 409);
    const doc = await f.read();
    assert.ok(doc.isDeleted);
    assert.equal(doc.isActive, before.isActive);
    assert.equal(doc.variants[0].status, 'archived');
    assert.equal(doc.variants[0].isActive, false);
    assert.equal(doc.variants[0].inventory.reservedStock, 3);
    await f.reconcile(['ORDER', 'CANCEL'], 20);
});

test('a missing catalog variant holds cancellation without recreating a product or recording a credit', async t => {
    const f = await setup(t);
    const placed = await f.buy();
    assert.equal(placed.status, 201);
    await Product.deleteOne({ shop_id: f.scope.shop_id, _id: f.scope.productId });
    assert.equal((await f.vendor.unsafePatch('/api/admin/orders/' + placed.body.orderId + '/cancel',
        { reason: 'Customer request' })).status, 409);
    assert.equal(await f.read(), null);
    assert.equal((await Order.findById(placed.body.orderId)).status, 'Pending');
    assert.equal(await InventoryLog.countDocuments({ ...f.scope, type: 'CANCEL' }), 0);
});

test('return receipt after a bulk hide credits sellable units only, without republishing', async t => {
    const f = await setup(t);
    const placed = await f.buy(2);
    assert.equal(placed.status, 201);
    const orderId = placed.body.orderId;
    ok(await f.vendor.unsafePatch('/api/admin/orders/' + orderId + '/status', { status: 'Delivered' }));
    const order = await Order.findById(orderId).lean();
    const items = buildReturnItems(order);
    const request = await ReturnRequest.create({ shop_id: order.shop_id, order_id: orderId, customer_id: order.customer,
        status: 'Approved', reason: 'Damaged on arrival', items, refund: { amount: total(items) } });
    ok(await f.vendor.unsafePatch('/api/admin/products/bulk', { productIds: [f.selection.productId], updates: { isActive: false } }));
    assert.equal((await f.read()).isActive, false);
    const receive = () => f.vendor.unsafePatch('/api/admin/returns/' + request._id + '/status',
        { status: 'Received', receiptItems: [{ ...f.selection, restockQuantity: 1, dispositionNote: 'One damaged item' }] });
    ok(await receive());
    assert.equal((await receive()).status, 400);
    const doc = await f.read();
    assert.equal(doc.status, 'Published');
    assert.equal(doc.isActive, false);
    assert.equal((await ReturnRequest.findById(request._id)).items[0].restockQuantity, 1);
    await f.reconcile(['ORDER', 'RETURN'], 19);
});

test('manual adjustments bind actor, reason, exact inventory and one durable job to each crossing', async t => {
    const f = await setup(t);
    const request = { idempotencyKey: randomUUID(), reason: 'counted' };
    assert.equal((await f.adjust(-18, { idempotencyKey: '' })).status, 400);
    assert.equal((await f.adjust(-18, { idempotencyKey: 'cancel:reserved' })).status, 400);
    assert.equal((await f.ctx.vendorBClient().unsafePatch(stockRoute, { ...f.selection, ...request, quantity: -18 })).status, 404);
    assert.equal((await f.adjust(-18, { variantId: String(f.ctx.data.products.productB.variant._id) })).status, 404);
    const results = await Promise.all([f.adjust(-18, request), f.adjust(-18, request)]);
    results.forEach(ok);
    assert.equal(results.filter(r => r.body.idempotent).length, 1);
    assert.equal((await f.adjust(-18, { ...request, reason: 'different' })).status, 409);
    ok(await f.adjust(18));
    ok(await f.adjust(-18));
    await f.reconcile(['MANUAL', 'RESTOCK', 'MANUAL'], 2);
    const jobs = await Job.find({ shop_id: f.scope.shop_id, name: 'inventory.low_stock_alert' }).select('+payload').lean();
    assert.equal(jobs.length, 2);
    const ids = (await InventoryLog.find({ ...f.scope, change: -18 })).map(row => String(row._id));
    assert.deepEqual(jobs.map(job => job.payload.referenceId).sort(), ids.sort());
});

test('overview counts a manual restock once and excludes openings and purchase receipts', async t => {
    const f = await setup(t);
    const { openingMovements } = require('../../services/inventoryQuantity');
    const product = await f.read();
    const userId = f.ctx.data.identities.vendorA.account._id;
    const [opening] = openingMovements({ product, userId });
    await InventoryLog.create([
        opening,
        { ...f.scope, type: 'RESTOCK', change: 4, referenceId: new mongo.ObjectId(), note: 'Purchase Order received' }
    ]);
    const request = { idempotencyKey: randomUUID() };
    ok(await f.adjust(10, request));
    ok(await f.adjust(10, request));
    const overview = await f.vendor.get('/api/admin/dashboard-overview');
    ok(overview);
    const { adjustments, recentMovements } = overview.body.data;
    assert.deepEqual(adjustments.map(row => [row.productId, row.totalAdjustment]), [[f.selection.productId, 10]]);
    assert.deepEqual(recentMovements.map(row => row.title).sort(), ['Manual restock', 'Opening stock', 'Product stock added']);
    assert.ok(recentMovements.every(row => !row.orderShortId && !row.user && !row.idempotencyKey));
});

test('lost manual commit acknowledgment replays the movement once and alert failure aborts the crossing', async t => {
    const f = await setup(t);
    const request = { idempotencyKey: randomUUID() };
    const insert = Job.create;
    let rejected = false;
    t.mock.method(Job, 'create', async function (...args) {
        if (args[0][0]?.name === 'inventory.low_stock_alert') {
            rejected = true;
            throw Error('Synthetic queue failure');
        }
        return insert.apply(this, args);
    }, { times: 1 });
    assert.equal((await f.adjust(-18, request)).status, 500);
    assert.ok(rejected);
    await f.reconcile([], 20);
    assert.equal(await InventoryMutation.countDocuments({ shop_id: f.scope.shop_id }), 0);
    const commit = mongo.ClientSession.prototype.commitTransaction;
    let injected = false;
    t.mock.method(mongo.ClientSession.prototype, 'commitTransaction', async function (...args) {
        await commit.apply(this, args);
        injected = true;
        const error = new mongo.MongoNetworkError('Synthetic lost acknowledgment');
        error.addErrorLabel('UnknownTransactionCommitResult');
        throw error;
    }, { times: 1 });
    const response = await f.adjust(-18, request);
    assert.ok(injected);
    assert.ok([200, 500].includes(response.status));
    assert.equal((await f.adjust(-18, request)).body.idempotent, true);
    await f.reconcile(['MANUAL'], 2);
    assert.equal(await Job.countDocuments({ shop_id: f.scope.shop_id, name: 'inventory.low_stock_alert' }), 1);
});

test('CSV validation rejects unsupported edits and malformed balances identically during preview and commit', async t => {
    const f = await setup(t);
    const before = await f.read();
    for (const fields of [{ stock: '0' }, { totalStock: '999' }, { description: 'hidden edit' }, { sku: 'NEW' }]) {
        const body = { operationId: randomUUID(), mode: 'update', products: [{ id: f.selection.productId, ...fields }] };
        const preview = await f.vendor.unsafePost(importRoute, { ...body, dryRun: true });
        const result = await f.vendor.unsafePost(importRoute, body);
        assert.equal(preview.status, 400);
        assert.equal(result.status, 400);
        assert.deepEqual(preview.body.errors, result.body.errors);
        assert.match(result.body.errors[0].error, new RegExp(Object.keys(fields)[0]));
    }
    assert.deepEqual(await f.read(), before);
    assert.equal(await CatalogImport.countDocuments({ shop_id: f.scope.shop_id }), 0);
});

test('CSV opening movements roll back with their products and concurrent identical imports have one effect', async t => {
    const f = await setup(t);
    const operationId = randomUUID();
    const body = { operationId, mode: 'create', products: [
        { title: 'CSV A', stock: '7', sku: 'INCOMING-7', sellingPrice: '19' },
        { title: 'CSV B', totalStock: '4', sellingPrice: '20' }
    ] };
    const scope = { shop_id: f.scope.shop_id };
    const created = () => Product.find({ ...scope, title: { $in: ['CSV A', 'CSV B'] } }).sort({ title: 1 }).lean();
    const submit = () => f.ctx.vendorAClient().unsafePost(importRoute, body);
    ok(await f.vendor.unsafePost(importRoute, { ...body, dryRun: true }));
    const original = InventoryLog.insertMany;
    let injected = false;
    t.mock.method(InventoryLog, 'insertMany', async function (...args) {
        await original.apply(this, args);
        injected = true;
        throw Error('Synthetic insert failure');
    }, { times: 1 });
    assert.equal((await submit()).status, 400);
    assert.ok(injected);
    assert.deepEqual(await created(), []);
    assert.equal(await InventoryLog.countDocuments(scope), 0);
    assert.equal(await CatalogImport.countDocuments({ ...scope, operationId }), 0);
    const responses = await Promise.all([submit(), submit()]);
    responses.forEach(ok);
    assert.equal(responses.filter(r => r.body.replayed).length, 1);
    const products = await created();
    assert.equal(products.length, 2);
    assert.equal(await InventoryLog.countDocuments(scope), 2);
    assert.equal(await CatalogImport.countDocuments({ ...scope, operationId }), 1);
    for (const [index, row] of products.entries()) {
        const [variant] = row.variants;
        assert.equal(variant.stock, [7, 4][index]);
        assert.equal(variant.inventory.stock, variant.stock);
        const log = await InventoryLog.findOne({ ...scope, productId: row._id, variantId: variant._id }).lean();
        assert.equal(log.afterStock, variant.stock);
        assert.equal(log.beforeStock, 0);
        assert.equal(log.change, variant.stock);
        assert.equal(log.reason, 'csv_opening');
        assert.equal(String(log.user), String(f.ctx.data.identities.vendorA.user._id));
    }
});

test('stocked variant openings require permission and even same-version undo cannot overwrite a reservation', async t => {
    const f = await setup(t);
    const add = { variants: [{ attributes: [{ name: 'size', value: 'new' }], stock: 3 }] };
    assert.equal((await f.ctx.staffAClient().unsafePatch(f.productRoute, add)).status, 403);
    ok(await f.vendor.unsafePatch(f.productRoute, add));
    await f.setReservation(3);
    assert.equal((await f.vendor.unsafePatch(f.productRoute, { removeVariants: [f.selection.variantId] })).status, 400);
    ok(await f.vendor.unsafePatch('/api/admin/products/bulk', { productIds: [f.selection.productId], updates: { category: 'Undo test' } }));
    const operation = await CatalogOperation.findOne({ shop_id: f.scope.shop_id }).lean();
    await f.setReservation(4); // raw fixture simulates an older writer that did not touch updatedAt
    const before = await f.read();
    assert.equal((await f.vendor.unsafePost('/api/admin/catalog/activity/' + operation._id + '/undo', {})).status, 409);
    assert.deepEqual(await f.read(), before);
    await f.reconcile([], 20);
    const [log] = await InventoryLog.find({ shop_id: f.scope.shop_id });
    assert.equal(log.reason, 'variant_opening');
    assert.equal(log.change, 3);
});
