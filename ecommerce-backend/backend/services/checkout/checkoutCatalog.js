'use strict';
const Product = require('../../models/Product');

// The checkout needs every sibling variant to reject duplicate IDs. Omit
// catalog copy and media. Preserve schema defaults and casts on older rows.
const projection = 'shop_id isActive status title category collections lowStockThreshold pricing variants';
const objectId = value => value instanceof Product.base.Types.ObjectId;
const numeric = value => value == null || typeof value === 'number';
const text = value => value == null || typeof value === 'string';
function checkoutProduct(row) {
    // Only skip hydration for canonical stored values. In particular, casting
    // string IDs can expose a duplicate sibling or a qualifying collection.
    const current = typeof row.isActive === 'boolean' && typeof row.status === 'string' &&
        typeof row.title === 'string' && text(row.category) && numeric(row.lowStockThreshold) &&
        Array.isArray(row.collections) && row.collections.every(objectId) &&
        typeof row.pricing?.sellingPrice === 'number' && typeof row.pricing.buyingPrice === 'number' &&
        numeric(row.pricing.discount) && Array.isArray(row.variants) &&
        row.variants.every(v => v && objectId(v._id) && text(v.sku) && Array.isArray(v.attributes) &&
            v.attributes.every(attr => attr && typeof attr.name === 'string' && typeof attr.value === 'string') &&
            numeric(v.pricing?.price) && numeric(v.pricing?.costPrice) && numeric(v.priceOverride) &&
            numeric(v.tax?.rate) && text(v.tax?.taxCode) && typeof v.isActive === 'boolean' &&
            typeof v.status === 'string' && typeof v.inventory?.trackQuantity === 'boolean' &&
            typeof v.inventory.allowOversell === 'boolean' && typeof v.inventory.lowStockThreshold === 'number' &&
            typeof v.inventory.lowStockAlertActive === 'boolean' && typeof v.inventory.lowStockAlertStatus === 'string');
    return current ? row : Product.hydrate(row);
}

// The cart is validated before opening the transaction. Read each parent once,
// keep repeated variants on the same observed balance and lock in product ID
// order. Original positions still determine allocations, movement keys and receipts.
async function checkoutCatalog({ items, shopId, session, checkDeadline }) {
    const lines = items.map((item, index) => ({
        item, index, id: String(item.productId || item.product).toLowerCase()
    }));
    const ids = [...new Set(lines.map(line => line.id))];
    const products = await Product.find({ shop_id: shopId, isDeleted: false, _id: { $in: ids } },
        projection, { maxTimeMS: checkDeadline(), lean: true }).session(session);
    const byId = new Map(products.map(p => [String(p._id), checkoutProduct(p)]));
    lines.sort((a,b) => a.id.localeCompare(b.id) || a.index - b.index);
    return { byId, lines, saleContext: { productIds: ids, checkDeadline } };
}
module.exports = { checkoutCatalog };
