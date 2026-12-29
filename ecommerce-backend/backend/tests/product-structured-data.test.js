'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const { applyScheduledSaleToProduct } = require('../services/sales/scheduledSaleService');
const { sanitizePublicProduct } = require('../services/publicProductSerializer');
const { ensureStorefrontThemeDependency } = require('./helpers/ensureStorefrontThemeDependency');

const root = path.resolve(__dirname, '../../..');
const shop = { shopName: 'Kitchen Shop' };
const url = 'https://example.test/products/kettle';
const base = { _id: 'kettle', title: 'Kettle', pricing: { sellingPrice: 500 }, totalStock: 3 };
const variant = (sku, price, stock) => ({
    sku, attributes: [{ name: 'color', value: sku }], pricing: { price },
    stock, inventory: { reservedStock: 0 }
});
let buildProductJsonLd;

test.before(async () => {
    ensureStorefrontThemeDependency(root);
    const moduleUrl = pathToFileURL(path.join(root, 'ecommerce-storefront/src/lib/seo.js'));
    ({ buildProductJsonLd } = await import(moduleUrl.href));
});

const structured = product => buildProductJsonLd({ product, shop, url });

test('product offer describes the first displayed option even when a different option is sellable', () => {
    const variants = [
        { ...variant('OLD', 100, 3), isActive: false },
        { ...variant('RED', 500, 1), inventory: { reservedStock: 1 } },
        variant('BLUE', 800, 3)
    ];
    const product = sanitizePublicProduct(applyScheduledSaleToProduct({ ...base, variants }));
    assert.equal(product.finalPrice, 800);
    assert.equal(product.totalStock, 3);
    const data = structured(product);
    assert.equal(data.sku, 'RED');
    assert.deepEqual(data.offers, {
        '@type': 'Offer', price: 500, priceCurrency: 'BDT', availability: 'https://schema.org/OutOfStock', url
    });
});

test('price and expiry come from the same selected sale, including a zero price', () => {
    const fixedEnd = '2099-03-01T00:00:00.000Z';
    const sales = [
        { _id: 'fixed', scope: 'all_products', discountType: 'fixed', discountValue: 30, endsAt: fixedEnd },
        { _id: 'percent', scope: 'all_products', discountType: 'percentage', discountValue: 20, endsAt: '2099-04-01T00:00:00.000Z' }
    ];
    const variants = [variant('RED', 30, 0), variant('BLUE', 800, 3)];
    const product = sanitizePublicProduct(applyScheduledSaleToProduct({ ...base, variants }, sales));
    assert.equal(product.finalPrice, 640);
    const { offers } = structured(product);
    assert.equal(offers.price, 0);
    assert.equal(offers.priceValidUntil, fixedEnd);
});

test('pricing holds, missing prices and unavailable selections never publish an offer', () => {
    const variants = [variant('RED', 10.01, 0), variant('BLUE', 800, 3)];
    const sales = [{ _id: 'percent', scope: 'all_products', discountType: 'percentage', discountValue: 20 }];
    const product = sanitizePublicProduct(applyScheduledSaleToProduct({ ...base, variants }, sales));
    assert.equal(product.variants[0].pricingHold, true);
    assert.equal(product.finalPrice, 640);
    for (const item of [
        product,
        { ...base, finalPrice: null, pricingHold: true, scheduledSale: { endsAt: '2099-01-01' } },
        { ...base, finalPrice: null, pricing: {} },
        { ...base, variants: [{ ...variant('OLD', 100, 1), status: 'archived' }] }
    ]) assert.equal(structured(item).offers, undefined);
    assert.equal(structured({ ...base, finalPrice: 0 }).offers.price, 0);
    assert.equal(structured(base).offers.availability, 'https://schema.org/InStock');
});

test('published metadata distinguishes a confirmed brand from the seller and excludes other seller facts', () => {
    const sellerFacts = { brand: '  Acme  ', model: 'private-code', material: 'other-fact' };
    const product = sanitizePublicProduct({ ...base, sellerFacts });
    assert.equal(product.brand, 'Acme');
    assert.equal(product.sellerFacts, undefined);
    assert.doesNotMatch(JSON.stringify(product), /private-code|other-fact/);
    const data = structured(product);
    assert.deepEqual(data.brand, { '@type': 'Brand', name: 'Acme' });
    assert.equal(data.seller.name, shop.shopName);
    for (const brand of [undefined, ' ', { name: 'unconfirmed' }]) {
        assert.equal(structured(sanitizePublicProduct({ ...base, sellerFacts: { brand } })).brand, undefined);
    }
});
