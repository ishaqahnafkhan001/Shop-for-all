const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const Account = require('../models/Account');
const PasswordReset = require('../models/PasswordReset');
const Shop = require('../models/Shop');
const ShopMembership = require('../models/ShopMembership');
const User = require('../models/User');
const StaffPermission = require('../models/StaffPermission');
const mongoose = require('mongoose');
const mail = require('./mail/mailService');
const keys = require('./identity/keys');
const { linked, accessible } = require('./identity/session');
const { PLATFORM_ROLES } = require('../config/platformPermissions');
const { passwordResetTemplate } = require('./mail/templates/passwordResetTemplate');
const { normalizeEmail } = require('./identityService');
const {
    normalizeCustomDomain,
    isCustomDomainFullyVerified,
    buildVerifiedCustomDomainQuery
} = require('../utils/domainUtils');

const RESET_LIMITS = Object.freeze({
    otpDigits: 6,
    expiresMs: 10 * 60 * 1000,
    resendMs: 60 * 1000,
    requestWindowMs: 60 * 60 * 1000,
    maxRequestsPerWindow: 5,
    maxVerificationAttempts: 5,
    cleanupMs: 2 * 60 * 60 * 1000
});

const GENERIC_FORGOT_RESPONSE = 'If an account exists, an OTP has been sent.';
const INVALID_OTP_RESPONSE = 'Invalid or expired verification code.';

const generateResetOtp = () =>
    crypto.randomInt(0, 10 ** RESET_LIMITS.otpDigits).toString().padStart(RESET_LIMITS.otpDigits, '0');

const generateResetSessionToken = () => crypto.randomBytes(32).toString('hex');

const hashResetValue = (resetKey, value) => keys.mac('password-reset', `${resetKey}:${value}`);

const verifyResetValue = (resetKey, value, expectedHash) => {
    if (!value || !expectedHash) return false;
    const expected = Buffer.from(expectedHash);
    return keys.candidates('password-reset', `${resetKey}:${value}`).some(hash => {
        const actual = Buffer.from(hash);
        return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
    });
};

const isStrongPassword = (password = '') =>
    typeof password === 'string' &&
    password.length >= 8 && Buffer.byteLength(password) <= 72 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /\d/.test(password) &&
    /[^A-Za-z0-9]/.test(password);

const getResetKey = ({ email, audience, shopId }) =>
    `${audience}:${shopId ? String(shopId) : 'platform'}:${email}`;

const sameId = (a, b) => String(a || '') === String(b || '');
const roleForAudience = role => role === 'Customer' ? 'customer' : 'admin';
const currentGrant = (user, session) => StaffPermission.findOne({
    membership_id: user.membership_id, account_id: user.account_id,
    legacyUser_id: user._id, shop_id: user.shop_id
}).session(session);

// Resolve an existing, unambiguous identity. Recovery never enrolls an account
// or establishes an ownership link from email. The central admin form accepts
// one unambiguous merchant workspace or a platform account.
const resolveTarget = async ({ email, audience, subdomain, hints = [] }, session) => {
    email = normalizeEmail(email);
    const identifier = normalizeCustomDomain(subdomain);
    if (subdomain && !identifier) return null;
    const account = await Account.findOne({ email, status: 'Active' }).select('+passwordHash').session(session);
    if (!account || !account.passwordHash) return null;
    let shop = null;
    let membership = null;
    let user;
    if (PLATFORM_ROLES.includes(account.platformRole)) {
        if (identifier || hints.length || audience !== 'admin') return null;
        const rows = await User.find({ account_id: account._id }).limit(2).session(session);
        if (rows.length !== 1 || await ShopMembership.exists({ account_id: account._id }).session(session)) return null;
        user = rows[0];
    } else {
        if (account.platformRole !== 'None' || (!identifier && audience !== 'admin')) return null;
        if (identifier) {
            const tenant = identifier.includes('.')
                ? buildVerifiedCustomDomainQuery(identifier)
                : { subdomain: identifier };
            shop = await Shop.findOne(tenant).session(session);
            if (!shop) return null;
        }
        const memberships = await ShopMembership.find({
            account_id: account._id, status: 'Active',
            ...(shop ? { shop_id: shop._id } : {}),
            role: { $in: audience === 'customer' ? ['Customer'] : ['VendorAdmin', 'VendorStaff'] }
        }).limit(2).session(session);
        if (memberships.length !== 1) return null;
        [membership] = memberships;
        if (!shop) shop = await Shop.findById(membership.shop_id).session(session);
        if (!accessible(shop, membership.role)) return null;
        const allowed = [shop.subdomain];
        if (isCustomDomainFullyVerified(shop.customDomain)) allowed.push(normalizeCustomDomain(shop.customDomain));
        if (hints.some(hint => !allowed.includes(hint))) return null;
        user = await User.findById(membership.legacyUser_id).session(session);
    }
    if (!user || !linked(account, user, membership) || user.email !== email || roleForAudience(user.role) !== audience) return null;
    const grant = user.role === 'VendorStaff' ? await currentGrant(user, session) : null;
    if (user.role === 'VendorStaff' && !grant?.permissions) return null;
    return {
        account, user, membership, shop,
        resetKey: getResetKey({ email, audience, shopId: identifier ? shop._id : null }),
        binding: {
            email, audience, account_id: account._id, user_id: user._id, role: user.role,
            membership_id: membership?._id || null, shop_id: shop?._id || null,
            grant_id: grant?._id || null, permissionRevision: grant?.authRevision ?? 0,
            accountRevision: account.authRevision ?? 0, sessionVersion: user.sessionVersion ?? 0,
            membershipRevision: membership?.authRevision ?? 0
        }
    };
};

