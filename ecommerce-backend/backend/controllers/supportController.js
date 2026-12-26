const { hasSupportPermission } = require('../middlewares/supportAuth');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const Joi = require('joi');
const invitations = require('../services/staff/invitations');
const { mac } = require('../services/identity/keys');
const Account = require('../models/Account');
const User = require('../models/User');
const Shop = require('../models/Shop');
const SupportTicket = require('../models/SupportTicket');
const SupportMessage = require('../models/SupportMessage');
const SupportStaffProfile = require('../models/SupportStaffProfile');
const SupportStaffInvitation = require('../models/SupportStaffInvitation');
const SupportAssignmentHistory = require('../models/SupportAssignmentHistory');
const SupportKnownIssue = require('../models/SupportKnownIssue');
const { buildPagination } = require('../utils/pagination');
const {
    normalizePage,
    normalizeLimit,
    normalizeSearch,
    escapeRegex
} = require('../utils/listQuery');
const { logPlatformAudit } = require('../services/platformAuditLogService');
const {
    SUPPORT_CATEGORIES,
    SUPPORT_PRIORITIES,
    SUPPORT_STATUSES,
    SUPPORT_ROLES,
    SUPPORT_SKILLS,
    DEFAULT_SUPPORT_CONFIG
} = require('../services/support/supportConstants');
const {
    cleanText,
    normalizeEmail,
    normalizeCategory,
    normalizePriority,
    derivePriority,
    prioritySupportFor,
    buildDiagnostics,
    createOpaqueToken,
    generateTicketNumber,
    getPublicTicketFields,
    asArray
} = require('../services/support/supportUtils');
const {
    autoAssignTicket,
    assignTicketToStaff,
    assignNextFromQueue,
    readSupportQueue,
    getStaffWorkload,
    countActiveTicketsForStaff
} = require('../services/support/supportAssignmentService');
const {
    notifyVendorTicketEvent,
    notifyStaffAssigned
} = require('../services/support/supportNotificationService');
const { createPlatformNotification } = require('../services/platformNotificationService');
const { getShopPlanAccess } = require('../services/billing/planAccessService');

const SORT_MAP = Object.freeze({
    newest: { updatedAt: -1 },
    oldest: { createdAt: 1 },
    priority: { priority: 1, createdAt: 1 },
    status: { status: 1, updatedAt: -1 }
});

const getActorId = (req) => req.user?._id || req.user?.id || null;
const isObjectId = (value) => mongoose.Types.ObjectId.isValid(value);

const parseJsonField = (value, fallback = {}) => {
    if (!value) return fallback;
    if (typeof value === 'object') return value;
    try {
        return JSON.parse(value);
    } catch {
        return fallback;
    }
};

const getTicketQueryFromFilters = ({ req, shopScoped = false }) => {
    const query = { isDeleted: false };
    if (shopScoped) query.shop_id = req.tenantId || req.user?.shop_id || req.user?.shopId;

    const status = String(req.query.status || 'all');
    const category = String(req.query.category || 'all');
    const priority = String(req.query.priority || 'all');
    const assignedTo = String(req.query.assignedTo || 'all');
    const search = normalizeSearch(req.query.search, 80);

    if (SUPPORT_STATUSES.includes(status)) query.status = status;
    if (SUPPORT_CATEGORIES.includes(category)) query.category = category;
    if (SUPPORT_PRIORITIES.includes(priority)) query.priority = priority;
    if (!shopScoped && assignedTo !== 'all' && isObjectId(assignedTo)) query.assignedTo = assignedTo;

    if (search) {
        const regex = new RegExp(escapeRegex(search), 'i');
        query.$or = [
            { ticketNumber: regex },
            { subject: regex },
            { description: regex }
        ];
    }

    return query;
};

const ticketScope = req => hasSupportPermission(req.user.role, 'support.tickets.readAll')
    ? {}
    : { assignedTo: getActorId(req) };
const canPlatformReadTicket = (req, ticket) =>
    hasSupportPermission(req.user.role, 'support.tickets.readAll') ||
    (hasSupportPermission(req.user.role, 'support.tickets.readAssigned') && ticket.assignedTo &&
        String(ticket.assignedTo._id || ticket.assignedTo) === String(getActorId(req)));

const serializeMessage = (message) => ({
    _id: message._id,
    messageType: message.messageType,
    senderRole: message.senderRole,
    senderName: message.senderUserId?.fullName || '',
    body: message.body,
    attachments: (message.attachments || []).map(({ mimeType, sizeBytes }) => ({ mimeType, sizeBytes })),
    isInternalNote: Boolean(message.isInternalNote),
    createdAt: message.createdAt,
    updatedAt: message.updatedAt
});

const { saveWithEvidence, linksFor } = require('../services/assets/resourceEvidence');
const canSeeAttachments = (req, ticket) => req.user.role !== 'VendorStaff' ||
    String(ticket.createdByUserId) === String(getActorId(req));

