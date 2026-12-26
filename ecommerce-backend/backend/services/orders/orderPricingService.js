const { parseTaka, toTaka, multiply, add, percentage } = require('../finance/money');
const { evaluatePromotion } = require('../promotionService');


const buildOrderLineItem = ({ product, variant, item, unitPriceOverride = null, scheduledSale = null, customizationFee = 0 }) => {
    const basePrice = variant.pricing?.price ?? variant.priceOverride ?? product.pricing.sellingPrice;
    const base = parseTaka(basePrice);
    const baseUnit = unitPriceOverride == null
        ? base - percentage(base, product.pricing.discount ?? 0)
        : parseTaka(unitPriceOverride);
    // Scheduled markdowns apply to the base SKU. Coupons see the priced complete line.
    const unit = customizationFee ? add(baseUnit, parseTaka(customizationFee)) : baseUnit;
    const unitPrice = toTaka(unit);
    const subtotalPaisa = multiply(unit, item.quantity);
    const totalItemPrice = toTaka(subtotalPaisa);
    const buyingPrice = variant.pricing?.costPrice ?? product.pricing.buyingPrice;

    return {
        subtotalPaisa,
        subtotal: totalItemPrice,
        promotionItem: {
            productId: product._id,
            variantId: variant._id,
            categoryId: product.categoryId,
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
    customerId, accountId, guestPhone, admission,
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
        customerId, accountId, guestPhone, admission, shippingCost,
        session
    });

    if (!promotionResult.valid) {
        throw Object.assign(new Error('Coupon is not valid'), { code: 'INVALID_PROMOTION' });
    }

    const discountAmount = promotionResult.discountAmount;
    return {
        discountAmount,
        lineDiscountsPaisa: promotionResult.lineDiscountsPaisa,
        expiresAt: promotionResult.promotion.expiresAt,
        eligibleProductIds: promotionResult.eligibleProductIds,
        shippingCost: promotionResult.freeShipping ? 0 : shippingCost,
        promotionSnapshot: {
            promotionId: promotionResult.promotion._id,
            revision: promotionResult.promotion.__v ?? 0,
            code: promotionResult.promotion.code,
            type: promotionResult.promotion.type,
            discountAmount,
            freeShipping: promotionResult.freeShipping
        }
    };
};

module.exports = {
    add, toTaka,
    buildOrderLineItem,
    applyPromotionToTotals
};