const applyRequestRateLimit = (record, now) => {
    if (record.blockedUntil && record.blockedUntil > now) {
        return { allowed: false, reason: 'blocked' };
    }

    const windowStartedAt = record.requestWindowStartedAt || now;
    if (now.getTime() - windowStartedAt.getTime() >= RESET_LIMITS.requestWindowMs) {
        record.requestWindowStartedAt = now;
        record.requestCount = 0;
        record.blockedUntil = undefined;
    }

    record.requestCount += 1;

    if (record.requestCount > RESET_LIMITS.maxRequestsPerWindow) {
        record.blockedUntil = new Date(now.getTime() + RESET_LIMITS.requestWindowMs);
        return { allowed: false, reason: 'request_limit' };
    }

    if (record.resendAvailableAt && record.resendAvailableAt > now) {
        return { allowed: false, reason: 'resend_wait' };
    }

    return { allowed: true };
};

const invalidOtp = { success: false, error: INVALID_OTP_RESPONSE };
const invalidReset = { success: false, status: 400, error: 'Reset session is invalid or expired.' };
const invalidActor = { success: false, status: 401, error: 'Not authorized. Please login again.' };
const invalidPassword = { success: false, status: 400, error: 'Use at least 8 characters including uppercase, lowercase, a number and a special character, up to 72 UTF-8 bytes.' };

const requestPasswordReset = async input => {
    const delivery = await mongoose.connection.transaction(async session => {
        const target = await resolveTarget(input, session);
        if (!target) return null;
        const { resetKey, binding, shop, user } = target;
        const now = new Date();
        const record = await PasswordReset.findOne({ resetKey }).session(session)
            || new PasswordReset({ resetKey, ...binding });
        record.cleanupAt = new Date(now.getTime() + RESET_LIMITS.cleanupMs);
        if (!applyRequestRateLimit(record, now).allowed) {
            await record.save({ session });
            return null;
        }
        const otp = generateResetOtp();
        record.set({
            ...binding, otpHash: hashResetValue(resetKey, otp), resetTokenHash: undefined,
            expiresAt: new Date(now.getTime() + RESET_LIMITS.expiresMs),
            resendAvailableAt: new Date(now.getTime() + RESET_LIMITS.resendMs),
            attempts: 0, verifiedAt: undefined, consumedAt: undefined
        });
        await record.save({ session });
        return { otp, email: binding.email, recipientName: user.fullName, brandName: shop?.shopName || 'ScaleUp' };
    });

    if (delivery) {
        const { email, otp, recipientName, brandName } = delivery;
        await mail.sendMail({
            type: 'reset', to: email, senderName: brandName, recipientName,
            subject: 'Reset Your Password',
            html: passwordResetTemplate({
                ...delivery, expiresInMinutes: RESET_LIMITS.expiresMs / 60000,
                supportEmail: process.env.SUPPORT_EMAIL || process.env.RESET_EMAIL || process.env.RESET
            }),
            text: `Your verification code is ${otp}. This code expires in 10 minutes. If you did not request this reset, ignore this email.`
        });
    }
    return { message: GENERIC_FORGOT_RESPONSE };
};

const liveProof = target => ({
    resetKey: target.resetKey, ...target.binding,
    consumedAt: null, expiresAt: { $gt: new Date() },
    $or: [{ blockedUntil: null }, { blockedUntil: { $lte: new Date() } }]
});

const verifyResetOtp = input => mongoose.connection.transaction(async session => {
    const target = await resolveTarget(input, session);
    if (!target) return invalidOtp;
    const record = await PasswordReset.findOne({
        ...liveProof(target), verifiedAt: null, attempts: { $lt: RESET_LIMITS.maxVerificationAttempts }
    }).session(session);
    if (!record?.otpHash) return invalidOtp;
    if (!verifyResetValue(target.resetKey, input.otp, record.otpHash)) {
        record.attempts += 1;
        if (record.attempts >= RESET_LIMITS.maxVerificationAttempts) {
            record.blockedUntil = new Date(Date.now() + RESET_LIMITS.requestWindowMs);
        }
        await record.save({ session });
        return invalidOtp;
    }

    const resetToken = generateResetSessionToken();
    record.otpHash = undefined;
    record.resetTokenHash = hashResetValue(target.resetKey, resetToken);
    record.verifiedAt = new Date();
    await record.save({ session });
    return { success: true, resetToken, message: 'Verification successful.' };
});

