'use strict';

// Opt in via scripts/runIsolatedMongo.cjs --capacity. All test records,
// HTTP traffic and telemetry are confined to the owned loopback fixture.
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID, randomBytes } = require('node:crypto');
const path = require('node:path');
const os = require('node:os');
const test = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const sharp = require('sharp');
const mongoose = require('mongoose');
const { verifyActiveFixture } = require('../helpers/ownedMongo.cjs');
const { baseEnvironment } = require('../../scripts/runIsolatedMongo.cjs');
const { InventoryLog, Order, Product, Promotion, addCheckoutProof, createLaunchSafetyContext,
    makeCheckoutPayload, DEFAULT_PASSWORD } = require('../helpers/launchSafetyHarness');
const { completeCheckoutFences } = require('../../migrations/checkoutFenceCoverage');
const { accepted } = require('../../services/finance/accepted');
const Attempt = require('../../models/CheckoutAttempt');
const Subscription = require('../../models/Subscription');
const ConsentLog = require('../../models/ConsentLog');
const Guard = require('../../models/PlanCheckoutFence');
const Job = require('../../models/Job');
const OTP = require('../../models/OTP');
const Asset = require('../../models/PrivateAsset');
const { seed, product, price, reserved, initial, occupancy } = require('./capacity-data.cjs');
const { round, mib, dist, database, meter } = require('./capacity-metrics.cjs');

const maximum = [100, 16, ...Array(48).fill(8)];
const ordinary = [1, 2, 1];
let phoneSequence = 0;
const info = (label, value) => console.log('CAPACITY ' + label + ' ' + JSON.stringify(value));
const asId = row => String(row._id);
const by = (rows, get) => new Map(rows.map(row => [get(row), row]));
const key = row => row.shop_id + '/' + row.orderId;

async function loadProcess(t, ctx) {
    const child = fork(path.join(__dirname, 'capacity-load.cjs'), [], {
        env: { ...baseEnvironment(process.env, process.env.TEMP), NODE_ENV: 'test', SFA_TEST_OWNER: process.env.SFA_TEST_OWNER },
        windowsHide: true, execArgv: ['--require', path.resolve(__dirname, '../helpers/isolatedAcceptance.cjs')]
    });
    t.after(() => {
        if (child.connected) child.disconnect();
        if (child.exitCode === null && child.signalCode === null) child.kill();
    });
    async function request(command, data) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 60000);
        const cancel = () => controller.abort();
        child.once('exit', cancel);
        try {
            const pending = once(child, 'message', { signal: controller.signal });
            child.send({ command, ...data });
            const [message] = await pending;
            assert.ok(!message.failure, message.failure);
            return message.result;
        } finally {
            clearTimeout(timer);
            child.off('exit', cancel);
        }
    }
    await request('start', { url: ctx.baseUrl });
    return request;
}

async function prepare({ shop, quantities = [1], line = 0, code }) {
    const first = product(shop, line);
    const phone = '0' + (1711000000 + ++phoneSequence);
    const sample = makeCheckoutPayload({ ...first, promotionCode: code });
    const items = quantities.map((quantity, i) => {
        assert.ok(line + i < shop.lines);
        const item = product(shop, line + i);
        return { quantity, productId: item.product._id, variantId: item.variant._id };
    });
    const payload = await addCheckoutProof({ shop, payload: {
        ...sample, items, subdomain: shop.subdomain, customer: { ...sample.customer, phone },
        shippingAddress: { ...sample.shippingAddress, phone }, idempotencyKey: randomUUID()
    } });
    // Generated shops are outside the two reference shops that auto-quote.
    assert.ok(!payload.checkoutQuote);
    const gross = quantities.reduce((sum, n, i) => sum + n * price(line + i) * 100, 0);
    return { shop, payload, total: gross - (code ? gross / 10 : 0) + 8000, line };
}

