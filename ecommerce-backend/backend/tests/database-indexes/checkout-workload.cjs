'use strict';

// Run only via node scripts/runIsolatedMongo.cjs --workload. This is deliberately
// separate from fast integration checks. Never print command bodies or proofs.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const os = require('node:os');
const test = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const mongoose = require('mongoose');
const { verifyActiveFixture } = require('../helpers/ownedMongo.cjs');
const {
    InventoryLog, Order, Product, Promotion, addCheckoutProof, createLaunchSafetyContext,
    createProduct, makeCheckoutPayload
} = require('../helpers/launchSafetyHarness');
const CheckoutAttempt = require('../../models/CheckoutAttempt');
const ConsentLog = require('../../models/ConsentLog');
const Job = require('../../models/Job');
const OTP = require('../../models/OTP');
const ScheduledSale = require('../../models/ScheduledSale');
const Collection = require('../../models/Collection');
const lineCollections = [Product, ScheduledSale, Collection].map(model => model.collection.name);

const round = n => Math.round(n * 1000) / 1000;
const mib = bytes => round(bytes / 2 ** 20);
function distribution(samples) {
    assert.ok(samples.length > 0, 'Expected observations from the MongoDB driver or HTTP client.');
    const sorted = [...samples].sort((a, b) => a - b);
    const pct = n => round(sorted[Math.ceil(sorted.length * n / 100) - 1]);
    return { count: sorted.length, p50: pct(50), p95: pct(95), p99: pct(99), max: pct(100) };
}

// Monitor the application's actual MongoClient. Count a batched insert as one
// driver command and include aborts and failed commands. Responses are never
// retained. A second command on the same transaction session is a test failure.
function observe(client) {
    let active, quoteCommands = 0, inUse = 0, checkingOut = 0;
    const inflight = new Map();
    const busySessions = new Set();
    const transactions = new Map();

    client.on('connectionCheckOutStarted', () => {
        checkingOut++;
        if (active) active.peakCheckouts = Math.max(active.peakCheckouts, checkingOut);
    });
    client.on('connectionCheckedOut', e => {
        checkingOut--;
        inUse++;
        if (active) {
            active.peakInUse = Math.max(active.peakInUse, inUse);
            active.wait.push(e.durationMS);
        }
    });
    client.on('connectionCheckOutFailed', () => {
        checkingOut--;
        if (active) active.checkoutFailures++;
    });
    client.on('connectionCheckedIn', () => { inUse--; });

    client.on('commandStarted', e => {
        if (!active) { quoteCommands++; return; }
        active.commands++;
        const { command, commandName } = e;
        if (command.autocommit !== false) return;
        active.transactionCommands++;
        if (Number(command.maxTimeMS) > 0) active.withMaxTime++;
        if (lineCollections.includes(command[commandName])) {
            active.lineCommands++;
            if (Number(command.maxTimeMS) > 0) {
                active.lineBounded++;
                active.longestLineLimit = Math.max(active.longestLineLimit, Number(command.maxTimeMS));
            }
        }
        if (commandName === 'commitTransaction' && Number(command.maxTimeMS) > 0) {
            active.commitBounded++;
            active.longestCommitLimit = Math.max(active.longestCommitLimit, Number(command.maxTimeMS));
        }
        const sid = command.lsid.id.toString('hex');
        const key = sid + '/' + command.txnNumber;
        if (busySessions.has(sid)) active.overlaps++;
        busySessions.add(sid);
        if (command.startTransaction) {
            active.starts++;
            transactions.set(key, performance.now());
            active.peakTransactions = Math.max(active.peakTransactions, transactions.size);
        }
        const collection = command[commandName];
        if (commandName === 'update' || commandName === 'findAndModify') {
            if (collection === 'vendorplans') active.planWrites++;
            if (collection === 'plancheckoutfences') active.fenceWrites++;
        }
        inflight.set(e.requestId, { sid, key, commandName, collection });
    });
    function end(e) {
        const op = inflight.get(e.requestId);
        if (!op) return;
        inflight.delete(e.requestId);
        busySessions.delete(op.sid);
        if (e.failure?.code === 112 || e.reply?.writeErrors?.some(err => err.code === 112)) {
            active.writeConflicts++;
            const target = typeof op.collection === 'string' ? op.collection : op.commandName;
            active.conflictsByCollection[target] = (active.conflictsByCollection[target] || 0) + 1;
        }
        if (['commitTransaction', 'abortTransaction'].includes(op.commandName)) {
            const elapsed = performance.now() - transactions.get(op.key);
            if (op.commandName === 'commitTransaction') {
                if (e.failure) active.failedCommits++;
                else {
                    active.committed.push(elapsed);
                    active.wireCommit.push(e.duration);
                }
            } else {
                active.aborted.push(elapsed);
            }
            transactions.delete(op.key);
        }
    }
    client.on('commandSucceeded', end);
    client.on('commandFailed', end);

    function checkIdle() {
        assert.equal(inUse, 0);
        assert.equal(checkingOut, 0);
        assert.equal(inflight.size, 0);
        assert.equal(transactions.size, 0);
        assert.equal(busySessions.size, 0);
    }
    return {
        observeQuote(timings, counts) {
            const initial = quoteCommands;
            const start = performance.now();
            return () => {
                timings.push(performance.now() - start);
                counts.push(quoteCommands - initial);
            };
        },
        start(stats) {
            checkIdle();
            active = stats;
        },
        async stop() {
            // HTTP responses may arrive before unrelated pool check-in callbacks.
            // Allow bounded drain, keeping observation active and all idle assertions.
            for (let i = 0; i < 40 && (inUse || checkingOut); ++i) await delay(5);
            checkIdle();
            active = null;
        }
    };
}

