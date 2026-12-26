const OTP = require('../models/OTP');
const { normalizeEmail } = require('./identityService');
const {
    INVALID_OTP_RESPONSE,
    PURPOSES,
    createOtp,
    verifyOtp,
    generateOtp,
    hashValue, verifyValue
} = require('./otpService');

const REGISTRATION_OTP_LIMITS = Object.freeze({
    digits: 6,
    expiresMs: 5 * 60 * 1000,
    maxAttempts: 5
});

const PURPOSE = 'registration';
const generateRegistrationOtp = () => generateOtp();

const getOtpKey = (email) => `${PURPOSE}:${normalizeEmail(email)}`;

const hashRegistrationOtp = (email, otp) => hashValue(getOtpKey(email), otp);
const verifyRegistrationOtpHash = (email, otp, expectedHash) =>
    Boolean(otp && expectedHash && verifyValue(getOtpKey(email), otp, expectedHash));

const createOrReplaceRegistrationOtp = async ({ email, session }) => {
    const cleanEmail = normalizeEmail(email);
    const result = await createOtp({
        identifier: cleanEmail,
        channel: 'email',
        purpose: PURPOSES.legacyRegistration,
        session,
        enforceCooldown: false
    });

    if (!result.success) throw new Error(result.error || 'Unable to create OTP');
    return result.otp;
};

const consumeRegistrationOtp = async ({ email, otp, session }) => {
    const cleanEmail = normalizeEmail(email);
    const modernResult = await verifyOtp({
        identifier: cleanEmail,
        channel: 'email',
        purpose: PURPOSES.legacyRegistration,
        otp,
        session,
        consume: true
    });

    if (modernResult.success) return { success: true };
    if (!modernResult.missingChallenge) return { success: false, error: INVALID_OTP_RESPONSE };

    const record = await OTP.findOne({ email: cleanEmail, purpose: PURPOSE, key: null }).session(session || null);
    const now = new Date();

    if (
        !record ||
        !record.otpHash ||
        record.usedAt ||
        record.consumedAt ||
        !record.expiresAt ||
        record.expiresAt <= now ||
        record.attempts >= REGISTRATION_OTP_LIMITS.maxAttempts
    ) {
        return { success: false, error: INVALID_OTP_RESPONSE };
    }

    const live = {
        _id: record._id, email: cleanEmail, purpose: PURPOSE, key: null,
        otpHash: record.otpHash, usedAt: null, consumedAt: null,
        expiresAt: { $gt: now },
        $or: [{ attempts: { $lt: REGISTRATION_OTP_LIMITS.maxAttempts } }, { attempts: { $exists: false } }]
    };
    if (!verifyRegistrationOtpHash(cleanEmail, otp, record.otpHash)) {
        await OTP.updateOne(live, { $inc: { attempts: 1 } }, { session: null });
        return { success: false, error: INVALID_OTP_RESPONSE };
    }

    const consumed = await OTP.updateOne(live,
        { $set: { usedAt: now, consumedAt: now, verifiedAt: now } }, { session });
    return consumed.modifiedCount === 1
        ? { success: true }
        : { success: false, error: INVALID_OTP_RESPONSE };
};

module.exports = {
    INVALID_OTP_RESPONSE,
    PURPOSE,
    REGISTRATION_OTP_LIMITS,
    consumeRegistrationOtp,
    createOrReplaceRegistrationOtp,
    generateRegistrationOtp,
    hashRegistrationOtp,
    hashValue,
    verifyRegistrationOtpHash
};
