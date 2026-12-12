const Invoice = require('../../models/Invoice');
const Subscription = require('../../models/Subscription');
const { calculatePlanPrice, getPlanSlug, normalizePlanName } = require('./billingPlanService');

const pad = (value) => String(value).padStart(2, '0');

const generateInvoiceNumber = () => {
    const now = new Date();
    const date = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
    const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.toUpperCase();
    return `INV-${date}-${suffix}`;
};

const createInvoice = async ({
    shopId,
    subscriptionId,
    planId = null,
    planName = '',
    planSlug = '',
    upgradeIntentId = null,
    billingCycle = 'monthly',
    amount,
    dueDate,
    notes = '',
    requestKey,
    session
}) => {
    if (!shopId || !subscriptionId) throw new Error('Subscription not found');
    const subscription = await Subscription.findOne({ _id: subscriptionId, shopId }).session(session || null);
    if (!subscription) throw new Error('Subscription not found');

    const finalAmount = amount ?? await calculatePlanPrice(planId || 'Starter', billingCycle);
    const finalPlanName = planName || normalizePlanName(planSlug || 'Starter');
    const finalPlanSlug = planSlug || getPlanSlug(finalPlanName);
    const [invoice] = await Invoice.create([{
        shopId,
        subscriptionId,
        planId,
        planName: finalPlanName,
        planSlug: finalPlanSlug,
        upgradeIntentId,
        invoiceNumber: generateInvoiceNumber(),
        requestKey,
        amount: Number(finalAmount || 0),
        billingCycle,
        status: 'unpaid',
        dueDate: dueDate || new Date(),
        notes
    }], { session });

    subscription.lastInvoiceId = invoice._id;
    await subscription.save({ session });

    return invoice;
};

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
    generateInvoiceNumber,
    createInvoice,
    markInvoiceSubmitted,
    markInvoicePaid,
    rejectInvoice,
    expireInvoice
};
