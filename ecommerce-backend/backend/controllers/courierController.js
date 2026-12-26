const Joi = require('joi');
const Order = require('../models/Order');
const { dispatch } = require('../services/orders/shipmentIntent');
const Shop = require('../models/Shop');
const {
    COURIER_CREDENTIAL_SELECT,
    applyRedxConfigToShop,
    clearRedxConfigFromShop,
    getCourierSummary
} = require('../services/courierConfigService');
const {
    createRedxPickupStore,
    getRedxAreas,
    getRedxParcelInfo,
    getRedxPickupStoreInfo,
    getRedxPickupStores,
    trackRedxParcel
} = require('../services/redx/redxService');

const redxConfigSchema = Joi.object({
    token: Joi.string().trim().min(10).max(5000).allow('').optional(),
    pickupStoreId: Joi.alternatives().try(Joi.number().integer().positive(), Joi.string().trim().pattern(/^[1-9]\d*$/)).required(),
    pickupStoreName: Joi.string().trim().max(160).allow('').optional(),
    pickupAddress: Joi.string().trim().max(300).allow('').optional(),
    pickupAreaName: Joi.string().trim().max(120).allow('').optional(),
    pickupAreaId: Joi.string().trim().max(120).allow('').optional(),
    enabled: Joi.boolean().optional()
});

const defaultCourierSchema = Joi.object({
    provider: Joi.string().valid('pathao', 'redx', null).required()
});

const shipmentSchema = Joi.object({
    provider: Joi.string().valid('pathao', 'redx').required(),
    retry: Joi.boolean().optional(),
    shipmentInput: Joi.object({
        deliveryArea: Joi.string().trim().max(160).allow('').optional(),
        deliveryAreaId: Joi.string().trim().max(120).allow('').optional(),
        parcelWeight: Joi.alternatives().try(Joi.number().positive(), Joi.string().trim()).optional(),
        instruction: Joi.string().trim().max(500).allow('').optional(),
        isClosedBox: Joi.boolean().optional(),
        declaredValue: Joi.alternatives().try(Joi.number().min(0), Joi.string().trim()).optional(),
        cashCollectionAmount: Joi.alternatives().try(Joi.number().min(0).strict(), Joi.string()).optional()
    }).default({})
});

const redxAreaSearchSchema = Joi.object({
    token: Joi.string().trim().min(10).max(5000).allow('').optional(),
    postCode: Joi.alternatives().try(Joi.number().integer().positive(), Joi.string().trim().max(20).allow('')).optional(),
    districtName: Joi.string().trim().max(80).allow('').optional()
});

const redxPickupStoreSchema = Joi.object({
    token: Joi.string().trim().min(10).max(5000).allow('').optional(),
    name: Joi.string().trim().min(2).max(120).required(),
    phone: Joi.string().trim().min(11).max(20).required(),
    address: Joi.string().trim().min(5).max(300).required(),
    areaId: Joi.alternatives().try(Joi.number().integer().positive(), Joi.string().trim().max(30)).required(),
    enabled: Joi.boolean().optional()
});

const getShop = async (shopId) => {
    const shop = await Shop.findById(shopId).select(COURIER_CREDENTIAL_SELECT);
    if (!shop) {
        const error = new Error('Shop not found');
        error.statusCode = 404;
        throw error;
    }
    return shop;
};

exports.getCourierSettings = async (req, res) => {
    try {
        const shop = await getShop(req.tenantId);
        return res.json({ success: true, data: getCourierSummary(shop) });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ success: false, error: error.message || 'Failed to load courier settings' });
    }
};

exports.configureRedxCourier = async (req, res) => {
    try {
        const { error, value } = redxConfigSchema.validate(req.body);
        if (error) return res.status(400).json({ success: false, error: error.details[0].message });

        const shop = await getShop(req.tenantId);
        const { pickupStore } = await getRedxPickupStoreInfo({
            shop,
            pickupStoreId: value.pickupStoreId,
            token: value.token
        });
        if (!pickupStore || String(pickupStore.id) !== String(value.pickupStoreId)) {
            return res.status(400).json({ success: false, error: 'RedX did not confirm this pickup store ID for the supplied token.' });
        }
        applyRedxConfigToShop(shop, {
            ...value,
            pickupStoreId: String(pickupStore.id),
            pickupStoreName: pickupStore.name || '',
            pickupAddress: pickupStore.address || '',
            pickupAreaName: pickupStore.area_name || '',
            pickupAreaId: String(pickupStore.area_id || '')
        });
        await shop.save();

        return res.json({
            success: true,
            message: 'RedX courier configuration saved.',
            data: getCourierSummary(shop)
        });
    } catch (error) {
        return res.status(error.statusCode || 400).json({ success: false, error: error.message || 'Failed to save RedX courier configuration' });
    }
};

exports.disconnectRedxCourier = async (req, res) => {
    try {
        const shop = await getShop(req.tenantId);
        clearRedxConfigFromShop(shop);
        await shop.save();
        return res.json({
            success: true,
            message: 'RedX courier disconnected.',
            data: getCourierSummary(shop)
        });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ success: false, error: error.message || 'Failed to disconnect RedX courier' });
    }
};

