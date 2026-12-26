'use strict';

// stock already excludes units committed to accepted orders. Only a separate
// reservation balance can reduce the remaining units available for sale.
const validQuantity = value => Number.isSafeInteger(value) && value >= 0;
const reviewRequired = () => Object.assign(
    new Error('Inventory identity or quantity is unresolved. Review the stock history before continuing.'),
    { statusCode: 409, code: 'INVENTORY_REVIEW_REQUIRED' }
);

function consistentBalance(variant) {
    const reserved = variant?.inventory?.reservedStock;
    return validQuantity(variant?.stock) && validQuantity(reserved) && reserved <= variant.stock &&
        // Mongoose can supply a default while hydrating a missing historical field.
        !(variant.isNew === false && variant.$isDefault?.('inventory.reservedStock'));
}

function sellableStock(variant) {
    if (!consistentBalance(variant) || variant.isActive === false || (variant.status && variant.status !== 'active')) return 0;
    return variant.stock - variant.inventory.reservedStock;
}

function stockSnapshot(product, variantId) {
    const matches = product?.variants?.filter(v => v._id && String(v._id) === String(variantId));
    if (matches?.length !== 1 || !consistentBalance(matches[0])) throw reviewRequired();
    return matches[0];
}

function assertAggregateAfterCredit(product, amount) {
    if (amount <= 0) return;
    let total = amount;
    for (const variant of product.variants) {
        if (!validQuantity(variant.stock)) throw reviewRequired();
        total += variant.stock;
        if (!validQuantity(total)) throw reviewRequired();
    }
}

// Match both components of the observed balance in the same array element.
// A missing reservation, even when defaulted on a hydrated document, cannot
// pass this predicate. Both stock fields are written from this snapshot.
function stockCondition(variant, required = 0) {
    if (!consistentBalance(variant) || !validQuantity(required)) throw reviewRequired();
    const reserved = variant.inventory.reservedStock;
    return {
        _id: variant._id,
        stock: { $eq: variant.stock, $gte: reserved + required },
        'inventory.reservedStock': reserved
    };
}

function assertCatalogUndoBalance(product, snapshot) {
    const variants = snapshot?.variants;
    if (!Array.isArray(variants) || variants.length !== product.variants.length) throw reviewRequired();
    const byId = new Map(variants.map(v => [String(v._id), v]));
    for (const variant of product.variants) {
        const old = byId.get(String(variant._id));
        if (!consistentBalance(variant) || !consistentBalance(old) || old.stock !== variant.stock ||
            old.inventory.reservedStock !== variant.inventory.reservedStock) throw reviewRequired();
    }
}

function openingMovements({ product, userId, importId }) {
    return product.variants.filter(variant => variant.stock > 0).map(variant => ({
        shop_id: product.shop_id, productId: product._id, variantId: variant._id,
        change: variant.stock, type: 'RESTOCK', referenceId: product._id,
        beforeStock: 0, afterStock: variant.stock, user: userId,
        reason: importId ? 'csv_opening' : 'product_opening',
        note: importId ? 'CSV opening stock' : 'Initial product stock',
        idempotencyKey: `${importId ? 'import:' + importId : 'opening'}:${product._id}:${variant._id}`
    }));
}

// Opening stock references a product and purchase receipts reference an order.
// The manual adjustment route records the actor and a retry key instead.
function manualAdjustmentFilter() {
    return { $or: [
        { type: 'MANUAL' },
        { type: 'RESTOCK', referenceId: null, user: { $type: 'objectId' }, idempotencyKey: { $type: 'string' } }
    ] };
}

function restockLabel(log) {
    if (!log.referenceId && log.user && log.idempotencyKey) return 'Manual restock';
    if (log.referenceId && ['product_opening', 'csv_opening'].includes(log.reason)) return 'Opening stock';
    return 'Product stock added';
}

module.exports = { manualAdjustmentFilter, restockLabel, validQuantity, reviewRequired, consistentBalance, sellableStock, stockSnapshot, stockCondition,
    assertCatalogUndoBalance, assertAggregateAfterCredit, openingMovements };
