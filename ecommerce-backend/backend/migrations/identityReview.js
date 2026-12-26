'use strict';

const { PLATFORM_ROLES } = require('../config/platformPermissions');

// Produce counts only. Unresolved records are reviewed in place by a separately
// authorized custodian. No inferred link or generated credential leaves Mongo.
async function identityReview(db) {
    const results = [];
    const lookup = (from, localField, as, foreignField = '_id') =>
        ({ $lookup: { from, localField, foreignField, as } });
    const match = (a, b) => ({ $eq: [a, b] });
    const one = field => match({ $size: field }, 1);
    const first = path => ({ $arrayElemAt: [path, 0] });
    const check = async (source, joins, valid, extra = {}) => {
        const [row] = await db.collection(source).aggregate([
            { $match: extra }, ...joins, { $match: { $expr: { $not: [{ $and: valid }] } } }, { $count: 'count' }
        ], { allowDiskUse: false, maxTimeMS: 60000 }).toArray();
        if (row) results.push({ name: source, reason: 'identity-review-required', count: row.count });
    };
    await check('users', [
        lookup('accounts', 'account_id', 'a'), lookup('shopmemberships', 'membership_id', 'm'),
        lookup('shops', 'shop_id', 's'), lookup('staffpermissions', '_id', 'g', 'legacyUser_id')
    ], [one('$a'), match('$email', first('$a.email')), { $cond: [
        { $in: ['$role', PLATFORM_ROLES] },
        { $and: [match('$role', first('$a.platformRole')), match({ $ifNull: ['$shop_id', null] }, null),
            match({ $ifNull: ['$membership_id', null] }, null)] },
        { $and: [one('$s'), one('$m'), match(first('$a.platformRole'), 'None'),
            match('$role', first('$m.role')), match('$status', first('$m.status')),
            match('$shop_id', first('$m.shop_id')), match('$_id', first('$m.legacyUser_id')),
            match('$account_id', first('$m.account_id')),
            { $or: [{ $ne: ['$role', 'VendorStaff'] }, one('$g')] }] }
    ] }], { checkoutGuest: { $ne: true } });
    for (const name of ['shopmemberships', 'staffpermissions']) {
        await check(name, [lookup('users', 'legacyUser_id', 'u')], [
            one('$u'), match('$shop_id', first('$u.shop_id')), match('$account_id', first('$u.account_id')),
            match(name === 'shopmemberships' ? '$_id' : '$membership_id', first('$u.membership_id')),
            match(name === 'shopmemberships' ? '$role' : 'VendorStaff', first('$u.role'))
        ]);
    }
    await check('accounts', [lookup('users', '_id', 'u', 'account_id')], [one('$u')], { platformRole: { $in: PLATFORM_ROLES } });
    return results;
}

module.exports = { identityReview };
