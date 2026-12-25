import { useState } from 'react';
import { ReferenceStorefrontHome, StorefrontAllProducts } from '@scaleup/storefront-renderer';
import { filterPreviewProducts } from './shopperSession.js';

const initialFilters = { category: 'All', sort: 'newest', search: '' };
const initialPrice = { min: '', max: '' };

// Reuse the storefront controls, filtering the in-memory preview snapshot only.
export function ShopperCatalog({ shopper, listing, products, theme, ...props }) {
    const [filters, setFilters] = useState(initialFilters);
    const [priceInput, setPriceInput] = useState(initialPrice);
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
    const source = listing ? listing.products : products;
    const items = filterPreviewProducts(source, filters);
    const patch = values => setFilters(current => ({ ...current, ...values }));
    const onChoose = (card, buyNow) => {
        const product = products.find(item => String(item._id) === String(card._id));
        if (product) shopper.dispatch({ type: 'add', product, buyNow });
        else shopper.dispatch({ type: 'message', text: 'This product is unavailable in the preview.' });
    };
    const actions = {
        filters, mobileFiltersOpen, priceInput, catalogSearch: filters.search,
        pagination: { page: 1, pages: 1, total: items.length },
        onCatalogSearchChange: event => patch({ search: event.target.value }),
        onSortChange: event => patch({ sort: event.target.value }),
        onCategoryChange: category => patch({ category }),
        onRatingChange: minRating => patch({ minRating }),
        onStockChange: stock => patch({ stock }),
        onMinPriceChange: event => setPriceInput({ ...priceInput, min: event.target.value }),
        onMaxPriceChange: event => setPriceInput({ ...priceInput, max: event.target.value }),
        onPriceApply: () => patch({ minPrice: priceInput.min, maxPrice: priceInput.max }),
        onClearFilters() { setFilters(initialFilters); setPriceInput(initialPrice); },
        onFilterOpen: () => setMobileFiltersOpen(true),
        onFilterClose: () => setMobileFiltersOpen(false),
        onProductAdd: product => onChoose(product, false),
        onProductBuyNow: product => onChoose(product, true),
        onWishlistToggle: product => shopper.dispatch({ type: 'wishlist', id: product._id }),
        isProductWishlisted: product => shopper.wishlist.includes(product._id)
    };

    if (!listing) return <ReferenceStorefrontHome {...props} {...actions} theme={theme} products={items} />;
    return <StorefrontAllProducts
        {...props}
        {...actions}
        theme={theme}
        layout={theme.layout}
        allProducts={{ ...theme.allProducts, title: listing.title, isEnabled: true }}
        productCard={{ ...theme.productCard, cardAlignment: theme.layout?.cardAlignment, colors: theme.colors?.productCard }}
        catalogProducts={items}
    />;
}
