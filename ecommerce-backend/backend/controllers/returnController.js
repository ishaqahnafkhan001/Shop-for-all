const boundedTransaction = require('../services/boundedTransaction');
const { receiveReturnInventory } = require('../services/returns/returnSettlementService');
const reportingCache = require('../services/cacheService');
const refundValue = require('../services/returns/refundValue');
const { ledger, unclaimedItems, refreshEstimates, reject, physical, settled } = require('../services/returns/claimLedger');
const { assertClosable } = require('../services/returns/financeRefund');
const mongoose = require('mongoose');
const ReturnRequest = require('../models/ReturnRequest');
const Order = require('../models/Order');
const { logAudit } = require('../services/auditLogService');
const { createNotification } = require('../services/notificationService');
const { buildPagination } = require('../utils/pagination');
const {
    normalizePage,
    normalizeLimit,
    normalizeSearch,
    escapeRegex,
    parseDate
} = require('../utils/listQuery');
const { enqueueLowStockAlertsForLogs } = require('../services/inventoryLowStockAlertService');
const {
    parseMaybeJson,
    createWithProof,
    withoutProof,
    withProofLinks,
    buildProofFromFiles
} = require('../services/returns/returnProofService');

const VALID_TRANSITIONS = {
    Requested: ['Approved', 'Rejected', 'Cancelled'],
    Approved: ['Received', 'Rejected', 'Cancelled'],
    Received: ['Closed'],
    Refunded: ['Closed'],
    Rejected: ['Closed'],
    Cancelled: [],
    Closed: []
};

const RETURN_STATUSES = new Set(Object.keys(VALID_TRANSITIONS));
const RETURN_SORT_MAP = Object.freeze({
    newest: { createdAt: -1, _id: -1 },
    oldest: { createdAt: 1, _id: 1 },
    status_asc: { status: 1, createdAt: -1 }
});

const isObjectId = (value) => mongoose.Types.ObjectId.isValid(String(value || ''));

const assertUnsettled = request => {
    if (request.status === 'Refunded' || request.refund?.status === 'Refunded' ||
        request.refund?.financialFactId || request.refund?.refundedAt) {
        throw Object.assign(new Error('A completed refund is locked. Contact support if a correction is needed.'), { statusCode: 409 });
    }
};

exports.getReturns = async (req, res) => {
    try {
        const shopId = req.tenantId;
        const page = normalizePage(req.query.page);
        const limit = normalizeLimit(req.query.limit, 25);
        const skip = (page - 1) * limit;
        const query = { shop_id: shopId, isDeleted: false };
        const sort = RETURN_SORT_MAP[req.query.sort] || RETURN_SORT_MAP.newest;

        if (RETURN_STATUSES.has(req.query.status)) query.status = req.query.status;
        if (req.query.orderId && isObjectId(req.query.orderId)) query.order_id = req.query.orderId;
        const search = normalizeSearch(req.query.search || req.query.orderSearch || '');
        if (search) {
            const regex = new RegExp(escapeRegex(search), 'i');
            query.$or = [
                { reason: regex },
                { customerNote: regex },
                { 'items.title': regex },
                { 'items.sku': regex }
            ];
            if (isObjectId(search)) query.$or.push({ order_id: search });
        }
        const dateFrom = parseDate(req.query.dateFrom);
        const dateTo = parseDate(req.query.dateTo);
        if (dateFrom || dateTo) {
            query.createdAt = {};
            if (dateFrom) query.createdAt.$gte = dateFrom;
            if (dateTo) {
                const inclusiveEnd = new Date(dateTo);
                inclusiveEnd.setHours(23, 59, 59, 999);
                query.createdAt.$lte = inclusiveEnd;
            }
        }

        const [returns, total] = await Promise.all([
            ReturnRequest.find(query)
                .populate({ path: 'order_id', match: { shop_id: shopId, isDeleted: false }, select: 'status pricing.total createdAt' })
                .populate({ path: 'customer_id', match: { shop_id: req.tenantId, role: 'Customer' }, select: 'fullName email phone' })
                .sort(sort)
                .skip(skip)
                .limit(limit)
                .lean(),
            ReturnRequest.countDocuments(query)
        ]);

        res.status(200).json({
            success: true,
            data: returns.map(withoutProof),
            pagination: buildPagination({ total, page, limit })
        });
    } catch (err) {
        console.error('Get returns error:', err);
        res.status(500).json({ success: false, error: 'Failed to load return requests' });
    }
};

