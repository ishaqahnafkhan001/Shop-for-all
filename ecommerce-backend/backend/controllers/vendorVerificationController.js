const mongoose = require('mongoose');
const Account = require('../models/Account');
const ShopMembership = require('../models/ShopMembership');
const { linked } = require('../services/identity/session');
const Shop = require('../models/Shop');
const User = require('../models/User');
const VendorVerification = require('../models/VendorVerification');
const cache = require('../services/cacheService');
const { invalidateTenantCache } = require('../middlewares/tenant');
const { logAudit } = require('../services/auditLogService');
const { logPlatformAudit } = require('../services/platformAuditLogService');
const { createNotification } = require('../services/notificationService');
const { saveWithEvidence } = require('../services/assets/resourceEvidence');
const {
    buildStatusPayload,
    ensureShopVerificationStatus,
    getDefaultDeadline,
    getOwnerRef,
    approveVerification,
    rejectVerification
} = require('../services/vendorVerificationService');
const {
    PURPOSES,
    createOtp,
    markOtpDeliveryFailed,
    verifyOtp
} = require('../services/otpService');
const { sendSms, SmsProviderError } = require('../services/sms/smsProviderService');
const { maskPhone, normalizeBDPhone } = require('../utils/phoneUtils');
const { syncShopVendorVerifiedFlag } = require('../services/verification/vendorVerificationStatusService');
const {
    DOCUMENT_TYPES,
    maskNidNumber,
    documentSummaries,
    issueVerificationAccess
} = require('../services/vendorVerificationPrivacyService');
const { serializeVerificationSummary } = require('../services/superAdmin/superAdminSerializers');
const {
    createAuditIntent,
    materializeAuditIntent,
    runCriticalGovernanceAction
} = require('../services/platformAuditOutboxService');

const isValidObjectId = (value) => mongoose.Types.ObjectId.isValid(value);
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

const escapeRegex = (value = '') => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const getPagination = (query = {}) => {
    const page = Math.max(parseInt(query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(query.limit, 10) || DEFAULT_LIMIT, 1), MAX_LIMIT);
    return { page, limit, skip: (page - 1) * limit };
};

const getSort = (query = {}) => {
    const allowed = ['createdAt', 'updatedAt', 'verificationDeadline', 'status'];
    const sortBy = allowed.includes(query.sortBy) ? query.sortBy : 'updatedAt';
    const sortOrder = String(query.sortOrder || 'desc').toLowerCase() === 'asc' ? 1 : -1;
    return { [sortBy]: sortOrder, _id: sortOrder };
};

const paginationPayload = ({ page, limit, total }) => ({
    page,
    limit,
    total,
    pages: Math.ceil(total / limit) || 1
});

const getVerificationSummary = async () => {
    const now = new Date();
    const soon = new Date(now.getTime() + (3 * 24 * 60 * 60 * 1000));
    const [
        pending,
        approved,
        rejected,
        suspendedByVerification,
        expiredDeadline,
        deadlineSoon
    ] = await Promise.all([
        VendorVerification.countDocuments({ status: 'pending' }),
        VendorVerification.countDocuments({ status: 'approved' }),
        VendorVerification.countDocuments({ status: 'rejected' }),
        Shop.countDocuments({ approvalStatus: 'Suspended', isActive: false, 'restrictions.verification': true }),
        VendorVerification.countDocuments({ status: { $ne: 'approved' }, verificationDeadline: { $lt: now } }),
        VendorVerification.countDocuments({ status: { $ne: 'approved' }, verificationDeadline: { $gte: now, $lte: soon } })
    ]);
    return { pending, approved, rejected, suspendedByVerification, expiredDeadline, deadlineSoon };
};

const invalidateShopCache = async (shop) => {
    if (!shop?._id) return;
    await Promise.all([
        shop.subdomain ? invalidateTenantCache(shop.subdomain) : Promise.resolve(),
        cache.del(`storefront:settings:${shop._id}`),
        cache.delPattern(`storefront:bootstrap:${shop._id}:*`)
    ]);
};

const getVerificationById = async (id) => {
    if (!isValidObjectId(id)) return null;
    return VendorVerification.findById(id)
        .select('+nidNumber +nidFrontUrl +nidBackUrl +nidDocuments.front +nidDocuments.back');
};

const validateDocumentType = (type) => (
    Object.values(DOCUMENT_TYPES).includes(type) ? type : null
);

