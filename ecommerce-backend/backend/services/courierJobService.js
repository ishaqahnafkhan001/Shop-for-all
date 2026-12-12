const { CollectionHold, shipmentAmount } = require('./orders/codPolicy');
const { loadShipmentOrder, holdSync, confirmPendingShipment } = require('./orders/dispatchOrderService');
const Shop = require('../models/Shop');
const { processPathaoSyncJob } = require('./pathaoSyncJobService');
const { createRedxParcel } = require('./redx/redxService');
const { assertJobEntitlementStillValid } = require('./workers/jobEntitlementService');
const { COURIER_CREDENTIAL_SELECT } = require('./courierConfigService');

const processRedxCreateParcelJob = async (job) => {
    let order = await loadShipmentOrder(job);
    if (order.courierShipment?.provider === 'redx' && order.courierShipment?.trackingId) return;
    const shipmentInput = job.payload?.shipmentInput || {};
    shipmentAmount(order, shipmentInput.cashCollectionAmount);

    const shop = await Shop.findById(job.shop_id).select(COURIER_CREDENTIAL_SELECT);
    if (!shop) throw new Error('Shop not found for RedX parcel creation');

    const startedAt = new Date();
    order.shippingProvider = 'redx';
    order.courierShipment = {
        ...(order.courierShipment || {}),
        provider: 'redx',
        status: 'syncing',
        trackingId: '',
        lastError: '',
        lastSyncedAt: startedAt
    };
    await order.save();

    try {
        await assertJobEntitlementStillValid({ job });
        order = await loadShipmentOrder(job);
        shipmentAmount(order, shipmentInput.cashCollectionAmount);
        const result = await createRedxParcel({
            shop,
            order,
            shipmentInput
        });

        order.shippingProvider = 'redx';
        order.shipping.courier = 'RedX';
        order.shipping.trackingId = result.trackingId;
        order.courierShipment = {
            provider: 'redx',
            trackingId: result.trackingId,
            status: 'synced',
            charge: Number(result.rawResponse?.charge || 0),
            createdAt: new Date(),
            lastSyncedAt: new Date(),
            lastError: '',
            rawResponse: result.rawResponse
        };
        await order.save();
    } catch (error) {
        if (error instanceof CollectionHold) return holdSync(order, 'redx', startedAt, error);
        order.shippingProvider = 'redx';
        order.courierShipment = {
            ...(order.courierShipment || {}),
            provider: 'redx',
            status: 'failed',
            lastError: String(error.message || error).slice(0, 1000),
            lastSyncedAt: new Date()
        };
        await order.save();
        throw error;
    }
    await confirmPendingShipment(order);
};

const processCourierJob = async (job) => {
    try {
        if (job.name === 'pathao.sync_order') {
            return await processPathaoSyncJob(job);
        }

        if (job.name === 'courier.create_parcel' && job.payload?.provider === 'redx') {
            return await processRedxCreateParcelJob(job);
        }
        throw new Error(`Unsupported courier job: ${job.name}`);
    } catch (error) {
        // The worker cancels a deterministic policy hold. Retrying it without
        // reconciliation could dispatch a stale order after a later edit.
        if (error instanceof CollectionHold) return { cancelled: true, reason: error.message };
        throw error;
    }
};

module.exports = {
    processCourierJob,
    processRedxCreateParcelJob
};