const saveTicketMessage = async (req, ticket, fields) => {
    const files = req.files || [];
    const purpose = fields.isInternalNote ? 'support-internal' : 'support';
    return saveWithEvidence({
        req, shopId: ticket.shop_id, resourceId: ticket._id, purpose, files
    }, async (session, attachments) => {
        if (!ticket.isNew) {
            ticket.$where = { shop_id: ticket.shop_id, isDeleted: false, status: { $nin: ['closed', 'cancelled'] } };
            if (req.user.role === 'SupportAgent') ticket.$where.assignedTo = getActorId(req);
        }
        await ticket.save({ session });
        const [message] = await SupportMessage.create([{
            ...fields, ticketId: ticket._id, senderUserId: getActorId(req),
            senderRole: req.user.role, attachments
        }], { session });
        return message;
    });
};

const projectMessages = async (req, ticket, messages) => {
    const result = [];
    for (const item of messages) {
        const message = serializeMessage(item);
        const internal = item.isInternalNote || item.messageType === 'internal_note';
        if (internal && !hasSupportPermission(req.user.role, 'support.tickets.internalNote')) continue;
        message.attachments = canSeeAttachments(req, ticket) ? await linksFor(req, {
            shopId: ticket.shop_id._id || ticket.shop_id, resourceId: ticket._id,
            purpose: internal ? 'support-internal' : 'support'
        }, item.attachments) : [];
        result.push(message);
    }
    return result;
};

const getTicketWithAccess = async ({ ticketNumber, req, vendor = false }) => {
    const ticket = await SupportTicket.findOne({
        ticketNumber: String(ticketNumber || '').trim().toUpperCase(),
        isDeleted: false,
        ...(vendor ? { shop_id: req.tenantId || req.user?.shop_id || req.user?.shopId } : {})
    }).populate('assignedTo', 'fullName role email').populate('shop_id', 'shopName subdomain').lean();

    if (!ticket) return null;
    if (!vendor && !canPlatformReadTicket(req, ticket)) return null;
    return ticket;
};

const serializeTicket = (ticket, { vendor = false } = {}) => {
    const base = vendor ? getPublicTicketFields(ticket) : {
        ...getPublicTicketFields(ticket),
        impactLevel: ticket.impactLevel,
        escalationLevel: ticket.escalationLevel,
        shop: ticket.shop_id ? {
            _id: ticket.shop_id._id || ticket.shop_id,
            shopName: ticket.shop_id.shopName || '',
            subdomain: ticket.shop_id.subdomain || ''
        } : null
    };

    if (!vendor && ticket.assignedTo) {
        base.assignedTo = {
            _id: ticket.assignedTo._id || ticket.assignedTo,
            name: ticket.assignedTo.fullName || 'Support staff',
            role: ticket.assignedTo.role || ''
        };
    }

    return base;
};

exports.getVendorSupportOverview = async (req, res) => {
    const shopId = req.tenantId || req.user?.shop_id || req.user?.shopId;
    const [open, waitingForVendor, inProgress, resolvedRecently, knownIssues] = await Promise.all([
        SupportTicket.countDocuments({ shop_id: shopId, status: { $in: ['open', 'unassigned', 'assigned', 'reopened'] }, isDeleted: false }),
        SupportTicket.countDocuments({ shop_id: shopId, status: 'waiting_for_vendor', isDeleted: false }),
        SupportTicket.countDocuments({ shop_id: shopId, status: 'in_progress', isDeleted: false }),
        SupportTicket.countDocuments({ shop_id: shopId, status: 'resolved_pending_confirmation', isDeleted: false }),
        SupportKnownIssue.find({ publicToVendors: true, status: { $ne: 'resolved' } }).sort({ updatedAt: -1 }).limit(5).lean()
    ]);

    res.json({
        success: true,
        data: {
            counts: { open, waitingForVendor, inProgress, resolvedRecently },
            knownIssues
        }
    });
};