const initialStock = 100000;
const single = [1];
const maximum = [100, 16, ...Array(48).fill(8)];
let contact = 0;
async function prepare({ ctx, shop, catalog, quantities, promo, guest, observeQuote }) {
    const client = guest ? ctx.client() : ctx.customerAClient();
    const phone = String(1700000000 + ++contact).padStart(11, '0');
    const sample = makeCheckoutPayload(catalog[0]);
    const address = { ...sample.shippingAddress, phone };
    const form = guest ? {
        ...sample, subdomain: shop.subdomain, customer: { ...sample.customer, phone }, shippingAddress: address
    } : {
        shipping: { zone: sample.shippingZone, address },
        payment: { method: 'COD' }, consent: sample.consent
    };
    const items = quantities.map((quantity, i) => ({
        productId: catalog[i].product._id, variantId: catalog[i].variant._id, quantity
    }));
    const key = randomUUID();
    const payload = await addCheckoutProof({ shop, observeQuote, payload: {
        ...form, items, idempotencyKey: key, ...(promo ? { promotionCode: 'SAVEA' } : {})
    } });
    const route = guest ? '/api/public/orders' : '/api/storefront/launchshopa/orders';
    const csrf = await client.get('/api/auth/csrf-token');
    assert.equal(csrf.status, 200);
    const { csrfToken } = csrf.body;
    assert.ok(csrfToken);
    return {
        key, shopId: shop._id, sessionId: payload.checkoutSessionId, items,
        submit: (patch = {}) => client.unsafePost(route, { ...payload, ...patch }, { csrfToken })
    };
}

