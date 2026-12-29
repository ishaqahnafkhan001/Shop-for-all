const allowed = (value, options, fallback = '') => options.includes(value) ? value : fallback;
const asText = value => typeof value === 'string' ? value : '';

export const catalogSessionKey = user => {
    const shop = user?.shop_id || user?.shopId || user?.shop;
    const shopId = typeof shop === 'object' ? shop?._id || shop?.id : shop;
    const seller = user?._id || user?.id;
    if (!seller || !shopId) return null;
    return `catalog:v1:${encodeURIComponent(shopId)}:${encodeURIComponent(seller)}`;
};

const readFilters = view => ({
    searchQuery: asText(view?.searchQuery),
    categoryFilter: asText(view?.categoryFilter),
    statusFilter: allowed(view?.statusFilter, ['published', 'draft', 'scheduled', 'hidden', 'archived']),
    stockFilter: allowed(view?.stockFilter, ['in', 'out', 'low']),
    visibilityFilter: allowed(view?.visibilityFilter, ['true', 'false']),
    sortOrder: allowed(view?.sortOrder, ['price', 'stock'], 'title')
});

// Save navigation only. A stale selection, import or draft must never be restored.
export const catalogSession = value => ({
    ...readFilters(value),
    page: Number.isSafeInteger(value?.page) && value.page > 0 ? value.page : 1,
    savedViews: Array.isArray(value?.savedViews)
        ? value.savedViews.filter(view => asText(view?.name).trim())
            .map(view => ({ name: view.name, ...readFilters(view) }))
        : []
});

export const readCatalogSession = key => {
    try {
        return catalogSession(key && JSON.parse(window.sessionStorage.getItem(key)));
    } catch {
        return catalogSession();
    }
};

export const writeCatalogSession = (key, data) => {
    if (!key) return false;
    try {
        window.sessionStorage.setItem(key, JSON.stringify(catalogSession(data)));
        return true;
    } catch {
        return false;
    }
};

export const publicationLabel = product => {
    if (product.publicationStatus === 'scheduled') {
        const date = product.publishAt && new Date(product.publishAt);
        return date && Number.isFinite(date.getTime()) ? `Scheduled · ${date.toLocaleString()}` : 'Scheduled';
    }
    if (product.status === 'Published' && product.isActive === false) return 'Published · Hidden';
    return product.status || 'Draft';
};

export const costShortfalls = rows => rows.flatMap(row =>
    (row.variants || []).flatMap(variant => {
        const { costAfter, payableAfter } = variant;
        if (!Number.isFinite(costAfter) || !Number.isFinite(payableAfter) || costAfter <= payableAfter) return [];
        const difference = Math.round((costAfter - payableAfter) * 100) / 100;
        return [{ title: row.title, sku: variant.sku, label: variant.label, costAfter, payableAfter, difference }];
    })
);

export const csvTemplate = mode => {
    const common = 'title,category,status,buyingPrice,sellingPrice,discount,lowStockThreshold,tags,seoTitle,seoDescription';
    return (mode === 'update' ? `id,${common}` : `${common},slug,description,stock,sku,image`) + '\r\n';
};

export const hasImportPreview = (draft, result, mode) => {
    if (!draft || !result?.success || !result.preview || result.key !== draft.key) return false;
    if (!Array.isArray(result.previewRows) || result.previewRows.length !== draft.rows.length) return false;
    if (result.previewRows.filter(row => row?.changed).length !== result.count) return false;
    return result.previewRows.every((row, i) => row?.row === i + 2 && Array.isArray(row.changes)
        && (mode !== 'update' || (
            row.id === asText(draft.rows[i].id).trim().toLowerCase() && Boolean(result.versions?.[row.id])
        )));
};

export const canApplyImport = (draft, result, mode) => hasImportPreview(draft, result, mode) && result.count > 0;
