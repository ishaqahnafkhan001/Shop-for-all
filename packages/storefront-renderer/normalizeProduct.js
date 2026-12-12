import money from '../storefront-theme/money.cjs';
import dimensions from '../storefront-theme/variantDimensions.cjs';

// Display snapshots are advisory; order prices are always recomputed by the server.
// Accept numeric API strings, but never coerce null/blank/boolean data to a free price.
export const getValidPrice = (...values) => {
    for (const value of values) {
        if (typeof value !== 'number' && typeof value !== 'string') continue;
        if (typeof value === 'string' && !value.trim()) continue;
        const price = Number(value);
        if (Number.isFinite(price) && price >= 0) return price;
    }
    return null;
};

export const getCartItemPrice = (item = {}) => (
    getValidPrice(item.cartPrice, item.finalPrice, item.sellingPrice, item.pricing?.sellingPrice) ?? 0
);

export const getCartSubtotal = items => {
    try {
        const amounts = items.map(item => {
            if (item.pricingHold) throw new Error();
            const price = getValidPrice(item.cartPrice, item.finalPrice, item.sellingPrice, item.pricing?.sellingPrice);
            return money.multiply(money.parseTaka(price), item.quantity);
        });
        return money.toTaka(money.add(...amounts));
    } catch { return null; }
};

export const getCartItemOriginalPrice = (item = {}) => (
    getValidPrice(item.selectedVariant?.pricing?.price, item.selectedVariant?.priceOverride,
        item.sellingPrice, item.pricing?.sellingPrice) ?? 0
);

// Refresh only the matching product/variant. Never substitute another tenant's ID
// or silently select a different option when the chosen variant disappeared.
export const refreshCartItemPrice = (item, rawProduct) => {
    if (!rawProduct || String(rawProduct._id) !== String(item._id)) return item;
    const product = normalizeProduct(rawProduct);
    const variantId = item.variantId || item.selectedVariant?._id;
    const variant = variantId
        ? product.variants.find(v => String(v._id) === String(variantId) && v.isActive !== false && v.status !== 'archived')
        : product.variants.length === 1 ? product.variants[0] : null;
    if (!variant || variant.isActive === false || variant.status === 'archived') return item;
    const attributes = Object.fromEntries((variant?.attributes || []).map(a => [a.name, a.value]));
    const price = getProductPresentation({...product, variants: variant ? [variant] : []}, attributes);
    return {...item, pricingHold: price.displayFinalPrice === null, selectedVariant: variant, variantId: variant._id, stock: price.displayStock, sellingPrice: price.baseOriginalPrice, finalPrice: price.displayFinalPrice, cartPrice: price.displayFinalPrice};
};

/**
 * Normalizes raw product data from the API into a consistent shape.
 * Kept outside components so it's never recreated on re-render.
 */
export const normalizeProduct = (raw) => {
    if (!raw) return null;

    const sellingPrice = getValidPrice(raw?.pricing?.sellingPrice, raw?.sellingPrice);
    const discount     = raw?.pricing?.discount     ?? raw?.discount     ?? 0;
    const finalPrice   = raw?.pricingHold ? null : raw?.finalPrice ?? money.displayPrice(sellingPrice, discount);
    const normalizedVariants = (raw?.variants || []).map(variant => ({
        ...variant,
        stock: variant?.inventory?.stock ?? variant?.stock ?? 0,
        priceOverride: variant?.pricing?.price ?? variant?.priceOverride
    }));
    const stock        = raw?.totalStock ?? raw?.stock ?? (
        Array.isArray(normalizedVariants)
            ? normalizedVariants.filter(v => v.isActive !== false && v.status !== 'archived').reduce((sum, v) => sum + (v?.stock || 0), 0)
            : 0
    );

    const images = raw?.images?.length > 0 ? raw.images : (raw?.imageUrl ? [raw.imageUrl] : []);
    const coverMediaId = raw?.coverMediaId || raw?.imageUrl || images[0] || "";

    return {
        ...raw,
        ...(finalPrice == null ? { pricingHold: true } : {}),
        sellingPrice,
        discount,
        salePrice     : raw?.salePrice ?? raw?.pricing?.salePrice,
        compareAtPrice: raw?.compareAtPrice ?? raw?.pricing?.compareAtPrice,
        scheduledSale : raw?.scheduledSale || null,
        finalPrice,
        stock,
        averageRating : raw?.averageRating ?? 0,
        numReviews    : raw?.numReviews    ?? 0,
        coverMediaId,
        imageUrl      : coverMediaId,
        images,
        options       : raw?.options       || [],
        variants      : normalizedVariants,
        features      : raw?.features      || [],
        specifications: raw?.specifications || [],
        comments      : raw?.comments      || [],
        variantsLoaded: Array.isArray(raw?.variants) && raw.variants.length > 0,
    };
};

