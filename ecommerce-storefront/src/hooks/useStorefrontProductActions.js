"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "react-hot-toast";

import API from "@/api/api";
import StorefrontVariantPickerModal from "@/components/storefront/StorefrontVariantPickerModal";
import { useCart } from "@/context/CartContext";
import { normalizeProduct } from "@/utils/normalizeProduct";
import { getProductPresentation } from "@scaleup/storefront-renderer/product-data";

const getProductId = (product = {}) => String(product._id || product.id || "");
const getWishlistKey = (subdomain) => `wishlist:${subdomain || "store"}`;

const parseWishlist = (raw) => {
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw);
        const items = Array.isArray(parsed) ? parsed : parsed?.items;
        return Array.isArray(items) ? items.filter((item) => item?.id) : [];
    } catch {
        return [];
    }
};

const summarizeWishlistProduct = (product = {}) => ({
    id: getProductId(product),
    title: product.title || "",
    slug: product.slug || "",
    imageUrl: product.coverMediaId || product.imageUrl || product.images?.[0] || "",
    addedAt: new Date().toISOString(),
});

const getVariantStock = (variant = {}) => Number(variant.stock ?? variant.inventory?.stock ?? 0);

const getAvailableVariants = (product = {}) => (
    (product.variants || []).filter((variant) => variant?.isActive !== false && variant?.status !== "archived")
);

const buildCartProduct = (product, selectedVariant = null) => {
    const normalized = normalizeProduct(product) || product;
    const variant = selectedVariant || normalized.selectedVariant || null;
    const attributes = Object.fromEntries((variant?.attributes || []).map(a => [a.name, a.value]));
    const { baseOriginalPrice: basePrice, displayFinalPrice: finalPrice } = getProductPresentation(
        {...normalized, variants: variant ? [variant] : []}, attributes
    );

    return {
        ...normalized,
        selectedVariant: variant || normalized.selectedVariant,
        variantId: variant?._id || normalized.variantId || normalized.selectedVariant?._id,
        stock: variant ? getVariantStock(variant) : normalized.stock,
        sellingPrice: basePrice,
        finalPrice: Number.isFinite(finalPrice) ? finalPrice : normalized.finalPrice,
        cartPrice: Number.isFinite(finalPrice) ? finalPrice : normalized.finalPrice,
        imageUrl: variant?.image || normalized.coverMediaId || normalized.imageUrl || normalized.images?.[0] || "",
    };
};

export function useStorefrontProductActions({
    subdomain,
    onProductAdded,
} = {}) {
    const router = useRouter();
    const { addToCart } = useCart();
    const [wishlistItems, setWishlistItems] = useState([]);
    const [variantPickerProduct, setVariantPickerProduct] = useState(null);
    const [pickerIntent, setPickerIntent] = useState('buy_now');
    const [variantPickerLoading, setVariantPickerLoading] = useState(false);

    const wishlistKey = useMemo(() => getWishlistKey(subdomain), [subdomain]);
    const wishlistIds = useMemo(() => new Set(wishlistItems.map((item) => String(item.id))), [wishlistItems]);

    useEffect(() => {
        if (typeof window === "undefined") return;
        queueMicrotask(() => {
            setWishlistItems(parseWishlist(window.localStorage.getItem(wishlistKey)));
        });
    }, [wishlistKey]);

    const persistWishlist = useCallback((items) => {
        setWishlistItems(items);
        if (typeof window !== "undefined") {
            window.localStorage.setItem(wishlistKey, JSON.stringify({ items }));
        }
    }, [wishlistKey]);

    const isWishlisted = useCallback((product) => wishlistIds.has(getProductId(product)), [wishlistIds]);

    const toggleWishlist = useCallback((product) => {
        const productId = getProductId(product);
        if (!productId) return;

        const alreadySaved = wishlistIds.has(productId);
        const nextItems = alreadySaved
            ? wishlistItems.filter((item) => String(item.id) !== productId)
            : [summarizeWishlistProduct(product), ...wishlistItems.filter((item) => String(item.id) !== productId)].slice(0, 100);

        persistWishlist(nextItems);
        toast.success(alreadySaved ? "Removed from wishlist" : "Added to wishlist");
    }, [persistWishlist, wishlistIds, wishlistItems]);

    const addSelected = useCallback((product, options = {}) => {
        const cartProduct = buildCartProduct(product, options.selectedVariant);
        if (!cartProduct.variantId || options.selectedVariant?.pricingHold || cartProduct.stock < (options.quantity || 1)) {
            toast.error('Choose an available option before adding this item.');
            return null;
        }
        addToCart(cartProduct, options.quantity || 1);
        onProductAdded?.(cartProduct, {
            location: options.location || "product_card",
            intent: options.intent || "add_to_cart",
        });
        return cartProduct;
    }, [addToCart, onProductAdded]);

    const goToCheckout = useCallback(() => {
        router.push("/checkout");
    }, [router]);

    const choose = useCallback(async (product, options, intent) => {
        if (variantPickerLoading) return;
        let current = normalizeProduct(product);
        if (!current || current.pricingHold) {
            toast.error("Price unavailable. Please refresh this product.");
            return;
        }
        const selected = options.selectedVariant || current.selectedVariant;
        setPickerIntent(intent);
        if (!current.variantsLoaded || Number(current.variantCount) > current.variants.length) {
            setVariantPickerLoading(true);
            try {
                const productKey = current.slug || current._id;
                const { data } = await API.get(`/storefront/${subdomain}/products/${productKey}`);
                const full = normalizeProduct(data?.data || data);
                if (!full || String(full._id) !== String(current._id)) throw new Error();
                current = full;
            } catch {
                toast.error("Could not load product options. Please try again.");
                return;
            } finally { setVariantPickerLoading(false); }
        }
        const active = getAvailableVariants(current);
        if (!selected && (active.length > 1 || Number(current.variantCount) > 1)) {
            setVariantPickerProduct(current);
            return;
        }
        const variant = selected ? active.find(v => v._id === selected._id) : active[0];
        if (!variant || variant.pricingHold || getVariantStock(variant) <= 0) {
            toast.error("This option is unavailable.");
            return;
        }
        const added = addSelected(current, { ...options, selectedVariant: variant, intent });
        if (added && intent === "buy_now") goToCheckout();
        return added;
    }, [addSelected, goToCheckout, subdomain, variantPickerLoading]);

    const addProductToCart = useCallback((product, options = {}) => choose(product, options, "add_to_cart"), [choose]);
    const buyNow = useCallback((product, options = {}) => choose(product, options, "buy_now"), [choose]);

    const handleVariantBuyNow = useCallback((variant) => {
        if (!variantPickerProduct) return;
        if (getVariantStock(variant) <= 0) {
            toast.error("This option is out of stock");
            return;
        }

        const added = addSelected(variantPickerProduct, {
            selectedVariant: variant,
            location: "variant_picker",
            intent: pickerIntent,
        });
        if (!added) return;
        setVariantPickerProduct(null);
        if (pickerIntent === 'buy_now') goToCheckout();
    }, [addSelected, goToCheckout, variantPickerProduct, pickerIntent]);

    const variantPicker = (
        <StorefrontVariantPickerModal
            open={Boolean(variantPickerProduct) || variantPickerLoading}
            product={variantPickerProduct}
            loading={variantPickerLoading}
            onClose={() => {
                if (!variantPickerLoading) setVariantPickerProduct(null);
            }}
            onSelectVariant={handleVariantBuyNow}
        />
    );

    return {
        addProductToCart,
        buyNow,
        isWishlisted,
        toggleWishlist,
        variantPicker,
    };
}
