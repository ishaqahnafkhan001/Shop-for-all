'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { createLaunchSafetyContext, Account, User, Order } = require('../helpers/launchSafetyHarness');
const { financeActors, deliveredOrder, record, proposal, base } = require('../helpers/financeFixture.cjs');
const Entry = require('../../models/FinanceEntry');

async function setup(t) {
    const ctx = await createLaunchSafetyContext(t);
    const actors = await financeActors(ctx);
    const order = await deliveredOrder(ctx);
    const path = base + '/orders/' + order._id;
    const amountPaisa = order.payment.codLiabilityPaisa;
    const input = proposal({ amountPaisa });
    const start = (body = input, client = actors.maker) => client.unsafePost(path + '/proposals', body);
    const finish = (client = actors.checker, body = {}) => client.unsafePost(base + '/proposals/' +
        input.operationId + '/approve', { version: 1, reason: 'Verified against private cash receipt', evidence: input.evidence, ...body });
    const get = () => actors.checker.get(path);
    return { actors, order, path, amountPaisa, input, start, finish, get, ctx };
}

test('only distinct granted linked current verified finance actors can create and approve evidence', async t => {
    const { actors, order, path, input, start, finish, get, ctx } = await setup(t);
    const { first, maker, checker } = actors;
    assert.equal((await ctx.client().get(path)).status, 401);
    for (const client of [ctx.vendorAClient(), ctx.vendorBClient(), ctx.customerAClient(), ctx.superAdminClient()]) {
        assert.equal((await start(input, client)).status, 403);
    }
    const ungranted = process.env.COD_FINANCE_GRANTS;
    process.env.COD_FINANCE_GRANTS = '';
    assert.equal((await start()).status, 403);
    process.env.COD_FINANCE_GRANTS = ungranted;
    const legacy = ctx.client();
    for (const claims of [{ authTime: 1, sessionVersion: 0 }, { authTime: Date.now() }]) {
        legacy.jar.token = jwt.sign({ id: first.user._id, accountId: first.account._id, ...claims }, process.env.JWT_SECRET);
        assert.equal((await start(input, legacy)).status, 401);
    }
    await Account.updateOne({ _id: first.account._id }, { $set: { emailVerified: false } });
    assert.equal((await start()).status, 403);
    await Account.updateOne({ _id: first.account._id }, { $set: { emailVerified: true } });
    assert.equal(await Entry.countDocuments(), 0);
    assert.equal((await get()).body.data.collectedPaisa, 0);
    assert.equal((await start()).status, 201);
    assert.equal((await finish(maker)).status, 403);
    assert.equal((await finish(checker, { version: 0 })).status, 409);
    await User.updateOne({ _id: first.user._id }, { $inc: { sessionVersion: 1 } });
    assert.equal((await finish()).status, 403);
    assert.equal(await Entry.countDocuments(), 1);
    assert.equal((await Order.findById(order._id)).financeRevision, 1);
});

test('cash and remittance require separate evidence, reverse in dependency order and never alter legacy payment status', async t => {
    const { actors, order, amountPaisa, input, start, finish, get, ctx } = await setup(t);
    const spend = async () => {
        const result = await ctx.vendorAClient().get('/api/admin/customers/' + order.customer + '/purchases');
        assert.equal(result.status, 200);
        assert.doesNotMatch(result.text, /sealed|reference|evidence|actorId|userId|operationId/i);
        return result.body.data.paidPaisa;
    };
    const responses = await Promise.all([start(), start()]);
    assert.deepEqual(responses.map(r => r.status).sort(), [201, 409]);
    assert.equal((await get()).body.data.collectedPaisa, 0);
    assert.equal(await spend(), 0);
    const approvals = await Promise.all([finish(), finish()]);
    assert.deepEqual(approvals.map(r => r.status).sort(), [200, 409]);
    const result = await get();
    assert.equal(result.body.data.collectedPaisa, amountPaisa);
    assert.equal(await spend(), amountPaisa);
    assert.equal(result.body.data.outstandingRemittancePaisa, amountPaisa);
    const stored = await Entry.find().select('+sealed').lean();
    for (const value of [input.externalReference, input.evidence, input.reason]) {
        assert.equal(JSON.stringify(stored).includes(value), false);
        for (const response of [...responses, ...approvals, result]) assert.equal(response.text.includes(value), false);
    }
    assert.doesNotMatch(result.text, /sealed|referenceHash|evidenceHash|actorId|userId/);
    await assert.rejects(Entry.deleteMany({ operationId: input.operationId }), /append-only/);
    await assert.rejects(Entry.updateOne({}, { amountPaisa: 1 }), /append-only/);
    const remittance = await record(actors, order._id, { kind: 'remittance', amountPaisa });
    assert.equal(remittance.status, 200);
    assert.equal((await get()).body.data.outstandingRemittancePaisa, 0);
    for (const reverses of [remittance.body.data.operationId, input.operationId]) {
        assert.equal((await record(actors, order._id, { kind: 'reversal', reverses, amountPaisa })).status, 200);
    }
    assert.equal((await get()).body.data.collectedPaisa, 0);
    assert.equal(await Entry.countDocuments(), 8);
    assert.equal(await spend(), 0);
    const updated = await Order.findById(order._id).select('+payment.verifiedCollection');
    assert.equal(updated.payment.status, 'Pending');
    assert.equal(updated.payment.verifiedCollection, undefined);
});

