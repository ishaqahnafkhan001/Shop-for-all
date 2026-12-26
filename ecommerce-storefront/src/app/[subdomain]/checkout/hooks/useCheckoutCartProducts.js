"use client";

import { useEffect, useState } from "react";
import API from "@/api/api";
import { checkSelection } from "@/context/selectionCart.mjs";

export function useCheckoutCartProducts({ cartItems, subdomain }) {
    const [revision, setRevision] = useState(0);
    const [snapshot, setSnapshot] = useState(null);
    const ids = [...new Set(cartItems.map(item => item._id))].join(",");
    // Project just the selection inputs. No thumbnails, uploaded artwork or
    // personal details from checkout itself belong in the stock request.
    const selectionData = cartItems.some(item => item.selection)
        ? JSON.stringify(cartItems.map(({_id, variantId, selectedVariant, quantity, selection, title}) => ({
            _id, variantId: variantId || selectedVariant?._id, quantity, selection, title
        }))) : '';
    const key = JSON.stringify([subdomain, ids, revision, selectionData]);

    useEffect(() => {
        if (!ids || !subdomain) return;
        const controller = new AbortController();
        const load = async () => {
            try {
                const batch = API.get('/storefront/' + subdomain + '/products/batch',
                    { params: { ids }, signal: controller.signal });
                const [{ data }, checked] = selectionData ? await Promise.all([
                    batch, checkSelection(API, subdomain, JSON.parse(selectionData), controller.signal),
                ]) : [await batch, null];
                if (!Array.isArray(data?.data)) throw new Error();
                const products = Object.fromEntries(data.data.map(product => [product._id, product]));
                if (!controller.signal.aborted) setSnapshot({ key, products, checked });
            } catch (failure) {
                if (!controller.signal.aborted) setSnapshot({ key,
                    error: selectionData && !failure.isAxiosError && failure.message
                        ? failure.message : "Could not verify current prices and stock." });
            }
        };
        load();
        return () => controller.abort();
    }, [ids, subdomain, key, selectionData]);

    const pending = snapshot?.key !== key;
    const products = pending ? {} : snapshot?.products || {};
    let error = !pending && snapshot?.error;
    if (!pending && !error) {
        const demand = new Map();
        for (const item of cartItems) {
            const product = products[item._id];
            const selected = item.variantId || item.selectedVariant?._id;
            const variants = product?.variants || [];
            const choices = selected ? variants.filter(v => String(v._id) === String(selected)) : variants;
            const variant = choices[0];
            if (choices.length !== 1 || variant.isActive === false || (variant.status && variant.status !== 'active') ||
                variant.pricingHold || product?.pricingHold || (!selected && product?.variantCount > 1)) {
                error = 'Remove unavailable items or choose an available option on the product page.';
                break;
            }
            const count = (demand.get(variant._id) || 0) + item.quantity;
            demand.set(variant._id, count);
            const stock = variant.stock ?? variant.inventory?.stock;
            if (!Number.isSafeInteger(stock) || !Number.isSafeInteger(item.quantity) || item.quantity < 1 ||
                item.quantity > 100 || count > stock) {
                error = 'Reduce the quantity or remove the unavailable item.';
                break;
            }
        }
        if (cartItems.length > 50 || cartItems.reduce((sum, line) => sum + line.quantity, 0) > 500) {
            error = 'Choose at most 50 lines and 500 units for this order.';
        }
    }
    return { pending, error, products, checked: pending ? null : snapshot?.checked, refresh: () => setRevision(value => value + 1) };
}