exports.createVendorTicket = async (req, res) => {
    const shopId = req.tenantId || req.user?.shop_id || req.user?.shopId;
    if (!shopId) return res.status(400).json({ success: false, error: 'Shop context is required.' });

    const subject = cleanText(req.body.subject, 160);
    const description = cleanText(req.body.description, 8000);
    if (!subject || subject.length < 5) return res.status(400).json({ success: false, error: 'Subject is required.' });
    if (!description || description.length < 20) return res.status(400).json({ success: false, error: 'Description must include enough detail.' });

    const category = normalizeCategory(req.body.category);
    const impact = parseJsonField(req.body.impact, req.body.impact || {});
    const diagnosticsInput = parseJsonField(req.body.diagnostics, req.body);
    const priority = derivePriority({
        requestedPriority: req.body.priority,
        category,
        impact
    });
    const prioritySupport = prioritySupportFor(await getShopPlanAccess(shopId));
    const ticketNumber = await generateTicketNumber();

    const ticket = new SupportTicket({
        ticketNumber,
        shop_id: shopId,
        createdByUserId: getActorId(req),
        category,
        subcategory: cleanText(req.body.subcategory, 120),
        subject,
        description,
        priority,
        prioritySupport,
        prioritySource: priority === normalizePriority(req.body.priority) ? 'vendor_impact' : 'system',
        impactLevel: cleanText(req.body.impactLevel, 80),
        status: 'open',
        affectedRoute: cleanText(req.body.affectedRoute || req.body.route, 300),
        affectedEntityType: cleanText(req.body.affectedEntityType, 80),
        affectedEntityId: cleanText(req.body.affectedEntityId, 120),
        requestId: cleanText(req.body.requestId, 120),
        diagnostics: buildDiagnostics(diagnosticsInput)
    });

    await saveTicketMessage(req, ticket, {
        messageType: 'vendor_message', body: description, isInternalNote: false
    });

    const assignment = DEFAULT_SUPPORT_CONFIG.autoAssignmentEnabled
        ? await autoAssignTicket(ticket, { assignedBy: null, reason: 'New vendor ticket' })
        : { assigned: false };

    await notifyVendorTicketEvent({
        ticket,
        title: 'Support ticket created',
        message: `Your ticket ${ticket.ticketNumber} was created and is ${assignment.assigned ? 'assigned to support' : 'waiting in the queue'}.`,
        eventName: 'created'
    });

    if (assignment.assigned && ticket.assignedTo) {
        await notifyStaffAssigned({ ticket, staffUserId: ticket.assignedTo });
    }

    if (ticket.priority === 'critical') {
        await createPlatformNotification({
            recipientType: 'SuperAdmin',
            type: 'support_critical_ticket',
            title: 'Critical support ticket created',
            message: `${ticket.ticketNumber}: ${ticket.subject}`,
            entityType: 'SupportTicket',
            entityId: ticket._id,
            shop_id: ticket.shop_id,
            severity: 'error',
            metadata: { ticketNumber: ticket.ticketNumber }
        });
    }

    res.status(201).json({
        success: true,
        data: serializeTicket(ticket, { vendor: true })
    });
};

exports.getVendorTickets = async (req, res) => {
    const page = normalizePage(req.query.page);
    const limit = normalizeLimit(req.query.limit, 25);
    const query = getTicketQueryFromFilters({ req, shopScoped: true });
    const [total, rows] = await Promise.all([
        SupportTicket.countDocuments(query),
        SupportTicket.find(query)
            .populate('assignedTo', 'fullName role')
            .sort(SORT_MAP[req.query.sort] || SORT_MAP.newest)
            .skip((page - 1) * limit)
            .limit(limit)
            .lean()
    ]);

    res.json({
        success: true,
        data: rows.map(row => serializeTicket(row, { vendor: true })),
        pagination: buildPagination({ total, page, limit })
    });
};

exports.getVendorTicketByNumber = async (req, res) => {
    const ticket = await getTicketWithAccess({ ticketNumber: req.params.ticketNumber, req, vendor: true });
    if (!ticket) return res.status(404).json({ success: false, error: 'Ticket not found.' });

    const messages = await SupportMessage.find({
        ticketId: ticket._id,
        isInternalNote: false
    }).populate('senderUserId', 'fullName role').sort({ createdAt: 1 }).lean();

    res.set('Cache-Control', 'no-store, private');
    res.json({
        success: true,
        data: {
            ticket: serializeTicket(ticket, { vendor: true }),
            messages: await projectMessages(req, ticket, messages)
        }
    });
};

exports.addVendorTicketMessage = async (req, res) => {
    const ticket = await SupportTicket.findOne({
        ticketNumber: String(req.params.ticketNumber || '').trim().toUpperCase(),
        shop_id: req.tenantId || req.user?.shop_id || req.user?.shopId,
        isDeleted: false
    });
    if (!ticket) return res.status(404).json({ success: false, error: 'Ticket not found.' });
    if (['closed', 'cancelled'].includes(ticket.status)) {
        return res.status(400).json({ success: false, error: 'Closed tickets cannot receive replies. Reopen the ticket first.' });
    }

    const body = cleanText(req.body.body || req.body.message, 10000);
    const attachments = req.files || [];
    if (!body && attachments.length === 0) return res.status(400).json({ success: false, error: 'Message or attachment is required.' });

    if (attachments.length && !canSeeAttachments(req, ticket)) {
        return res.status(403).json({ success: false, error: 'Attachment access denied.' });
    }
    ticket.lastVendorReplyAt = new Date();
    if (ticket.status === 'waiting_for_vendor') ticket.status = ticket.assignedTo ? 'assigned' : 'unassigned';
    const message = await saveTicketMessage(req, ticket, {
        messageType: 'vendor_message', body, isInternalNote: false
    });

    if (ticket.assignedTo) {
        await notifyStaffAssigned({ ticket, staffUserId: ticket.assignedTo });
    }

    res.status(201).json({ success: true, data: serializeMessage(message.toObject()) });
};

