import API from '../../../api/api.js';

export async function loadAutomaticProducts(type, collectionId, signal) {
    const { data } = await API.get('/store-builder/admin/section-products', { params: { type, collectionId }, signal });
    return data.products;
}
