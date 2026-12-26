const Product = require('../models/Product');
const { validQuantity, reviewRequired, stockSnapshot, stockCondition, sellableStock, assertAggregateAfterCredit } = require('./inventoryQuantity');

class OutOfStockError extends Error {
    constructor(message) {
        super(message);
        this.name = 'OutOfStockError';
        this.code = 'OUT_OF_STOCK';
        this.statusCode = 400;
    }
}

const toNumberQuantity = (quantity) => {
    const numericQuantity = Number(quantity);
    if (!Number.isSafeInteger(numericQuantity) || numericQuantity < 1) {
        throw new Error('Quantity must be a positive whole number');
    }
    return numericQuantity;
};

const buildOutOfStockMessage = ({ product, variant, quantity }) => {
    const title = product?.title || 'Selected product';
    const sku = variant?.sku ? ` (SKU: ${variant.sku})` : '';
    const available = sellableStock(variant);

    if (available > 0 && available < quantity) {
        return `Insufficient stock for "${title}"${sku}. Available: ${available}`;
    }

    return `Insufficient stock for "${title}"${sku}.`;
};

function prepareDebit({ product, shopId, variantId, quantity }, planned) {
    const units = toNumberQuantity(quantity);
    if (String(product?.shop_id) !== String(shopId)) throw reviewRequired();
    const variant = stockSnapshot(product, variantId);
    const beforeStock = planned?.get(variant) ?? variant.stock;
    if (sellableStock(variant) < units || beforeStock - units < variant.inventory.reservedStock) {
        throw new OutOfStockError(buildOutOfStockMessage({ product, variant, quantity: units }));
    }
    const afterStock = beforeStock - units;
    const match = stockCondition(variant, units);
    // A repeated variant sees the previous ordered debit, never the original
    // balance twice. Keep the observed reservation and minimum in every filter.
    match.stock.$eq = beforeStock;
    planned?.set(variant, afterStock);
    return {
        filter: {
            _id: product._id, shop_id: shopId, isDeleted: false, isActive: true, status: 'Published',
            variants: { $elemMatch: { ...match, isActive: true, status: 'active' } }
        },
        update: {
            $inc: { 'variants.$.stock': -units },
            $set: { 'variants.$.inventory.stock': afterStock }
        },
        result: { variant, quantity: units, beforeStock, afterStock }
    };
}

function reflectBalance({ variant, afterStock }) {
    variant.stock = afterStock;
    variant.inventory.stock = afterStock;
}

async function decrementVariantStockAtomically({ ProductModel = Product, session, timeoutMS, ...input }) {
    const { filter, update, result } = prepareDebit(input);
    const write = await ProductModel.updateOne(filter, update, { session, ...(timeoutMS ? { timeoutMS } : {}) });
    if ((write?.modifiedCount ?? write?.nModified) !== 1 || (write?.matchedCount ?? write?.n) !== 1) {
        throw new OutOfStockError(buildOutOfStockMessage({ product: input.product, ...result }));
    }
    reflectBalance(result);
    return result;
}

// Only called inside the purchase transaction, after authoritative pricing.
// An ordered bulk can report a partial match without throwing. Reject the
// entire purchase in that case, including all stock writes and proof use.
async function decrementCheckoutStock({ cart, shopId, session, checkDeadline }) {
    const { lines, byId, orderItems } = cart;
    if (!session?.inTransaction() || !lines.length || lines.length > 50 ||
        lines.length !== orderItems.length) throw reviewRequired();
    const planned = new Map();
    const operations = [];
    const results = [];
    for (const { id, index, item } of lines) {
        const input = { product: byId.get(id), shopId, variantId: orderItems[index].variantId, quantity: item.quantity };
        if (lines.length === 1) {
            return [await decrementVariantStockAtomically({ ...input, session, timeoutMS: checkDeadline() })];
        }
        const { filter, update, result } = prepareDebit(input, planned);
        operations.push({ updateOne: { filter, update } });
        results[index] = result;
    }
    const write = await Product.bulkWrite(operations, { ordered: true, session, timeoutMS: checkDeadline() });
    if (write?.matchedCount !== operations.length || write?.modifiedCount !== operations.length) {
        throw new OutOfStockError('The stock balance changed during checkout.');
    }
    for (const [variant, afterStock] of planned) reflectBalance({ variant, afterStock });
    return results;
}

// A soft-deleted product is an inventory tombstone. Only an authorized order
// cancellation or return receipt may credit that exact identity. Never run
// catalog save hooks, change visibility or recreate a missing variant here.
async function restoreVariantStock({ shopId, productId, variantId, quantity, session }) {
    if (!session?.inTransaction() || !validQuantity(quantity) || !quantity) throw reviewRequired();
    const scope = { _id: productId, shop_id: shopId };
    const product = await Product.findOne(scope).select('variants').session(session).lean();
    const variant = stockSnapshot(product, variantId);
    const beforeStock = variant.stock;
    const afterStock = beforeStock + quantity;
    if (!validQuantity(afterStock)) throw reviewRequired();
    assertAggregateAfterCredit(product, quantity);
    const result = await Product.updateOne({ ...scope, variants: { $elemMatch: stockCondition(variant) } }, {
        $inc: { 'variants.$.stock': quantity },
        $set: { 'variants.$.inventory.stock': afterStock }
    }, { session });
    if (result.modifiedCount !== 1) throw reviewRequired();
    return { beforeStock, afterStock };
}

module.exports = {
    OutOfStockError,
    sellableStock,
    restoreVariantStock,
    decrementCheckoutStock,
    decrementVariantStockAtomically
};