exports.getVendorVerificationStatus = async (req, res) => {
    try {
        if (!req.tenantId) {
            return res.status(400).json({ success: false, error: 'Shop context is required' });
        }

        const { status, verification } = await ensureShopVerificationStatus(req.tenantId, { req, owner: req.user });
        if (req.user.role !== 'VendorAdmin') {
            status.documents = null;
            status.canSubmit = false;
        } else if (verification) {
            const record = await VendorVerification.findOne({ _id: verification._id, shop_id: req.tenantId })
                .select('nidName +nidNumber +nidDocuments.front +nidDocuments.back');
            if (record) status.documents = {
                nidName: record.nidName || '',
                nidNumber: maskNidNumber(record.nidNumber),
                ...documentSummaries(record)
            };
        }
        res.set('Cache-Control', 'no-store, private');
        res.status(200).json({ success: true, data: status });
    } catch (err) {
        console.error('Get vendor verification status error:', err);
        res.status(500).json({ success: false, error: 'Failed to load verification status' });
    }
};

exports.submitVendorVerification = async (req, res) => {
    try {
        if (!req.tenantId) {
            return res.status(400).json({ success: false, error: 'Shop context is required' });
        }

        const nidName = String(req.body.nidName || '').trim();
        const nidNumber = String(req.body.nidNumber || '').trim();
        const nidFrontFile = req.files?.nidFront?.[0] || null;
        const nidBackFile = req.files?.nidBack?.[0] || null;
        if (req.body.nidFrontUrl || req.body.nidBackUrl) {
            return res.status(400).json({ success: false, error: 'Upload both documents as files.' });
        }

        if (!nidName || !nidNumber) {
            return res.status(400).json({ success: false, error: 'NID name and number are required' });
        }

        if (!nidFrontFile || !nidBackFile) {
            return res.status(400).json({ success: false, error: 'NID front and back images are required' });
        }

        const { shop, verification } = await ensureShopVerificationStatus(req.tenantId, { req, owner: req.user });

        if (!shop || !verification) {
            return res.status(404).json({ success: false, error: 'Shop not found' });
        }

        if (verification.status === 'approved') {
            return res.status(400).json({ success: false, error: 'This shop is already verified' });
        }

        const previousStatus = verification.status;
        const ownerRef = getOwnerRef(req.user);
        verification.owner_id = ownerRef.owner_id;
        verification.ownerModel = ownerRef.ownerModel;
        verification.status = 'pending';
        verification.nidName = nidName;
        verification.nidNumber = nidNumber;
        verification.nidFrontUrl = '';
        verification.nidBackUrl = '';
        verification.submittedAt = new Date();
        verification.rejectionReason = '';
        verification.rejectedAt = null;
        verification.adminNote = '';
        verification.verificationDeadline = verification.verificationDeadline || shop.verification?.deadline || getDefaultDeadline(shop);

        shop.verification = {
            ...(shop.verification?.toObject ? shop.verification.toObject() : shop.verification || {}),
            status: 'pending',
            deadline: verification.verificationDeadline,
            approvedAt: null,
            suspendedAt: shop.verification?.suspendedAt || verification.suspendedAt || null
        };

        await saveWithEvidence({
            req, shopId: shop._id, resourceId: verification._id, purpose: 'verification',
            files: [nidFrontFile, nidBackFile]
        }, async (session, [front, back]) => {
            const metadata = file => ({ assetId: file.assetId, bytes: file.sizeBytes, uploadedAt: new Date() });
            verification.nidDocuments = { front: metadata(front), back: metadata(back) };
            verification.$where = { shop_id: shop._id, status: previousStatus };
            await verification.save({ session });
            await shop.save({ session });
        });
        await invalidateShopCache(shop);

        await Promise.all([
            logAudit({
                req,
                shop_id: shop._id,
                action: 'vendor_verification.submitted',
                entityType: 'VendorVerification',
                entityId: verification._id,
                entityLabel: shop.shopName,
                after: { status: 'pending' }
            }),
            createNotification({
                shop_id: shop._id,
                type: 'system',
                title: 'Verification submitted',
                message: 'Your NID verification was submitted and is waiting for Super Admin review.',
                entityType: 'VendorVerification',
                entityId: verification._id,
                severity: 'info'
            })
        ]);

        res.status(200).json({
            success: true,
            message: 'Verification submitted for review',
            data: buildStatusPayload({ shop, verification })
        });
    } catch (err) {
        res.status(400).json({ success: false, error: 'Failed to submit verification.' });
    }
};

