'use strict';
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Joi = require('joi');
const { randomBytes } = require('node:crypto');
const Account = require('../../models/Account');
const User = require('../../models/User');
const Shop = require('../../models/Shop');
const ShopMembership = require('../../models/ShopMembership');
const StaffInvitation = require('../../models/StaffInvitation');
const { createMembershipArtifacts, normalizeEmail } = require('../identityService');
const { mac, candidates } = require('../identity/keys');
const { reserveQuota, releaseQuota } = require('../billing/planQuotaReservationService');
const { getStaffCapacity, sanitizeStaffPermissions } = require('./staffCapacityService');
const { logAudit } = require('../auditLogService');
const mail = require('../mail/mailService');

const transaction = work => mongoose.connection.transaction(work, {
    readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary'
});
const tokenSchema = Joi.string().pattern(/^[A-Za-z0-9_-]{43}$/).required();
const identify = Joi.object({ token: tokenSchema }).required();
const accept = identify.keys({ password: Joi.string().max(256).required() });
const newPassword = Joi.string().min(8).max(72, 'utf8').pattern(/[a-z]/).pattern(/[A-Z]/)
    .pattern(/[0-9]/).pattern(/[^A-Za-z0-9]/).required();

class InvitationError extends Error {
    constructor(status = 404, message = 'Invitation is invalid or expired.') {
        super(message);
        this.status = status;
    }
}

function respond(res, error) {
    if (error instanceof InvitationError) return res.status(error.status).json({ success: false, error: error.message });
    if ([11000, 112].includes(error.code)) return res.status(409).json({ error: 'Invitation changed. Request a new invitation.' });
    if (error.code === 'PLAN_LIMIT_REACHED') return res.status(403).json({ code: error.code, error: 'No staff seat is available.' });
    return res.status(500).json({ error: 'Could not process invitation.' });
}

function pending(purpose, token) {
    if (tokenSchema.validate(token).error) throw new InvitationError();
    return { status: 'pending', consumedAt: null, expiresAt: { $gt: new Date() },
        tokenHash: { $in: candidates(purpose, token) } };
}

// Force write conflicts with revocation, even when authority is otherwise only read.
// No timestamps or authentication revisions change as a result of these guards.
async function guard(Model, where, session) {
    const row = await Model.findOneAndUpdate(where, { $inc: { __v: 1 } },
        { timestamps: false, session, returnDocument: 'after' }).lean();
    if (!row) throw new InvitationError();
    return row;
}

async function currentInviter(userId, shopId, session, previous = null) {
    const role = shopId ? 'VendorAdmin' : 'SuperAdmin';
    const user = await guard(User, { _id: userId, shop_id: shopId, status: 'Active', role }, session);
    const account = await guard(Account, { _id: user.account_id, status: 'Active', email: user.email,
        platformRole: shopId ? 'None' : 'SuperAdmin' }, session);
    const membership = shopId && await guard(ShopMembership, { _id: user.membership_id, shop_id: shopId,
        account_id: account._id, legacyUser_id: user._id, role, status: 'Active' }, session);
    if (!shopId && (user.membership_id || await ShopMembership.exists({ account_id: account._id }).session(session) ||
        await User.exists({ account_id: account._id, _id: { $ne: user._id } }).session(session))) throw new InvitationError();
    const binding = { invitedBy: user._id, inviterAccount: account._id,
        inviterVersion: user.sessionVersion ?? 0, accountRevision: account.authRevision ?? 0,
        ...(shopId && { inviterMembership: membership._id, membershipRevision: membership.authRevision ?? 0 }) };
    if (previous && Object.entries(binding).some(([key, value]) => String(previous[key]) !== String(value))) {
        throw new InvitationError();
    }
    return binding;
}

function authenticatedInviter(req, session) {
    const actor = req.user;
    return currentInviter(actor.id, actor.shopId, session, {
        invitedBy: actor.id, inviterAccount: actor.accountId, inviterVersion: actor.sessionVersion,
        accountRevision: actor.authRevision, inviterMembership: actor.membershipId,
        membershipRevision: actor.membershipRevision
    });
}

// Never queue plaintext links, accept an origin from a request, or return a proof to an inviter.
async function deliver(Model, invite, purpose, token) {
    try {
        const base = process.env.ADMIN_APP_URL || process.env.ADMIN_URL ||
            (process.env.NODE_ENV !== 'production' && 'http://localhost:5173');
        const origin = new URL(base);
        if (origin.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production'
            && origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname))) {
            throw new Error('Invalid invitation origin');
        }
        const url = origin.origin + '/' + purpose + '#token=' + token;
        const subject = purpose === 'staff-invite' ? 'Shop staff invitation' : 'Support team invitation';
        await mail.sendMail({ to: invite.email, subject, showGreeting: false,
            text: subject + '. Review your invitation at ' + url + '. If unexpected, ignore this message.',
            content: '<p><a href="' + url + '">Review invitation</a></p><p>If unexpected, ignore this message.</p>',
            idempotencyKey: purpose + '-' + invite._id });
    } catch {
        await Model.updateOne({ _id: invite._id, status: 'pending' }, { $set: { status: 'revoked' } });
        throw new InvitationError(503, 'Could not send invitation. Please try again.');
    }
}

