'use strict';

const axios = require('axios');
const { createLaunchSafetyContext, Order, Shop } = require('./launchSafetyHarness');
const { encryptSecret, sealPathao } = require('../../utils/secretCrypto');

const redx = (cashCollectionAmount, retry = false) => ({ provider: 'redx', retry,
    shipmentInput: { deliveryArea: 'Dhaka', deliveryAreaId: '11', cashCollectionAmount } });

const courierContext = async (t, existing) => {
    const ctx = existing || await createLaunchSafetyContext(t);
    const { shopA } = ctx.data.shops, { orderA } = ctx.data.orders;
    const vendor = ctx.vendorAClient();
    const endpoint = '/api/admin/orders/' + orderA._id;
    const scope = { _id: orderA._id, shop_id: shopA._id };
    const setOrder = fields => Order.updateOne(scope, { $set: fields });
    await Shop.updateOne({ _id: shopA._id }, { $set: {
        pathaoStoreId: 42, 'couriers.redx.enabled': true, 'couriers.redx.status': 'Active',
        'couriers.redx.pickupStoreId': '42', 'couriers.redx.tokenEncrypted': encryptSecret('synthetic', { shopId: shopA._id, field:'redx.token' }),
        pathaoCredentials: sealPathao(shopA._id, { client_id: 'synthetic', client_secret:'fixture',
            username:'synthetic', password:'fixture', isLive:false })
    } });
    const calls = [];
    const originalAdapter = axios.defaults.adapter;
    const previousBase = process.env.REDX_BASE_URL;
    process.env.REDX_BASE_URL = 'https://redx.invalid';
    let onToken, onParcel;
    axios.defaults.adapter = async config => {
        if (config.url.endsWith('/issue-token')) {
            calls.push('token');
            if (onToken) await onToken();
            return { data: { access_token: 'synthetic' } };
        }
        if (config.url.endsWith('/orders')) {
            calls.push(['pathao', JSON.parse(config.data).amount_to_collect]);
            return { data: { type: 'success', data: { consignment_id: 'synthetic-pathao' } } };
        }
        if (config.url.endsWith('/parcel')) {
            calls.push(['redx', JSON.parse(config.data).cash_collection_amount]);
            if (onParcel) await onParcel();
            return { data: { tracking_id: 'synthetic-redx' } };
        }
        throw new Error('Unexpected test transport');
    };
    t.after(() => {
        axios.defaults.adapter = originalAdapter;
        if (previousBase === undefined) delete process.env.REDX_BASE_URL;
        else process.env.REDX_BASE_URL = previousBase;
    });
    return { ctx, scope, vendor, endpoint, setOrder, calls,
        duringToken: fn => { onToken = fn; }, duringParcel: fn => { onParcel = fn; } };
};

module.exports = { courierContext, redx };