exports.getReturnById = async (req, res) => {
    try {
        const request = await ReturnRequest.findOne({
            _id: req.params.id,
            shop_id: req.tenantId,
            isDeleted: false
        })
            .populate({ path: 'order_id', match: { shop_id: req.tenantId, isDeleted: false } })
            .populate({ path: 'customer_id', match: { shop_id: req.tenantId, role: 'Customer' }, select: 'fullName email phone' })
            .lean();

        if (!request) {
            return res.status(404).json({ success: false, error: 'Return request not found' });
        }

        res.set('Cache-Control', 'no-store, private');
        res.status(200).json({ success: true, data: await withProofLinks(req, request) });
    } catch (err) {
        console.error('Get return detail error:', err);
        res.status(500).json({ success: false, error: 'Failed to load return request' });
    }
};

const tx = { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, timeoutMS: 12000 };
const failure = (res, err) => {
    if (err.claimError || err.statusCode === 409 || err.code === 'COLLECTION_HOLD') {
        const code = err.code || 'RETURN_REVIEW_REQUIRED';
        const status = err.statusCode || 409;
        const outcome = ['RETURN_REVIEW_REQUIRED', 'COLLECTION_HOLD'].includes(code)
            ? 'reconciliation_required' : status === 409 ? 'conflict' : 'rejected';
        return res.status(status).json({ success: false, code, outcome,
            error: err.claimError ? err.message : 'Review the return history before proceeding.' });
    }
    if ([400, 404].includes(err.statusCode) || ['ValidationError','CastError'].includes(err.name)) {
        return res.status(err.statusCode || 400).json({ success: false, outcome: 'rejected', error: 'Check the return details and retry.' });
    }
    return res.status(503).json({ success: false, outcome: 'uncertain', error: 'Return outcome unknown. Refresh before retrying.' });
};
const requireRevision = (row, version) => {
    if (version === undefined && !row.operationKey) return; // older, pre-reservation records
    if (!Number.isSafeInteger(version) || version !== (row.__v || 0)) {
        reject('This return changed. Refresh and review its current status.', 'RETURN_VERSION_CONFLICT');
    }
};

exports.returnAvailability = async (req, res) => {
    try {
        const order = await Order.findOne({ _id: req.params.orderId, shop_id: req.tenantId,
            isDeleted: false, status: 'Delivered', financeCorrectionHold: { $ne: true } }).lean();
        if (!order) reject('Return not available.', 'RETURN_NOT_FOUND', 404);
        const state = await ledger(order);
        return res.set('Cache-Control', 'private, no-store').json({ success: true, data: {
            orderId: order._id, items: unclaimedItems(order, state.remaining),
            late: Date.now() - +new Date(order.shipping?.deliveredAt) > 24 * 60 * 60 * 1000
        } });
    } catch (error) { return failure(res, error); }
};

exports.createReturn = async (req, res) => {
    try {
        const shopId = req.tenantId;
        const { orderId, reason, customerNote } = req.body;
        const items = parseMaybeJson(req.body.items, req.body.items);
        const proof = buildProofFromFiles(req.files || {});

        if (!mongoose.isObjectIdOrHexString(orderId) || typeof reason !== 'string' || !reason.trim() ||
            (req.body.items !== undefined && (!Array.isArray(items) || items.length === 0)) ||
            (req.body.exceptionReason !== undefined && (typeof req.body.exceptionReason !== 'string' ||
                req.body.exceptionReason.length > 300))) {
            return res.status(400).json({ success: false, outcome: 'rejected', error: 'Check order ID, reason and requested units.' });
        }

        const order = await Order.findOne({
            _id: orderId,
            shop_id: shopId,
            isDeleted: false
        }).lean();

        if (!order) {
            return res.status(404).json({ success: false, error: 'Order not found' });
        }

        const returnItems = refundValue.buildReturnItems(order, items);
        const refundAmount = refundValue.total(returnItems);

        const { request, replayed } = await createWithProof(req, {
            shop_id: shopId,
            order_id: order._id,
            customer_id: order.customer,
            items: returnItems,
            reason,
            customerNote: customerNote || '',
            proof,
            requestedBy: req.user?._id,
            updatedBy: req.user?._id,
            refund: {
                status: 'Pending',
                amount: refundAmount
            }
        });

        if (!replayed) await createNotification({
            shop_id: shopId, type: 'return', title: 'Return request created',
            message: 'A return was created for order #' + String(order._id).slice(-6).toUpperCase() + '.',
            entityType: 'ReturnRequest', entityId: request._id, severity: 'warning'
        });

        res.status(replayed ? 200 : 201).json({ success: true,
            outcome: replayed ? 'already_completed' : 'completed', data: withoutProof(request) });
    } catch (err) { return failure(res, err); }
};

