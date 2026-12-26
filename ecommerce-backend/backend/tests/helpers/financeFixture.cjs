'use strict';

const { sign } = require('../../services/identity/session');
const { randomUUID, randomBytes } = require('node:crypto');
const mongoose = require('mongoose');
const { verifyActiveFixture } = require('./ownedMongo.cjs');
const { Order, Account, createIdentity, addCheckoutProof, makeCheckoutPayload } = require('./launchSafetyHarness');
const { ensureDeliveryFact } = require('../../services/orders/financialFactService');

async function financeActors(ctx) {
    await verifyActiveFixture();
    const first = ctx.data.identities.superAdmin;
    const second = await createIdentity({ email: 'checker-' + randomUUID() + '@example.com', role: 'BillingAdmin',
        platformRole: 'BillingAdmin', fullName: 'Synthetic Checker' });
    const identities = [first, second];
    await Account.updateMany({ _id: { $in: identities.map(i => i.account._id) } },
        { $set: { emailVerified: true, emailVerifiedAt: new Date() } });
    process.env.COD_FINANCE_GRANTS = identities.map(i => [i.account._id, i.user._id, i.user.role].join(':')).join(',');
    process.env.COD_EVIDENCE_DEDUP_KEY = randomBytes(32).toString('hex');
    process.env.COD_EVIDENCE_KEYS = JSON.stringify({ active: 'fixture', keys: { fixture: randomBytes(32).toString('hex') } });
    require('../../services/finance/verification').verify = async assertion =>
        assertion.checkerId === String(second.account._id) && assertion.currency === 'BDT' && !!assertion.proposalId;
    const [maker, checker] = identities.map(({ user, account }) => {
        const client = ctx.client();
        client.jar.token = sign({ user, account });
        return client;
    });
    return { maker, checker, first, second };
}
async function deliveredOrder(ctx) {
    await verifyActiveFixture();
    const shop = ctx.data.shops.shopA;
    const payload = await addCheckoutProof({ shop, payload: {
        ...makeCheckoutPayload(ctx.data.products.productA), idempotencyKey: randomUUID()
    } });
    const result = await ctx.client().unsafePost('/api/public/orders', payload);
    if (result.status !== 201) throw Error('Synthetic checkout failed ' + result.body.code);
    await mongoose.connection.transaction(async session => {
        const order = await Order.findById(result.body.orderId).session(session);
        order.status = 'Delivered';
        order.shipping.deliveredAt = new Date();
        await ensureDeliveryFact(order, session, 'confirmed_fixture');
        await order.save({ session });
    });
    return Order.findById(result.body.orderId);
}
const base = '/api/super-admin/finance';
const proposal = (fields = {}) => ({
    operationId: randomUUID(), currency: 'BDT', externalReference: randomUUID(),
    reason: 'Synthetic receipt verified against order', evidence: 'Private receipt reference ' + randomUUID(),
    kind: 'collection', version: 0, ...fields
});
async function record({ maker, checker }, orderId, fields) {
    const order = await Order.findById(orderId).lean();
    const input = proposal({ version: order.financeRevision || 0, ...fields });
    const created = await maker.unsafePost(base + '/orders/' + orderId + '/proposals', input);
    if (created.status !== 201) return created;
    return checker.unsafePost(base + '/proposals/' + input.operationId + '/approve', {
        version: input.version + 1, evidence: input.evidence, reason: 'Independent synthetic evidence check'
    });
}
module.exports = { financeActors, deliveredOrder, record, proposal, base };