export function getCardInventory(product) {
    const variants = product.variants || [];
    const active = variants.filter(v => v.isActive !== false && v.status !== 'archived');
    const quantities = active.map(v => Number(v.inventory?.stock ?? v.stock ?? 0));
    const complete = variants.length > 0 && (!product.variantCount || active.length >= product.variantCount);
    const stock = complete ? quantities.reduce((total, qty) => total + qty, 0) : product.totalStock ?? product.stock ?? 0;
    if (stock <= 0) return { stock, stockText: 'Out of stock' };
    if ((product.variantCount ?? active.length) <= 1) return { stock, stockText: `${stock} in stock` };
    const uniform = complete
        ? (quantities.every(qty => qty === quantities[0]) ? quantities[0] : null)
        : product.uniformVariantStock;
    return { stock, stockText: uniform == null ? 'In stock · choose options' : `${uniform} in stock per combination` };
}

export const getInitialAttributes = (product) => {
    if (!product?.variants?.length) return {};
    const active = product.variants.filter(v => v.isActive !== false && v.status !== 'archived');
    const names = dimensions.establishedDimensions(active);
    const first = active.find(v => dimensions.matchesDimensions(v.attributes, names));
    return Object.fromEntries((first?.attributes || []).map(a => [a.name, a.value]));
};
export function getProductPresentation(product, selectedAttributes = {}) {
    /* ---------- derived: attribute options ---------- */
    const availableAttributes = (() => {
        // A legacy row may have its own unrelated option set. Only show
        // dimensions that belong to the combination the shopper is choosing.
        const selectedNames = Object.keys(selectedAttributes);
        const hasSelectedShape = selectedNames.length && product?.variants?.some(v => dimensions.matchesDimensions(v.attributes, selectedNames));
        const relevantName = name => !hasSelectedShape || selectedNames.includes(name);
        if (product?.options?.length > 0) {
            return Object.fromEntries(
                product.options
                    .filter(option => relevantName(option.name))
                    .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
                    .map(option => [
                        option.name,
                        (option.values || [])
                            .slice()
                            .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
                            .map(value => value.value)
                    ])
            );
        }
        if (!product?.variants) return {};
        const attrs = {};
        product.variants.forEach(variant => {
            if (variant.isActive === false || variant.status === 'archived') return;
            (variant.attributes || []).forEach(({ name, value }) => {
                if (!relevantName(name)) return;
                if (!attrs[name]) attrs[name] = new Set();
                attrs[name].add(value);
            });
        });
        return Object.fromEntries(Object.entries(attrs).map(([k, v]) => [k, [...v]]));
    })();

    /* ---------- derived: matched variant ---------- */
    const currentVariant = (() => {
        if (!product?.variants?.length) return null;
        return product.variants.find(variant =>
            variant.isActive !== false &&
            variant.status !== 'archived' &&
            (variant.attributes || []).length === Object.keys(selectedAttributes).length &&
            (variant.attributes || []).every(attr => selectedAttributes[attr.name] === attr.value)
        ) ?? null;
    })();

    /* ---------- derived: display pricing / stock ---------- */
    const displayStock      = currentVariant
        ? (currentVariant.inventory?.stock ?? currentVariant.stock ?? 0)
        : (product?.variants?.length ? 0 : product?.stock ?? 0);
    const baseOriginalPrice = getValidPrice(currentVariant?.pricing?.price, currentVariant?.priceOverride, product?.sellingPrice);
    const productDiscount = product?.discount ?? 0;
    const productDiscountPrice = money.displayPrice(baseOriginalPrice, productDiscount);
    const hasWinner = currentVariant && Object.hasOwn(currentVariant, 'scheduledSale');
    const scheduledSale = hasWinner ? currentVariant.scheduledSale : product?.scheduledSale || null;
    const scheduledSalePrice = scheduledSale
        ? money.displayPrice(productDiscountPrice, scheduledSale.discountValue ?? 0, scheduledSale.discountType === 'fixed')
        : null;
    const displayFinalPrice = (hasWinner ? currentVariant.pricingHold : product?.pricingHold) ? null : (scheduledSale ? scheduledSalePrice : productDiscountPrice);
    const displayDiscount = scheduledSalePrice !== null && productDiscountPrice > 0
        ? Math.round(((productDiscountPrice - scheduledSalePrice) / productDiscountPrice) * 100)
        : productDiscount;

    // A stock-only product projection may omit pricing altogether. Preserve
    // its actual matched balance without turning absence into a free offer.
    const stockOnly = baseOriginalPrice == null && !product?.pricingHold && !currentVariant?.pricingHold;
    return { availableAttributes, currentVariant, displayStock: displayFinalPrice == null && !stockOnly ? 0 : displayStock,
        baseOriginalPrice, displayFinalPrice, displayDiscount };
}
