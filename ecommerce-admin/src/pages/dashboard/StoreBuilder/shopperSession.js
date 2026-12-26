import { getInitialAttributes, getProductPresentation } from '@scaleup/storefront-renderer/product-data';

// The cart is transient. The builder supplies published products without
// touching the public cart provider, browser storage or checkout API.
export const startShopping = () => ({
    route: { page: 'home' }, history: [], cart: [], wishlist: [], message: ''
});

export function previewRoute(href) {
    const path = String(href || '').trim();
    const unavailable = { page: 'unavailable' };
    if (!path.startsWith('/') && !path.startsWith('#')) return unavailable;
    try {
        const url = new URL(path, 'https://preview.invalid');
        if (url.origin !== 'https://preview.invalid') return unavailable;
        const [first, value, ...rest] = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
        if (rest.length) return unavailable;
        if (!first) return { page: 'home', anchor: decodeURIComponent(url.hash.slice(1)) };
        if (value) {
            if (first === 'pages') return { page: 'custom', value };
            if (first === 'products') return { page: 'product', value };
            if (first === 'categories') return { page: 'category', value };
            if (first === 'collections') return { page: 'collection', value };
            if (first === 'policies') return { page: 'policy', value };
        } else if (['cart', 'checkout', 'policies', 'search'].includes(first)) return { page: first };
    } catch { /* Invalid escapes or malformed destination. */ }
    return unavailable;
}

function visit(state, route) {
    return { ...state, history: [...state.history.slice(-29), state.route], route, message: '' };
}

export function shopperReducer(state, action) {
    switch (action.type) {
        case 'visit':
            return visit(state, previewRoute(action.href));
        case 'back':
            return { ...state, route: state.history.at(-1) || { page: 'home' }, history: state.history.slice(0, -1), message: '' };
        case 'reset':
            return startShopping();
        case 'message':
            return { ...state, message: action.text };
        case 'wishlist':
            return { ...state, wishlist: state.wishlist.includes(action.id)
                ? state.wishlist.filter(id => id !== action.id) : [...state.wishlist, action.id] };
        case 'quantity': {
            const item = state.cart.find(row => row.cartItemId === action.id);
            if (!item || !Number.isInteger(action.quantity) || action.quantity < 0) return state;
            if (action.quantity > item.stock) return { ...state, message: 'All available units are already in the test cart.' };
            const cart = action.quantity === 0 ? state.cart.filter(row => row !== item)
                : state.cart.map(row => row === item ? { ...item, quantity: action.quantity } : row);
            return { ...state, cart, message: '' };
        }
        case 'add': {
            const { product, attributes, quantity = 1, buyNow } = action;
            if (!product || !Number.isInteger(quantity) || quantity < 1) return state;
            // Product cards have no option selector. Open the detail page first.
            if (!attributes && (product.variants?.length > 1 || product.variantCount > 1)) {
                return visit(state, { page: 'product', value: String(product._id) });
            }
            const selection = attributes || getInitialAttributes(product);
            const { currentVariant, displayFinalPrice, displayStock } = getProductPresentation(product, selection);
            if (displayFinalPrice == null || !displayStock) return { ...state, message: 'Choose an available product option.' };
            const cartItemId = JSON.stringify([String(product._id), currentVariant?._id || selection]);
            const old = state.cart.find(item => item.cartItemId === cartItemId);
            const count = (old?.quantity || 0) + quantity;
            if (count > displayStock) return { ...state, message: 'There is not enough stock for this test quantity.' };
            const item = { ...product, selectedVariant: currentVariant, cartItemId, quantity: count, stock: displayStock,
                cartPrice: displayFinalPrice, finalPrice: displayFinalPrice };
            const cart = old ? state.cart.map(row => row === old ? item : row) : [...state.cart, item];
            if (action.stay) return { ...state, cart, message: 'Added to the test cart.' };
            return visit({ ...state, cart }, { page: buyNow ? 'checkout' : 'cart' });
        }
        case 'complete':
            if (state.route.page !== 'checkout' || !state.cart.length) return state;
            return { ...startShopping(), route: { page: 'complete' } };
        default:
            return state;
    }
}

const includesId = (items, id) => (items || []).some(item => String(item?._id || item) === String(id));

export function previewListing(route, products, categories, collections) {
    if (route.page === 'category') {
        const category = categories.find(item => item.slug === route.value || item.name === route.value)?.name || route.value;
        return { title: category, products: products.filter(item => item.category === category) };
    }
    if (route.page === 'collection') {
        const collection = collections.find(item => item.slug === route.value || String(item._id) === route.value);
        if (!collection) return null;
        return { title: collection.title, collectionId: collection._id, products: products.filter(item =>
            includesId(item.collections, collection._id) || includesId(collection.productIds, item._id)) };
    }
    if (route.page === 'search') return { title: 'Search products', products };
    return null;
}

export function filterPreviewProducts(products, filters) {
    const query = filters.search.trim().toLowerCase();
    const items = products.filter(product =>
        (!query || [product.title, product.category, ...(product.tags || [])].some(text => String(text || '').toLowerCase().includes(query))) &&
        (filters.category === 'All' || product.category === filters.category) &&
        (!filters.stock || product.stock > 0) &&
        (!filters.minRating || product.averageRating >= filters.minRating) &&
        (!filters.minPrice || product.finalPrice >= Number(filters.minPrice)) &&
        (!filters.maxPrice || product.finalPrice <= Number(filters.maxPrice)));
    const direction = filters.sort.endsWith('Desc') ? -1 : 1;
    if (filters.sort.startsWith('name')) items.sort((a, b) => direction * a.title.localeCompare(b.title));
    if (filters.sort.startsWith('price')) items.sort((a, b) => direction * (a.finalPrice - b.finalPrice));
    if (filters.sort.startsWith('rating')) items.sort((a, b) => direction * (a.averageRating - b.averageRating));
    return items;
}
