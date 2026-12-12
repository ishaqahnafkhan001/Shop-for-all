'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext, DEFAULT_PASSWORD } = require('../helpers/launchSafetyHarness');
const Shop = require('../../models/Shop');
const Subscription = require('../../models/Subscription');
const VendorPlan = require('../../models/VendorPlan');
const Payment = require('../../models/PaymentTransaction');
const Invoice = require('../../models/Invoice');
const Audit = require('../../models/PlatformAuditOutbox');
const { executeSubscriptionAction } = require('../../services/billing/superAdminSubscriptionTransitionService');
const { verifyManualPayment, rejectManualPayment } = require('../../services/billing/paymentVerificationService');
const { markPastDue } = require('../../services/billing/subscriptionService');
const { runBillingLifecycleCheck } = require('../../services/billing/billingLifecycleService');
const { resolveSubscriptionAccess } = require('../../services/billing/subscriptionAccessResolver');
const { listPurchasablePlans } = require('../../services/billing/billingPlanService');

const day = 86400000;
const quotePath = '/api/admin/billing/invoices';
const platform = '/api/super-admin/billing';
const quote = { planName: 'Pro', billingCycle: 'monthly' };

async function fixture(t) {
    const ctx = await createLaunchSafetyContext(t);
    const vendor = ctx.vendorAClient();
    const admin = ctx.superAdminClient();
    const shopId = ctx.data.shops.shopA._id;
    const read = () => Subscription.findOne({ shopId });
    const act = (sub, action, more) => executeSubscriptionAction({
        subscriptionId: sub._id, action, expectedVersion: sub.__v, reason: 'Fixture review', ...more
    });
    const payment = async () => {
        const invoice = await vendor.unsafePost(quotePath, quote);
        assert.equal(invoice.status, 201, invoice.text);
        const { id, amount } = invoice.body.data;
        const data = { provider: 'manual_bank', transactionId: 'synthetic-' + id, amount };
        const path = quotePath + '/' + id + '/submit-payment';
        const submitted = await vendor.unsafePost(path, data);
        assert.equal(submitted.status, 201, submitted.text);
        return { invoiceId: id, paymentId: submitted.body.data.id, data, path };
    };
    const elevate = async () => assert.equal((await admin.unsafePost('/api/auth/step-up', { password: DEFAULT_PASSWORD })).status, 200);
    return { ...ctx, read, act, admin, vendor, payment, shopId, elevate };
}

test('suspended trial resumes to its unchanged end, rejects past deadline and repeated stale transitions', async t => {
    const f = await fixture(t);
    const now = new Date();
    const trialEndsAt = new Date(+now + day);
    await Subscription.updateOne({ shopId: f.shopId }, { $set: {
        status: 'trialing', activePlanSlug: 'beginner', trialStartedAt: now, trialEndsAt,
        currentPeriodStart: null, currentPeriodEnd: null, planId: f.data.plans.beginner._id
    } });
    const old = await f.read();
    const hold = await f.act(old, 'suspend');
    assert.ok(hold.restrictions.manual);
    const resumed = await f.act(hold, 'reactivate');
    assert.equal(resumed.status, 'trialing');
    assert.equal(+resumed.trialEndsAt, +trialEndsAt);
    assert.equal(resumed.currentPeriodEnd, null);
    await assert.rejects(f.act(old, 'suspend'), { code: 'STALE_SUBSCRIPTION' });
    const held = await f.act(resumed, 'suspend');
    await assert.rejects(f.act(held, 'reactivate', { now: trialEndsAt }), { code: 'SUBSCRIPTION_PERIOD_EXPIRED' });
    assert.equal((await f.read()).status, 'suspended');
});

test('extension is versioned and cannot clear a shop security, manual or verification hold', async t => {
    const f = await fixture(t);
    const sub = await f.read();
    await Shop.updateOne({ _id: f.shopId }, { $set: {
        'restrictions.security': true, 'restrictions.verification': true, 'restrictions.manual': true,
        approvalStatus: 'Suspended', isActive: false, suspensionReason: 'Payment verification required'
    } });
    const updated = await f.act(sub, 'extend', { days: 2 });
    assert.equal(+updated.currentPeriodEnd, +sub.currentPeriodEnd + 2 * day);
    const shop = await Shop.findById(f.shopId).lean();
    assert.equal(shop.isActive, false);
    assert.equal(shop.approvalStatus, 'Suspended');
    assert.equal(shop.suspensionReason, 'Payment verification required');
    assert.deepEqual(shop.restrictions, { manual: true, security: true, verification: true });
    assert.equal(resolveSubscriptionAccess({ subscription: updated, shop }).isOperational, false);
    await assert.rejects(f.act(sub, 'extend', { days: 2 }), { code: 'STALE_SUBSCRIPTION' });
});