exports.getVendorVerificationDocument = async (req, res) => {
    try {
        if (!req.tenantId) {
            return res.status(400).json({ success: false, error: 'Shop context is required' });
        }

        const type = validateDocumentType(req.params.type);
        if (!type) {
            return res.status(400).json({ success: false, error: 'Invalid document type' });
        }

        const verification = await VendorVerification.findOne({ shop_id: req.tenantId })
            .select('+nidFrontUrl +nidBackUrl +nidDocuments.front +nidDocuments.back');
        if (!verification) {
            return res.status(404).json({ success: false, error: 'Verification not found' });
        }

        const signed = await issueVerificationAccess({ req, verification, type });

        await logAudit({
            req,
            shop_id: req.tenantId,
            action: 'vendor_verification.document_viewed',
            entityType: 'VendorVerification',
            entityId: verification._id,
            entityLabel: `NID ${type}`,
            severity: 'info',
            metadata: { documentType: type }
        });

        res.set('Cache-Control', 'no-store, private');
        res.status(200).json({ success: true, url: signed.url, expiresAt: signed.expiresAt });
    } catch (err) {
        res.status(404).json({ success: false, error: 'Document unavailable.' });
    }
};

const phoneOwner = async (req, session = null) => {
    const actor = req.user;
    if (!actor?.accountId || !actor.membershipId || !req.tenantId || actor.role !== 'VendorAdmin') return null;
    const account = await Account.findById(actor.accountId).session(session);
    const user = await User.findById(actor._id || actor.id).session(session);
    const membership = await ShopMembership.findById(actor.membershipId).session(session);
    if (!account || !user || !membership || !linked(account, user, membership)
        || user.role !== 'VendorAdmin' || String(membership.shop_id) !== String(req.tenantId)
        || actor.sessionVersion !== (user.sessionVersion ?? 0)
        || actor.authRevision !== (account.authRevision ?? 0)
        || actor.membershipRevision !== (membership.authRevision ?? 0)) return null;
    const shop = await Shop.findById(membership.shop_id).session(session);
    if (!shop) return null;
    const phone = normalizeBDPhone(req.body.phone || account.phone || user.phone);
    const metadata = {
        shopId: String(shop._id), userId: String(user._id), accountId: String(account._id),
        membershipId: String(membership._id),
        version: [actor.authRevision, actor.sessionVersion, actor.membershipRevision, account.phoneVerifiedAt?.getTime() || 0].join('/')
    };
    return { account, user, shop, phone, metadata };
};

const invalidPhone = { success: false, error: 'Phone verification is unavailable for this number.' };

exports.sendVendorPhoneOtp = async (req, res) => {
    try {
        const owner = await phoneOwner(req);
        if (!owner?.phone) return res.status(400).json(invalidPhone);
        const { shop, phone, metadata } = owner;

        const result = await createOtp({
            identifier: phone,
            channel: 'sms',
            purpose: PURPOSES.vendorPhoneVerification,
            metadata
        });

        if (!result.success) {
            return res.status(429).json({
                success: false,
                code: result.code,
                error: result.error,
                retryAfterSeconds: result.retryAfterSeconds
            });
        }

        try {
            await sendSms({
                mobile: phone,
                message: `Your Scaleup phone verification code is ${result.otp}. It will expire in 5 minutes.`
            });
        } catch (error) {
            await markOtpDeliveryFailed({
                identifier: phone,
                purpose: PURPOSES.vendorPhoneVerification,
                metadata,
                otp: result.otp
            });
            throw error;
        }

        // Pending verification never replaces a previously verified number.
        await logAudit({
            req,
            shop_id: shop._id,
            action: 'vendor.phone_otp_sent',
            entityType: 'Shop',
            entityId: shop._id,
            entityLabel: maskPhone(phone),
            severity: 'info'
        });

        return res.status(200).json({
            success: true,
            message: 'Phone verification code sent',
            maskedPhone: maskPhone(phone),
            expiresAt: result.expiresAt,
            resendAvailableAt: result.resendAvailableAt
        });
    } catch (err) {
        console.error('Send vendor phone OTP error:', { code: err?.code || err?.name || 'OTP_ERROR' });
        return res.status(err instanceof SmsProviderError ? 502 : 500).json({
            success: false, error: 'Could not send phone verification code. Please try again shortly.'
        });
    }
};