// Account is authoritative. Mirror only exact linked Users, including
// suspended memberships, so reactivation cannot restore an old credential.
// Fail closed on inconsistent historical links rather than repairing by email.
const writeCredentials = async ({ account, user }, passwordHash, session) => {
    const filter = { account_id: account._id };
    const users = await User.find(filter).session(session);
    const memberships = await ShopMembership.find(filter).session(session);
    const byId = new Map(memberships.map(m => [String(m._id), m]));
    const consistent = account.platformRole === 'None'
        ? memberships.length === users.length && users.every(u => {
            const m = byId.get(String(u.membership_id));
            return m && sameId(u._id, m.legacyUser_id) && sameId(u.shop_id, m.shop_id)
                && u.role === m.role && u.email === account.email;
        })
        : users.length === 1 && memberships.length === 0;
    if (!consistent || !users.some(u => sameId(u._id, user._id))) throw new Error('Identity requires review');

    const accountWrite = await Account.updateOne({
        _id: account._id, status: 'Active', passwordHash: account.passwordHash
    }, { $set: { passwordHash }, $inc: { authRevision: 1 } }, { session });
    if (accountWrite.matchedCount !== 1) throw new Error('Credential conflict');
    const mirrorWrite = await User.updateMany({
        ...filter, _id: { $in: users.map(u => u._id) }
    }, { $set: { password: passwordHash }, $inc: { sessionVersion: 1 } }, { session });
    if (mirrorWrite.matchedCount !== users.length) throw new Error('Credential mirror conflict');
};

const resetPassword = async input => {
    if (!isStrongPassword(input.password)) return invalidPassword;
    return mongoose.connection.transaction(async session => {
        const target = await resolveTarget(input, session);
        if (!target) return invalidReset;
        const record = await PasswordReset.findOne({ ...liveProof(target), verifiedAt: { $ne: null } }).session(session);
        if (!record || !verifyResetValue(target.resetKey, input.resetToken, record.resetTokenHash)) return invalidReset;
        const passwordHash = await bcrypt.hash(input.password, 10);
        const claimed = await PasswordReset.updateOne({
            ...liveProof(target), _id: record._id, resetTokenHash: record.resetTokenHash, verifiedAt: record.verifiedAt
        }, {
            $set: { consumedAt: new Date(), cleanupAt: new Date(Date.now() + RESET_LIMITS.resendMs) },
            $unset: { otpHash: 1, resetTokenHash: 1 }
        }, { session });
        if (claimed.modifiedCount !== 1) return invalidReset;
        await writeCredentials(target, passwordHash, session);
        return { success: true, message: 'Password changed. Sign in again on all devices.' };
    });
};

const changePassword = async (actor, { currentPassword, newPassword }) => {
    if (!isStrongPassword(newPassword)) return invalidPassword;
    if (!actor?.accountId) return invalidActor;
    return mongoose.connection.transaction(async session => {
        const account = await Account.findById(actor.accountId).select('+passwordHash').session(session);
        const user = await User.findById(actor._id || actor.id).session(session);
        const membership = actor.membershipId ? await ShopMembership.findById(actor.membershipId).session(session) : null;
        if (!account || !user || !linked(account, user, membership) || !sameId(actor.shopId, user.shop_id)
            || actor.role !== user.role || actor.sessionVersion !== (user.sessionVersion ?? 0)
            || actor.authRevision !== (account.authRevision ?? 0)
            || (membership && actor.membershipRevision !== (membership.authRevision ?? 0))) return invalidActor;
        if (membership && !accessible(await Shop.findById(membership.shop_id).session(session), user.role)) return invalidActor;
        if (user.role === 'VendorStaff') {
            const grant = await currentGrant(user, session);
            if (!grant?.permissions || !sameId(actor.grantId, grant._id)
                || actor.permissionRevision !== (grant.authRevision ?? 0)) return invalidActor;
        }
        if (!await bcrypt.compare(currentPassword, account.passwordHash)) {
            return { success: false, status: 400, error: 'Current password is incorrect.' };
        }
        await writeCredentials({ account, user }, await bcrypt.hash(newPassword, 10), session);
        return { success: true, message: 'Password updated. Sign in again on all devices.' };
    });
};

module.exports = {
    RESET_LIMITS,
    GENERIC_FORGOT_RESPONSE,
    INVALID_OTP_RESPONSE,
    generateResetOtp,
    hashResetValue,
    verifyResetValue,
    isStrongPassword,
    changePassword,
    requestPasswordReset,
    verifyResetOtp,
    resetPassword
};
