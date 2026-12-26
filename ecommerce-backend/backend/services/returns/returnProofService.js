const parseMaybeJson = (value, fallback) => {
    if (value === undefined || value === null || value === '') return fallback;
    if (typeof value !== 'string') return value;
    try {
        return JSON.parse(value);
    } catch {
        return fallback;
    }
};

const buildProofFromFiles = (files = {}) => {
    const images = files.proofImages || [];
    const [video] = files.proofVideo || [];
    const invalid = message => { throw Object.assign(new Error(message), { statusCode: 400 }); };
    if (images.length < 1) invalid('At least one proof image is required.');
    if (images.length > 3) invalid('You can upload up to 3 proof images.');
    if (images.some(file => !file.buffer || file.size > 5 * 1024 * 1024)) invalid('Invalid image size.');
    return video ? [...images, video] : images;
};

const { createHash } = require('node:crypto');
const { ledger, admit, reject } = require('./claimLedger');
const { logAudit } = require('../auditLogService');
const { isDeepStrictEqual } = require('node:util');
const { buildReturnItems } = require('./refundValue');
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fingerprint = items => items.map(line => [String(line.productId), String(line.variantId), line.quantity]);
const createWithProof = async (req, { proof, ...fields }) => {
    const ReturnRequest = require('../../models/ReturnRequest');
    const User = require('../../models/User');
    const Order = require('../../models/Order');
    const { saveWithEvidence } = require('../assets/resourceEvidence');
    const { shop_id: shopId, customer_id: ownerId, order_id: orderId } = fields;
    const tracked = !!req.orderAccess;
    const provided = req.body.operationId;
    if (provided !== undefined && (typeof provided !== 'string' || !/^[A-Za-z0-9_-]{12,100}$/.test(provided))) {
        reject('A valid return operation ID is required.', 'RETURN_INPUT_INVALID', 400);
    }
    const actor = tracked ? 'tracking' : String(req.user._id);
    const input = digest([actor, ownerId, fields.reason, fields.customerNote, tracked ? '' : req.body.exceptionReason || '', fingerprint(fields.items),
        proof.map(file => [file.mimetype, createHash('sha256').update(file.buffer).digest('hex')])]);
    const operationKey = digest([shopId, orderId, ownerId, actor, provided || input]);
    const scope = { shop_id: shopId, order_id: orderId, customer_id: ownerId };
    const replay = async session => {
        const prior = await ReturnRequest.findOne({ ...scope, operationKey }).select('+inputDigest').session(session).lean();
        if (!prior) return null;
        if (prior.inputDigest !== input) reject('This operation was used with different details.', 'RETURN_INPUT_CONFLICT');
        if (!provided) reject('A return request is already submitted.', 'RETURN_ALREADY_SUBMITTED', tracked ? 400 : 409);
        return prior;
    };
    const orderScope = { _id: orderId, shop_id: shopId, customer: ownerId, isDeleted: false };
    const check = async (session, lock) => {
        if (!await User.exists({ _id: ownerId, shop_id: shopId, role: 'Customer' }).session(session)) {
            reject('Return not available.');
        }
        const prior = await replay(session);
        if (prior) return prior;
        const filter = { ...orderScope, status: 'Delivered', financeCorrectionHold: { $ne: true } };
        const order = lock ? await Order.findOneAndUpdate(filter, { $inc: { refundRevision: 1 } },
            { session, returnDocument: 'after' }).lean() : await Order.findOne(filter).lean();
        if (!order) reject('A delivered order without a correction hold is required.', 'RETURN_NOT_ALLOWED', tracked ? 400 : 409);
        const date = +new Date(order.shipping?.deliveredAt);
        const now = Date.now();
        if (!(date > 0 && date <= now)) reject('Check the original delivery date.');
        const late = now - date > 24 * 60 * 60 * 1000;
        if (late && tracked) reject('The return window has expired.', 'RETURN_NOT_ALLOWED', 400);
        if (late && !String(req.body.exceptionReason || '').trim()) {
            reject('Give a reason for accepting a late return.', 'RETURN_EXCEPTION_REASON_REQUIRED', 400);
        }
        if (lock) {
            const { decision } = require('../billing/orderAccess');
            if (!await decision(shopId, 'return', session)) reject('Return access changed.', 'ORDER_ACCESS_RESTRICTED', 403);
        }
        const lines = buildReturnItems(order, fields.items);
        if (!isDeepStrictEqual(fingerprint(lines), fingerprint(fields.items))) reject('The original order changed.');
        fields.items = lines;
        admit(order, fields, await ledger(order, session));
        return null;
    };
    const prior = await check(null, false);
    if (prior) return { request: prior, replayed: true };
    fields.operationKey = operationKey;
    fields.inputDigest = input;
    const request = new ReturnRequest(fields);
    await request.validate();
    try {
        const saved = await saveWithEvidence({
            req, shopId, ownerId, resourceId: request._id, purpose: 'return', files: proof
        }, async (session, files) => {
            // Abort staged assets for a racing duplicate. Returning a prior row
            // from this callback would commit files to an unbound resource.
            const racing = await check(session, true);
            if (racing) throw Object.assign(new Error('Concurrent replay'), { replay: racing });
            const metadata = files.map(({ assetId, sizeBytes, mimeType }) => ({ assetId, size: sizeBytes, mimeType }));
            const next = new ReturnRequest({ ...fields, _id: request._id, proof: {
                images: metadata.filter(item => item.mimeType.startsWith('image/')),
                video: metadata.find(item => item.mimeType === 'video/mp4')
            } });
            await next.save({ session });
            await logAudit({ req, shop_id: shopId, session, strict: true,
                action: tracked ? 'return.requested_by_customer' : 'return.created',
                entityType: 'ReturnRequest', entityId: next._id,
                after: { status: next.status, refundAmount: next.refund.amount },
                metadata: { orderId, exceptionReason: tracked ? '' : String(req.body.exceptionReason || '').trim().slice(0, 300) }
            });
            return next;
        });
        return { request: saved, replayed: false };
    } catch (error) {
        if (error.replay) return { request: error.replay, replayed: true };
        throw error;
    }
};

const withoutProof = row => {
    const { proof, operationKey, inputDigest, ...safe } = row.toObject ? row.toObject() : row;
    return safe;
};

const withProofLinks = async (req, row) => {
    const { linksFor } = require('../assets/resourceEvidence');
    const context = { shopId: row.shop_id, resourceId: row._id, purpose: 'return' };
    const images = await linksFor(req, context, row.proof?.images);
    const [video] = await linksFor(req, context, row.proof?.video ? [row.proof.video] : []);
    return { ...withoutProof(row), proof: { images, video } };
};

module.exports = { parseMaybeJson, buildProofFromFiles, createWithProof, withoutProof, withProofLinks };