exports.verifyVendorPhoneOtp = async (req, res) => {
    try {
        if (typeof req.body?.otp !== 'string' || !/^\d{6}$/.test(req.body.otp)) {
            return res.status(400).json({ success: false, code: 'INVALID_OTP', error: 'Invalid or expired verification code.' });
        }
        const outcome = await mongoose.connection.transaction(async session => {
            const owner = await phoneOwner(req, session);
            if (!owner?.phone) return invalidPhone;
            const { phone, metadata, account, user, shop } = owner;
            const result = await verifyOtp({
                identifier: phone, channel: 'sms', purpose: PURPOSES.vendorPhoneVerification,
                otp: req.body.otp, metadata, consume: true, session
            });
            // Return invalid attempts normally to commit the bounded attempt counter.
            if (!result.success) return result;
            // Enrollment and concurrent claims contend on the verified-phone
            // unique index. Any duplicate or failed projection aborts consumption.
            const now = new Date();
            for (const identity of [account, user]) {
                identity.phone = phone;
                identity.phoneVerified = true;
                identity.phoneVerifiedAt = now;
                await identity.save({ session });
            }
            shop.set('verification.phoneVerified', true);
            shop.set('verification.phoneVerifiedAt', now);
            const verification = await VendorVerification.findOne({ shop_id: shop._id }).session(session);
            if (verification?.status === 'approved' && shop.restrictions?.verification) {
                shop.set('restrictions.verification', false);
                if (!shop.restrictions.manual && !shop.restrictions.security) {
                    shop.approvalStatus = 'Approved';
                    shop.isActive = true;
                    shop.suspensionReason = '';
                }
            }
            const overall = await syncShopVendorVerifiedFlag({ shop, verification, session });
            return { success: true, phone, shop, verification, overall };
        });
        if (!outcome.success) return res.status(400).json(outcome);
        const { phone, shop, verification, overall } = outcome;
        await invalidateShopCache(shop);

        await Promise.all([
            logAudit({
                req,
                shop_id: shop._id,
                action: 'vendor.phone_verified',
                entityType: 'Shop',
                entityId: shop._id,
                entityLabel: maskPhone(phone),
                severity: 'info'
            }),
            overall?.isVendorVerified
                ? logAudit({
                    req,
                    shop_id: shop._id,
                    action: 'vendor.verification_completed',
                    entityType: 'Shop',
                    entityId: shop._id,
                    entityLabel: shop.shopName,
                    severity: 'success'
                })
                : Promise.resolve()
        ]);

        return res.status(200).json({
            success: true,
            message: overall?.isVendorVerified ? 'Vendor verification completed' : 'Phone verified',
            data: buildStatusPayload({ shop, verification })
        });
    } catch (err) {
        if (err?.code === 11000) return res.status(409).json(invalidPhone);
        return res.status(500).json({ success: false, error: 'Failed to verify phone.' });
    }
};

exports.getVendorVerifications = async (req, res) => {
    try {
        const {
            status,
            search,
            expired,
            deadlineSoon,
            suspended,
            dateFrom,
            dateTo
        } = req.query;
        const { page, limit, skip } = getPagination(req.query);
        const query = {};
        const now = new Date();
        const soon = new Date(now.getTime() + (3 * 24 * 60 * 60 * 1000));

        if (status && status !== 'all') query.status = status;
        if (expired === 'true' || deadlineSoon === 'true') {
            query.status = query.status ? { $eq: status, $ne: 'approved' } : { $ne: 'approved' };
        }
        if (expired === 'true') query.verificationDeadline = { ...(query.verificationDeadline || {}), $lt: new Date() };
        if (deadlineSoon === 'true') query.verificationDeadline = { ...(query.verificationDeadline || {}), $gte: now, $lte: soon };
        if (dateFrom || dateTo) {
            query.createdAt = {};
            if (dateFrom) query.createdAt.$gte = new Date(dateFrom);
            if (dateTo) query.createdAt.$lte = new Date(dateTo);
        }

        const shopFilters = [];
        if (suspended === 'true') {
            shopFilters.push({
                $or: [
                    { approvalStatus: 'Suspended' },
                    { isActive: false },
                    { 'restrictions.verification': true }
                ]
            });
        }

        if (search) {
            const normalizedSearch = String(search).trim().slice(0, 80);
            const regex = new RegExp(escapeRegex(normalizedSearch), 'i');
            const [shops, owners] = await Promise.all([
                Shop.find({ $or: [{ shopName: regex }, { subdomain: regex }] }).select('_id').lean(),
                User.find({
                    role: 'VendorAdmin',
                    $or: [{ email: regex }, { fullName: regex }]
                }).select('shop_id').lean()
            ]);
            const shopIds = [
                ...shops.map(shop => shop._id),
                ...owners.map(owner => owner.shop_id).filter(Boolean)
            ];
            query.$or = [
                { nidName: regex },
                { nidNumber: regex },
                ...(shopIds.length ? [{ shop_id: { $in: shopIds } }] : [])
            ];
        }

        if (shopFilters.length > 0) {
            const shops = await Shop.find({ $and: shopFilters }).select('_id').lean();
            query.shop_id = { $in: shops.map(shop => shop._id) };
        }

        const [verifications, total, summary] = await Promise.all([
            VendorVerification.find(query)
                .select('+nidNumber +nidDocuments.front +nidDocuments.back')
                .populate('shop_id', 'shopName subdomain isActive approvalStatus suspensionReason verification createdAt')
                .populate('owner_id', 'fullName email')
                .populate('reviewedBy', 'fullName email')
                .sort(getSort(req.query))
                .skip(skip)
                .limit(limit)
                .lean(),
            VendorVerification.countDocuments(query),
            getVerificationSummary()
        ]);

        res.status(200).json({
            success: true,
            data: verifications.map(serializeVerificationSummary),
            summary,
            pagination: paginationPayload({ page, limit, total })
        });
    } catch (err) {
        console.error('Get vendor verifications error:', err);
        res.status(500).json({ success: false, error: 'Failed to load vendor verifications' });
    }
};