exports.confirmVendorResolution = async (req, res) => {
    const ticket = await SupportTicket.findOne({
        ticketNumber: String(req.params.ticketNumber || '').trim().toUpperCase(),
        shop_id: req.tenantId || req.user?.shop_id || req.user?.shopId,
        isDeleted: false
    });
    if (!ticket) return res.status(404).json({ success: false, error: 'Ticket not found.' });
    if (ticket.status !== 'resolved_pending_confirmation') {
        return res.status(400).json({ success: false, error: 'Ticket is not awaiting confirmation.' });
    }

    ticket.status = 'closed';
    ticket.closedAt = new Date();
    ticket.closedBy = getActorId(req);
    await ticket.save();

    await SupportMessage.create({
        ticketId: ticket._id,
        senderUserId: getActorId(req),
        senderRole: req.user.role,
        messageType: 'system_event',
        body: 'Vendor confirmed the issue is resolved.'
    });

    res.json({ success: true, data: serializeTicket(ticket.toObject(), { vendor: true }) });
};

exports.reopenVendorTicket = async (req, res) => {
    const ticket = await SupportTicket.findOne({
        ticketNumber: String(req.params.ticketNumber || '').trim().toUpperCase(),
        shop_id: req.tenantId || req.user?.shop_id || req.user?.shopId,
        isDeleted: false
    });
    if (!ticket) return res.status(404).json({ success: false, error: 'Ticket not found.' });
    if (!['resolved_pending_confirmation', 'closed'].includes(ticket.status)) {
        return res.status(400).json({ success: false, error: 'Only resolved or closed tickets can be reopened.' });
    }

    const reason = cleanText(req.body.reason || req.body.message, 2000);
    ticket.status = 'reopened';
    ticket.reopenedAt = new Date();
    ticket.reopenedBy = getActorId(req);
    ticket.reopenCount = Number(ticket.reopenCount || 0) + 1;
    await ticket.save();

    await SupportMessage.create({
        ticketId: ticket._id,
        senderUserId: getActorId(req),
        senderRole: req.user.role,
        messageType: 'vendor_message',
        body: reason || 'Vendor reopened the ticket.',
        isInternalNote: false
    });

    if (ticket.assignedTo) {
        try {
            await assignTicketToStaff({
                ticket,
                staffUserId: ticket.assignedTo,
                assignedBy: getActorId(req),
                assignmentType: 'reopen',
                reason: 'Vendor reopened ticket'
            });
        } catch {
            ticket.assignedTo = null;
            await autoAssignTicket(ticket, { assignedBy: getActorId(req), reason: 'Vendor reopened ticket' });
        }
    } else {
        await autoAssignTicket(ticket, { assignedBy: getActorId(req), reason: 'Vendor reopened ticket' });
    }

    res.json({ success: true, data: serializeTicket(ticket.toObject(), { vendor: true }) });
};

exports.getVendorKnownIssues = async (req, res) => {
    const category = normalizeCategory(req.query.category || '');
    const query = { publicToVendors: true };
    if (req.query.includeResolved !== 'true') query.status = { $ne: 'resolved' };
    if (category !== 'other' || req.query.category === 'other') query.affectedCategories = category;

    const rows = await SupportKnownIssue.find(query).sort({ updatedAt: -1 }).limit(25).lean();
    res.json({ success: true, data: rows });
};

exports.getPlatformSupportDashboard = async (req, res) => {
    const scope = ticketScope(req);
    const [open, unassigned, critical, waitingForVendor, waitingForEngineering, resolvedToday, staffProfiles] = await Promise.all([
        SupportTicket.countDocuments({ ...scope, status: { $in: ['open', 'assigned', 'in_progress', 'reopened'] }, isDeleted: false }),
        SupportTicket.countDocuments({ ...scope, status: 'unassigned', isDeleted: false }),
        SupportTicket.countDocuments({ ...scope, priority: 'critical', status: { $nin: ['closed', 'cancelled'] }, isDeleted: false }),
        SupportTicket.countDocuments({ ...scope, status: 'waiting_for_vendor', isDeleted: false }),
        SupportTicket.countDocuments({ ...scope, status: 'waiting_for_engineering', isDeleted: false }),
        SupportTicket.countDocuments({ ...scope, status: 'resolved_pending_confirmation', resolvedAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }, isDeleted: false }),
        hasSupportPermission(req.user.role, 'support.staff.read')
            ? SupportStaffProfile.find({ isActive: true }).populate('userId', 'fullName role status').lean()
            : []
    ]);

    const staff = [];
    for (const profile of staffProfiles) {
        staff.push({
            _id: profile._id,
            userId: profile.userId?._id,
            name: profile.userId?.fullName || '',
            role: profile.supportRole,
            manualStatus: profile.manualStatus,
            skills: profile.skills || [],
            ...(await getStaffWorkload(profile))
        });
    }

    res.json({
        success: true,
        data: {
            counts: { open, unassigned, critical, waitingForVendor, waitingForEngineering, resolvedToday },
            staff
        }
    });
};

