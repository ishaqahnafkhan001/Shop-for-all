'use strict';

const boundedTransaction = require('../services/boundedTransaction');
const mongoose = require('mongoose');
const { createHash } = require('node:crypto');
const DataRequest = require('../models/DataRequest');
const User = require('../models/User');
const Account = require('../models/Account');
const Membership = require('../models/ShopMembership');
const { linked } = require('../services/identity/session');
const { permits } = require('../services/identity/access');
const { logAudit } = require('../services/auditLogService');

const tx = { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, timeoutMS: 10000 };
const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const fail = (status, error) => { throw Object.assign(new Error(error), { privacyStatus: status }); };
const done = (res, err) => res.status(err.privacyStatus || 503).json({ success: false,
    error: err.privacyStatus ? err.message : 'The outcome is unknown. Refresh the privacy inbox before retrying.' });
const valid = (value, allowed) => allowed.includes(value);
const recentOwner = req => permits(req, { roles: ['VendorAdmin'], resourceShop: req.tenantId, recent: 15 * 60 * 1000 });
const audit = (req, row, activity, session) => logAudit({ req, session, strict: true, shop_id: req.tenantId,
    action: 'privacy.data_request.' + row.type + '.' + activity, entityType: 'DataRequest', entityId: row._id,
    metadata: { status: row.status, disposition: row.disposition, version: row.__v } });

// Neither a client-supplied email nor a historical contact field is evidence
// of ownership. Require the original requesting account and all current links.
async function owner(shop, customer, account, session) {
    if (!account || !customer) fail(409, 'Requester identity needs review.');
    const user = await User.findOne({ _id: customer, shop_id: shop, role: 'Customer', account_id: account })
        .select('shop_id role account_id membership_id status email checkoutGuest fullName phone').session(session).lean();
    if (!user) fail(409, 'Requester identity needs review.');
    const identity = await Account.findById(account).select('status platformRole email').session(session).lean();
    const membership = await Membership.findOne({ _id: user.membership_id, shop_id: shop }).session(session).lean();
    if (!linked(identity, user, membership)) fail(409, 'Requester identity needs review.');
    return user;
}

exports.getCustomerDataRequests = async (req, res) => {
    try {
        const data = await boundedTransaction(mongoose.connection, async session => {
            const user = await owner(req.tenantId, req.user._id, req.user.accountId, session);
            return DataRequest.find({
                shop_id: req.tenantId, customer_id: user._id, requesterAccount: req.user.accountId
            }).select('_id type status requestedAt').sort({ requestedAt: -1, _id: -1 })
                .limit(20).session(session).lean();
        }, tx);
        res.set('Cache-Control', 'private, no-store').json({ success: true, data });
    } catch (err) {
        res.status(err.privacyStatus || 503).json({ success: false,
            error: err.privacyStatus ? err.message : 'Unable to load your privacy requests.' });
    }
};

exports.createCustomerDataRequest = async (req, res) => {
    try {
        const type = req.body?.type;
        if (!valid(type, DataRequest.REQUEST_TYPES)) fail(400, 'Invalid request type.');
        const data = await boundedTransaction(mongoose.connection, async session => {
            const user = await owner(req.tenantId, req.user._id, req.user.accountId, session);
            const [row] = await DataRequest.create([{ shop_id: req.tenantId, customer_id: user._id,
                requesterAccount: req.user.accountId, type, note: clean(req.body.note, 1000) }], { session });
            await audit(req, row, 'created', session);
            return { _id: row._id, type: row.type, status: row.status, requestedAt: row.requestedAt };
        }, tx);
        res.set('Cache-Control', 'private, no-store').status(201).json({ success: true, data });
    } catch (err) { done(res, err); }
};

