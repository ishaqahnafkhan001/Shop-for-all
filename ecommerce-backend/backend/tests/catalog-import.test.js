const test = require('node:test');
const assert = require('node:assert/strict');
const { prepareImportRow, applyImportRow, previewCatalogRow, previewCounts } = require('../services/products/catalogImport');

test('import validates numbers, headers, identity and statuses without coercing malformed values', () => {
    for (const value of ['NaN', '-1', 'Infinity', '10 dollars']) assert.throws(() => prepareImportRow({ title: 'Product', sellingPrice: value }, 'create'), /Invalid sellingPrice/);
    assert.throws(() => prepareImportRow({ title: 'Product', typo: 'x' }, 'create'), /Unknown column/);
    assert.throws(() => prepareImportRow({ title: 'Product', id: 'a'.repeat(24) }, 'create'), /Update existing/);
    assert.throws(() => prepareImportRow({ id: 'invalid' }, 'update'), /valid product id/);
    assert.throws(() => prepareImportRow({ title: 'Product', status: 'Live' }, 'create'), /Status/);
    assert.equal(prepareImportRow({ title: 'Product', lowStockThreshold: 0 }, 'create').lowStockThreshold, 0);
    assert.equal(prepareImportRow({ title: 'Product', lowStockThreshold: '' }, 'create').lowStockThreshold, undefined);
});

test('summary updates preserve variant inventory and reject silent price corrections', () => {
    const product = { slug: 'shirt', pricing: { buyingPrice: 50, sellingPrice: 100 }, variants: [{ stock: 9, sku: 'shirt-blue' }], images: ['existing.png'], seo: {}, description: 'Original' };
    const original = { id: 'a'.repeat(24), title: 'New name', totalStock: '999', sellingPrice: '120' };
    assert.throws(() => applyImportRow(product, prepareImportRow(original, 'update'), 'update'), /totalStock is read-only/);
    assert.equal(product.variants[0].stock, 9);
    assert.equal(product.pricing.sellingPrice, 100);
    const row = prepareImportRow({ ...original, totalStock: '9' }, 'update');
    applyImportRow(product, row, 'update');
    assert.equal(product.variants[0].stock, 9);
    assert.equal(product.description, 'Original');
    assert.deepEqual(product.images, ['existing.png']);
    assert.equal(product.pricing.sellingPrice, 120);
    assert.throws(() => applyImportRow(product, { sellingPrice: 10 }, 'update'), /below buying cost/);
});

const catalogProduct = () => ({
    _id: 'a'.repeat(24), title: 'Shirt', slug: 'shirt', category: 'Clothing', tags: ['gift'],
    status: 'Published', publicationStatus: 'published', isActive: true,
    seo: { title: 'Cotton shirt', description: 'Shirt with a pocket' },
    pricing: { buyingPrice: 50, sellingPrice: 100, discount: 20 },
    variants: [{ sku: 'BLUE', stock: 3, inventory: { reservedStock: 1, lowStockThreshold: 3 } }]
});

test('blank CSV metadata is preserved unless the supplied column was explicitly cleared', () => {
    const product = catalogProduct();
    const original = structuredClone(product);
    const row = prepareImportRow({
        id: product._id, title: '', category: ' ', tags: '', seoTitle: '', buyingPrice: '', status: ''
    }, 'update');
    applyImportRow(product, row, 'update');
    assert.deepEqual(product, original);
    assert.equal(previewCatalogRow(product, original).changed, false);
    applyImportRow(product, row, 'update', 'product', 'clear');
    const preview = previewCatalogRow(product, original, { row: 2 });
    assert.deepEqual(preview.changes, [
        { field: 'category', before: 'Clothing', after: '' },
        { field: 'tags', before: ['gift'], after: [] },
        { field: 'seoTitle', before: 'Cotton shirt', after: '' }
    ]);
    assert.equal(product.seo.description, original.seo.description);
    assert.equal(product.title, original.title);
    assert.equal(product.status, original.status);
    assert.deepEqual(product.pricing, original.pricing);
    assert.deepEqual(product.variants, original.variants);
});

test('a cost-only change below the discounted selling price threshold reports the affected options', () => {
    const product = catalogProduct();
    product.variants.push({ sku: 'RED', stock: 7, isActive: false, inventory: { reservedStock: 0 }, pricing: { costPrice: 20 } });
    const previous = structuredClone(product);
    applyImportRow(product, { buyingPrice: 85 }, 'update');
    const preview = previewCatalogRow(product, previous, { reviewPrices: true });
    assert.equal(preview.belowCostCount, 1);
    assert.equal(preview.variants[0].payableAfter, 80);
    assert.equal(preview.variants[0].belowCost, true);
    assert.equal(preview.variants[1].belowCost, false);
    assert.equal(preview.totalStock, 10);
    assert.equal(preview.availableStock, 2);
    assert.deepEqual(previewCounts([preview, previewCatalogRow(product, product)]), {
        unchangedCount: 1, belowCostCount: 1, warningCount: 1
    });
});

test('variant-only alert changes are retained when the product default did not change', () => {
    const product = catalogProduct();
    const previous = structuredClone(product);
    applyImportRow(product, { lowStockThreshold: 5 }, 'update', 'all');
    const result = previewCatalogRow(product, previous);
    assert.equal(result.changed, true);
    assert.deepEqual(result.changes, []);
    assert.equal(result.variants[0].alertAfter, 5);
});
