'use strict';

const mongoose = require('mongoose');
const Shop = require('../models/Shop');
const { hasPlatformPermission } = require('../config/platformPermissions');
const { runCriticalGovernanceAction } = require('../services/platformAuditOutboxService');
const { consistentBalance, validQuantity } = require('../services/inventoryQuantity');
const FinanceEntry = require('../models/FinanceEntry');
const finance = require('../services/finance/authority');

const revision = shop => shop.closureReview?.revision ?? 0;
const held = shop => shop.closureReview?.held === true;
const summary = shop => ({ shopId: shop._id, name: shop.shopName, revision: revision(shop), held: held(shop) });
const invalid = (res, status, error) => res.status(status).json({ success: false, error });
const task = (ref, reason) => {
    if (!(ref instanceof mongoose.Types.ObjectId)) throw Error('Review reference unavailable');
    return { ref, reason };
};

// Compare recorded fields only. Never open sealed evidence, infer settlement or
// use a clean page as authority to act. The finance ledger remains authoritative.
const agreementFields = ['amountPaisa', 'expectedPaisa', 'shippingPaisa', 'taxPaisa', 'refundRevision'];
const pairFields = 'operationId order_id revision kind actorId userId source currency returnId reverses snapshotHash ' +
    agreementFields.join(' ');
const objectId = value => value instanceof mongoose.Types.ObjectId;
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const operation = value => typeof value === 'string' &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);

function consistentPair(proposal, approval) {
    if (!approval || !objectId(proposal._id) || !objectId(approval.proposalId) ||
        !proposal._id.equals(approval.proposalId) || !objectId(proposal.order_id) ||
        !objectId(approval.order_id) || !proposal.order_id.equals(approval.order_id) ||
        !Number.isSafeInteger(proposal.revision) || proposal.revision < 1 ||
        !Number.isSafeInteger(approval.revision) || approval.revision !== proposal.revision + 1 ||
        proposal.kind !== approval.kind) return false;
    for (const field of ['actorId', 'userId']) {
        if (!objectId(proposal[field]) || !objectId(approval[field]) || proposal[field].equals(approval[field])) return false;
    }
    if (proposal.source !== 'manual' || approval.source !== 'manual' ||
        proposal.currency !== 'BDT' || approval.currency !== 'BDT' ||
        !digest(proposal.referenceHash) || !digest(proposal.evidenceHash) ||
        !digest(proposal.snapshotHash) || proposal.snapshotHash !== approval.snapshotHash ||
        proposal.reverses !== approval.reverses) return false;
    for (const field of agreementFields) {
        if (!Number.isSafeInteger(proposal[field]) || proposal[field] < 0 || proposal[field] !== approval[field]) return false;
    }
    if (proposal.kind === 'refund') {
        return proposal.reverses == null && objectId(proposal.returnId) && objectId(approval.returnId) &&
            proposal.returnId.equals(approval.returnId);
    }
    if (proposal.returnId != null || approval.returnId != null) return false;
    if (proposal.kind === 'reversal') return operation(proposal.reverses);
    if (proposal.kind === 'correction') return typeof proposal.reverses === 'string' && /^[a-f0-9]{24}$/.test(proposal.reverses);
    return ['collection', 'remittance'].includes(proposal.kind) && proposal.reverses == null;
}

async function proposalsForReview(shopId, page) {
    const ids = page.map(row => row.operationId).filter(operation);
    if (!ids.length) return page;
    const approvals = await FinanceEntry.find({ shop_id: shopId, event: 'approval',
        operationId: { $in: ids } })
        .select(pairFields + ' proposalId').limit(page.length + 1)
        .readConcern('majority').maxTimeMS(3000).lean();
    const linked = new Map(approvals.map(row => [row.operationId, row]));
    if (linked.size !== approvals.length || approvals.length > page.length) throw Error('Conflicting approvals');
    return page.filter(proposal => !consistentPair(proposal, linked.get(proposal.operationId)));
}