test('payment rejection after immediate cancellation preserves cancellation and creates no grace', async t => {
    const f = await fixture(t);
    const { paymentId } = await f.payment();
    const cancelled = await f.act(await f.read(), 'cancel');
    await assert.rejects(verifyManualPayment({ paymentId }), /cancellation/);
    await rejectManualPayment({ paymentId, rejectionReason: 'No matching reference' });
    const final = await f.read();
    assert.equal(final.status, 'cancelled');
    assert.equal(+final.cancelledAt, +cancelled.cancelledAt);
    assert.equal(final.paymentReviewStatus, 'rejected');
    assert.ok(!final.graceEndsAt);
});

test('stale expiry loses to the renewed term and duplicate approval cannot lengthen it', async t => {
    const f = await fixture(t);
    const { paymentId } = await f.payment();
    const old = await f.read();
    const expiryClock = new Date(+old.currentPeriodEnd + 1);
    await Promise.all([verifyManualPayment({ paymentId }), markPastDue(old, { now: expiryClock })]);
    const renewed = await f.read();
    assert.equal(renewed.status, 'active');
    assert.equal(+renewed.currentPeriodEnd, +old.currentPeriodEnd + 30 * day);
    assert.equal(await markPastDue(old, { now: expiryClock }), null);
    await verifyManualPayment({ paymentId });
    assert.equal(+(await f.read()).currentPeriodEnd, +renewed.currentPeriodEnd);
    assert.equal(await Audit.countDocuments({ eventType: 'billing.payment_verified' }), 1);
});

test('scheduled cancellation denies exactly at cutoff before the worker and projects cancellation atomically', async t => {
    const f = await fixture(t);
    const scheduled = await f.act(await f.read(), 'cancel', { atPeriodEnd: true });
    assert.equal(resolveSubscriptionAccess({ subscription: scheduled }).isOperational, true);
    assert.equal(resolveSubscriptionAccess({ subscription: scheduled, now: scheduled.currentPeriodEnd }).isOperational, false);
    const summary = await runBillingLifecycleCheck({ now: scheduled.currentPeriodEnd });
    assert.equal(summary.cancelled, 1);
    assert.equal((await f.read()).status, 'cancelled');
    assert.equal((await Shop.findById(f.shopId)).plan.status, 'Cancelled');
    assert.equal(await Audit.countDocuments({ eventType: 'billing.term_cancelled' }), 1);
});

test('lifecycle uses contractual grace dates and continues past invalid first tenant with batch size one', async t => {
    const f = await fixture(t);
    const [first, second] = await Subscription.find().sort({ _id: 1 });
    const now = new Date();
    const end = new Date(+now - day);
    await Subscription.updateOne({ _id: first._id }, { $set: { currentPeriodStart: null, currentPeriodEnd: end } });
    await Subscription.updateOne({ _id: second._id }, { $set: { currentPeriodStart: new Date(+now - 31 * day), currentPeriodEnd: end } });
    const a = await runBillingLifecycleCheck({ now, batchSize: 1 });
    assert.equal(a.failures.length, 1);
    const b = await runBillingLifecycleCheck({ now, batchSize: 1 });
    assert.equal(b.movedToPastDue, 1);
    const current = await Subscription.findById(second._id);
    assert.equal(+current.graceEndsAt, +end + 3 * day);
    await runBillingLifecycleCheck({ now: current.graceEndsAt, batchSize: 1 });
    const expired = await Subscription.findById(second._id);
    assert.equal(expired.status, 'suspended');
    assert.equal(expired.restrictions.billing, true);
    assert.equal((await Shop.findById(second.shopId)).isActive, true);
});

test('new purchases reject retired and unsupported tiers, downgrade bypasses, and unreviewed missing subscriptions', async t => {
    const f = await fixture(t);
    const path = '/api/super-admin/shops/' + f.shopId + '/plan';
    const change = { plan: { slug: 'growth' }, reason: 'Fixture transition' };
    for (const planName of ['Starter', 'unknown', 'pro-addon']) {
        assert.equal((await f.vendor.unsafePost(quotePath, { ...quote, planName })).status, 400);
    }
    assert.equal((await f.staffAClient().unsafePost(quotePath, quote)).status, 403);
    await VendorPlan.updateOne({ slug: 'pro' }, { $set: { isActive: false } });
    assert.equal((await f.vendor.unsafePost(quotePath, quote)).status, 400);
    assert.ok(!(await listPurchasablePlans()).some(plan => plan.slug === 'pro'));
    const { getLowestEligiblePlan, getLowestEligiblePlanForLimit } = require('../../services/billing/planAccessService');
    assert.equal(await getLowestEligiblePlan('growth', 'scheduledProductPublishing'), null);
    assert.equal(await getLowestEligiblePlanForLimit('growth', 'productCount', 500), null);
    assert.equal(await getLowestEligiblePlanForLimit('starter', 'productCount', 100), 'growth');
    assert.equal((await f.read()).activePlanSlug, 'pro');
    assert.equal(await Invoice.countDocuments(), 0);
    await f.elevate();
    const when = new Date(Date.now() + day);
    const selected = [f.data.products.productA.product._id];
    await Subscription.updateOne({ shopId: f.shopId }, { $set: {
        pendingPlanEffectiveAt: when, pendingPlanSlug: 'starter', 'reconciliation.retainedProductIds': selected
    } });
    const before = (await f.read()).toObject();
    assert.equal((await f.admin.unsafePatch(path, change)).status, 409);
    assert.deepEqual((await f.read()).toObject(), before);
    await Subscription.deleteOne({ shopId: f.shopId });
    assert.equal((await f.admin.unsafePatch(path, change)).status, 409);
    assert.equal(await f.read(), null);
    assert.equal(await Audit.countDocuments({ eventType: 'shop.plan_changed' }), 0);
});

