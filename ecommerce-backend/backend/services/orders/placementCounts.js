'use strict';

const Order = require('../../models/Order');

// Shop placements count one server-created order. Product placements count
// one order/product pair regardless of quantity, line or variant count.
const productPlacements = (shop_id, from, to, productId, session) => Order.aggregate([
    { $match: { shop_id, isDeleted: false, createdAt: { $gte: from, $lt: to },
        ...(productId && { 'items.productId': productId }) } },
    { $project: { products: { $setUnion: ['$items.productId', []] } } },
    { $unwind: '$products' },
    ...(productId ? [{ $match: { products: productId } }] : []),
    { $group: { _id: '$products', orders: { $sum: 1 } } }
]).limit(10001).option({ maxTimeMS: 6000 }).session(session || null);

const shopPlacements = (shop_id, from, to, session) => Order.countDocuments({
    shop_id, isDeleted: false, createdAt: { $gte: from, $lt: to }
}).session(session || null).maxTimeMS(5000);

module.exports = { productPlacements, shopPlacements };