exports.searchRedxAreas = async (req, res) => {
    try {
        const { error, value } = redxAreaSearchSchema.validate(req.body || {});
        if (error) return res.status(400).json({ success: false, error: error.details[0].message });

        const shop = await getShop(req.tenantId);
        const data = await getRedxAreas({
            shop,
            token: value.token,
            postCode: value.postCode,
            districtName: value.districtName
        });

        return res.json({ success: true, data });
    } catch (error) {
        return res.status(error.statusCode || 400).json({ success: false, error: error.message || 'Failed to load RedX areas' });
    }
};

exports.createRedxPickupStoreAndConfigure = async (req, res) => {
    try {
        const { error, value } = redxPickupStoreSchema.validate(req.body);
        if (error) return res.status(400).json({ success: false, error: error.details[0].message });

        const shop = await getShop(req.tenantId);
        const currentSummary = getCourierSummary(shop);
        if (currentSummary.redx.configured) {
            return res.status(400).json({
                success: false,
                error: 'RedX is already configured. Disconnect it before creating another pickup store.'
            });
        }

        const result = await createRedxPickupStore({
            shop,
            token: value.token,
            pickupStoreInput: value
        });
        const pickupStore = result.pickupStore || {};

        applyRedxConfigToShop(shop, {
            token: value.token,
            pickupStoreId: String(pickupStore.id || ''),
            pickupStoreName: pickupStore.name || value.name,
            pickupAddress: pickupStore.address || value.address,
            pickupAreaName: pickupStore.area_name || '',
            pickupAreaId: String(pickupStore.area_id || value.areaId || ''),
            enabled: value.enabled !== false
        });
        await shop.save();

        return res.json({
            success: true,
            message: 'RedX pickup store created and connected.',
            data: getCourierSummary(shop)
        });
    } catch (error) {
        return res.status(error.statusCode || 400).json({ success: false, error: error.message || 'Failed to create RedX pickup store' });
    }
};

exports.getRedxPickupStoreList = async (req, res) => {
    try {
        const shop = await getShop(req.tenantId);
        const data = await getRedxPickupStores({ shop });
        return res.json({ success: true, data });
    } catch (error) {
        return res.status(error.statusCode || 400).json({ success: false, error: error.message || 'Failed to load RedX pickup stores' });
    }
};

exports.setDefaultCourier = async (req, res) => {
    try {
        const { error, value } = defaultCourierSchema.validate(req.body);
        if (error) return res.status(400).json({ success: false, error: error.details[0].message });

        const shop = await getShop(req.tenantId);
        const summary = getCourierSummary(shop);
        if (value.provider === 'pathao' && !summary.pathao.enabled) {
            return res.status(400).json({ success: false, error: 'Pathao is not active for this shop.' });
        }
        if (value.provider === 'redx' && !summary.redx.enabled) {
            return res.status(400).json({ success: false, error: 'RedX is not active for this shop.' });
        }

        shop.couriers = shop.couriers || {};
        shop.couriers.defaultCourier = value.provider;
        await shop.save();

        return res.json({
            success: true,
            message: value.provider ? `${value.provider.toUpperCase()} set as default courier.` : 'Default courier cleared.',
            data: getCourierSummary(shop)
        });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ success: false, error: error.message || 'Failed to update default courier' });
    }
};

exports.createCourierShipment = (req, res) => {
    const { error, value } = shipmentSchema.validate(req.body);
    if (error || value?.provider !== 'redx') {
        return res.status(400).json({ success: false, error: 'Invalid courier request.' });
    }
    return dispatch(req, res, 'redx', value);
};

const getOrderShipment = async ({ orderId, shopId }) => {
    const order = await Order.findOne({ _id: orderId, shop_id: shopId, isDeleted: false });
    if (!order) {
        const error = new Error('Order not found');
        error.statusCode = 404;
        throw error;
    }
    const provider = order.courierShipment?.provider || order.shippingProvider;
    const trackingId = order.courierShipment?.trackingId || order.shipping?.trackingId || order.pathaoConsignmentId;
    if (!provider || !trackingId) {
        const error = new Error('No courier shipment found for this order');
        error.statusCode = 400;
        throw error;
    }
    return { order, provider, trackingId };
};

exports.trackCourierShipment = async (req, res) => {
    try {
        const { provider, trackingId } = await getOrderShipment({ orderId: req.params.id, shopId: req.tenantId });
        const shop = await getShop(req.tenantId);

        if (provider !== 'redx') {
            return res.status(400).json({ success: false, error: 'Tracking is currently available for RedX shipments only.' });
        }

        const data = await trackRedxParcel({ shop, trackingId });
        return res.json({ success: true, data });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ success: false, error: error.message || 'Failed to track courier shipment' });
    }
};

exports.getCourierShipmentInfo = async (req, res) => {
    try {
        const { provider, trackingId } = await getOrderShipment({ orderId: req.params.id, shopId: req.tenantId });
        const shop = await getShop(req.tenantId);

        if (provider !== 'redx') {
            return res.status(400).json({ success: false, error: 'Parcel info is currently available for RedX shipments only.' });
        }

        const data = await getRedxParcelInfo({ shop, trackingId });
        return res.json({ success: true, data });
    } catch (error) {
        return res.status(error.statusCode || 500).json({ success: false, error: error.message || 'Failed to load courier shipment info' });
    }
};
