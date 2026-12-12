'use strict';

const Account = require('../../models/Account');
const User = require('../../models/User');
const { RECENT_AUTH_MAX_AGE_MS } = require('../../middlewares/platformAuthorization');

const fault = (code = 'FINANCE_FORBIDDEN', status = 403) => Object.assign(new Error(code), { code, status });
const allowed = ({ accountId, userId, role, sessionVersion, accountRevision }) =>
    ['BillingAdmin', 'SuperAdmin'].includes(role) && Number.isSafeInteger(sessionVersion) &&
    Number.isSafeInteger(accountRevision) && accountRevision >= 0 && sessionVersion >= 0 && /^[a-f0-9]{24}$/.test(String(accountId)) && /^[a-f0-9]{24}$/.test(String(userId)) &&
    (process.env.COD_FINANCE_GRANTS || '').split(',').includes([accountId, userId, role].join(':'));

function principal(req) {
    const actor = { accountId: req.user?.accountId, userId: req.user?._id,
        role: req.user?.role, accountRevision: req.user?.authRevision, sessionVersion: req.platformSessionVersion };
    const time = req.platformAuthTime;
    if (!allowed(actor) || !Number.isSafeInteger(time) || req.user.authTime !== time ||
        time > Date.now() || Date.now() - time > RECENT_AUTH_MAX_AGE_MS) throw fault();
    return actor;
}

// Re-read both identities inside the transaction. A revocation racing a write
// must conflict with the same documents and force authorization to run again.
async function authorize(actor, session) {
    if (!allowed(actor)) throw fault();
    const account = { _id: actor.accountId, status: 'Active', platformRole: actor.role,
        authRevision: actor.accountRevision || { $in: [0, null] },
        emailVerified: true, emailVerifiedAt: { $type: 'date', $lte: new Date() } };
    const user = { _id: actor.userId, status: 'Active', role: actor.role, shop_id: null,
        membership_id: null, account_id: actor.accountId, sessionVersion: actor.sessionVersion };
    const identity = await Account.findOne(account).select('email').session(session || null).lean();
    if (!identity?.email || await require('../../models/ShopMembership').exists({ account_id: actor.accountId })
        .session(session || null) || await User.exists({ account_id: actor.accountId, _id: { $ne: actor.userId } })
        .session(session || null)) throw fault();
    user.email = identity.email;
    for (const [Model, filter] of [[Account, account], [User, user]]) {
        const found = session
            ? (await Model.updateOne(filter, { $inc: { __v: 1 } }, { session, timestamps: false })).matchedCount
            : await Model.exists(filter);
        if (!found) throw fault();
    }
}
module.exports = { authorize, principal, fault };
