const { createHash, randomBytes } = require('node:crypto');
const bcrypt = require('bcryptjs');
const Joi = require('joi');
const mongoose = require('mongoose');
const Invitation = require('../models/SuperAdminInvitation');
const Account = require('../models/Account');
const User = require('../models/User');
const PlatformAuditLog = require('../models/PlatformAuditLog');

const { identityFields, ensureNewEmail, createSuperAdminIdentity } = require('../services/superAdmin/registrationIdentity');
const issueSchema = Joi.object({ email: identityFields.email }).required();
const tokenSchema = Joi.string().hex().length(64).required();
const credentials = Joi.object({
    token: tokenSchema,
    fullName: identityFields.fullName,
    password: identityFields.password
}).required();
const digest = token => createHash('sha256').update(token).digest('hex');
const invalid = 'This invitation is invalid or expired. Ask a Super Admin for a new link.';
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
            await ensureNewEmail(value.email, session);
            await Invitation.findOneAndUpdate({ _id: value.email }, { tokenHash: digest(token), issuedBy: req.user._id, expiresAt }, { upsert: true, session });
            await PlatformAuditLog.create([{
                actorModel: 'User', actor_id: req.user._id, actorRole: req.user.role, actorEmail: req.user.email,
                action: 'platform.super_admin.invited', entityType: 'SuperAdminInvitation', entityLabel: value.email,
                severity: 'critical', message: 'Created a Super Admin registration invitation.'
            }], { session });
        });
        return res.set('Cache-Control', 'no-store').status(201).json({ token, expiresAt });
    } catch (err) { return respondError(res, err); }
};

const activeToken = token => ({ tokenHash: digest(token), expiresAt: { $gt: new Date() } });

exports.inspect = async (req, res) => {
    if (tokenSchema.validate(req.body?.token).error) return res.status(400).json({ error: invalid });
    try {
        const invitation = await Invitation.findOne(activeToken(req.body.token)).lean();
        if (!invitation) return res.status(410).json({ error: invalid });
        return res.set('Cache-Control', 'no-store').json({ email: invitation._id, expiresAt: invitation.expiresAt });
    } catch (err) { return respondError(res, err); }
};

exports.register = async (req, res) => {
    const { value, error } = credentials.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });
    try {
        if (!await Invitation.exists(activeToken(value.token))) throw fail(410, invalid);
        const passwordHash = await bcrypt.hash(value.password, 12);
        await mongoose.connection.transaction(async session => {
            const invitation = await Invitation.findOneAndDelete(activeToken(value.token), { session });
            if (!invitation) throw fail(410, invalid);
            const issuer = await User.findOne({ _id: invitation.issuedBy, role: 'SuperAdmin', status: 'Active' }).session(session);
            if (!issuer || !await Account.exists({ _id: issuer.account_id, platformRole: 'SuperAdmin', status: 'Active' }).session(session)) throw fail(410, invalid);
            const email = invitation._id;
            const account = await createSuperAdminIdentity({ fullName: value.fullName, email, passwordHash }, session);
            await PlatformAuditLog.create([{
                actorModel: 'Account', actor_id: account._id, actorEmail: email, actorRole: 'SuperAdmin',
                action: 'platform.super_admin.registered', entityType: 'Account', entityId: account._id, entityLabel: email,
                metadata: { invitedBy: issuer._id }, severity: 'critical', message: 'Completed invited Super Admin registration.'
            }], { session });
        });
        return res.status(201).json({ success: true });
    } catch (err) { return respondError(res, err); }
};