// Reconcile by tenant and immutable operation across every wave. Failed
// operations must have no orders or consumed proofs, even on another tenant.
async function reconcile(state, requests) {
    const ids = requests.map(r => r.payload.idempotencyKey);
    const orders = await Order.find({ checkoutIdempotencyKey: { $in: ids } }).lean();
    const winners = requests.filter(r => r.result.status === 201);
    assert.equal(orders.length, winners.length);
    const mapped = by(orders, o => o.checkoutIdempotencyKey);
    assert.equal(mapped.size, orders.length);
    const oid = { $in: orders.map(o => o._id) };
    const [logs, jobs, attempts, consents, proofs] = await Promise.all([
        InventoryLog.find({ referenceId: oid, type: 'ORDER' }).lean(),
        Job.find({ name: { $in: ['order.placed_receipt', 'shop.new_order'] }, 'payload.orderId': oid })
            .select('+payload').lean(),
        Attempt.find({ orderId: oid, state: 'confirmed' }).lean(),
        ConsentLog.find({ order_id: oid, type: 'checkout_policy' }).lean(),
        OTP.find({ 'metadata.checkoutSessionId': { $in: requests.map(r => r.payload.checkoutSessionId) } }).lean()
    ]);
    assert.equal(logs.length, winners.reduce((n,r) => n + r.payload.items.length, 0));
    assert.equal(attempts.length, winners.length);
    assert.equal(consents.length, winners.length);
    assert.equal(jobs.length, 2 * winners.length);
    assert.equal(proofs.length, requests.length);
    const movement = by(logs, row => row.shop_id + '/' + row.referenceId + '/' + row.productId);
    const receipt = by(attempts, key);
    const notices = by(jobs, row => row.shop_id + '/' + row.payload.orderId + '/' + row.name);
    const consent = by(consents, row => row.shop_id + '/' + row.order_id);
    const otp = by(proofs, row => row.metadata.checkoutSessionId);
    const touched = new Set();
    for (const { shop, payload, total, result, line } of requests) {
        const order = mapped.get(payload.idempotencyKey), proof = otp.get(payload.checkoutSessionId);
        assert.equal(String(proof.metadata.shopId), asId(shop));
        assert.equal(result.total, total);
        for (const item of payload.items) {
            const id = String(item.productId);
            if (!state.stock.has(id)) state.stock.set(id, { shop: asId(shop), available: initial });
            touched.add(id);
        }
        if (result.status !== 201) {
            assert.ok(!order && !proof.consumedAt && !proof.usedAt);
            continue;
        }
        assert.ok(proof.consumedAt && proof.usedAt);
        assert.equal(asId(order), result.id);
        assert.equal(String(order.shop_id), asId(shop));
        assert.equal(accepted(order).totalPaisa, total);
        assert.equal(order.payment.codLiabilityPaisa, total);
        const prefix = shop._id + '/' + order._id;
        const record = receipt.get(prefix);
        assert.equal(String(record.receipt.orderId), result.id);
        assert.equal(record.receipt.total, total / 100);
        assert.ok(consent.has(prefix));
        for (const name of ['order.placed_receipt','shop.new_order']) assert.ok(notices.has(prefix + '/' + name));
        assert.equal(order.items.length, payload.items.length);
        for (const [i, item] of payload.items.entries()) {
            const id = String(item.productId);
            assert.equal(String(order.items[i].productId), id);
            assert.equal(String(order.items[i].variantId), String(item.variantId));
            assert.equal(order.items[i].price, price(line + i));
            assert.equal(order.items[i].quantity, item.quantity);
            assert.equal(movement.get(prefix + '/' + id).change, -item.quantity);
            state.stock.get(id).available -= item.quantity;
        }
        if (payload.promotionCode) {
            const k = shop._id + '/' + payload.promotionCode;
            state.coupons.set(k, (state.coupons.get(k) || 0) + 1);
        }
        state.total += total;
        state.purchases++;
        state.lines += order.items.length;
    }
    const stock = await Product.find({ _id: { $in: [...touched] } }).select('shop_id variants').lean();
    assert.equal(stock.length, touched.size);
    for (const row of stock) {
        const variant = row.variants[0], balance = state.stock.get(asId(row));
        assert.equal(String(row.shop_id), balance.shop);
        assert.equal(variant.stock, balance.available);
        assert.equal(variant.inventory.stock, variant.stock);
        assert.equal(variant.inventory.reservedStock, reserved);
        assert.ok(variant.stock >= reserved);
    }
    const used = await Promotion.find({ usageCount: { $gt: 0 } }).select('shop_id code usageCount').lean();
    assert.equal(used.length, state.coupons.size);
    for (const p of used) assert.equal(p.usageCount, state.coupons.get(p.shop_id + '/' + p.code));
    assert.ok(await completeCheckoutFences(state.db));
}