async function verifyEffects({ shop, catalog, quantities, promo, expected, previous }) {
    const scope = { shop_id: shop._id };
    const orders = await Order.find({ ...scope, checkoutIdempotencyKey: { $in: expected.map(x => x.key) } }).lean();
    const ids = orders.map(order => order._id);
    const n = expected.length;
    assert.equal(orders.length, n);
    for (const { key, id } of expected) {
        const order = orders.find(o => o.checkoutIdempotencyKey === key);
        assert.equal(String(order._id), id);
        assert.equal(order.items.length, quantities.length);
        for (const [i, item] of order.items.entries()) {
            assert.equal(String(item.productId), String(catalog[i].product._id));
            assert.equal(item.quantity, quantities[i]);
            assert.equal(item.price, promo ? 800 : 1000);
            assert.equal(!!item.scheduledSale?.saleId, promo);
        }
        const subtotal = quantities.reduce((a, b) => a + b, 0) * (promo ? 800 : 1000);
        const discount = promo ? subtotal / 10 : 0;
        assert.equal(order.pricing.subtotal, subtotal);
        assert.equal(order.pricing.discount, discount);
        assert.equal(order.pricing.total, subtotal - discount + 80);
        assert.equal(order.payment.codLiabilityPaisa, order.pricing.total * 100);
    }
    const logs = await InventoryLog.find({ ...scope, referenceId: { $in: ids } }).lean();
    assert.equal(logs.length, n * quantities.length);
    const movements = new Map(logs.map(row => [row.referenceId + '/' + row.productId, row.change]));
    for (const id of ids) {
        for (const [i, q] of quantities.entries()) assert.equal(movements.get(id + '/' + catalog[i].product._id), -q);
    }
    const products = await Product.find({ ...scope, _id: { $in: catalog.map(x => x.product._id) } }).lean();
    assert.equal(products.length, catalog.length);
    for (const [i, row] of catalog.entries()) {
        const product = products.find(p => String(p._id) === String(row.product._id));
        previous.stock[i] -= (quantities[i] || 0) * n;
        assert.equal(product.variants[0].stock, previous.stock[i]);
        assert.equal(product.variants[0].inventory.stock, previous.stock[i]);
    }
    previous.uses += promo ? n : 0;
    if (previous.uses !== undefined) assert.equal((await Promotion.findOne({ ...scope, code: 'SAVEA' })).usageCount, previous.uses);
    const checkOnce = (values, ids) => assert.deepEqual(values.map(String).sort(), ids.map(String).sort());
    for (const name of ['order.placed_receipt', 'shop.new_order']) {
        const jobs = await Job.find({ ...scope, name, 'payload.orderId': { $in: ids } }).select('+payload').lean();
        checkOnce(jobs.map(job => job.payload.orderId), ids);
    }
    const attempts = await CheckoutAttempt.find({ ...scope, orderId: { $in: ids }, state: 'confirmed' }).lean();
    checkOnce(attempts.map(a => a.orderId), ids);
    const consents = await ConsentLog.find({ ...scope, order_id: { $in: ids }, type: 'checkout_policy' }).lean();
    checkOnce(consents.map(c => c.order_id), ids);
    const sessions = expected.map(a => a.sessionId);
    const proofs = await OTP.find({ 'metadata.checkoutSessionId': { $in: sessions },
        consumedAt: { $ne: null }, usedAt: { $ne: null } }).lean();
    checkOnce(proofs.map(p => p.metadata.checkoutSessionId), sessions);
}