exports.updateReturnStatus = async (req, res) => {
    const session = await mongoose.startSession();

    try {
        const { status, note } = req.body;
        let request, before, restored, restoredLogs;
        await boundedTransaction(session, async () => {
            request = await ReturnRequest.findOne({
                _id: req.params.id,
                shop_id: req.tenantId,
                isDeleted: false
            }).select('+operationKey').session(session);

            if (!request) {
                throw Object.assign(new Error('Return request not found'), { statusCode: 404 });
            }

            requireRevision(request, req.body.expectedVersion);
            if (!VALID_TRANSITIONS[request.status]?.includes(status) && !(status === 'Received' && request.status === 'Received' && !request.receivedAt && !request.inventoryRestoredAt)) {
                throw Object.assign(new Error(`Cannot change return from ${request.status} to ${status}`), { statusCode: 400 });
            }

            before = { status: request.status, internalNote: request.internalNote };
            if (status === 'Closed') await assertClosable(request, session);
            let order;
            if (['Approved', 'Cancelled', 'Rejected'].includes(status)) {
                if (physical(request) || settled(request)) reject('This return has a recorded receipt or refund.');
                order = await Order.findOneAndUpdate({ _id: request.order_id,
                    shop_id: req.tenantId, customer: request.customer_id, isDeleted: false,
                    ...(status === 'Approved' ? { status: 'Delivered', financeCorrectionHold: { $ne: true } } : {}) },
                { $inc: { refundRevision: 1 } }, { session, returnDocument: 'after' }).lean();
                if (!order) reject('Review the original order.');
                if (status === 'Approved') await ledger(order, session);
            }
            if (status !== 'Received') request.status = status;
            if (note !== undefined) request.internalNote = note;
            request.updatedBy = req.user?._id;

            restored = false;
            restoredLogs = [];
            if (status === 'Received') {
                const receipt = await receiveReturnInventory({ request, receiptItems: req.body.receiptItems, shopId: req.tenantId, userId: req.user?._id, session });
                restored = receipt.restored; restoredLogs = receipt.logs;
            }
            request.increment();
            await request.save({ session });
            if (status === 'Received' && request.operationKey) {
                order = await Order.findOne({ _id: request.order_id, shop_id: req.tenantId,
                    customer: request.customer_id, financeCorrectionHold: { $ne: true } }).session(session).lean();
                if (!order) reject('Review the original order.');
            }
            if (order) await refreshEstimates(order, session);
            await logAudit({ req, session, strict: true, shop_id: req.tenantId, action: 'return.status_updated',
                entityType: 'ReturnRequest', entityId: request._id, before: { status: before.status },
                after: { status: request.status, inventoryRestored: restored } });
        }, tx);
        await Promise.allSettled([
            reportingCache.delPattern('admin:dashboard-overview:' + req.tenantId + ':*'),
            enqueueLowStockAlertsForLogs(restoredLogs),
            createNotification({
                shop_id: req.tenantId,
                type: 'return',
                title: 'Return status updated',
                message: `Return #${String(request._id).slice(-6).toUpperCase()} is now ${request.status}.`,
                entityType: 'ReturnRequest',
                entityId: request._id,
                severity: request.status === 'Rejected' ? 'warning' : 'info'
            })
        ]);

        res.status(200).json({ success: true, outcome: 'completed', message: 'Return status updated', data: withoutProof(request) });
    } catch (err) {
        if (session.inTransaction()) await session.abortTransaction();
        // Validation failures and aborted transactions are definitive.
        if (err.claimError || err.statusCode || err.hasErrorLabel?.('UnknownTransactionCommitResult') ||
            err.name?.startsWith('Mongo') || err.code === 'COLLECTION_HOLD') return failure(res, err);
        res.status(400).json({ success: false, outcome: 'rejected', error: 'Return update rolled back. Check the return details.' });
    } finally {
        session.endSession();
    }
};

