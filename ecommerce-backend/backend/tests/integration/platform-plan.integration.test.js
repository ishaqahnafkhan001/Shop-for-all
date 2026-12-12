'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { createLaunchSafetyContext } = require('../helpers/launchSafetyHarness');
const { PLATFORM_ROLES } = require('../../config/platformPermissions');
const { RECENT_AUTH_MAX_AGE_MS } = require('../../middlewares/platformAuthorization');
const Account = require('../../models/Account');
const User = require('../../models/User');
const Subscription = require('../../models/Subscription');
const PlatformAuditLog = require('../../models/PlatformAuditLog');
const PlatformAuditOutbox = require('../../models/PlatformAuditOutbox');
const logger = require('../../services/logger');

// Compare the entire synthetic database, including queues, events and caches
// persisted in Mongo. No HTTP response alone proves that a denial was inert.
async function snapshot() {
    const collections = await mongoose.connection.db.collections();
    const rows = {};
    for (const c of collections) {
        const docs = await c.find().sort({ _id: 1 }).toArray();
        if (docs.length) rows[c.collectionName] = JSON.stringify(docs);
    }
    return rows;
}

test('PL-10 every platform role and both PATCH routes enforce capability, fresh proof and unchanged state on denial', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { account, user } = ctx.data.identities.superAdmin;
    const shopId = ctx.data.shops.shopA._id;
    const generic = '/api/super-admin/shops/' + shopId;
    const dedicated = generic + '/plan';
    const client = ctx.client();
    const denied = [];
    const warn = logger.warn;
    t.mock.method(logger, 'warn', (event, data) => {
        if (event === 'shop.plan_change_denied') denied.push(data);
        else warn(event, data);
    });
    const issue = (claims = {}) => {
        client.jar.token = jwt.sign({ id: user._id, accountId: account._id,
            authTime: Date.now(), ...claims }, process.env.JWT_SECRET, { expiresIn: '1h' });
    };
    const body = { plan: { slug: 'growth' }, reason: 'Synthetic authorization check' };
    const deny = async (paths, expected = 403, payload = body) => {
        const prior = await snapshot();
        for (const path of paths) {
            const count = denied.length;
            const result = await client.unsafePatch(path, payload);
            assert.equal(result.status, expected, path + ' ' + JSON.stringify(result.body));
            assert.doesNotMatch(result.text, /passwordHash|sessionVersion|billingEmail|entitlementVersion/i);
            if ([401, 403].includes(expected)) {
                assert.equal(denied.length, count + 1);
                assert.deepEqual(Object.keys(denied.at(-1)).sort(), ['actorId', 'shopId', 'status']);
                assert.equal(denied.at(-1).status, expected);
                assert.equal(denied.at(-1).shopId, String(shopId));
            }
        }
        const next = await snapshot();
        for (const name of new Set([...Object.keys(prior), ...Object.keys(next)])) {
            assert.ok(prior[name] === next[name], 'denied request mutated ' + name);
        }
    };
    const routes = [dedicated, generic];
    await deny(routes, 401);
    issue({ accountId: undefined, role: 'SuperAdmin' });
    await deny(routes);
    await User.updateOne({ _id: user._id }, { $set: { account_id: new mongoose.Types.ObjectId() } });
    issue();
    await deny(routes);
    await User.updateOne({ _id: user._id }, { $set: { account_id: account._id } });
    for (const claims of [
        { authTime: Date.now() - RECENT_AUTH_MAX_AGE_MS - 5000 },
        { authTime: Date.now() + 60000 }, { authTime: undefined }, { authTime: 'invalid' }
    ]) {
        issue(claims);
        await deny(routes);
    }
    issue();
    await deny(routes, 400, { ...body, status: 'Suspended' });
    await deny(routes, 400, { ...body, plan: null });
    await deny(routes, 400, { ...body, plan: { slug: 'constructor' } });
    await User.updateOne({ _id: user._id }, { $inc: { sessionVersion: 1 } });
    await deny(routes, 401);
    await User.updateOne({ _id: user._id }, { $set: { sessionVersion: 0 } });
    const setRole = async role => {
        await Account.updateOne({ _id: account._id }, { $set: { platformRole: role } });
        await User.updateOne({ _id: user._id }, { $set: { role } });
        issue();
    };
    for (const role of PLATFORM_ROLES) {
        await setRole(role);
        if (role === 'SuperAdmin') continue;
        if (role === 'BillingAdmin') await deny([generic]);
        else await deny(routes);
        if (role === 'PlatformOps') await deny([generic], 403, { ...body, status: 'Suspended' });
    }

    // Exercise successes last so deferred vendor notifications cannot mask a denial.
    let events = 0;
    for (const [role, path, slug] of [
        ['BillingAdmin', dedicated, 'growth'],
        ['SuperAdmin', generic, 'starter'],
        ['SuperAdmin', dedicated, 'pro']
    ]) {
        await setRole(role);
        const before = await Subscription.findOne({ shopId }).lean();
        const result = await client.unsafePatch(path, { ...body, plan: { slug } });
        assert.equal(result.status, 200, JSON.stringify(result.body));
        assert.doesNotMatch(result.text, /passwordHash|sessionVersion|apiSecret|accessToken/i);
        const after = await Subscription.findOne({ shopId }).lean();
        assert.equal(after.activePlanSlug, slug);
        assert.equal(after.entitlementVersion, Number(before.entitlementVersion || 0) + 1);
        const logs = await PlatformAuditLog.find({ action: 'shop.plan_changed', shop_id: shopId }).sort({ _id: 1 }).lean();
        assert.equal(logs.length, ++events);
        assert.equal(logs.at(-1).actorRole, role);
        assert.equal(logs.at(-1).reason, body.reason);
        assert.equal(logs.at(-1).metadata.toPlan, slug);
        assert.equal(await PlatformAuditOutbox.countDocuments({ eventType: 'shop.plan_changed' }), events);
    }
});
