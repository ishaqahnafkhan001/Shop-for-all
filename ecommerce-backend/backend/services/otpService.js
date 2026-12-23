const crypto = require('crypto');

const OTP = require('../models/OTP');

const OTP_LIMITS = Object.freeze({
    digits: 6,
    expiresMs: Number(process.env.SMS_OTP_EXPIRY_MINUTES || 5) * 60 * 1000,
    resendCooldownMs: Number(process.env.SMS_OTP_RESEND_COOLDOWN_SECONDS || 60) * 1000,
    maxAttempts: Number(process.env.SMS_OTP_MAX_ATTEMPTS || 5),
    proofExpiresMs: 10 * 60 * 1000
});

const PURPOSES = Object.freeze({
    legacyRegistration: 'registration',
    vendorRegistrationEmail: 'vendor_registration_email',
    vendorRegistrationPhone: 'vendor_registration_phone',
    vendorPhoneVerification: 'vendor_phone_verification',
    customerOrderPhone: 'customer_order_phone',
    checkoutRecovery: 'checkout_recovery',
    publicOrderAccess: 'public_order_access'
});

const INVALID_OTP_RESPONSE = 'Invalid or expired verification code.';

const { signProof, proofCandidates, verifyProof } = require('./identity/proofMac');

const generateOtp = () =>
    crypto.randomInt(0, 10 ** OTP_LIMITS.digits)
        .toString()
        .padStart(OTP_LIMITS.digits, '0');

const normalizeIdentifier = (identifier = '') => String(identifier || '').trim().toLowerCase();

const metadataKeyParts = (metadata = {}) => [
    metadata.shopId ? `shop:${metadata.shopId}` : '',
    metadata.userId ? `user:${metadata.userId}` : '',
    metadata.checkoutSessionId ? `session:${metadata.checkoutSessionId}` : '',
    metadata.orderId ? `order:${metadata.orderId}` : ''
].filter(Boolean);

const buildOtpKey = ({ purpose, channel = 'email', identifier, metadata = {} }) => [
    purpose,
    channel,
    normalizeIdentifier(identifier),
    ...metadataKeyParts(metadata)
].join(':');

const otpMessage = (key, value) => JSON.stringify([key, String(value)]);
const hashValue = (key, value) => signProof('otp-code', otpMessage(key, value));
const verifyValue = (key, value, stored) => verifyProof('otp-code', otpMessage(key, value), stored);

const secondsUntil = (date) => Math.max(0, Math.ceil((new Date(date).getTime() - Date.now()) / 1000));

const createOtp = async ({
    identifier,
    channel = 'email',
    purpose,
    metadata = {},
    session,
    enforceCooldown = true
}) => {
    const cleanIdentifier = normalizeIdentifier(identifier);
    const key = buildOtpKey({ purpose, channel, identifier: cleanIdentifier, metadata });
    const now = new Date();
    const otp = generateOtp();
    const eligible = enforceCooldown ? {
        key,
        $or: [
            { resendAvailableAt: { $lte: now } },
            { resendAvailableAt: null },
            { consumedAt: { $ne: null } },
            { usedAt: { $ne: null } }
        ]
    } : { key };
    try {
        await OTP.findOneAndUpdate(
        eligible,
        {
            $set: {
                key,
                email: key,
                identifier: cleanIdentifier,
                channel,
                purpose,
                otpHash: hashValue(key, otp),
                attempts: 0,
                maxAttempts: OTP_LIMITS.maxAttempts,
                usedAt: null,
                consumedAt: null,
                verifiedAt: null,
                deliveryFailedAt: null,
                resendAvailableAt: new Date(now.getTime() + OTP_LIMITS.resendCooldownMs),
                expiresAt: new Date(now.getTime() + OTP_LIMITS.expiresMs),
                metadata,
                createdAt: now
            },
            $unset: {
                otp: '',
                verificationTokenHash: '',
                verificationTokenExpiresAt: ''
            }
        },
        { upsert: true, returnDocument: 'after', session }
        );
    } catch (error) {
        if (!enforceCooldown || error?.code !== 11000) throw error;
        const existing = await OTP.findOne({ key }).session(session || null);
        if (!existing?.resendAvailableAt || existing.resendAvailableAt <= now) throw error;
        return {
            success: false,
            code: 'OTP_RESEND_COOLDOWN',
            error: 'Please wait before requesting another verification code.',
            retryAfterSeconds: secondsUntil(existing.resendAvailableAt)
        };
    }

    return {
        success: true,
        otp,
        expiresAt: new Date(now.getTime() + OTP_LIMITS.expiresMs),
        resendAvailableAt: new Date(now.getTime() + OTP_LIMITS.resendCooldownMs)
    };
};

// Invalidate only the code from the failed send. A newer request must never be
// cleared by an older provider timeout. Keep a short retry delay and the route's
// rate limit so an unavailable provider cannot create an unbounded send loop.
const markOtpDeliveryFailed = async ({ identifier, channel = 'sms', purpose, metadata = {}, otp }) => {
    const key = buildOtpKey({ purpose, channel, identifier, metadata });
    const now = new Date();
    await OTP.updateOne(
        { key, otpHash: { $in: proofCandidates('otp-code', otpMessage(key, otp)) }, consumedAt: null },
        {
            $set: {
                otpHash: hashValue(key, crypto.randomBytes(32).toString('hex')),
                expiresAt: new Date(now.getTime() + OTP_LIMITS.resendCooldownMs),
                resendAvailableAt: new Date(now.getTime() + Math.min(OTP_LIMITS.resendCooldownMs, 10000)),
                deliveryFailedAt: now
            }
        }
    );
};

const metadataMatches = (stored = {}, expected = {}) => Object.entries(expected || {}).every(([key, value]) => (
    value === undefined || value === null || String(stored?.[key] || '') === String(value)
));