async function phase(state, label, width, n, choose, { beforeSubmit, concurrent, latency = 0, discard = false,
    denied = [], other, extra = {} } = {}) {
    const { monitor, send, shops, db } = state;
    const earlier = await database(db), requests = [];
    const active = new Set();
    let collisions = 0, peers = 0;
    const scheduled = occupancy(shops, () => 0);
    monitor.start();
    for (let at = 0; at < n; at += width) {
        assert.ok(mib(os.freemem()) >= 768 && mib(process.memoryUsage().rss) < 1024,
            'Stop the local workload on memory pressure.');
        const wave = Array.from({ length: Math.min(width, n - at) }, (_, j) => choose(at + j, j));
        for (const [i, { shop }] of wave.entries()) {
            active.add(asId(shop));
            scheduled[shop.tier].counts[Guard.slotFor(shop._id)]++;
            for (const prior of wave.slice(0,i)) {
                if (prior.shop === shop || shop.tier !== prior.shop.tier) continue;
                peers++;
                if (Guard.slotFor(prior.shop._id) === Guard.slotFor(shop._id)) collisions++;
            }
        }
        monitor.setPhase('proof');
        const work = await Promise.all(wave.map(prepare));
        monitor.setPhase('quote');
        await send('quote', { payloads: work.map(w => w.payload), latency });
        monitor.setPhase('adjacent');
        if (beforeSubmit) await beforeSubmit(at);
        monitor.setPhase('submit');
        const [results] = await Promise.all([
            send('submit', { latency, discard: discard && !at, other }),
            concurrent?.(at)
        ]);
        await Promise.all(state.followups.splice(0));
        assert.equal(results.length, work.length);
        for (const [i, result] of results.entries()) {
            if (![201, 400, 403, 409].includes(result.status) ||
                (result.status !== 201 && !denied.includes(result.code))) {
                info('STOP', { label, progress: requests.length, code: result.code, status: result.status });
                assert.fail('Unexpected status in ' + label + '. Stop before raising load.');
            }
            requests.push({ ...work[i], result });
        }
    }
    const stats = await monitor.stop();
    const after = await database(db);
    const results = requests.map(r => r.result);
    const success = results.filter(r => r.status === 201);
    const errors = results.filter(r => r.status !== 201).map(r => r.code);
    assert.deepEqual(errors.sort(), denied.slice().sort(), 'Controlled rejections must match exactly in ' + label);
    const count = success.length;
    const queue = await Job.findOne({ status: 'queued' }).select('runAt').sort('runAt').lean();
    const queueAgeMs = Date.now() - queue.runAt.getTime();
    await reconcile(state, requests);
    const load = {};
    for (const [tier, { counts }] of Object.entries(scheduled)) {
        if (counts.some(Boolean)) load[tier] = {
            occupied: counts.filter(Boolean).length, max: Math.max(...counts),
            maxTrafficPct: round(Math.max(...counts) * 100 / n), counts
        };
    }
    const report = {
        label, registered: shops.length + 2, active: active.size, width, n, count, errors, latency, ...extra,
        one: requests.filter(r => r.payload.items.length === 1).length,
        max: requests.filter(r => r.payload.items.length === 50).length,
        coupons: requests.filter(r => r.payload.promotionCode).length,
        purchasesPerSecond: round(count * 1000 / stats.elapsedMs), peers, collisions, load,
        quoteMs: dist(results.map(r => r.quoteMs)),
        submitMs: dist(results.flatMap(r => r.calls)),
        endToEndMs: dist(success.map(r => r.endToEnd)),
        httpRetries: results.reduce((sum,r) => sum + r.calls.length - 1, 0),
        retryExhaustions: results.filter(r => r.exhausted).length, unknown: results.filter(r => r.status === 202).length,
        recoveredMs: dist(results.map(r => r.recoveredMs).filter(Number.isFinite)),
        submitCommandsPerCompleted: count ? round(stats.commands.submit / count) : null,
        queueAgeMs, earlier, after, ...stats
    };
    info('PHASE', report);
    return report;
}

