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

const createWithProof = async (req, { proof, ...fields }) => {
    const ReturnRequest = require('../../models/ReturnRequest');
    const User = require('../../models/User');
    const Order = require('../../models/Order');
    const { saveWithEvidence } = require('../assets/resourceEvidence');
    const { shop_id: shopId, customer_id: ownerId, order_id: orderId } = fields;
    const active = { shop_id: shopId, order_id: orderId, isDeleted: false,
        status: { $in: ['Requested', 'Approved', 'Received'] } };
    const order = { _id: orderId, shop_id: shopId, customer: ownerId, status: 'Delivered', isDeleted: false };
    const invalid = () => { throw Object.assign(new Error('Return not available.'), { statusCode: 409 }); };
    if (!await User.exists({ _id: ownerId, shop_id: shopId, role: 'Customer' }) ||
        !await Order.exists(order) || await ReturnRequest.exists(active)) invalid();

    const request = new ReturnRequest(fields);
    await request.validate();
    return saveWithEvidence({
        req, shopId, ownerId, resourceId: request._id, purpose: 'return', files: proof
    }, async (session, files) => {
        // Competing requests for the same order serialize before the active check.
        const lock = await Order.updateOne(order, { $inc: { refundRevision: 1 } }, { session });
        if (!lock.matchedCount || await ReturnRequest.exists(active).session(session)) invalid();
        const metadata = files.map(({ assetId, sizeBytes, mimeType }) => ({ assetId, size: sizeBytes, mimeType }));
        request.proof = {
            images: metadata.filter(item => item.mimeType.startsWith('image/')),
            video: metadata.find(item => item.mimeType === 'video/mp4')
        };
        return request.save({ session });
    });
};

const withoutProof = row => {
    const { proof, ...safe } = row.toObject ? row.toObject() : row;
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
