import { establishedDimensions, matchesDimensions } from '@scaleup/storefront-theme/variant-dimensions';
import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { Boxes, DollarSign, FileText, Image as ImageIcon, ListChecks, PackagePlus, Plus, Search, Trash2, ChevronDown, ChevronUp, X, ArrowLeft, Check, Clock3, Save, Loader2, RotateCcw } from 'lucide-react';
import API from '../../../api/api';
import { productImageLimit, mergeProductFiles, toPublishInstant, variantMetadataPayload, productVariantKey, productOptionCombinationCount, productImageSources, MAX_VARIANTS } from '../../../utils/productEditor.js';
import { useProductImagePreviews } from '../../../hooks/useProductImagePreviews.js';
import { useProductDraftPhotos } from '../../../hooks/useProductDraftPhotos.js';
import { productSubmissionScope, submissionHeaders } from '../../../services/productSubmissionManager.js';
import { hasStaffPermission } from '../../../utils/staffPermissions.js';
import Input from '../../../components/ui/Input';
import Button from '../../../components/ui/Button';
import { AdminLoadingState } from '../../../components/ui/AdminState.jsx';
import {
    ImageEmptyState,
    ProductFormSection,
    ReadinessChecklist,
    SellerHint
} from '../../../components/products/ProductFormUX.jsx';
import ProductAiAssistant from '../../../components/products/ProductAiAssistant.jsx';
import SellerFactsEditor from '../../../components/products/SellerFactsEditor.jsx';
import { useAuth } from '../../../context/AuthContext.jsx';
import { SeoHealthCard, SeoLengthHint, SeoSnippetPreview } from '../../../components/seo/SeoPreview.jsx';
import { hasFeature } from '../../../utils/featureAccess.js';
import { buildProductSeoPreview, scoreProductSeo, truncateSeoText } from '../../../utils/seoHealth.js';
import { blankSellerFacts, normalizeSellerFacts } from '../../../utils/sellerFacts.js';
import {
    MAX_SELLING_POINTS,
    hasIncompleteKeyValueRow,
    hasIncompleteSellingPoint,
    normalizeKeyValueRows,
    normalizeSellingPointRows
} from '../../../utils/productContentRows.js';

/**
 * EditProduct
 * ─────────────────────────────────────────────────────────────────────────────
 * Variant operations map to 3 backend ops:
 *
 * 1. Variant metadata & New Variants → saved on main submit (Op A: flat variants patch)
 *    Existing stock changes use the inventory adjustment route for auditability.
 * 2. Remove button              → immediate PATCH      (Op D: removeVariants)
 * 3. Add Option                 → its own action       (Op C: addAttributeOption)
 */
// Keep datetime-local values in the seller's local timezone (toISOString is UTC).
const formatLocalDateTime = value => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const pad = part => String(part).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const submitVariantPanel = (event, submit) => {
    if (event.key === 'Enter' && event.target.tagName === 'INPUT' && !event.nativeEvent.isComposing) {
        event.preventDefault();
        if (!event.repeat) submit();
    }
};

const getFormFingerprint = data => JSON.stringify({
    ...data, variants: undefined, updatedAt: undefined
});

const isSafeImageUrl = value => {
    if (typeof value !== 'string') return false;
    const url = value.trim();
    // No javascript:, data:, blob:, protocol-relative or arbitrary HTTP origins.
    return (url.startsWith('/') && !url.startsWith('//')) || /^https:\/\/[^\s]+$/i.test(url);
};

const readableError = (error, fallback) => {
    const body = error?.response?.data;
    for (const value of [body?.error, body?.message, body?.details]) {
        if (typeof value === 'string' && value.trim()) return value;
    }
    return fallback || (error?.request ? 'Network error. Your changes may not have reached the server.' : 'Could not complete the action. Please try again.');
};

const normalizeVariantForEdit = (variant = {}) => {
    const stock = Number(variant.stock ?? variant.inventory?.stock ?? 0);
    const status = variant.status || (variant.isActive === false ? 'draft' : 'active');

    return {
        ...variant,
        attributes: Array.isArray(variant.attributes)
            ? variant.attributes.map(attr => ({
                name: String(attr?.name || '').trim(),
                value: String(attr?.value || '').trim()
            })).filter(attr => attr.name || attr.value)
            : [],
        stock,
        inventory: {
            lowStockThreshold: 5,
            trackQuantity: true,
            allowOversell: false,
            reservedStock: 0,
            ...(variant.inventory || {}),
            stock
        },
        pricing: {
            ...(variant.priceOverride !== undefined ? { price: variant.priceOverride } : {}),
            ...(variant.pricing || {})
        },
        status,
        isActive: status === 'active' && variant.isActive !== false
    };
};

const buildProductFormState = (product = {}) => ({
    updatedAt: product.updatedAt,
    title:          product.title          || '',
    slug:           product.slug           || '',
    description:    product.description    || '',
    category:       product.category       || '',
    tags:           Array.isArray(product.tags) ? product.tags.join(', ') : String(product.tags || ''),
    status:         product.status         || (product.isActive ? 'Published' : 'Draft'),
    publicationStatus: product.publicationStatus || (product.status === 'Published' ? 'published' : 'draft'),
    publishAt:      formatLocalDateTime(product.publishAt),
    lowStockThreshold: product.lowStockThreshold ?? 5,
    imageAltText:   product.imageAltText   || '',
    seo: {
        title:       product.seo?.title       || '',
        description: product.seo?.description || ''
    },
    pricing: {
        buyingPrice:  product.pricing?.buyingPrice  ?? 0,
        sellingPrice: product.pricing?.sellingPrice ?? 0,
        discount:     product.pricing?.discount     ?? 0
    },
    variants:       (product.variants || []).map(normalizeVariantForEdit),
    images:         Array.isArray(product.images) ? product.images : [],
    features:       normalizeSellingPointRows(product.features),
    specifications: normalizeKeyValueRows(product.specifications),
    comments:       normalizeKeyValueRows(product.comments),
    sellerFacts:    normalizeSellerFacts(product.sellerFacts)
});

const EditProduct = () => {
    const { id } = useParams();
    const { user } = useAuth();
    const scope = productSubmissionScope(user);
    if (!scope) return <p role="alert">Sign in to your shop before editing products.</p>;
    // A new route or shop must start with an empty queue and a fresh form.
    return <EditProductForm key={`${scope}:${id}`} id={id} user={user} scope={scope} />;
};