function stopReason(row) {
    if (row.minFreeMiB < 1200 || row.rssPeakMiB > 768) return 'memory';
    if (row.eventLoopMs.p99 > 250) return 'eventLoop';
    if (row.poolWaitMs.p99 > 500 || row.maxInUse >= 80) return 'connections';
    if (row.submitMs.p95 > 1500) return 'latency';
    if (row.retryExhaustions) return 'retries';
    if (row.hostBusyPct >= 95) return 'hostCpu';
    return null;
}

async function concurrentEvidence(ctx) {
    const bytes = await sharp(randomBytes(384 * 384 * 3), { raw: { width: 384, height: 384, channels: 3 } }).png().toBuffer();
    const vendor = ctx.vendorAClient();
    return async report => {
        const form = new FormData();
        form.append('subject', 'Qualification attachment');
        form.append('description', 'Local synthetic evidence for isolation verification.');
        form.append('attachments', new Blob([bytes], { type: 'image/png' }), 'test.png');
        const began = performance.now();
        const response = await vendor.unsafePost('/api/admin/support/tickets', form);
        report.uploadMs = round(performance.now() - began);
        report.uploadBytes = bytes.length;
        assert.equal(response.status, 201);
        const ticket = response.body.data;
        const asset = await Asset.findOne({ resourceId: ticket._id, shop_id: ctx.data.shops.shopA._id }).select('+sealed');
        assert.equal(asset.state, 'committed');
        assert.ok(asset.sealed && !asset.sealed.equals(bytes));
        const deny = await ctx.vendorBClient().get('/api/admin/support/tickets/' + ticket.ticketNumber);
        assert.equal(deny.status, 404);
    };
}

