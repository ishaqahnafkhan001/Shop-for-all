'use strict';

const mongoose = require('mongoose');
const Account = require('../../models/Account');
const User = require('../../models/User');
const ShopMembership = require('../../models/ShopMembership');
const SupportStaffProfile = require('../../models/SupportStaffProfile');
const { SUPPORT_ROLES } = require('../support/supportConstants');
const { logAudit } = require('../auditLogService');
const { logPlatformAudit } = require('../platformAuditLogService');

class TransitionError extends Error {
    constructor(status, code, message) {
        super(message);
        this.status = status;
        this.code = code;
    }
}

const review = () => {
    throw new TransitionError(409, 'IDENTITY_REVIEW_REQUIRED', 'The linked identity needs review before changes can be made.');
};
const stale = () => {
    throw new TransitionError(409, 'STALE_REVISION', 'This record changed. Refresh it and review the current state.');
};
const transaction = operation => mongoose.connection.transaction(operation, {
    readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary'
});

// Accept an immediate duplicate without changing timestamps, audit history or session revisions.
// An earlier request must never restore access after an intervening change.
function shouldApply(current, expected, changed) {
    if (!Number.isSafeInteger(current) || current < 0 || current === Number.MAX_SAFE_INTEGER) review();
    if (expected !== current && (changed || expected !== current - 1)) stale();
    return changed;
}
const versionFilter = revision => revision === 0 ? { $in: [0, null] } : revision;
async function update(model, filter, changes, session) {
    const result = await model.updateOne(filter, changes, { session, runValidators: true });
    if (result.matchedCount !== 1 || result.modifiedCount !== 1) stale();
}

const setCustomerStatus = (req, { status, expectedRevision }) => transaction(async session => {
    const shop_id = req.tenantId;
    if (!shop_id || req.user.role !== 'VendorAdmin' || String(req.user.shopId) !== String(shop_id)) {
        throw new TransitionError(403, 'ACCESS_DENIED', 'Access denied.');
    }
    const scope = { _id: req.params.id, shop_id, role: 'Customer' };
    const customer = await User.findOne(scope).select('email account_id membership_id status statusRevision planSuspendedAt')
        .session(session).lean();
    if (!customer) throw new TransitionError(404, 'NOT_FOUND', 'Customer not found.');
    const { account_id, membership_id, status: previous, statusRevision = 0 } = customer;
    if (!account_id || !membership_id || !['Active', 'Suspended'].includes(previous) || customer.planSuspendedAt) review();
    const membership = {
        _id: membership_id, shop_id, account_id, role: 'Customer', legacyUser_id: customer._id,
        status: previous, planSuspendedAt: null
    };
    // A tenant can suspend access to this shop only. Never change a shared account.
    if (!await ShopMembership.exists(membership).session(session) ||
        !await Account.exists({ _id: account_id, email: customer.email, status: 'Active', platformRole: 'None' }).session(session)) {
        review();
    }
    if (!shouldApply(statusRevision, expectedRevision, status !== previous)) return { status, statusRevision };
    await update(User, {
        ...scope, account_id, membership_id, status: previous, statusRevision: versionFilter(statusRevision)
    }, { $set: { status }, $inc: { statusRevision: 1 } }, session);
    await update(ShopMembership, membership, { $set: { status } }, session);
    const after = { status, statusRevision: statusRevision + 1 };
    await logAudit({
        req, session, strict: true, shop_id, action: 'customer.status_updated',
        entityType: 'User', entityId: customer._id, severity: status === 'Suspended' ? 'warning' : 'info',
        before: { status: previous, statusRevision }, after
    });
    return after;
});

const statusOf = active => active ? 'Active' : 'Suspended';
const updateSupportStaff = (req, { expectedRevision, ...changes }) => transaction(async session => {
    const profile = await SupportStaffProfile.findById(req.params.id).session(session).lean();
    if (!profile) throw new TransitionError(404, 'NOT_FOUND', 'Support staff not found.');
    const { supportRole, isActive, account_id, userId, profileRevision = 0 } = profile;
    if (!SUPPORT_ROLES.includes(supportRole) || typeof isActive !== 'boolean' || !account_id || !userId) review();
    const privileged = 'supportRole' in changes || 'isActive' in changes || 'skills' in changes;
    if (privileged && (req.user.role !== 'SuperAdmin' || String(req.user.accountId) === String(account_id))) {
        throw new TransitionError(403, 'ACCESS_DENIED', 'Access denied.');
    }
    const userFilter = {
        _id: userId, account_id, role: supportRole, status: statusOf(isActive), membership_id: null, shop_id: null
    };
    const user = await User.findOne(userFilter).select('email').session(session).lean();
    if (!user) review();
    const accountFilter = {
        _id: account_id, email: user.email, platformRole: supportRole, status: statusOf(isActive)
    };
    if (!await Account.exists(accountFilter).session(session) ||
        await User.exists({ account_id, _id: { $ne: userId } }).session(session) ||
        await ShopMembership.exists({ $or: [{ account_id }, { legacyUser_id: userId }] }).session(session) ||
        await SupportStaffProfile.exists({ account_id, _id: { $ne: profile._id } }).session(session)) review();

    const summary = {
        _id: profile._id, supportRole, isActive, profileRevision, manualStatus: profile.manualStatus,
        autoAssignmentEnabled: profile.autoAssignmentEnabled, maximumActiveTickets: profile.maximumActiveTickets,
        skills: profile.skills
    };
    const changed = Object.keys(changes).some(key => JSON.stringify(changes[key]) !== JSON.stringify(summary[key]));
    if (!shouldApply(profileRevision, expectedRevision, changed)) return summary;

    const after = { ...summary, ...changes, profileRevision: profileRevision + 1 };
    if (after.supportRole !== supportRole || after.isActive !== isActive) {
        const status = statusOf(after.isActive);
        await update(User, userFilter, { $set: { role: after.supportRole, status } }, session);
        await update(Account, accountFilter, { $set: { platformRole: after.supportRole, status } }, session);
        if (after.isActive !== isActive) changes.deactivatedAt = after.isActive ? null : new Date();
    }
    await update(SupportStaffProfile, {
        _id: profile._id, account_id, userId, supportRole, isActive, profileRevision: versionFilter(profileRevision)
    }, { $set: changes, $inc: { profileRevision: 1 } }, session);
    await logPlatformAudit({
        req, session, strict: true, action: 'support.staff_updated', entityType: 'SupportStaffProfile',
        entityId: profile._id, message: 'Support staff profile updated', metadata: { before: summary, after }
    });
    return after;
});

module.exports = { TransitionError, setCustomerStatus, updateSupportStaff };
