import { useEffect, useMemo, useState } from 'react';

const initial = {
    filters: { category: 'All', sort: 'newest', search: '' },
    priceInput: { min: '', max: '' },
    mobileFiltersOpen: false, page: 1
};

// The opening page comes from bootstrap. Both preview modes use the same
// read-only endpoint for subsequent pages, searches and filters. Each new
// shopping route (including Reset test on Home) owns its own control state.
export function usePreviewCatalog(snapshot, loadPage, route, listing) {
    const [controls, setControls] = useState(null);
    const [result, setResult] = useState(null);
    const current = controls && controls.snapshot === snapshot && controls.route === route ? controls : initial;
    const { filters, priceInput, mobileFiltersOpen, page, attempt } = current;
    const category = route?.page === 'category' ? listing?.title : undefined;
    const collection = listing?.collectionId;
    const request = useMemo(() => {
        if (!loadPage || (page === 1 && filters === initial.filters && !category && !collection)) return null;
        return { snapshot, route, page, attempt, params: {
            ...filters, category: category || filters.category, collection, shopper: route ? true : undefined
        } };
    }, [loadPage, snapshot, route, filters, page, category, collection, attempt]);

    useEffect(() => {
        if (!request) return;
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const grid = await loadPage(request.page, controller.signal, request.params);
                if (!controller.signal.aborted) setResult({ request, grid });
            } catch {
                if (!controller.signal.aborted) setResult({ request, failed: true });
            }
        }, request.params.search ? 180 : 0);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [loadPage, request]);

    const ready = Boolean(request && result?.request === request);
    const sameScope = result && result.request.snapshot === snapshot && result.request.route === route;
    // Never label a previous query's cards as matches for a new filter.
    const grid = request ? (ready ? result.grid : null) : snapshot;
    const update = changes => setControls({ ...current, snapshot, route, ...changes });
    const patch = changes => update({ filters: { ...filters, ...changes }, page: 1 });
    const pagination = grid?.pagination || { page: 1, pages: 1 };
    return {
        products: request && !grid ? [] : grid?.products,
        // Retain the last page of details for the product route after a click.
        details: route && result?.request.snapshot === snapshot && (sameScope || route.page === 'product')
            ? result?.grid?.products : undefined,
        failed: ready && result.failed,
        retry: () => update({ attempt: (attempt || 0) + 1 }),
        actions: {
            filters, mobileFiltersOpen, priceInput, catalogSearch: filters.search, pagination,
            loading: Boolean(request && !ready),
            onPageChange: loadPage ? next => update({ page: next }) : undefined,
            onCatalogSearchChange: (event, draftMatches) => patch({ search: event.target.value.slice(0, 80), draftMatches }),
            onSortChange: event => patch({ sort: event.target.value }),
            onCategoryChange: value => patch({ category: value }),
            onRatingChange: minRating => patch({ minRating }),
            onStockChange: stock => patch({ stock }),
            onMinPriceChange: event => update({ priceInput: { ...priceInput, min: event.target.value } }),
            onMaxPriceChange: event => update({ priceInput: { ...priceInput, max: event.target.value } }),
            onPriceApply: () => patch({ minPrice: priceInput.min, maxPrice: priceInput.max }),
            onClearFilters: () => update({ ...initial, mobileFiltersOpen }),
            onFilterOpen: () => update({ mobileFiltersOpen: true }),
            onFilterClose: () => update({ mobileFiltersOpen: false })
        }
    };
}
