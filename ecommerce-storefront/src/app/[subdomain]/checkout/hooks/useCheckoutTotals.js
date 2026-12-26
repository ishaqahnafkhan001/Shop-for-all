"use client";

import money from '@scaleup/storefront-theme/money';
import { useMemo } from "react";

export function useCheckoutTotals({ cartTotal, quote, promotionPreview }) {
    return useMemo(() => {
        const shippingCost = quote?.originalCharge ?? null;
        const subtotal = cartTotal;
        const promotionDiscount = promotionPreview?.discountAmount || 0;
        const finalShippingCost = quote ? (promotionPreview?.freeShipping ? 0 : shippingCost) : null;
        let totalAmount = null;
        if (quote) {
            try {
                const goods = money.parseTaka(subtotal) - money.parseTaka(promotionDiscount);
                totalAmount = money.toTaka(money.add(goods, money.parseTaka(finalShippingCost)));
            } catch { /* An invalid or stale quote must be reviewed before purchase. */ }
        }

        return {
            shippingCost,
            subtotal,
            promotionDiscount,
            finalShippingCost,
            totalAmount,
        };
    }, [cartTotal, quote, promotionPreview]);
}