async function negativeControls(work, t) {
    const scope = { shop_id: work.shop._id };
    const request = await prepare({ ...work, quantities: maximum, promo: true, guest: true });
    const { items } = request;
    const counts = () => Promise.all([Order, Job, InventoryLog, ConsentLog, CheckoutAttempt]
        .map(model => model.countDocuments(scope)));
    const before = await counts();
    // Reject each limit independently, before proof consumption.
    for (const invalid of [
        [...items, items[0]].map(row => ({ ...row, quantity: 1 })),
        [{ ...items[0], quantity: 101 }],
        items.map((row, i) => ({ ...row, quantity: row.quantity + Number(i === 1) }))
    ]) {
        const rejected = await request.submit({ items: invalid });
        assert.equal(rejected.status, 400);
        assert.equal(rejected.body.code, 'CHECKOUT_LIMIT');
    }
    // A rejected maximum cart must preserve every stock balance.
    const rejected = await request.submit({ promotionCode: 'NO_SUCH_COUPON' });
    assert.equal(rejected.status, 400);
    assert.equal(rejected.body.code, 'INVALID_PROMOTION');
    // Keep deterministic exhaustion separate from the measured real conflicts.
    const real = Product.bulkWrite;
    let hits = 0;
    const hook = t.mock.method(Product, 'bulkWrite', function (...args) {
        if (args[1]?.session && args[0]?.[0]?.updateOne?.update?.$inc?.['variants.$.stock']) {
            assert.equal(args[0].length, maximum.length);
            assert.equal(args[1].ordered, true);
            hits++;
            throw Object.assign(new Error('synthetic conflict'), { code: 112 });
        }
        return real.apply(this, args);
    });
    try {
        const exhausted = await request.submit();
        assert.equal(exhausted.status, 409);
        assert.equal(exhausted.body.code, 'CHECKOUT_IN_PROGRESS');
        assert.equal(hits, 4);
    } finally {
        hook.mock.restore();
    }
    assert.equal(await OTP.countDocuments({ 'metadata.checkoutSessionId': request.sessionId,
        consumedAt: null, usedAt: null, verifiedAt: { $ne: null } }), 1);
    assert.deepEqual(await counts(), before);
    await verifyEffects({ ...work, quantities: maximum, promo: true, expected: [] });
    t.diagnostic('NEGATIVE rejected 51 lines, 101 per line, 501 total. Maximum coupon rollback and four conflict attempts preserved all stock, proof, order, consent and job counts.');
}