test('duplicate reference and digest, stale amount, malicious fields and altered evidence fail closed', async t => {
    const { actors, order, input, amountPaisa, start, finish, get } = await setup(t);
    for (const extra of [{ currency: 'USD' }, { amountPaisa: 0.1 }, { shop_id: order.shop_id },
        { evidence: 'https://example.com/not-private' }, { payment: { status: 'Paid' } }]) {
        assert.equal((await start({ ...input, ...extra })).status, 400);
    }
    assert.equal((await start()).status, 201);
    assert.equal((await finish()).status, 200);
    for (const fields of [{ evidence: input.evidence }, { externalReference: input.externalReference.toUpperCase() }]) {
        const outcome = await record(actors, order._id, { ...fields, kind: 'remittance', amountPaisa });
        assert.equal(outcome.status, 409);
    }
    assert.equal(await Entry.countDocuments(), 2);
    await Entry.collection.updateOne({ event: 'approval' }, { $set: { amountPaisa: 1 } });
    assert.equal((await get()).status, 409);
});

for (const scenario of ['partial', 'excessive', 'different evidence']) {
    test('durable review without settlement for ' + scenario, async t => {
        const { actors, input, order, amountPaisa, start, finish, get } = await setup(t);
        let response;
        if (scenario === 'different evidence') {
            assert.equal((await start()).status, 201);
            response = await finish(actors.checker, { evidence: 'A different private test document' });
        } else response = await start({ ...input, amountPaisa: amountPaisa + (scenario === 'partial' ? -1 : 1) });
        assert.equal(response.status, 409);
        assert.equal(response.body.code, 'FINANCE_REVIEW_REQUIRED');
        const result = await get();
        assert.equal(result.body.data.held, true);
        assert.equal(result.body.data.collectedPaisa, 0);
        assert.equal(await Entry.countDocuments({ event: 'hold' }), 1);
        assert.equal((await record(actors, order._id, { amountPaisa })).status, 409);
        assert.equal(await Entry.countDocuments({ event: 'approval' }), 0);
    });
}

test('failure after inserting an approval rolls back its order revision and ledger together', async t => {
    const { start, finish, get, amountPaisa } = await setup(t);
    assert.equal((await start()).status, 201);
    const save = Entry.prototype.save;
    t.mock.method(Entry.prototype, 'save', async function (...args) {
        await save.apply(this, args);
        throw Error('Private synthetic fault');
    }, { times: 1 });
    const denied = await finish();
    assert.equal(denied.status, 503);
    assert.doesNotMatch(denied.text, /Private synthetic fault/);
    const state = (await get()).body.data;
    assert.equal(state.collectedPaisa, 0);
    assert.equal(state.version, 1);
    assert.equal((await finish()).status, 200);
    assert.equal((await get()).body.data.collectedPaisa, amountPaisa);
    assert.equal(await Entry.countDocuments(), 2);
});

test('no authority from a mutable status, historical amount or unsigned collection payload', async t => {
    const { order, start, input } = await setup(t);
    const filter = { _id: order._id };
    assert.equal((await start({ ...input, trackingId: 'synthetic', source: 'provider' })).status, 400);
    const key = process.env.COD_EVIDENCE_KEYS;
    delete process.env.COD_EVIDENCE_KEYS;
    assert.equal((await start()).status, 503);
    process.env.COD_EVIDENCE_KEYS = key;
    await Order.collection.updateOne(filter, { $set: { 'payment.status': 'Paid' } });
    assert.equal((await start()).status, 409);
    await Order.collection.updateOne(filter, { $set: { 'payment.status': 'Pending', 'pricing.total': 1 } });
    assert.equal((await start()).status, 409);
    await Order.collection.updateOne(filter, { $unset: { acceptedPricing: 1 } });
    assert.equal((await start()).status, 409);
    assert.equal(await Entry.countDocuments(), 0);
});

test('a restored proposer needs a new proposal after account suspension', async t => {
    const { actors, order, start, finish } = await setup(t);
    assert.equal((await start()).status, 201);
    const id = actors.first.account._id;
    for (const status of ['Suspended', 'Active']) await Account.updateOne({ _id: id }, { $set: { status } });
    const before = await Order.findById(order._id).lean();
    assert.equal((await finish()).status, 403);
    assert.equal(await Entry.countDocuments(), 1);
    assert.deepEqual(await Order.findById(order._id).lean(), before);
});

