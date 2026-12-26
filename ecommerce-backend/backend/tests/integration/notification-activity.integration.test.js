'use strict';

const { randomUUID } = require('node:crypto');
const test = require('node:test');
const assert = require('node:assert/strict');
const { createLaunchSafetyContext } = require('../helpers/launchSafetyHarness');
const { claimNextJob } = require('../../services/jobQueueService');
const { LOW_STOCK_ALERT_QUEUE, processLowStockAlertJob } = require('../../services/inventoryLowStockAlertService');
const AuditLog = require('../../models/AuditLog');

test('one inventory notice per threshold crossing survives an email retry, later crossings are distinct', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const vendor = ctx.vendorAClient();
    const { product, variant } = ctx.data.products.productA;
    const threshold = variant.inventory.lowStockThreshold;
    const adjust = async quantity => {
        const result = await vendor.unsafePatch('/api/admin/inventory/stock', {
            productId: String(product._id), variantId: String(variant._id),
            quantity, idempotencyKey: randomUUID(), reason: 'Alert test'
        });
        assert.equal(result.status, 200);
    };
    const inventory = async client => {
        const result = await client.get('/api/admin/notifications?type=inventory');
        assert.equal(result.status, 200);
        return result.body.data;
    };
    const claim = () => claimNextJob({ queues: [LOW_STOCK_ALERT_QUEUE] });
    let attempts = 0;
    t.mock.method(require('../../services/vendorNotificationEmailService'), 'sendVendorNotificationEmail', async () => {
        if (!attempts++) throw new Error('Sandbox transport timeout');
        return true;
    });
    const drop = threshold - variant.stock;
    assert.ok(drop < 0);
    await adjust(drop);
    const job = await claim();
    assert.ok(job);
    await assert.rejects(processLowStockAlertJob(job), /Sandbox transport timeout/);
    const [notice] = await inventory(vendor);
    assert.ok(notice.message.includes('has ' + threshold + ' left'));
    assert.ok(notice.message.includes('threshold is ' + threshold));
    await vendor.unsafePatch('/api/admin/notifications/' + notice._id + '/read', {});
    await processLowStockAlertJob(job);
    const retried = await inventory(vendor);
    assert.equal(retried.length, 1);
    assert.equal(retried[0]._id, notice._id);
    assert.ok(retried[0].readAt);
    assert.deepEqual(await inventory(ctx.vendorBClient()), []);
    await adjust(-drop);
    await adjust(drop);
    const next = await claim();
    assert.notEqual(String(next._id), String(job._id));
    await processLowStockAlertJob(next);
    const updated = await inventory(vendor);
    assert.equal(updated.length, 2);
    assert.equal(updated.filter(x => !x.readAt).length, 1);
    await adjust(-drop);
});

test('actor and action searches apply literal text, shop, permission, retention, filters and pagination', async t => {
    const ctx = await createLaunchSafetyContext(t);
    const { shopA, shopB } = ctx.data.shops;
    const path = '/api/admin/audit-logs?';
    const actor = { name: 'Mel QA', role: 'VendorStaff' };
    const entry = { shop_id: shopA._id, action: 'catalog.updated', entityType: 'Product', actor };
    await AuditLog.insertMany([
        entry, { ...entry, actor: { name: 'Another owner', role: 'VendorAdmin' }, entityType: 'Order', action: 'order.changed' },
        { ...entry, action: 'catalogXupdated', severity: 'warning' },
        { ...entry, createdAt: new Date(Date.now() - 46 * 86400000) },
        { ...entry, shop_id: shopB._id }
    ]);
    const find = async query => {
        const result = await ctx.vendorAClient().get(path + query);
        assert.equal(result.status, 200);
        return result.body;
    };
    const first = await find('search=MeL%20Qa&limit=1');
    assert.equal(first.pagination.total, 2);
    assert.equal(first.data.length, 1);
    const next = await find('search=mel%20qa&limit=1&page=2');
    assert.notEqual(next.data[0]._id, first.data[0]._id);
    assert.equal((await find('search=CATALOG.updated')).pagination.total, 1);
    assert.equal((await find('search=VendorStaff&entityType=Product&severity=warning')).pagination.total, 1);
    assert.equal((await find('search=Mel&action=order.changed')).pagination.total, 0);
    assert.equal((await find('search=.%2A')).pagination.total, 0);
    assert.equal((await ctx.staffAClient().get(path + 'search=mel')).status, 403);
    assert.equal((await ctx.vendorAClient().get(path + 'search=' + 'a'.repeat(81))).status, 400);
});