// The page size bounds returned rows. It cannot bound documents examined by MongoDB.
// Reviewers see reference identifiers and coarse reasons only. A result never
// authorizes retry, proof access, cleanup, or a change to a financial record.
const lanes = {
    checkout: [require('../models/CheckoutAttempt'), { state: 'pending' },
        'orderId reconcileAfter reviewReason', row => ({
            ref: row.orderId, reason: row.reviewReason ? 'Review required' : 'Outcome pending' })],
    stock: [require('../models/Product'), {}, 'variants._id variants.stock variants.inventory.reservedStock', row => {
        const variants = row.variants;
        if (!Array.isArray(variants) || !variants.length || variants.some(v => !v?._id || !consistentBalance(v)) ||
            new Set(variants.map(v => String(v._id))).size !== variants.length) {
            return { ref: row._id, reason: 'Variant balance needs review' };
        }
        return variants.some(v => v.inventory.reservedStock > 0) ? { ref: row._id, reason: 'Verify reservation owner' } : null;
    }],
    history: [require('../models/InventoryLog'), {}, 'productId variantId change beforeStock afterStock idempotencyKey',
        row => !row.productId || !row.variantId || !Number.isSafeInteger(row.change) ||
            !validQuantity(row.beforeStock) || !validQuantity(row.afterStock) ||
            row.beforeStock + row.change !== row.afterStock || !row.idempotencyKey
            ? { ref: row._id, reason: 'Verify original movement and balance' } : null],
    adjustments: [require('../models/InventoryMutation'),
        { $or: [{ status: 'processing' }, { requestFingerprint: { $in: [null, ''] } }] }, 'status',
        row => ({ ref: row._id, reason: row.status === 'processing' ? 'Unsettled adjustment' : 'Verify historical adjustment' })],
    shipment: [require('../models/ShipmentIntent'), { active: true, state: { $nin: ['cancelled', 'delivered', 'confirmed_failed'] } },
        'orderId state', row => ({ ref: row.orderId, reason: row.state }), 'platform.shipping.view'],
    finance: [FinanceEntry, { event: 'hold' }, 'order_id',
        row => ({ ref: row.order_id, reason: 'Recorded financial dispute' }), '*'],
    proposals: [FinanceEntry, { event: 'proposal' }, pairFields + ' referenceHash evidenceHash',
        row => task(row.order_id, 'Check proposal and approval in the finance ledger'), '*'],
    payments: [require('../models/PaymentTransaction'), { status: 'pending' }, '_id',
        row => task(row._id, 'Pending billing review'), '*', 'shopId'],
    // refreshCampaignCounts skips cancellations, so even a zero can hide an unresolved handoff.
    campaigns: [require('../models/CustomerEmailCampaign'), { $or: [
        { status: { $in: ['preparing', 'queued', 'sending', 'needs_attention', 'cancelled'] } }, { uncertainCount: { $gt: 0 } }
    ] }, '_id', row => task(row._id, 'Check campaign delivery status'), '*', 'shopId'],
    returns: [require('../models/ReturnRequest'), { isDeleted: false, status: { $in: ['Requested', 'Approved', 'Received'] } },
        'status', row => ({ ref: row._id, reason: row.status }), '*'],
    plan: [require('../models/Subscription'), { $or: [
        { 'planWork.status': 'failed' }, { 'reconciliation.status': 'failed' }
    ] }, 'planWork.stage',
        row => ({ ref: row._id, reason: 'Review the failed page in Plan reconciliation progress' }), null, 'shopId'],
    spending: [require('../models/AiGenerationRequest'), { $or: [
        { providerOutcome: 'unknown' }, { 'attempts.outcome': 'unknown' }, { status: { $in: ['reserving','in_progress','outcome_ready'] } }
    ] }, 'providerOutcome', row => ({ ref: row._id, reason: 'Reconcile provider exposure' }), '*', 'shopId'],
    evidence: [require('../models/PrivateAsset'), { state: { $in: ['committed','abandoned','revoked','staged'] } }, 'resourceId state stagedUntil',
        row => ({ ref: row.resourceId, reason: row.state === 'abandoned' ||
            (row.state === 'staged' && row.stagedUntil <= new Date()) ? 'Check orphan references' : 'Retention review' }), 'compliance.documents.view'],
    orders: [require('../models/Order'), { status: { $nin: ['Delivered', 'Cancelled', 'Returned'] } }, 'status',
        row => ({ ref: row._id, reason: row.status })],
    jobs: [require('../models/Job'), { status: { $in: ['queued','failed','running','dead'] } }, 'status',
        row => ({ ref: row._id, reason: row.status }), 'workers.jobs.view']
};

