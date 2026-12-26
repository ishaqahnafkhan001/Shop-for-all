'use strict';

const Product = require('../../models/Product');
const { buildPublicProductQuery } = require('./publicProductQueryService');

// Only published books may expose a sample, including in cached shop metadata
// and the signed-in reader's saved page list. Keep the input order for cache keys.
async function publishedChapterIds(shopId, records, session) {
    const ids = [...new Set((Array.isArray(records) ? records : []).map(row => row?.productId)
        .filter(id => typeof id === 'string' && /^[a-f0-9]{24}$/.test(id)))];
    if (!ids.length) return [];
    const query = Product.find(buildPublicProductQuery(shopId, { _id: { $in: ids } })).select('_id');
    if (session) query.session(session);
    const visible = new Set((await query.lean()).map(row => String(row._id)));
    return ids.filter(id => visible.has(id));
}

module.exports = { publishedChapterIds };
