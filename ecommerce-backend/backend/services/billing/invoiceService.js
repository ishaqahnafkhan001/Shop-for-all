const Invoice = require('../../models/Invoice');
const Subscription = require('../../models/Subscription');
const { createHash, randomUUID } = require('node:crypto');
const { PLAN_ORDER } = require('../../config/subscriptionPlans');
const { parseTaka, toTaka } = require('../finance/money');
const { requirePurchasablePlan } = require('./billingPlanService');
const { getEffectivePlanRef } = require('./subscriptionAccessResolver');

const generateInvoiceNumber = () => 'INV-' + randomUUID().toUpperCase();

function amountInPaisa(value) {
    const amount = parseTaka(value);
    if (amount <= 0) throw new Error('A positive payment amount is required.');
    return amount;
}

function digestTerms(invoice) {
    return createHash('sha256').update(JSON.stringify([
        invoice._id, invoice.shopId, invoice.subscriptionId, invoice.planId, invoice.planSlug, invoice.planName,
        invoice.amountPaisa, invoice.amount, invoice.billingCycle, invoice.currency, invoice.dueDate,
        invoice.quoteVersion, invoice.planRevision, invoice.quotedAt, invoice.upgradeIntentId || null
    ])).digest('hex');
}

function assertPurchase(subscription, target) {
    const current = getEffectivePlanRef({ subscription });
    if (!current || !PLAN_ORDER.includes(target)) throw new Error('Subscription requires review.');
    if (subscription.pendingPlanEffectiveAt || subscription.cancelEffectiveAt || subscription.status === 'cancelled') {
        throw new Error('Resolve the scheduled change or cancellation before paying.');
    }
    if (PLAN_ORDER.indexOf(target) < PLAN_ORDER.indexOf(current)) {
        throw new Error('Schedule the downgrade and wait for it to take effect before purchasing.');
    }
    if (subscription.restrictions?.manual || subscription.restrictions?.security ||
        subscription.restrictions?.verification ||
        (subscription.status === 'suspended' && !subscription.restrictions?.billing)) {
        throw new Error('Independent subscription restriction requires review.');
    }
}

function payablePrice(plan, cycle) {
    if (!['monthly', 'yearly'].includes(cycle)) throw new Error('A supported billing cycle is required.');
    return amountInPaisa(cycle === 'yearly' ? plan.yearlyPrice : plan.monthlyPrice);
}

async function validateInvoice(invoice, subscription, { session = null, reviewing = false } = {}) {
    if (!subscription || String(invoice.subscriptionId) !== String(subscription._id) ||
        String(invoice.shopId) !== String(subscription.shopId)) throw new Error('Invoice ownership mismatch.');
    assertPurchase(subscription, invoice.planSlug);
    if (invoice.quoteVersion !== 1 || invoice.currency !== 'BDT' || !invoice.quotedAt ||
        !invoice.dueDate || !(invoice.dueDate > invoice.quotedAt) ||
        (!reviewing && invoice.dueDate <= new Date()) ||
        invoice.amountPaisa !== amountInPaisa(invoice.amount)) throw new Error('Invoice is expired or requires review.');
    const plan = await requirePurchasablePlan(invoice.planId, session, Boolean(session));
    if (plan.slug !== invoice.planSlug || plan.name !== invoice.planName ||
        plan.configRevision !== invoice.planRevision ||
        payablePrice(plan, invoice.billingCycle) !== invoice.amountPaisa) {
        throw new Error('The plan or quote changed. Request review before paying.');
    }
    return plan;
}