exports.review = async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
        const { shopId } = req.params;
        const { lane = 'orders', after } = req.query;
        if (!mongoose.isObjectIdOrHexString(shopId) || typeof lane !== 'string' || !Object.hasOwn(lanes, lane)) {
            return invalid(res, 400, 'Supply a shop and a supported review area.');
        }
        const [model, match, fields, summarize, permission, tenant = 'shop_id'] = lanes[lane];
        if (permission && !hasPlatformPermission(req.user.role, permission)) return invalid(res, 403, 'Review permission required.');
        if (lane === 'proposals') await finance.authorize(finance.principal(req));
        const cursor = lane === 'checkout' ? /^[a-f0-9]{64}$/ : /^[a-f0-9]{24}$/;
        if (after !== undefined && (typeof after !== 'string' || !cursor.test(after))) return invalid(res, 400, 'Invalid cursor.');
        const shop = await Shop.findById(shopId).select('shopName +closureReview.held +closureReview.revision').lean();
        if (!shop) return invalid(res, 404, 'Shop not found.');
        const rows = await model.find({ [tenant]: shopId, ...match, ...(after ? { _id: { $gt: after } } : {}) })
            .sort({ _id: 1 }).limit(26).select(fields).readConcern('majority').maxTimeMS(3000).lean();
        const page = rows.slice(0, 25);
        const review = lane === 'proposals' ? await proposalsForReview(shopId, page) : page;
        res.json({ success: true, data: { ...summary(shop), lane, scanned: page.length,
            next: rows.length > 25 ? page.at(-1)._id : null, items: review.map(summarize).filter(Boolean) } });
    } catch (error) {
        if (error.code === 'FINANCE_FORBIDDEN' && error.status === 403) return invalid(res, 403, 'Finance review permission required.');
        invalid(res, 503, 'Recovery list unavailable. No disposition was made.');
    }
};

exports.orderHold = async (req, res) => {
    const { shopId } = req.params;
    const { expectedVersion, hold, reason } = req.body;
    if (!mongoose.isObjectIdOrHexString(shopId) || !Number.isSafeInteger(expectedVersion) || expectedVersion < 0 ||
        typeof hold !== 'boolean' || typeof reason !== 'string' || reason.trim().length < 3 || reason.length > 500) {
        return invalid(res, 400, 'Current review revision, order hold decision and reason are required.');
    }
    try {
        const shop = await runCriticalGovernanceAction({
            mutate: async session => {
                // Same document as the purchase transaction's write fence.
                const current = await Shop.findOneAndUpdate({
                    _id: shopId, 'closureReview.held': hold ? { $in: [false, null] } : true,
                    'closureReview.revision': expectedVersion || { $in: [0, null] }
                }, { $set: { 'closureReview.held': hold }, $inc: { 'closureReview.revision': 1, __v: 1 } },
                { session, returnDocument: 'after', projection: { shopName: 1, closureReview: 1 } }).lean();
                if (!current) throw Object.assign(new Error('Order hold changed.'), { conflict: true });
                return current;
            },
            audit: updated => ({ req, shop_id: updated._id, action: hold ? 'shop.orders_held' : 'shop.orders_released',
                entityType: 'Shop', entityId: updated._id, reason: reason.trim(),
                message: hold ? 'Paused new orders for closure review' : 'Released the closure review order hold',
                metadata: { revision: expectedVersion + 1 } })
        });
        res.json({ success: true, outcome: 'completed', data: summary(shop) });
    } catch (err) {
        invalid(res, err.conflict ? 409 : 503, 'Order hold unconfirmed. Refresh before taking further action.');
    }
};
