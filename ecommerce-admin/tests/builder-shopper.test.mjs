import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeProduct } from '@scaleup/storefront-renderer/product-data';
import { filterPreviewProducts, previewListing, previewRoute, shopperReducer, startShopping } from '../src/pages/dashboard/StoreBuilder/shopperSession.js';

const product = normalizeProduct({
    _id: 'p', slug: 'red-shirt', title: 'Red shirt', category: 'New arrivals',
    pricing: { sellingPrice: 1200 }, averageRating: 4, collections: ['c'],
    variants: [
        { _id: 's', attributes: [{ name: 'Size', value: 'S' }], priceOverride: 900, stock: 3 },
        { _id: 'l', attributes: [{ name: 'Size', value: 'L' }], priceOverride: 1500, stock: 2 }
    ]
});
const other = normalizeProduct({ _id: 'z', title: 'Blue hat', stock: 0, sellingPrice: 300, category: 'Hats' });

test('shopper routes decode local pages and block external and malformed destinations', () => {
    assert.deepEqual(previewRoute('/products/red-shirt'), { page: 'product', value: 'red-shirt' });
    assert.deepEqual(previewRoute('/categories/New%20arrivals'), { page: 'category', value: 'New arrivals' });
    assert.deepEqual(previewRoute('/#section-abc'), { page: 'home', anchor: 'section-abc' });
    assert.deepEqual(previewRoute('/policies/shipping'), { page: 'policy', value: 'shipping' });
    for (const href of ['https://example.org/cart', '//example.org/cart', '/products/%', '/orders', 'mailto:shop@example.org']) {
        assert.equal(previewRoute(href).page, 'unavailable');
    }
});

test('category and collection routes only show matching preview products and support sorting, filters and search', () => {
    const products = [product, other];
    const collections = [{ _id: 'c', title: 'Our picks', slug: 'our-picks' }];
    assert.deepEqual(previewListing(previewRoute('/collections/our-picks'), products, [], collections).products, [product]);
    assert.deepEqual(previewListing(previewRoute('/categories/new'), products, [{ slug: 'new', name: 'New arrivals' }], []).products, [product]);
    assert.equal(previewListing(previewRoute('/collections/removed'), products, [], collections), null);
    const filters = { search: '', category: 'All', sort: 'priceAsc' };
    assert.deepEqual(filterPreviewProducts(products, filters), [other, product]);
    assert.deepEqual(filterPreviewProducts(products, { ...filters, search: ' SHIRT ', minRating: 4, stock: 'in' }), [product]);
    assert.deepEqual(filterPreviewProducts(products, { ...filters, maxPrice: '300' }), [other]);
    assert.deepEqual(products, [product, other]);
});

test('test cart separates variants, respects stock and clears completely after checkout', () => {
    const add = { type: 'add', product };
    const choose = shopperReducer(startShopping(), add);
    assert.equal(choose.route.page, 'product');
    assert.deepEqual(choose.cart, []);
    const small = shopperReducer(choose, { ...add, attributes: { Size: 'S' }, quantity: 2 });
    const both = shopperReducer(small, { ...add, attributes: { Size: 'L' }, buyNow: true });
    assert.equal(both.route.page, 'checkout');
    assert.deepEqual(both.cart.map(item => [item.selectedVariant._id, item.quantity, item.cartPrice]), [['s', 2, 900], ['l', 1, 1500]]);
    const tooMany = shopperReducer(both, { type: 'quantity', id: both.cart[0].cartItemId, quantity: 4 });
    assert.deepEqual(tooMany.cart, both.cart);
    assert.ok(tooMany.message);
    assert.equal(shopperReducer(both, { type: 'quantity', id: both.cart[0].cartItemId, quantity: 0 }).cart.length, 1);
    const completed = shopperReducer(both, { type: 'complete' });
    assert.equal(completed.route.page, 'complete');
    assert.deepEqual(completed.history, []);
    assert.deepEqual(completed.cart, []);
    assert.deepEqual(shopperReducer(both, { type: 'reset' }), startShopping());
    assert.equal(shopperReducer(both, { type: 'back' }).route.page, 'cart');
    assert.equal(shopperReducer(startShopping(), { type: 'add', product: other }).cart.length, 0);
});