exports.getPlatformTickets = async (req, res) => {
    const page = normalizePage(req.query.page);
    const limit = normalizeLimit(req.query.limit, 25);
    const query = getTicketQueryFromFilters({ req, shopScoped: false });
    Object.assign(query, ticketScope(req));
    const skip = (page - 1) * limit;
    const explicit = ['oldest', 'newest', 'status'].includes(req.query.sort);
    const [total, rows] = await Promise.all([
        SupportTicket.countDocuments(query),
        explicit
            ? SupportTicket.find(query).sort(SORT_MAP[req.query.sort]).skip(skip).limit(limit).lean()
            : readSupportQueue(query, skip, limit)
    ]);
    await SupportTicket.populate(rows, [
        { path: 'shop_id', select: 'shopName subdomain' },
        { path: 'assignedTo', select: 'fullName role' }
    ]);

    res.json({
        success: true,
        data: rows.map(row => serializeTicket(row)),
        pagination: buildPagination({ total, page, limit })
    });
};

exports.getPlatformTicketByNumber = async (req, res) => {
    const ticket = await getTicketWithAccess({ ticketNumber: req.params.ticketNumber, req, vendor: false });
    if (!ticket) return res.status(404).json({ success: false, error: 'Ticket not found.' });

    const includeInternal = hasSupportPermission(req.user.role, 'support.tickets.internalNote');
    const messages = await SupportMessage.find({
        ticketId: ticket._id,
        ...(includeInternal ? {} : { isInternalNote: false })
    }).populate('senderUserId', 'fullName role').sort({ createdAt: 1 }).lean();
    const assignmentHistory = hasSupportPermission(req.user.role, 'support.tickets.assign')
        ? await SupportAssignmentHistory.find({ ticketId: ticket._id })
        .select('fromStaffId toStaffId assignedBy assignmentType createdAt')
        .populate('fromStaffId', 'fullName role')
        .populate('toStaffId', 'fullName role')
        .populate('assignedBy', 'fullName role')
        .sort({ createdAt: -1 })
        .limit(25)
        .lean() : [];

    res.set('Cache-Control', 'no-store, private');
    res.json({
        success: true,
        data: {
            ticket: serializeTicket(ticket),
            messages: await projectMessages(req, ticket, messages),
            assignmentHistory
        }
    });
};

exports.addPlatformTicketMessage = async (req, res) => {
    const ticket = await SupportTicket.findOne({
        ticketNumber: String(req.params.ticketNumber || '').trim().toUpperCase(),
        isDeleted: false
    });
    if (!ticket || !canPlatformReadTicket(req, ticket)) {
        return res.status(404).json({ success: false, error: 'Ticket not found.' });
    }

    const body = cleanText(req.body.body || req.body.message, 10000);
    const internal = [true, 'true'].includes(req.body.internal) || [true, 'true'].includes(req.body.isInternalNote) || req.path.includes('/internal-notes');
    const attachments = req.files || [];
    if (!body && attachments.length === 0) return res.status(400).json({ success: false, error: 'Message or attachment is required.' });
    if (internal && !hasSupportPermission(req.user.role, 'support.tickets.internalNote')) {
        return res.status(403).json({ success: false, error: 'Internal note access denied.' });
    }

    if (['closed', 'cancelled'].includes(ticket.status)) {
        return res.status(400).json({ success: false, error: 'Closed tickets cannot receive replies.' });
    }
    ticket.lastStaffReplyAt = new Date();
    if (!internal && ['assigned', 'reopened'].includes(ticket.status)) ticket.status = 'in_progress';
    const message = await saveTicketMessage(req, ticket, {
        messageType: internal ? 'internal_note' : 'staff_message', body, isInternalNote: internal
    });

    if (!internal) {
        await notifyVendorTicketEvent({
            ticket,
            title: 'Support replied to your ticket',
            message: `Support replied to ${ticket.ticketNumber}.`,
            eventName: 'staff_reply'
        });
    } else {
        await logPlatformAudit({
            req,
            action: 'support.internal_note_created',
            entityType: 'SupportTicket',
            entityId: ticket._id,
            entityLabel: ticket.ticketNumber,
            shop_id: ticket.shop_id,
            message: `Internal note added to ${ticket.ticketNumber}`
        });
    }

    res.status(201).json({ success: true, data: serializeMessage(message.toObject()) });
};