const EditProductForm = ({ id, user, scope }) => {
    const navigate = useNavigate();
    const imageLimit = productImageLimit(user?.planAccess?.limits?.imagesPerProduct);
    const canSchedulePublishing = hasFeature(user, 'scheduledProductPublishing') && hasStaffPermission(user, 'productsSchedule');

    const [loading,      setLoading]      = useState(true);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [saveUncertain, setSaveUncertain] = useState(false);
    const saveRequestRef = useRef(null);
    useLayoutEffect(() => () => saveRequestRef.current?.abort(), []);
    const [stockSubmittingId, setStockSubmittingId] = useState('');
    const stockIdempotencyCounterRef = useRef(0);
    const stockRequestRef = useRef(null);
    const tempVariantCounterRef = useRef(0);
    const originalVariantsRef = useRef(new Map());
    const [initialFormFingerprint, setInitialFormFingerprint] = useState(null);
    const [initialCoverIndex, setInitialCoverIndex] = useState(0);
    const [originalImages, setOriginalImages] = useState([]);
    const stockInputRef = useRef(null);
    const stockReturnFocusRef = useRef(null);
    const [adjustingVariantId, setAdjustingVariantId] = useState(null);
    const [stockMode, setStockMode] = useState('adjust');
    const [adjustQuantity, setAdjustQuantity] = useState('');
    const [adjustNote, setAdjustNote] = useState('');
    const [actionPending, setActionPending] = useState('');
    const [showVariantTable, setShowVariantTable] = useState(false);


    // ── Scalar + variant state ────────────────────────────────────────────────
    const [formData, setFormData] = useState({
        title:          '',
        slug:           '',
        description:    '',
        category:       '',
        tags:           '',
        status:         'Published',
        publicationStatus: 'published',
        publishAt:      '',
        lowStockThreshold: 5,
        imageAltText:   '',
        seo:            { title: '', description: '' },
        pricing:        { buyingPrice: 0, sellingPrice: 0, discount: 0 },
        variants:       [],    // live variant list (reflects DB state + local additions)
        images:         [],
        features:       [],
        specifications: [],
        comments:       [],
        sellerFacts:    blankSellerFacts()
    });
    const [newImageFiles, setNewImageFiles] = useState([]);
    const newImagePreviews = useProductImagePreviews(newImageFiles);
    const [draftMediaId] = useState(() => crypto.randomUUID());
    const photoQueue = useProductDraftPhotos(scope, draftMediaId, newImageFiles, !saveUncertain);
    const uploadedPhotos = newImageFiles.filter(file => photoQueue.status(file)?.state === 'ready').length;
    const [removedImages, setRemovedImages] = useState([]);
    const [coverImageIndex, setCoverImageIndex] = useState(0);
    const chosenCoverRef = useRef(null);
    const retainedImageCount = productImageSources(formData).length;

    // Track locally edited variant metadata / unsaved new variants.
    // Existing inventory stock is always changed through the audited API.
    const [changedStocks, setChangedStocks] = useState({});

    // ── "Add option" panel state ──────────────────────────────────────────────
    const [showAddOption, setShowAddOption] = useState(false);
    const [addOptionForm, setAddOptionForm] = useState({
        name:         '',
        option:       '',
        defaultStock: 0
    });
    const [showGroup, setShowGroup] = useState(false);
    const emptyGroup = { name: '', existing: '', additional: '', stock: '0' };
    const [group, setGroup] = useState(emptyGroup);
    const extraValues = group.additional.trim() ? group.additional.split(',').map(value => value.trim()) : [];
    const [isAddingOption, setIsAddingOption] = useState(false);

    // ── "Create Custom Variant" panel state ───────────────────────────────────
    const [showAddVariant, setShowAddVariant] = useState(false);
    const [newVariantForm, setNewVariantForm] = useState({
        attributes: [{ name: '', value: '' }],
        stock: 0
    });

    const [repairId, setRepairId] = useState(null);
    const existingAttrNames = establishedDimensions(formData.variants);
    const compatible = formData.variants.filter(v => matchesDimensions(v.attributes, existingAttrNames));
    const optionValues = name => [...new Set(compatible.flatMap(v => (v.attributes || []).filter(a => a.name === name).map(a => a.value)))];
    const incomplete = formData.variants.filter(v => v._id && !matchesDimensions(v.attributes, existingAttrNames));
    const repairVariant = incomplete.find(v => String(v._id) === repairId);

    const simpleVariant = formData.variants.length === 1 && !formData.variants[0].attributes?.length ? formData.variants[0] : null;
    const pendingCombinationKey = showAddVariant && newVariantForm.attributes.every(a => a.name.trim() && a.value.trim())
        ? productVariantKey(newVariantForm) : null;
    const duplicateCombination = pendingCombinationKey && formData.variants.some(v => productVariantKey(v) === pendingCombinationKey);
    const optionRowCount = productOptionCombinationCount(compatible, addOptionForm.name, addOptionForm.option);
    const isDirty = initialFormFingerprint !== null && (
        getFormFingerprint(formData) !== initialFormFingerprint ||
        newImageFiles.length > 0 ||
        removedImages.length > 0 ||
        Object.keys(changedStocks).length > 0 ||
        coverImageIndex !== initialCoverIndex
    );
    const isBusy = isSubmitting || Boolean(stockSubmittingId) || isAddingOption || Boolean(actionPending);
    const saveDisabled = !isDirty || isBusy || saveUncertain;

    useEffect(() => {
        if (!isDirty) return undefined;
        const warnBeforeUnload = event => {
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', warnBeforeUnload);
        return () => window.removeEventListener('beforeunload', warnBeforeUnload);
    }, [isDirty]);

    useEffect(() => {
        if (!adjustingVariantId) return undefined;
        const returnFocus = stockReturnFocusRef.current;
        stockInputRef.current?.focus();
        return () => returnFocus?.focus?.();
    }, [adjustingVariantId]);

    useEffect(() => {
        if (!adjustingVariantId) return undefined;
        const onKeyDown = event => {
            if (event.key === 'Escape' && !stockSubmittingId) {
                event.preventDefault();
                setAdjustingVariantId(null);
            }
            if (event.key !== 'Tab') return;
            const dialog = document.querySelector('[aria-labelledby="edit-stock-heading"]');
            if (!dialog) return;
            const focusable = [...dialog.querySelectorAll('input:not(:disabled), button:not(:disabled)')];
            if (!focusable.length) return;
            const first = focusable[0];
            const last = focusable[focusable.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [adjustingVariantId, stockSubmittingId]);

    const handleCancel = () => {
        if (isBusy) return;
        if (isDirty && !window.confirm('Discard your unsaved product changes?')) return;
        navigate('/dashboard/products');
    };



    // ── Load product (ignore stale responses when route changes) ───────────────
    useEffect(() => {
        let active = true;
        const load = async () => {
            try {
                const res = await API.get(`/admin/products/${encodeURIComponent(id)}`);
                if (!active) return;
                const product = res.data.data || res.data;
                const nextForm = buildProductFormState(product);
                originalVariantsRef.current = new Map(nextForm.variants.map(variant => [String(variant._id), variant]));
                const hasVideoCover = (product.videos || []).includes(product.coverMediaId);
                const coverIndex = Number.isInteger(product.coverImageIndex)
                    ? product.coverImageIndex
                    : Math.max(0, nextForm.images.indexOf(product.coverImageUrl || product.coverMediaId));
                const safeCoverIndex = hasVideoCover ? -1 : Math.min(Math.max(0, coverIndex), Math.max(0, nextForm.images.length - 1));

                setInitialFormFingerprint(getFormFingerprint(nextForm));
                setOriginalImages([...nextForm.images]);
                setInitialCoverIndex(safeCoverIndex);
                setFormData(nextForm);
                setNewImageFiles([]);
                setRemovedImages([]);
                setChangedStocks({});
                chosenCoverRef.current = null;
                setCoverImageIndex(safeCoverIndex);
            } catch (error) {
                if (!active) return;
                toast.error(readableError(error));
                navigate('/dashboard/products', { replace: true });
            } finally {
                if (active) setLoading(false);
            }
        };
        queueMicrotask(() => {
            if (active) {
                setLoading(true);
                load();
            }
        });
        return () => { active = false; };
    }, [id, navigate]);

    // ── Scalar handlers ───────────────────────────────────────────────────────
    const handleChange = event => setFormData(previous => ({ ...previous, [event.target.id]: event.target.value }));
    const handlePublicationStatusChange = (value) => {
        if (value === 'Scheduled') {
            if (!canSchedulePublishing) {
                toast.error('Scheduled product publishing requires the Pro plan.');
                return;
            }
            setFormData(prev => ({ ...prev, status: 'Draft', publicationStatus: 'scheduled' }));
        } else {
            setFormData(prev => ({
                ...prev,
                status: value,
                publicationStatus: value === 'Published' ? 'published' : 'draft',
                publishAt: value === 'Scheduled' ? prev.publishAt : ''
            }));
        }
    };
    const handlePricing = event => setFormData(previous => ({
        ...previous,
        pricing: { ...previous.pricing, [event.target.id]: event.target.value }
    }));

    const handleImageFiles = files => {
        try { setNewImageFiles(mergeProductFiles(newImageFiles, files, { limit: imageLimit, retained: retainedImageCount })); }
        catch (error) { toast.error(error.message); }
    };

    const chooseCover = (image, index) => {
        // Restoring images can shift every index. Remember the URL or File the seller chose.
        chosenCoverRef.current = image;
        setCoverImageIndex(index);
    };

    const removeExistingImage = (imageUrl, index) => {
        setFormData(previous => ({
            ...previous,
            images: previous.images.filter((_, position) => position !== index)
        }));
        setRemovedImages(previous => [...new Set([...previous, imageUrl])]);
        setCoverImageIndex(current => current > index ? current - 1 : current === index ? 0 : current);
    };

    const removeNewImage = index => {
        const absoluteIndex = formData.images.length + index;
        if (chosenCoverRef.current === newImageFiles[index]) chosenCoverRef.current = null;
        setNewImageFiles(previous => previous.filter((_, position) => position !== index));
        setCoverImageIndex(current => current > absoluteIndex ? current - 1 : current === absoluteIndex ? 0 : current);
    };

    const restoreRemovedImages = () => {
        if (!removedImages.length) return;
        const other = formData.images.filter(url => !originalImages.includes(url));
        const images = [...originalImages, ...other];
        const chosen = [...images, ...newImageFiles].indexOf(chosenCoverRef.current);
        setFormData(previous => ({ ...previous, images }));
        setRemovedImages([]);
        setCoverImageIndex(chosen >= 0 ? chosen : initialCoverIndex);
    };

    // ── Stock handler ─────────────────────────────────────────────────────────
    const handleStockChange = (variantId, value) => {
        if (!String(variantId).startsWith('temp_')) return;
        setChangedStocks(prev => ({ ...prev, [variantId]: true }));
        setFormData(prev => ({
            ...prev,
            variants: prev.variants.map(variant => {
                const vid = variant._id?.toString() || variant._tempId;
                if (vid !== variantId) return variant;
                return {
                    ...variant,
                    stock: Number(value),
                    inventory: {
                        ...(variant.inventory || {}),
                        stock: Number(value)
                    }
                };
            })
        }));
    };

    const handleVariantFieldChange = (variantId, field, value) => {
        setFormData(prev => ({
            ...prev,
            variants: prev.variants.map(variant => {
                const vid = variant._id?.toString() || variant._tempId;
                if (vid !== variantId) return variant;

                if (['price', 'compareAtPrice', 'costPrice'].includes(field)) {
                    const pricing = { ...(variant.pricing || {}), [field]: value === '' ? null : Number(value) };
                    return {
                        ...variant,
                        pricing,
                        ...(field === 'price' && { priceOverride: pricing.price })
                    };
                }

                if (field === 'lowStockThreshold') {
                    return {
                        ...variant,
                        inventory: {
                            ...(variant.inventory || {}),
                            lowStockThreshold: Number(value)
                        }
                    };
                }

                if (['length', 'width', 'height'].includes(field)) {
                    return {
                        ...variant,
                        dimensions: {
                            unit: 'cm',
                            ...(variant.dimensions || {}),
                            [field]: value === '' ? null : Number(value)
                        }
                    };
                }

                if (field === 'taxable') {
                    return {
                        ...variant,
                        tax: {
                            ...(variant.tax || {}),
                            taxable: Boolean(value)
                        }
                    };
                }

                if (field === 'status') {
                    return {
                        ...variant,
                        status: value,
                        isActive: value === 'active'
                    };
                }

                if (field === 'weight') {
                    return { ...variant, weight: value === '' ? null : Number(value) };
                }

                return { ...variant, [field]: value };
            })
        }));
        setChangedStocks(previous => ({ ...previous, [variantId]: true }));
    };

    const getDisplayStock = variant => variant?._tempId
        ? (variant.stock ?? 0)
        : (variant?.stock ?? variant?.inventory?.stock ?? 0);

    const openStockAdjustment = (variant, event) => {
        if (isBusy || !hasStaffPermission(user, 'inventoryManage')) { toast.error('Stock adjustments require inventory permission.'); return; }
        stockReturnFocusRef.current = event?.currentTarget || null;
        setAdjustingVariantId(variant?._id?.toString() || null);
        setAdjustQuantity('');
        setAdjustNote('');
        setStockMode('adjust');
    };

    const handleAdjustExistingStock = async event => {
        event.preventDefault();
        const variantId = adjustingVariantId;
        const variant = formData.variants.find(item => String(item._id) === variantId);
        const quantity = Number(adjustQuantity);
        const currentStock = Number(variant?.stock ?? variant?.inventory?.stock ?? 0);
        if (!variant) return;
        const nextStock = stockMode === 'set' ? quantity : currentStock + quantity;
        if (!adjustQuantity.trim() || !Number.isSafeInteger(quantity) || nextStock === currentStock || nextStock < (variant.inventory?.reservedStock ?? 0)) {
            toast.error('Enter a whole quantity that changes the stock and covers reserved units.');
            return;
        }
        stockIdempotencyCounterRef.current += 1;
        const nonce = window.crypto?.randomUUID?.() || `${Date.now()}-${stockIdempotencyCounterRef.current}`;
        const fingerprint = JSON.stringify([id, variantId, stockMode, quantity, stockMode === 'set' ? currentStock : null, adjustNote.trim()]);
        const storageKey = `pending-inventory:${user?._id || user?.id}:${id}:${variantId}`;
        try {
            const pending = JSON.parse(sessionStorage.getItem(storageKey));
            if (pending?.fingerprint === fingerprint) stockRequestRef.current = pending;
        } catch { /* Fall back to the in-memory request key. */ }
        if (stockRequestRef.current?.fingerprint !== fingerprint) stockRequestRef.current = { fingerprint, key: `stock-adjust:${id}:${variantId}:${nonce}` };
        const idempotencyKey = stockRequestRef.current.key;
        try { sessionStorage.setItem(storageKey, JSON.stringify(stockRequestRef.current)); } catch { /* Storage is optional. */ }
        const forgetRequest = () => {
            stockRequestRef.current = null;
            try { sessionStorage.removeItem(storageKey); } catch { /* Storage is optional. */ }
        };
        setStockSubmittingId(variantId);
        try {
            const { data } = await API.patch('/admin/inventory/stock', {
                productId: id,
                variantId,
                mode: stockMode,
                ...(stockMode === 'set' && { expectedCurrentStock: currentStock }),
                quantity,
                reason: stockMode === 'set' ? 'stock_count' : quantity > 0 ? 'restock' : 'manual_reduction',
                note: adjustNote.trim() || 'Adjusted from product edit variant table',
                idempotencyKey
            });
            const afterStock = Number(data?.data?.afterStock);
            if (Number.isFinite(afterStock)) {
                setFormData(previous => ({
                    ...previous,
                    variants: previous.variants.map(item => String(item._id) === variantId
                        ? { ...item, stock: afterStock, inventory: { ...(item.inventory || {}), stock: afterStock } }
                        : item)
                }));
            }
            forgetRequest();
            setAdjustingVariantId(null);
            toast.success(data?.message || 'Inventory updated. Stock movement recorded.');
        } catch (error) {
            if (error.response?.data?.code === 'STALE_STOCK') {
                const latest = error.response.data.currentStock;
                if (Number.isSafeInteger(latest)) {
                    setFormData(previous => ({ ...previous, variants: previous.variants.map(item =>
                        String(item._id) === variantId ? { ...item, stock: latest, inventory: { ...item.inventory, stock: latest } } : item
                    ) }));
                    setAdjustQuantity('');
                    forgetRequest();
                    toast.error('Stock changed while you were counting. Review the updated quantity and enter your count again.');
                    return;
                }
            }
            if (error.response?.status < 500 && error.response.status !== 409) forgetRequest();
            toast.error(readableError(error));
        } finally {
            setStockSubmittingId('');
        }
    };

    // ── Remove variant ────────────────────────────────────────────────────────
    const handleRemoveVariant = async (variantId) => {
        if (formData.variants.length <= 1) {
            toast.error('A product must have at least one variant');
            return;
        }
        if (isBusy) return;
        const confirmation = variantId.startsWith('temp_')
            ? 'Discard this unsaved new variant?'
            : 'Remove this variant now? This is saved immediately, separate from other product edits.';
        if (!window.confirm(confirmation)) return;

        // If it's a locally added temporary variant, remove it immediately from UI
        if (variantId.startsWith('temp_')) {
            setFormData(prev => ({
                ...prev,
                variants: prev.variants.filter(v => v._tempId !== variantId)
            }));
            setChangedStocks(prev => {
                const cleaned = { ...prev };
                delete cleaned[variantId];
                return cleaned;
            });
            toast.success('Local variant removed');
            return;
        }

        // Existing variant deletion is an immediate server mutation, not part of Save changes.
        setActionPending(variantId);
        try {
            await API.patch(`/admin/products/${encodeURIComponent(id)}`, { removeVariants: [variantId] });
            setFormData(prev => ({
                ...prev,
                variants: prev.variants.filter(v => v._id?.toString() !== variantId)
            }));
            setChangedStocks(prev => {
                const cleaned = { ...prev };
                delete cleaned[variantId];
                return cleaned;
            });
            toast.success('Variant removed');
        } catch (err) {
            toast.error(readableError(err));
        } finally {
            setActionPending('');
        }
    };

    // ── Add single option (Immediate API Call) ────────────────────────────────
    const handleAddOption = async () => {
        if (isBusy) return;
        if (Object.keys(changedStocks).length > 0) {
            toast.error('Save your pending variant edits before generating new combinations.');
            return;
        }
        if (!addOptionForm.name.trim() || !addOptionForm.option.trim()) {
            toast.error('Attribute name and option value are required');
            return;
        }
        if (optionRowCount === 0) { toast.error('Every matching combination already exists. Use Adjust to change stock.'); return; }
        if (formData.variants.length + optionRowCount > MAX_VARIANTS) {
            toast.error(`Use up to ${MAX_VARIANTS} variants.`);
            return;
        }
        const optionStock = Number(addOptionForm.defaultStock);
        if (!Number.isSafeInteger(optionStock) || optionStock < 0) {
            toast.error('Default stock must be a non-negative whole number.');
            return;
        }
        await saveVariantOperation({ addAttributeOption: {
            name: addOptionForm.name.trim(), option: addOptionForm.option.trim(), defaultStock: optionStock
        } }, `Added "${addOptionForm.option}" to ${addOptionForm.name}.`);
    };

    const handleAddGroup = async () => {
        const name = group.name.trim().toLowerCase();
        const options = [group.existing.trim(), ...extraValues];
        if (!name || options.some(value => !value)) { toast.error('Enter a group name and a value for existing stock. Complete each additional value.'); return; }
        if (existingAttrNames.includes(name) || new Set(options.map(v => v.toLowerCase())).size !== options.length) { toast.error('Use a new group name and distinct values.'); return; }
        if (formData.variants.length + compatible.length * extraValues.length > MAX_VARIANTS) { toast.error(`Use up to ${MAX_VARIANTS} variants.`); return; }
        const stock = Number(group.stock);
        if (!Number.isSafeInteger(stock) || stock < 0) { toast.error('Stock must be a non-negative whole number.'); return; }
        await saveVariantOperation({ addVariantAttribute: { name, options, defaultStock: stock, expectedRows: compatible.length } }, `Added option group "${name}".`);
    };

    const saveVariantOperation = async (operation, message) => {
        if (isBusy) return;
        if (Object.keys(changedStocks).length) { toast.error('Save your pending variant edits before generating combinations.'); return; }
        setIsAddingOption(true);
        try {
            const res = await API.patch(`/admin/products/${encodeURIComponent(id)}`, operation);
            const updated = res.data.data;
            if (Array.isArray(updated?.variants)) {
                originalVariantsRef.current = new Map(updated.variants.map(normalizeVariantForEdit).map(variant => [String(variant._id), variant]));
                setFormData(previous => ({ ...previous, variants: updated.variants.map(normalizeVariantForEdit) }));
            }
            setAddOptionForm({ name: '', option: '', defaultStock: 0 });
            setShowAddOption(false);
            setShowGroup(false);
            setGroup(emptyGroup);
            setShowAddVariant(false);
            setRepairId(null);
            setNewVariantForm({ attributes: [{ name: '', value: '' }], stock: 0 });
            toast.success(message);
        } catch (err) {
            toast.error(err.response?.data?.error || 'Failed to add option');
        } finally {
            setIsAddingOption(false);
        }
    };

    // ── Add Completely New Variant (Saved on Main Submit) ─────────────────────
    const handleNewVariantAttrChange = (index, field, value) => {
        setNewVariantForm(previous => ({
            ...previous,
            attributes: previous.attributes.map((item, position) =>
                position === index ? { ...item, [field]: value } : item
            )
        }));
    };

    const handleAddCustomVariant = () => {
        if (!repairVariant && formData.variants.length >= MAX_VARIANTS) { toast.error(`Use up to ${MAX_VARIANTS} variants.`); return; }
        // Reject incomplete entries instead of silently throwing them away.
        if (newVariantForm.attributes.some(a => !a.name.trim() || !a.value.trim())) {
            toast.error(existingAttrNames.length ? 'Enter a value for every option in this combination.' : 'Complete every option name and value.');
            return;
        }
        const validAttrs = newVariantForm.attributes;
        if (validAttrs.length === 0) {
            toast.error("Add at least one complete attribute (e.g., color: blue)");
            return;
        }

        if (new Set(validAttrs.map(a => a.name.trim().toLowerCase())).size !== validAttrs.length) {
            toast.error('Each attribute name can appear only once in a variant.');
            return;
        }
        const attributes = validAttrs.map(a => {
            const name = a.name.trim().toLowerCase();
            const typed = a.value.trim();
            const value = optionValues(name).find(existing => existing.toLowerCase() === typed.toLowerCase()) ?? typed;
            return { name, value };
        });
        if (existingAttrNames.length && !matchesDimensions(attributes, existingAttrNames)) {
            toast.error('Enter one value for each product option.');
            return;
        }
        if (duplicateCombination) { toast.error('A variant with those attributes already exists.'); return; }
        if (simpleVariant || repairVariant) {
            setRepairId(null);
            handleVariantFieldChange(String((repairVariant || simpleVariant)._id), 'attributes', attributes);
            setShowAddVariant(false);
            setNewVariantForm({ attributes: [{ name: '', value: '' }], stock: 0 });
            toast.success('Combination updated. Save changes to keep it.');
            return;
        }
        const initialStock = Number(newVariantForm.stock);
        if (!Number.isSafeInteger(initialStock) || initialStock < 0) {
            toast.error('Initial stock must be a non-negative whole number.');
            return;
        }
        tempVariantCounterRef.current += 1;
        const tempId = `temp_${tempVariantCounterRef.current}`;
        const newVariant = {
            _tempId: tempId,
            attributes,
            stock: initialStock,
            isActive: true
        };

        // Append to local variants array
        setFormData(prev => ({ ...prev, variants: [...prev.variants, newVariant] }));

        // Mark as changed so it gets bundled into the update payload
        setChangedStocks(prev => ({ ...prev, [tempId]: true }));

        // Reset the form
        setNewVariantForm({ attributes: [{ name: '', value: '' }], stock: 0 });
        setShowAddVariant(false);
        toast.success("Variant added locally! Click 'Save changes' to save it.");
    };

    // ── KV handlers ───────────────────────────────────────────────────────────
    const handleKVChange = (type, index, field, value) => {
        setFormData(previous => ({
            ...previous,
            [type]: previous[type].map((item, position) =>
                position === index ? { ...item, [field]: value } : item
            )
        }));
    };
    const addKV = (type) => setFormData(prev => {
        if (type === 'features' && prev.features.length >= MAX_SELLING_POINTS) {
            toast.error(`You can add up to ${MAX_SELLING_POINTS} customer benefits.`);
            return prev;
        }

        return {
            ...prev,
            [type]: [
                ...prev[type],
                type === 'features' ? { point: '', reason: '' } : { title: '', value: '' }
            ]
        };
    });
    const removeKV = (type, index) => setFormData({ ...formData, [type]: formData[type].filter((_, i) => i !== index) });

    // ── Pricing display ───────────────────────────────────────────────────────
    const selling    = Number(formData.pricing.sellingPrice) || 0;
    const buying     = Number(formData.pricing.buyingPrice)  || 0;
    const discount   = Number(formData.pricing.discount)     || 0;
    const finalPrice = selling - (selling * discount / 100);
    const profit     = finalPrice - buying;
    const totalStock = formData.variants.reduce((sum, variant) => sum + Number(getDisplayStock(variant) || 0), 0);
    const productSeoPreview = buildProductSeoPreview({ product: formData, shopName: 'Your Store' });
    const productSeoHealth = scoreProductSeo({
        product: { ...formData, stock: totalStock },
        hasImage: Boolean(formData.images?.length || newImageFiles.length || formData.variants.some(variant => variant.image))
    });
    const readinessItems = [
        { label: 'Product title is clear', done: Boolean(formData.title.trim()), helper: 'Use the name customers search for.' },
        { label: 'Category is selected', done: Boolean(formData.category.trim()), helper: 'Categories help filters and sections work correctly.' },
        { label: 'Selling price is set', done: selling > 0, helper: 'A product needs a customer-facing price.' },
        { label: 'Product image is set', done: Boolean(formData.images?.length || newImageFiles.length), helper: 'Select Make cover on the photo shoppers should see first.' },
        { label: 'Image alt text added', done: Boolean(formData.imageAltText.trim()), helper: 'Describe the main product image for search and accessibility.' },
        { id: 'stock', label: 'Stock is available', done: totalStock > 0, helper: 'Keep stock updated to avoid cancelled orders.' },
        { label: 'Description helps shoppers', done: formData.description.trim().length >= 20, helper: 'Explain material, use case, or key benefit.' },
        { id: 'publication', label: 'Product is published', done: formData.status === 'Published', helper: 'Draft products stay hidden from shoppers.' }
    ];

    const getAiVariants = () => formData.variants.map(variant => ({
        status: variant.status, isActive: variant.isActive,
        attributes: variant.attributes || [],
        stock: Number(getDisplayStock(variant) || 0),
        priceOverride: Number(variant.pricing?.price ?? variant.priceOverride ?? formData.pricing.sellingPrice ?? 0)
    }));

    const getAiImages = () => {
        const images = [...(formData.images || []), ...newImageFiles];
        const cover = images[coverImageIndex];
        const ordered = [cover, ...images.filter((_, index) => index !== coverImageIndex)];
        if (!ordered.some(Boolean)) ordered.push(formData.variants?.find(variant => variant.image)?.image);
        return ordered.filter(Boolean);
    };

    const handleGenerateSeo = () => {
        if (!formData.title.trim()) {
            toast.error('Add a product title first.');
            return;
        }

        setFormData(prev => ({
            ...prev,
            seo: {
                title: prev.seo.title || truncateSeoText(`${prev.title}${prev.category ? ` | ${prev.category}` : ''}`, 70),
                description: prev.seo.description || truncateSeoText(prev.description || `Buy ${prev.title} online from this store.`, 160)
            }
        }));
        toast.success('SEO preview filled from product info. Review it before updating.');
    };

    // ── Main submit (scalar + variant metadata + new variants) ────────────────
    const handleSubmit = async event => {
        event.preventDefault();
        if (saveDisabled || saveRequestRef.current) return;
        if (!formData.title.trim() || !formData.description.trim()) {
            toast.error('A product title and description are required.');
            return;
        }
        const price = Number(formData.pricing.sellingPrice);
        const cost = Number(formData.pricing.buyingPrice);
        const discountRate = Number(formData.pricing.discount);
        if (![price, cost, discountRate].every(Number.isFinite) || price < 0 || cost < 0 || discountRate < 0 || discountRate > 100) {
            toast.error('Check pricing: amounts must be non-negative, and discount must be from 0 to 100%.');
            return;
        }
        if (!Number.isSafeInteger(Number(formData.lowStockThreshold)) || Number(formData.lowStockThreshold) < 0) {
            toast.error('Low-stock threshold must be a non-negative whole number.');
            return;
        }
        if (formData.publicationStatus === 'scheduled') {
            let when;
            try { when = new Date(toPublishInstant(formData.publishAt)); }
            catch (error) { toast.error(error.message); return; }
            if (!canSchedulePublishing || !formData.publishAt || Number.isNaN(when.getTime())) {
                toast.error('Choose a valid scheduled publish time and check your plan access.');
                return;
            }
        }
        if (hasIncompleteSellingPoint(formData.features)) {
            toast.error('Each selling point needs both a point and why it matters.');
            return;
        }
        if (hasIncompleteKeyValueRow(formData.specifications) || hasIncompleteKeyValueRow(formData.comments)) {
            toast.error('Each detail row needs both a title and value.');
            return;
        }
        if ((retainedImageCount + newImageFiles.length) > imageLimit && newImageFiles.length > 0) {
            toast.error(`Your plan allows up to ${imageLimit} images. Remove excess images before uploading.`);
            return;
        }
        for (const variant of formData.variants.filter(v => v._tempId)) {
            if (!Number.isSafeInteger(Number(variant.stock)) || Number(variant.stock) < 0) {
                toast.error('New variant stock must be a non-negative whole number.');
                return;
            }
        }

        const request = new AbortController();
        saveRequestRef.current = request;
        setIsSubmitting(true);
        let patchStarted = false;
        try {
            const body = new FormData();
            body.append('title', formData.title.trim());
            if (formData.slug) body.append('slug', formData.slug.trim());
            body.append('description', formData.description);
            body.append('category', formData.category);
            body.append('tags', JSON.stringify(formData.tags.split(',').map(tag => tag.trim()).filter(Boolean)));
            body.append('status', formData.status);
            body.append('publicationStatus', formData.publicationStatus);
            if (formData.publicationStatus === 'scheduled') body.append('publishAt', toPublishInstant(formData.publishAt));
            body.append('lowStockThreshold', String(formData.lowStockThreshold ?? 5));
            body.append('imageAltText', formData.imageAltText);
            body.append('seo', JSON.stringify(formData.seo));
            body.append('pricing', JSON.stringify({ buyingPrice: cost, sellingPrice: price, discount: discountRate }));
            body.append('features', JSON.stringify(normalizeSellingPointRows(formData.features)));
            body.append('specifications', JSON.stringify(normalizeKeyValueRows(formData.specifications)));
            body.append('comments', JSON.stringify(normalizeKeyValueRows(formData.comments)));
            body.append('sellerFacts', JSON.stringify(formData.sellerFacts));
            body.append('existingImages', JSON.stringify(formData.images || []));
            body.append('removedImages', JSON.stringify(removedImages));
            if (coverImageIndex >= 0) body.append('coverImageIndex', JSON.stringify(coverImageIndex));

            // Existing stock is NEVER sent through this endpoint: inventory has its own audited route.
            if (Object.keys(changedStocks).length > 0) {
                const variantsPayload = formData.variants
                    .filter(variant => changedStocks[variant._id?.toString() || variant._tempId] !== undefined)
                    .map(variant => {
                        return variantMetadataPayload(variant, originalVariantsRef.current.get(String(variant._id)));
                    });
                if (variantsPayload.length > 0) body.append('variants', JSON.stringify(variantsPayload));
            }

            // finish returns IDs in selection order, even when transfers finish out of order.
            const draftPhotoIds = await photoQueue.finish(newImageFiles);
            if (request.signal.aborted) return;
            if (draftPhotoIds.length) body.append('draftPhotoIds', JSON.stringify(draftPhotoIds));

            patchStarted = true;
            const { data } = await API.patch(`/admin/products/${encodeURIComponent(id)}`, body, {
                headers: submissionHeaders(scope), signal: request.signal, timeout: 120000
            });
            if (request.signal.aborted) return;
            if (!data?.success) throw new Error('Could not confirm the product update.');
            toast.success(formData.status === 'Draft' ? 'Product saved as draft.' : 'Product changes saved.');
            navigate('/dashboard/products');
        } catch (error) {
            if (request.signal.aborted) return;
            const status = error.response?.status;
            const code = error.response?.data?.code;
            // Only a failed final write can have consumed photos or added variants.
            // Keep the form visible, but never replay an update with an unknown result.
            if (patchStarted && (!status || status === 408 || status >= 500 || code === 'PRODUCT_UPDATE_UNCERTAIN')) {
                setSaveUncertain(true);
                if (status) toast.error(readableError(error, 'Reload the product to check whether it was saved.'));
            } else {
                if (status === 409 && code === 'DRAFT_PHOTO_UNAVAILABLE') await photoQueue.invalidate(newImageFiles);
                if (request.signal.aborted) return;
                saveRequestRef.current = null;
                toast.error(patchStarted ? readableError(error) : error.message || 'Check your photos before saving.');
            }
            setIsSubmitting(false);
        }
    };

    // ─────────────────────────────────────────────────────────────────────────
    if (loading) {
        return (
            <div className="mx-auto max-w-4xl px-4 py-10">
                <AdminLoadingState
                    title="Loading product"
                    description="We are opening the product details, variants, pricing, and stock."
                />
            </div>
        );
    }

    return (
        <div className="mx-auto max-w-[1500px] min-w-0 space-y-5 px-3 pb-28 pt-5 sm:px-5 sm:pt-8">

            {/* Page heading and context */}
            <div className="rounded-[1.6rem] border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
                <button type="button" onClick={handleCancel} disabled={isBusy}
                        className="mb-4 inline-flex items-center gap-2 text-xs font-semibold text-slate-500 transition-colors hover:text-indigo-700 disabled:opacity-50">
                    <ArrowLeft size={15} /> Back to products
                </button>
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                            <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-indigo-700">Catalog editor</span>
                            <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${formData.publicationStatus === 'scheduled' ? 'bg-violet-50 text-violet-700' : formData.status === 'Published' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                                {formData.publicationStatus === 'scheduled' ? 'Scheduled' : formData.status}
                            </span>
                            {isDirty && <span role="status" className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> {saveUncertain ? 'Check save status' : 'Unsaved changes'}</span>}
                        </div>
                        <h1 className="break-words text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Edit product</h1>
                        <p className="mt-1 max-w-2xl break-words text-sm text-slate-500">{formData.title || 'Untitled product'} · Keep details, pricing and inventory accurate for your customers.</p>
                    </div>
                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                        <button type="button" onClick={handleCancel} disabled={isBusy} className="min-h-10 flex-1 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 sm:flex-none">Cancel</button>
                        <button type="submit" form="edit-product-form" disabled={saveDisabled} className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none">
                            {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                            {isSubmitting ? 'Saving…' : 'Save changes'}
                        </button>
                    </div>
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500" aria-label="Jump to product section">
                <span className="mr-1 text-slate-400">Jump to</span>
                {[['Basics', 'edit-basics'], ['SEO', 'edit-seo'], ['Media', 'edit-media'], ['Pricing', 'edit-pricing'], ['Variants', 'edit-variants'], ['More details', 'edit-details']].map(([label, anchor]) => (
                    <a key={anchor} href={`#${anchor}`} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700">{label}</a>
                ))}
            </div>

            <form id="edit-product-form" onSubmit={handleSubmit} aria-busy={isSubmitting}>
                <fieldset disabled={isSubmitting || saveUncertain} className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
                <div className="min-w-0 space-y-6">

                    {/* ── BASIC ─────────────────────────────────────────────── */}
                    <div id="edit-basics" className="scroll-mt-24" />
                    <ProductFormSection
                        title="1. Product basics"
                        description="Keep the title, category, and description easy for shoppers to understand."
                        icon={PackagePlus}
                    >
                        <SellerHint>Published products are visible to shoppers. Draft products stay hidden until you are ready.</SellerHint>
                        <ProductAiAssistant
                            health={productSeoHealth}
                            readiness={readinessItems} entityId={id}
                            formData={formData}
                            setFormData={setFormData}
                            getImages={getAiImages}
                            getVariants={getAiVariants}
                        />
                        <Input id="title" label="Title" value={formData.title} onChange={handleChange} />
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <Input id="slug" label="Product URL slug" value={formData.slug} onChange={handleChange} helperText="Changing the product URL may affect shared links. Old ID links redirect when supported." />
                            <Input id="tags" label="Tags" value={formData.tags} onChange={handleChange} />
                            <Input id="lowStockThreshold" label="Low Stock Alert" type="number" step="1" min="0" value={formData.lowStockThreshold} onChange={handleChange} />
                        </div>
                        <textarea
                            id="description"
                            value={formData.description}
                            onChange={handleChange}
                            className="w-full border rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                            rows={3}
                        />
                        <Input id="category" label="Category" value={formData.category} onChange={handleChange} />
                        <SellerFactsEditor value={formData.sellerFacts}
                                           onChange={sellerFacts => setFormData(prev => ({ ...prev, sellerFacts }))} />
                        <label className="block text-sm font-medium text-gray-700">
                            Status
                            <select
                                id="status"
                                value={formData.publicationStatus === 'scheduled' ? 'Scheduled' : formData.status}
                                onChange={(event) => handlePublicationStatusChange(event.target.value)}
                                className="mt-1 w-full border rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                            >
                                <option>Published</option>
                                <option>Draft</option>
                                {(canSchedulePublishing || formData.publicationStatus === 'scheduled') && <option>Scheduled</option>}
                                <option>Archived</option>
                            </select>
                        </label>
                        {formData.publicationStatus === 'scheduled' && (
                            <>
                                <Input
                                    id="publishAt"
                                    label="Publish date and time"
                                    type="datetime-local"
                                    value={formData.publishAt}
                                    onChange={handleChange}
                                    helperText={`Your timezone: ${Intl.DateTimeFormat().resolvedOptions().timeZone}. Scheduled products remain hidden until this time.`}
                                    required
                                />
                                <SellerHint>
                                    Want to promote this upcoming product on the storefront? Open Launch Banners and connect this scheduled product to a countdown banner.
                                    <button
                                        type="button"
                                        onClick={() => navigate('/dashboard/banners')}
                                        className="ml-2 font-black text-indigo-700 underline underline-offset-2"
                                    >
                                        Open Launch Banners
                                    </button>
                                </SellerHint>
                            </>
                        )}
                    </ProductFormSection>

                    <div id="edit-seo" className="scroll-mt-24" />
                    <ProductFormSection
                        title="2. SEO details"
                        description="Optional search text for Google and shared links."
                        icon={Search}
                    >
                        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <p className="text-sm text-slate-500">Preview and improve how this product appears in Google.</p>
                            <button
                                type="button"
                                onClick={handleGenerateSeo}
                                className="inline-flex items-center justify-center gap-2 rounded-lg border border-indigo-100 bg-white px-3 py-2 text-xs font-bold text-indigo-700 transition hover:bg-indigo-50"
                            >
                                Generate from product info
                            </button>
                        </div>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                                <Input
                                    id="seoTitle"
                                    label="SEO title"
                                    value={formData.seo.title}
                                    onChange={(e) => setFormData(prev => ({ ...prev, seo: { ...prev.seo, title: e.target.value } }))}
                                    helperText="Recommended: 50-70 characters."
                                />
                                <SeoLengthHint value={formData.seo.title} min={50} max={70} label="SEO title" />
                            </div>
                            <div>
                                <Input
                                    id="seoDescription"
                                    label="SEO description"
                                    value={formData.seo.description}
                                    onChange={(e) => setFormData(prev => ({ ...prev, seo: { ...prev.seo, description: e.target.value } }))}
                                    helperText="Recommended: 120-160 characters."
                                />
                                <SeoLengthHint value={formData.seo.description} min={120} max={160} label="SEO description" />
                            </div>
                        </div>
                        <SeoSnippetPreview {...productSeoPreview} />
                        <Input
                            id="imageAltText"
                            label="Product image alt text"
                            value={formData.imageAltText}
                            onChange={handleChange}
                            helperText="Describe the main product image. This improves accessibility and image SEO."
                        />
                    </ProductFormSection>

                    <div id="edit-media" className="scroll-mt-24" />
                    <ProductFormSection
                        title="3. Product images"
                        description="New photos upload as you edit. Choose your cover and save changes to update the product."
                        icon={ImageIcon}
                    >
                        <ImageEmptyState selectedCount={(formData.images?.length || 0) + newImageFiles.length} max={imageLimit} />
                        <div className="space-y-2">
                            <label htmlFor="edit-product-images" className="text-sm font-medium text-gray-600">Add images</label>
                            <input
                                id="edit-product-images"
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                multiple
                                onChange={(event) => { handleImageFiles(event.target.files); event.target.value = ''; }}
                                className="w-full rounded-lg border bg-gray-50 p-2 text-sm"
                            />
                            <p className="text-xs text-gray-500">
                                Images: {retainedImageCount + newImageFiles.length} of {imageLimit} used, including variant images. Existing over-limit images stay until you remove them, but no new images can be added.
                            </p>
                            {newImageFiles.length > 0 && <p role="status" className="text-xs font-medium text-indigo-700">
                                {uploadedPhotos} of {newImageFiles.length} photos uploaded
                            </p>}
                        </div>

                        {removedImages.length > 0 && (
                            <button type="button" onClick={restoreRemovedImages} className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:underline">
                                <RotateCcw size={14} /> Restore {removedImages.length} removed image(s) before saving
                            </button>
                        )}
                        {(formData.images?.length > 0 || newImagePreviews.length > 0) && (
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                                {formData.images.map((imageUrl, index) => (
                                    <div key={`${imageUrl}-${index}`} className="relative overflow-hidden rounded-xl border border-slate-200 bg-white p-2">
                                        {isSafeImageUrl(imageUrl) ? (
                                            <img src={imageUrl} alt={formData.imageAltText || formData.title || `Product image ${index + 1}`} loading="lazy" className="aspect-square w-full rounded-lg object-cover" />
                                        ) : <div className="flex aspect-square items-center justify-center rounded-lg bg-slate-100 text-slate-400"><ImageIcon size={22} /></div>}
                                        <div className="mt-2 flex items-center justify-between gap-2">
                                            <button
                                                type="button"
                                                onClick={() => chooseCover(imageUrl, index)}
                                                className={`rounded-full px-2 py-1 text-[11px] font-bold ${coverImageIndex === index ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}
                                            >
                                                {coverImageIndex === index ? 'Cover' : 'Make cover'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => removeExistingImage(imageUrl, index)}
                                                className="rounded-full bg-red-50 p-1.5 text-red-500 hover:bg-red-100"
                                                aria-label={`Remove product image ${index + 1}`}
                                            >
                                                <X size={14} />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                                {newImagePreviews.map((preview, index) => {
                                    const absoluteIndex = formData.images.length + index;
                                    const photo = photoQueue.status(preview.file);
                                    return (
                                        <div key={`${preview.file.name}-${index}`} className="relative overflow-hidden rounded-xl border border-indigo-200 bg-indigo-50 p-2">
                                            <img src={preview.url} alt={`New product image ${index + 1}`} className="aspect-square w-full rounded-lg object-cover" />
                                            <div className="mt-2 flex items-center justify-between gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => chooseCover(preview.file, absoluteIndex)}
                                                    className={`rounded-full px-2 py-1 text-[11px] font-bold ${coverImageIndex === absoluteIndex ? 'bg-indigo-600 text-white' : 'bg-white text-indigo-700'}`}
                                                >
                                                    {coverImageIndex === absoluteIndex ? 'Cover' : 'Make cover'}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => removeNewImage(index)}
                                                    className="rounded-full bg-white p-1.5 text-red-500 hover:bg-red-50"
                                                    aria-label={`Remove new product image ${index + 1}`}
                                                >
                                                    <X size={14} />
                                                </button>
                                            </div>
                                            {photo?.state === 'failed' ? <div className="mt-2 space-y-1">
                                                <p className="break-words text-xs text-rose-700">{photo.error}</p>
                                                <button type="button" onClick={() => photoQueue.add(preview.file, true)}
                                                        className="min-h-9 text-xs font-bold text-indigo-700 underline"
                                                        aria-label={`Retry photo ${index + 1}`}>Retry photo</button>
                                            </div> : <p className="mt-1 text-xs text-slate-600">
                                                {photo?.state === 'ready' ? 'Uploaded' : photo?.checking ? 'Checking upload…'
                                                    : photo?.state === 'uploading'
                                                        ? photo.percent === 100 ? 'Processing' : photo.percent > 0 ? `Uploading ${photo.percent}%` : 'Preparing photo'
                                                        : 'Queued'}
                                            </p>}
                                            {photo?.originalFallback && <p className="mt-1 text-xs text-amber-800">Compression took too long. Using the original file.</p>}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </ProductFormSection>

                    {/* ── PRICING ───────────────────────────────────────────── */}
                    <div id="edit-pricing" className="scroll-mt-24" />
                    <ProductFormSection
                        title="4. Pricing"
                        description="Selling price and discount update the live storefront after saving."
                        icon={DollarSign}
                    >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <Input id="buyingPrice"  label="Buying"     type="number" step="any" value={formData.pricing.buyingPrice} onChange={handlePricing} />
                            <Input id="sellingPrice" label="Selling"    type="number" step="any" value={formData.pricing.sellingPrice} onChange={handlePricing} />
                            <Input id="discount"     label="Discount %" type="number" step="any" value={formData.pricing.discount} onChange={handlePricing} />
                        </div>
                        <div className={`p-4 rounded-lg border text-sm space-y-1 ${profit >= 0 ? 'bg-green-50 border-green-100' : 'bg-red-50 border-red-100'}`}>
                            <div className="flex justify-between">
                                <span className="text-gray-500">Final Price:</span>
                                <span className="font-bold text-indigo-600">৳ {Math.round(finalPrice)}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-500">Profit:</span>
                                <span className={`font-bold ${profit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                ৳ {profit.toFixed(2)} {profit < 0 && '(Loss!)'}
                            </span>
                            </div>
                        </div>
                    </ProductFormSection>

                    {/* ── VARIANTS ──────────────────────────────────────────── */}
                    <div id="edit-variants" className="scroll-mt-24" />
                    <ProductFormSection
                        title="5. Stock and product variants"
                        description="Variants are sellable options like size, color, storage, or style."
                        icon={Boxes}
                    >
                        <div className="flex justify-between items-start">
                            <div>
                                <p className="text-xs text-gray-400 mt-0.5">{totalStock} units across all combinations.</p>
                            </div>
                            <span className="text-xs bg-gray-100 text-gray-500 px-2 py-1 rounded-full">
                            {formData.variants.length} variants
                        </span>
                        </div>

                        <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 px-3 py-2.5 text-xs leading-5 text-indigo-800">
                            <strong>Inventory is tracked separately.</strong> Use Adjust to add or subtract stock on saved variants. Variant metadata is saved with Save changes.
                            <span className="mt-1 block text-indigo-600 lg:hidden">Swipe the table sideways to see all variant fields.</span>
                        </div>
                        {Object.keys(changedStocks).length > 0 && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
                                <span>{Object.keys(changedStocks).length} unsaved variant {Object.keys(changedStocks).length === 1 ? 'edit' : 'edits'}</span>
                                <Button type="submit" disabled={saveDisabled}>Save product changes</Button>
                            </div>
                        )}
                        {incomplete.map(v => (
                            <button key={String(v._id)} type="button" className="block rounded-lg border border-amber-300 px-3 py-2 text-sm" onClick={() => {
                                setRepairId(String(v._id));
                                setNewVariantForm({ attributes: existingAttrNames.map(name => ({ name, value: v.attributes.find(a => a.name === name)?.value || '' })), stock: getDisplayStock(v) });
                                setShowAddVariant(true);
                            }}>
                                Assign combination to {(v.attributes || []).map(a => `${a.name}: ${a.value}`).join(' / ') || 'default variant'} ({getDisplayStock(v)} {Number(getDisplayStock(v)) === 1 ? 'unit' : 'units'})
                            </button>
                        ))}
                        {/* ── Create Entirely New Custom Variant ──────────────────── */}
                        <div className="border rounded-xl overflow-hidden mt-3">
                            <button
                                type="button"
                                aria-expanded={showAddVariant}
                                onClick={() => {
                                    setShowGroup(false);
                                    setShowAddOption(false);
                                    if (repairVariant) {
                                        setRepairId(null);
                                        setNewVariantForm({ attributes: existingAttrNames.map(name => ({ name, value: '' })), stock: 0 });
                                    }
                                    if (!showAddVariant && existingAttrNames.length && newVariantForm.attributes.every(a => !a.name && !a.value)) {
                                        setNewVariantForm(previous => ({ ...previous, attributes: existingAttrNames.map(name => ({ name, value: '' })) }));
                                    }
                                    setShowAddVariant(open => !open);
                                }}
                                className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-emerald-600 hover:bg-emerald-50/60 transition-colors"
                            >
                            <span className="flex items-center gap-1.5">
                                <Plus size={14} /> {repairVariant ? 'Assign existing stock to a combination' : simpleVariant ? 'Name the first variant' : 'Add one combination'}
                            </span>
                                {showAddVariant ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            </button>

                            {showAddVariant && (
                                <div onKeyDown={event => submitVariantPanel(event, handleAddCustomVariant)} className="px-4 pb-4 pt-1 border-t bg-gray-50/40 space-y-3">
                                    <p className="text-xs text-gray-400">
                                        {repairVariant ? `Choose the values for this row. Its SKU and ${getDisplayStock(repairVariant)} units stay with it.` : simpleVariant ? `Give your existing item an option, such as Color / Red. Its SKU and ${getDisplayStock(simpleVariant)} units stay with it. You can then add more options.` : 'Choose or type one value for each option. Stock applies to this combination only. Click Save changes when you’re done.'}
                                    </p>

                                    {newVariantForm.attributes.map((attr, idx) => (
                                        <div key={idx} className="flex gap-2 items-center">
                                            <datalist id={`variant-values-${idx}`}>
                                                {optionValues(attr.name).map(value => <option key={value} value={value} />)}
                                            </datalist>
                                            {existingAttrNames.length > 0 ? <label htmlFor={`variant-value-${idx}`} className="w-1/3 text-sm font-semibold">{attr.name}</label> : <input
                                                className="w-1/2 border rounded-lg px-2 py-1.5 text-sm"
                                                aria-label={`Option name ${idx + 1}`}
                                                placeholder="Attribute (e.g. storage)"
                                                value={attr.name}
                                                onChange={(e) => handleNewVariantAttrChange(idx, 'name', e.target.value)}
                                            />}
                                            <div className="min-w-0 flex-1">
                                            <input
                                                className="w-full border rounded-lg px-2 py-1.5 text-sm"
                                                aria-label={`Value for ${attr.name || "option"}`}
                                                id={`variant-value-${idx}`}
                                                list={`variant-values-${idx}`}
                                                placeholder={existingAttrNames.length ? `Enter a ${attr.name} value` : "Value (e.g. 256GB)"}
                                                value={attr.value}
                                                onChange={(e) => handleNewVariantAttrChange(idx, 'value', e.target.value)}
                                            />
                                            {existingAttrNames.length > 0 && <div className="mt-1 flex flex-wrap gap-1">
                                                {optionValues(attr.name).slice(0, 10).map(value => <button key={value} type="button" aria-pressed={attr.value === value}
                                                    onClick={() => handleNewVariantAttrChange(idx, 'value', value)}
                                                    className="rounded border px-2 py-1 text-xs aria-pressed:bg-indigo-50 aria-pressed:text-indigo-800">{value}</button>)}
                                            </div>}
                                            </div>
                                            {!existingAttrNames.length && <button
                                                type="button"
                                                aria-label={`Remove ${attr.name || "option"}`}
                                                onClick={() => setNewVariantForm(prev => ({...prev, attributes: prev.attributes.filter((_, i) => i !== idx)}))}
                                                disabled={newVariantForm.attributes.length === 1}
                                                className="text-gray-400 hover:text-red-500 disabled:opacity-30"
                                            >
                                                <Trash2 size={16} />
                                            </button>}
                                        </div>
                                    ))}

                                    {!existingAttrNames.length && <button
                                        type="button"
                                        onClick={() => setNewVariantForm(p => ({...p, attributes: [...p.attributes, {name:'', value:''}]}))}
                                        className="text-xs text-indigo-600 font-medium flex items-center gap-1"
                                    >
                                        <Plus size={12} /> Add another attribute to this variant
                                    </button>}

                                    {!simpleVariant && !repairVariant && <div className="pt-2 border-t">
                                        <label className="text-xs font-medium text-gray-500 mb-1 block" htmlFor="combination-stock">Stock for this combination</label>
                                        <input
                                            id="combination-stock" type="number" step="1" min={0}
                                            className="w-32 border rounded-lg px-2 py-1.5 text-sm"
                                            value={newVariantForm.stock}
                                            onChange={(e) => setNewVariantForm(p => ({ ...p, stock: e.target.value }))}
                                        />
                                    </div>}

                                    {pendingCombinationKey && !simpleVariant && (
                                        <p aria-live="polite" className="text-sm text-slate-700">
                                            <strong>{newVariantForm.attributes.map(a => a.value.trim()).join(' / ')}</strong>
                                            {duplicateCombination
                                                ? ' already exists. Use Adjust on its row to change stock, or enter a new option value.'
                                                : ` · ${Number(newVariantForm.stock) || 0} units in this combination`}
                                        </p>
                                    )}

                                    <Button type="button" onClick={handleAddCustomVariant} className="w-full sm:w-auto mt-2 bg-emerald-600 hover:bg-emerald-700">
                                        {repairVariant ? 'Apply combination' : simpleVariant ? 'Use these options' : 'Add combination to product'}
                                    </Button>
                                </div>
                            )}
                        </div>

                        {/* Add a value for a dimension already present on this product. */}
                        {existingAttrNames.length > 0 && <div className="border rounded-xl overflow-hidden mt-4">
                            <button
                                type="button"
                                onClick={() => { setShowGroup(false); setShowAddVariant(false); setShowAddOption(p => !p); }}
                                className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium text-indigo-600 hover:bg-indigo-50/60 transition-colors"
                            >
                            <span className="flex items-center gap-1.5">
                                <Plus size={14} /> Generate multiple combinations
                            </span>
                                {showAddOption ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                            </button>

                            {showAddOption && (
                                <div onKeyDown={event => submitVariantPanel(event, handleAddOption)} className="px-4 pb-4 pt-1 border-t bg-gray-50/40 space-y-3">
                                    <p className="text-xs text-gray-400">
                                        Choose an option group and enter a value to generate its missing combinations. {optionRowCount > 0 && `This saves ${optionRowCount} new variant${optionRowCount === 1 ? '' : 's'} immediately with ${Number(addOptionForm.defaultStock) || 0} units each.`}
                                    </p>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        <div className="space-y-1">
                                            <label className="text-xs font-medium text-gray-500">Attribute</label>
                                            <select
                                                value={addOptionForm.name}
                                                onChange={(e) => setAddOptionForm(p => ({ ...p, name: e.target.value }))}
                                                className="w-full border rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white"
                                            >
                                                <option value="">Select…</option>
                                                {existingAttrNames.map(n => (
                                                    <option key={n} value={n}>{n}</option>
                                                ))}
                                            </select>
                                        </div>

                                        <div className="space-y-1">
                                            <label className="text-xs font-medium text-gray-500">New value</label>
                                            <input
                                                className="w-full border rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                placeholder="e.g. red"
                                                value={addOptionForm.option}
                                                onChange={(e) => setAddOptionForm(p => ({ ...p, option: e.target.value }))}
                                            />
                                        </div>

                                        <div className="space-y-1">
                                            <label className="text-xs font-medium text-gray-500">Default stock</label>
                                            <input
                                                type="number" step="any" min={0}
                                                className="w-full border rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                value={addOptionForm.defaultStock}
                                                onChange={(e) => setAddOptionForm(p => ({ ...p, defaultStock: e.target.value }))}
                                            />
                                        </div>
                                    </div>

                                    <Button type="button" onClick={handleAddOption} isLoading={isAddingOption} disabled={isBusy} className="w-full sm:w-auto">
                                        Add Option
                                    </Button>
                                </div>
                            )}
                        </div>}

                        {existingAttrNames.length < 5 && <div className="rounded-xl border">
                            <button type="button" aria-expanded={showGroup} className="flex w-full items-center gap-2 px-4 py-3 text-sm font-semibold text-indigo-700"
                                onClick={() => { setShowGroup(open => !open); setShowAddOption(false); setShowAddVariant(false); }}>
                                <Plus size={14} /> Add new option group
                            </button>
                            {showGroup && <div onKeyDown={event => submitVariantPanel(event, handleAddGroup)} className="space-y-3 border-t p-4">
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <label className="text-sm">Group name<input className="admin-input mt-1" placeholder="e.g. Finish" maxLength={50} value={group.name} onChange={e => setGroup({ ...group, name: e.target.value })} /></label>
                                    <label className="text-sm">Value for existing stock<input className="admin-input mt-1" placeholder="e.g. Matte" maxLength={80} value={group.existing} onChange={e => setGroup({ ...group, existing: e.target.value })} /></label>
                                    <label className="text-sm">Additional values (comma-separated)<input className="admin-input mt-1" placeholder="e.g. Glossy, Satin" value={group.additional} onChange={e => setGroup({ ...group, additional: e.target.value })} /></label>
                                    {extraValues.length > 0 && <label className="text-sm">Stock per new combination<input className="admin-input mt-1" type="number" min="0" step="1" value={group.stock} onChange={e => setGroup({ ...group, stock: e.target.value })} /></label>}
                                </div>
                                <p aria-live="polite" className="text-sm text-slate-600">{compatible.length} existing combinations keep their stock{group.existing.trim() && ` under “${group.existing.trim()}”`}. This creates {compatible.length * extraValues.length} new combinations with {Number(group.stock) || 0} units each.</p>
                                <Button type="button" disabled={isBusy} onClick={handleAddGroup}>Save option group</Button>
                            </div>}
                        </div>}

                        {/* Fast mobile editor; all advanced fields remain available below. */}
                        <div className="space-y-3 lg:hidden">
                            {formData.variants.map(variant => {
                                const vid = String(variant._id || variant._tempId);
                                const newVariant = Boolean(variant._tempId);
                                return (
                                    <div key={vid} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <p className="flex flex-wrap gap-1 text-sm font-bold text-slate-900">
                                                    {(variant.attributes || []).length ? variant.attributes.map(attribute => `${attribute.name}: ${attribute.value}`).join(' · ') : 'Default variant'}
                                                </p>
                                                <p className="mt-1 text-xs text-slate-500">{newVariant ? 'New · saved with this product' : 'Existing · stock tracked separately'}</p>
                                            </div>
                                            <button type="button" aria-label={`Remove variant ${vid}`} disabled={isBusy || formData.variants.length <= 1} onClick={() => handleRemoveVariant(vid)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"><Trash2 size={16}/></button>
                                        </div>
                                        <div className="grid grid-cols-2 gap-3">
                                            <label className="block min-w-0 text-xs font-semibold text-slate-600">SKU
                                                <input value={variant.sku || ''} onChange={event => handleVariantFieldChange(vid, 'sku', event.target.value.toUpperCase())} placeholder="SKU" className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none" />
                                            </label>
                                            <label className="block min-w-0 text-xs font-semibold text-slate-600">Price override
                                                <input type="number" step="any" min="0" value={variant.pricing?.price ?? variant.priceOverride ?? ''} onChange={event => handleVariantFieldChange(vid, 'price', event.target.value)} placeholder={String(formData.pricing.sellingPrice || 0)} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none" />
                                            </label>
                                            <label className="block min-w-0 text-xs font-semibold text-slate-600">Status
                                                <select value={variant.status || (variant.isActive === false ? 'draft' : 'active')} onChange={event => handleVariantFieldChange(vid, 'status', event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none">
                                                    <option value="active">Active</option><option value="draft">Draft</option><option value="archived">Archived</option>
                                                </select>
                                            </label>
                                            <div className="min-w-0 text-xs font-semibold text-slate-600">Stock
                                                {newVariant ? <input aria-label="Initial variant stock" type="number" step="any" min="0" value={getDisplayStock(variant)} onChange={event => handleStockChange(vid, event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none" />
                                                    : <div className="mt-1.5 flex min-h-10 items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 text-sm"><strong className="text-slate-800">{getDisplayStock(variant)}</strong><button type="button" disabled={isBusy} onClick={event => openStockAdjustment(variant, event)} className="font-semibold text-indigo-700 disabled:opacity-50">Adjust</button></div>}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                            <button type="button" aria-expanded={showVariantTable} onClick={() => setShowVariantTable(previous => !previous)}
                                    className="flex w-full min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-semibold text-slate-700 hover:border-indigo-200 hover:bg-indigo-50">
                                {showVariantTable ? <ChevronUp size={16}/> : <ChevronDown size={16}/>} {showVariantTable ? 'Hide' : 'Show'} advanced variant fields
                            </button>
                        </div>
                        {/* Full editor: desktop table / optional advanced settings on mobile. */}
                        <div tabIndex={0} role="region" aria-label="Scrollable variant editor" className={`${showVariantTable ? '' : 'hidden'} lg:block rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500`}>
                            <table className="min-w-[1340px] w-full text-sm">
                                <thead className="bg-slate-50 text-slate-500 text-[11px] font-semibold uppercase tracking-wide">
                                <tr>
                                    <th className="text-left px-4 py-2.5 font-medium">Combination</th>
                                    <th className="text-left px-3 py-2.5 font-medium w-32">SKU</th>
                                    <th className="text-right px-3 py-2.5 font-medium w-28">Price</th>
                                    <th className="text-right px-3 py-2.5 font-medium w-28">Compare</th>
                                    <th className="text-right px-3 py-2.5 font-medium w-28">Cost</th>
                                    <th className="text-right px-3 py-2.5 font-medium w-24">Stock</th>
                                    <th className="text-right px-3 py-2.5 font-medium w-24">Low</th>
                                    <th className="text-left px-3 py-2.5 font-medium w-32">Barcode</th>
                                    <th className="text-right px-3 py-2.5 font-medium w-24">Weight</th>
                                    <th className="text-left px-3 py-2.5 font-medium w-36">Dimensions</th>
                                    <th className="text-left px-3 py-2.5 font-medium w-44">Image URL</th>
                                    <th className="text-left px-3 py-2.5 font-medium w-28">Status</th>
                                    <th className="text-center px-3 py-2.5 font-medium w-20">Tax</th>
                                    <th className="w-10" />
                                </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100">
                                {formData.variants.map((v) => {
                                    const vid        = v._id?.toString() || v._tempId;
                                    const isModified = changedStocks[vid] !== undefined;
                                    const isNew      = !!v._tempId;

                                    return (
                                        <tr key={vid} className={`transition-colors hover:bg-indigo-50/30 ${isNew ? 'bg-emerald-50/40' : ''}`}>
                                            <td className="sticky left-0 z-[1] border-r border-slate-100 bg-white px-4 py-2.5 shadow-[4px_0_8px_-8px_rgba(15,23,42,0.2)]">
                                                <div className="flex flex-wrap gap-2 items-center">
                                                    {v.attributes?.map(a => (
                                                        <span key={a.name} className="text-gray-700">
                                                        <span className="text-gray-400 text-xs mr-0.5">{a.name}:</span>
                                                        <span className="font-medium">{a.value}</span>
                                                    </span>
                                                    ))}
                                                    {isNew && <span className="text-[10px] bg-green-100 text-green-700 px-1.5 py-0.5 rounded uppercase font-bold">New</span>}
                                                </div>
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <input
                                                    value={v.sku || ''}
                                                    onChange={(e) => handleVariantFieldChange(vid, 'sku', e.target.value.toUpperCase())}
                                                    placeholder="SKU"
                                                    className="w-full border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                />
                                            </td>
                                            <td className="px-3 py-2.5 text-right">
                                                <input
                                                    type="number" step="any" min={0}
                                                    value={v.pricing?.price ?? v.priceOverride ?? ''}
                                                    onChange={(e) => handleVariantFieldChange(vid, 'price', e.target.value)}
                                                    placeholder={formData.pricing.sellingPrice}
                                                    className="w-full text-right border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                />
                                            </td>
                                            <td className="px-3 py-2.5 text-right">
                                                <input
                                                    type="number" step="any" min={0}
                                                    value={v.pricing?.compareAtPrice ?? ''}
                                                    onChange={(e) => handleVariantFieldChange(vid, 'compareAtPrice', e.target.value)}
                                                    placeholder="0"
                                                    className="w-full text-right border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                />
                                            </td>
                                            <td className="px-3 py-2.5 text-right">
                                                <input
                                                    type="number" step="any" min={0}
                                                    value={v.pricing?.costPrice ?? ''}
                                                    onChange={(e) => handleVariantFieldChange(vid, 'costPrice', e.target.value)}
                                                    placeholder={formData.pricing.buyingPrice}
                                                    className="w-full text-right border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                />
                                            </td>
                                            <td className="px-3 py-2.5 text-right">
                                                {isNew ? (
                                                    <input
                                                        type="number" step="any" min={0}
                                                        value={getDisplayStock(v)}
                                                        onChange={(e) => handleStockChange(vid, e.target.value)}
                                                        className={`w-20 text-right border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 transition-colors ${
                                                            isModified ? 'border-amber-300 bg-amber-50/60' : ''
                                                        }`}
                                                    />
                                                ) : (
                                                    <div className="flex items-center justify-end gap-2">
                                                        <span className="font-semibold text-slate-800">{getDisplayStock(v)}</span>
                                                        <button
                                                            type="button"
                                                            onClick={(event) => openStockAdjustment(v, event)}
                                                            disabled={isBusy}
                                                            className="rounded-lg border border-indigo-100 px-2 py-1 text-xs font-bold text-indigo-700 hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-60"
                                                        >
                                                            {stockSubmittingId === vid ? 'Saving...' : 'Adjust'}
                                                        </button>
                                                    </div>
                                                )}
                                            </td>
                                            <td className="px-3 py-2.5 text-right">
                                                <input
                                                    type="number" step="any" min={0}
                                                    value={v.inventory?.lowStockThreshold ?? formData.lowStockThreshold ?? 5}
                                                    onChange={(e) => handleVariantFieldChange(vid, 'lowStockThreshold', e.target.value)}
                                                    className="w-full text-right border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                />
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <input
                                                    value={v.barcode || ''}
                                                    onChange={(e) => handleVariantFieldChange(vid, 'barcode', e.target.value)}
                                                    placeholder="Barcode"
                                                    className="w-full border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                />
                                            </td>
                                            <td className="px-3 py-2.5 text-right">
                                                <input
                                                    type="number" step="any" min={0}
                                                    value={v.weight ?? ''}
                                                    onChange={(e) => handleVariantFieldChange(vid, 'weight', e.target.value)}
                                                    placeholder="kg"
                                                    className="w-full text-right border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                />
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <div className="grid grid-cols-3 gap-1">
                                                    {['length', 'width', 'height'].map(field => (
                                                        <input
                                                            key={field}
                                                            type="number" step="any"
                                                            min={0}
                                                            value={v.dimensions?.[field] ?? ''}
                                                            onChange={(e) => handleVariantFieldChange(vid, field, e.target.value)}
                                                            placeholder={field[0].toUpperCase()}
                                                            className="w-full border rounded-lg px-1.5 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                        />
                                                    ))}
                                                </div>
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <input
                                                    value={v.image || ''}
                                                    onChange={(e) => handleVariantFieldChange(vid, 'image', e.target.value)}
                                                    placeholder="https://..."
                                                    className="w-full border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                />
                                            </td>
                                            <td className="px-3 py-2.5">
                                                <select
                                                    value={v.status || (v.isActive === false ? 'draft' : 'active')}
                                                    onChange={(e) => handleVariantFieldChange(vid, 'status', e.target.value)}
                                                    className="w-full border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white"
                                                >
                                                    <option value="active">Active</option>
                                                    <option value="draft">Draft</option>
                                                    <option value="archived">Archived</option>
                                                </select>
                                            </td>
                                            <td className="px-3 py-2.5 text-center">
                                                <input
                                                    type="checkbox"
                                                    checked={v.tax?.taxable !== false}
                                                    onChange={(e) => handleVariantFieldChange(vid, 'taxable', e.target.checked)}
                                                    className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-300"
                                                />
                                            </td>
                                            <td className="px-2 py-2.5 text-center">
                                                <button
                                                    type="button"
                                                    onClick={() => handleRemoveVariant(vid)}
                                                    disabled={formData.variants.length <= 1 || isBusy}
                                                    className="text-gray-300 hover:text-red-500 disabled:opacity-20 transition-colors"
                                                    title="Remove this sellable option from the product"
                                                >
                                                    <Trash2 size={14} />
                                                </button>
                                            </td>
                                        </tr>
                                    );
                                })}
                                </tbody>
                            </table>
                        </div>



                    </ProductFormSection>

                    {/* ── FEATURES / SPECS / COMMENTS ───────────────────────── */}
                    <div id="edit-details" className="scroll-mt-24" />
                    {['features', 'specifications', 'comments'].map((type, index) => (
                        <ProductFormSection
                            key={type}
                            title={`${6 + index}. ${type === 'features' ? 'Why customers should buy this' : type === 'specifications' ? 'Specifications' : 'Extra notes'}`}
                            description={type === 'features' ? 'Add short product benefits and explain why each one matters to the customer.' : type === 'specifications' ? 'Technical details like material, size, model, or warranty.' : 'Customer-facing care, storage, sizing, or styling notes shown on the product page.'}
                            icon={type === 'features' ? ListChecks : type === 'specifications' ? FileText : Search}
                            actions={(
                                <button
                                    type="button" onClick={() => addKV(type)}
                                    className="text-indigo-600 text-sm flex items-center gap-1 hover:text-indigo-700"
                                >
                                    <Plus size={14} /> Add
                                </button>
                            )}
                        >
                            <div className="flex justify-between items-center">
                                <div>
                                    <h2 className="font-semibold text-gray-700">{type === 'features' ? 'Customer benefits' : type === 'comments' ? 'Extra notes' : type}</h2>
                                    <p className="text-xs text-gray-500 mt-1">
                                        {type === 'features' ? 'Use a short point on the left and a convincing customer-focused reason on the right.' : type === 'specifications' ? 'Technical details like material, size, model, or warranty.' : 'Customer-facing care, storage, sizing, or styling notes shown on the product page.'}
                                    </p>
                                </div>
                            </div>
                            {formData[type].map((item, i) => (
                                <div key={i} className={type === 'features'
                                    ? 'grid gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 sm:grid-cols-[minmax(0,0.35fr)_minmax(0,0.65fr)_auto]'
                                    : 'grid grid-cols-1 gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 sm:grid-cols-[minmax(0,0.35fr)_minmax(0,0.65fr)_auto]'
                                }>
                                    <label className="block text-xs font-bold text-slate-600">
                                        {type === 'features' ? 'Point' : 'Title'}
                                        <input
                                            className="mt-1 w-full border rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                            placeholder={type === 'features' ? 'e.g. Design' : 'Title'}
                                            value={type === 'features' ? (item.point ?? item.title ?? '') : (item.title ?? '')}
                                            onChange={(e) => handleKVChange(type, i, type === 'features' ? 'point' : 'title', e.target.value)}
                                            maxLength={type === 'features' ? 50 : 100}
                                        />
                                    </label>
                                    <label className="block text-xs font-bold text-slate-600">
                                        {type === 'features' ? 'Why it matters' : 'Value'}
                                        {type === 'features' ? (
                                            <textarea
                                                className="mt-1 min-h-20 w-full resize-y border rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                placeholder="e.g. Engraved traditional detailing creates an elegant festive look."
                                                value={item.reason ?? item.value ?? ''}
                                                onChange={(e) => handleKVChange(type, i, 'reason', e.target.value)}
                                                maxLength={220}
                                            />
                                        ) : (
                                            <input
                                                className="mt-1 w-full border rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                placeholder="Value"
                                                value={item.value}
                                                onChange={(e) => handleKVChange(type, i, 'value', e.target.value)}
                                            />
                                        )}
                                    </label>
                                    <button
                                        type="button" onClick={() => removeKV(type, i)}
                                        className="self-end rounded-lg p-2 text-gray-300 transition-colors hover:bg-red-50 hover:text-red-500"
                                        aria-label={`Remove ${type === 'features' ? 'selling point' : 'row'} ${i + 1}`}
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                </div>
                            ))}
                            {formData[type].length === 0 && (
                                <p className="text-xs text-gray-400">Nothing added yet. Add details if they help shoppers decide.</p>
                            )}
                        </ProductFormSection>
                    ))}

                    <div className="rounded-xl border border-dashed border-slate-200 bg-white p-4 text-xs leading-5 text-slate-500">
                        Review your edits and click <strong>Save changes</strong> below. Stock adjustments and removal of existing variants take effect immediately.
                    </div>
                </div>

                <div className="min-w-0 space-y-4">
                    <ReadinessChecklist items={readinessItems} title="Product health" />
                    <SeoHealthCard
                        title="Product SEO score"
                        score={productSeoHealth.score}
                        tasks={productSeoHealth.tasks}
                        description={`This product SEO score is ${productSeoHealth.score}/100. Fix missing basics before publishing.`}
                    />
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-500 shadow-sm">
                        <p className="font-black text-slate-950">Seller note</p>
                        <p className="mt-2">
                            Changes to price, variant details, and status affect the live storefront after you click Save changes. Existing stock changes are saved through Adjust stock.
                        </p>
                    </div>
                </div>

                </fieldset>
            </form>

            <div className="sticky bottom-3 z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 px-4 py-3 shadow-[0_15px_50px_rgba(15,23,42,0.16)] backdrop-blur-xl sm:px-5">
                {saveUncertain ? <div role="alert" className="min-w-0 flex-1 basis-80 text-sm text-amber-900">
                    <p className="font-semibold">We couldn’t confirm whether your changes were saved.</p>
                    <p>Copy any edits you want to keep, then reload to check the saved product before editing again.</p>
                    <button type="button" className="min-h-9 font-bold text-indigo-700 underline" onClick={() => window.location.reload()}>Reload product</button>
                </div> : <div className="min-w-0">
                    <p aria-live="polite" className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                        {isDirty ? <Clock3 size={16} className="text-amber-500" /> : <Check size={16} className="text-emerald-600" />}
                        {isSubmitting && uploadedPhotos < newImageFiles.length ? 'Finishing photo uploads…'
                            : isDirty ? 'You have unsaved changes' : 'No pending changes'}
                    </p>
                    <p className="hidden text-xs text-slate-500 sm:block">Existing stock adjustments save separately.</p>
                </div>}
                <div className="flex items-center gap-2">
                    <button type="button" onClick={handleCancel} disabled={isBusy} className="min-h-10 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Cancel</button>
                    <button type="submit" form="edit-product-form" disabled={saveDisabled}
                            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">
                        {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                        {isSubmitting ? 'Saving…' : 'Save changes'}
                    </button>
                </div>
            </div>

            {adjustingVariantId && (() => {
                const variant = formData.variants.find(item => String(item._id) === adjustingVariantId);
                const stock = Number(variant?.stock ?? variant?.inventory?.stock ?? 0);
                const quantity = Number(adjustQuantity);
                const nextStock = stockMode === 'set' && adjustQuantity !== '' ? quantity : stock + quantity;
                return (
                    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[3px]" onMouseDown={event => { if (event.target === event.currentTarget && !stockSubmittingId) setAdjustingVariantId(null); }}>
                        <div role="dialog" aria-modal="true" aria-labelledby="edit-stock-heading" className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
                            <form onSubmit={handleAdjustExistingStock} className="space-y-5 p-5 sm:p-6">
                                <div className="flex items-start justify-between gap-3">
                                    <div>
                                        <h2 id="edit-stock-heading" className="text-lg font-bold text-slate-900">Adjust inventory</h2>
                                        <p className="mt-1 text-sm text-slate-500">{variant?.attributes?.map(attr => attr.value).join(' / ') || formData.title}{variant?.sku ? ` · ${variant.sku}` : ''}</p>
                                    </div>
                                    <button type="button" aria-label="Close stock adjustment" onClick={() => setAdjustingVariantId(null)} disabled={Boolean(stockSubmittingId)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"><X size={18} /></button>
                                </div>
                                <label className="block text-sm font-semibold text-slate-700">Stock action
                                    <select value={stockMode} onChange={event => { setStockMode(event.target.value); setAdjustQuantity(''); }} className="admin-input mt-2">
                                        <option value="adjust">Add or remove units</option>
                                        <option value="set">Set counted stock</option>
                                    </select>
                                </label>
                                <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm">
                                    <div><span className="text-slate-500">Current stock</span><p className="mt-1 text-2xl font-bold text-slate-900">{stock}</p></div>
                                    <div><span className="text-slate-500">After adjustment</span><p className={`mt-1 text-2xl font-bold ${nextStock < 0 ? 'text-red-600' : 'text-indigo-700'}`}>{nextStock}</p></div>
                                </div>
                                <label className="block text-sm font-semibold text-slate-700">
                                    {stockMode === 'set' ? 'Counted quantity' : 'Adjustment amount'}
                                    <input ref={stockInputRef} type="number" step="1" required value={adjustQuantity} onChange={event => setAdjustQuantity(event.target.value)} min={stockMode === 'set' ? 0 : undefined} placeholder={stockMode === 'set' ? 'e.g. 8' : 'e.g. +10 or -2'}
                                           className="mt-2 block min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
                                    <span className="mt-1 block text-xs font-normal text-slate-500">{stockMode === 'set' ? 'Enter the total units you counted. Confirming saves the change immediately.' : 'Use a positive number to restock, or a negative number to reduce stock.'}</span>
                                </label>
                                <label className="block text-sm font-semibold text-slate-700">
                                    Note <span className="font-normal text-slate-400">· optional</span>
                                    <input value={adjustNote} maxLength={160} onChange={event => setAdjustNote(event.target.value)} placeholder="Reason for the adjustment"
                                           className="mt-2 block min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
                                </label>
                                <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                                    <button type="button" disabled={Boolean(stockSubmittingId)} onClick={() => setAdjustingVariantId(null)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Cancel</button>
                                    <button type="submit" disabled={Boolean(stockSubmittingId) || !adjustQuantity || !Number.isSafeInteger(quantity) || nextStock === stock || nextStock < (variant?.inventory?.reservedStock ?? 0)}
                                            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">
                                        {stockSubmittingId ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Confirm stock movement
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                );
            })()}
        </div>
    );
};

export default EditProduct;