test('COD evidence key rollover preserves deduplication and requires an independent verifier', async t => {
    const { start, input, finish, get, order, ctx, actors } = await setup(t);
    const verification = require('../../services/finance/verification');
    const prior = JSON.parse(process.env.COD_EVIDENCE_KEYS);
    const stable = process.env.COD_EVIDENCE_DEDUP_KEY;
    const next = require('node:crypto').randomBytes(32).toString('hex');
    assert.equal((await start()).status, 201);
    const row = await Entry.findOne({ order_id: order._id }).select('+sealed').lean();
    const { authenticate, fingerprint } = require('../../services/finance/evidence');
    assert.doesNotThrow(() => authenticate(row));
    process.env.COD_EVIDENCE_KEYS = JSON.stringify({ active: 'next', keys: { next, ...prior.keys } });
    assert.doesNotThrow(() => authenticate(row));
    assert.throws(() => authenticate({ ...row, sealed: 'AAAA' + row.sealed.slice(4) }));
    assert.throws(() => authenticate({ ...row, keyId: 'next' }));
    assert.equal(fingerprint('evidence', input.evidence), row.evidenceHash);
    const double = verification.verify;
    verification.verify = async () => false;
    assert.equal((await finish()).status, 503);
    assert.equal(await Entry.countDocuments(), 1);
    assert.equal((await Order.findById(order._id)).financeRevision, 1);
    verification.verify = double;
    assert.equal((await finish()).status, 200);
    assert.equal((await get()).body.data.collectedPaisa, input.amountPaisa);
    assert.equal((await Entry.findOne({ event:'approval' })).keyId, 'next');
    const another = await deliveredOrder(ctx);
    const route = base + '/orders/' + another._id + '/proposals';
    const { maker } = actors;
    const attempt = fields => maker.unsafePost(route, proposal({ amountPaisa: another.payment.codLiabilityPaisa, ...fields }));
    assert.equal((await attempt({ evidence: input.evidence })).status, 409);
    assert.equal((await attempt({ externalReference: input.externalReference })).status, 409);
    process.env.COD_EVIDENCE_DEDUP_KEY = require('node:crypto').randomBytes(32).toString('hex');
    assert.equal((await attempt({})).status, 503);
    process.env.COD_EVIDENCE_DEDUP_KEY = stable;
    process.env.COD_EVIDENCE_KEYS = JSON.stringify({ active:'next', keys:{ next } });
    assert.throws(() => authenticate(row));
    assert.equal(await Entry.countDocuments(), 2);
});

test('legacy COD identity is proven against authenticated historical ciphertext before new entries', async t => {
    const { start, input } = await setup(t);
    const crypto = require('node:crypto');
    const legacy = process.env.COD_EVIDENCE_DEDUP_KEY;
    const key = Buffer.from(legacy, 'hex');
    const row = { _id: new Entry.base.Types.ObjectId(), order_id:new Entry.base.Types.ObjectId(), shop_id:new Entry.base.Types.ObjectId(),
        revision:1, operationId:crypto.randomUUID(), event:'proposal', evidenceHash:crypto.createHmac('sha256',key)
            .update(JSON.stringify(['evidence', input.evidence])).digest('hex') };
    const nonce = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm',key,nonce);
    cipher.setAAD(Buffer.from(JSON.stringify(['cod-v1',row._id,row.shop_id,row.order_id,row.operationId,
        row.revision,row.actorId,row.userId,row.role,row.sessionVersion,row.recordedAt,row.kind,
        row.event,row.source,row.currency,row.amountPaisa,row.expectedPaisa,row.snapshotHash,
        row.referenceHash,row.evidenceHash,row.returnId,row.shippingPaisa,row.taxPaisa,
        row.refundRevision,row.reverses,row.proposalId])));
    const bytes = Buffer.concat([cipher.update('synthetic'), cipher.final()]);
    row.sealed = Buffer.concat([nonce,cipher.getAuthTag(),bytes]).toString('base64');
    await Entry.collection.insertOne(row);
    t.after(() => { delete process.env.COD_EVIDENCE_KEY; });
    assert.equal((await start()).status, 503);
    process.env.COD_EVIDENCE_KEY = process.env.COD_EVIDENCE_DEDUP_KEY = crypto.randomBytes(32).toString('hex');
    assert.equal((await start()).status, 503);
    process.env.COD_EVIDENCE_KEY = process.env.COD_EVIDENCE_DEDUP_KEY = legacy;
    assert.equal((await start()).status, 409);
    assert.equal(await Entry.countDocuments(),1);
});
