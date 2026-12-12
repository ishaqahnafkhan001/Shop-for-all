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

const decrementVariantStockAtomically = async ({
    ProductModel = Product,
    product,
    shopId,
    variantId,
    quantity,
    timeoutMS,
    session
}) => {
    const numericQuantity = toNumberQuantity(quantity);
    if (String(product?.shop_id) !== String(shopId)) throw reviewRequired();
    const variant = stockSnapshot(product, variantId);
    const beforeStock = variant.stock;
    if (sellableStock(variant) < numericQuantity) {
        throw new OutOfStockError(buildOutOfStockMessage({ product, variant, quantity: numericQuantity }));
    }

    const afterStock = beforeStock - numericQuantity;

    const result = await ProductModel.updateOne(
        {
            _id: product._id,
            shop_id: shopId,
            isDeleted: false,
            isActive: true,
            status: 'Published',
            variants: {
                $elemMatch: {
                    ...stockCondition(variant, numericQuantity),
                    isActive: true,
                    status: 'active'
                }
            }
        },
        {
            $inc: { 'variants.$.stock': -numericQuantity },
            $set: { 'variants.$.inventory.stock': afterStock }
        },
        { session, ...(timeoutMS ? { timeoutMS } : {}) }
    );

    const modifiedCount = result?.modifiedCount ?? result?.nModified ?? 0;
    const matchedCount = result?.matchedCount ?? result?.n ?? 0;

    if (modifiedCount !== 1 || matchedCount !== 1) {
        throw new OutOfStockError(buildOutOfStockMessage({ product, variant, quantity: numericQuantity }));
    }

    // A later line in the same transaction may use the batched product again.
    variant.stock = afterStock;
    variant.inventory.stock = afterStock;
    return {
        variant,
        quantity: numericQuantity,
        beforeStock,
        afterStock
    };
};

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
    decrementVariantStockAtomically
};
