const { enqueueJob } = require('../jobQueueService');
const { createNotification } = require('../notificationService');
const { createPlatformNotification } = require('../platformNotificationService');
const { getVendorAdminEmails } = require('../vendorNotificationEmailService');
const { sendMail } = require('../mail/mailService');
const { platformIdentity } = require('../identity/session');
const { SUPPORT_ROLES } = require('./supportConstants');
const Account = require('../../models/Account');
const User = require('../../models/User');
const SupportTicket = require('../../models/SupportTicket');
const { assertJobEntitlementStillValid } = require('../workers/jobEntitlementService');

const getAdminUrl = (path = '') => {
    const base = process.env.ADMIN_APP_URL || process.env.ADMIN_URL || process.env.CLIENT_URL || 'http://localhost:5173';
    return `${String(base).replace(/\/$/, '')}${path}`;
};

const queueSupportEmail = async ({ name, payload, idempotencyKey, shop_id = null }) => (
    enqueueJob({
        queue: 'support',
        name,
        payload,
        shop_id,
        idempotencyKey,
        maxAttempts: 5
    })
);

const notifyVendorTicketEvent = async ({ ticket, title, message, eventName }) => {
    await createNotification({
        shop_id: ticket.shop_id,
        type: 'system',
        title,
        message,
        entityType: 'SupportTicket',
        entityId: ticket._id,
        severity: ticket.priority === 'critical' ? 'critical' : 'info',
        metadata: { ticketNumber: ticket.ticketNumber }
    });

    await queueSupportEmail({
        name: 'support.vendor_email',
        shop_id: ticket.shop_id,
        idempotencyKey: `support.vendor:${eventName}:${ticket._id}:${ticket.updatedAt?.getTime?.() || Date.now()}`,
        payload: {
            ticketId: ticket._id
        }
    });
};

const notifyStaffAssigned = async ({ ticket, staffUserId }) => {
    await createPlatformNotification({
        recipientType: 'User',
        recipientId: staffUserId,
        type: 'support_ticket_assigned',
        title: 'Support ticket assigned',
        message: `${ticket.ticketNumber}: ${ticket.subject}`,
        entityType: 'SupportTicket',
        entityId: ticket._id,
        shop_id: ticket.shop_id,
        severity: ticket.priority === 'critical' ? 'error' : 'info',
        metadata: { ticketNumber: ticket.ticketNumber }
    });

    await queueSupportEmail({
        name: 'support.staff_email',
        shop_id: ticket.shop_id,
        idempotencyKey: `support.staff.assigned:${ticket._id}:${staffUserId}:${ticket.assignedAt?.getTime?.() || Date.now()}`,
        payload: {
            userId: staffUserId, ticketId: ticket._id
        }
    });
};

const processSupportJob = async (job) => {
    if (['support.vendor_email', 'support.staff_email'].includes(job.name)) {
        const targetStaff = job.name === 'support.staff_email';
        const { ticketId, userId } = job.payload || {};
        const cancel = { cancelled: true, reason: 'Support recipient or scope unavailable' };
        if (!job.shop_id || !ticketId || (targetStaff && !userId)) return cancel;
        const ticket = await SupportTicket.findOne({ _id: ticketId, shop_id: job.shop_id,
            ...(targetStaff && { assignedTo: userId }) }).select('shop_id ticketNumber').lean();
        if (!ticket) return cancel;
        let to;
        if (targetStaff) {
            const recipient = await User.findOne({ _id: userId, status: 'Active', role: { $in: SUPPORT_ROLES } })
                .select('account_id').lean();
            if (!recipient?.account_id) return cancel;
            const account = await Account.findById(recipient.account_id).select('email platformRole status').lean();
            const actor = account && await platformIdentity(account);
            if (!actor?.profileId || String(actor._id) !== String(userId)) return cancel;
            to = actor.email;
        } else {
            to = await getVendorAdminEmails(ticket.shop_id);
            if (!to.length) return cancel;
        }
        await assertJobEntitlementStillValid({ job, allowInactive: true, expectedEntitlementVersion: null });
        await sendMail({ type: 'admin', to, senderName: 'ScaleUp Support',
            subject: 'Support ticket update',
            text: 'Please sign in to view your current support tickets.',
            html: '<p>Please sign in to view your current support tickets.</p>' });
        return;
    }

    // Legacy queued links are retired. Never deliver their URL payloads.
    if (job.name === 'support.invitation_email') return;

    throw new Error(`Unsupported support job: ${job.name}`);
};

module.exports = {
    getAdminUrl,
    queueSupportEmail,
    notifyVendorTicketEvent,
    notifyStaffAssigned,
    processSupportJob
};
