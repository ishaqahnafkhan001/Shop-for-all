const { shipmentAmount } = require('./orders/codPolicy');
const Shop = require('../models/Shop');
const { getPathaoToken, createPathaoOrder } = require('./pathaoService');
const { toLocalBDPhone } = require('../utils/phoneUtils');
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

const loadPathaoShop = (shopId, session) =>
    Shop.findById(shopId).select(COURIER_CREDENTIAL_SELECT).session(session);

async function preparePathao(shop) {
    if (!shop.pathaoStoreId) throw new Error('Pathao location missing');
    const saved = shop.pathaoCredentials;
    const credentials = saved && (saved.client_id || saved.client_secret || saved.username || saved.password) ? saved : null;
    return { token: await getPathaoToken(credentials, shop._id), isLive: credentials ? Boolean(credentials.isLive) : null };
}

async function sendPathao({ order, shop, payload }, authentication) {
    const request = buildPathaoPayload({ order, shop, payload: payload.request });
    const response = await createPathaoOrder(authentication.token, request, authentication.isLive);
    return response?.type === 'success' ? response.data?.consignment_id : null;
}

module.exports = { loadPathaoShop, preparePathao, sendPathao };