exports.getAdminDataRequests = async (req, res) => {
    try {
        const page = Number(req.query.page || 1);
        const limit = Number(req.query.limit || 20);
        if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(limit) || limit < 1 ||
            limit > 100 || !Number.isSafeInteger(page * limit)) fail(400, 'Invalid page.');
        const query = { shop_id: req.tenantId };
        for (const [key, allowed] of [['type', DataRequest.REQUEST_TYPES], ['status', DataRequest.REQUEST_STATUSES]]) {
            if (req.query[key] === undefined || req.query[key] === 'all') continue;
            if (!valid(req.query[key], allowed)) fail(400, 'Invalid filter.');
            query[key] = req.query[key];
        }
        const [data, total] = await Promise.all([
            DataRequest.find(query)
                .select('customer_id type status requestedAt completedAt handledBy disposition exportPreparedAt __v')
                .populate({ path: 'customer_id', match: { shop_id: req.tenantId, role: 'Customer' }, select: 'fullName email' })
                .populate({ path: 'handledBy', match: { shop_id: req.tenantId,
                    role: { $in: ['VendorAdmin', 'VendorStaff'] } }, select: 'fullName' })
                .sort({ requestedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
            DataRequest.countDocuments(query)
        ]);
        res.set('Cache-Control', 'private, no-store').json({ success: true, data,
            pagination: { page, limit, total, pages: Math.ceil(total / limit) || 1, remaining: Math.max(0, total - page * limit) } });
    } catch (err) { done(res, err); }
};

async function current(req, session) {
    const { expectedVersion } = req.body;
    if (!mongoose.isObjectIdOrHexString(req.params.id)) fail(400, 'Invalid request.');
    const row = await DataRequest.findOne({ _id: req.params.id, shop_id: req.tenantId })
        .select('+requesterAccount +exportDigest').session(session);
    if (!row) fail(404, 'Request not found.');
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion !== row.__v ||
        ['completed', 'rejected'].includes(row.status)) fail(409, 'Request changed. Refresh and review it again.');
    if (row.handledBy && String(row.handledBy) !== String(req.user._id) && req.user.role !== 'VendorAdmin') {
        fail(403, 'Only the assigned reviewer or shop owner can act.');
    }
    const reason = clean(req.body.reason, 500);
    if (reason.length < 3) fail(400, 'Provide the review reason.');
    row.reviewNote = reason;
    row.handledBy = req.user._id;
    row.increment();
    return row;
}

exports.updateAdminDataRequest = async (req, res) => {
    try {
        const { status } = req.body;
        if (!valid(status, ['processing', 'completed', 'rejected'])) fail(400, 'Invalid transition.');
        const data = await boundedTransaction(mongoose.connection, async session => {
            const row = await current(req, session);
            if (status === 'processing') {
                row.disposition = row.type === 'delete' ? 'retention_hold' : 'review';
            } else {
                if (row.status !== 'processing') fail(409, 'Start a review first.');
                if (!recentOwner(req)) fail(403, 'The shop owner must sign in again before final review.');
                if (status === 'completed') {
                    if (row.type !== 'export' || row.disposition !== 'profile_prepared' || !row.exportDigest) {
                        fail(409, 'A prepared export and delivery evidence are required. Deletions remain on hold.');
                    }
                    await owner(req.tenantId, row.customer_id, row.requesterAccount, session);
                    const reference = clean(req.body.deliveryReference, 100);
                    if (!/^[A-Za-z0-9_-]{6,100}$/.test(reference)) fail(400, 'Provide the verified delivery record ID.');
                    row.deliveryReference = reference;
                    row.disposition = 'profile_delivered';
                } else row.disposition = 'declined';
                row.completedAt = new Date();
            }
            row.status = status;
            await row.save({ session });
            await audit(req, row, row.disposition, session);
            return { _id: row._id, status: row.status, disposition: row.disposition, version: row.__v };
        }, tx);
        res.json({ success: true, data });
    } catch (err) { done(res, err); }
};

exports.prepareExport = async (req, res) => {
    try {
        if (!recentOwner(req)) fail(403, 'The shop owner must sign in again to prepare an export.');
        const data = await boundedTransaction(mongoose.connection, async session => {
            const row = await current(req, session);
            if (row.type !== 'export' || row.status !== 'processing') fail(409, 'An export review is required.');
            const user = await owner(req.tenantId, row.customer_id, row.requesterAccount, session);
            const profile = { fullName: user.fullName, email: user.email, phone: user.phone || '' };
            row.disposition = 'profile_prepared';
            row.exportDigest = createHash('sha256').update(JSON.stringify(profile)).digest('hex');
            row.exportPreparedAt = new Date();
            await row.save({ session });
            await audit(req, row, 'profile_prepared', session);
            return { requestId: row._id, scope: 'shop_profile', version: row.__v, profile };
        }, tx);
        res.set('Cache-Control', 'private, no-store').json({ success: true, data });
    } catch (err) { done(res, err); }
};
