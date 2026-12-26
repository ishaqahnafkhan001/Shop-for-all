'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Types: { ObjectId } } = require('mongoose');
const AuditLog = require('../models/AuditLog');
const { bind } = require('../services/identity/access');
const { attachHistoricalStatus } = require('../services/orders/orderHistoryService');

const shop = new ObjectId();
const orderId = new ObjectId();
const now = Date.parse('2026-12-21T11:00:00.123Z');

function merchant(role = 'VendorAdmin', permissions = {}) {
    const req = {
        tenantId: shop,
        user: {
            _id: new ObjectId(), accountId: new ObjectId(), membershipId: new ObjectId(),
            sessionFormat: 2, shopId: String(shop), role, permissions
        },
        planAccess: {
            shopOperational: true, isOperational: true,
            features: { activityLogs: true }, limits: { activityLogRetentionDays: 45 }
        }
    };
    bind(req);
    return req;
}

function order() {
    return { _id: orderId, timeline: [{ type: 'order.cancelled', createdAt: new Date(now) }] };
}

test('orders permission cannot read historical activity without a bound activity grant', async t => {
    const find = t.mock.method(AuditLog, 'find', () => assert.fail('No activity query expected'));
    const changedTenant = merchant();
    changedTenant.tenantId = new ObjectId();
    for (const req of [
        merchant('VendorStaff', { orders: true }),
        merchant('VendorStaff', { orders: true, activityLogs: false }),
        merchant('Customer', { activityLogs: true }),
        { ...merchant() }, // Copying a role or permission does not copy the verified binding.
        changedTenant
    ]) {
        const row = order();
        await attachHistoricalStatus(req, [row]);
        assert.deepEqual(row, order());
    }
    assert.equal(find.mock.callCount(), 0);
});

test('inactive or non-entitled plans do not query activity even for owners', async t => {
    const find = t.mock.method(AuditLog, 'find', () => assert.fail('No activity query expected'));
    for (const denial of [
        { features: { activityLogs: false } }, { features: {} },
        { shopOperational: false }, { isOperational: false }
    ]) {
        const req = merchant();
        Object.assign(req.planAccess, denial);
        const row = order();
        await attachHistoricalStatus(req, [row]);
        assert.deepEqual(row, order());
    }
    await attachHistoricalStatus(merchant(), []);
    assert.equal(find.mock.callCount(), 0);
});

for (const [role, days] of [['VendorAdmin', 45], ['VendorStaff', 7]]) {
    test(role + ' history is scoped to this shop, page and retained timestamps', async t => {
        t.mock.timers.enable({ apis: ['Date'], now });
        const req = merchant(role, { orders: true, activityLogs: true });
        req.planAccess.limits.activityLogRetentionDays = days;
        const start = now - days * 86400000;
        const row = order();
        const second = { _id: new ObjectId() };
        const event = {
            entityType: 'Order', action: 'order.status_updated', shop_id: shop, entityId: row._id,
            before: { status: 'Pending' }, after: { status: 'Confirmed' }, createdAt: new Date(start),
            actor: { name: 'Hidden actor' }, metadata: { private: true }
        };
        const fixtures = [
            event, { ...event, createdAt: new Date(start - 1) },
            { ...event, shop_id: new ObjectId(), createdAt: new Date(start + 1) },
            { ...event, entityId: new ObjectId(), createdAt: new Date(start + 2) },
            { ...event, action: 'order.updated', createdAt: new Date(start + 3) },
            { ...event, entityType: 'ReturnRequest', createdAt: new Date(start + 4) },
            { ...event, before: { status: 'Confirmed' }, after: { status: 'Processing' }, createdAt: new Date(now - 1) }
        ];
        const find = t.mock.method(AuditLog, 'find', filter => {
            assert.deepEqual(filter, {
                shop_id: shop, entityType: 'Order', action: 'order.status_updated',
                entityId: { $in: [row._id, second._id] }, createdAt: { $gte: new Date(start) }
            });
            return {
                select(fields) {
                    assert.deepEqual(fields.split(' ').sort(), ['after.status', 'before.status', 'createdAt', 'entityId']);
                    return this;
                },
                sort(sort) {
                    assert.deepEqual(sort, { createdAt: 1, _id: 1 });
                    return this;
                },
                async lean() {
                    return fixtures.filter(item => item.shop_id.equals(filter.shop_id) &&
                        item.entityType === filter.entityType && item.action === filter.action &&
                        filter.entityId.$in.some(id => item.entityId.equals(id)) && item.createdAt >= filter.createdAt.$gte);
                }
            };
        });
        await attachHistoricalStatus(req, [row, second]);
        assert.equal(find.mock.callCount(), 1);
        assert.deepEqual(row.timeline.map(entry => entry.createdAt.getTime()), [start, now - 1, now]);
        assert.deepEqual(row.timeline[0], {
            type: 'order.status_updated', message: 'Pending → Confirmed', actorType: 'vendor', createdAt: new Date(start)
        });
        assert.deepEqual(second.timeline, []);
    });
}