exports.assignPlatformTicket = async (req, res) => {
    const ticket = await SupportTicket.findOne({
        ticketNumber: String(req.params.ticketNumber || '').trim().toUpperCase(),
        isDeleted: false
    });
    if (!ticket) return res.status(404).json({ success: false, error: 'Ticket not found.' });

    const staffUserId = req.body.staffUserId || req.body.assignedTo;
    if (!isObjectId(staffUserId)) return res.status(400).json({ success: false, error: 'Valid staffUserId is required.' });

    await assignTicketToStaff({
        ticket,
        staffUserId,
        assignedBy: getActorId(req),
        assignmentType: ticket.assignedTo ? 'reassignment' : 'manual',
        reason: cleanText(req.body.reason, 1000),
        allowCapacityOverride: req.user.role === 'SuperAdmin' && req.body.overrideCapacity === true
    });
    await notifyStaffAssigned({ ticket, staffUserId });
    await logPlatformAudit({
        req,
        action: 'support.ticket_assigned',
        entityType: 'SupportTicket',
        entityId: ticket._id,
        entityLabel: ticket.ticketNumber,
        shop_id: ticket.shop_id,
        message: `${ticket.ticketNumber} assigned to support staff`,
        reason: cleanText(req.body.reason, 1000)
    });

    res.json({ success: true, data: serializeTicket(ticket.toObject()) });
};

exports.assignNextPlatformTicket = async (req, res) => {
    const result = await assignNextFromQueue();
    res.json({ success: true, data: result });
};

exports.updatePlatformTicketStatus = async (req, res) => {
    const ticket = await SupportTicket.findOne({
        ticketNumber: String(req.params.ticketNumber || '').trim().toUpperCase(),
        isDeleted: false
    });
    if (!ticket || !canPlatformReadTicket(req, ticket)) return res.status(404).json({ success: false, error: 'Ticket not found.' });

    const nextStatus = String(req.body.status || '').trim();
    if (!SUPPORT_STATUSES.includes(nextStatus)) return res.status(400).json({ success: false, error: 'Invalid status.' });

    const previousStatus = ticket.status;
    ticket.status = nextStatus;
    if (nextStatus === 'resolved_pending_confirmation') {
        ticket.resolvedAt = new Date();
        ticket.resolvedBy = getActorId(req);
        ticket.resolutionSummary = cleanText(req.body.resolutionSummary || req.body.reason, 3000);
    }
    if (nextStatus === 'closed') {
        ticket.closedAt = new Date();
        ticket.closedBy = getActorId(req);
    }
    await ticket.save();

    await SupportMessage.create({
        ticketId: ticket._id,
        senderUserId: getActorId(req),
        senderRole: req.user.role,
        messageType: nextStatus === 'resolved_pending_confirmation' ? 'resolution' : 'system_event',
        body: cleanText(req.body.resolutionSummary || req.body.reason || `Status changed to ${nextStatus}.`, 3000),
        isInternalNote: false
    });

    await logPlatformAudit({
        req,
        action: 'support.ticket_status_changed',
        entityType: 'SupportTicket',
        entityId: ticket._id,
        entityLabel: ticket.ticketNumber,
        shop_id: ticket.shop_id,
        message: `${ticket.ticketNumber} status changed from ${previousStatus} to ${nextStatus}`,
        reason: cleanText(req.body.reason || req.body.resolutionSummary, 1000),
        metadata: { previousStatus, nextStatus }
    });

    if (nextStatus === 'resolved_pending_confirmation') {
        await notifyVendorTicketEvent({
            ticket,
            title: 'Support ticket resolved',
            message: `${ticket.ticketNumber} was marked resolved. Please confirm if the issue is fixed.`,
            eventName: 'resolved'
        });
        await assignNextFromQueue();
    }

    res.json({ success: true, data: serializeTicket(ticket.toObject()) });
};

exports.resolvePlatformTicket = async (req, res) => {
    req.body.status = 'resolved_pending_confirmation';
    return exports.updatePlatformTicketStatus(req, res);
};

exports.closePlatformTicket = async (req, res) => {
    req.body.status = 'closed';
    return exports.updatePlatformTicketStatus(req, res);
};

exports.updatePlatformTicketPriority = async (req, res) => {
    const ticket = await SupportTicket.findOne({
        ticketNumber: String(req.params.ticketNumber || '').trim().toUpperCase(),
        isDeleted: false
    });
    if (!ticket) return res.status(404).json({ success: false, error: 'Ticket not found.' });

    const priority = normalizePriority(req.body.priority);
    const previousPriority = ticket.priority;
    ticket.priority = priority;
    ticket.prioritySource = req.user.role === 'SuperAdmin' ? 'super_admin' : 'staff_override';
    await ticket.save();

    await logPlatformAudit({
        req,
        action: 'support.ticket_priority_changed',
        entityType: 'SupportTicket',
        entityId: ticket._id,
        entityLabel: ticket.ticketNumber,
        shop_id: ticket.shop_id,
        message: `${ticket.ticketNumber} priority changed from ${previousPriority} to ${priority}`,
        reason: cleanText(req.body.reason, 1000),
        metadata: { previousPriority, priority }
    });

    res.json({ success: true, data: serializeTicket(ticket.toObject()) });
};