async function issueStaff(req, value) {
    const shop_id = req.user.shopId;
    const email = normalizeEmail(value.email);
    const token = randomBytes(32).toString('base64url');
    const invitation = await transaction(async session => {
        const inviter = await authenticatedInviter(req, session);
        if (await User.exists({ email, shop_id }).session(session)) {
            throw new InvitationError(409, 'Email already registered in this shop.');
        }
        const recipient = await Account.findOne({ email }).select('_id').session(session);
        await StaffInvitation.updateMany({ email, shop_id, status: 'pending' }, { $set: { status: 'revoked' } }, { session });
        const [invite] = await StaffInvitation.create([{
            ...inviter, shop_id, email, recipientAccount: recipient?._id || null, fullName: value.fullName,
            phone: value.phone, staffTitle: value.staffTitle, staffNote: value.staffNote,
            permissions: sanitizeStaffPermissions(value.permissions),
            tokenHash: mac('staff-invite', token), expiresAt: new Date(Date.now() + 86400000)
        }], { session });
        await logAudit({ req, session, strict: true, shop_id, action: 'staff.invited',
            entityType: 'StaffInvitation', entityId: invite._id });
        return invite;
    });
    await deliver(StaffInvitation, invitation, 'staff-invite', token);
    return { status: invitation.status, expiresAt: invitation.expiresAt };
}

async function inspectStaff(req, res) {
    try {
        if (identify.validate(req.body).error) throw new InvitationError();
        const invite = await StaffInvitation.findOne(pending('staff-invite', req.body.token)).lean();
        if (!invite) throw new InvitationError();
        const shop = await Shop.findById(invite.shop_id).select('shopName').lean();
        if (!shop) throw new InvitationError();
        return res.set('Cache-Control', 'no-store').json({ data: { shopName: shop.shopName, email: invite.email,
            existing: Boolean(invite.recipientAccount) } });
    } catch (error) { return respond(res, error); }
}

async function credentials(invite, password) {
    if (!invite.recipientAccount) {
        if (newPassword.validate(password).error) throw new InvitationError(400,
            'Choose at least 8 characters with uppercase, lowercase, a number and a symbol. Maximum 72 bytes.');
        return bcrypt.hash(password, 10);
    }
    const account = await Account.findOne({ _id: invite.recipientAccount, email: invite.email,
        status: 'Active', platformRole: 'None' }).select('+passwordHash');
    if (!account || !await bcrypt.compare(password, account.passwordHash)) {
        throw new InvitationError(403, 'Could not authenticate this account.');
    }
    return account.passwordHash;
}

async function requireSeat(shopId, session) {
    const capacity = await getStaffCapacity(shopId, session);
    if (!capacity.canAddStaff) throw Object.assign(new Error('No staff seat'), { code: 'PLAN_LIMIT_REACHED' });
    return capacity;
}

async function acceptStaff(req, res) {
    let reservation;
    try {
        if (accept.validate(req.body).error) throw new InvitationError(400, 'Invalid invitation details.');
        const { token, password } = req.body;
        const preview = await StaffInvitation.findOne(pending('staff-invite', token)).lean();
        if (!preview) throw new InvitationError();
        const hash = await credentials(preview, password);
        const shopId = preview.shop_id;
        const capacity = await requireSeat(shopId);
        reservation = await reserveQuota({ shopId, resource: 'staff', limit: capacity.staffLimit,
            getCommittedUsage: () => User.countDocuments({ shop_id: shopId, role: 'VendorStaff', status: 'Active' }) });

        const user = await transaction(async session => {
            const invite = await StaffInvitation.findOneAndUpdate({ _id: preview._id,
                ...pending('staff-invite', token), email: preview.email, shop_id: shopId,
                recipientAccount: preview.recipientAccount }, { $set: { status: 'accepted', consumedAt: new Date() } },
            { returnDocument: 'after', session }).lean();
            if (!invite) throw new InvitationError();
            await currentInviter(invite.invitedBy, shopId, session, invite);
            await requireSeat(shopId, session);
            const email = invite.email;
            if (await User.exists({ email, $or: [{ shop_id: shopId },
                { account_id: { $ne: invite.recipientAccount } }, { account_id: null }] }).session(session)) {
                throw new InvitationError(409, 'Account requires review.');
            }
            let account;
            if (invite.recipientAccount) {
                account = await guard(Account, { _id: invite.recipientAccount, email,
                    status: 'Active', platformRole: 'None', passwordHash: hash }, session);
            } else {
                [account] = await Account.create([{ email, fullName: invite.fullName, passwordHash: hash,
                    emailVerified: true, emailVerifiedAt: new Date() }], { session });
            }
            if (await ShopMembership.exists({ account_id: account._id, shop_id: shopId }).session(session)) {
                throw new InvitationError(409, 'This membership already exists.');
            }
            const { legacyUser } = await createMembershipArtifacts({
                account, shopId, role: 'VendorStaff', fullName: invite.fullName, phone: invite.phone,
                staffTitle: invite.staffTitle, staffNote: invite.staffNote, passwordHash: hash,
                permissions: sanitizeStaffPermissions(invite.permissions), emailVerified: true,
                emailVerifiedAt: new Date(), session
            });
            await logAudit({ req: { user: legacyUser }, session, strict: true, shop_id: shopId,
                action: 'staff.accepted', entityType: 'StaffInvitation', entityId: invite._id });
            return legacyUser;
        });
        return res.status(201).json({ success: true, user: { id: user._id, role: user.role } });
    } catch (error) { return respond(res, error); }
    finally {
        // The reservation also has a bounded expiry if cleanup is unavailable.
        await releaseQuota(reservation).catch(() => {});
    }
}

module.exports = { issueStaff, inspectStaff, acceptStaff, requireSeat, currentInviter, deliver, pending,
    respond, InvitationError, accept, identify, newPassword, authenticatedInviter, transaction };
