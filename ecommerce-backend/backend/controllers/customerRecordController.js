'use strict';

const mongoose = require('mongoose');
const User = require('../models/User');
const Order = require('../models/Order');
const { facts } = require('../services/finance/facts');
const { add } = require('../services/finance/money');
const { logAudit } = require('../services/auditLogService');

function scope(req) {
    if (![req.tenantId, req.params.id].every(id => mongoose.isObjectIdOrHexString(id))) return null;
    return { _id: req.params.id, shop_id: req.tenantId, role: 'Customer' };
}

const missing = res => res.status(404).json({ success: false, error: 'Customer not found.' });

exports.updateLabel = async (req, res) => {
    const filter = scope(req);
    if (!filter) return missing(res);
    const { label, expectedRevision } = req.body || {};
    if (req.bodyFieldsRemoved || typeof label !== 'string' || label.length > 80 ||
        /\p{Cc}/u.test(label) || !Number.isSafeInteger(expectedRevision) || expectedRevision < 0 ||
        expectedRevision >= Number.MAX_SAFE_INTEGER || Object.keys(req.body).length !== 2) {
        return res.status(400).json({ success: false, error: 'Provide a single-line label of up to 80 characters and its revision.' });
    }
    try {
        const result = await User.updateOne({
            ...filter,
            customerLabelRevision: expectedRevision === 0 ? { $in: [null, 0] } : expectedRevision
        }, { $set: { customerLabel: label.trim() }, $inc: { customerLabelRevision: 1 } }, { runValidators: true });
        if (!result.matchedCount) {
            if (!await User.exists(filter)) return missing(res);
            return res.status(409).json({ success: false, error: 'This customer changed. Refresh before editing again.' });
        }
        await logAudit({ req, shop_id: req.tenantId, action: 'customer.label_updated',
            entityType: 'User', entityId: filter._id, after: { revision: expectedRevision + 1 } }).catch(() => {});
        return res.json({ success: true, data: { label: label.trim(), revision: expectedRevision + 1 } });
    } catch {
        return res.status(500).json({ success: false, error: 'Check the customer record before retrying.' });
    }
};

// Match an exact order owner, never an email address, alias, phone or name.
// Only return totals and states. No payment proof or identity data leaves this query.
exports.purchases = async (req, res) => {
    const filter = scope(req);
    if (!filter) return missing(res);
    const page = Number(req.query.page || 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000) {
        return res.status(400).json({ success: false, error: 'Invalid page.' });
    }
    try {
        const buyer = await User.findOne(filter).select('_id shop_id').lean();
        if (!buyer) return missing(res);
        const limit = 10;
        const query = { customer: buyer._id, shop_id: buyer.shop_id, isDeleted: false };
        const [total, rows] = await Promise.all([
            Order.countDocuments(query),
            Order.find(query).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit)
                .select('shop_id customer items pricing promotion shipping.cost payment.method payment.status ' +
                    'payment.codLiabilityPaisa +payment.verifiedCollection acceptedPricing status createdAt ' +
                    'financeRevision financeCorrectionHold').lean()
        ]);

        // Payment.status is a legacy label. Only reviewed ledger entries count
        // toward spend. Bound reconciliation work to the displayed page.
        let paidPaisa = 0;
        const orders = [];
        for (const row of rows) {
            let totalPaisa = null;
            try {
                const state = await facts(row);
                totalPaisa = state.totalPaisa;
                if (state.held || (row.payment.status === 'Paid' && !state.collectedPaisa)) {
                    paidPaisa = null;
                } else if (paidPaisa !== null) {
                    paidPaisa = add(paidPaisa, state.collectedPaisa - state.refundedPaisa);
                }
            } catch {
                // Missing snapshots, finance holds or unverified evidence must
                // never become an apparent zero balance or leak private details.
                paidPaisa = null;
            }
            orders.push({ id: row._id, createdAt: row.createdAt, status: row.status,
                paymentStatus: row.payment.status, totalPaisa });
        }
        return res.json({ success: true, data: { total, page, pages: Math.ceil(total / limit), paidPaisa, orders } });
    } catch {
        return res.status(500).json({ success: false, error: 'Could not load purchase history.' });
    }
};