async function createInvoice({
    shopId, subscriptionId, planId, planName, planSlug, upgradeIntentId = null,
    billingCycle, amount, dueDate, notes = '', requestKey, session
}) {
    if (!shopId || !subscriptionId || !session?.inTransaction()) throw new Error('Subscription transaction required.');
    const subscription = await Subscription.findOne({ _id: subscriptionId, shopId }).session(session);
    if (!subscription) throw new Error('Subscription not found');
    if (subscription.paymentReviewStatus === 'pending_approval') throw new Error('Payment review in progress.');
    const plan = await requirePurchasablePlan(planId || planSlug || planName, session, true);
    if ((planName && planName !== plan.name) || (planSlug && planSlug !== plan.slug)) {
        throw new Error('Invoice label does not match the plan.');
    }
    assertPurchase(subscription, plan.slug);
    const amountPaisa = payablePrice(plan, billingCycle);
    if (amount !== undefined && amountInPaisa(amount) !== amountPaisa) throw new Error('Amount must match current price.');
    const quotedAt = new Date();
    const deadline = dueDate === undefined ? new Date(+quotedAt + 3 * 86400000) : new Date(dueDate);
    if (!(deadline > quotedAt)) throw new Error('A future invoice deadline is required.');
    const [invoice] = await Invoice.create([{
        shopId, subscriptionId, planId: plan._id, planName: plan.name, planSlug: plan.slug,
        quoteVersion: 1, planRevision: plan.configRevision, quotedAt,
        upgradeIntentId, invoiceNumber: generateInvoiceNumber(), requestKey,
        amountPaisa, amount: toTaka(amountPaisa), billingCycle, status: 'unpaid', dueDate: deadline, notes
    }], { session });
    subscription.lastInvoiceId = invoice._id;
    subscription.billingRevision += 1;
    await subscription.save({ session });
    return invoice;
}

function scopedInvoice(invoiceId, { shopId, session }) {
    if (!shopId || !invoiceId) throw new Error('Invoice not found');
    return Invoice.findOne({ _id: invoiceId, shopId }).session(session || null);
}

const markInvoiceSubmitted = async (invoiceId, options = {}) => {
    const invoice = await scopedInvoice(invoiceId, options);
    if (!invoice) throw new Error('Invoice not found');
    if (!['unpaid', 'rejected'].includes(invoice.status)) throw new Error('Only unpaid or rejected invoices can accept payment.');
    if (invoice.dueDate && invoice.dueDate < new Date()) throw new Error('Invoice has expired. Create a new invoice.');
    invoice.status = 'submitted';
    if (options.notes) invoice.notes = options.notes;
    await invoice.save({ session: options.session });
    return invoice;
};

const markInvoicePaid = async (invoiceId, options = {}) => {
    const invoice = await scopedInvoice(invoiceId, options);
    if (!invoice) throw new Error('Invoice not found');
    if (invoice.status === 'paid') return invoice;
    if (invoice.status !== 'submitted') {
        const error = new Error(`Invoice cannot be paid while it is ${invoice.status}.`);
        error.code = 'INVOICE_INVALID_STATE';
        error.statusCode = 409;
        throw error;
    }
    invoice.status = 'paid';
    invoice.paidAt = options.paidAt || new Date();
    if (options.notes) invoice.notes = options.notes;
    await invoice.save({ session: options.session });
    return invoice;
};

const rejectInvoice = async (invoiceId, options = {}) => {
    const invoice = await scopedInvoice(invoiceId, options);
    if (!invoice) throw new Error('Invoice not found');
    if (invoice.status === 'rejected') return invoice;
    if (invoice.status !== 'submitted') {
        const error = new Error(`Invoice cannot be rejected while it is ${invoice.status}.`);
        error.code = 'INVOICE_INVALID_STATE';
        error.statusCode = 409;
        throw error;
    }
    invoice.status = 'rejected';
    if (options.notes) invoice.notes = options.notes;
    await invoice.save({ session: options.session });
    return invoice;
};

const expireInvoice = async (invoiceId, options = {}) => {
    const invoice = await scopedInvoice(invoiceId, options);
    if (!invoice) throw new Error('Invoice not found');
    invoice.status = 'expired';
    await invoice.save({ session: options.session });
    return invoice;
};

module.exports = {
    digestTerms, amountInPaisa, validateInvoice, assertPurchase, payablePrice,
    generateInvoiceNumber,
    createInvoice,
    markInvoiceSubmitted,
    markInvoicePaid,
    rejectInvoice,
    expireInvoice
};
