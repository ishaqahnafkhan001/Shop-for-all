'use strict';
const { createHash } = require('node:crypto');
const Notification = require('../models/Notification');
const User = require('../models/User');
const Account = require('../models/Account');
const ShopMembership = require('../models/ShopMembership');
const StaffPermission = require('../models/StaffPermission');

const topics = Object.freeze({
    order: ['orders', 'Order update', 'Open Orders to view the update.'],
    customer: ['customers', 'Customer update', 'Open Customers to view the update.'],
    return: ['returns', 'Return update', 'Open Returns to view the update.'],
    refund: ['returns', 'Refund update', 'Open Returns to view the update.'],
    inventory: ['inventoryRead', 'Stock update', 'Open Inventory to view the update.']
});

const allowedTypes = actor => {
    if (actor?.role === 'VendorAdmin') return [...Object.keys(topics), 'system'];
    if (actor?.role !== 'VendorStaff' || actor.permissions?.notifications !== true) return [];
    return Object.entries(topics).filter(([, [permission]]) => actor.permissions[permission] === true)
        .map(([type]) => type);
};

// A retained row's free text and metadata may predate today's permissions.
// Never deserialize these into a staff inbox, even for a permitted topic.
const projectNotification = (item, role) => {
    const { _id, type, severity, readAt, createdAt } = item;
    const [, title, message] = topics[type] || [];
    const text = role === 'VendorAdmin' ? { title: item.title, message: item.message } : { title, message };
    return { _id, type, severity, readAt, createdAt, ...text };
};

const getShopNotificationRecipients = async (shopId, type = 'system') => {
    if (!shopId) return [];
    const { linked } = require('./identity/session');
    const users = await User.find({
        shop_id: shopId, role: { $in: ['VendorAdmin', 'VendorStaff'] }, status: 'Active'
    }).select('shop_id account_id membership_id role status email isGuest').lean();
    const membershipIds = users.map(user => user.membership_id).filter(Boolean);
    const [accounts, memberships, grants] = await Promise.all([
        Account.find({ _id: { $in: users.map(u => u.account_id).filter(Boolean) } })
            .select('status platformRole email').lean(),
        ShopMembership.find({ _id: { $in: membershipIds }, shop_id: shopId }).lean(),
        StaffPermission.find({ membership_id: { $in: membershipIds }, shop_id: shopId }).lean()
    ]);
    const byId = rows => new Map(rows.map(row => [String(row._id), row]));
    const accountById = byId(accounts);
    const membershipById = byId(memberships);
    const grantByMembership = new Map(grants.map(g => [String(g.membership_id), g]));
    return users.filter(user => {
        const account = accountById.get(String(user.account_id));
        const membership = membershipById.get(String(user.membership_id));
        if (!linked(account, user, membership)) return false;
        if (user.role === 'VendorAdmin') return true;
        const grant = grantByMembership.get(String(user.membership_id));
        return grant && String(grant.legacyUser_id) === String(user._id)
            && String(grant.account_id) === String(user.account_id)
            && allowedTypes({ role: user.role, permissions: grant.permissions }).includes(type);
    });
};

const createNotification = async ({
    shop_id, recipientUserIds = null, type, title, message, entityType = '', entityId = null, severity = 'info',
    sourceJobId = null
}) => {
    try {
        if (!shop_id || !type || !title || !message) return [];
        const { hasFeature } = require('./shops/featureAccessService');
        if (!(await hasFeature(shop_id, 'notifications'))) return [];
        const requested = Array.isArray(recipientUserIds) ? new Set(recipientUserIds.map(String)) : null;
        const eligible = await getShopNotificationRecipients(shop_id, type);
        const docs = eligible.filter(user => !requested || requested.has(String(user._id))).map(user => ({
            shop_id, recipient_user_id: user._id, entityType, entityId,
            ...projectNotification({ title, message, type, severity }, user.role)
        }));
        // Zero eligible recipients must never become a broadcast notification.
        if (!docs.length) return [];
        if (!sourceJobId) return await Notification.insertMany(docs, { ordered: false });

        // Retrying the same delivery must not create another inbox row or reset a
        // recipient's read/deleted state. Separate stock crossings have distinct jobs.
        const rows = docs.map(doc => new Notification({
            ...doc,
            _id: createHash('sha256').update([shop_id, type, sourceJobId, doc.recipient_user_id].join(':'))
                .digest('hex').slice(0, 24)
        }));
        await Notification.bulkWrite(rows.map(row => ({
            updateOne: {
                filter: { _id: row._id, shop_id, recipient_user_id: row.recipient_user_id },
                update: { $setOnInsert: row.toObject() },
                upsert: true
            }
        })));
        return rows;
    } catch {
        console.error('[Notification] Failed to create notification');
        return [];
    }
};

module.exports = { createNotification, getShopNotificationRecipients, allowedTypes, projectNotification };
