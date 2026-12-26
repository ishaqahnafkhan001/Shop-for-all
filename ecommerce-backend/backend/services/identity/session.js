'use strict';

const { randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const Account = require('../../models/Account');
const User = require('../../models/User');
const Shop = require('../../models/Shop');
const ShopMembership = require('../../models/ShopMembership');
const StaffPermission = require('../../models/StaffPermission');
const { PLATFORM_ROLES } = require('../../config/platformPermissions');
const { isVerificationSuspension } = require('../vendorVerificationService');
const { isBillingSuspension } = require('../billing/subscriptionService');
const { material } = require('./keys');

const id = v => v ? String(v._id || v) : null;
const equal = (a, b) => Boolean(a && b && id(a) === id(b));
const issuer = 'shop-for-all';
const audience = 'web';
const keys = () => material('SFA_SESSION_KEYS', 'web-session');
const invalid = () => { throw new Error('Invalid session'); };

function linked(account, user, membership) {
    if (account?.status !== 'Active' || user?.status !== 'Active' || user.checkoutGuest ||
        !equal(account, user.account_id) || !account.email || account.email !== user.email) return false;
    if (PLATFORM_ROLES.includes(user.role)) {
        return !membership && !user.shop_id && !user.membership_id && account.platformRole === user.role;
    }
    return account.platformRole === 'None' && membership?.status === 'Active' &&
        ['VendorAdmin', 'VendorStaff', 'Customer'].includes(user.role) && membership.role === user.role &&
        equal(membership, user.membership_id) && equal(user, membership.legacyUser_id) &&
        equal(account, membership.account_id) && equal(user.shop_id, membership.shop_id);
}

async function platformIdentity(account) {
    const users = await User.find({ account_id: account._id }).limit(2).lean();
    if (users.length !== 1 || !linked(account, users[0], null) ||
        await ShopMembership.exists({ account_id: account._id })) return null;
    const profiles = await require('../../models/SupportStaffProfile').find({
        $or: [{ account_id: account._id }, { userId: users[0]._id }]
    }).select('account_id userId supportRole isActive authRevision').limit(2).lean();
    if (profiles.length && (profiles.length !== 1 || !profiles[0].isActive ||
        !equal(profiles[0].userId, users[0]) || !equal(profiles[0].account_id, account) ||
        profiles[0].supportRole !== users[0].role)) return null;
    return { ...users[0], profileId: id(profiles[0]), profileRevision: profiles[0]?.authRevision ?? 0 };
}

async function staffGrant(user, membership) {
    if (user.role !== 'VendorStaff') return null;
    return StaffPermission.findOne({ membership_id: membership._id, account_id: user.account_id,
        legacyUser_id: user._id, shop_id: user.shop_id }).select('permissions authRevision').lean();
}

function accessible(shop, role) {
    return !!shop && !shop.restrictions?.security && !shop.restrictions?.manual && ((shop.isActive === true && shop.approvalStatus !== 'Suspended') ||
        (['VendorAdmin', 'VendorStaff'].includes(role) && (isVerificationSuspension(shop) || isBillingSuspension(shop))));
}

function claims({ account, user, membership, grant, authTime = Date.now() }) {
    return { sessionFormat: 2, id: id(user), accountId: id(account?._id), membershipId: id(membership),
        role: user.role, profileId: user.profileId ?? null, profileRevision: user.profileRevision ?? 0, shopId: id(user.shop_id), sessionVersion: user.sessionVersion ?? 0,
        authRevision: account.authRevision ?? 0, membershipRevision: membership?.authRevision ?? 0,
        grantId: id(grant), permissionRevision: grant?.authRevision ?? 0, authTime };
}

function sign(identity) {
    const [{ id: keyid, key }] = keys();
    if (!linked(identity.account, identity.user, identity.membership) ||
        (identity.user.role === 'VendorStaff' && !identity.grant)) invalid();
    return jwt.sign(claims(identity), key, { keyid, issuer, audience, algorithm: 'HS256',
        jwtid: randomUUID(), expiresIn: '7d' });
}

function verify(token) {
    if (typeof token !== 'string' || token.length > 4096) invalid();
    const kid = jwt.decode(token, { complete: true })?.header?.kid;
    const entry = keys().find(item => item.id === kid);
    if (!entry) invalid();
    const data = jwt.verify(token, entry.key, { algorithms: ['HS256'], issuer, audience, maxAge: '7d' });
    if (data.sessionFormat !== 2 || !data.exp || !data.jti || !data.id || !data.accountId ||
        ![data.sessionVersion, data.authRevision, data.membershipRevision, data.permissionRevision]
            .every(n => Number.isSafeInteger(n) && n >= 0)) invalid();
    return data;
}

async function resolve(token, tenant) {
    const data = verify(token);
    const account = await Account.findById(data.accountId).select('email status platformRole authRevision').lean();
    if (account?.status !== 'Active') invalid();
    const platform = PLATFORM_ROLES.includes(account.platformRole);
    if (platform && tenant) invalid();
    const user = platform ? await platformIdentity(account) : await User.findById(data.id).lean();
    const membership = platform ? null : await ShopMembership.findById(data.membershipId).lean();
    if (!linked(account, user, membership) || (tenant && !equal(tenant, user.shop_id))) invalid();
    if (!platform) {
        const shop = await Shop.findById(user.shop_id).select('isActive approvalStatus suspensionReason restrictions verification').lean();
        if (!accessible(shop, user.role)) invalid();
    }
    const grant = await staffGrant(user, membership);
    if (user.role === 'VendorStaff' && !grant?.permissions) invalid();
    const current = claims({ account, user, membership, grant, authTime: data.authTime ?? 0 });
    if (Object.keys(current).some(key => key !== 'authTime' && current[key] !== data[key])) invalid();
    return { ...current, sessionId: data.jti, _id: current.id, fullName: user.fullName, email: user.email,
        shop_id: user.shop_id, permissions: grant?.permissions || {} };
}

const staffPermissionsFor = (role, permissions) =>
    role === 'VendorStaff' ? { permissions: permissions || {} } : {};

module.exports = { linked, accessible, platformIdentity, staffGrant, staffPermissionsFor, sign, verify, resolve, claims };
