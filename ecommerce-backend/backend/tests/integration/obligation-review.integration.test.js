'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createHash, randomUUID } = require('node:crypto');
const { Types } = require('mongoose');
const { createLaunchSafetyContext, createIdentity, DEFAULT_PASSWORD, Shop, Order } = require('../helpers/launchSafetyHarness');
const { financeActors, deliveredOrder, proposal, base } = require('../helpers/financeFixture.cjs');
const Entry = require('../../models/FinanceEntry');
const Payment = require('../../models/PaymentTransaction');
const Campaign = require('../../models/CustomerEmailCampaign');
const Recipient = require('../../models/CustomerEmailRecipient');
const Job = require('../../models/Job');

const review = (shop, lane) => '/api/super-admin/recovery/' + shop._id + '?lane=' + lane;
const id = () => new Types.ObjectId();
const elevate = async client => {
    assert.equal((await client.unsafePost('/api/auth/step-up', { password: DEFAULT_PASSWORD })).status, 200);
    return client;
};
async function snapshot() {
    const digest = createHash('sha256');
    for (const model of [Shop, Order, Entry, Payment, Campaign, Recipient, Job]) {
        const rows = await model.collection.find({}).sort({ _id: 1 }).toArray();
        digest.update(JSON.stringify(rows));
    }
    return digest.digest('hex');
}
function page(response, shop, lane) {
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /private, no-store/);
    const data = response.body.data;
    assert.equal(data.shopId, String(shop._id));
    assert.equal(data.lane, lane);
    assert.ok(data.scanned <= 25);
    assert.equal(data.items.length <= data.scanned, true);
    assert.doesNotMatch(response.text, /private-marker|amount|paisa|sender|subject|customer|recipient|sealed|hash|operationId|evidence|transactionId|actorId|userId|returnId|reverses|refundRevision/i);
    for (const item of data.items) {
        assert.deepEqual(Object.keys(item).sort(), ['reason', 'ref']);
        assert.match(item.ref, /^[a-f0-9]{24}$/);
    }
    return data;
}

test('PL-24 obligation review pages pending payments and interrupted campaigns without changing either shop', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const admin = ctx.superAdminClient();
    const ops = await elevate(ctx.makeAuthedClient(await createIdentity({
        role: 'PlatformOps', platformRole: 'PlatformOps', fullName: 'Synthetic Operator', email: 'ops@review.invalid'
    })));
    assert.equal((await ops.get(review(shopA, 'orders'))).status, 200);
    for (const lane of ['campaigns', 'payments', 'proposals']) {
        assert.equal((await admin.get(review(shopA, lane))).status, 403);
        assert.equal((await ops.get(review(shopA, lane))).status, 403);
    }
    await elevate(admin);
    const payment = (shop, status = 'pending') => ({
        _id: id(), shopId: shop._id, invoiceId: id(), amount: 100, provider: 'manual_bank', status,
        transactionId: randomUUID(), senderNumber: 'private-marker', adminNote: 'private-marker'
    });
    const pending = Array.from({ length: 26 }, () => payment(shopA));
    await Payment.insertMany([...pending, payment(shopB), payment(shopA, 'approved')]);
    const campaign = (shop, status, uncertainCount = 0) => ({
        _id: id(), shopId: shop._id, sentBy: id(), type: 'plain', subject: 'private-marker',
        message: 'private-marker', senderEmail: 'private-marker@review.invalid', status, uncertainCount
    });
    const interrupted = ['queued', 'preparing', 'sending', 'needs_attention'].map(status => campaign(shopA, status));
    const cancelled = campaign(shopA, 'cancelled');
    interrupted.push(cancelled, campaign(shopA, 'cancelled', 1), campaign(shopA, 'completed', 1));
    await Campaign.insertMany([...interrupted, campaign(shopA, 'completed'), campaign(shopB, 'needs_attention'),
        campaign(shopB, 'cancelled')]);
    // A cancellation can leave the campaign count at zero after an uncertain handoff.
    await Recipient.create({
        shopId: shopA._id, campaignId: cancelled._id, customerId: id(), email: 'private-marker@review.invalid',
        status: 'uncertain', idempotencyKey: randomUUID()
    });
    const before = await snapshot();
    const payments = review(shopA, 'payments');
    const first = page(await admin.get(payments), shopA, 'payments');
    assert.equal(first.scanned, 25);
    const last = page(await admin.get(payments + '&after=' + first.next), shopA, 'payments');
    assert.equal(last.next, null);
    assert.deepEqual([...first.items, ...last.items].map(i => i.ref), pending.map(p => String(p._id)));
    assert.equal((await admin.get(payments + '&after=invalid')).status, 400);
    const campaigns = page(await admin.get(review(shopA, 'campaigns')), shopA, 'campaigns');
    assert.deepEqual(campaigns.items.map(i => i.ref), interrupted.map(c => String(c._id)));
    assert.equal(await snapshot(), before);
});

