const { randomBytes } = require('node:crypto');
const bcrypt = require('bcryptjs');
const Joi = require('joi');
const mongoose = require('mongoose');
const Account = require('../models/Account');
const Invitation = require('../models/SuperAdminInvitation');
const { currentInviter, authenticatedInviter, InvitationError } = require('../services/staff/invitations');
const { platformIdentity } = require('../services/identity/session');
const { mac, candidates } = require('../services/identity/keys');
const PlatformAuditLog = require('../models/PlatformAuditLog');

const { identityFields, ensureNewEmail, createSuperAdminIdentity } = require('../services/superAdmin/registrationIdentity');
const issueSchema = Joi.object({ email: identityFields.email }).required();
const tokenSchema = Joi.string().hex().length(64).required();
const credentials = Joi.object({
    token: tokenSchema,
    fullName: identityFields.fullName,
    password: identityFields.password
}).required();
const digest = token => mac('platform-registration', token);
const invalid = 'This invitation is no longer valid. Ask a Super Admin for a new link and use it while they stay signed in.';
const fail = (status, message) => Object.assign(new Error(message), { status });

function respondError(res, error) {
    if (error.code === 11000) return res.status(409).json({ error: 'Registration changed. Check the account or create a fresh invitation.' });
    if (error.status) return res.status(error.status).json({ error: error.message });
    console.error('Super Admin registration failed', error.name, error.code);
    return res.status(500).json({ error: 'Registration is temporarily unavailable. Try again.' });
}

exports.issue = async (req, res) => {
    const { value, error } = issueSchema.validate(req.body);
    if (error) return res.status(400).json({ error: 'Enter a valid email address.' });
    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    try {
        await mongoose.connection.transaction(async session => {
            const { inviterAccount, inviterVersion, accountRevision } = await authenticatedInviter(req, session);
            await ensureNewEmail(value.email, session);
            await Invitation.findOneAndUpdate({ _id: value.email }, { tokenHash: digest(token), issuedBy: req.user._id, inviterAccount, inviterVersion, accountRevision, expiresAt }, { upsert: true, session });
            await PlatformAuditLog.create([{
                actorModel: 'User', actor_id: req.user._id, actorRole: req.user.role, actorEmail: req.user.email,
                action: 'platform.super_admin.invited', entityType: 'SuperAdminInvitation', entityLabel: value.email,
                severity: 'critical', message: 'Created a Super Admin registration invitation.'
            }], { session });
        });
        return res.set('Cache-Control', 'no-store').status(201).json({ token, expiresAt });
    } catch (err) { return respondError(res, err); }
};

const activeToken = token => ({ tokenHash: { $in: candidates('platform-registration', token) }, expiresAt: { $gt: new Date() } });

// Signing out revokes links created under that session version. Check before
// revealing the recipient or asking for a password. Redemption still takes
// the transactional inviter guards in case authority changes after preview.
async function previewInvitation(token) {
    const invitation = await Invitation.findOne(activeToken(token)).lean();
    if (!invitation?.inviterAccount || !invitation.issuedBy) return null;
    const account = await Account.findOne({ _id: invitation.inviterAccount, status: 'Active', platformRole: 'SuperAdmin' })
        .select('email status platformRole authRevision').lean();
    if (!account || (account.authRevision ?? 0) !== invitation.accountRevision) return null;
    const inviter = await platformIdentity(account);
    if (!inviter || !invitation.issuedBy.equals(inviter._id) ||
        (inviter.sessionVersion ?? 0) !== invitation.inviterVersion) return null;
    return invitation;
}

exports.inspect = async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (tokenSchema.validate(req.body?.token).error) return res.status(400).json({ error: invalid });
    try {
        const invitation = await previewInvitation(req.body.token);
        if (!invitation) return res.status(410).json({ error: invalid });
        return res.json({ email: invitation._id, expiresAt: invitation.expiresAt });
    } catch (err) { return respondError(res, err); }
};

exports.register = async (req, res) => {
    const { value, error } = credentials.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });
    try {
        if (!await previewInvitation(value.token)) throw fail(410, invalid);
        const passwordHash = await bcrypt.hash(value.password, 12);
        await mongoose.connection.transaction(async session => {
            const invitation = await Invitation.findOneAndDelete(activeToken(value.token), { session });
            if (!invitation) throw fail(410, invalid);
            try {
                await currentInviter(invitation.issuedBy, null, session,
                    { ...invitation.toObject(), invitedBy: invitation.issuedBy });
            } catch (error) {
                if (error instanceof InvitationError) throw fail(410, invalid);
                throw error;
            }
            const email = invitation._id;
            const account = await createSuperAdminIdentity({ fullName: value.fullName, email, passwordHash }, session);
            await PlatformAuditLog.create([{
                actorModel: 'Account', actor_id: account._id, actorEmail: email, actorRole: 'SuperAdmin',
                action: 'platform.super_admin.registered', entityType: 'Account', entityId: account._id, entityLabel: email,
                metadata: { invitedBy: invitation.issuedBy }, severity: 'critical', message: 'Completed invited Super Admin registration.'
            }], { session });
        });
        return res.status(201).json({ success: true });
    } catch (err) { return respondError(res, err); }
};