async function measure(work, { name, quantities, promo, width, waves }, t) {
    const { db, monitor, followups } = work;
    const expected = [];
    const latency = [], eventual = [], quotes = [], quoteCounts = [];
    const observeQuote = () => monitor.observeQuote(quotes, quoteCounts);
    const serverMiB = async () => (await db.admin().command({ serverStatus: 1 })).mem.resident;
    const stats = {
        commands: 0, transactionCommands: 0, starts: 0, writeConflicts: 0, overlaps: 0,
        conflictsByCollection: {}, planWrites: 0, fenceWrites: 0,
        withMaxTime: 0, commitBounded: 0, longestCommitLimit: 0,
        lineCommands: 0, lineBounded: 0, longestLineLimit: 0,
        aborted: [], committed: [], wireCommit: [], failedCommits: 0, wait: [], peakTransactions: 0,
        peakInUse: 0, peakCheckouts: 0, checkoutFailures: 0
    };
    const residentStart = await serverMiB();
    const heapStart = process.memoryUsage().heapUsed;
    let rssPeak = 0, heapPeak = 0;
    function sample() {
        const { rss, heapUsed } = process.memoryUsage();
        rssPeak = Math.max(rssPeak, rss);
        heapPeak = Math.max(heapPeak, heapUsed);
    }
    for (let wave = 0; wave < waves; wave++) {
        const requests = [];
        for (let i = 0; i < width; i++) {
            const alternate = work.second && i >= width / 2;
            requests.push(await prepare({ ...work, observeQuote, ...(alternate ? work.second : {}), quantities, promo, guest: alternate || i === 1 }));
        }
        assert.equal(followups.length, 0);
        sample();
        const interval = setInterval(sample, 10);
        monitor.start(stats);
        try {
            const start = performance.now();
            async function place(request) {
                const sent = performance.now();
                const result = await request.submit();
                latency.push(performance.now() - sent);
                if (result.status === 409 && result.body.code === 'CHECKOUT_IN_PROGRESS') return request;
                assert.equal(result.status, 201, result.status + ' ' + result.body.code);
                eventual.push(performance.now() - start);
                expected.push({ shopId: request.shopId, key: request.key, sessionId: request.sessionId, id: result.body.orderId });
            }
            // A contending buyer can exhaust the server retry budget. Only
            // retry the identical key once after the winning wave has drained.
            const retry = (await Promise.all(requests.map(place))).filter(Boolean);
            assert.equal(followups.length, width - retry.length);
            await Promise.all(followups.splice(0));
            for (const request of retry) {
                assert.ok(!(await place(request)), 'Same-key recovery must finish.');
                assert.equal(followups.length, 1);
                await Promise.all(followups.splice(0));
            }
            await delay(25);
        } finally {
            clearInterval(interval);
            sample();
            await monitor.stop();
        }
    }
    const residentEnd = await serverMiB();
    const n = expected.length;
    assert.equal(n, width * waves);
    assert.equal(stats.committed.length, n);
    assert.equal(stats.wireCommit.length, n);
    assert.ok(stats.wireCommit.every(Number.isFinite));
    assert.equal(stats.starts, n + stats.aborted.length);
    assert.equal(stats.overlaps, 0);
    assert.equal(stats.checkoutFailures, 0);
    assert.equal(stats.failedCommits, 0);
    assert.equal(stats.commitBounded, n);
    assert.ok(stats.longestCommitLimit > 0 && stats.longestCommitLimit <= 4000);
    assert.ok(stats.lineCommands > 0);
    assert.equal(stats.lineBounded, stats.lineCommands, 'Missing wire deadline on a stock, product or sale command.');
    assert.ok(stats.longestLineLimit <= 4000);
    assert.ok(stats.peakTransactions >= width);
    assert.ok(stats.committed.every(Number.isFinite) && stats.aborted.every(Number.isFinite));
    assert.ok(stats.wait.every(Number.isFinite));
    for (const group of [work, work.second].filter(Boolean)) {
        const slice = expected.filter(e => String(e.shopId) === String(group.shop._id));
        assert.equal(slice.length, work.second ? n / 2 : n);
        await verifyEffects({ ...group, quantities, promo, expected: slice });
    }
    t.diagnostic('WORKLOAD ' + JSON.stringify({
        ...(quotes.length ? { quoteMs: distribution(quotes), quoteCommands: distribution(quoteCounts), quotes: quotes.length } : {}),
        name, width, waves, orders: n, commands: stats.commands, transactionCommands: stats.transactionCommands,
        withMaxTime: stats.withMaxTime, commitBounded: stats.commitBounded, longestCommitLimit: stats.longestCommitLimit,
        lineCommands: stats.lineCommands, lineBounded: stats.lineBounded, longestLineLimit: stats.longestLineLimit,
        commandsPerOrder: round(stats.commands / n), txStarted: stats.starts, aborted: stats.aborted.length,
        conflictsByCollection: stats.conflictsByCollection, planWrites: stats.planWrites, fenceWrites: stats.fenceWrites,
        writeConflicts: stats.writeConflicts, txRetries: stats.starts - latency.length,
        httpRetries: latency.length - n, peakTransactions: stats.peakTransactions,
        overlaps: stats.overlaps, httpMs: distribution(latency), purchaseMs: distribution(eventual),
        // Preserve the historical transaction-to-ack metric separately from
        // the actual commitTransaction command measured by the driver.
        wireCommitMs: distribution(stats.wireCommit), heapStartMiB: mib(heapStart),
        heapEndMiB: mib(process.memoryUsage().heapUsed),
        commitMs: distribution(stats.committed), abortMs: stats.aborted.length ? distribution(stats.aborted) : null,
        peakCheckouts: stats.peakCheckouts, peakInUse: stats.peakInUse,
        checkoutFailures: stats.checkoutFailures, checkoutMs: distribution(stats.wait),
        rssPeakMiB: mib(rssPeak), heapPeakMiB: mib(heapPeak), residentStart, residentEnd
    }));
}

