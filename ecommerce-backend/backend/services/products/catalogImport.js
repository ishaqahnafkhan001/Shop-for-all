const { updateProductPricing } = require('./productVariantService');
const { isDeepStrictEqual } = require('node:util');
const { displayPrice } = require('../finance/money');
const { sellableStock } = require('../inventoryQuantity');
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
const applyImportRow = (product, row, mode, thresholdScope = 'product', blankPolicy = 'keep') => {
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
    // Clearing is limited to optional metadata in columns actually supplied.
    const clear = mode === 'update' && blankPolicy === 'clear';
    for (const key of ['title', 'status']) if (row[key]) product[key] = row[key];
    if (row.category || (clear && row.category === '')) product.category = row.category;
    if (row.tags !== undefined) {
        const tags = [...new Set(row.tags.split('|').map(tag => tag.trim().toLowerCase()).filter(Boolean))];
        if (tags.length > 30 || tags.some(tag => tag.length > 60)) throw new Error('Use up to 30 tags of at most 60 characters');
        if (tags.length || clear) product.tags = tags;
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
    if (row.seoTitle || (clear && row.seoTitle === '')) product.seo.title = row.seoTitle;
    if (row.seoDescription || (clear && row.seoDescription === '')) product.seo.description = row.seoDescription;
    if (mode === 'update' && row.slug && row.slug !== product.slug) throw new Error('URLs cannot be changed through summary import; edit the product instead');
};

const catalogFields = product => ({
    title: product.title, slug: product.slug, status: product.status, isActive: product.isActive,
    category: product.category ?? '', tags: Array.from(product.tags || []),
    buyingPrice: product.pricing.buyingPrice, sellingPrice: product.pricing.sellingPrice,
    discount: product.pricing.discount ?? 0, lowStockThreshold: product.lowStockThreshold ?? 5,
    seoTitle: product.seo?.title ?? '', seoDescription: product.seo?.description ?? ''
});

const variantTerms = (variant, product) => {
    const price = variant.pricing?.price ?? variant.priceOverride ?? product.pricing.sellingPrice;
    return {
        price, payable: displayPrice(price, product.pricing.discount ?? 0),
        cost: variant.pricing?.costPrice ?? product.pricing.buyingPrice,
        compareAt: variant.pricing?.compareAtPrice,
        alert: variant.inventory?.lowStockThreshold ?? product.lowStockThreshold ?? 5
    };
};

// Compare only the fields these operations can write. Avoid generated IDs,
// timestamps and model defaults turning a CSV round trip into a write.
const previewCatalogRow = (product, previous, { row, requestedStatus, reviewPrices = false } = {}) => {
    const creating = !previous;
    const before = creating ? {} : catalogFields(previous);
    const after = catalogFields(product);
    const scheduled = product.publicationStatus === 'scheduled';
    const publicationStatus = scheduled ? 'scheduled' : product.status === 'Published' ? 'published' : 'draft';
    if (creating) Object.assign(after, {
        isActive: publicationStatus === 'published',
        description: product.description, image: product.images?.[0] || '',
        sku: product.variants[0].sku || '', stock: product.variants[0].stock
    });
    const changes = Object.keys(after).filter(field => !isDeepStrictEqual(before[field], after[field]))
        .map(field => ({ field, before: before[field] ?? null, after: after[field] ?? null }));
    const variants = product.variants.map((variant, index) => {
        const old = creating ? {} : variantTerms(previous.variants[index], previous);
        const next = variantTerms(variant, product);
        return {
            sku: variant.sku, label: (variant.attributes || []).map(a => a.name + ': ' + a.value).join(' / ') || 'Default',
            before: old.price, after: next.price, override: (variant.pricing?.price ?? variant.priceOverride) != null,
            payableBefore: old.payable, payableAfter: next.payable,
            costBefore: old.cost, costAfter: next.cost, alertBefore: old.alert, alertAfter: next.alert,
            compareAtBefore: old.compareAt, compareAtAfter: next.compareAt,
            stock: variant.stock, availableStock: sellableStock(variant),
            changed: !isDeepStrictEqual(old, next),
            belowCost: next.payable != null && next.payable < next.cost
        };
    });
    const changed = creating || changes.length > 0 || variants.some(variant => variant.changed);
    const warnings = [];
    const belowCostCount = reviewPrices ? variants.filter(variant => variant.belowCost).length : 0;
    if (belowCostCount) warnings.push(`${belowCostCount} ${belowCostCount === 1 ? 'variant sells' : 'variants sell'} below cost after the product discount.`);
    if (creating && after.sellingPrice === 0) warnings.push('Selling price is zero.');
    if (creating && after.stock === 0) warnings.push('Opening stock is zero.');
    if (creating && !after.image) warnings.push('No product image supplied.');
    if (scheduled && requestedStatus && requestedStatus !== product.status) warnings.push('Scheduled publication is preserved. Change the schedule in the product editor.');
    if (product.status === 'Published' && !after.isActive) warnings.push('Published but hidden from shoppers.');
    return {
        row, id: creating ? null : String(product._id), title: product.title, changes, changed, warnings, belowCostCount,
        status: product.status, publicationStatus, isActive: after.isActive, publishAt: scheduled ? product.publishAt : null,
        totalStock: variants.reduce((sum, variant) => sum + variant.stock, 0),
        availableStock: variants.reduce((sum, variant) => sum + variant.availableStock, 0), variants
    };
};

const previewCounts = rows => ({
    unchangedCount: rows.filter(row => !row.changed).length,
    belowCostCount: rows.reduce((sum, row) => sum + row.belowCostCount, 0),
    warningCount: rows.reduce((sum, row) => sum + row.warnings.length, 0)
});

module.exports = { prepareImportRow, applyImportRow, previewCatalogRow, previewCounts };