// Preserve the old endpoint for a stable denial without accepting payment
// references, notes, manually selected statuses or any other evidence.
exports.updateReturnRefund = async (req, res) => {
    try {
        const request = await ReturnRequest.findOne({
            _id: req.params.id, shop_id: req.tenantId, isDeleted: false
        }).select('status refund.status refund.financialFactId refund.refundedAt').lean();
        if (!request) return res.status(404).json({ success: false, error: 'Return request not found' });
        assertUnsettled(request);
        return res.status(400).json({ success: false, code: 'FINANCE_APPROVAL_REQUIRED',
            error: 'Refunds require verified collection, review of the paid value and two finance approvals.' });
    } catch (err) {
        const locked = err.statusCode === 409;
        return res.status(locked ? 409 : 400).json({ success: false,
            error: locked ? 'A completed refund is locked.' : 'Unable to review the refund.' });
    }
};

exports.updateReturn = async (req, res) => {
    try {
        const updates = {};
        for (const key of ['reason', 'customerNote', 'internalNote', 'resolution']) {
            if (req.body[key] !== undefined) updates[key] = req.body[key];
        }
        updates.updatedBy = req.user?._id;

        const request = await ReturnRequest.findOneAndUpdate(
            { _id: req.params.id, shop_id: req.tenantId, isDeleted: false },
            { $set: updates, $inc: { __v: 1 } },
            { returnDocument: 'after' }
        );

        if (!request) {
            return res.status(404).json({ success: false, error: 'Return request not found' });
        }

        await logAudit({
            req,
            shop_id: req.tenantId,
            action: 'return.updated',
            entityType: 'ReturnRequest',
            entityId: request._id,
            entityLabel: `Return #${String(request._id).slice(-6).toUpperCase()}`,
            after: updates
        });

        res.status(200).json({ success: true, message: 'Return request updated', data: withoutProof(request) });
    } catch (err) {
        console.error('Update return error:', err);
        res.status(500).json({ success: false, error: 'Failed to update return request' });
    }
};

exports.deleteReturns = async (req, res) => {
    try {
        const ids = Array.isArray(req.body?.ids) ? req.body.ids : [req.body?.id || req.query?.id];
        if (ids.length < 1 || ids.length > 50 || !ids.every(id => typeof id === 'string' && isObjectId(id)) ||
            new Set(ids).size !== ids.length) reject('Supply up to 50 unique return IDs.', 'INVALID_RETURN', 400);
        const shopId = req.tenantId;
        const data = await boundedTransaction(mongoose.connection, async session => {
            const requests = await ReturnRequest.find({ _id: { $in: ids }, shop_id: shopId })
                .sort({ order_id: 1, _id: 1 }).select('+operationKey').session(session);
            if (requests.length !== ids.length) reject('A return was not found.', 'RETURN_NOT_FOUND', 404);
            const removed = [], alreadyDeleted = [];
            for (const row of requests) {
                if (row.isDeleted) { alreadyDeleted.push(row._id); continue; }
                if (row.status !== 'Requested' || physical(row) || settled(row)) {
                    reject('Only requested returns without a receipt or settlement can be removed.', 'RETURN_VERSION_CONFLICT');
                }
                requireRevision(row, req.body?.versions?.[String(row._id)] ?? req.body?.expectedVersion);
                const order = await Order.findOneAndUpdate({ _id: row.order_id, shop_id: shopId,
                    customer: row.customer_id, isDeleted: false }, { $inc: { refundRevision: 1 } },
                    { session, returnDocument: 'after' }).lean();
                if (!order) reject('Review the original order.');
                row.isDeleted = true;
                row.updatedBy = req.user._id;
                row.increment();
                await row.save({ session });
                removed.push(row._id);
                await refreshEstimates(order, session);
            }
            if (removed.length) await logAudit({ req, session, strict: true, shop_id: shopId,
                action: 'return.deleted', entityType: 'ReturnRequest', severity: 'warning',
                metadata: { ids: removed, deletedCount: removed.length } });
            return { removed, alreadyDeleted, deletedCount: removed.length };
        }, tx);
        res.json({ success: true, outcome: data.deletedCount ? 'completed' : 'already_completed', data });
    } catch (err) { return failure(res, err); }
};
