import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import API from '../../../../api/api.js';
import { searchLinkProducts } from '../searchLinkProducts.js';
import { useAuth } from '../../../../context/AuthContext.jsx';
import { hasStaffPermission } from '../../../../utils/staffPermissions.js';

const empty = { search: '', category: 'All', page: 0, pages: 0, loading: false, options: [] };

export function mergePickerRows(existing, incoming) {
    const rows = new Map(existing.map(item => [String(item._id), item]));
    for (const item of incoming) {
        if (item?._id) rows.set(String(item._id), { ...rows.get(String(item._id)), ...item });
    }
    return [...rows.values()];
}

// The bootstrap list contains selected items and samples from different pages.
// Load an actual first page when the picker opens, and keep the selection cache
// separate from the matching rows so filtering never drops previous choices.
export function useCatalogPicker(kind, setAvailable) {
    const { user } = useAuth();
    const productAdmin = hasStaffPermission(user, 'products');
    const [picker, setPicker] = useState(empty);
    const request = useRef(null);
    useEffect(() => () => request.current?.abort(), []);
    const reset = useCallback(() => {
        request.current?.abort();
        setPicker(empty);
    }, []);
    const load = useCallback(async ({ search = picker.search, category = picker.category, page = 1, append = false } = {}) => {
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        const signal = controller.signal;
        setPicker(prev => ({ ...prev, loading: true, error: false, search, category }));
        try {
            let rows, pages;
            if (kind === 'products' && !productAdmin) {
                const { data } = await API.get('/store-builder/admin/catalog', {
                    signal, params: { picker: true, page, search, category }
                });
                rows = data.products.map(item => ({ ...item, previewCard: item }));
                pages = data.pagination.pages;
            } else if (kind === 'products') {
                const result = await searchLinkProducts({ page, query: search, category, limit: 10, signal });
                rows = result.products;
                pages = result.pages;
            } else {
                const { data } = await API.get('/store-builder/admin/reviews', {
                    signal, params: { page, limit: 10, rating: 5, ...(search && { search }) }
                });
                rows = data.data || [];
                pages = data.pagination?.pages || 1;
            }
            if (signal.aborted) return;
            setAvailable(prev => mergePickerRows(prev, rows));
            setPicker(prev => ({
                ...prev, page, pages, loading: false, dirty: false,
                options: append ? mergePickerRows(prev.options, rows) : rows
            }));
        } catch {
            if (signal.aborted) return;
            setPicker(prev => ({ ...prev, loading: false, error: true }));
            toast.error('Failed to load ' + kind + '. Try searching again.');
        }
    }, [kind, picker.search, picker.category, productAdmin, setAvailable]);
    const changeSearch = value => {
        if (!value) return load({ search: '' });
        request.current?.abort();
        setPicker(prev => ({ ...prev, search: value, loading: false, dirty: true, error: false }));
    };
    return { picker, load, reset, changeSearch };
}
