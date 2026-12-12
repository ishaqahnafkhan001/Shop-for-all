const mongoose = require('mongoose');
const User = require('../models/User');
const Account = require('../models/Account');
const ShopMembership = require('../models/ShopMembership');
const StaffPermission = require('../models/StaffPermission');
const invitations = require('../services/staff/invitations');
const { createUserSchema, updateStaffSchema } = require('../validations/userValidation');
const { logAudit } = require('../services/auditLogService');
const {
    sanitizeStaffPermissions,
    getStaffCapacity
} = require('../services/staff/staffCapacityService');
const { buildPagination } = require('../utils/pagination');
const { reserveQuota, releaseQuotaSafely } = require('../services/billing/planQuotaReservationService');
const { getShopPlanAccess, buildLimitError } = require('../services/billing/planAccessService');
const { SUBSCRIPTION_EVENTS, emitSubscriptionEvent } = require('../services/billing/subscriptionEvents');


const publicCustomer = (record, actor) => {
    const { account_id, membership_id, statusRevision = 0, ...customer } = record;
    if (actor.role === 'VendorAdmin' && account_id && membership_id) customer.statusRevision = statusRevision;
    return customer;
};

/**
 * @desc    Get all customers for the logged-in vendor's shop
 * @route   GET /api/admin/customers
 */
exports.getShopCustomers = async (req, res) => {
    try {
        const hasPaginationParams = ['page', 'limit', 'search', 'status'].some(key => req.query[key] !== undefined);
        const shopId = req.tenantId || req.user.shopId;
        const query = {
            shop_id: shopId,
            role: 'Customer'
        };

        if (req.query.status && req.query.status !== 'All') {
            query.status = req.query.status;
        }

        if (req.query.search) {
            const search = String(req.query.search || '').trim();
            const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
            query.$or = [
                { fullName: regex },
                { email: regex },
                { phone: regex }
            ];
        }

        if (!hasPaginationParams) {
            const customers = await User.find(query)
                .select('_id fullName email phone status statusRevision account_id membership_id createdAt emailVerified marketingEmail.consentedAt marketingEmail.pendingAt marketingEmail.unsubscribedAt marketingEmail.suppressedAt marketingEmail.suppressionReason')
                .sort({ createdAt: -1 }).lean();

            return res.status(200).json(customers.map(record => publicCustomer(record, req.user)));
        }

        const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
        const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 25, 1), 100);
        const skip = (page - 1) * limit;

        // Find users linked to this specific shop with the 'Customer' role
        const [customers, total] = await Promise.all([
            User.find(query)
            .select('_id fullName email phone status statusRevision account_id membership_id createdAt emailVerified marketingEmail.consentedAt marketingEmail.pendingAt marketingEmail.unsubscribedAt marketingEmail.suppressedAt marketingEmail.suppressionReason')
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),
            User.countDocuments(query)
        ]);

        res.status(200).json({
            success: true,
            data: customers.map(record => publicCustomer(record, req.user)),
            pagination: buildPagination({ total, page, limit })
        });
    } catch (err) {
        console.error("Error fetching customers:", err);
        res.status(500).json({ error: "Failed to fetch customers" });
    }
};

/**
 * @desc    Invite a staff member to the current shop
 * @route   POST /api/admin/users
 */
exports.createShopUser = async (req, res) => {
    try {
        const { error, value } = createUserSchema.validate(req.body);
        if (error) return res.status(400).json({ error: 'Only staff accounts can be created by invitation. Check the submitted fields.' });
        const invitation = await invitations.issueStaff(req, value);
        return res.status(201).json({ success: true, invitation });
    } catch (error) { return invitations.respond(res, error); }
};

/**
 * @desc    Get all users for the logged-in vendor's shop
 * @route   GET /api/admin/users
 */
exports.getShopUsers = async (req, res) => {
    try {
        const users = await User.find({ shop_id: req.user.shopId, role: 'VendorStaff' })
            .select('_id fullName email phone staffTitle staffNote role status statusRevision membership_id account_id createdAt updatedAt')
            .sort({ createdAt: -1 }).lean();
        const grants = await StaffPermission.find({ shop_id: req.user.shopId,
            legacyUser_id: { $in: users.map(user => user._id) } }).lean();
        const byUser = new Map(grants.map(grant => [String(grant.legacyUser_id), grant]));
        const result = [];
        for (const { membership_id, account_id, statusRevision = 0, ...staff } of users) {
            const grant = byUser.get(String(staff._id));
            if (!grant?.permissions || !membership_id || !account_id ||
                String(grant.membership_id) !== String(membership_id) || String(grant.account_id) !== String(account_id)) {
                return res.status(409).json({ error: 'Staff identity requires review.' });
            }
            result.push({ ...staff, statusRevision, permissions: sanitizeStaffPermissions({}, grant.permissions) });
        }
        res.status(200).json(result);
    } catch (err) {
        res.status(500).json({ error: "Failed to fetch users" });
    }
};

