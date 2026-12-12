'use strict';

const mongoose = require('mongoose');
const Shop = require('../models/Shop');
const Product = require('../models/Product');
const AnalyticsEvent = require('../models/AnalyticsEvent');
const ProductDailyMetric = require('../models/ProductDailyMetric');
const ShopDailyMetric = require('../models/ShopDailyMetric');
const { dayKey, VERSION } = require('../services/orders/reportingMetrics');
const { readSales } = require('../services/orders/salesReportService');
const { productPlacements, shopPlacements } = require('../services/orders/placementCounts');
const DAY = 86400000;
const cap = rows => {
    if (rows.length > 10000) throw Error('Rollup volume requires review.');
    return rows;
};
const rate = (part, total) => total ? Math.round(10000 * part / total) / 100 : 0;

async function buildDay(shop_id, from, to, session) {
    const report = await readSales({ tenantId: shop_id, from, to }, session);
    const events = cap(await AnalyticsEvent.aggregate([
        { $match: { shop_id, createdAt: { $gte: from, $lt: to }, origin: 'storefront-v1',
            eventType: { $in: ['product_view', 'add_to_cart', 'begin_checkout'] } } },
        { $group: { _id: '$product_id',
            views: { $sum: { $cond: [{ $eq: ['$eventType', 'product_view'] }, 1, 0] } },
            addToCarts: { $sum: { $cond: [{ $eq: ['$eventType', 'add_to_cart'] }, 1, 0] } },
            checkouts: { $sum: { $cond: [{ $eq: ['$eventType', 'begin_checkout'] }, 1, 0] } } } },
        { $limit: 10001 }
    ]).session(session).option({ maxTimeMS: 5000 }));
    const products = new Map();
    const blank = () => ({ shop_id, date: from, metricVersion: VERSION, incomplete: report.meta.incomplete,
        views: 0, addToCarts: 0, checkouts: 0, orders: 0, deliveredOrders: 0,
        netSalesPaisa: 0, revenue: 0, deliveredRevenue: 0, rolledUpAt: new Date() });
    const ensure = id => {
        const key = String(id);
        if (!mongoose.isObjectIdOrHexString(key)) throw Error('Missing rollup product identity.');
        if (!products.has(key)) products.set(key, { ...blank(), product_id: id });
        return products.get(key);
    };
    const shop = blank();
    const known = new Set((await Product.find({ shop_id, _id: { $in: events.map(row => row._id).filter(Boolean) } })
        .select('_id').session(session).maxTimeMS(5000).lean()).map(row => String(row._id)));
    for (const row of events) {
        if (row._id && !known.has(String(row._id))) continue;
        for (const field of ['views', 'addToCarts', 'checkouts']) {
            shop[field] += row[field];
            if (row._id) ensure(row._id)[field] += row[field];
        }
    }
    // Only server-side records contribute to placement and monetary fields.
    shop.orders = await shopPlacements(shop_id, from, to, session);
    for (const row of cap(await productPlacements(shop_id, from, to, null, session))) ensure(row._id).orders = row.orders;
    const apply = (metric, row) => Object.assign(metric, { deliveredOrders: row.orders, netSalesPaisa: row.paisa.revenue,
        revenue: row.revenue, deliveredRevenue: row.revenue });
    apply(shop, report.summary);
    for (const row of report.products) apply(ensure(row._id), row);

    // A removed source may leave a stale total. Reset only our own prior rows.
    const existing = cap(await ProductDailyMetric.find({ shop_id, date: from }).select('product_id metricVersion')
        .limit(10001).maxTimeMS(5000).session(session).lean());
    if (existing.some(row => row.metricVersion !== VERSION) ||
        await ShopDailyMetric.exists({ shop_id, date: from, metricVersion: { $ne: VERSION } }).session(session))
        throw Error('An incompatible rollup requires review.');
    for (const row of existing) ensure(row.product_id);
    if (products.size > 10000) throw Error('Rollup volume requires review.');
    for (const row of [shop, ...products.values()]) {
        row.conversionRate = rate(row.orders, row.views);
        row.checkoutRate = rate(row.checkouts, row.views);
    }
    return { shop, products };
}

async function rollupDay(date = new Date(Date.now() - DAY)) {
    const key = dayKey(date);
    const from = new Date(key + 'T00:00:00+06:00'), to = new Date(+from + DAY);
    if (+from < Date.now() - AnalyticsEvent.RAW_RETENTION_DAYS * DAY || +from > Date.now())
        throw Error('Rollup date exceeds the raw observation window.');
    let productMetrics = 0, shopMetrics = 0;
    const shops = Shop.find({}).sort({ _id: 1 }).select('_id').lean().cursor({ batchSize: 25 });
    for await (const { _id: shop_id } of shops) {
        productMetrics += await mongoose.connection.transaction(async session => {
            const { shop, products } = await buildDay(shop_id, from, to, session);
            for (const metric of products.values()) {
                await ProductDailyMetric.updateOne({ shop_id, product_id: metric.product_id, date: from },
                    { $set: metric }, { upsert: true, session });
            }
            await ShopDailyMetric.updateOne({ shop_id, date: from }, { $set: shop }, { upsert: true, session });
            return products.size;
        });
        shopMetrics++;
    }
    return { date: key, productMetrics, shopMetrics };
}

if (require.main === module) {
    require('dotenv').config();
    const logger = require('../services/logger');
    require('../config/db')()
        .then(() => rollupDay(process.env.ROLLUP_DATE ? new Date(process.env.ROLLUP_DATE) : undefined))
        .then(result => logger.info('analytics_rollup_completed', result))
        .catch(() => { logger.error('analytics_rollup_failed'); process.exitCode = 1; })
        .finally(() => mongoose.disconnect());
}

module.exports = { rollupDay, buildDay };
