"use client";

import { useEffect, useState, useRef } from "react";

import { toast } from "react-hot-toast";

import API from "@/api/api";
import money from '@scaleup/storefront-theme/money';
import { getCartItemPrice } from "@scaleup/storefront-renderer/product-data";

export function useCheckoutCoupon({ cartItems, customerEmail, subdomain, subtotal }) {
    const [promotionCode, setPromotionCode] = useState("");
    const [estimate, setEstimate] = useState(null);
    const [notice, setNotice] = useState(null);
    const request = useRef(0);
    const identity = JSON.stringify([subdomain, promotionCode, customerEmail, subtotal,
        cartItems.map(item => [item._id, item.variantId, item.quantity, item.cartPrice, item.selectionRevision])]);
    // Stale responses must not become valid again after A → B → A edits.
    const [lastIdentity, setLastIdentity] = useState(identity);
    if (identity !== lastIdentity) {
        setLastIdentity(identity);
        setEstimate(null);
        setNotice(null);
    }
    useEffect(() => () => { request.current++; }, [identity]);
    const setPromotionMessage = message => setNotice({ identity, message });
    const promotionPreview = estimate?.identity === identity ? estimate.data : null;
    const promotionMessage = notice?.identity === identity ? notice.message : null;

    useEffect(() => {
        let pendingCode;
        try {
            pendingCode = sessionStorage.getItem("shopforall_pending_promo");
        } catch {
            return;
        }

        if (pendingCode) {
            queueMicrotask(() => {
                setPromotionCode(pendingCode);

            });
        }
    }, []);

    const handleApplyPromotion = async () => {
        if (!promotionCode.trim()) {
            toast.error("Enter a coupon code");
            return;
        }

        const id = ++request.current;
        setEstimate(null);
        setPromotionMessage({ type: 'info', text: 'Checking coupon…' });
        try {
            const { data } = await API.post(
                `/promotions/storefront/${subdomain}/validate`,
                {
                    code: promotionCode,
                    subtotal,
                    customerEmail,
                    items: cartItems.map((item) => {
                        const unitPrice = getCartItemPrice(item);

                        return {
                            productId: item._id,
                            variantId: item.variantId || item.selectedVariant?._id,
                            category: item.category,
                            collections: item.collections || [],
                            quantity: item.quantity,
                            ...(item.selection ? { selection: item.selection } : {}),
                            price: unitPrice,
                            total: money.toTaka(money.multiply(money.parseTaka(unitPrice), item.quantity)),
                        };
                    }),
                }
            );

            if (id !== request.current) return;
            if (!data?.data || !Number.isFinite(data.data.discountAmount) || data.data.discountAmount < 0) throw new Error();
            setEstimate({ identity, data: data.data });
            setPromotionMessage({
                type: "success",
                text: data.data?.freeShipping
                    ? "Free delivery estimate. Eligibility is checked after phone verification."
                    : "Estimated savings. Eligibility is checked after phone verification.",
            });
            toast.success("Coupon estimate updated");
        } catch (error) {
            if (id !== request.current) return;
            setEstimate(null);
            if (error.response?.data?.code === 'PROMOTION_IDENTITY_REQUIRED') {
                setPromotionMessage({ type: 'info', text: 'Verify your phone to check this offer before confirming.' });
                return;
            }
            setPromotionMessage({
                type: "error",
                text: error.response?.data?.error || "Coupon is not valid for this order.",
            });
            toast.error(error.response?.data?.error || "Coupon is not valid");
        }
    };

    const clearPromotionEstimate = () => {
        request.current++;
        setEstimate(null);
        setNotice(null);
    };

    return {
        promotionCode,
        clearPromotionEstimate,
        setPromotionCode: value => { clearPromotionEstimate(); setPromotionCode(value); },
        promotionPreview,
        promotionMessage,
        handleApplyPromotion,
    };
}
