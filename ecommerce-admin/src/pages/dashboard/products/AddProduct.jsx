import { productPricing, preventAccidentalSubmit } from '../../../utils/productPricing.js';
import { useState, useMemo, useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { Boxes, DollarSign, FileText, ListChecks, PackagePlus, Plus, Search, Trash2, X, Image as ImageIcon, Video, Eye } from 'lucide-react';
import API from '../../../api/api';
import { useProductSubmissions } from '../../../context/ProductSubmissionContext.jsx';
import { productSubmissionScope } from '../../../services/productSubmissionManager.js';
import ProductQuotaNotice from '../../../components/products/ProductQuotaNotice.jsx';
import { inspectRecovery, normalizeSubmission, validProductId } from '../../../services/productSubmissionRecovery.js';
import { productFormDraftStore, productSubmissionStore } from '../../../services/productSubmissionStore.js';
import { productImageLimit, mergeProductFiles, toPublishInstant, MAX_VARIANTS, productOptionsState, firstListedPrice, productTagError, productImageSources } from '../../../utils/productEditor.js';
import { useProductImagePreviews } from '../../../hooks/useProductImagePreviews.js';
import { useProductDraftPhotos } from '../../../hooks/useProductDraftPhotos.js';
import { hasStaffPermission } from '../../../utils/staffPermissions.js';
import Input from '../../../components/ui/Input';
import Button from '../../../components/ui/Button';
import {
    ImageEmptyState,
    ProductFormSection,
    ReadinessChecklist,
    SellerHint
} from '../../../components/products/ProductFormUX.jsx';
import ProductAiAssistant from '../../../components/products/ProductAiAssistant.jsx';
import SellerFactsEditor from '../../../components/products/SellerFactsEditor.jsx';
import { useAuth } from '../../../context/AuthContext.jsx';
import { useProductSeoShop } from '../../../hooks/useProductSeoShop.js';
import ProductSeoFields, { ProductSlugField, ProductCoverNotice } from '../../../components/products/ProductSeoFields.jsx';
import { SeoHealthCard } from '../../../components/seo/SeoPreview.jsx';
import { hasFeature } from '../../../utils/featureAccess.js';
import { PRODUCT_FIELD_LIMITS, scoreProductSeo } from '../../../utils/seoHealth.js';
import { blankSellerFacts } from '../../../utils/sellerFacts.js';
import {
    MAX_SELLING_POINTS,
    hasIncompleteKeyValueRow,
    hasIncompleteSellingPoint,
    normalizeKeyValueRows,
    normalizeSellingPointRows
} from '../../../utils/productContentRows.js';

// ── Pure helpers (mirrors backend variantMatrix.js) ───────────────────────────

function cartesian(attrs) {
    if (!attrs.length) return [[]];
    const [first, ...rest] = attrs;
    const tail = cartesian(rest);
    return first.options.flatMap(opt =>
        tail.map(combo => [{ name: first.name, value: opt }, ...combo])
    );
}

function combinationKey(combo) {
    return JSON.stringify(combo.map(a => a.value));
}

// ─────────────────────────────────────────────────────────────────────────────

const AddProductForm = ({ recovery, localDraft, readOnly = false }) => {
    const navigate   = useNavigate();
    const { manager } = useProductSubmissions();
    const submissionLock = useRef(false);
    const restored = recovery?.snapshot || localDraft?.snapshot;
    const [draftMediaId] = useState(() => restored?.draftMediaId || crypto.randomUUID());
    const [draftError, setDraftError] = useState('');
    const [storedSnapshot, setStoredSnapshot] = useState(null);
    const draftFinalized = useRef(false);
    const { user } = useAuth();
    const seoShop = useProductSeoShop(user);
    const [checkedAccess, setCheckedAccess] = useState(null);
    const planAccess = checkedAccess || user?.planAccess;
    const quotaState = !checkedAccess && recovery?.kind === 'plan' && planAccess?.productQuotaState === 'ready'
        ? 'review' : planAccess?.productQuotaState;
    const waitingForQuota = ['pending', 'failed', 'review'].includes(quotaState);
    const [checkingQuota, setCheckingQuota] = useState(false);
    const checkQuota = async () => {
        if (checkingQuota) return;
        setCheckingQuota(true);
        try {
            const { data } = await API.get('/auth/me');
            if (!manager.active || !manager.scope || productSubmissionScope(data.user) !== manager.scope) {
                throw new Error('Session changed');
            }
            setCheckedAccess(data.user.planAccess);
            if (data.user.planAccess?.productQuotaState === 'ready') toast.success('Product limits updated. Review your draft and save.');
        } catch {
            toast.error('Could not check product limits. Keep the form open and try again.');
        } finally {
            setCheckingQuota(false);
        }
    };
    const [isLoading, setIsLoading] = useState(false);
    const imageLimit = productImageLimit(planAccess?.limits?.imagesPerProduct);
    const canManageStock = hasStaffPermission(user, 'inventoryManage');
    const canSchedulePublishing = hasFeature(user, 'scheduledProductPublishing') && hasStaffPermission(user, 'productsSchedule');

    // Multi-media states
    const [imageFiles, setImageFiles] = useState(restored?.imageFiles || []);
    const [videoFiles, setVideoFiles] = useState(restored?.videoFiles || []);
    const [coverImageIndex, setCoverImageIndex] = useState(restored?.coverImageIndex || 0);
    const [collections, setCollections] = useState([]);
    const [selectedCollections, setSelectedCollections] = useState(restored?.selectedCollections || []);

    // ── Scalar fields ─────────────────────────────────────────────────────────
    const [formData, setFormData] = useState(restored?.formData || {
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
        pricing:        { buyingPrice: '', sellingPrice: '', discount: 0 },
        features:       [],
        specifications: [],
        comments:       [],
        sellerFacts:    blankSellerFacts()
    });

    // ── Variant matrix state ──────────────────────────────────────────────────
    const [attributes,    setAttributes]    = useState(restored?.attributes || [{ name: '', options: [] }]);
    const [optionInputs,  setOptionInputs]  = useState(restored?.optionInputs || ['']);
    const [enteredStock, setDefaultStock]  = useState(restored?.defaultStock ?? 0);
    const [enteredOverrides, setStockOverrides] = useState(restored?.stockOverrides || {});
    const defaultStock = canManageStock ? enteredStock : 0;
    const stockOverrides = useMemo(() => canManageStock ? enteredOverrides : {}, [canManageStock, enteredOverrides]);
    const [variantDetails, setVariantDetails] = useState(restored?.variantDetails || {});
    const photoQueue = useProductDraftPhotos(manager.scope, draftMediaId, imageFiles, !readOnly);
    const uploadedPhotos = imageFiles.filter(file => photoQueue.status(file)?.state === 'ready').length;
    const formSnapshot = useMemo(() => ({
        draftMediaId, formData, imageFiles, videoFiles, coverImageIndex, selectedCollections,
        attributes, optionInputs, defaultStock, stockOverrides, variantDetails
    }), [draftMediaId, formData, imageFiles, videoFiles, coverImageIndex, selectedCollections,
        attributes, optionInputs, defaultStock, stockOverrides, variantDetails]);
    const [initialSnapshot] = useState(formSnapshot);
    const dirty = Boolean(localDraft || formSnapshot !== initialSnapshot);

    useEffect(() => {
        if (recovery || readOnly || !dirty || draftFinalized.current) return;
        const save = () => {
            if (!draftFinalized.current) productFormDraftStore.put({
                scope: manager.scope, id: draftMediaId, snapshot: formSnapshot
            }).then(() => {
                setStoredSnapshot(formSnapshot);
                setDraftError('');
            }).catch(() => setDraftError('Draft recovery could not be saved on this device. Keep this page open or try saving again.'));
        };
        const timer = setTimeout(save, 250);
        const onVisibilityChange = () => { if (document.visibilityState === 'hidden') save(); };
        document.addEventListener('visibilitychange', onVisibilityChange);
        window.addEventListener('pagehide', save);
        return () => {
            clearTimeout(timer);
            document.removeEventListener('visibilitychange', onVisibilityChange);
            window.removeEventListener('pagehide', save);
        };
    }, [recovery, readOnly, dirty, manager.scope, draftMediaId, formSnapshot]);

    const saveLocalDraft = async () => {
        try {
            await productFormDraftStore.put({ scope: manager.scope, id: draftMediaId, snapshot: formSnapshot });
            setStoredSnapshot(formSnapshot);
            setDraftError('');
            toast.success('Draft saved on this device.');
        } catch {
            setDraftError('Draft recovery could not be saved on this device. Keep this page open or try saving again.');
        }
    };

    const discardLocalDraft = async () => {
        if (!window.confirm('Discard this draft and its saved form details?')) return;
        draftFinalized.current = true;
        try {
            await productFormDraftStore.clear(manager.scope, draftMediaId);
            navigate(`/dashboard/products/add?fresh=${crypto.randomUUID()}`, { replace: true });
        } catch {
            draftFinalized.current = false;
            setDraftError('The draft could not be discarded. Try again.');
        }
    };

    useEffect(() => {
        if (readOnly || draftFinalized.current || (!recovery && (!dirty || storedSnapshot === formSnapshot))) return undefined;
        const warn = event => { event.preventDefault(); event.returnValue = ''; };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [readOnly, recovery, dirty, storedSnapshot, formSnapshot, isLoading]);

    // ── Derived ───────────────────────────────────────────────────────────────
    const { validAttrs, count: combinationCount, error: optionError } = useMemo(
        () => productOptionsState(attributes),
        [attributes]
    );
    const combinations = useMemo(
        () => (validAttrs.length > 0 && combinationCount <= MAX_VARIANTS ? cartesian(validAttrs) : []),
        [validAttrs, combinationCount]
    );

    const { finalPrice, profit, error: priceError, losses } = useMemo(
        () => productPricing(formData.pricing, combinations.map(combo => variantDetails[combinationKey(combo)] || {})),
        [formData.pricing, combinations, variantDetails]
    );
    const readinessItems = [
        { label: 'Product title added', done: Boolean(formData.title.trim()), helper: 'Use a clear name customers would search for.' },
        { label: 'Category selected', done: Boolean(formData.category.trim()), helper: 'Categories help filters and storefront sections.' },
        { label: 'Selling price added', done: Number(formData.pricing.sellingPrice) > 0, helper: 'This is the price customers see.' },
        { label: 'At least one image added', done: imageFiles.length > 0, helper: 'Choose the photo shoppers will see first.' },
        { label: 'Image alt text added', done: Boolean(formData.imageAltText.trim()), helper: 'Describe the product image for search engines and accessibility.' },
        ...(canManageStock ? [{ id: 'stock', label: 'Stock added', done: combinations.length ? combinations.some(combo => Number(stockOverrides[combinationKey(combo)] ?? defaultStock) > 0) : Number(defaultStock) > 0, helper: 'Stock lets customers buy without overselling.' }] : []),
        { label: 'Description written', done: Boolean(formData.description.trim()), helper: 'Explain benefits, usage, and what comes in the box.' },
        { id: 'publication', label: 'Ready to publish', done: formData.status === 'Published', helper: 'Draft products stay hidden from shoppers.' }
    ];
    const productSeoHealth = useMemo(() => scoreProductSeo({
        product: { ...formData, defaultStock, collections: selectedCollections },
        hasImage: imageFiles.length > 0
    }), [defaultStock, formData, imageFiles.length, selectedCollections]);
    const imagePreviews = useProductImagePreviews(imageFiles);
    const variantImageCount = productImageSources({ variants: combinations.map(combo => variantDetails[combinationKey(combo)] || {}) }).length;
    const imageUsage = imageFiles.length + variantImageCount;
    const previewImageUrl = imagePreviews[coverImageIndex]?.url || imagePreviews[0]?.url || null;

    useEffect(() => {
        let isMounted = true;

        const fetchCollections = async () => {
            try {
                const { data } = await API.get('/admin/collections');
                if (isMounted) setCollections(data.data || []);
            } catch (error) {
                console.warn('Failed to load collections', error);
            }
        };

        fetchCollections();

        return () => {
            isMounted = false;
        };
    }, []);

    // ── Attribute dimension handlers ──────────────────────────────────────────

    const setAttrName = (i, name) => {
        const updated = [...attributes];
        updated[i] = { ...updated[i], name: name.toLowerCase() };
        setAttributes(updated);
    };

    const addAttribute = () => {
        if (attributes.length >= 5) { toast.error('Use up to 5 variant attributes.'); return; }
        setAttributes([...attributes, { name: '', options: [] }]);
        setOptionInputs([...optionInputs, '']);
    };

    const removeAttribute = (i) => {
        if (attributes.length === 1) return;
        setAttributes(attributes.filter((_, idx) => idx !== i));
        setOptionInputs(optionInputs.filter((_, idx) => idx !== i));
    };

    const commitOption = (attrIdx, raw) => {
        const val = raw.trim();
        if (!val) return;
        const updated = [...attributes];
        if (updated[attrIdx].options.length >= 50) { toast.error('Use up to 50 values per attribute.'); return; }
        if (updated[attrIdx].options.some(option => option.toLowerCase() === val.toLowerCase())) {
            const inputs = [...optionInputs];
            inputs[attrIdx] = '';
            setOptionInputs(inputs);
            return;
        }
        updated[attrIdx] = { ...updated[attrIdx], options: [...updated[attrIdx].options, val] };
        setAttributes(updated);
        const inputs = [...optionInputs];
        inputs[attrIdx] = '';
        setOptionInputs(inputs);
    };

    const removeOption = (attrIdx, optVal) => {
        const updated = [...attributes];
        updated[attrIdx] = {
            ...updated[attrIdx],
            options: updated[attrIdx].options.filter(o => o !== optVal)
        };
        setAttributes(updated);
    };

    const handleOptionKeyDown = (e, attrIdx) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            commitOption(attrIdx, optionInputs[attrIdx]);
        }
        if (e.key === 'Backspace' && optionInputs[attrIdx] === '') {
            const opts = attributes[attrIdx].options;
            if (opts.length > 0) removeOption(attrIdx, opts[opts.length - 1]);
        }
    };

    // ── Stock override handlers ───────────────────────────────────────────────

    const getStock = (combo) => {
        const key = combinationKey(combo);
        return stockOverrides[key] !== undefined ? stockOverrides[key] : defaultStock;
    };

    const setStock = (combo, val) => {
        const key = combinationKey(combo);
        setStockOverrides(prev => ({ ...prev, [key]: Number(val) }));
    };

    const getVariantField = (combo, field, fallback = '') => {
        const key = combinationKey(combo);
        return variantDetails[key]?.[field] ?? fallback;
    };

    const setVariantField = (combo, field, value) => {
        const key = combinationKey(combo);
        setVariantDetails(prev => ({
            ...prev,
            [key]: {
                ...(prev[key] || {}),
                [field]: value
            }
        }));
    };

    const handleDefaultStockChange = (val) => {
        const n = Number(val);
        setDefaultStock(n);
    };

    const setAllStock = (val) => {
        const n = Number(val);
        setDefaultStock(n);
        setStockOverrides({});
    };

    // ── Scalar handlers ───────────────────────────────────────────────────────

    const handleChange  = (e) => setFormData({ ...formData, [e.target.id]: e.target.value });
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
                publishAt: value === 'Published' ? '' : prev.publishAt
            }));
        }
    };
    const handlePricing = (e) => setFormData({
        ...formData,
        pricing: { ...formData.pricing, [e.target.id]: e.target.value === '' && e.target.id !== 'discount' ? '' : Number(e.target.value) }
    });

    const handleImageFiles = files => {
        try { setImageFiles(mergeProductFiles(imageFiles, files, { limit: imageLimit, retained: variantImageCount })); }
        catch (error) { toast.error(error.message); }
    };

    const remapVariantImages = mapIndex => {
        setVariantDetails(current => Object.fromEntries(Object.entries(current).map(([key, details]) => {
            const reference = /^product-image:(\d+)$/.exec(details.image || '');
            if (!reference) return [key, details];
            const mapped = mapIndex(Number(reference[1]));
            return [key, { ...details, image: mapped === null ? '' : `product-image:${mapped}` }];
        })));
    };

    const removeImageFile = (index) => {
        setImageFiles(prev => prev.filter((_, itemIndex) => itemIndex !== index));
        // Match Edit Product: removing the cover promotes the first image.
        setCoverImageIndex(current => current > index ? current - 1 : current === index ? 0 : current);
        remapVariantImages(current => current === index ? null : current > index ? current - 1 : current);
    };

    const moveImageFile = (index, direction) => {
        const nextIndex = index + direction;
        if (nextIndex < 0 || nextIndex >= imageFiles.length) return;
        const swap = current => current === index ? nextIndex : current === nextIndex ? index : current;
        setImageFiles(prev => {
            const next = [...prev];
            [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
            return next;
        });
        setCoverImageIndex(swap);
        remapVariantImages(swap);
    };

    const handleVideoFiles = files => {
        try { setVideoFiles(mergeProductFiles(videoFiles, files, { kind: 'video', limit: 2 })); }
        catch (error) { toast.error(error.message); }
    };

    const toggleCollection = (collectionId) => {
        setSelectedCollections(prev =>
            prev.includes(collectionId)
                ? prev.filter(id => id !== collectionId)
                : [...prev, collectionId]
        );
    };

    const handleKVChange = (type, index, field, value) => {
        setFormData(previous => ({
            ...previous,
            [type]: previous[type].map((row, i) => i === index ? { ...row, [field]: value } : row)
        }));
    };
    const addKV = (type) => setFormData(prev => {
        if (prev[type].length >= 20) {
            toast.error('Use up to 20 rows per section.');
            return prev;
        }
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

    const getAiVariants = () => {
        if (validAttrs.length === 0) {
            return [{
                attributes: [],
                stock: Number(defaultStock || 0),
                priceOverride: firstListedPrice(formData.pricing.sellingPrice)
            }];
        }

        return combinations.map(combo => {
            const key = combinationKey(combo);
            const details = variantDetails[key] || {};
            return {
                attributes: combo,
                status: details.status || 'active',
                stock: Number(stockOverrides[key] ?? defaultStock ?? 0),
                priceOverride: firstListedPrice(details.price, formData.pricing.sellingPrice)
            };
        });
    };

    // ── Submit ────────────────────────────────────────────────────────────────

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (submissionLock.current || waitingForQuota) return;
        if (formData.title.trim().length < 3 || formData.title.trim().length > PRODUCT_FIELD_LIMITS.productTitle) { toast.error('Use a product title between 3 and 100 characters.'); return; }
        if (formData.description.trim().length < 10 || formData.description.trim().length > PRODUCT_FIELD_LIMITS.description) { toast.error('Use a description between 10 and 3000 characters.'); return; }
        const tagError = productTagError(formData.tags);
        if (tagError) { toast.error(tagError); document.getElementById('tags')?.focus(); return; }
        const invalidField = Object.keys(productSeoHealth.errors)[0];
        if (invalidField) {
            toast.error(productSeoHealth.errors[invalidField]);
            document.getElementById(invalidField)?.focus();
            return;
        }
        if (priceError || finalPrice == null || profit == null) {
            toast.error(priceError || 'Enter both buying and selling prices.');
            document.getElementById('sellingPrice')?.focus();
            return;
        }
        if (!Number.isSafeInteger(Number(formData.lowStockThreshold)) || Number(formData.lowStockThreshold) < 0) { toast.error('Low stock threshold must be a non-negative whole number.'); return; }
        if (optionError) { toast.error(optionError); document.getElementById('product-options')?.focus(); return; }
        if (!Number.isSafeInteger(Number(defaultStock)) || Number(defaultStock) < 0) { toast.error('Stock must be a non-negative whole number.'); return; }
        let publishInstant;
        try { if (formData.publicationStatus === 'scheduled') publishInstant = toPublishInstant(formData.publishAt); }
        catch (error) { toast.error(error.message); return; }

        if (imageFiles.length === 0) {
            toast.error('Add at least one product image.');
            return;
        }
        if (imageUsage > imageLimit) { toast.error(`Your plan allows up to ${imageLimit} product images, including variant images.`); return; }
        if (validAttrs.length > 0 && combinations.length === 0) {
            toast.error('No variant combinations generated. Check your attributes.');
            return;
        }
        if (hasIncompleteSellingPoint(formData.features)) {
            toast.error('Each selling point needs both a point and why it matters.');
            return;
        }
        if (hasIncompleteKeyValueRow(formData.specifications) || hasIncompleteKeyValueRow(formData.comments)) {
            toast.error('Each detail row needs both a title and value.');
            return;
        }

        const overrides = {};
        const variantSkus = new Set();
        for (const combo of combinations) {
            const key = combinationKey(combo);
            const stock = stockOverrides[key];
            const details = variantDetails[key] || {};
            const cleanNumber = (value) => value === '' || value === undefined || value === null ? undefined : Number(value);
            const override = {};
            const effectiveStock = stock !== undefined ? Number(stock) : Number(defaultStock);
            if (!Number.isSafeInteger(effectiveStock) || effectiveStock < 0) { toast.error('Every variant stock must be a non-negative whole number.'); return; }

            override.stock = effectiveStock;
            override.inventory = {
                stock: effectiveStock,
                lowStockThreshold: cleanNumber(details.lowStockThreshold) ?? Number(formData.lowStockThreshold ?? 5)
            };

            const price = cleanNumber(details.price);
            const compareAtPrice = cleanNumber(details.compareAtPrice);
            const costPrice = cleanNumber(details.costPrice);
            if (price !== undefined || compareAtPrice !== undefined || costPrice !== undefined) {
                override.pricing = {
                    ...(price !== undefined && { price }),
                    ...(compareAtPrice !== undefined && { compareAtPrice }),
                    ...(costPrice !== undefined && { costPrice })
                };
                if (price !== undefined) override.priceOverride = price;
            }
            const sku = details.sku?.trim().toUpperCase();
            if (sku && variantSkus.has(sku)) { toast.error(`Duplicate SKU ${sku}. Give each variant a unique SKU.`); return; }
            if (sku) { variantSkus.add(sku); override.sku = sku; }
            if (!Number.isSafeInteger(override.inventory.lowStockThreshold) || override.inventory.lowStockThreshold < 0) {
                toast.error('Every variant low-stock alert must be a non-negative whole number.'); return;
            }
            if (details.imageMode === 'custom' && !details.image?.trim()) {
                toast.error('Enter a custom image URL or select Default for this variant.'); return;
            }
            if (details.image && !details.image.startsWith('product-image:')) {
                try {
                    const url = new URL(details.image);
                    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error();
                } catch { toast.error('Use a valid image URL or choose an uploaded product image.'); return; }
            }
            if (details.barcode) override.barcode = details.barcode;
            if (details.image) override.image = details.image;
            if (details.weight !== '' && details.weight !== undefined) override.weight = Number(details.weight);
            if (details.length || details.width || details.height) {
                override.dimensions = {
                    length: cleanNumber(details.length),
                    width: cleanNumber(details.width),
                    height: cleanNumber(details.height),
                    unit: 'cm'
                };
            }
            override.status = details.status || 'active';
            override.isActive = override.status === 'active';
            override.tax = { taxable: details.taxable !== false };
            overrides[key] = override;
        }

        submissionLock.current = true;
        setIsLoading(true);
        try {
            const data = new FormData();
            data.append('title',          formData.title);
            if (formData.slug) data.append('slug', formData.slug);
            data.append('description',    formData.description);
            data.append('category',       formData.category);
            data.append('tags',           formData.tags);
            data.append('status',         formData.status);
            data.append('publicationStatus', formData.publicationStatus);
            if (formData.publicationStatus === 'scheduled') data.append('publishAt', publishInstant);
            data.append('lowStockThreshold', String(formData.lowStockThreshold ?? 5));
            data.append('imageAltText',    formData.imageAltText);
            data.append('seo',            JSON.stringify(formData.seo));
            data.append('pricing',        JSON.stringify(formData.pricing));
            data.append('collections',    JSON.stringify(selectedCollections));
            if (validAttrs.length > 0) {
                data.append('variantMatrix',  JSON.stringify({
                    attributes:   validAttrs,
                    defaultStock: Number(defaultStock),
                    overrides
                }));
            } else {
                data.append('simpleStock', String(defaultStock));
            }
            data.append('features',       JSON.stringify(normalizeSellingPointRows(formData.features)));
            data.append('specifications', JSON.stringify(normalizeKeyValueRows(formData.specifications)));
            data.append('comments',       JSON.stringify(normalizeKeyValueRows(formData.comments)));
            data.append('sellerFacts',    JSON.stringify(formData.sellerFacts));
            data.append('coverImageIndex', JSON.stringify(coverImageIndex));

            const draftPhotoIds = await photoQueue.finish(imageFiles);
            if (draftPhotoIds.length) data.append('draftPhotoIds', JSON.stringify(draftPhotoIds));
            videoFiles.forEach(file => data.append('videos', file));
            const id = await manager.enqueue({
                snapshot: formSnapshot, entries: [...data.entries()], id: recovery?.id, newId: draftMediaId
            });
            draftFinalized.current = true;
            if (!recovery) await productFormDraftStore.clear(manager.scope, draftMediaId).catch(() => {});
            const addAnother = e.nativeEvent?.submitter?.value === 'another';
            navigate(addAnother ? `/dashboard/products/add?fresh=${id}` : '/dashboard/products', { replace: Boolean(recovery) });
        } catch (err) {
            const response = err.response?.data;
            toast.error(response?.details || response?.error || response?.message || err.message || 'Failed to preserve product. Keep this form open.');
        } finally {
            submissionLock.current = false;
            setIsLoading(false);
        }
    };

    // ─────────────────────────────────────────────────────────────────────────

    return (
        /* Increased max-width to accommodate the right sidebar preview */
        <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
            <div>
                <h1 className="text-xl sm:text-2xl font-bold">Add Product</h1>
                <p className="text-sm text-gray-500 mt-1">Add the product details shoppers need to compare, trust, and buy.</p>
            </div>
            <ProductQuotaNotice state={quotaState} onRefresh={checkQuota} checking={checkingQuota} />
            {localDraft && <p className="rounded-lg bg-indigo-50 p-3 text-sm text-indigo-800">Draft restored from this browser.</p>}
            {draftError && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{draftError}</p>}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

                {/* ── LEFT COLUMN: FORM ────────────────────────────────────────── */}
                <form onSubmit={handleSubmit} onKeyDown={preventAccidentalSubmit} className="lg:col-span-2 min-w-0">
                    <fieldset disabled={isLoading || readOnly} className="min-w-0 space-y-6">

                    {/* ── MEDIA ─────────────────────────────────────────────── */}
                    <ProductFormSection
                        title="1. Product photos and videos"
                        description="Photos start uploading when you select them. You can fill in the product details while they upload."
                        icon={ImageIcon}
                    >
                        <ImageEmptyState selectedCount={imageFiles.length} max={imageLimit} />
                        <Input
                            id="imageAltText" maxLength={PRODUCT_FIELD_LIMITS.imageAlt} error={productSeoHealth.errors.imageAltText}
                            label="Product image alt text"
                            value={formData.imageAltText}
                            onChange={handleChange}
                            helperText={`Describe the main photo in up to ${PRODUCT_FIELD_LIMITS.imageAlt} characters.`}
                        />
                        {formData.imageAltText?.trim() && <ProductCoverNotice key={formData.imageAltText} cover={imageFiles[coverImageIndex]} />}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1">
                                <label className="text-sm font-medium text-gray-600">Images (max {imageLimit})</label>
                                <input
                                    type="file" accept="image/jpeg,image/png,image/webp" multiple
                                    onChange={(e) => { handleImageFiles(e.target.files); e.target.value = ''; }}
                                    className="w-full border rounded-lg p-2 text-sm bg-gray-50"
                                />
                                {imageFiles.length > 0 && <p role="status" className="text-xs font-medium text-indigo-700">
                                    {uploadedPhotos} of {imageFiles.length} photos uploaded · {imageUsage} of {imageLimit} image slots used
                                </p>}
                            </div>
                            <div className="space-y-1">
                                <label className="text-sm font-medium text-gray-600 flex items-center gap-1">
                                    <Video size={14} /> Videos (max 2)
                                </label>
                                <input
                                    type="file" accept="video/mp4,video/quicktime" multiple
                                    onChange={(e) => { handleVideoFiles(e.target.files); e.target.value = ''; }}
                                    className="w-full border rounded-lg p-2 text-sm bg-gray-50"
                                />
                                {videoFiles.length > 0 && (
                                    <p className="text-xs text-indigo-600 font-medium">{videoFiles.length} video(s) selected</p>
                                )}
                            </div>
                        </div>
                        {imagePreviews.length > 0 && (
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                                {imagePreviews.map((preview, index) => {
                                    const photo = photoQueue.status(preview.file);
                                    return (
                                    <div key={`${preview.file.name}-${index}`} className={`rounded-xl border bg-white p-2 ${coverImageIndex === index ? 'border-indigo-400 ring-2 ring-indigo-100' : 'border-slate-200'}`}>
                                        <img src={preview.url} alt={`Product image ${index + 1}`} className="aspect-square w-full rounded-lg object-cover" />
                                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => setCoverImageIndex(index)}
                                                className={`rounded-full px-2 py-1 text-[11px] font-bold ${coverImageIndex === index ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}
                                            >
                                                {coverImageIndex === index ? 'Cover' : 'Make cover'}
                                            </button>
                                            <button type="button" onClick={() => moveImageFile(index, -1)} disabled={index === 0} className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600 disabled:opacity-40">Left</button>
                                            <button type="button" onClick={() => moveImageFile(index, 1)} disabled={index === imagePreviews.length - 1} className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600 disabled:opacity-40">Right</button>
                                            <button
                                                type="button"
                                                onClick={() => removeImageFile(index)}
                                                className="ml-auto rounded-full bg-red-50 p-1.5 text-red-500 hover:bg-red-100"
                                                aria-label={`Remove product image ${index + 1}`}
                                            >
                                                <X size={14} />
                                            </button>
                                        </div>
                                        {photo?.originalFallback && <p className="mt-1 text-xs text-amber-800">Compression took too long. Using the original file.</p>}
                                        {photo?.state === 'failed' ? <div className="mt-2 space-y-1">
                                            <p className="text-xs text-rose-700">{photo.error}</p>
                                            <button type="button" onClick={() => photoQueue.add(preview.file, true)} className="min-h-9 text-xs font-bold text-indigo-700 underline"
                                                aria-label={`Retry photo ${index + 1}`}>Retry photo</button>
                                        </div> : <p className="mt-1 text-xs text-slate-600">
                                            {photo?.state === 'ready' ? 'Uploaded' : photo?.checking ? 'Checking upload…' : photo?.state === 'uploading'
                                                ? photo.percent === 100 ? 'Processing' : photo.percent > 0 ? `Uploading ${photo.percent}%` : 'Preparing photo'
                                                : 'Queued'}
                                        </p>}
                                    </div>
                                    );
                                })}
                            </div>
                        )}
                        {videoFiles.length > 0 && (
                            <div className="grid gap-3 sm:grid-cols-2">
                                {videoFiles.map((file, index) => (
                                    <div key={`${file.name}-${index}`} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-bold text-slate-800">{file.name}</p>
                                            <p className="text-xs text-slate-400">{file.type || 'video'} · {(file.size / 1024 / 1024).toFixed(1)} MB</p>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setVideoFiles(prev => prev.filter((_, itemIndex) => itemIndex !== index))}
                                            className="rounded-full bg-red-50 p-2 text-red-500 hover:bg-red-100"
                                            aria-label={`Remove product video ${index + 1}`}
                                        >
                                            <X size={15} />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </ProductFormSection>

                    {/* ── BASIC ─────────────────────────────────────────────── */}
                    <ProductFormSection
                        title="2. Product basics"
                        description="Start with the details shoppers scan first: name, category, status, and description."
                        icon={PackagePlus}
                    >
                        <SellerHint>Keep the title specific. Example: “Premium Cotton Panjabi - White” works better than “New Product”.</SellerHint>

                        <ProductAiAssistant
                            photoFirst shop={seoShop} optionError={optionError}
                            health={productSeoHealth}
                            readiness={readinessItems}
                            formData={formData}
                            setFormData={setFormData}
                            getImages={() => [imageFiles[coverImageIndex], ...imageFiles.filter((_, index) => index !== coverImageIndex)].filter(Boolean)}
                            getVariants={getAiVariants}
                        />

                        <Input id="title" label="Title" maxLength={PRODUCT_FIELD_LIMITS.productTitle} value={formData.title} onChange={handleChange} required />

                        <Input id="category" label="Category" maxLength={100} value={formData.category} onChange={handleChange} />

                        {collections.length > 0 && (
                            <div className="space-y-2">
                                <label className="block text-sm font-medium text-gray-700">Collections</label>
                                <div className="flex flex-wrap gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3">
                                    {collections.map(collection => (
                                        <button
                                            key={collection._id}
                                            type="button"
                                            onClick={() => toggleCollection(collection._id)}
                                            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                                                selectedCollections.includes(collection._id)
                                                    ? 'border-indigo-500 bg-indigo-600 text-white'
                                                    : 'border-gray-200 bg-white text-gray-600 hover:border-indigo-200 hover:text-indigo-600'
                                            }`}
                                        >
                                            {collection.title}
                                        </button>
                                    ))}
                                </div>
                                <p className="text-xs text-gray-500">Optional. Collections help organize products in storefront sections and catalog filters.</p>
                            </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <ProductSlugField product={formData} onChange={handleChange} error={productSeoHealth.errors.slug} />
                            <Input id="tags" label="Tags" error={productTagError(formData.tags)} value={formData.tags} onChange={handleChange} />
                            <Input id="lowStockThreshold" label="Low Stock Alert" type="number" step="1" min="0" value={formData.lowStockThreshold} onChange={handleChange} />
                        </div>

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
                            {canSchedulePublishing && <option>Scheduled</option>}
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
                                    Want to promote this upcoming product on the storefront? After saving, open Launch Banners and connect this scheduled product to a countdown banner.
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

                        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                            <ProductSeoFields product={formData} setFormData={setFormData} shop={seoShop}
                                errors={productSeoHealth.errors} imageUrl={previewImageUrl} />
                        </div>

                        <div className="space-y-1">
                            <div className="flex justify-between items-end mb-1">
                                <label className="block text-sm font-medium text-gray-700">Description</label>
                            </div>
                            <textarea
                                id="description" maxLength={PRODUCT_FIELD_LIMITS.description}
                                value={formData.description}
                                onChange={handleChange}
                                className="w-full border rounded-lg p-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 transition-shadow"
                                placeholder="Explain what it is, who it is for, key benefits, and what comes in the box."
                                rows={4}
                                required
                            />
                        </div>
                        <SellerFactsEditor value={formData.sellerFacts}
                            onChange={sellerFacts => setFormData(prev => ({ ...prev, sellerFacts }))} />
                    </ProductFormSection>

                    {/* ── PRICING ───────────────────────────────────────────── */}
                    <ProductFormSection
                        title="3. Pricing"
                        description="Buying price is private. Selling price and discount are visible to shoppers."
                        icon={DollarSign}
                    >
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <Input id="buyingPrice"  label="Buying Price"     type="number" step="any" value={formData.pricing.buyingPrice} onChange={handlePricing} required />
                            <Input id="sellingPrice" label="Selling Price"    type="number" step="any" value={formData.pricing.sellingPrice} onChange={handlePricing} required />
                            <Input id="discount"     label="Discount %" type="number" step="any" value={formData.pricing.discount} onChange={handlePricing} />
                        </div>
                        {priceError && <p role="alert" className="text-sm text-rose-700">{priceError}</p>}
                        {losses > 0 && <p role="status" className="text-sm text-amber-800">{losses} {losses === 1 ? 'variant sells' : 'variants sell'} below cost after discount.</p>}
                        <div className={`p-4 rounded-lg border text-sm space-y-1 ${profit >= 0 ? 'bg-green-50 border-green-100' : 'bg-red-50 border-red-100'}`}>
                            <div className="flex justify-between">
                                <span className="text-gray-500">Final Price:</span>
                                <span className="font-bold text-indigo-600">{finalPrice == null ? '—' : `৳ ${finalPrice}`}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-500">Estimated Profit:</span>
                                <span className={`font-bold ${profit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                                    {profit == null ? '—' : `৳ ${profit.toFixed(2)}`} {profit < 0 && '(Loss!)'}
                                </span>
                            </div>
                        </div>
                    </ProductFormSection>

                    {/* ── VARIANT MATRIX ────────────────────────────────────── */}
                    <ProductFormSection
                        title="4. Stock and variants"
                        description="Use variants for options like size, color, storage, material, or bundle quantity."
                        icon={Boxes}
                    >
                        {canManageStock
                            ? <SellerHint tone="slate">For a single product, leave options empty and set the default stock.</SellerHint>
                            : <SellerHint tone="amber">Opening stock is set to zero for every variant. Ask someone with inventory management permission to add stock after saving.</SellerHint>}
                        <div className="flex justify-between items-center">
                            <div>
                                <h2 id="product-options" tabIndex={-1} className="scroll-mt-24 font-semibold text-gray-700">Product variants</h2>
                                <p className="text-xs text-gray-400 mt-0.5">
                                    Optional. Add options like size, color, storage, or leave this empty for a simple product.
                                </p>
                            </div>
                            <span className="shrink-0 rounded-lg bg-indigo-50 px-2 py-1 text-right text-xs font-semibold text-indigo-800" aria-live="polite">
                                <span>{combinationCount} combo{combinationCount !== 1 ? 's' : ''}</span> / {MAX_VARIANTS}
                            </span>
                        </div>

                        {optionError && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="alert">{optionError}</p>}
                        {/* Attribute rows */}
                        <div className="space-y-3">
                            {attributes.map((attr, i) => (
                                <div key={i} className="flex gap-2 items-start">
                                    <input
                                        className="w-28 shrink-0 border rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                        placeholder="e.g. color" maxLength={50} aria-label={`Attribute ${i + 1} name`}
                                        onBlur={event => setAttrName(i, event.target.value.trim())}
                                        value={attr.name}
                                        onChange={(e) => setAttrName(i, e.target.value)}
                                    />

                                    <div className="flex-1 flex flex-wrap items-center gap-1.5 border rounded-lg px-2 py-1.5 min-h-[36px] focus-within:ring-2 focus-within:ring-indigo-300">
                                        {attr.options.map(opt => (
                                            <span
                                                key={opt}
                                                className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-700 text-xs font-medium px-2 py-0.5 rounded-full"
                                            >
                                                {opt}
                                                <button
                                                    type="button"
                                                    onClick={() => removeOption(i, opt)}
                                                    className="hover:text-red-500 transition-colors"
                                                >
                                                    <X size={11} />
                                                </button>
                                            </span>
                                        ))}
                                        <input
                                            className="flex-1 min-w-[80px] text-sm outline-none bg-transparent"
                                            placeholder={attr.options.length === 0 ? 'Type option, press Enter' : 'Add more…'}
                                            maxLength={80} aria-label={`Add value to ${attr.name || 'attribute ' + (i + 1)}`}
                                            value={optionInputs[i]}
                                            onChange={(e) => {
                                                const inputs = [...optionInputs];
                                                inputs[i] = e.target.value;
                                                setOptionInputs(inputs);
                                            }}
                                            onKeyDown={(e) => handleOptionKeyDown(e, i)}
                                            onBlur={() => commitOption(i, optionInputs[i])}
                                        />
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => removeAttribute(i)}
                                        disabled={attributes.length === 1}
                                        className="mt-1.5 text-gray-300 hover:text-red-500 disabled:opacity-20 transition-colors"
                                    >
                                        <Trash2 size={15} />
                                    </button>
                                </div>
                            ))}
                        </div>

                        <button
                            type="button"
                            onClick={addAttribute}
                            className="text-sm text-indigo-600 hover:text-indigo-700 flex items-center gap-1 font-medium"
                        >
                            <Plus size={14} /> Add attribute
                        </button>

                        <div className="flex items-center gap-3">
                            <label htmlFor="defaultStock" className="text-sm font-medium text-gray-600 whitespace-nowrap">
                                Default stock
                            </label>
                            <input
                                id="defaultStock" disabled={!canManageStock}
                                type="number" step="1" min={0}
                                value={defaultStock}
                                onChange={(e) => handleDefaultStockChange(e.target.value)}
                                className="w-24 border rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                            />
                            {Object.keys(stockOverrides).length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setAllStock(defaultStock)}
                                    className="text-xs text-gray-400 hover:text-gray-600 underline"
                                >
                                    Reset all to {defaultStock}
                                </button>
                            )}
                        </div>

                        {combinations.length > 0 && (
                            <div className="border rounded-xl overflow-auto mt-4 max-h-[65vh]" tabIndex={0} role="region" aria-label="Variant prices and inventory">
                                <table className="min-w-[1180px] w-full text-sm">
                                    <thead className="sticky top-0 z-20 bg-gray-50 text-gray-500 text-xs uppercase tracking-wide">
                                    <tr>
                                        <th className="sticky left-0 z-10 bg-gray-50 text-left px-4 py-2.5 font-medium">Variant</th>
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
                                    </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                    {combinations.map((combo) => {
                                        const key       = combinationKey(combo);
                                        const isOverride = stockOverrides[key] !== undefined;
                                        return (
                                            <tr key={key} className="hover:bg-gray-50/60">
                                                <td className="sticky left-0 z-10 min-w-32 max-w-40 bg-white px-3 py-2 [overflow-wrap:anywhere]">
                                                    {combo.map(a => (
                                                        <span key={a.name} className="block text-gray-700">
                                                            <span className="text-gray-400 text-xs mr-0.5">{a.name}:</span>
                                                            <span className="font-medium">{a.value}</span>
                                                        </span>
                                                    ))}
                                                </td>
                                                <td className="px-3 py-2">
                                                    <input
                                                        value={getVariantField(combo, 'sku')}
                                                        onChange={(e) => setVariantField(combo, 'sku', e.target.value.toUpperCase())}
                                                        placeholder="SKU" maxLength={100}
                                                        className="w-full border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                    />
                                                </td>
                                                <td className="px-3 py-2 text-right">
                                                    <input
                                                        type="number" step="any" min={0}
                                                        value={getVariantField(combo, 'price')}
                                                        onChange={(e) => setVariantField(combo, 'price', e.target.value)}
                                                        placeholder={formData.pricing.sellingPrice ?? '0'}
                                                        className="w-full text-right border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                    />
                                                </td>
                                                <td className="px-3 py-2 text-right">
                                                    <input
                                                        type="number" step="any" min={0}
                                                        value={getVariantField(combo, 'compareAtPrice')}
                                                        onChange={(e) => setVariantField(combo, 'compareAtPrice', e.target.value)}
                                                        placeholder="0"
                                                        className="w-full text-right border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                    />
                                                </td>
                                                <td className="px-3 py-2 text-right">
                                                    <input
                                                        type="number" step="any" min={0}
                                                        value={getVariantField(combo, 'costPrice')}
                                                        onChange={(e) => setVariantField(combo, 'costPrice', e.target.value)}
                                                        placeholder={formData.pricing.buyingPrice || '0'}
                                                        className="w-full text-right border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                    />
                                                </td>
                                                <td className="px-3 py-2 text-right">
                                                    <input
                                                        type="number" step="1" min={0}
                                                        value={getStock(combo)} disabled={!canManageStock}
                                                        onChange={(e) => setStock(combo, e.target.value)}
                                                        className={`w-20 text-right border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 ${
                                                            isOverride ? 'border-indigo-300 bg-indigo-50/50' : ''
                                                        }`}
                                                    />
                                                    {isOverride && <button type="button" className="block ml-auto text-xs text-indigo-600 underline" onClick={() => setStockOverrides(previous => {
                                                        const next = { ...previous };
                                                        delete next[key];
                                                        return next;
                                                    })}>Use default</button>}
                                                </td>
                                                <td className="px-3 py-2 text-right">
                                                    <input
                                                        type="number" step="1" min={0}
                                                        value={getVariantField(combo, 'lowStockThreshold', formData.lowStockThreshold ?? 5)}
                                                        onChange={(e) => setVariantField(combo, 'lowStockThreshold', e.target.value)}
                                                        className="w-full text-right border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                    />
                                                </td>
                                                <td className="px-3 py-2">
                                                    <input
                                                        value={getVariantField(combo, 'barcode')}
                                                        onChange={(e) => setVariantField(combo, 'barcode', e.target.value)}
                                                        placeholder="Barcode" maxLength={100}
                                                        className="w-full border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                    />
                                                </td>
                                                <td className="px-3 py-2 text-right">
                                                    <input
                                                        type="number" step="any" min={0}
                                                        value={getVariantField(combo, 'weight')}
                                                        onChange={(e) => setVariantField(combo, 'weight', e.target.value)}
                                                        placeholder="kg"
                                                        className="w-full text-right border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                    />
                                                </td>
                                                <td className="px-3 py-2">
                                                    <div className="grid grid-cols-3 gap-1">
                                                        {['length', 'width', 'height'].map(field => (
                                                            <input
                                                                key={field} aria-label={field}
                                                                type="number" step="any"
                                                                min={0}
                                                                value={getVariantField(combo, field)}
                                                                onChange={(e) => setVariantField(combo, field, e.target.value)}
                                                                placeholder={field[0].toUpperCase()}
                                                                className="w-full border rounded-lg px-1.5 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                            />
                                                        ))}
                                                    </div>
                                                </td>
                                                <td className="px-3 py-2">
                                                    <div className="space-y-1">
                                                        <select
                                                            value={(() => {
                                                                const imageValue = getVariantField(combo, 'image');
                                                                if (!imageValue) return getVariantField(combo, 'imageMode');
                                                                return imageValue.startsWith('product-image:') ? imageValue : 'custom';
                                                            })()}
                                                            onChange={(e) => {
                                                                const custom = e.target.value === 'custom';
                                                                setVariantField(combo, 'imageMode', custom ? 'custom' : '');
                                                                setVariantField(combo, 'image', custom ? '' : e.target.value);
                                                            }}
                                                            className="w-full border rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white"
                                                        >
                                                            <option value="">Default</option>
                                                            {imageFiles.map((file, index) => (
                                                                <option key={`${file.name}-${index}`} value={`product-image:${index}`}>
                                                                    Product image {index + 1}
                                                                </option>
                                                            ))}
                                                            <option value="custom">Custom URL</option>
                                                        </select>
                                                        {(() => {
                                                            const imageValue = getVariantField(combo, 'image');
                                                            const isCustom = imageValue && !imageValue.startsWith('product-image:');
                                                            return (
                                                                <input
                                                                    value={isCustom ? imageValue : ''}
                                                                    onChange={(e) => setVariantField(combo, 'image', e.target.value)}
                                                                    placeholder="or paste URL"
                                                                    className="w-full border rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                                />
                                                            );
                                                        })()}
                                                    </div>
                                                </td>
                                                <td className="px-3 py-2">
                                                    <select
                                                        value={getVariantField(combo, 'status', 'active')}
                                                        onChange={(e) => setVariantField(combo, 'status', e.target.value)}
                                                        className="w-full border rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white"
                                                    >
                                                        <option value="active">Active</option>
                                                        <option value="draft">Draft</option>
                                                        <option value="archived">Archived</option>
                                                    </select>
                                                </td>
                                                <td className="px-3 py-2 text-center">
                                                    <input
                                                        type="checkbox"
                                                        checked={getVariantField(combo, 'taxable', true)}
                                                        onChange={(e) => setVariantField(combo, 'taxable', e.target.checked)}
                                                        className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-300"
                                                    />
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        {validAttrs.length === 0 && (
                            <p className="text-xs text-gray-400 text-center py-2">
                                No options added. This will be saved as one simple product variant using the default stock.
                            </p>
                        )}
                    </ProductFormSection>

                    {/* ── FEATURES / SPECS / COMMENTS ───────────────────────── */}
                    {['features', 'specifications', 'comments'].map((type) => (
                        <ProductFormSection
                            key={type}
                            title={type === 'features' ? '5. Why customers should buy this' : type === 'specifications' ? '6. Specifications' : '7. Extra notes'}
                            description={type === 'features' ? 'Add short product benefits and explain why each one matters to the customer.' : type === 'specifications' ? 'Structured details such as material, size, model, or warranty.' : 'Public notes shown to shoppers, such as care, storage, sizing, or styling guidance.'}
                            icon={type === 'features' ? ListChecks : type === 'specifications' ? FileText : Search}
                        >
                            <div className="flex justify-between items-center">
                                <div>
                                    <h2 className="font-semibold text-gray-700">{type === 'features' ? 'Customer benefits' : type}</h2>
                                    <p className="text-xs text-gray-500 mt-1">
                                        {type === 'features' ? 'Use a short point on the left and a convincing customer-focused reason on the right.' : type === 'specifications' ? 'Technical details like material, size, model, or warranty.' : 'Optional extra notes for shoppers.'}
                                    </p>
                                </div>
                                <button
                                    type="button" onClick={() => addKV(type)}
                                    className="text-indigo-600 text-sm flex items-center gap-1 hover:text-indigo-700 font-medium"
                                >
                                    <Plus size={14} /> Add
                                </button>
                            </div>
                            {formData[type].map((item, index) => (
                                <div key={index} className={type === 'features'
                                    ? 'grid gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 sm:grid-cols-[minmax(0,0.35fr)_minmax(0,0.65fr)_auto]'
                                    : 'grid grid-cols-1 gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 sm:grid-cols-[minmax(0,0.35fr)_minmax(0,0.65fr)_auto]'
                                }>
                                    <label className="block text-xs font-bold text-slate-600">
                                        {type === 'features' ? 'Point' : 'Title'}
                                        <input
                                            className="mt-1 w-full border rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                            placeholder={type === 'features' ? 'e.g. Design' : 'Title (e.g. Material)'}
                                            value={type === 'features' ? (item.point ?? item.title ?? '') : (item.title ?? '')}
                                            onChange={(e) => handleKVChange(type, index, type === 'features' ? 'point' : 'title', e.target.value)}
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
                                                onChange={(e) => handleKVChange(type, index, 'reason', e.target.value)}
                                                maxLength={220}
                                            />
                                        ) : (
                                            <input
                                                className="mt-1 w-full border rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                                                placeholder="Value (e.g. Cotton)" maxLength={500}
                                                value={item.value}
                                                onChange={(e) => handleKVChange(type, index, 'value', e.target.value)}
                                            />
                                        )}
                                    </label>
                                    <button
                                        type="button" onClick={() => removeKV(type, index)}
                                        className="self-end rounded-lg p-2 text-gray-300 transition-colors hover:bg-red-50 hover:text-red-500"
                                        aria-label={`Remove ${type === 'features' ? 'selling point' : 'row'} ${index + 1}`}
                                    >
                                        <Trash2 size={15} />
                                    </button>
                                </div>
                            ))}
                            {formData[type].length === 0 && (
                                <p className="text-xs text-gray-400">Nothing added yet. Add details if they help shoppers decide.</p>
                            )}
                        </ProductFormSection>
                    ))}

                    {optionError && <a href="#product-options" className="block text-sm font-semibold text-rose-700 underline">{optionError}</a>}
                    <p role="status" className="text-sm font-semibold text-slate-700">
                        {formData.publicationStatus === 'scheduled'
                            ? `Saving will schedule publication for ${formData.publishAt?.replace('T', ' ') || 'the date and time you select'}.`
                            : formData.status === 'Archived' ? 'Saving will archive this product and keep it hidden from shoppers.'
                            : formData.status === 'Draft' ? 'Saving will keep this product in Draft, hidden from shoppers.'
                                : 'Saving will publish this product. Choose Draft above to keep it hidden.'}
                    </p>
                    <div className="flex flex-wrap gap-3">
                        <Button type="submit" disabled={waitingForQuota || Boolean(optionError)} isLoading={isLoading} className="w-full sm:w-auto">Save Product</Button>
                        <button type="submit" value="another" disabled={isLoading || waitingForQuota || Boolean(optionError)} className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 focus-visible:outline-2 focus-visible:outline-indigo-500 disabled:opacity-60 sm:w-auto">Save &amp; Add Another</button>
                        {!recovery && <Button variant="secondary" onClick={saveLocalDraft} disabled={!dirty} className="w-full sm:w-auto">Save draft on this device</Button>}
                        {!recovery && dirty && <button type="button" onClick={discardLocalDraft} className="min-h-11 px-3 text-sm font-semibold text-rose-700">Discard draft</button>}
                        {isLoading && uploadedPhotos < imageFiles.length && <p role="status" className="text-sm text-slate-600">Finishing photo uploads…</p>}
                    </div>
                    </fieldset>
                </form>

                {/* ── RIGHT COLUMN: LIVE PREVIEW ───────────────────────────────── */}
                <div className="lg:col-span-1">
                    <div className="space-y-4 xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)] xl:overflow-y-auto xl:pr-1">
                        <ReadinessChecklist items={readinessItems} />
                        <SeoHealthCard
                            title="Listing completeness"
                            score={productSeoHealth.score}
                            tasks={productSeoHealth.tasks}
                            description="Checks listing details and SEO fields. Search rankings depend on other factors."
                        />

                        <h2 className="text-sm font-bold text-gray-400 uppercase tracking-wider flex items-center gap-2">
                            <Eye size={16} /> Live Storefront Preview
                        </h2>

                        <div className="bg-white border border-gray-100 rounded-3xl overflow-hidden shadow-sm hover:shadow-lg transition-all duration-300 group">
                            {/* Image Section */}
                            <div className="relative aspect-[4/5] bg-gray-50 flex items-center justify-center p-6 border-b border-gray-50 overflow-hidden">
                                {previewImageUrl ? (
                                    <img
                                        src={previewImageUrl}
                                        alt={formData.imageAltText || formData.title || 'Product preview'}
                                        className="w-full h-full object-contain mix-blend-multiply group-hover:scale-105 transition-transform duration-500"
                                    />
                                ) : (
                                    <div className="flex flex-col items-center justify-center text-gray-300">
                                        <ImageIcon size={48} className="mb-2 opacity-50" />
                                        <span className="text-xs font-medium">No Image</span>
                                    </div>
                                )}

                                {/* Discount Badge */}
                                {formData.pricing.discount > 0 && (
                                    <div className="absolute top-4 right-4 bg-red-500 text-white px-3 py-1.5 rounded-lg text-xs font-bold shadow-md">
                                        -{formData.pricing.discount}%
                                    </div>
                                )}
                            </div>

                            {/* Details Section */}
                            <div className="p-6">
                                <div className="min-h-[20px] mb-2">
                                    {formData.category ? (
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2 py-1 rounded-md">
                                            {formData.category}
                                        </span>
                                    ) : (
                                        <span className="text-[10px] text-gray-300 uppercase tracking-wider bg-gray-50 px-2 py-1 rounded-md">
                                            Category
                                        </span>
                                    )}
                                </div>

                                <h3 className="font-bold text-gray-900 text-lg mb-2 line-clamp-2 leading-tight min-h-[50px]">
                                    {formData.title || 'Your Product Title Will Appear Here'}
                                </h3>

                                <div className="flex items-center gap-3 mb-4">
                                    <p className="font-extrabold text-indigo-600 text-2xl">
                                        {finalPrice == null ? '—' : `৳ ${finalPrice}`}
                                    </p>
                                    {formData.pricing.discount > 0 && (
                                        <p className="text-sm text-gray-400 line-through font-medium">
                                            ৳ {formData.pricing.sellingPrice || 0}
                                        </p>
                                    )}
                                </div>

                                <p className="text-sm text-gray-500 line-clamp-2 leading-relaxed min-h-[40px] mb-6">
                                    {formData.description || 'Start typing a description or use the AI tool to auto-generate one...'}
                                </p>

                                <button
                                    type="button"
                                    disabled
                                    className="w-full bg-gray-900 text-white py-3.5 rounded-xl text-sm font-bold opacity-50 cursor-not-allowed"
                                >
                                    Add to Cart
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

function AddProduct() {
    const [params] = useSearchParams();
    const id = params.get('recover');
    const { manager, records } = useProductSubmissions();
    const [loaded, setLoaded] = useState(null);
    const [checking, setChecking] = useState(false);
    const [recoveryClock, setRecoveryClock] = useState(() => Date.now());
    const activeRecord = records.find(item => item.id === id);
    const leaseUntil = activeRecord?.browserLock?.until;
    useEffect(() => {
        if (!leaseUntil) return undefined;
        const timer = setTimeout(() => setRecoveryClock(Date.now()), Math.max(0, leaseUntil - Date.now()) + 10);
        return () => clearTimeout(timer);
    }, [leaseUntil]);

    useEffect(() => {
        if (!id) return undefined;
        let active = true;
        (async () => {
            try {
                const stored = manager.records.get(id) || (await manager.store.list(manager.scope)).find(record => record.id === id);
                if (!stored) throw new Error('This recovery is unavailable for this account and shop on this browser.');
                if (!manager.records.has(id)) manager.records.set(id, normalizeSubmission(stored, manager.scope));
                if (!manager.running.has(id)) await manager.checkStatus(id).catch(() => {});
                if (active) setLoaded({ id, record: manager.records.get(id) });
            } catch (error) { if (active) setLoaded({ id, error: error.message }); }
        })();
        return () => { active = false; };
    }, [id, manager]);

    if (!id) return <LocalProductForm key={params.get('fresh') || 'new'} scope={manager.scope} />;
    if (loaded?.id !== id) return <p role="status" className="p-6">Checking product recovery…</p>;
    if (loaded.error) return <p role="alert" className="p-6 text-rose-700">{loaded.error}</p>;
    const record = records.find(item => item.id === id) || manager.records.get(id);
    if (!record) return <p role="alert" className="p-6">This local recovery was removed or is unavailable for the current account and shop.</p>;
    const inspection = inspectRecovery(record);
    const recovery = { ...record, snapshot: inspection.snapshot };
    const missingFiles = inspection.missingMedia.length > 0;
    const warnings = <>{missingFiles && <p role="alert">Reselect missing attachments: {inspection.missingMedia.join(', ')}.</p>}{inspection.issues.map(issue => <p key={issue} role="alert">{issue}</p>)}</>;
    if (record.state === 'saved' && validProductId(record.productId)) return <div role="status" className="space-y-3 p-6"><p>Product added successfully.</p><Link className="text-indigo-700 underline" to={`/dashboard/products/edit/${record.productId}`}>View Product</Link></div>;
    if (!record.editable || manager.running.has(id) || record.browserLock?.until > recoveryClock || !inspection.validForm) return <div className="space-y-3 p-6">
        <h1 className="text-xl font-bold">Recover {record.title}</h1>
        <p role="status">{record.error || 'This product is still saving.'}</p>
        <p className="text-sm text-slate-600">{missingFiles ? 'Your form is preserved; some media needs to be selected again.' : 'Your form and media are preserved.'} Confirm the original save before editing to avoid creating a duplicate.</p>
        {warnings}
        {manager.paused && <a className="inline-flex min-h-11 items-center font-semibold text-indigo-700 underline" href="/login">Sign in again</a>}
        <Button disabled={checking || manager.running.has(id)} onClick={async () => {
            setChecking(true);
            try { await manager.checkStatus(id); }
            catch (error) { toast.error(error.message); }
            finally { setChecking(false); }
        }}>Check Status</Button>
        {record.canRetryOriginal && inspection.validPayload && !(record.browserLock?.until > recoveryClock) && <Button disabled={checking || manager.running.has(id)} variant="secondary" onClick={async () => {
            setChecking(true);
            try { await manager.retry(id); }
            catch (error) { toast.error(error.message); }
            finally { setChecking(false); }
        }}>Retry original submission</Button>}
        {inspection.validForm && <fieldset disabled aria-label="Unconfirmed product form"><AddProductForm key={id} recovery={recovery} readOnly /></fieldset>}
    </div>;
    return <div>
        <div className="mx-4 mt-4 space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm"><p role="status">Recovered {record.title}. Review your entries and save again.</p>{(record.originalError || record.error) && <p className="text-rose-800">Original problem: {record.originalError || record.error}</p>}{warnings}</div>
        <AddProductForm key={id} recovery={recovery} />
    </div>;
}

function LocalProductForm({ scope }) {
    const [draft, setDraft] = useState(undefined);
    useEffect(() => {
        let active = true;
        productFormDraftStore.get(scope).then(async value => {
            if (value && await productSubmissionStore.get(scope, value.id)) {
                await productFormDraftStore.clear(scope, value.id);
                value = null;
            }
            if (active) setDraft(value || null);
        })
            .catch(() => { if (active) setDraft(null); });
        return () => { active = false; };
    }, [scope]);
    if (draft === undefined) return <p role="status" className="p-6">Opening product form…</p>;
    return <AddProductForm localDraft={draft} />;
}

export default AddProduct;