exports.getVendorVerificationById = async (req, res) => {
    try {
        const verification = await VendorVerification.findById(req.params.id)
            .select('+nidNumber +nidDocuments.front +nidDocuments.back')
            .populate('shop_id', 'shopName subdomain isActive approvalStatus suspensionReason verification createdAt')
            .populate('owner_id', 'fullName email')
            .populate('reviewedBy', 'fullName email')
            .lean();

        if (!verification) {
            return res.status(404).json({ success: false, error: 'Verification not found' });
        }

        res.status(200).json({
            success: true,
            data: serializeVerificationSummary(verification)
        });
    } catch (err) {
        console.error('Get vendor verification detail error:', err);
        res.status(500).json({ success: false, error: 'Failed to load verification' });
    }
};

exports.getSuperAdminVendorVerificationDocument = async (req, res) => {
    try {
        const type = validateDocumentType(req.params.type);
        if (!type) {
            return res.status(400).json({ success: false, error: 'Invalid document type' });
        }

        const verification = await getVerificationById(req.params.id);
        if (!verification) {
            return res.status(404).json({ success: false, error: 'Verification not found' });
        }

        const reason = String(req.query.reason || '').trim();
        if (!reason) {
            return res.status(400).json({
                success: false,
                code: 'DOCUMENT_ACCESS_REASON_REQUIRED',
                error: 'A reason is required to view a verification document.'
            });
        }

        const signed = await issueVerificationAccess({ req, verification, type });
        const auditIntent = await createAuditIntent({
            audit: {
                req,
                action: 'vendor_verification.document_viewed',
                entityType: 'VendorVerification',
                entityId: verification._id,
                entityLabel: `NID ${type}`,
                shop_id: verification.shop_id,
                message: `Platform reviewer viewed vendor verification ${type} document`,
                reason,
                metadata: { documentType: type },
                severity: 'warning'
            }
        });
        try {
            await materializeAuditIntent(auditIntent);
        } catch (auditError) {
            console.error('[Verification] Document audit materialization deferred:', auditError.message);
        }

        res.set('Cache-Control', 'no-store, private');
        res.set('Pragma', 'no-cache');
        res.set('Cache-Control', 'no-store, private');
        res.status(200).json({ success: true, url: signed.url, expiresAt: signed.expiresAt });
    } catch (err) {
        res.status(404).json({ success: false, error: 'Document unavailable.' });
    }
};