test('CO-05 proposal review needs an explicit finance grant and an approval removes only the linked proposal', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const { maker, checker } = await financeActors(ctx);
    const order = await deliveredOrder(ctx);
    const input = proposal({ amountPaisa: order.payment.codLiabilityPaisa });
    assert.equal((await maker.unsafePost(base + '/orders/' + order._id + '/proposals', input)).status, 201);
    const path = review(shopA, 'proposals');
    const before = await snapshot();
    assert.equal((await checker.get(path)).status, 403);
    const grants = process.env.COD_FINANCE_GRANTS;
    try {
        process.env.COD_FINANCE_GRANTS = '';
        assert.equal((await maker.get(path)).status, 403);
    } finally { process.env.COD_FINANCE_GRANTS = grants; }
    const result = page(await maker.get(path), shopA, 'proposals');
    assert.deepEqual(result.items.map(i => i.ref), [String(order._id)]);
    assert.deepEqual(page(await maker.get(review(shopB, 'proposals')), shopB, 'proposals').items, []);
    assert.equal(await snapshot(), before);
    const accepted = await checker.unsafePost(base + '/proposals/' + input.operationId + '/approve',
        { version: 1, evidence: input.evidence, reason: 'Independent synthetic evidence check' });
    assert.equal(accepted.status, 200);
    const approved = await snapshot();
    const checked = page(await maker.get(path), shopA, 'proposals');
    assert.equal(checked.scanned, 1);
    assert.deepEqual(checked.items, []);
    assert.equal(await snapshot(), approved);
});

// Synthetic stored rows only. A matching pair exercises triage and has no
// authenticated evidence, entitlement to settle, or corresponding order.
const hash = () => createHash('sha256').update(randomUUID()).digest('hex');
function pair(shop, kind = 'collection') {
    const shared = {
        shop_id: shop._id, order_id: id(), operationId: randomUUID(), kind, currency: 'BDT', source: 'manual',
        amountPaisa: 5000, expectedPaisa: 5000, shippingPaisa: 0, taxPaisa: 0, refundRevision: 0, snapshotHash: hash(),
        ...(kind === 'refund' && { returnId: id() }),
        ...(kind === 'reversal' && { reverses: randomUUID() }),
        ...(kind === 'correction' && { reverses: String(id()) })
    };
    const source = { ...shared, _id: id(), revision: 1, event: 'proposal', actorId: id(), userId: id(),
        referenceHash: hash(), evidenceHash: hash() };
    const approval = { ...shared, _id: id(), proposalId: source._id, revision: 2, event: 'approval',
        actorId: id(), userId: id() };
    return { source, approval };
}

test('PL-24 the proposal review cursor advances past linked approvals and retains disputes and mismatches', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const { maker } = await financeActors(ctx);
    const rows = Array.from({ length: 28 }, () => pair(shopA));
    const proposals = rows.map(row => row.source);
    const links = rows.map(row => row.approval);
    links[25].event = 'hold';
    links[26].shop_id = shopB._id;
    links[27].order_id = id();
    await Entry.collection.insertMany([...proposals, ...links]);
    const before = await snapshot();
    const path = review(shopA, 'proposals');
    const first = page(await maker.get(path), shopA, 'proposals');
    assert.deepEqual(first.items, []);
    assert.equal(first.next, String(proposals[24]._id));
    const last = page(await maker.get(path + '&after=' + first.next), shopA, 'proposals');
    assert.equal(last.next, null);
    assert.deepEqual(last.items.map(i => i.ref), proposals.slice(25).map(row => String(row.order_id)));
    assert.equal(await snapshot(), before);
});

test('CO-05 linked approvals with repeated reviewers or inconsistent recorded terms remain read-only review items', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops;
    const { maker } = await financeActors(ctx);
    const valid = ['collection', 'remittance', 'refund', 'reversal', 'correction'].map(kind => pair(shopA, kind));
    const inconsistent = [
        ['collection', (a, p) => { a.actorId = p.actorId; }],
        ['collection', (a, p) => { a.userId = p.userId; }],
        ['collection', a => { delete a.actorId; }],
        ['collection', a => { a.amountPaisa++; }],
        ['collection', a => { a.expectedPaisa++; }],
        ['collection', a => { a.currency = 'other'; }],
        ['collection', a => { a.source = 'other'; }],
        ['collection', a => { a.snapshotHash = hash(); }],
        ['collection', (a, p) => { delete p.evidenceHash; }],
        ['collection', (a, p) => { delete p.referenceHash; }],
        ['collection', (a, p) => { a.amountPaisa = p.amountPaisa = 0.5; }],
        ['collection', (a, p) => { a.operationId = p.operationId = 'private-marker'; }],
        ['refund', a => { a.refundRevision++; }],
        ['refund', a => { a.returnId = id(); }],
        ['refund', a => { a.shippingPaisa++; }],
        ['refund', a => { a.taxPaisa++; }],
        ['reversal', a => { a.reverses = randomUUID(); }],
        ['correction', a => { a.reverses = String(id()); }]
    ].map(([kind, change]) => {
        const row = pair(shopA, kind);
        change(row.approval, row.source);
        return row;
    });
    const rows = [...valid, ...inconsistent];
    await Entry.collection.insertMany(rows.flatMap(row => [row.source, row.approval]));
    const before = await snapshot();
    const response = await maker.get(review(shopA, 'proposals'));
    const result = page(response, shopA, 'proposals');
    assert.equal(result.scanned, rows.length);
    assert.equal(result.next, null);
    assert.deepEqual(result.items, inconsistent.map(({ source }) => ({
        ref: String(source.order_id), reason: 'Check proposal and approval in the finance ledger'
    })));
    assert.equal(await snapshot(), before);
});
