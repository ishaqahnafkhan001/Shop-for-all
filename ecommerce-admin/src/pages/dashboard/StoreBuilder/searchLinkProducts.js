import API from '../../../api/api.js';

export async function searchLinkCollections({ page, query, signal }) {
    const { data } = await API.get('/store-builder/admin/collections', {
        signal, params: { page, search: query }
    });
    return data;
}

export async function searchLinkProducts({ page, query, signal, limit = 12, category }) {
    const { data } = await API.get('/admin/products', { signal, params: {
        page, limit, status: 'Published', storefrontPreview: 'true', ...(query && { search: query }),
        ...(category && category !== 'All' && { category })
    } });
    const cards = new Map((data.previewProducts || []).map(product => [String(product._id), product]));
    const products = (data.data || []).map(product => ({
        ...product,
        previewCard: cards.get(String(product._id)) || null
    }));
    return { products, pages: data.pagination?.pages || 1 };
}
