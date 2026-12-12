'use strict';

const { add, allocate, multiply, parseTaka, percentage } = require('./finance/money');

function validRate(value) {
    if (typeof value !== 'number' || value <= 0) return false;
    try {
        // Validate scale and range independently of the final basket amount.
        percentage(0, value);
        return true;
    } catch { return false; }
}

const positiveInteger = value => Number.isSafeInteger(value) && value > 0;

// Use on the merged document during writes and on stored, lean data at redemption.
// Old documents are never completed with more generous defaults on the read path.
function termsError(offer) {
    const { type, value, usageLimit, usageCount, perCustomerLimit, startsAt, expiresAt, buyXGetY } = offer;
    if ((startsAt != null && !Number.isFinite(+startsAt)) || (expiresAt != null && !Number.isFinite(+expiresAt)) ||
        (startsAt != null && expiresAt != null && +startsAt >= +expiresAt)) return 'Invalid promotion dates.';
    if (!Number.isSafeInteger(usageCount) || usageCount < 0 ||
        (usageLimit != null && (!positiveInteger(usageLimit) || usageCount > usageLimit)) ||
        !positiveInteger(perCustomerLimit)) return 'Invalid promotion usage limit.';
    try {
        parseTaka(offer.minSubtotal ?? 0);
        if (type === 'FIXED_AMOUNT') {
            if (parseTaka(value) === 0) return 'Fixed discounts must be positive.';
        } else if (type === 'PERCENTAGE' || type === 'FIRST_ORDER') {
            if (!validRate(value)) return 'Choose a percentage above zero and at most 100.';
        } else if (type === 'BUY_X_GET_Y') {
            const { buyQuantity, getQuantity, getDiscountPercent } = buyXGetY || {};
            if (![buyQuantity, getQuantity].every(positiveInteger) || buyQuantity + getQuantity > 500 ||
                !validRate(getDiscountPercent)) return 'Invalid Buy X Get Y quantities or percentage.';
        } else if (type !== 'FREE_SHIPPING') return 'Unknown promotion type.';
    } catch { return 'Use exact BDT values with at most two decimal places.'; }
    return null;
}

function validScope(selection) {
    const fields = { PRODUCTS: 'productIds', CATEGORIES: 'categoryIds', COLLECTIONS: 'collectionIds', ALL: null };
    if (!selection || !Object.hasOwn(fields, selection.scope)) return false;
    for (const key of ['productIds', 'collectionIds', 'categoryIds']) {
        const ids = selection[key] ?? [];
        if (!Array.isArray(ids) || (ids.length > 0) !== (fields[selection.scope] === key) ||
            !ids.every(id => /^[a-f0-9]{24}$/i.test(String(id))) ||
            new Set(ids.map(String)).size !== ids.length) return false;
    }
    return selection.scope === 'CATEGORIES' || !selection.categories?.length;
}

// Items are the server-priced lines in the original cart order. Each position
// gets its own monetary allocation, even if a product or variant appears twice.
function allocateOffer(offer, items, eligible, subtotalPaisa) {
    if (!Array.isArray(items) || items.length < 1 || items.length > 50) return null;
    const rows = items.map(({ quantity, price, total }, index) => {
        if (!positiveInteger(quantity) || quantity > 100) return null;
        const unit = parseTaka(price);
        const gross = multiply(unit, quantity);
        return gross === parseTaka(total) ? { index, unit, quantity, gross } : null;
    });
    if (rows.includes(null) || add(...rows.map(row => row.quantity)) > 500 ||
        add(...rows.map(row => row.gross)) !== subtotalPaisa) return null;
    const weights = rows.map(row => eligible[row.index] ? row.gross : 0);
    const eligibleGross = add(...weights);
    if (!eligibleGross) return null;

    let discountPaisa;
    const freeShipping = offer.type === 'FREE_SHIPPING';
    if (freeShipping) {
        discountPaisa = 0;
    } else if (offer.type === 'FIXED_AMOUNT') {
        discountPaisa = Math.min(eligibleGross, parseTaka(offer.value));
    } else if (offer.type === 'BUY_X_GET_Y') {
        const { buyQuantity, getQuantity, getDiscountPercent } = offer.buyXGetY;
        const selected = rows.filter(row => eligible[row.index]);
        const count = add(...selected.map(row => row.quantity));
        let rewards = Math.floor(count / (buyQuantity + getQuantity)) * getQuantity;
        if (!rewards) return null;
        weights.fill(0);
        // Each physical unit can participate in only one complete group.
        for (const row of selected.sort((a, b) => a.unit - b.unit || a.index - b.index)) {
            const quantity = Math.min(row.quantity, rewards);
            weights[row.index] = multiply(row.unit, quantity);
            rewards -= quantity;
            if (!rewards) break;
        }
        discountPaisa = percentage(add(...weights), getDiscountPercent);
    } else {
        discountPaisa = percentage(eligibleGross, offer.value);
    }
    if (!freeShipping && !discountPaisa) return null;
    return { discountPaisa, freeShipping, lineDiscountsPaisa: allocate(discountPaisa, weights) };
}

module.exports = { validRate, validScope, termsError, allocateOffer };