test('CO-39 bounded checkout workload through the real HTTP and transaction paths', { timeout: 900000 }, async t => {
    // Set driver monitoring before the owned connection opens. The runner's
    // strict endpoint, topology and run-marker checks remain in force.
    const { MongoClient } = mongoose.mongo;
    const connect = MongoClient.prototype.connect;
    const hook = t.mock.method(MongoClient.prototype, 'connect', function (...args) {
        this.monitorCommands = true;
        return connect.apply(this, args);
    });
    const followups = [];
    const alerts = require('../../services/inventoryLowStockAlertService');
    const run = alerts.enqueueLowStockAlertsForLogs;
    alerts.enqueueLowStockAlertsForLogs = (...args) => {
        const pending = run(...args);
        followups.push(pending);
        return pending;
    };
    t.after(() => { alerts.enqueueLowStockAlertsForLogs = run; });
    const ctx = await createLaunchSafetyContext(t);
    hook.mock.restore();
    const db = await verifyActiveFixture();
    const client = mongoose.connection.getClient();
    assert.ok(client.monitorCommands);
    const monitor = observe(client);
    t.diagnostic('HOST ' + JSON.stringify({
        cpu: os.cpus()[0].model, logical: os.cpus().length, available: os.availableParallelism(),
        ramMiB: mib(os.totalmem()), platform: os.platform(), os: os.release(), arch: os.arch(),
        node: process.version, driver: require('mongodb/package.json').version,
        mongo: (await db.admin().command({ buildInfo: 1 })).version,
        maxPoolSize: client.options.maxPoolSize
    }));
    const shop = ctx.data.shops.shopA;
    const scope = { shop_id: shop._id };
    const catalog = [];
    for (let i = 0; i < 50; i++) {
        catalog.push(await createProduct({ shop, title: 'Workload ' + i, slug: 'workload-' + i, stock: initialStock }));
    }
    const previous = { stock: Array(50).fill(initialStock), uses: 0 };
    const work = { ctx, shop, catalog, previous, monitor, db, followups };
    await Promotion.updateOne({ ...scope, code: 'SAVEA' }, { $set: { perCustomerLimit: 1000 } });
    await measure(work, { name: 'one', quantities: single, promo: false, width: 1, waves: 100 }, t);
    await measure(work, { name: 'max', quantities: maximum, promo: false, width: 1, waves: 30 }, t);
    const collection = await Collection.create({
        ...scope, title: 'Workload catalog', slug: 'workload-catalog',
        productIds: catalog.map(({ product }) => product._id)
    });
    await ScheduledSale.create({
        ...scope, name: 'Scheduled fixture', status: 'active', scope: 'selected_collections',
        collectionIds: [collection._id],
        startsAt: new Date(Date.now() - 60000), endsAt: new Date(Date.now() + 3600000),
        discountType: 'percentage', discountValue: 20
    });
    await negativeControls(work, t);
    await measure(work, { name: 'saleCoupon', quantities: maximum, promo: true, width: 1, waves: 30 }, t);
    await measure(work, { name: 'sameStock', quantities: maximum, promo: true, width: 2, waves: 20 }, t);
    const shopB = ctx.data.shops.shopB;
    const second = { shop: shopB, previous: { stock: [initialStock], uses: 0 },
        catalog: [await createProduct({ shop: shopB, title: 'Second', slug: 'second', stock: initialStock })] };
    await Promotion.create({ shop_id: shopB._id, name: 'Control', code: 'SAVEA', type: 'PERCENTAGE', value: 10, isActive: false });
    // The first shop now has an active sale only on the original 50 items.
    const fresh = [await createProduct({ shop, title: 'Wide', slug: 'wide', stock: initialStock })];
    const shared = { ...work, catalog: fresh, previous: { stock: [initialStock], uses: previous.uses }, second };
    const plans = await require('../../models/Subscription').find({ shopId: { $in: [shop._id, shopB._id] } })
        .select('planId').lean();
    assert.equal(plans.length, 2);
    assert.ok(plans[0].planId && plans[0].planId.equals(plans[1].planId));
    await measure(shared, { name: 'twoShops', quantities: single, promo: false, width: 4, waves: 10 }, t);
    // Preserve the original 240 purchases, then isolate one buyer per shop.
    // There is no competition for stock, customer, proof, subscription or coupon here.
    await measure(shared, { name: 'distinctStock', quantities: single, promo: false, width: 2, waves: 20 }, t);
    await verifyActiveFixture();
});
