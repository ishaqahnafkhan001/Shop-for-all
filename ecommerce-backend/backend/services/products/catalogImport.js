const { updateProductPricing } = require('./productVariantService');
const allowed = new Set(['id', 'title', 'slug', 'status', 'category', 'tags', 'buyingPrice', 'sellingPrice', 'discount', 'totalStock', 'stock', 'lowStockThreshold', 'seoTitle', 'seoDescription', 'description', 'image', 'sku']);
const prepareImportRow = (row, mode) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('Expected a product row');
    for (const key of Object.keys(row)) if (!allowed.has(key)) throw new Error(`Unknown column: ${key}`);
    if (row.image != null && typeof row.image !== 'string') throw new Error('Use a public image URL.');
    if (mode === 'update' && row.image?.trim()) throw new Error('Change images in the product editor.');
    const values = {};
    for (const [key, value] of Object.entries(row)) {
        if (value != null && !['number', 'string'].includes(typeof value)) throw new Error(`Invalid ${key}`);
        values[key] = String(value ?? '').trim();
    }
    if (mode === 'update' && !/^[a-f\d]{24}$/i.test(values.id || '')) throw new Error('A valid product id is required for updates');
    if (mode === 'create' && values.id) throw new Error('Remove the id column to create new products, or choose Update existing');
    if (mode === 'create' && !values.title) throw new Error('Title is required');
    if (mode === 'update') {
        values.id = values.id.toLowerCase();
        for (const key of ['stock', 'sku', 'description']) {
            if (values[key]) throw new Error(`Cannot change ${key} through summary import. Use the product or inventory editor.`);
        }
    }
    for (const key of ['buyingPrice', 'sellingPrice', 'discount', 'totalStock', 'stock', 'lowStockThreshold']) {
        if (values[key] === undefined || values[key] === '') { delete values[key]; continue; }
        const number = Number(values[key]);
        if (!Number.isFinite(number) || number < 0 || (key === 'discount' && number > 100) ||
            (['stock', 'totalStock', 'lowStockThreshold'].includes(key) && (!Number.isSafeInteger(number) || !/^\d+$/.test(values[key])))) throw new Error(`Invalid ${key}`);
        values[key] = number;
    }
    if (values.stock !== undefined && values.totalStock !== undefined && values.stock !== values.totalStock) throw new Error('Conflicting stock and totalStock columns');
    if (values.status && !['Draft', 'Published', 'Archived'].includes(values.status)) throw new Error('Status must be Draft, Published or Archived');
    return values;
};
const applyImportRow = (product, row, mode, thresholdScope = 'product') => {
    if (mode === 'update') {
        // totalStock is a read-only export checksum. Preserve CSV round trips
        // while explicitly rejecting edits and stale summaries in both phases.
        if (row.totalStock !== undefined && row.totalStock !== product.variants.reduce((sum, variant) => sum + variant.stock, 0)) {
            throw new Error('totalStock is read-only. Refresh the export or remove that column. Adjust quantities in Inventory.');
        }
        if (product.publicationStatus === 'scheduled' && row.status && row.status !== product.status) {
            throw new Error('Edit scheduled publication in the product editor before changing status.');
        }
    }
    for (const key of ['title', 'category', 'status']) if (row[key] !== undefined && row[key] !== '') product[key] = row[key];
    if (row.tags !== undefined) {
        const tags = [...new Set(row.tags.split('|').map(tag => tag.trim().toLowerCase()).filter(Boolean))];
        if (tags.length > 30 || tags.some(tag => tag.length > 60)) throw new Error('Use up to 30 tags of at most 60 characters');
        product.tags = tags;
    }
    const prices = Object.fromEntries(['buyingPrice', 'sellingPrice', 'discount'].filter(key => typeof row[key] === 'number').map(key => [key, row[key]]));
    if ((prices.sellingPrice ?? product.pricing.sellingPrice) < (prices.buyingPrice ?? product.pricing.buyingPrice)) throw new Error('Selling price is below buying cost; correct the row before importing');
    if (Object.keys(prices).length) updateProductPricing(product, prices);
    if (typeof row.lowStockThreshold === 'number') {
        product.lowStockThreshold = row.lowStockThreshold;
        if (thresholdScope === 'all' || mode === 'create') {
            for (const variant of product.variants || []) {
                variant.inventory ??= {};
                variant.inventory.lowStockThreshold = row.lowStockThreshold;
            }
        }
    }
    if (row.seoTitle !== undefined) product.seo.title = row.seoTitle;
    if (row.seoDescription !== undefined) product.seo.description = row.seoDescription;
    if (mode === 'update' && row.slug && row.slug !== product.slug) throw new Error('URLs cannot be changed through summary import; edit the product instead');
};
module.exports = { prepareImportRow, applyImportRow };