exports.escalatePlatformTicket = async (req, res) => {
    const ticket = await SupportTicket.findOne({
        ticketNumber: String(req.params.ticketNumber || '').trim().toUpperCase(),
        isDeleted: false
    });
    if (!ticket || !canPlatformReadTicket(req, ticket)) return res.status(404).json({ success: false, error: 'Ticket not found.' });

    const level = ['support_lead', 'technical_support', 'super_admin', 'security_incident'].includes(req.body.level)
        ? req.body.level
        : 'support_lead';
    const reason = cleanText(req.body.reason, 1000);
    if (!reason) return res.status(400).json({ success: false, error: 'Escalation reason is required.' });

    ticket.escalationLevel = level;
    ticket.escalatedAt = new Date();
    ticket.escalatedBy = getActorId(req);
    ticket.escalationReason = reason;
    if (level === 'security_incident') ticket.priority = 'critical';
    await ticket.save();

    await createPlatformNotification({
        recipientType: 'SuperAdmin',
        type: 'support_ticket_escalated',
        title: 'Support ticket escalated',
        message: `${ticket.ticketNumber} escalated to ${level}.`,
        entityType: 'SupportTicket',
        entityId: ticket._id,
        shop_id: ticket.shop_id,
        severity: level === 'security_incident' ? 'error' : 'warning',
        metadata: { ticketNumber: ticket.ticketNumber, level }
    });

    await logPlatformAudit({
        req,
        action: 'support.ticket_escalated',
        entityType: 'SupportTicket',
        entityId: ticket._id,
        entityLabel: ticket.ticketNumber,
        shop_id: ticket.shop_id,
        message: `${ticket.ticketNumber} escalated to ${level}`,
        reason,
        severity: level === 'security_incident' ? 'critical' : 'warning'
    });

    res.json({ success: true, data: serializeTicket(ticket.toObject()) });
};

exports.getSupportStaff = async (req, res) => {
    const profiles = await SupportStaffProfile.find({})
        .populate('userId', 'fullName email role status')
        .sort({ updatedAt: -1 })
        .lean();

    const rows = [];
    for (const profile of profiles) {
        rows.push({
            _id: profile._id,
            userId: profile.userId?._id,
            fullName: profile.userId?.fullName || '',
            email: profile.userId?.email || '',
            accountStatus: profile.userId?.status || '',
            supportRole: profile.supportRole,
            skills: profile.skills || [],
            manualStatus: profile.manualStatus,
            maximumActiveTickets: profile.maximumActiveTickets,
            autoAssignmentEnabled: profile.autoAssignmentEnabled,
            isActive: profile.isActive,
            profileRevision: profile.profileRevision ?? 0,
            lastAssignedAt: profile.lastAssignedAt,
            ...(await getStaffWorkload(profile))
        });
    }

    res.json({ success: true, data: rows });
};

const supportInviteSchema = Joi.object({
    email: Joi.string().email().trim().lowercase().required(),
    fullName: Joi.string().trim().min(3).max(50).required(),
    phone: Joi.string().trim().max(40).allow(''),
    supportRole: Joi.string().valid(...SUPPORT_ROLES).default('SupportAgent'),
    skills: Joi.array().items(Joi.string().valid(...SUPPORT_SKILLS)).max(SUPPORT_SKILLS.length),
    maximumActiveTickets: Joi.number().integer().min(1).max(50),
    autoAssignmentEnabled: Joi.boolean().strict()
}).unknown(false).required();

exports.createSupportStaffInvitation = async (req, res) => {
    try {
        const { error, value } = supportInviteSchema.validate(req.body);
        if (error) return res.status(400).json({ error: 'Invalid support invitation.' });
        const token = createOpaqueToken();
        const { email, supportRole } = value;
        const invitation = await invitations.transaction(async session => {
            const inviter = await invitations.authenticatedInviter(req, session);
            if (await Account.exists({ email }).session(session) || await User.exists({ email }).session(session)) {
                throw new invitations.InvitationError(409, 'This email already has an account.');
            }
            await SupportStaffInvitation.updateMany({ email, status: 'pending' }, { $set: { status: 'revoked' } }, { session });
            const [invite] = await SupportStaffInvitation.create([{
                ...value, ...inviter, tokenHash: mac('support-invite', token),
                skills: value.skills?.length ? value.skills : ['general_support'],
                expiresAt: new Date(Date.now() + DEFAULT_SUPPORT_CONFIG.invitationTtlHours * 3600000)
            }], { session });
            await logPlatformAudit({ req, session, strict: true, action: 'support.staff_invited',
                entityType: 'SupportStaffInvitation', entityId: invite._id,
                message: 'Support invitation created', metadata: { supportRole } });
            return invite;
        });
        await invitations.deliver(SupportStaffInvitation, invitation, 'support-invite', token);
        const { _id, fullName, skills, status, expiresAt } = invitation;
        return res.status(201).json({ success: true, data: { _id, email, fullName, supportRole, skills, status, expiresAt } });
    } catch (error) { return invitations.respond(res, error); }
};

