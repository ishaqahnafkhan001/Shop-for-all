'use strict';
const Product = require('../../models/Product');

// The cart is validated before opening the transaction. Read each parent once,
// keep repeated variants on the same hydrated balance and lock in product ID
// order. Original positions still determine allocations, movement keys and receipts.
async function checkoutCatalog({ items, shopId, session, checkDeadline }) {
    const lines = items.map((item, index) => ({
        item, index, id: String(item.productId || item.product).toLowerCase()
    }));
    const ids = [...new Set(lines.map(line => line.id))];
    const products = await Product.find({ shop_id: shopId, isDeleted: false, _id: { $in: ids } },
        null, { timeoutMS: checkDeadline() }).session(session);
    const byId = new Map(products.map(p => [String(p._id), p]));
    lines.sort((a,b) => a.id.localeCompare(b.id) || a.index - b.index);
    return { byId, lines, saleContext: { productIds: ids, checkDeadline } };
}
module.exports = { checkoutCatalog };