exports.approveVendorVerification = async (req, res) => {
    try {
        const verification = await getVerificationById(req.params.id);
        if (!verification) {
            return res.status(404).json({ success: false, error: 'Verification not found' });
        }

        if (!['pending', 'rejected'].includes(verification.status)) {
            return res.status(409).json({
                success: false,
                code: 'VERIFICATION_INVALID_STATE',
                error: `Verification cannot be approved while it is ${verification.status}.`
            });
        }

        const result = await runCriticalGovernanceAction({
            mutate: async (session) => {
                const current = await VendorVerification.findOne({
                    _id: verification._id,
                    status: verification.status,
                    __v: verification.__v
                }).session(session);
                if (!current) {
                    const conflict = new Error('Another reviewer changed this verification. Reload and try again.');
                    conflict.code = 'VERIFICATION_REVIEW_CONFLICT';
                    conflict.statusCode = 409;
                    throw conflict;
                }
                return approveVerification({
                    verification: current,
                    reviewer: req.user,
                    req,
                    session,
                    skipSideEffects: true
                });
            },
            audit: ({ shop, verification: updated }) => ({
                req,
                action: 'vendor_verification.approved',
                entityType: 'VendorVerification',
                entityId: updated._id,
                entityLabel: shop.shopName,
                shop_id: shop._id,
                message: `Vendor verification approved for ${shop.shopName}`,
                metadata: { previousStatus: verification.status, status: updated.status }
            })
        });
        const { shop, verification: updatedVerification, overall } = result;
        await invalidateShopCache(shop);
        await createNotification({
            shop_id: shop._id,
            type: 'system',
            title: overall?.phoneVerified ? 'Vendor verification completed' : 'NID verification approved',
            message: overall?.phoneVerified
                ? 'Your NID and phone verification are complete. Your compliance verification is approved.'
                : 'Your NID verification has been approved. Verify the owner phone number to complete vendor verification.',
            entityType: 'VendorVerification',
            entityId: updatedVerification._id,
            severity: 'success'
        });

        res.status(200).json({
            success: true,
            message: 'Vendor verification approved',
            data: buildStatusPayload({ shop, verification: updatedVerification })
        });
    } catch (err) {
        console.error('Approve vendor verification error:', err);
        res.status(err.statusCode || 400).json({
            success: false,
            code: err.code || 'VERIFICATION_APPROVAL_FAILED',
            error: err.message || 'Failed to approve verification'
        });
    }
};

exports.rejectVendorVerification = async (req, res) => {
    try {
        const rejectionReason = String(req.body.rejectionReason || '').trim();
        const adminNote = String(req.body.adminNote || '').trim();

        if (!rejectionReason) {
            return res.status(400).json({ success: false, error: 'Rejection reason is required' });
        }

        const verification = await getVerificationById(req.params.id);
        if (!verification) {
            return res.status(404).json({ success: false, error: 'Verification not found' });
        }

        if (!['pending', 'approved'].includes(verification.status)) {
            return res.status(409).json({
                success: false,
                code: 'VERIFICATION_INVALID_STATE',
                error: `Verification cannot be rejected while it is ${verification.status}.`
            });
        }

        const result = await runCriticalGovernanceAction({
            mutate: async (session) => {
                const current = await VendorVerification.findOne({
                    _id: verification._id,
                    status: verification.status,
                    __v: verification.__v
                }).session(session);
                if (!current) {
                    const conflict = new Error('Another reviewer changed this verification. Reload and try again.');
                    conflict.code = 'VERIFICATION_REVIEW_CONFLICT';
                    conflict.statusCode = 409;
                    throw conflict;
                }
                return rejectVerification({
                    verification: current,
                    reviewer: req.user,
                    rejectionReason,
                    adminNote,
                    req,
                    session,
                    skipSideEffects: true
                });
            },
            audit: ({ shop, verification: updated }) => ({
                req,
                action: 'vendor_verification.rejected',
                entityType: 'VendorVerification',
                entityId: updated._id,
                entityLabel: shop.shopName,
                shop_id: shop._id,
                message: `Vendor verification rejected for ${shop.shopName}`,
                reason: rejectionReason,
                metadata: {
                    previousStatus: verification.status,
                    status: updated.status,
                    hasAdminNote: Boolean(adminNote)
                },
                severity: 'warning'
            })
        });
        const { shop, verification: updatedVerification } = result;
        await invalidateShopCache(shop);
        await createNotification({
            shop_id: shop._id,
            type: 'system',
            title: 'Store verification rejected',
            message: `Your NID verification was rejected: ${rejectionReason}`,
            entityType: 'VendorVerification',
            entityId: updatedVerification._id,
            severity: 'warning',
            metadata: { reason: rejectionReason }
        });

        res.status(200).json({
            success: true,
            message: 'Vendor verification rejected',
            data: buildStatusPayload({ shop, verification: updatedVerification })
        });
    } catch (err) {
        console.error('Reject vendor verification error:', err);
        res.status(err.statusCode || 400).json({
            success: false,
            code: err.code || 'VERIFICATION_REJECTION_FAILED',
            error: err.message || 'Failed to reject verification'
        });
    }
};
