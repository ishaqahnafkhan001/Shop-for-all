import { useAuth } from '../../context/AuthContext.jsx';
import { hasStaffPermission } from '../../utils/staffPermissions.js';
import { useEffect, useMemo, useState } from 'react';
import { Check, CheckSquare2, Edit3, Image as ImageIcon, Images, Layers, Loader2, Package, RefreshCcw, Search, SlidersHorizontal, Sparkles, Trash2, Upload, Wand2, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import API from '../../api/api';
import Modal from '../../components/ui/Modal.jsx';
import PageRefreshButton from '../../components/ui/PageRefreshButton.jsx';
import { useAiOperation } from '../../hooks/useAiOperation.js';
import { useAiUndo } from '../../hooks/useAiUndo.js';
import AiOperationStatus, { AiFieldComparison } from '../../components/ai/AiOperationStatus.jsx';
import CatalogTransfer from '../../components/catalog/CatalogTransfer.jsx';
import CatalogProductRow from '../../components/catalog/CatalogProductRow.jsx';
import { ChangeReview, CostWarnings, ThresholdScope } from '../../components/catalog/CatalogReview.jsx';
import { catalogSessionKey, readCatalogSession, writeCatalogSession } from '../../utils/catalogWorkspace.js';

const emptyCollectionForm = {
    title: '',
    slug: '',
    description: '',
    image: '',
    isActive: true,
    seo: {
        title: '',
        description: ''
    }
};

const emptyBulkForm = {
    category: '',
    status: '',
    visibility: '',
    tags: '',
    tagsMode: 'add',
    discount: '',
    sellingPricePercent: '',
    buyingPricePercent: '',
    lowStockThreshold: ''
};

const dedupeCategories = (items = []) => {
    const categoriesByIdentity = new Map();
    items.forEach(category => {
        const identity = String(category?.name || '')
            .normalize('NFKC')
            .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();
        if (!identity) return;

        const current = categoriesByIdentity.get(identity);
        if (!current || (!current.image && category.image)) categoriesByIdentity.set(identity, category);
    });
    return [...categoriesByIdentity.values()];
};

const CatalogTools = () => {
    const { user } = useAuth();
    const sessionKey = catalogSessionKey(user);
    return <CatalogWorkspace key={sessionKey} sessionKey={sessionKey} user={user} />;
};

const CatalogWorkspace = ({ sessionKey, user }) => {
    const canEditProduct = hasStaffPermission(user, 'products');
    const canAdjustStock = hasStaffPermission(user, 'inventoryManage');
    const [session] = useState(() => readCatalogSession(sessionKey));
    const [bulkThresholdScope, setBulkThresholdScope] = useState('all');
    const [products, setProducts] = useState([]);
    const [productStats, setProductStats] = useState({ total: 0, published: 0, lowStockProducts: 0, lowStockVariants: 0 });
    const [productTotal, setProductTotal] = useState(0);
    const [productNames, setProductNames] = useState({});
    const [bulkPreview, setBulkPreview] = useState(null);
    const [activity, setActivity] = useState([]);
    const [activityError, setActivityError] = useState('');
    const [collections, setCollections] = useState([]);
    const [categories, setCategories] = useState([]);
    const [selected, setSelected] = useState([]);
    const [collectionMembers, setCollectionMembers] = useState([]);
    const [collectionBaseline, setCollectionBaseline] = useState(JSON.stringify({ form: emptyCollectionForm, members: [] }));
    const [activeView, setActiveView] = useState('products');
    const [sortOrder, setSortOrder] = useState(session.sortOrder);
    const [page, setPage] = useState(session.page);
    const [refresh, setRefresh] = useState(0);
    const [optionsError, setOptionsError] = useState('');
    const [fallbackCategories, setFallbackCategories] = useState([]);
    const [lastResponse, setLastResponse] = useState(null);
    const [categorySearch, setCategorySearch] = useState('');
    const [showFilters, setShowFilters] = useState(false);
    const [savedViews, setSavedViews] = useState(session.savedViews);
    const [searchQuery, setSearchQuery] = useState(session.searchQuery);
    const [categoryFilter, setCategoryFilter] = useState(session.categoryFilter);
    const [statusFilter, setStatusFilter] = useState(session.statusFilter);
    const [stockFilter, setStockFilter] = useState(session.stockFilter);
    const [visibilityFilter, setVisibilityFilter] = useState(session.visibilityFilter);
    const [bulk, setBulk] = useState(emptyBulkForm);
    const [bulkSaving, setBulkSaving] = useState(false);
    const [collectionForm, setCollectionForm] = useState(emptyCollectionForm);
    const [editingCollectionId, setEditingCollectionId] = useState('');
    const [collectionImageFile, setCollectionImageFile] = useState(null);
    const [collectionImagePreview, setCollectionImagePreview] = useState('');
    const [removeCollectionImage, setRemoveCollectionImage] = useState(false);
    const [collectionSaving, setCollectionSaving] = useState(false);
    const [categorySavingId, setCategorySavingId] = useState('');
    const [categoryPhotoPicker, setCategoryPhotoPicker] = useState({
        category: null,
        images: [],
        loading: false,
        error: ''
    });
    const [categorySeoEditor, setCategorySeoEditor] = useState({
        category: null,
        name: '',
        title: '',
        description: '',
        saving: false
    });
    const [collectionAi, setCollectionAi] = useState({
        loading: false,
        error: '',
        suggestion: null
    });

    const collectionDirty = JSON.stringify({ form: collectionForm, members: collectionMembers }) !== collectionBaseline || Boolean(collectionImageFile) || removeCollectionImage;
    useEffect(() => {
        if (!collectionDirty) return;
        const warn = event => { event.preventDefault(); event.returnValue = ''; };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [collectionDirty]);

    const operationInput = { form: collectionForm, products: [...collectionMembers].sort() };
    const operation = useAiOperation({ feature: 'catalog.collection', entity: editingCollectionId || 'new-collection', input: operationInput });
    const undo = useAiUndo(editingCollectionId, collectionForm, setCollectionForm);
    const selectedCount = selected.length;
    const hasBulkChanges = bulk.tagsMode === 'clear' || Object.entries(bulk)
        .some(([field, value]) => field !== 'tagsMode' && String(value).trim() !== '');

    const visibleProductIds = products.map(product => String(product._id));
    const visibleSelectedCount = visibleProductIds.filter(id => selected.includes(id)).length;
    const allVisibleSelected = visibleProductIds.length > 0 && visibleSelectedCount === visibleProductIds.length;
    const filterCount = [categoryFilter, statusFilter, stockFilter, visibilityFilter].filter(Boolean).length;
    const hasProductFilters = Boolean(searchQuery || filterCount);
    const categoryOptions = optionsError.includes('category covers') && fallbackCategories.length ? fallbackCategories : categories;
    const matchingCategories = categoryOptions.filter(category => category.name.toLowerCase().includes(categorySearch.trim().toLowerCase()));
    const currentView = useMemo(() => ({
        searchQuery, categoryFilter, statusFilter, stockFilter, visibilityFilter, sortOrder
    }), [searchQuery, categoryFilter, statusFilter, stockFilter, visibilityFilter, sortOrder]);

    useEffect(() => {
        writeCatalogSession(sessionKey, { ...currentView, page, savedViews });
    }, [sessionKey, currentView, page, savedViews]);

    const saveView = () => {
        const name = window.prompt('Name this filter view')?.trim();
        if (!name) return;
        const views = [...savedViews.filter(view => view.name !== name), { name, ...currentView }];
        setSavedViews(views);
        if (!writeCatalogSession(sessionKey, { ...currentView, page, savedViews: views })) {
            toast.error('Session storage is unavailable. This view will last until you leave the page.');
        }
    };

    const filters = useMemo(() => ({
        search: searchQuery, category: categoryFilter,
        status: statusFilter ? statusFilter[0].toUpperCase() + statusFilter.slice(1) : '',
        stock: stockFilter, visibility: visibilityFilter
    }), [searchQuery, categoryFilter, statusFilter, stockFilter, visibilityFilter]);

    // Tie selection to the exact response. Old rows become read-only even during the search debounce.
    const request = useMemo(() => ({ params: { ...filters, page, sort: sortOrder }, refresh }), [filters, page, sortOrder, refresh]);
    const loading = lastResponse?.request !== request;
    const failed = !loading && lastResponse.failed;
    const resultsReady = !loading && !failed;
    const loadData = () => setRefresh(value => value + 1);

    useEffect(() => {
        let disposed = false;
        const timer = setTimeout(async () => {
            try {
                const { data: productsPayload } = await API.get('/admin/catalog/products', { params: request.params });
                if (disposed) return;
                const rows = productsPayload.data || [];
                setProducts(rows);
                setProductTotal(productsPayload.pagination?.total || 0);
                setPage(current => Math.min(current, Math.max(1, productsPayload.pagination?.totalPages || 1)));
                setProductStats(productsPayload.summary || { total: 0, published: 0, lowStockProducts: 0, lowStockVariants: 0 });
                setProductNames(previous => ({ ...previous, ...Object.fromEntries(rows.map(product => [String(product._id), product.title])) }));
                const fallback = productsPayload.categoryDetails || (productsPayload.categories || []).map(name => ({ name, slug: name, image: '', productCount: 0 }));
                setFallbackCategories(dedupeCategories(fallback));
                setLastResponse({ request, failed: false });
            } catch {
                if (!disposed) setLastResponse({ request, failed: true });
            }
        }, 250);
        return () => { disposed = true; clearTimeout(timer); };
    }, [request]);

    // Collections and category covers are independent of product filters.
    useEffect(() => {
        let disposed = false;
        Promise.allSettled([
            API.get('/admin/collections'),
            API.get('/admin/categories')
        ]).then(([collectionResult, categoryResult]) => {
            if (disposed) return;
            const failures = [];
            if (collectionResult.status === 'fulfilled') setCollections(collectionResult.value.data.data || []);
            else failures.push('collections');
            if (categoryResult.status === 'fulfilled') setCategories(dedupeCategories(categoryResult.value.data.data || []));
            else failures.push('category covers');
            setOptionsError(failures.join(' and '));
        });
        return () => { disposed = true; };
    }, [refresh]);

    const toggleProduct = (id) => {
        if (!resultsReady || bulkSaving) return;
        const normalizedId = String(id);
        setSelected(prev => (
            prev.includes(normalizedId) ? prev.filter(item => item !== normalizedId) : [...prev, normalizedId]
        ));
    };
    const toggleAllVisible = () => {
        if (!resultsReady || bulkSaving) return;
        setSelected(prev => {
            if (allVisibleSelected) {
                return prev.filter(id => !visibleProductIds.includes(String(id)));
            }

            return [...new Set([...prev.map(String), ...visibleProductIds])];
        });
    };

    const clearSelection = () => setSelected([]);

    const resetProductFilters = () => {
        setPage(1);
        setSearchQuery('');
        setCategoryFilter('');
        setStatusFilter('');
        setStockFilter('');
        setVisibilityFilter('');
    };

    const applyBulkUpdate = async () => {
        if (!resultsReady || bulkSaving || selectedCount > 500) return;
        if (selectedCount === 0) {
            toast.error('Select at least one product before applying a bulk update.');
            return;
        }

        const updates = {};
        const changedFields = [];
        if (bulk.category.trim()) {
            updates.category = bulk.category.trim();
            changedFields.push(`Category: ${updates.category}`);
        }
        if (bulk.status) updates.status = bulk.status;
        if (bulk.status) changedFields.push(`Status: ${bulk.status}`);
        if (bulk.visibility) {
            updates.isActive = bulk.visibility === 'show';
            changedFields.push(`Storefront visibility: ${bulk.visibility}`);
        }

        if (bulk.tagsMode === 'clear') {
            updates.tags = [];
            updates.tagsMode = 'clear';
            changedFields.push('Remove all tags');
        } else if (bulk.tags.trim()) {
            const tags = [...new Set(bulk.tags.split(/[,\n]/).map(tag => tag.trim().toLowerCase()).filter(Boolean))];
            if (tags.length > 30 || tags.some(tag => tag.length > 60)) {
                toast.error('Use up to 30 tags, with 60 characters or fewer per tag.');
                return;
            }
            updates.tags = tags;
            updates.tagsMode = bulk.tagsMode;
            changedFields.push(`${bulk.tagsMode} ${tags.length} tag${tags.length === 1 ? '' : 's'}`);
        }

        if (bulk.lowStockThreshold !== '') {
            const threshold = Number(bulk.lowStockThreshold);
            if (!Number.isInteger(threshold) || threshold < 0) {
                toast.error('Low-stock alert level must be a whole number of 0 or more.');
                return;
            }
            updates.lowStockThreshold = threshold;
            updates.thresholdScope = bulkThresholdScope;
            changedFields.push(`Low-stock alert level: ${threshold}`);
        }

        if (bulk.discount !== '') {
            const discount = Number(bulk.discount);
            if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
                toast.error('Discount must be between 0 and 100%.');
                return;
            }
            updates.pricing = { discount };
            changedFields.push(`Discount: ${discount}%`);
        }

        for (const [field, label] of [
            ['sellingPricePercent', 'Selling price'],
            ['buyingPricePercent', 'Buying cost']
        ]) {
            if (bulk[field] === '') continue;
            const percent = Number(bulk[field]);
            if (!Number.isFinite(percent) || percent < -90 || percent > 500) {
                toast.error(`${label} adjustment must be between -90% and +500%.`);
                return;
            }
            updates[field] = percent;
            changedFields.push(`${label}: ${percent >= 0 ? '+' : ''}${percent}%`);
        }

        if (Object.keys(updates).length === 0) {
            toast.error('Choose at least one change before applying a bulk update.');
            return;
        }

        setBulkSaving(true);
        try {
            const { data } = await API.patch('/admin/products/bulk', { productIds: selected, updates, dryRun: true });
            if (data.preview.length !== selected.length) {
                toast.error('Some products are unavailable. Clear the selection and choose products again.');
                loadData();
                return;
            }
            setBulkPreview({
                rows: data.preview, count: data.count, updates, request, changes: changedFields,
                reviewPrices: Boolean(updates.pricing || updates.sellingPricePercent !== undefined || updates.buyingPricePercent !== undefined)
            });
        } catch (err) { toast.error(err.response?.data?.error || 'Could not preview changes'); }
        finally { setBulkSaving(false); }
    };

    const commitBulk = async () => {
        if (!bulkPreview?.count || bulkSaving || !resultsReady || request !== bulkPreview.request) return;
        setBulkSaving(true);
        try {
            const response = await API.patch('/admin/products/bulk', { productIds: bulkPreview.rows.map(row => row.id), updates: bulkPreview.updates, expectedVersions: Object.fromEntries(bulkPreview.rows.map(row => [row.id, row.version])) });
            toast.success(`${response.data.count} product${response.data.count === 1 ? '' : 's'} updated.`);
            setSelected([]); setBulk(emptyBulkForm); setBulkPreview(null);
            await loadData();
        } catch (err) { toast.error(err.response?.data?.error || 'Bulk update failed'); }
        finally { setBulkSaving(false); }
    };

    const loadActivity = async () => {
        try { const { data } = await API.get('/admin/catalog/activity'); setActivity(data.data); setActivityError(''); }
        catch { setActivityError('Could not load history. Please retry.'); }
    };
    const undoOperation = async (id) => {
        if (!window.confirm('Restore the values before this bulk operation? This is allowed only if every affected product is unchanged since then.')) return;
        try { await API.post(`/admin/catalog/activity/${id}/undo`); await loadActivity(); await loadData(); toast.success('Bulk operation undone.'); }
        catch (err) { toast.error(err.response?.data?.error || 'Could not undo operation'); }
    };

    const releaseCollectionPreview = () => {
        if (collectionImagePreview.startsWith('blob:')) URL.revokeObjectURL(collectionImagePreview);
    };

    const resetCollectionEditor = (force = false) => {
        if (!force && collectionDirty && !window.confirm('Discard unsaved collection changes?')) return;
        setCollectionBaseline(JSON.stringify({ form: emptyCollectionForm, members: [] }));
        undo.clear();
        operation.reset();
        releaseCollectionPreview();
        setCollectionForm(emptyCollectionForm);
        setEditingCollectionId('');
        setCollectionImageFile(null);
        setCollectionImagePreview('');
        setRemoveCollectionImage(false);
        setCollectionAi({ loading: false, error: '', suggestion: null });
        setCollectionMembers([]);
    };

    const handleCollectionImageChange = (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
            toast.error('Choose a JPEG, PNG, or WebP image up to 5 MB.');
            return;
        }
        releaseCollectionPreview();
        setCollectionImageFile(file);
        setCollectionImagePreview(URL.createObjectURL(file));
        setRemoveCollectionImage(false);
    };

    const beginCollectionEdit = (collection) => {
        if (collectionDirty && !window.confirm('Discard unsaved collection changes and edit this collection?')) return;
        undo.clear();
        operation.reset();
        releaseCollectionPreview();
        setEditingCollectionId(collection._id);
        const nextForm = {
            title: collection.title || '',
            slug: collection.slug || '',
            description: collection.description || '',
            image: collection.image || '',
            isActive: collection.isActive !== false,
            seo: {
                title: collection.seo?.title || '',
                description: collection.seo?.description || ''
            }
        };
        setCollectionForm(nextForm);
        setProductNames(previous => ({ ...previous, ...(collection.memberNames || {}) }));
        setCollectionBaseline(JSON.stringify({ form: nextForm, members: (collection.productIds || []).map(item => String(item?._id || item)) }));
        setCollectionImageFile(null);
        setCollectionImagePreview(collection.image || '');
        setRemoveCollectionImage(false);
        setCollectionMembers((collection.productIds || []).map(item => String(item?._id || item)));
        setActiveView('collections');
        setCollectionAi({ loading: false, error: '', suggestion: null });
        window.requestAnimationFrame(() => document.getElementById('collection-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    };

    const saveCollection = async (event) => {
        event.preventDefault();
        if (collectionSaving) return;
        setCollectionSaving(true);
        try {
            const payload = new FormData();
            payload.append('title', collectionForm.title);
            payload.append('slug', collectionForm.slug);
            payload.append('description', collectionForm.description);
            payload.append('isActive', String(collectionForm.isActive !== false));
            payload.append('seo', JSON.stringify(collectionForm.seo || {}));
            payload.append('productIds', JSON.stringify(collectionMembers));
            if (collectionImageFile) payload.append('image', collectionImageFile);
            if (removeCollectionImage) payload.append('removeImage', 'true');

            if (editingCollectionId) {
                await API.patch(`/admin/collections/${editingCollectionId}`, payload);
                toast.success('Collection updated.');
            } else {
                await API.post('/admin/collections', payload);
                toast.success('Collection created.');
            }
            resetCollectionEditor(true);
            await loadData();
        } catch (err) {
            toast.error(err.response?.data?.error || `Failed to ${editingCollectionId ? 'update' : 'create'} collection`);
        } finally {
            setCollectionSaving(false);
        }
    };

    const deleteCollection = async (collection) => {
        if (!window.confirm(`Delete "${collection.title}"? Products will not be deleted.`)) return;
        try {
            await API.delete(`/admin/collections/${collection._id}`);
            if (editingCollectionId === collection._id) resetCollectionEditor(true);
            setCollections(prev => prev.filter(item => item._id !== collection._id));
            toast.success('Collection deleted.');
        } catch (err) {
            toast.error(err.response?.data?.error || 'Failed to delete collection');
        }
    };

    const saveCategoryCover = async (category, file) => {
        if (!file) return;
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
            toast.error('Choose a JPEG, PNG, or WebP image up to 5 MB.');
            return;
        }
        const key = String(category._id || category.name);
        setCategorySavingId(key);
        try {
            const payload = new FormData();
            payload.append('categoryName', category.name);
            payload.append('altText', `${category.name} category`);
            payload.append('coverImage', file);
            const { data } = await API.post('/admin/categories/cover', payload);
            setCategories(prev => prev.map(item => (
                item.name === category.name ? { ...item, ...(data.data || {}) } : item
            )));
            toast.success(`${category.name} cover updated.`);
        } catch (err) {
            toast.error(err.response?.data?.error || 'Failed to update category cover');
        } finally {
            setCategorySavingId('');
        }
    };

    const removeCategoryCover = async (category) => {
        if (!category._id || !category.image || !window.confirm(`Remove the cover from "${category.name}"?`)) return;
        const key = String(category._id);
        setCategorySavingId(key);
        try {
            const { data } = await API.delete(`/admin/categories/${category._id}/cover`);
            setCategories(prev => prev.map(item => (
                item._id === category._id ? { ...item, ...(data.data || {}), image: '' } : item
            )));
            toast.success('Category cover removed.');
        } catch (err) {
            toast.error(err.response?.data?.error || 'Failed to remove category cover');
        } finally {
            setCategorySavingId('');
        }
    };

    const openCategoryPhotoPicker = async (category) => {
        setCategoryPhotoPicker({ category, images: [], loading: true, error: '' });
        try {
            const { data } = await API.get('/admin/categories/images', {
                params: { category: category.name }
            });
            setCategoryPhotoPicker({
                category,
                images: data.data || [],
                loading: false,
                error: ''
            });
        } catch (err) {
            setCategoryPhotoPicker({
                category,
                images: [],
                loading: false,
                error: err.response?.data?.error || 'Product photos could not be loaded.'
            });
        }
    };

    const selectCategoryProductPhoto = async (image) => {
        const category = categoryPhotoPicker.category;
        if (!category || !image?.url || !image?.productId) return;
        const key = String(category._id || category.name);
        setCategorySavingId(key);
        try {
            const { data } = await API.post('/admin/categories/cover', {
                categoryName: category.name,
                sourceProductId: image.productId,
                imageUrl: image.url,
                altText: image.altText || `${category.name} category`
            });
            setCategories(prev => prev.map(item => (
                item.name === category.name ? { ...item, ...(data.data || {}) } : item
            )));
            setCategoryPhotoPicker({ category: null, images: [], loading: false, error: '' });
            toast.success(`${category.name} cover updated from a product photo.`);
        } catch (err) {
            toast.error(err.response?.data?.error || 'Failed to use product photo');
        } finally {
            setCategorySavingId('');
        }
    };

    const openCategorySeoEditor = (category) => {
        setCategorySeoEditor({
            category,
            name: category.name || '',
            altText: category.coverImage?.altText || '',
            title: category.seo?.title || '',
            description: category.seo?.description || '',
            saving: false
        });
    };

    const saveCategorySeo = async (event) => {
        event.preventDefault();
        const category = categorySeoEditor.category;
        if (!category || categorySeoEditor.saving) return;
        setCategorySeoEditor(prev => ({ ...prev, saving: true }));
        try {
            const { data } = await API.put('/admin/categories/metadata', {
                categoryName: category.name,
                name: categorySeoEditor.name,
                altText: categorySeoEditor.altText || '',
                seo: {
                    title: categorySeoEditor.title,
                    description: categorySeoEditor.description
                }
            });
            setCategories(prev => prev.map(item => (
                item.name === category.name ? { ...item, ...(data.data || {}) } : item
            )));
            setCategorySeoEditor({ category: null, name: '', title: '', description: '', saving: false });
            setCategoryFilter(current => current === category.name ? (data.data?.name || categorySeoEditor.name) : current);
            setPage(1);
            await loadData();
            toast.success('Category details updated.');
        } catch (err) {
            setCategorySeoEditor(prev => ({ ...prev, saving: false }));
            toast.error(err.response?.data?.error || 'Failed to update category search details');
        }
    };

    const updateCollectionSeo = (field, value) => {
        setCollectionForm(prev => ({
            ...prev,
            seo: {
                ...(prev.seo || {}),
                [field]: value
            }
        }));
    };

    const receiveCollection = response => {
        if (!response) return;
        const { data } = response;
        setCollectionAi({ loading: false, error: '', suggestion: data.data || null, meta: data.meta || null });
        toast.success(data.fallback ? 'Basic collection suggestion generated.' : 'AI collection suggestion ready.');
    };
    const generateCollectionAi = async () => {
        if (!collectionForm.title.trim() && collectionMembers.length === 0) { toast.error('Add a collection title or select products before using AI.'); return; }
        setCollectionAi({ loading: true, error: '', suggestion: null });
        const body = { title: collectionForm.title, description: collectionForm.description, seo: collectionForm.seo, productIds: collectionMembers, entityId: editingCollectionId || 'new-collection' };
        receiveCollection(await operation.run(options => API.post('/admin/collections/ai/suggest', body, options)));
        setCollectionAi(previous => ({ ...previous, loading: false }));
    };

    const applyCollectionAi = (fields = []) => {
        const suggestion = collectionAi.suggestion;
        if (!suggestion || !operation.canApply()) { toast.error('Inputs changed. Generate again before applying.'); return; }
        const shouldApply = (field) => fields.includes(field) || fields.includes('all');

        const prev = collectionForm;
        const next = {
            ...prev,
            ...(shouldApply('name') ? { title: suggestion.name || prev.title } : {}),
            ...(shouldApply('description') ? { description: suggestion.description || prev.description } : {}),
            ...(shouldApply('slug') ? { slug: suggestion.slug || prev.slug } : {}),
            seo: {
                ...(prev.seo || {}),
                ...(shouldApply('seo') || shouldApply('seoTitle') ? { title: suggestion.seoTitle || prev.seo?.title || '' } : {}),
                ...(shouldApply('seo') || shouldApply('seoDescription') ? { description: suggestion.seoDescription || prev.seo?.description || '' } : {})
            }
        };
        undo.record(collectionForm, next);
        operation.rebase({ ...operationInput, form: next });
        setCollectionForm(next);
        toast.success('Suggestion applied. Review before saving.');
    };

    const showEditor = () => {
        setActiveView('collections');
        requestAnimationFrame(() => document.getElementById('collection-editor')?.scrollIntoView({ block: 'start' }));
    };

    const addSelectedMembers = () => {
        if (!resultsReady || collectionSaving) return;
        setCollectionMembers(members => [...new Set([...members, ...selected])]);
        showEditor();
    };
    const newMembers = selected.filter(id => !collectionMembers.includes(id));
    const selectionAction = editingCollectionId || collectionDirty
        ? newMembers.length ? `Add ${newMembers.length} to collection (${collectionMembers.length} members)` : 'Open collection editor'
        : `Create collection with ${selectedCount} selected product${selectedCount === 1 ? '' : 's'}`;
    const sections = [
        ['products', 'Products & bulk edit'], ['collections', 'Collections'],
        ['categories', 'Categories'], ['transfer', 'Import / Export'], ['activity', 'Activity']
    ];

    return (
        <div className="mx-auto max-w-[1500px] space-y-3 px-2 pb-8 pt-3 sm:space-y-4 sm:px-5 lg:px-8 lg:pt-6">
            <header className="flex items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Catalog</h1>
                    <div className="mt-1 hidden flex-wrap gap-x-4 text-sm text-slate-600 sm:flex">
                        <span>{productStats.total} products</span>
                        <span>{productStats.published} published</span>
                        <span>{productStats.lowStockVariants} low-stock variants across {productStats.lowStockProducts} products</span>
                        <span>{collections.length} collections</span>
                    </div>
                </div>
                <PageRefreshButton
                    onClick={() => { loadData(); if (activeView === 'activity') loadActivity(); }}
                    loading={loading}
                    label="Refresh catalog tools"
                />
            </header>
            <nav aria-label="Catalog sections" className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
                {sections.map(([id, label]) => <button key={id}
                    onClick={() => { setActiveView(id); if (id === 'activity') loadActivity(); }}
                    aria-current={activeView === id ? 'page' : undefined}
                    className={`min-h-10 grow rounded-lg px-2 text-xs font-bold sm:px-3 sm:text-sm ${activeView === id ? 'bg-slate-950 text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
                    {label}
                </button>)}
            </nav>
            {(failed || optionsError) && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                {failed && <p>Could not load products. {products.length > 0 && 'Showing previous results. '}Selection and bulk changes are paused.</p>}
                {optionsError && <p>Could not load {optionsError}.</p>}
                <button disabled={loading} onClick={loadData} className="min-h-10 font-bold underline">Retry</button>
            </div>}
            {activeView === 'activity' && <section className="rounded-2xl border bg-white p-6"><h2 className="text-xl font-bold">Bulk edit history</h2><p className="mt-2 text-sm text-slate-500">Last 50 operations. Undo is available only while every affected product remains unchanged.</p>{activityError && <p role="alert">{activityError} <button onClick={loadActivity}>Retry</button></p>}{!activity.length && !activityError && <p className="py-8 text-slate-500">No bulk edits recorded yet.</p>}{activity.map(item => <div key={item._id} className="flex flex-wrap items-center justify-between gap-3 border-b py-4"><div><p className="font-bold">{item.count} products updated</p><p className="text-xs text-slate-500">{new Date(item.createdAt).toLocaleString()} · {item.actor}</p><p className="text-sm text-slate-600">{Object.keys(item.updates || {}).join(', ')}</p></div><button disabled={Boolean(item.undoneAt)} onClick={() => undoOperation(item._id)} className="rounded-lg border px-4 py-2 disabled:opacity-40">{item.undoneAt ? 'Undone' : 'Undo'}</button></div>)}</section>}
            <div hidden={activeView !== 'transfer'}>
                <CatalogTransfer selected={selected} filters={filters} resultsReady={resultsReady} refresh={loadData} />
            </div>

            <div className={`${['products', 'collections'].includes(activeView) ? 'grid' : 'hidden'} grid-cols-1 gap-4 ${activeView === 'products' ? 'xl:grid-cols-[minmax(0,1fr)_380px]' : ''}`}>
                <section id="products" hidden={activeView !== 'products'} className="min-w-0 scroll-mt-24 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    <div className="border-b border-slate-100 p-3 sm:p-4">
                        <div className="flex items-center justify-between gap-2">
                            <h2 className="text-base font-bold text-slate-950">Products</h2>
                            <div role="status" className="text-xs font-semibold text-slate-600">
                                {loading ? 'Loading products…' : failed ? 'Results unavailable' : `Showing ${products.length} of ${productTotal} matching`}
                            </div>
                        </div>
                        <div className="mt-2 flex items-center gap-2">
                            <label className="relative min-w-0 flex-1">
                                <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                    value={searchQuery}
                                    onChange={event => { setPage(1); setSearchQuery(event.target.value); }}
                                    className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-10 text-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:ring-4 focus:ring-indigo-50"
                                    aria-label="Search products" placeholder="Search title, SKU or tags..."
                                />
                                {searchQuery && (
                                    <button
                                        type="button"
                                        onClick={() => { setPage(1); setSearchQuery(''); }}
                                        aria-label="Clear product search"
                                        className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                    >
                                        <X size={15} />
                                    </button>
                                )}
                            </label>
                            <button type="button" onClick={() => setShowFilters(open => !open)} aria-controls="catalog-filters" aria-expanded={showFilters}
                                className="min-h-11 rounded-lg border px-3 text-xs font-bold sm:hidden">Filters{filterCount > 0 && ` (${filterCount})`}</button>
                        </div>
                        <div id="catalog-filters" className={`mt-2 gap-2 sm:grid sm:grid-cols-2 ${showFilters ? 'grid' : 'hidden'}`}>
                            <select
                                aria-label="Category" value={categoryFilter}
                                onChange={event => { setPage(1); setCategoryFilter(event.target.value); }}
                                className="min-h-11 min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                            >
                                <option value="">All categories</option>
                                {categoryFilter && !categoryOptions.some(item => item.name === categoryFilter) && <option value={categoryFilter}>{categoryFilter}</option>}
                                {categoryOptions.map(category => (
                                    <option key={category.name} value={category.name}>{category.name}</option>
                                ))}
                            </select>
                            <select
                                aria-label="Product status" value={statusFilter}
                                onChange={event => { setPage(1); setStatusFilter(event.target.value); }}
                                className="min-h-11 min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                            >
                                <option value="">Any status</option>
                                <option value="published">Published</option>
                                <option value="draft">Draft</option>
                                <option value="scheduled">Scheduled</option>
                                <option value="hidden">Published but hidden</option>
                                <option value="archived">Archived</option>
                            </select>
                            <select
                                aria-label="Stock level" value={stockFilter}
                                onChange={event => { setPage(1); setStockFilter(event.target.value); }}
                                className="min-h-11 min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                            >
                                <option value="">Any stock</option>
                                <option value="low">Low stock</option>
                                <option value="in">In stock</option>
                                <option value="out">Out of stock</option>
                            </select>
                            <select aria-label="Storefront visibility filter" value={visibilityFilter} onChange={event => { setPage(1); setVisibilityFilter(event.target.value); }} className="min-h-11 min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700"><option value="">Any storefront setting</option><option value="true">Enabled</option><option value="false">Disabled</option></select>
                            <div className="flex flex-wrap gap-2 sm:col-span-2">
                                <button type="button" onClick={saveView} className="min-h-10 rounded-lg border px-3 text-xs font-bold">Save view for this session</button>
                                {savedViews.map(view => <div key={view.name} className="flex max-w-full items-center rounded-lg bg-indigo-50 text-xs font-bold text-indigo-700">
                                    <button type="button" onClick={() => {
                                        setPage(1);
                                        setSearchQuery(view.searchQuery);
                                        setCategoryFilter(view.categoryFilter);
                                        setStatusFilter(view.statusFilter);
                                        setStockFilter(view.stockFilter);
                                        setVisibilityFilter(view.visibilityFilter);
                                        setSortOrder(view.sortOrder);
                                    }} className="min-h-10 min-w-0 px-3 [overflow-wrap:anywhere]">{view.name}</button>
                                    <button type="button" aria-label={`Remove view ${view.name}`} onClick={() => setSavedViews(items => items.filter(item => item !== view))} className="min-h-10 px-2"><X size={14} /></button>
                                </div>)}
                            </div>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    onClick={toggleAllVisible}
                                    disabled={!resultsReady || bulkSaving || products.length === 0}
                                    className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    <CheckSquare2 size={16} />
                                    {allVisibleSelected ? 'Unselect page' : 'Select page'}
                                </button>
                                {selectedCount > 0 && (
                                    <button
                                        type="button"
                                        disabled={bulkSaving} onClick={clearSelection}
                                        className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-bold text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                                    >
                                        <X size={15} />
                                        Clear selection
                                    </button>
                                )}
                                {hasProductFilters && (
                                    <button
                                        type="button"
                                        onClick={resetProductFilters}
                                        className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-bold text-indigo-600 transition hover:bg-indigo-50"
                                    >
                                        <RefreshCcw size={15} />
                                        Reset filters
                                    </button>
                                )}
                            </div>
                            <div className="rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700">
                                {selectedCount} selected
                            </div>
                        </div>
                        {selectedCount > 0 && <div className="mt-2 flex flex-wrap gap-2 rounded-xl bg-slate-950 p-2 text-xs font-bold text-white">
                            <button type="button" disabled={!resultsReady || bulkSaving}
                                onClick={() => document.getElementById('bulk-editor')?.scrollIntoView({ block: 'start' })}
                                className="min-h-10 rounded-lg border border-slate-500 px-3 disabled:opacity-50">Bulk edit</button>
                            <button type="button" disabled={!resultsReady || collectionSaving} onClick={addSelectedMembers}
                                className="min-h-10 min-w-0 flex-1 rounded-lg bg-white px-2 text-slate-950 disabled:opacity-50">{selectionAction}</button>
                            {selectedCount > visibleSelectedCount && resultsReady && <p className="w-full text-amber-200">{selectedCount - visibleSelectedCount} selected outside these results</p>}
                        </div>}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-2 text-xs sm:text-sm">
                        <label>Sort <select aria-label="Sort products" value={sortOrder} onChange={e => { setPage(1); setSortOrder(e.target.value); }} className="min-h-10 rounded-lg border p-2">
                            <option value="title">Title A–Z</option>
                            <option value="price">Price ↑</option>
                            <option value="stock">Available stock ↑</option>
                        </select></label>
                        {productTotal > 50 && <div className="flex items-center gap-2">
                            <button className="min-h-10 disabled:opacity-40" disabled={!resultsReady || page === 1} onClick={() => setPage(p => p - 1)}>Previous</button>
                            <span>Page {page} of {Math.max(1, Math.ceil(productTotal / 50))}</span>
                            <button className="min-h-10 disabled:opacity-40" disabled={!resultsReady || page * 50 >= productTotal} onClick={() => setPage(p => p + 1)}>Next</button>
                        </div>}
                    </div>
                    <div aria-busy={loading} className="max-h-[min(65vh,760px)] overflow-auto">
                        {loading && products.length === 0 ? (
                            <div className="grid gap-3 p-5">
                                {[1, 2, 3, 4, 5].map(item => (
                                    <div key={item} className="flex animate-pulse items-center gap-4 rounded-xl border border-slate-100 p-4">
                                        <div className="h-5 w-5 rounded bg-slate-200" />
                                        <div className="h-14 w-14 rounded-xl bg-slate-200" />
                                        <div className="flex-1 space-y-2">
                                            <div className="h-4 w-1/3 rounded bg-slate-200" />
                                            <div className="h-3 w-1/2 rounded bg-slate-100" />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : failed && products.length === 0 ? (
                            <h3 className="p-6 text-center font-bold text-slate-900">Products unavailable</h3>
                        ) : products.length === 0 && !hasProductFilters ? (
                            <div className="px-6 py-16 text-center">
                                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                                    <Package size={24} />
                                </div>
                                <h3 className="mt-4 font-bold text-slate-900">No products yet</h3>
                                <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-slate-500">
                                    Add products to your catalog before using bulk actions or creating product collections.
                                </p>
                            </div>
                        ) : products.length === 0 ? (
                            <div className="px-6 py-16 text-center">
                                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                                    <Search size={24} />
                                </div>
                                <h3 className="mt-4 font-bold text-slate-900">No matching products</h3>
                                <p className="mt-1 text-sm text-slate-500">Try another search or clear one of your filters.</p>
                                <button
                                    type="button"
                                    onClick={resetProductFilters}
                                    className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm font-bold text-white hover:bg-slate-800"
                                >
                                    Clear filters
                                </button>
                            </div>
                        ) : (
                            <div key={JSON.stringify(request)} className={`divide-y divide-slate-100 ${resultsReady ? '' : 'opacity-60'}`}>
                                {products.map(product => <CatalogProductRow
                                    key={product._id} product={product} selected={selected.includes(String(product._id))}
                                    disabled={!resultsReady || bulkSaving} onToggle={toggleProduct}
                                    canEdit={canEditProduct && resultsReady} canAdjust={canAdjustStock}
                                />)}
                            </div>
                        )}
                    </div>
                </section>

                <aside className={activeView === 'collections' ? 'grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]' : 'min-w-0 space-y-4 xl:self-start'}>
                    <section id="bulk-editor" hidden={activeView !== 'products'} className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <div className="flex items-center gap-2 font-bold text-slate-950">
                                    <SlidersHorizontal size={18} className="text-indigo-600" />
                                    Bulk edit
                                </div>
                                <p className="mt-1 text-xs leading-5 text-slate-500">Choose fields for up to 500 products. Review values before applying.</p>
                            </div>
                            <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${selectedCount ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-500'}`}>
                                {selectedCount}
                            </span>
                        </div>

                        {selectedCount === 0 && (
                            <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-xs leading-5 text-slate-500">
                                Select one or more products from the list to activate bulk changes.{' '}
                                <a href="#products" className="font-semibold text-indigo-700 underline underline-offset-2">Choose products</a>
                            </div>
                        )}
                        {resultsReady && selectedCount > visibleSelectedCount && (
                            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                                {selectedCount - visibleSelectedCount} selected product{selectedCount - visibleSelectedCount === 1 ? ' is' : 's are'} outside this page or hidden by your filters and will still be updated.
                            </p>
                        )}

                        {selectedCount > 500 && <p role="alert" className="mt-2 text-sm text-rose-700">Select up to 500 products per bulk edit.</p>}
                        {failed && <p className="mt-2 text-sm text-rose-700">Retry the product search before making changes.</p>}
                        <fieldset disabled={!resultsReady || bulkSaving} className="mt-4 min-w-0 space-y-3">
                            <label className="block">
                                <span className="mb-1.5 block text-xs font-bold text-slate-600">Move to category</span>
                                <input
                                    value={bulk.category}
                                    onChange={e => setBulk(prev => ({ ...prev, category: e.target.value }))}
                                    list="catalog-bulk-categories"
                                    className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                                    placeholder="Leave unchanged"
                                />
                                <datalist id="catalog-bulk-categories">
                                    {categoryOptions.map(category => <option key={category.name} value={category.name} />)}
                                </datalist>
                            </label>
                            <label className="block">
                                <span className="mb-1.5 block text-xs font-bold text-slate-600">Status</span>
                                <select
                                    value={bulk.status}
                                    onChange={e => setBulk(prev => ({ ...prev, status: e.target.value }))}
                                    className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                                >
                                    <option value="">Keep current status</option>
                                    <option>Draft</option>
                                    <option>Published</option>
                                    <option>Archived</option>
                                </select>
                            </label>
                            <label className="block">
                                <span className="mb-1.5 block text-xs font-bold text-slate-600">Storefront visibility</span>
                                <select
                                    value={bulk.visibility}
                                    onChange={e => setBulk(prev => ({ ...prev, visibility: e.target.value }))}
                                    className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                                >
                                    <option value="">Keep current visibility</option>
                                    <option value="show">Enabled</option>
                                    <option value="hide">Hidden</option>
                                </select>
                                <span className="mt-1 block text-xs text-slate-500">Products also need Published status and must have reached any scheduled publication time.</span>
                            </label>
                            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                                <p className="text-xs font-bold text-slate-700">Product tags</p>
                                <div className="mt-2 grid gap-2 sm:grid-cols-[110px_minmax(0,1fr)] xl:grid-cols-1 2xl:grid-cols-[110px_minmax(0,1fr)]">
                                    <select
                                        value={bulk.tagsMode}
                                        onChange={e => setBulk(prev => ({ ...prev, tagsMode: e.target.value }))}
                                        aria-label="Tag action"
                                        className="min-h-11 rounded-xl border border-slate-200 bg-white px-2 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                                    >
                                        <option value="add">Add</option>
                                        <option value="remove">Remove</option>
                                        <option value="replace">Replace</option>
                                        <option value="clear">Clear all</option>
                                    </select>
                                    <input
                                        value={bulk.tags}
                                        onChange={e => setBulk(prev => ({ ...prev, tags: e.target.value }))}
                                        disabled={bulk.tagsMode === 'clear'}
                                        aria-label="Tags separated by commas"
                                        placeholder={bulk.tagsMode === 'clear' ? 'All tags will be removed' : 'summer, featured'}
                                        className="min-h-11 min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50 disabled:bg-slate-100"
                                    />
                                </div>
                                <p className="mt-1.5 text-xs text-slate-500">Separate tags with commas. Add or remove preserves other tags.</p>
                            </div>
                            <div className="rounded-xl border border-slate-200 p-3">
                                <p className="text-xs font-bold text-slate-700">Pricing</p>
                                <p className="mt-1 text-xs text-slate-500">Percent changes preserve relative prices across selected products and their variant prices.</p>
                                <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                                    <label className="block">
                                        <span className="mb-1.5 block text-xs font-bold text-slate-600">Selling price change %</span>
                                        <input
                                            type="number"
                                            min="-90"
                                            max="500"
                                            step="0.01"
                                            value={bulk.sellingPricePercent}
                                            onChange={e => setBulk(prev => ({ ...prev, sellingPricePercent: e.target.value }))}
                                            className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                                            placeholder="e.g. 10 or -5"
                                        />
                                    </label>
                                    <label className="block">
                                        <span className="mb-1.5 block text-xs font-bold text-slate-600">Buying cost change %</span>
                                        <input
                                            type="number"
                                            min="-90"
                                            max="500"
                                            step="0.01"
                                            value={bulk.buyingPricePercent}
                                            onChange={e => setBulk(prev => ({ ...prev, buyingPricePercent: e.target.value }))}
                                            className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                                            placeholder="e.g. 8 or -3"
                                        />
                                    </label>
                                </div>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <label className="block">
                                    <span className="mb-1.5 block text-xs font-bold text-slate-600">Discount %</span>
                                    <input
                                        type="number"
                                        min="0"
                                        max="100"
                                        step="0.01"
                                        value={bulk.discount}
                                        onChange={e => setBulk(prev => ({ ...prev, discount: e.target.value }))}
                                        className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                                        placeholder="—"
                                    />
                                </label>
                                <label className="block">
                                    <span className="mb-1.5 block text-xs font-bold text-slate-600">Variant alert level</span>
                                    <input
                                        type="number"
                                        min="0"
                                        step="1"
                                        value={bulk.lowStockThreshold}
                                        onChange={e => setBulk(prev => ({ ...prev, lowStockThreshold: e.target.value }))}
                                        className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                                        placeholder="—"
                                    />
                                </label>
                            </div>
                            {bulk.lowStockThreshold !== '' && <ThresholdScope value={bulkThresholdScope} onChange={setBulkThresholdScope} />}
                        </fieldset>

                        <div className="mt-4 rounded-xl border border-amber-100 bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-800">
                            Stock quantity is managed from Inventory so every adjustment keeps its movement history and alerts.
                            {canEditProduct && canAdjustStock && " Choose Adjust stock on a product to open its Stock & variants panel."}
                        </div>

                        <button
                            onClick={applyBulkUpdate}
                            disabled={!resultsReady || selectedCount === 0 || selectedCount > 500 || !hasBulkChanges || bulkSaving}
                            className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-bold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                            title="Apply the filled bulk fields to selected products"
                        >
                            {bulkSaving ? <Loader2 size={17} className="animate-spin" /> : <Check size={17} />}
                            {bulkSaving ? 'Preparing review…' : `Review and apply to ${selectedCount} product${selectedCount === 1 ? '' : 's'}`}
                        </button>
                        {hasBulkChanges && (
                            <button type="button" onClick={() => setBulk(emptyBulkForm)} disabled={bulkSaving} className="mt-2 w-full rounded-lg px-3 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50">
                                Clear bulk fields
                            </button>
                        )}
                    </section>

                    <form hidden={activeView !== 'collections'} id="collection-editor" onSubmit={saveCollection} className="min-w-0 scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <div className="flex items-center gap-2 font-bold text-slate-950">
                                    <Layers size={18} className="text-indigo-600" />
                                    {editingCollectionId ? 'Edit collection' : 'Create collection'}
                                </div>
                                <p className="mt-1 text-xs leading-5 text-slate-500">
                                    {collectionMembers.length > 0
                                        ? `${collectionMembers.length} collection members will be included.`
                                        : 'Choose products below or save an empty collection.'}
                                </p>
                            </div>
                            {(editingCollectionId || collectionDirty) && (
                                <button
                                    type="button"
                                    onClick={() => resetCollectionEditor()} disabled={collectionSaving}
                                    className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-xs font-bold text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                                >
                                    <X size={15} />
                                    Cancel
                                </button>
                            )}
                        </div>

                        <div className="mt-4 rounded-xl border p-3">
                            <h3 className="font-bold">Collection members ({collectionMembers.length})</h3>
                            <p className="my-2 text-xs text-slate-600">Selecting products for a bulk edit leaves this list unchanged until you add them.</p>
                            <div className="flex flex-wrap gap-2">
                                <button type="button" disabled={collectionSaving} className="min-h-10 rounded-lg border px-3 text-sm font-semibold"
                                    onClick={() => { setActiveView('products'); requestAnimationFrame(() => document.getElementById('products')?.scrollIntoView()); }}>
                                    Choose products
                                </button>
                                {selectedCount > 0 && <button type="button" disabled={!resultsReady || collectionSaving || !newMembers.length}
                                    onClick={addSelectedMembers} className="min-h-10 rounded-lg bg-indigo-50 px-3 text-sm font-semibold text-indigo-800 disabled:opacity-60">
                                    {newMembers.length ? `Add ${newMembers.length} selected product${newMembers.length === 1 ? '' : 's'}` : 'Selection already included'}
                                </button>}
                            </div>
                            <div className="max-h-56 overflow-auto">{collectionMembers.map(id => <div key={id} className="flex items-center justify-between gap-3 border-b py-1 text-sm">
                                <span className="[overflow-wrap:anywhere]">{productNames[id] || id}</span>
                                <button type="button" className="min-h-10 font-semibold text-rose-700" disabled={collectionSaving} aria-label={`Remove member ${productNames[id] || id}`}
                                    onClick={() => setCollectionMembers(prev => prev.filter(value => value !== id))}>Remove</button>
                            </div>)}</div>
                        </div>

                        <div className="mt-4 rounded-xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-white p-3">
                            <div className="flex items-start gap-3">
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
                                    <Wand2 size={16} />
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className="text-sm font-bold text-slate-900">AI collection assistant</div>
                                    <p className="mt-0.5 text-xs leading-5 text-slate-500">Generate a name, description, slug, and SEO copy from the title or selected products.</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={generateCollectionAi}
                                disabled={operation.loading || !operation.access.allowed}
                                className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-3 text-sm font-bold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                <Sparkles size={15} />
                                {collectionAi.loading ? 'Generating…' : 'Generate suggestion'}
                            </button>
                        </div>

                        <div className="mt-4">
                            <AiOperationStatus operation={operation} onRetry={async () => receiveCollection(await operation.retry())} onUndo={undo.undo} />
                        </div>
                        {collectionAi.suggestion && (
                            <div className="mt-4">
                                <AiFieldComparison
                                    current={{ name: collectionForm.title, slug: collectionForm.slug, description: collectionForm.description, seoTitle: collectionForm.seo?.title, seoDescription: collectionForm.seo?.description }}
                                    proposed={collectionAi.suggestion}
                                />
                            </div>
                        )}
                        {collectionAi.error && (
                            <div className="mt-4 rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                                {collectionAi.error}
                            </div>
                        )}
                        {collectionAi.suggestion && (
                            <div className="mt-4 space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
                                {collectionAi.meta?.fallback && (
                                    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900">
                                        Basic suggestions are shown because the AI response could not be used. Review every field before applying.
                                    </div>
                                )}
                                <div>
                                    <div className="text-sm font-bold text-slate-900">{collectionAi.suggestion.name}</div>
                                    <p className="mt-1 text-xs leading-5 text-slate-600">{collectionAi.suggestion.description}</p>
                                </div>
                                <div className="rounded-lg bg-white p-2.5 text-xs text-slate-600">
                                    <div><span className="font-bold text-slate-800">SEO:</span> {collectionAi.suggestion.seoTitle}</div>
                                    <div className="mt-1">{collectionAi.suggestion.seoDescription}</div>
                                    {collectionAi.suggestion.keywords?.length > 0 && (
                                        <div className="mt-2 text-slate-500">
                                            Keywords: {collectionAi.suggestion.keywords.join(', ')}
                                            {' '}
                                            <button
                                                type="button"
                                                className="font-bold text-indigo-600 underline"
                                                onClick={() => navigator.clipboard.writeText(collectionAi.suggestion.keywords.join(', ')).then(() => toast.success('Keywords copied')).catch(() => toast.error('Could not copy keywords'))}
                                            >
                                                Copy
                                            </button>
                                        </div>
                                    )}
                                </div>
                                <div className="grid grid-cols-2 gap-2">
                                    <button type="button" onClick={() => applyCollectionAi(['all'])} className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700">Apply all</button>
                                    <button type="button" onClick={() => applyCollectionAi(['description'])} className="rounded-lg bg-white px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50">Description</button>
                                    <button type="button" onClick={() => applyCollectionAi(['seo'])} className="rounded-lg bg-white px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50">SEO only</button>
                                    <button type="button" onClick={() => applyCollectionAi(['slug'])} className="rounded-lg bg-white px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50">Slug</button>
                                </div>
                            </div>
                        )}

                        <div className="mt-5 space-y-4">
                            <div>
                                <div className="mb-3 flex items-center gap-2">
                                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-[11px] font-bold text-white">1</span>
                                    <span className="text-sm font-bold text-slate-800">Collection details</span>
                                </div>
                                <div className="space-y-3">
                                    <label className="block">
                                        <span className="mb-1.5 block text-xs font-bold text-slate-600">Title</span>
                                        <input
                                            required
                                            value={collectionForm.title}
                                            onChange={e => setCollectionForm(prev => ({ ...prev, title: e.target.value }))}
                                            className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                                            placeholder="Summer essentials"
                                        />
                                    </label>
                                    <label className="block">
                                        <span className="mb-1.5 block text-xs font-bold text-slate-600">Slug</span>
                                        <input
                                            value={collectionForm.slug}
                                            onChange={e => setCollectionForm(prev => ({ ...prev, slug: e.target.value }))}
                                            className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                                            placeholder="summer-essentials"
                                        />
                                    </label>
                                    <label className="block">
                                        <span className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-600">
                                            <span>Description</span>
                                            <span className="font-medium text-slate-400">{collectionForm.description.length} chars</span>
                                        </span>
                                        <textarea
                                            value={collectionForm.description}
                                            onChange={e => setCollectionForm(prev => ({ ...prev, description: e.target.value }))}
                                            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                                            rows={3}
                                            placeholder="Tell shoppers what this collection is about."
                                        />
                                    </label>
                                </div>
                            </div>

                            <div className="border-t border-slate-100 pt-4">
                                <div className="mb-3 flex items-center gap-2">
                                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-[11px] font-bold text-white">2</span>
                                    <span className="text-sm font-bold text-slate-800">Cover image</span>
                                </div>
                                {(collectionImagePreview && !removeCollectionImage) ? (
                                    <div className="group relative aspect-[16/9] overflow-hidden rounded-xl bg-slate-100">
                                        <img src={collectionImagePreview} alt="Collection cover preview" className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]" />
                                        <button
                                            type="button"
                                            aria-label="Remove collection cover"
                                            onClick={() => {
                                                releaseCollectionPreview();
                                                setCollectionImageFile(null);
                                                setCollectionImagePreview('');
                                                setRemoveCollectionImage(Boolean(editingCollectionId && collectionForm.image));
                                            }}
                                            className="absolute right-2 top-2 flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-slate-700 shadow transition hover:bg-rose-50 hover:text-rose-700"
                                        >
                                            <X size={17} />
                                        </button>
                                    </div>
                                ) : (
                                    <div className="flex aspect-[16/7] items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-slate-300">
                                        <ImageIcon size={30} />
                                    </div>
                                )}
                                <label className="mt-3 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700">
                                    <Upload size={16} />
                                    {collectionImagePreview ? 'Replace cover' : 'Upload cover'}
                                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleCollectionImageChange} className="sr-only" />
                                </label>
                                <p className="mt-2 text-center text-[11px] text-slate-400">JPEG, PNG, or WebP up to 5 MB</p>
                            </div>

                            <div className="border-t border-slate-100 pt-4">
                                <div className="mb-3 flex items-center gap-2">
                                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-[11px] font-bold text-white">3</span>
                                    <span className="text-sm font-bold text-slate-800">Visibility & search</span>
                                </div>
                                <label className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700">
                                    <span>
                                        <span className="block">Visible on storefront</span>
                                        <span className="block text-[11px] font-normal text-slate-400">Customers can discover this collection.</span>
                                    </span>
                                    <input
                                        type="checkbox"
                                        checked={collectionForm.isActive !== false}
                                        onChange={e => setCollectionForm(prev => ({ ...prev, isActive: e.target.checked }))}
                                        className="h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                                    />
                                </label>

                                <div className="mt-3 space-y-3 rounded-xl bg-slate-50 p-3">
                                    <label className="block">
                                        <span className="mb-1.5 flex justify-between text-xs font-bold text-slate-600">
                                            <span>SEO title</span>
                                            <span className="font-medium text-slate-400">{(collectionForm.seo?.title || '').length}/70</span>
                                        </span>
                                        <input
                                            value={collectionForm.seo?.title || ''}
                                            onChange={e => updateCollectionSeo('title', e.target.value)}
                                            className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                                            maxLength={70}
                                            placeholder="Search result title"
                                        />
                                    </label>
                                    <label className="block">
                                        <span className="mb-1.5 flex justify-between text-xs font-bold text-slate-600">
                                            <span>SEO description</span>
                                            <span className="font-medium text-slate-400">{(collectionForm.seo?.description || '').length}/170</span>
                                        </span>
                                        <textarea
                                            value={collectionForm.seo?.description || ''}
                                            onChange={e => updateCollectionSeo('description', e.target.value)}
                                            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                                            maxLength={170}
                                            rows={2}
                                            placeholder="Short search-result description"
                                        />
                                    </label>
                                </div>
                            </div>
                        </div>

                        <button
                            disabled={collectionSaving}
                            className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            <Check size={17} />
                            {collectionSaving ? 'Saving…' : editingCollectionId ? 'Save collection' : `Create collection (${collectionMembers.length})`}
                        </button>
                    </form>

                    <section hidden={activeView !== 'collections'} className="order-first min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:order-last">
                        <div className="flex items-center justify-between">
                            <div className="font-bold text-slate-950">Collections</div>
                            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-500">{collections.length}</span>
                        </div>
                        <p className="mt-1 text-xs leading-5 text-slate-500">Choose a collection to edit its details and members.</p>
                        <button type="button" className="mt-2 min-h-10 rounded-lg border px-3 text-sm font-semibold" disabled={collectionSaving}
                            onClick={() => {
                                if (collectionDirty && !window.confirm('Discard changes and start a new collection?')) return;
                                resetCollectionEditor(true);
                                showEditor();
                            }}>New empty collection</button>
                        <div className="mt-4 max-h-[360px] space-y-2 overflow-auto pr-1">
                            {collections.length === 0 ? (
                                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-5 text-center text-sm text-slate-500">
                                    No collections yet.
                                </div>
                            ) : collections.map(collection => (
                                <div key={collection._id} className="group flex items-center gap-3 rounded-xl border border-transparent bg-slate-50 p-2.5 transition hover:border-slate-200 hover:bg-white hover:shadow-sm">
                                    <div className="flex h-12 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-200 text-slate-400">
                                        {collection.image ? (
                                            <img src={collection.image} alt="" loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
                                        ) : (
                                            <ImageIcon size={18} />
                                        )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2">
                                            <div className="truncate text-sm font-bold text-slate-800">{collection.title}</div>
                                            {collection.isActive !== false && (
                                                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" title="Visible on storefront" />
                                            )}
                                        </div>
                                        <div className="truncate text-xs text-slate-500">{(collection.productIds || []).length} products · {collection.slug || 'No slug'}</div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => beginCollectionEdit(collection)}
                                        aria-label={`Edit ${collection.title}`}
                                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-indigo-50 hover:text-indigo-700"
                                    >
                                        <Edit3 size={16} />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => deleteCollection(collection)}
                                        aria-label={`Delete ${collection.title}`}
                                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-700"
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </div>
                            ))}
                        </div>
                    </section>
                </aside>
            </div>

            <section hidden={activeView !== 'categories'} id="category-covers" className="scroll-mt-24 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                    <div>
                        <h2 className="text-lg font-bold text-slate-950">Category covers & details</h2>
                        <p className="mt-1 text-sm text-slate-500">Use strong covers and clean search metadata to make category browsing feel intentional.</p>
                    </div>
                    <input aria-label="Search categories" value={categorySearch} onChange={e => setCategorySearch(e.target.value)} placeholder="Search categories" className="rounded-xl border px-3 py-2 text-sm" />
                </div>

                {categoryOptions.length === 0 ? (
                    <div className="px-6 py-16 text-center">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                            <Images size={24} />
                        </div>
                        <h3 className="mt-4 font-bold text-slate-900">No categories to customize</h3>
                        <p className="mt-1 text-sm text-slate-500">Categories appear here after products have a category.</p>
                    </div>
                ) : matchingCategories.length === 0 ? (
                    <div role="status" className="p-8 text-center">
                        <h3 className="font-bold">No matching categories</h3>
                        <button className="mt-2 min-h-10 rounded-lg border px-3 text-sm font-semibold" onClick={() => setCategorySearch('')}>Clear search</button>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-px bg-slate-100 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                        {matchingCategories.map(category => {
                            const key = String(category._id || category.name);
                            const savingCategory = categorySavingId === key;
                            return (
                                <article key={category.name} className="group min-w-0 bg-white p-4 transition hover:bg-slate-50/60">
                                    <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-slate-100 text-slate-300">
                                        {category.image ? (
                                            <img
                                                src={category.image}
                                                alt={category.coverImage?.altText || `${category.name} category`}
                                                loading="lazy"
                                                className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                                            />
                                        ) : (
                                            <div className="flex h-full items-center justify-center"><ImageIcon size={30} /></div>
                                        )}
                                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/70 to-transparent p-3 pt-10 text-white">
                                            <div className="truncate text-sm font-bold">{category.name}</div>
                                            <div className="text-xs text-white/75">{category.productCount || 0} products</div>
                                        </div>
                                        {savingCategory && (
                                            <div className="absolute inset-0 flex items-center justify-center bg-white/85 text-xs font-bold text-slate-700 backdrop-blur-sm">Saving…</div>
                                        )}
                                    </div>

                                    <div className="mt-3 flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => openCategoryPhotoPicker(category)}
                                            disabled={savingCategory}
                                            className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg bg-slate-950 px-3 text-xs font-bold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                            <Images size={15} />
                                            Product photo
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => openCategorySeoEditor(category)}
                                            disabled={savingCategory}
                                            aria-label={`Edit ${category.name} search details`}
                                            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50"
                                        >
                                            <Edit3 size={16} />
                                        </button>
                                        {category.image && category._id && (
                                            <button
                                                type="button"
                                                onClick={() => removeCategoryCover(category)}
                                                disabled={savingCategory}
                                                aria-label={`Remove ${category.name} cover`}
                                                className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        )}
                                    </div>

                                    <label className="mt-2 inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 text-xs font-bold text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700">
                                        <Upload size={15} />
                                        {category.image ? 'Upload replacement' : 'Upload custom cover'}
                                        <input
                                            type="file"
                                            accept="image/jpeg,image/png,image/webp"
                                            disabled={savingCategory}
                                            onChange={event => {
                                                const file = event.target.files?.[0];
                                                event.target.value = '';
                                                saveCategoryCover(category, file);
                                            }}
                                            className="sr-only"
                                        />
                                    </label>
                                </article>
                            );
                        })}
                    </div>
                )}
            </section>

            <Modal isOpen={Boolean(bulkPreview)} onClose={() => { if (!bulkSaving) setBulkPreview(null); }} title="Review bulk changes">
                {bulkPreview && <>
                    <p className="text-sm text-slate-600">{bulkPreview.count} product{bulkPreview.count === 1 ? '' : 's'} will change · {bulkPreview.rows.length - bulkPreview.count} unchanged. Stock quantities stay unchanged.</p>
                    <ul className="my-3 list-disc pl-5 text-sm">{bulkPreview.changes.map(change => <li key={change}>{change}</li>)}</ul>
                    <div className="max-h-[45vh] space-y-2 overflow-auto">
                        {bulkPreview.rows.map(row => <ChangeReview key={row.id} row={row}
                            variants={bulkPreview.reviewPrices || bulkPreview.updates.lowStockThreshold !== undefined ? row.variants : []}
                        />)}
                    </div>
                    {bulkPreview.reviewPrices && <CostWarnings rows={bulkPreview.rows} />}
                    {(!resultsReady || request !== bulkPreview.request) && <p role="alert" className="mt-2 text-sm text-rose-800">Product results changed. Close this preview and review the selection again.</p>}
                    <button disabled={bulkSaving || !bulkPreview.count || !resultsReady || request !== bulkPreview.request} onClick={commitBulk}
                        className="mt-4 rounded-lg bg-indigo-600 px-4 py-3 font-bold text-white disabled:opacity-50">{bulkSaving ? 'Applying…' : 'Apply changes'}</button>
                </>}
            </Modal>
            <Modal
                isOpen={Boolean(categoryPhotoPicker.category)}
                onClose={() => {
                    if (!categorySavingId) {
                        setCategoryPhotoPicker({ category: null, images: [], loading: false, error: '' });
                    }
                }}
                title={`Choose a product photo${categoryPhotoPicker.category?.name ? ` for ${categoryPhotoPicker.category.name}` : ''}`}
            >
                <p className="mb-4 text-sm leading-6 text-slate-600">
                    Select an existing photo from a product in this category. The product image itself will not be changed or deleted.
                </p>
                {categoryPhotoPicker.loading ? (
                    <div className="flex min-h-40 items-center justify-center text-sm font-semibold text-slate-500">Loading product photos...</div>
                ) : categoryPhotoPicker.error ? (
                    <div className="space-y-3 rounded-lg border border-rose-100 bg-rose-50 p-4 text-sm text-rose-700">
                        <p>{categoryPhotoPicker.error}</p>
                        <button
                            type="button"
                            onClick={() => openCategoryPhotoPicker(categoryPhotoPicker.category)}
                            className="min-h-11 rounded-lg bg-white px-4 font-bold text-rose-700 shadow-sm"
                        >
                            Retry
                        </button>
                    </div>
                ) : categoryPhotoPicker.images.length === 0 ? (
                    <div className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-500">
                        No product photos are available in this category yet.
                    </div>
                ) : (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {categoryPhotoPicker.images.map(image => {
                            const isCurrent = image.url === categoryPhotoPicker.category?.image;
                            return (
                                <button
                                    type="button"
                                    key={`${image.productId}:${image.url}`}
                                    onClick={() => selectCategoryProductPhoto(image)}
                                    disabled={Boolean(categorySavingId)}
                                    aria-label={`Use photo from ${image.productTitle || 'product'}`}
                                    className={`overflow-hidden rounded-lg border bg-white text-left transition hover:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-wait disabled:opacity-60 ${isCurrent ? 'border-indigo-500 ring-2 ring-indigo-100' : 'border-slate-200'}`}
                                >
                                    <div className="aspect-square bg-slate-100">
                                        <img src={image.url} alt={image.altText || image.productTitle || ''} loading="lazy" className="h-full w-full object-cover" />
                                    </div>
                                    <div className="truncate px-2 py-2 text-xs font-semibold text-slate-700">
                                        {isCurrent ? 'Current cover' : image.productTitle || 'Product photo'}
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                )}
            </Modal>
            <Modal
                isOpen={Boolean(categorySeoEditor.category)}
                onClose={() => {
                    if (!categorySeoEditor.saving) {
                        setCategorySeoEditor({ category: null, name: '', title: '', description: '', saving: false });
                    }
                }}
                title={`Category details${categorySeoEditor.category?.name ? ` for ${categorySeoEditor.category.name}` : ''}`}
            >
                <form onSubmit={saveCategorySeo} className="space-y-4">
                    <p className="text-sm leading-6 text-slate-600">
                        Optional search title and description for this public category page. Leaving a field empty uses a truthful fallback from the category and store name.
                    </p>
                    <label className="block space-y-1.5 text-sm font-semibold text-slate-700">
                        <span>Category name</span>
                        <input
                            required
                            aria-label="Category name"
                            value={categorySeoEditor.name}
                            onChange={event => setCategorySeoEditor(prev => ({ ...prev, name: event.target.value }))}
                            maxLength={80}
                            className="min-h-11 w-full rounded-lg border border-slate-200 px-3"
                        />
                        <span className="block text-xs font-normal text-slate-500">Renaming updates products in this category and keeps the old public URL as a permanent redirect.</span>
                    </label>
                    <label className="block space-y-1.5 text-sm font-semibold text-slate-700">
                        <span>SEO title</span>
                        <input
                            value={categorySeoEditor.title}
                            onChange={event => setCategorySeoEditor(prev => ({ ...prev, title: event.target.value }))}
                            maxLength={70}
                            className="min-h-11 w-full rounded-lg border border-slate-200 px-3"
                            placeholder={categorySeoEditor.category?.name || 'Category title'}
                        />
                    </label>
                    <label className="block space-y-1.5 text-sm font-semibold text-slate-700">
                        <span>SEO description</span>
                        <textarea
                            value={categorySeoEditor.description}
                            onChange={event => setCategorySeoEditor(prev => ({ ...prev, description: event.target.value }))}
                            maxLength={170}
                            rows={4}
                            className="w-full rounded-lg border border-slate-200 px-3 py-2"
                            placeholder="Describe this category accurately for search results."
                        />
                    </label>
                    <label className="block space-y-1.5 text-sm font-semibold text-slate-700"><span>Cover image description</span><input value={categorySeoEditor.altText || ''} onChange={event => setCategorySeoEditor(previous => ({ ...previous, altText: event.target.value }))} maxLength={140} className="min-h-11 w-full rounded-lg border border-slate-200 px-3" placeholder="Describe the cover for screen readers" /></label>
                    <button disabled={categorySeoEditor.saving} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-bold text-white hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60">
                        <Check size={17} />
                        {categorySeoEditor.saving ? 'Saving...' : 'Save category details'}
                    </button>
                </form>
            </Modal>
        </div>
    );
};

export default CatalogTools;