const verifyOtp = async ({
    identifier,
    channel = 'email',
    purpose,
    otp,
    metadata = {},
    session,
    consume = false,
    issueProof = false
}) => {
    const cleanIdentifier = normalizeIdentifier(identifier);
    const key = buildOtpKey({ purpose, channel, identifier: cleanIdentifier, metadata });
    const record = await OTP.findOne({ key }).session(session || null);
    const now = new Date();

    // A historical email record can be tried only when no keyed challenge
    // exists. Never grant a second attempt against a different active proof.
    if (!record && purpose === PURPOSES.legacyRegistration) {
        return { success: false, error: INVALID_OTP_RESPONSE, code: 'INVALID_OTP', missingChallenge: true };
    }

    if (
        !record ||
        !record.otpHash ||
        record.consumedAt ||
        record.usedAt ||
        !record.expiresAt ||
        record.expiresAt <= now ||
        record.attempts >= (record.maxAttempts || OTP_LIMITS.maxAttempts) ||
        !metadataMatches(record.metadata || {}, metadata)
    ) {
        return { success: false, error: INVALID_OTP_RESPONSE, code: 'INVALID_OTP' };
    }

    if (!verifyValue(record.key || key, otp, record.otpHash)) {
        // Rejected enrollment aborts. Keep the bounded failure increment
        // outside that transaction, scoped to this exact, still-live code.
        const registration = [PURPOSES.legacyRegistration, PURPOSES.vendorRegistrationEmail,
            PURPOSES.vendorRegistrationPhone].includes(purpose);
        await OTP.updateOne(
            {
                _id: record._id, key, otpHash: record.otpHash, consumedAt: null, usedAt: null,
                expiresAt: { $gt: now }, attempts: { $lt: record.maxAttempts || OTP_LIMITS.maxAttempts }
            },
            { $inc: { attempts: 1 } },
            { session: registration ? null : session }
        );
        return { success: false, error: INVALID_OTP_RESPONSE, code: 'INVALID_OTP' };
    }

    const update = {
        verifiedAt: now
    };
    const result = {
        success: true,
        verifiedAt: now
    };

    if (consume) {
        update.usedAt = now;
        update.consumedAt = now;
    }

    if (issueProof) {
        const token = crypto.randomBytes(32).toString('hex');
        update.verificationTokenHash = signProof('otp-grant', otpMessage(record.key || key, token));
        update.verificationTokenExpiresAt = new Date(now.getTime() + OTP_LIMITS.proofExpiresMs);
        result.verificationToken = token;
        result.expiresAt = update.verificationTokenExpiresAt;
    }

    const updated = await OTP.findOneAndUpdate(
        {
            _id: record._id, key, otpHash: record.otpHash,
            consumedAt: null, usedAt: null, expiresAt: { $gt: now },
            attempts: { $lt: record.maxAttempts || OTP_LIMITS.maxAttempts }
        },
        { $set: update },
        { returnDocument: 'after', session }
    );
    if (!updated) return { success: false, error: INVALID_OTP_RESPONSE, code: 'INVALID_OTP' };
    return result;
};

const consumeVerifiedOtpProof = async ({
    identifier,
    channel = 'sms',
    purpose,
    verificationToken,
    metadata = {},
    session, route, readOnly = false
}) => {
    const cleanIdentifier = normalizeIdentifier(identifier);
    const key = buildOtpKey({ purpose, channel, identifier: cleanIdentifier, metadata });
    const joined = route && !readOnly && purpose === PURPOSES.customerOrderPhone && channel === 'sms' &&
        require('./checkout/checkoutShop').takeCheckoutProof(route, metadata.shopId, key, session);
    const record = joined || await OTP.findOne({ key })
        .select('key verifiedAt consumedAt usedAt verificationTokenHash verificationTokenExpiresAt metadata')
        .session(session || null).lean();
    const now = new Date();

    if (
        !record ||
        record.key !== key ||
        !(record.verifiedAt instanceof Date) || !Number.isFinite(record.verifiedAt.getTime()) ||
        record.consumedAt != null || record.usedAt != null ||
        !record.verificationTokenHash ||
        !(record.verificationTokenExpiresAt instanceof Date) || !Number.isFinite(record.verificationTokenExpiresAt.getTime()) ||
        record.verificationTokenExpiresAt <= now ||
        !metadataMatches(record.metadata || {}, metadata)
    ) {
        return { success: false, error: INVALID_OTP_RESPONSE, code: 'INVALID_OTP' };
    }

    const matches = verifyProof('otp-grant', otpMessage(record.key || key, verificationToken), record.verificationTokenHash);
    if (!matches) {
        return { success: false, error: INVALID_OTP_RESPONSE, code: 'INVALID_OTP' };
    }

    if (readOnly) return { success: true, proofUntil: record.verificationTokenExpiresAt };
    const consumed = await OTP.updateOne(
        {
            _id: record._id, key, consumedAt: null, usedAt: null,
            verificationTokenHash: record.verificationTokenHash,
            verificationTokenExpiresAt: { $gt: now }
        },
        { $set: { consumedAt: now, usedAt: now } },
        { session }
    );
    if (!consumed.modifiedCount) return { success: false, error: INVALID_OTP_RESPONSE, code: 'INVALID_OTP' };
    return { success: true, proofUntil: record.verificationTokenExpiresAt };
};

module.exports = {
    INVALID_OTP_RESPONSE,
    OTP_LIMITS,
    PURPOSES,
    buildOtpKey,
    consumeVerifiedOtpProof,
    createOtp,
    generateOtp,
    hashValue, verifyValue,
    markOtpDeliveryFailed,
    verifyOtp
};
