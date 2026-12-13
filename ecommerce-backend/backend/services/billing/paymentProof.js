'use strict';

const { createHash } = require('node:crypto');

// Preserve the original submission encoding for existing receipts.
function receiptFingerprint({ shopId, invoiceId, provider, amountPaisa, transactionId, senderNumber,
    submittedBy, mime, bytes }) {
    return createHash('sha256')
        .update(JSON.stringify([String(shopId), String(invoiceId), provider, amountPaisa, transactionId,
            String(senderNumber || '').trim(), mime || null, submittedBy]))
        .update(bytes || '').digest('hex');
}

async function matchesPaymentProof(asset, bytes) {
    const Payment = require('../../models/PaymentTransaction');
    const { amountInPaisa, digestTerms } = require('./invoiceService');
    const payment = await Payment.findOne({
        _id: asset.resourceId, shopId: asset.shop_id, screenshotAssetId: String(asset._id)
    }).select('+receiptDigest').lean();
    if (!payment?.submittedBy || !payment.transactionId || !payment.receiptDigest ||
        receiptFingerprint({ ...payment, mime: asset.mime, bytes }) !== payment.receiptDigest) return false;
    const invoice = await require('../../models/Invoice').findOne({
        _id: payment.invoiceId, shopId: payment.shopId
    }).lean();
    if (!invoice?.currentPaymentId || invoice.currency !== 'BDT' ||
        payment.termsDigest !== digestTerms(invoice) ||
        String(payment.planId) !== String(invoice.planId) || payment.planSlug !== invoice.planSlug ||
        payment.planName !== invoice.planName || payment.amountPaisa !== invoice.amountPaisa ||
        amountInPaisa(payment.amount) !== payment.amountPaisa ||
        amountInPaisa(invoice.amount) !== invoice.amountPaisa) return false;

    const current = String(invoice.currentPaymentId) === String(payment._id);
    if (payment.status === 'pending') return current && invoice.status === 'submitted';
    if (['approved', 'verified'].includes(payment.status)) return current && invoice.status === 'paid';
    if (payment.status !== 'rejected') return false;
    // Rejection preserves the original receipt. A later attempt must still
    // belong to this exact shop, invoice and set of accepted terms.
    if (current) return ['rejected', 'expired', 'cancelled'].includes(invoice.status);
    return Boolean(await Payment.exists({
        _id: invoice.currentPaymentId, shopId: payment.shopId, invoiceId: invoice._id,
        termsDigest: payment.termsDigest, createdAt: { $gte: payment.createdAt }
    }));
}

module.exports = { receiptFingerprint, matchesPaymentProof };
