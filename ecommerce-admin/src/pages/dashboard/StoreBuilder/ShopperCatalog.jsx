import { ReferenceStorefrontHome, StorefrontAllProducts } from '@scaleup/storefront-renderer';
import { filterPreviewProducts } from './shopperSession.js';

export function ShopperCatalog({ shopper, listing, products, theme, catalogProducts, controls, ...props }) {
    const items = catalogProducts || filterPreviewProducts(listing ? listing.products : products, controls.filters);
    const onChoose = (card, buyNow) => {
        const product = products.find(item => String(item._id) === String(card._id));
        if (product) shopper.dispatch({ type: 'add', product, buyNow });
        else shopper.dispatch({ type: 'message', text: 'This product is unavailable in the preview.' });
    };
    const actions = {
        ...controls,
        ...(!catalogProducts && { pagination: { page: 1, pages: 1, total: items.length } }),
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