test('administrator invoices require exact price, cycle, matching label and a future deadline', async t => {
    const f = await fixture(t);
    const path = platform + '/invoices';
    const base = { shopId: f.shopId, planId: f.data.plans.pro._id, billingCycle: 'monthly' };
    assert.equal((await f.admin.unsafePost(path, base)).status, 403);
    await f.elevate();
    for (const patch of [{ amount: 0 }, { amount: 12.123 }, { amount: 1 }, { planName: 'Starter' },
        { planSlug: 'starter' }, { dueDate: new Date(0) }, { dueDate: 'invalid' }, { billingCycle: 'weekly' }]) {
        assert.equal((await f.admin.unsafePost(path, { ...base, ...patch })).status, 400);
    }
    assert.equal(await Invoice.countDocuments(), 0);
    const created = await f.admin.unsafePost(path, base);
    assert.equal(created.status, 201, created.text);
    const invoice = await Invoice.findOne({ shopId: f.shopId });
    assert.ok(invoice.dueDate > new Date());
    assert.equal(invoice.planName, 'Pro');
    assert.equal(invoice.amountPaisa, 399900);
    assert.equal(invoice.planRevision, f.data.plans.pro.configRevision);
});

test('submitted invoice is frozen and changed receipt, price or cycle cannot authorize a payment', async t => {
    const f = await fixture(t);
    const { invoiceId, paymentId, path, data } = await f.payment();
    assert.equal((await f.vendor.unsafePost(path, { ...data, senderNumber: 'changed' })).status, 400);
    await f.elevate();
    const old = await Invoice.findById(invoiceId).lean();
    for (const patch of [{ amount: 10 }, { notes: 'change' }, { dueDate: new Date(Date.now() + day) }]) {
        assert.equal((await f.admin.unsafePatch(platform + '/invoices/' + invoiceId, patch)).status, 409);
    }
    assert.deepEqual(await Invoice.findById(invoiceId).lean(), old);
    await Invoice.collection.updateOne({ _id: old._id }, { $set: { billingCycle: 'yearly' } });
    await assert.rejects(verifyManualPayment({ paymentId }), /terms no longer match/);
    assert.equal((await Payment.findById(paymentId)).status, 'pending');
    assert.equal((await f.read()).paymentReviewStatus, 'pending_approval');
});

test('audit write failure rolls back a versioned extension and its shop projection', async t => {
    const f = await fixture(t);
    const term = await f.read();
    const before = await Shop.findById(f.shopId).lean();
    const fault = t.mock.method(Audit, 'create', async () => { throw new Error('Synthetic audit fault'); });
    await assert.rejects(f.act(term, 'extend', { days: 7 }), /Synthetic audit fault/);
    fault.mock.restore();
    assert.deepEqual((await f.read()).toObject(), term.toObject());
    assert.deepEqual(await Shop.findById(f.shopId).lean(), before);
});

test('price revision between submission and review holds original immutable terms', async t => {
    const f = await fixture(t);
    const { invoiceId, paymentId } = await f.payment();
    const before = await Invoice.findById(invoiceId).lean();
    const term = (await f.read()).toObject();
    await VendorPlan.updateOne({ slug: 'pro' }, { $inc: { configRevision: 1, monthlyPrice: 1 } });
    await assert.rejects(verifyManualPayment({ paymentId }), /quote changed/);
    assert.deepEqual(await Invoice.findById(invoiceId).lean(), before);
    assert.deepEqual((await f.read()).toObject(), term);
    assert.equal((await Payment.findById(paymentId)).status, 'pending');
});

test('payment review cannot replace a scheduled downgrade or its retained-product choices', async t => {
    const f = await fixture(t);
    const { invoiceId, paymentId } = await f.payment();
    const before = await Invoice.findById(invoiceId).lean();
    await Subscription.updateOne({ shopId: f.shopId }, { $set: {
        pendingPlanEffectiveAt: new Date(Date.now() + day), pendingPlanSlug: 'starter',
        'reconciliation.retainedProductIds': [f.data.products.productA.product._id]
    } });
    const term = (await f.read()).toObject();
    await assert.rejects(verifyManualPayment({ paymentId }), /scheduled change/);
    assert.deepEqual((await f.read()).toObject(), term);
    assert.deepEqual(await Invoice.findById(invoiceId).lean(), before);
    assert.equal((await Payment.findById(paymentId)).status, 'pending');
});
