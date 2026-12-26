'use strict';

const Shop = require('../models/Shop');
const VendorVerification = require('../models/VendorVerification');
const { current, verificationBlocked } = require('../services/identity/access');

exports.blockVerificationSuspendedShop = async (req, res, next) => {
    try {
        const id = current(req)?.shopId;
        if (!id) return res.status(403).json({ code: 'SHOP_CONTEXT_REQUIRED' });
        const read = () => Promise.all([
            Shop.findById(id).select('createdAt verification suspensionReason restrictions isActive approvalStatus').lean(),
            VendorVerification.findOne({ shop_id: id }).select('status verificationDeadline').lean()
        ]);
        const [shop, record] = await read().catch(error => {
            if (error.name === 'VersionError') return read();
            throw error;
        });
        if (verificationBlocked(shop, record)) {
            return res.status(403).json({ success: false, code: 'VERIFICATION_REQUIRED',
                error: 'Store verification is required.' });
        }
        return next();
    } catch {
        return res.status(503).json({ error: 'Unable to verify store status' });
    }
};
