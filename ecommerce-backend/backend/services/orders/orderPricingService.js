const { parseTaka, toTaka, multiply, add, percentage } = require('../finance/money');
const Promotion = require('../../models/Promotion');
const { evaluatePromotion } = require('../promotionService');

const getShippingCostForZone = (zone) => (zone === 'Inside Dhaka' ? 80 : 120);

const buildOrderLineItem = ({ product, variant, item, unitPriceOverride = null, scheduledSale = null }) => {
    const basePrice = variant.pricing?.price ?? variant.priceOverride ?? product.pricing.sellingPrice;
    const base = parseTaka(basePrice);
    const unit = unitPriceOverride == null
        ? base - percentage(base, product.pricing.discount ?? 0)
        : parseTaka(unitPriceOverride);
    const unitPrice = toTaka(unit);
    const subtotalPaisa = multiply(unit, item.quantity);
    const totalItemPrice = toTaka(subtotalPaisa);
    const buyingPrice = variant.pricing?.costPrice ?? product.pricing.buyingPrice;

    return {
        subtotalPaisa,
        subtotal: totalItemPrice,
        promotionItem: {
            productId: product._id,
            category: product.category,
            collections: product.collections,
            quantity: item.quantity,
            price: unitPrice,
            total: totalItemPrice
        },
        orderItem: {
            productId: product._id,
            variantId: variant._id,
            title: product.title,
            sku: variant.sku,
            attributes: variant.attributes,
            quantity: item.quantity,
            price: unitPrice,
            buyingPrice,
            total: totalItemPrice,
            ...(scheduledSale ? { scheduledSale } : {})
        }
    };
};

const applyPromotionToTotals = async ({
    shopId,
    code,
    subtotal,
    items,
    customerId,
    shippingCost,
    session
}) => {
    if (!code) {
        return {
            discountAmount: 0,
            shippingCost,
            promotionSnapshot: {}
        };
    }

    const promotionResult = await evaluatePromotion({
        shopId,
        code,
        subtotal,
        items,
        customerId,
        session
    });

    if (!promotionResult.valid) {
        throw Object.assign(new Error('Coupon is not valid'), { code: 'INVALID_PROMOTION' });
    }

    const discountAmount = promotionResult.discountAmount;
    return {
        discountAmount,
        eligibleProductIds: promotionResult.eligibleProductIds,
        shippingCost: promotionResult.freeShipping ? 0 : shippingCost,
        promotionSnapshot: {
            code: promotionResult.promotion.code,
            type: promotionResult.promotion.type,
            discountAmount,
            freeShipping: promotionResult.freeShipping
        }
    };
};

const incrementPromotionUsage = async ({ shopId, promotionSnapshot, session }) => {
    if (!promotionSnapshot?.code) return;

    await Promotion.updateOne(
        { shop_id: shopId, code: promotionSnapshot.code },
        { $inc: { usageCount: 1 } }
    ).session(session);
};

module.exports = {
    getShippingCostForZone,
    add, toTaka,
    buildOrderLineItem,
    applyPromotionToTotals,
    incrementPromotionUsage
};