exports.getSupportInvitation = async (req, res) => {
    try {
        if (invitations.identify.validate(req.body).error) throw new invitations.InvitationError();
        const invitation = await SupportStaffInvitation.findOne(invitations.pending('support-invite', req.body.token))
            .select('email fullName supportRole skills expiresAt -_id').lean();
        if (!invitation) throw new invitations.InvitationError();
        return res.set('Cache-Control', 'no-store').json({ success: true, data: invitation });
    } catch (error) { return invitations.respond(res, error); }
};

exports.acceptSupportInvitation = async (req, res) => {
    try {
        if (invitations.accept.validate(req.body).error || invitations.newPassword.validate(req.body.password).error) {
            return res.status(400).json({ error: 'Use at least 8 characters with uppercase, lowercase, a number and a symbol. Maximum 72 bytes.' });
        }
        const { token, password } = req.body;
        if (!await SupportStaffInvitation.exists(invitations.pending('support-invite', token))) {
            throw new invitations.InvitationError();
        }
        const passwordHash = await bcrypt.hash(password, 10);
        const data = await invitations.transaction(async session => {
            const invitation = await SupportStaffInvitation.findOneAndUpdate(invitations.pending('support-invite', token),
                { $set: { status: 'accepted', consumedAt: new Date() } }, { returnDocument: 'after', session });
            if (!invitation) throw new invitations.InvitationError();
            await invitations.currentInviter(invitation.invitedBy, null, session, invitation);
            const { email, fullName, supportRole: role, skills, maximumActiveTickets, autoAssignmentEnabled } = invitation;
            if (await User.exists({ email }).session(session) || await Account.exists({ email }).session(session)) {
                throw new invitations.InvitationError(409, 'This email already has an account.');
            }
            const common = { email, fullName, status: 'Active', emailVerified: true, emailVerifiedAt: new Date() };
            const [account] = await Account.create([{ ...common, passwordHash, platformRole: role }], { session });
            const [user] = await User.create([{ ...common, account_id: account._id, phone: invitation.phone || '',
                password: passwordHash, role }], { session });
            const [profile] = await SupportStaffProfile.create([{
                userId: user._id, account_id: account._id, supportRole: role, skills, maximumActiveTickets,
                autoAssignmentEnabled, createdBy: invitation.invitedBy
            }], { session });
            await logPlatformAudit({ req: { user }, session, strict: true, action: 'support.staff_accepted',
                entityType: 'SupportStaffInvitation', entityId: invitation._id,
                message: 'Support invitation accepted', metadata: { role } });
            return { email, fullName, role, profileId: profile._id };
        });
        return res.status(201).json({ success: true, data });
    } catch (error) { return invitations.respond(res, error); }
};

exports.getKnownIssuesPlatform = async (req, res) => {
    const rows = await SupportKnownIssue.find({}).sort({ updatedAt: -1 }).limit(100).lean();
    res.json({ success: true, data: rows });
};

exports.createKnownIssuePlatform = async (req, res) => {
    const issue = await SupportKnownIssue.create({
        title: cleanText(req.body.title, 180),
        summary: cleanText(req.body.summary, 2000),
        affectedServices: asArray(req.body.affectedServices).map(item => cleanText(item, 80)).filter(Boolean),
        affectedCategories: asArray(req.body.affectedCategories).filter(item => SUPPORT_CATEGORIES.includes(item)),
        severity: normalizePriority(req.body.severity),
        status: ['investigating', 'identified', 'monitoring', 'resolved'].includes(req.body.status) ? req.body.status : 'investigating',
        publicToVendors: req.body.publicToVendors !== false,
        createdBy: getActorId(req)
    });

    await logPlatformAudit({
        req,
        action: 'support.known_issue_created',
        entityType: 'SupportKnownIssue',
        entityId: issue._id,
        entityLabel: issue.title,
        message: `Known issue created: ${issue.title}`
    });

    res.status(201).json({ success: true, data: issue });
};

exports.updateKnownIssuePlatform = async (req, res) => {
    const issue = await SupportKnownIssue.findById(req.params.id);
    if (!issue) return res.status(404).json({ success: false, error: 'Known issue not found.' });

    if (req.body.title !== undefined) issue.title = cleanText(req.body.title, 180);
    if (req.body.summary !== undefined) issue.summary = cleanText(req.body.summary, 2000);
    if (Array.isArray(req.body.affectedCategories)) issue.affectedCategories = req.body.affectedCategories.filter(item => SUPPORT_CATEGORIES.includes(item));
    if (req.body.severity) issue.severity = normalizePriority(req.body.severity);
    if (['investigating', 'identified', 'monitoring', 'resolved'].includes(req.body.status)) {
        issue.status = req.body.status;
        if (req.body.status === 'resolved') issue.resolvedAt = new Date();
    }
    if (req.body.publicToVendors !== undefined) issue.publicToVendors = Boolean(req.body.publicToVendors);
    if (req.body.updateBody) {
        issue.updates.push({
            body: cleanText(req.body.updateBody, 1000),
            createdBy: getActorId(req)
        });
    }
    await issue.save();

    res.json({ success: true, data: issue });
};