async function probes(t, state) {
    const { ctx, shops } = state;
    const pro = shops.filter(shop => shop.tier === 'pro');
    await phase(state, 'first-use', 2, 2, i => ({ shop: pro[i] }));
    const upload = await concurrentEvidence(ctx);
    const extra = {};
    await phase(state, 'upload-and-lost-response', 2, 2, i => ({ shop: pro[i], quantities: ordinary }),
        { concurrent: () => upload(extra), extra, discard: true });
    const update = Product.bulkWrite;
    const delayedProducts = new Set();
    const slow = t.mock.method(Product, 'bulkWrite', async function (...args) {
        if (args[1]?.session && args[0]?.[0]?.updateOne?.update?.$inc?.['variants.$.stock']) {
            assert.equal(args[0].length, ordinary.length);
            delayedProducts.add(String(args[0][0].updateOne.filter._id));
            // Keep the former injected delay of 40 ms per line.
            await delay(40 * args[0].length);
        }
        return update.apply(this, args);
    });
    try {
        await phase(state, 'delayed-client-and-stock-write', 2, 4, i => ({ shop: pro[i], quantities: ordinary }),
            { latency: 25, extra: { injectedStockDelayMs: 40 } });
        assert.equal(delayedProducts.size, 4, 'Every ordinary purchase must exercise the injected delay.');
    } finally { slow.mock.restore(); }
    const first = pro[0];
    await phase(state, 'foreign-tenant', 2, 2, i => ({ shop: pro[i], quantities: ordinary }),
        { denied: ['INVALID_OTP'], other: pro[1].subdomain });
    // Reserve all but one unit. One simultaneous buyer must be refused
    // without consuming the other buyer's inventory, proof or payment terms.
    const last = product(first, 60).product._id;
    const set = await Product.updateOne({ shop_id: first._id, _id: last }, { $set: {
        'variants.0.stock': reserved + 1, 'variants.0.inventory.stock': reserved + 1
    } });
    assert.equal(set.modifiedCount, 1);
    state.stock.set(String(last), { shop: asId(first), available: reserved + 1 });
    await phase(state, 'reservation-floor', 2, 2, () => ({ shop: first, line: 60 }),
        { denied: ['INSUFFICIENT_STOCK'] });
    assert.equal(state.stock.get(String(last)).available, reserved);
    await Promotion.create({ shop_id: first._id, name: 'Limit', code: 'LAST',
        type: 'PERCENTAGE', value: 10, usageLimit: 1, isActive: true });
    await phase(state, 'coupon-limit', 2, 2, i => ({ shop: first, code: 'LAST', line: i }),
        { denied: ['INVALID_PROMOTION'] });
    await phase(state, 'subscription-expired', 2, 2, i => ({ shop: i ? first : pro.at(-1) }), {
        beforeSubmit: async () => {
            const changed = await Subscription.updateOne({ shopId: pro.at(-1)._id },
                { $set: { currentPeriodEnd: new Date(Date.now() - 60000) } });
            assert.equal(changed.modifiedCount, 1);
        }, denied: ['SUBSCRIPTION_INACTIVE']
    });
    await Subscription.updateOne({ shopId: pro.at(-1)._id },
        { $set: { currentPeriodEnd: new Date(Date.now() + 86400000) } });
    await phase(state, 'competing-stock-maximum', 2, 8, () => ({ shop: first, quantities: maximum }));
    const admin = ctx.superAdminClient();
    assert.equal((await admin.unsafePost('/api/auth/step-up', { password: DEFAULT_PASSWORD })).status, 200);
    const write = Guard.updateOne;
    const cost = {};
    const hook = t.mock.method(Guard, 'updateOne', async function (...args) {
        if (!cost.editMs) {
            const then = performance.now();
            const response = await admin.unsafePost('/api/super-admin/plans', {
                slug: 'pro', expectedVersion: 0, monthlyPrice: 1234
            });
            cost.editMs = round(performance.now() - then);
            cost.editStatus = response.status;
        }
        return write.apply(this, args);
    });
    try {
        await phase(state, 'edit-at-guard', 1, 1, () => ({ shop: first }), { denied: ['QUOTE_CHANGED'], extra: cost });
        assert.equal(cost.editStatus, 200);
        assert.equal(await Guard.countDocuments({ planId: ctx.data.plans.pro._id, revision: 2 }), 64);
    } finally { hook.mock.restore(); }
}

