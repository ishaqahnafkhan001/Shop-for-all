'use strict';

const assert = require('node:assert/strict');
const Order = require('../../models/Order');
const { PURPOSES, createOtp } = require('../../services/otpService');
const { normalizeBDPhone } = require('../../utils/phoneUtils');

// Issue the isolated fixture's access code locally so no SMS can leave the test.
// The verification route and subsequent access-token checks are the real ones.
async function assertSelectionTracking(ctx, orderId, kind) {
    const shopId = ctx.data.shops.shopA._id;
    const order = await Order.findOne({ _id: orderId, shop_id: shopId }).lean();
    const phone = normalizeBDPhone(order.shipping.address.phone);
    const client = ctx.client();
    const base = '/api/storefront/launchshopa';
    const route = base + '/track-order/' + orderId;
    const noAccess = await client.get(route);
    assert.equal(noAccess.status, 401);
    const issued = await createOtp({
        identifier: phone, channel: 'sms', purpose: PURPOSES.publicOrderAccess,
        metadata: { shopId, orderId: order._id }, enforceCooldown: false
    });
    const verified = await client.unsafePost(base + '/orders/' + orderId + '/access/verify-otp', {
        phone, otp: issued.otp
    });
    assert.equal(verified.status, 200);
    const headers = { 'x-order-access-token': verified.body.accessToken };
    const response = await client.get(route, { headers });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.equal(response.body.totalAmount, order.pricing.total);
    assert.equal(response.body.items.length, order.items.length);
    const allowed = new Set(['kind', 'groupId', 'recordId', 'role', 'name', 'roleName',
        'vehicleId', 'vehicle', 'number', 'status', 'author', 'isbn', 'format', 'edition', 'fee']);
    for (const [i, line] of response.body.items.entries()) {
        const stored = order.items[i];
        assert.equal(line.variantId, String(stored.variantId));
        assert.equal(line.quantity, stored.quantity);
        assert.equal(line.price, stored.price);
        assert.equal(line.selection.kind, kind);
        assert.equal(line.selection.groupId, stored.selection.groupId);
        assert.equal(line.selection.role, stored.selection.role);
        // The customer sees the agreed delivery label for a scheduled container.
        // Reservation IDs, capacity, private messages and raw scheduling fields stay private.
        const window = kind === 'boxly' && stored.selection.role === 'box' ? stored.selection.deliveryWindow : undefined;
        assert.equal(line.selection.deliveryWindow, window);
        for (const key of Object.keys(line.selection)) {
            if (key === 'deliveryWindow' && window) continue;
            assert.ok(allowed.has(key), 'Private selection field');
        }
        if (stored.selection.message) assert.ok(!response.text.includes(stored.selection.message));
    }
    assert.doesNotMatch(response.text, /assetId|resourceId|data:image|proof|আমার ঢাকা|buyingPrice|costPrice/i);
    const neighbor = await client.get('/api/storefront/launchshopb/track-order/' + orderId, { headers });
    assert.equal(neighbor.status, 404);
}

module.exports = { assertSelectionTracking };
