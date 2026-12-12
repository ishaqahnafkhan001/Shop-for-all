const { CollectionHold, shipmentAmount } = require('./orders/codPolicy');
const { loadShipmentOrder, holdSync, confirmPendingShipment } = require('./orders/dispatchOrderService');
const Shop = require('../models/Shop');
const { getPathaoToken, createPathaoOrder } = require('./pathaoService');
const { toLocalBDPhone } = require('../utils/phoneUtils');
const { assertJobEntitlementStillValid } = require('./workers/jobEntitlementService');
const { COURIER_CREDENTIAL_SELECT } = require('./courierConfigService');

const normalizePathaoPhone = (phone) => {
    const localPhone = toLocalBDPhone(phone);
    return localPhone || phone;
};

const toPositiveNumber = (value, fallback) => {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : fallback;
};

const buildPathaoPayload = ({ order, shop, payload = {} }) => ({
    store_id: shop.pathaoStoreId,
    merchant_order_id: order._id.toString(),
    recipient_name: payload.recipient_name || order.shipping?.address?.fullName,
    recipient_phone: normalizePathaoPhone(payload.recipient_phone || order.shipping?.address?.phone),
    recipient_address: payload.recipient_address || order.shipping?.address?.addressLine,
    delivery_type: 48,
    item_type: 2,
    special_instruction: payload.special_instruction || '',
    item_quantity: order.items.reduce((sum, item) => sum + item.quantity, 0),
    item_weight: toPositiveNumber(payload.item_weight, 0.5),
    amount_to_collect: shipmentAmount(order, payload.amount_to_collect)
});

const processPathaoSyncJob = async (job) => {
    if (job.name !== 'pathao.sync_order') {
        throw new Error(`Unsupported courier job: ${job.name}`);
    }

    let order = await loadShipmentOrder(job);
    if (order.isPathaoSynced) return;
    const payload = job.payload?.request || {};
    shipmentAmount(order, payload.amount_to_collect);

    const shop = await Shop.findById(job.shop_id).select(COURIER_CREDENTIAL_SELECT);
    if (!shop) throw new Error('Shop not found for Pathao sync');
    if (!shop.pathaoStoreId) throw new Error('Pathao store location is not configured');

    const startedAt = new Date();
    order.pathaoSyncStatus = 'syncing';
    order.pathaoLastError = '';
    order.shippingProvider = 'pathao';
    order.courierShipment = {
        ...(order.courierShipment || {}),
        provider: 'pathao',
        status: 'syncing',
        trackingId: order.pathaoConsignmentId || '',
        lastError: '',
        lastSyncedAt: startedAt
    };
    await order.save();

    try {
        await assertJobEntitlementStillValid({ job });
        order = await loadShipmentOrder(job);
        shipmentAmount(order, payload.amount_to_collect);
        const customCreds = shop.pathaoCredentials && shop.pathaoCredentials.client_id ? shop.pathaoCredentials : null;
        const token = await getPathaoToken(customCreds);
        const isLive = customCreds ? Boolean(customCreds.isLive) : null;
        // Payment, cancellation or job ownership may have changed while acquiring the token.
        await assertJobEntitlementStillValid({ job });
        order = await loadShipmentOrder(job);
        const pathaoPayload = buildPathaoPayload({ order, shop, payload });
        const pathaoRes = await createPathaoOrder(token, pathaoPayload, isLive);

        if (pathaoRes.type !== 'success') {
            throw new Error('Pathao sync failed');
        }

        order.pathaoConsignmentId = pathaoRes.data.consignment_id;
        order.isPathaoSynced = true;
        order.pathaoSyncStatus = 'synced';
        order.pathaoLastError = '';
        order.shippingProvider = 'pathao';
        order.shipping.courier = 'Pathao';
        order.shipping.trackingId = pathaoRes.data.consignment_id || '';
        order.courierShipment = {
            provider: 'pathao',
            trackingId: pathaoRes.data.consignment_id || '',
            status: 'synced',
            charge: Number(pathaoRes.data.charge || 0),
            createdAt: new Date(),
            lastSyncedAt: new Date(),
            lastError: '',
            rawResponse: pathaoRes.data || pathaoRes
        };
        await order.save();
    } catch (error) {
        if (error instanceof CollectionHold) return holdSync(order, 'pathao', startedAt, error);
        order.pathaoSyncStatus = 'failed';
        order.pathaoLastError = String(error.message || error).slice(0, 1000);
        order.shippingProvider = 'pathao';
        order.courierShipment = {
            ...(order.courierShipment || {}),
            provider: 'pathao',
            status: 'failed',
            lastError: order.pathaoLastError,
            lastSyncedAt: new Date()
        };
        await order.save();
        throw error;
    }
    await confirmPendingShipment(order);
};

module.exports = {
    processPathaoSyncJob
};