exports.getStaffSummary = async (req, res) => {
    try {
        const summary = await getStaffCapacity(req.user.shopId);
        res.status(200).json({
            success: true,
            data: summary
        });
    } catch (err) {
        console.error('Get staff summary error:', err);
        res.status(err.statusCode || 500).json({
            success: false,
            error: err.message || 'Failed to load staff summary'
        });
    }
};

const updateShopUser = async (req, res) => {
    let quotaReservation = null;
    let session;
    try {
        const removing = req.method === 'DELETE';
        const validation = removing ? { value: { status: 'Suspended' } } : updateStaffSchema.validate(req.body);
        if (validation.error) return res.status(400).json({ error: validation.error.details[0].message });
        req.body = validation.value;
        if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid staff ID.' });
        session = await mongoose.startSession();
        session.startTransaction({ readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
        const user = await User.findOne({
            _id: req.params.id,
            shop_id: req.user.shopId,
            role: 'VendorStaff'
        }).session(session);

        if (!user) {
            return res.status(404).json({ error: 'Staff member not found' });
        }

        if (String(user._id) === String(req.user._id || req.user.id)) {
            return res.status(400).json({ error: 'You cannot edit your own staff access here.' });
        }

        const links = { shop_id: req.user.shopId, account_id: user.account_id, legacyUser_id: user._id };
        const membership = { _id: user.membership_id, ...links, role: 'VendorStaff', status: user.status };
        const permissions = { ...links, membership_id: user.membership_id };
        const grant = await StaffPermission.findOne(permissions).session(session).lean();
        if (!user.account_id || !user.membership_id || !grant?.permissions ||
            !await Account.exists({ _id: user.account_id, email: user.email, platformRole: 'None' }).session(session) ||
            !await ShopMembership.exists(membership).session(session)) {
            return res.status(409).json({ error: 'Staff identity requires review.' });
        }
        const current = sanitizeStaffPermissions({}, grant.permissions);
        const revision = user.statusRevision ?? 0;
        if (!Number.isSafeInteger(revision) || revision >= Number.MAX_SAFE_INTEGER ||
            (req.body.status && !removing && req.body.expectedRevision !== revision &&
                !(req.body.status === user.status && req.body.expectedRevision === revision - 1 &&
                    Object.keys(req.body).length === 2))) {
            return res.status(409).json({ code: 'STALE_REVISION', error: 'Staff status changed. Refresh before retrying.' });
        }
        if (req.body.status === user.status && Object.keys(req.body).length === (removing ? 1 : 2)) {
            return res.status(200).json({ success: true, user: { id: user._id, status: user.status,
                statusRevision: revision, permissions: current } });
        }
        await invitations.authenticatedInviter(req, session);

        const beforeAudit = {
            fullName: user.fullName,
            phone: user.phone,
            staffTitle: user.staffTitle,
            staffNote: user.staffNote,
            status: user.status,
            permissions: current
        };

        if (Object.prototype.hasOwnProperty.call(req.body, 'fullName')) {
            const fullName = String(req.body.fullName || '').trim();
            if (fullName.length < 3 || fullName.length > 50) {
                return res.status(400).json({ error: 'Staff name must be between 3 and 50 characters.' });
            }
            user.fullName = fullName;
        }

        if (Object.prototype.hasOwnProperty.call(req.body, 'phone')) {
            user.phone = String(req.body.phone || '').trim().slice(0, 40);
        }

        if (Object.prototype.hasOwnProperty.call(req.body, 'staffTitle')) {
            user.staffTitle = String(req.body.staffTitle || '').trim().slice(0, 80);
        }

        if (Object.prototype.hasOwnProperty.call(req.body, 'staffNote')) {
            user.staffNote = String(req.body.staffNote || '').trim().slice(0, 500);
        }

        const nextPermissions = sanitizeStaffPermissions(req.body.permissions, current);
        const permissionsChanged = Object.keys(current).some(key => current[key] !== nextPermissions[key]);
        if (permissionsChanged) user.permissions = nextPermissions;

        if (req.body.status && req.body.status !== user.status) {
            if (req.body.status === 'Active' && user.status !== 'Active') {
                const capacity = await getStaffCapacity(req.user.shopId);
                if (!capacity.canAddStaff) {
                    const context = await getShopPlanAccess(req.user.shopId);
                    const payload = await buildLimitError(context, 'staffAccounts', capacity.usedStaffCount, capacity.staffLimit);
                    payload.legacyCode = 'STAFF_LIMIT_REACHED';
                    payload.remainingStaffSlots = capacity.remainingStaffSlots;
                    await emitSubscriptionEvent(SUBSCRIPTION_EVENTS.QUOTA_REACHED, {
                        req,
                        shopId: req.user.shopId,
                        subscriptionId: context.subscription?._id,
                        planKey: context.planKey,
                        affectedResources: ['staff'],
                        metadata: { resource: 'staff', usage: payload.usage, notifyVendor: false }
                    });
                    return res.status(403).json(payload);
                }
                try {
                    quotaReservation = await reserveQuota({
                        shopId: req.user.shopId,
                        resource: 'staff',
                        requested: 1,
                        limit: capacity.staffLimit,
                        getCommittedUsage: () => User.countDocuments({
                            shop_id: req.user.shopId,
                            role: 'VendorStaff',
                            status: 'Active'
                        })
                    });
                } catch (error) {
                    if (error.code !== 'PLAN_LIMIT_REACHED') throw error;
                    const context = await getShopPlanAccess(req.user.shopId);
                    const payload = await buildLimitError(context, 'staffAccounts', error.usage, capacity.staffLimit);
                    payload.legacyCode = 'STAFF_LIMIT_REACHED';
                    payload.remainingStaffSlots = 0;
                    await emitSubscriptionEvent(SUBSCRIPTION_EVENTS.QUOTA_REACHED, {
                        req,
                        shopId: req.user.shopId,
                        subscriptionId: context.subscription?._id,
                        planKey: context.planKey,
                        affectedResources: ['staff'],
                        metadata: { resource: 'staff', usage: payload.usage, notifyVendor: false }
                    });
                    return res.status(403).json(payload);
                }
            }
            if (req.body.status === 'Active') {
                const active = await Account.findOneAndUpdate({ _id: user.account_id, status: 'Active', platformRole: 'None' },
                    { $inc: { __v: 1 } }, { session, timestamps: false });
                if (!active) return res.status(409).json({ error: 'Staff account requires review.' });
                await invitations.requireSeat(req.user.shopId, session);
            }
            user.status = req.body.status;
            user.statusRevision = revision + 1;
            if (req.body.status === 'Active') {
                user.planSuspendedAt = null;
                user.planSuspendedFor = '';
            }
            {
                const changed = await ShopMembership.findOneAndUpdate(membership, {
                    $set: {
                        status: req.body.status,
                        ...(req.body.status === 'Active'
                            ? { planSuspendedAt: null, planSuspendedFor: '' }
                            : {})
                    }
                }, { session });
                if (!changed) return res.status(409).json({ error: 'Staff membership changed.' });
            }
        }
        await user.save({ session });

        if (permissionsChanged) {
            const changed = await StaffPermission.findOneAndUpdate(permissions,
                { $set: { permissions: nextPermissions } }, { session, returnDocument: 'after' });
            if (!changed) return res.status(409).json({ error: 'Staff permissions changed.' });
        }

        await logAudit({
            req, session, strict: true,
            shop_id: req.user.shopId,
            action: removing ? 'staff.removed' : 'staff.updated',
            severity: removing ? 'warning' : 'info',
            entityType: 'User',
            entityId: user._id,
            entityLabel: user.fullName || user.email,
            before: beforeAudit,
            after: {
                fullName: user.fullName,
                phone: user.phone,
                staffTitle: user.staffTitle,
                staffNote: user.staffNote,
                status: user.status,
                permissions: nextPermissions
            }
        });

        await session.commitTransaction();
        if (beforeAudit.status !== user.status) {
            const context = await getShopPlanAccess(req.user.shopId);
            await emitSubscriptionEvent(SUBSCRIPTION_EVENTS.USAGE_CHANGED, {
                req,
                shopId: req.user.shopId,
                subscriptionId: context.subscription?._id,
                planKey: context.planKey,
                affectedResources: ['staff'],
                metadata: { action: user.status === 'Active' ? 'staff_added' : 'staff_removed', resource: 'staff' }
            });
        }

        res.status(200).json({
            success: true,
            message: removing ? 'Staff account deactivated' : 'Staff permissions updated',
            user: {
                id: user._id,
                fullName: user.fullName,
                email: user.email,
                phone: user.phone,
                staffTitle: user.staffTitle,
                staffNote: user.staffNote,
                role: user.role,
                status: user.status,
                statusRevision: user.statusRevision,
                permissions: nextPermissions
            }
        });
    } catch (err) {
        if (err instanceof invitations.InvitationError || err.code === 'PLAN_LIMIT_REACHED') return invitations.respond(res, err);
        res.status(err.code === 112 ? 409 : 500).json({ error: err.code === 112 ? 'Staff changed in another request. Refresh and retry.' : 'Failed to update staff member' });
    } finally {
        if (session?.inTransaction()) await session.abortTransaction();
        await session?.endSession();
        releaseQuotaSafely(quotaReservation);
    }
};

exports.updateShopUser = updateShopUser;
exports.updateShopUserPermissions = updateShopUser;

exports.removeShopStaff = updateShopUser;