test('CO-39 isolated merchant mix, concentrated traffic and coordinated purchase recovery', { timeout: 900000 }, async t => {
    const { MongoClient } = mongoose.mongo;
    const connect = MongoClient.prototype.connect;
    const hook = t.mock.method(MongoClient.prototype, 'connect', function (...args) {
        this.monitorCommands = true;
        return connect.apply(this, args);
    });
    const followups = [];
    const alerts = require('../../services/inventoryLowStockAlertService');
    const run = alerts.enqueueLowStockAlertsForLogs;
    t.mock.method(alerts, 'enqueueLowStockAlertsForLogs', (...args) => {
        const pending = run(...args);
        followups.push(pending);
        return pending;
    });
    const ctx = await createLaunchSafetyContext(t);
    hook.mock.restore();
    const db = await verifyActiveFixture();
    const client = mongoose.connection.getClient();
    assert.ok(client.monitorCommands);
    const send = await loadProcess(t, ctx);
    info('HOST', { cpu: os.cpus()[0].model, logical: os.cpus().length, ramMiB: mib(os.totalmem()),
        node: process.version, driver: require('mongodb/package.json').version,
        mongo: (await db.admin().command({ buildInfo: 1 })).version, maxPool: client.options.maxPoolSize });
    const shops = [];
    const state = { ctx, db, monitor: meter(client), send, shops, followups, total: 0, purchases: 0,
        coupons: new Map(), stock: new Map(), lines: 0 };
    let ceiling = 2, frozen = null;
    for (const [size, next] of [[100, 2], [500, 5], [1000, 10], [2000, 25]]) {
        const inventory = await seed(ctx, db, shops, size);
        info('INVENTORY', inventory);
        if (size === 100) await probes(t, state);
        const pro = shops.filter(s => s.tier === 'pro').slice(1);
        if (size === 500) {
            const pairs = shops.filter(s => s.tier === 'starter');
            const left = pairs.find((s,i) => pairs.some((r,j) => i !== j && Guard.slotFor(r._id) === Guard.slotFor(s._id)));
            const match = pairs.find(s => s !== left && Guard.slotFor(s._id) === Guard.slotFor(left._id));
            const other = pairs.find(s => Guard.slotFor(s._id) !== Guard.slotFor(left._id));
            assert.ok(match && other);
            for (const [label, right] of [['different-slot', other], ['same-slot', match], ['hot-product', left]]) {
                await phase(state, label, 2, 30, (_, i) => ({ shop: i ? left : right, line: 5 }));
            }
        }
        if (!frozen) ceiling = next;
        const choose = i => {
            const max = i % 40 === 0;
            const shop = max ? pro[Math.floor(i / 40) % pro.length] : shops[(i * 37 + 11) % shops.length];
            return { shop, quantities: max ? maximum : i % 3 === 0 ? ordinary : [1],
                code: shop.tier !== 'beginner' && i % 4 === 1 ? 'LOCAL' : undefined };
        };
        // Leave enough public requests for both higher widths only if this
        // host has actually cleared the preceding stages.
        const samples = frozen || size <= 500 ? 100 : 50;
        const stats = await phase(state, 'mix-' + size, ceiling, samples, choose);
        if (!frozen && stopReason(stats)) {
            frozen = stopReason(stats);
            info('CEILING', { size, width: ceiling, frozen });
            ceiling = 2;
        }
    }
    // Respect the same public request quota as the application fixture.
    // Higher widths get separate short probes, never a hidden limiter bypass.
    for (const width of [50, 100]) {
        if (frozen || phoneSequence + width + 10 > 590) break;
        const row = await phase(state, 'ramp-' + width, width, width, i => ({ shop: shops[1000 + i] }));
        frozen = stopReason(row);
        if (frozen) info('CEILING', { size: 2000, width, frozen });
    }
    assert.equal(await Attempt.countDocuments({ state: 'pending' }), 0);
    assert.equal(await Order.countDocuments({ checkoutIdempotencyKey: { $gt: '' } }), state.purchases);
    assert.equal(await InventoryLog.countDocuments({ type: 'ORDER' }), state.lines);
    assert.equal(await Attempt.countDocuments({ state: 'confirmed' }), state.purchases);
    await verifyActiveFixture();
    info('TOTAL', { requests: phoneSequence, accepted: state.purchases, codPaisa: state.total,
        lines: state.lines, touchedProducts: state.stock.size, couponUses: [...state.coupons.values()].reduce((a,b) => a+b,0),
        heldUnknown: 0, checked: true, frozen });
});
