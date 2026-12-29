import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Sparkles, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import API from '../../api/api';
import { productAiOptions } from '../../utils/productEditor.js';
import { buildProductSeoPreview, productContentIssues, scoreProductSeo, SEO_DESCRIPTION_MIN, SEO_TITLE_MAX } from '../../utils/seoHealth.js';
import AiProductHistory from '../ai/AiProductHistory.jsx';
import ProductSuggestionEditor from './ProductSuggestionEditor.jsx';
import { applyProductContentSuggestion, preservedProductRows } from '../../utils/applyProductContentSuggestion.js';
import { normalizeSellingPointRows } from '../../utils/productContentRows.js';
import { useAiOperation } from '../../hooks/useAiOperation.js';
import { useAiUndo } from '../../hooks/useAiUndo.js';
import AiOperationStatus, { AiFieldComparison } from '../ai/AiOperationStatus.jsx';
import AiWritingOptions from '../ai/AiWritingOptions.jsx';
import { aiSourceLabel } from '../../utils/aiSourceLabel.js';
import { aiSnapshot } from '../../utils/aiOperationState.js';
import { prepareProductAiImages } from '../../utils/optimizeProductImages.js';

const SECTION_LABELS = {
    all: 'All content',
    productTitle: 'Product title',
    seo: 'SEO',
    seoTitle: 'SEO title',
    seoDescription: 'SEO description',
    description: 'Description',
    sellingPoints: 'Why customers should buy this',
    specifications: 'Specifications',
    extraNotes: 'Extra notes',
    imageAlt: 'Image alt'
};

const SECTIONS = ['seo', 'description', 'sellingPoints', 'specifications', 'extraNotes', 'imageAlt'];
const PHOTO_SECTIONS = ['productTitle', 'description', 'imageAlt'];

const isFileLike = (value) => {
    if (!value) return false;
    if (typeof File !== 'undefined' && value instanceof File) return true;
    return typeof Blob !== 'undefined' && value instanceof Blob;
};

const getSectionHasContent = (formData, section) => {
    if (section === 'productTitle') return Boolean(formData.title?.trim());
    if (section === 'seo') return Boolean(formData.seo?.title || formData.seo?.description);
    if (section === 'description') return Boolean(formData.description?.trim());
    if (section === 'sellingPoints') return Boolean(formData.features?.length);
    if (section === 'specifications') return Boolean(formData.specifications?.length);
    if (section === 'extraNotes') return Boolean(formData.comments?.length);
    if (section === 'imageAlt') return Boolean(formData.imageAltText?.trim());
    return false;
};

const formatPreviewList = (items = []) => (
    items.length ? (
        <ul className="mt-2 space-y-1 text-sm text-slate-600">
            {items.map((item, index) => (
                <li key={`${item}-${index}`} className="rounded-lg bg-slate-50 px-3 py-2">
                    {item}
                </li>
            ))}
        </ul>
    ) : (
        <p className="mt-2 text-sm text-slate-500">No supported shopper note found. Add verified care, sizing, package, or policy details to the product form.</p>
    )
);

const formatPreviewSellingPoints = (items = []) => {
    const rows = items
        .map((item) => {
            const normalized = normalizeSellingPointRows([item])?.[0];
            if (!normalized) return null;
            return {
                ...normalized,
                visualEvidence: typeof item === 'object' ? String(item.visualEvidence || '').trim() : '',
                confidence: typeof item === 'object' ? String(item.confidence || '').trim() : ''
            };
        })
        .filter(Boolean);

    return rows.length ? (
        <div className="mt-2 grid gap-2">
            {rows.map((item, index) => (
                <div key={`${item.point}-${index}`} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
                    <p className="font-black text-slate-900">{item.point}</p>
                    <p className="mt-2 text-xs font-black uppercase tracking-wide text-slate-400">Why customers care</p>
                    <p className="mt-1 leading-6 text-slate-600">{item.reason}</p>
                    {item.visualEvidence && (
                        <>
                            <p className="mt-3 text-xs font-black uppercase tracking-wide text-slate-400">Visual evidence</p>
                            <p className="mt-1 leading-6 text-slate-600">{item.visualEvidence}</p>
                        </>
                    )}
                    {item.confidence && (
                        <p className="mt-2 text-xs font-black uppercase tracking-wide text-indigo-600">
                            Confidence: {item.confidence}
                        </p>
                    )}
                </div>
            ))}
        </div>
    ) : (
        <p className="mt-2 text-sm text-slate-500">No supported buyer benefit found. Add verified features or clearer product photos.</p>
    );
};

const formatPreviewRows = (items = []) => (
    items.length ? (
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {items.map((item, index) => (
                <div key={`${item.label}-${index}`} className="rounded-lg bg-slate-50 px-3 py-2 text-sm">
                    <p className="font-bold text-slate-800">{item.label}</p>
                    <p className="mt-1 text-slate-600">{item.value}</p>
                </div>
            ))}
        </div>
    ) : (
        <p className="mt-2 text-sm text-slate-500">No verified specification found. Add exact material, size, model, or other factual details to the product form.</p>
    )
);

const keepReviewFocus = event => {
    if (event.key === 'Enter' && event.target.tagName === 'INPUT' && !event.nativeEvent.isComposing) {
        event.preventDefault();
        event.stopPropagation();
    }
    if (event.key !== 'Tab') return;
    const controls = [...event.currentTarget.querySelectorAll('button:enabled, a[href], summary, input:enabled, textarea:enabled')]
        .filter(control => control.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (event.shiftKey && event.target === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && event.target === last) { event.preventDefault(); first.focus(); }
};

const ProductAiSuggestionModal = ({ suggestion, shop, usedImage, imageSource, imageCount, onClose, onApply, formData, meta, edited, stale, sections, onEdit, assistantRef, openerRef }) => {
    const dialogRef = useRef(null);
    const titleId = useId();
    useLayoutEffect(() => {
        const dialog = dialogRef.current;
        const assistant = assistantRef.current;
        const form = assistant?.closest('form');
        const opener = openerRef.current;
        // The portal removes implicit form ownership. Guard requestSubmit and
        // keyboard shortcuts on the underlying editor for the entire review.
        const blockSave = event => { event.preventDefault(); event.stopPropagation(); };
        form?.addEventListener('submit', blockSave, true);
        dialog.showModal();
        return () => {
            form?.removeEventListener('submit', blockSave, true);
            dialog.close();
            const target = opener?.isConnected && !opener.disabled ? opener : assistant;
            target?.focus({ preventScroll: true });
        };
    }, [assistantRef, openerRef]);
    const preserved = preservedProductRows(formData, meta).filter(section => sections.includes(section));
    const filledFields = (meta.fallbackFields || []).map(field => SECTION_LABELS[field]).filter(Boolean);
    const editableSections = sections.filter(section => !preserved.includes(section));
    const tooShort = (key, min) => {
        const length = suggestion[key]?.trim().length || 0;
        return sections.includes(key) && length > 0 && length < min;
    };
    const shortTitle = tooShort('productTitle', 3);
    const shortDescription = tooShort('description', 10);
    const invalid = section => (section === 'productTitle' && shortTitle) || (section === 'description' && shortDescription);
    const includes = key => sections.includes('seo') || sections.includes(key);
    const showSeo = includes('seoTitle') || includes('seoDescription');
    const current = formData.seo || {};
    const nextSeo = {
        title: includes('seoTitle') && suggestion.seoTitle?.trim() ? suggestion.seoTitle : current.title,
        description: includes('seoDescription') && suggestion.seoDescription?.trim() ? suggestion.seoDescription : current.description
    };
    const preview = showSeo && buildProductSeoPreview({ product: { ...formData, seo: nextSeo }, shop });
    const imageAnalysis = suggestion.imageAnalysis || {};
    const imageStatusText = usedImage
        ? `${imageCount} product image${imageCount === 1 ? '' : 's'} analyzed.`
        : 'Generated from product text only.';

    const applyButton = (section, label = SECTION_LABELS[section], mode = 'replace') => {
        const hasContent = getSectionHasContent(formData, section);
        const selected = editableSections.includes(section) || (section === 'seo'
            && editableSections.some(key => ['seoTitle', 'seoDescription'].includes(key)));
        return (
            <button
                type="button"
                disabled={stale || invalid(section) || !selected}
                onClick={() => onApply([section], mode)}
                className="rounded-lg border border-indigo-100 bg-white px-3 py-2 text-xs font-black text-indigo-700 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
                {mode === 'append' ? `Append ${label}` : hasContent ? `Replace ${label}` : `Apply ${label}`}
            </button>
        );
    };

    return createPortal(
        <dialog ref={dialogRef} aria-labelledby={titleId} aria-modal="true"
            onCancel={event => { event.preventDefault(); onClose(); }}
            onKeyDown={keepReviewFocus}
            className="m-auto max-h-dvh w-full max-w-4xl overflow-hidden border-0 bg-white p-0 text-slate-950 shadow-2xl backdrop:bg-slate-950/55 backdrop:backdrop-blur-sm sm:w-[calc(100%-2rem)] sm:rounded-2xl">
            <div className="flex max-h-dvh flex-col overflow-hidden sm:max-h-[90dvh]">
                <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
                    <div>
                        <p className="text-xs font-black uppercase tracking-wide text-indigo-600">AI suggestions</p>
                        <h2 id={titleId} className="mt-1 text-lg font-black text-slate-950">Review before applying</h2>
                        <p className="mt-1 text-sm text-slate-500">
                            {imageStatusText}
                        </p>
                    </div>
                    <button type="button" onClick={onClose} aria-label="Close AI suggestions" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                        <X size={18} />
                    </button>
                </div>

                <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
                    <p className="text-sm text-slate-600">{aiSourceLabel(edited ? 'manual' : meta.source)}. {stale ? 'Inputs changed. Close this preview and generate again.' : 'Apply updates the form. Save remains your final step.'}</p>
                    {meta.source === 'mixed' && filledFields.length > 0 && (
                        <p className="text-sm text-indigo-800">
                            Filled from product details — {filledFields.join(', ')}. No weekly AI credit used.
                        </p>
                    )}
                    {preserved.length > 0 && <p className="text-sm text-slate-700">
                        Your existing rows will be kept for {preserved.map(section => SECTION_LABELS[section]).join(', ')}. These suggestions come from listing details.
                    </p>}
                    {(shortTitle || shortDescription) && <p role="alert" className="text-sm text-amber-800">
                        {shortTitle && 'Use at least 3 characters for the product title. '}
                        {shortDescription && 'Use at least 10 characters for the description.'}
                    </p>}
                    {editableSections.length > 0 && <ProductSuggestionEditor value={suggestion} sections={editableSections} onChange={onEdit} />}
                    {sections.includes('productTitle') && <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4">
                        <div>
                            <h3 className="font-black text-slate-900">Suggested product title</h3>
                            <p className="mt-1 text-sm text-slate-600">{suggestion.productTitle}</p>
                        </div>
                        {suggestion.productTitle && applyButton('productTitle')}
                    </section>}
                    <AiFieldComparison current={{ description: formData.description, seo: formData.seo, sellingPoints: formData.features, specifications: formData.specifications, extraNotes: formData.comments, imageAlt: formData.imageAltText }} proposed={suggestion} />
                    {(usedImage || imageAnalysis.summary || imageAnalysis.uncertainAttributes?.length > 0) && <section className="rounded-xl border border-emerald-100 bg-emerald-50 p-4">
                        <h3 className="font-black text-emerald-950">Image analysis</h3>
                        <div className="mt-2 flex flex-wrap gap-2 text-xs font-black uppercase tracking-wide">
                            <span className="rounded-full bg-white/80 px-3 py-1 text-emerald-800">
                                Images used: {imageCount}
                            </span>
                            <span className="rounded-full bg-white/80 px-3 py-1 text-emerald-800">
                                Source: {imageSource === 'local_file' ? 'Selected product images' : imageSource === 'existing_product_image' ? 'Saved product images' : imageSource === 'mixed' ? 'Selected and saved images' : 'Text only'}
                            </span>
                            {imageAnalysis.confidence && (
                                <span className="rounded-full bg-white/80 px-3 py-1 text-emerald-800">
                                    Confidence: {imageAnalysis.confidence}
                                </span>
                            )}
                        </div>
                        <p className="mt-1 text-sm leading-6 text-emerald-900">
                            {imageAnalysis.summary || (usedImage ? 'AI analyzed the image, but did not return a detailed visual summary.' : 'No image was used for this generation.')}
                        </p>
                        {(imageAnalysis.visibleAttributes?.length > 0 || imageAnalysis.uncertainAttributes?.length > 0) && (
                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                                {imageAnalysis.visibleAttributes?.length > 0 && (
                                    <div>
                                        <p className="text-xs font-black uppercase tracking-wide text-emerald-700">Observed</p>
                                        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-emerald-900">
                                            {imageAnalysis.visibleAttributes.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}
                                        </ul>
                                    </div>
                                )}
                                {imageAnalysis.uncertainAttributes?.length > 0 && (
                                    <div>
                                        <p className="text-xs font-black uppercase tracking-wide text-amber-700">Uncertain</p>
                                        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-amber-900">
                                            {imageAnalysis.uncertainAttributes.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}
                                        </ul>
                                    </div>
                                )}
                            </div>
                        )}
                    </section>}

                    {showSeo && <section className="space-y-3 rounded-xl border border-slate-200 p-4 [overflow-wrap:anywhere]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="font-black text-slate-900">SEO</h3>
                            {applyButton('seo')}
                        </div>
                        <div className="grid gap-3 text-sm sm:grid-cols-2">
                            <div className="min-w-0 rounded-lg bg-slate-50 p-3">
                                <p className="mb-1 text-xs font-bold text-slate-600">Current fields</p>
                                <p className="font-semibold">{current.title || 'Uses product title'}</p>
                                <p>{current.description || 'Uses product description'}</p>
                            </div>
                            <div className="min-w-0 rounded-lg bg-indigo-50 p-3">
                                <p className="mb-1 text-xs font-bold text-indigo-800">After Apply</p>
                                <p className="font-semibold">{nextSeo.title || 'Uses product title'}</p>
                                <p>{nextSeo.description || 'Uses product description'}</p>
                            </div>
                        </div>
                        <div className="text-sm">
                            <p className="text-xs font-bold text-slate-600">Search title with store name</p>
                            <p className="font-medium text-blue-800">{preview.title}</p>
                            <p className="mt-1 text-xs text-slate-600">{preview.title.length}/{SEO_TITLE_MAX} characters in the search preview</p>
                            {nextSeo.description && nextSeo.description.trim().length < SEO_DESCRIPTION_MIN &&
                                <p className="mt-2 text-xs text-slate-700">Short description ({nextSeo.description.trim().length} characters). Add a verified detail like size or pack contents if it helps shoppers decide.</p>}
                            {preview.shortened && <p className="text-amber-800">The title is shortened. Move key details closer to the start.</p>}
                        </div>
                    </section>}

                    {sections.includes('description') && <section className="rounded-xl border border-slate-200 p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                                <h3 className="font-black text-slate-900">Description</h3>
                                <p className="mt-2 text-sm leading-6 text-slate-600">{suggestion.description || 'No description suggested.'}</p>
                            </div>
                            {applyButton('description')}
                        </div>
                    </section>}

                    {sections.includes('sellingPoints') && <section className="rounded-xl border border-slate-200 p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <h3 className="font-black text-slate-900">Why customers should buy this</h3>
                            <div className="flex flex-wrap gap-2">
                                {applyButton('sellingPoints')}
                                {getSectionHasContent(formData, 'sellingPoints') && applyButton('sellingPoints', SECTION_LABELS.sellingPoints, 'append')}
                            </div>
                        </div>
                        {formatPreviewSellingPoints(suggestion.sellingPoints)}
                    </section>}

                    {sections.includes('specifications') && <section className="rounded-xl border border-slate-200 p-4">
                        <div className="flex items-center justify-between gap-3">
                            <h3 className="font-black text-slate-900">Specifications</h3>
                            {applyButton('specifications')}
                        </div>
                        {formatPreviewRows(suggestion.specifications)}
                    </section>}

                    {sections.includes('extraNotes') && <section className="rounded-xl border border-slate-200 p-4">
                        <div className="flex items-center justify-between gap-3">
                            <h3 className="font-black text-slate-900">Extra notes</h3>
                            {applyButton('extraNotes')}
                        </div>
                        {formatPreviewList(suggestion.extraNotes)}
                    </section>}

                    {sections.includes('imageAlt') && <section className="rounded-xl border border-slate-200 p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div>
                                <h3 className="font-black text-slate-900">Image alt text</h3>
                                <p className="mt-1 text-sm text-slate-600">{suggestion.imageAlt || 'No alt text suggested.'}</p>
                            </div>
                            {applyButton('imageAlt')}
                        </div>
                    </section>}

                    {suggestion.researchStatus && suggestion.researchStatus !== 'skipped' && (
                        <section className="rounded-xl border p-4">
                            <h3 className="font-black">Product research</h3>
                            {suggestion.webFacts?.length ? <ul className="mt-2 space-y-2 text-sm">
                                {suggestion.webFacts.map(({ model, fact, url, title }) => (
                                    <li key={fact}>{model} · {fact}{' '}
                                        {/^https:\/\//i.test(url) && <a className="font-semibold text-indigo-700 underline" href={url} target="_blank" rel="noopener noreferrer">{title}</a>}
                                    </li>
                                ))}
                            </ul> : <p className="mt-1 text-sm text-slate-600">
                                {suggestion.researchStatus === 'no_match' ? 'No exact-model fact had a usable citation.' : 'This draft uses listing evidence only.'}
                            </p>}
                        </section>
                    )}

                    {suggestion.confidenceNotes?.length > 0 && (
                        <section className="rounded-xl border border-amber-100 bg-amber-50 p-4">
                            <h3 className="font-black text-amber-950">Notes from AI</h3>
                            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900">
                                {suggestion.confidenceNotes.map((note, index) => <li key={`${note}-${index}`}>{note}</li>)}
                            </ul>
                        </section>
                    )}
                </div>

                <div className="flex flex-col gap-2 border-t border-slate-200 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-end">
                    <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50">
                        Keep editing
                    </button>
                    <button type="button" disabled={stale || !editableSections.length || shortTitle || shortDescription} onClick={() => onApply(editableSections)} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-black text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">
                        Apply all suggestions
                    </button>
                </div>
            </div>
        </dialog>, document.body
    );
};

const ProductAiAssistant = ({
    formData,
    setFormData,
    getFirstImage,
    getImages,
    getVariants,
    photoFirst = false,
    compact = false,
    shop = {}, optionError = '',
    entityId = 'new-product', health, readiness = []
}) => {
    const assistantRef = useRef(null);
    const openerRef = useRef(null);
    const [researchRequested, setResearchRequested] = useState(false);
    const webSearchEnabled = Boolean(shop.webSearchAvailable && researchRequested);
    const [requestedSections, setRequestedSections] = useState([]);
    const [selectedIssues, setSelectedIssues] = useState([]);
    const [edited, setEdited] = useState(false);
    const [historyReview, setHistoryReview] = useState(null);
    const [activeSection, setActiveSection] = useState(null);
    const [suggestion, setSuggestion] = useState(null);
    const [fallback, setFallback] = useState(false);
    const [usedImage, setUsedImage] = useState(false);
    const [imageSource, setImageSource] = useState('text_only');
    const [imageCount, setImageCount] = useState(0);

    const imagesForStatus = [...new Set((getImages?.() || [getFirstImage?.()]).filter(Boolean))].slice(0, 3);
    const hasImage = imagesForStatus.length > 0;
    const [writing, setWriting] = useState({ language: 'auto', tone: 'auto' });
    const operationInput = { formData, webSearchEnabled, writing, variants: getVariants?.() || [], images: imagesForStatus };
    const operation = useAiOperation({ feature: 'product.content', entity: entityId, input: operationInput });
    // Keep the operation ID available for history after closing or applying.
    // Only an open suggestion can go stale after a successful request.
    const visibleOperation = !suggestion && operation.meta && ['ready', 'stale'].includes(operation.state)
        ? { ...operation, meta: null, error: '' } : operation;
    const reviewMeta = historyReview?.entry.provenance ?? { ...operation.meta, fallback: fallback || operation.meta?.fallback };
    const undo = useAiUndo(entityId, formData, setFormData);
    const catalog = productAiOptions(operationInput.variants);
    const issues = productContentIssues({ health: health || scoreProductSeo({ product: formData, hasImage }), readiness, product: formData });
    const selectedSections = [...new Set(issues.filter(issue => selectedIssues.includes(issue.id) && issue.aiSection && (hasImage || issue.aiSection !== 'imageAlt')).map(issue => issue.aiSection))];
    const isGenerating = operation.loading;
    const imageStatusLabel = hasImage
        ? `${imagesForStatus.length} product image${imagesForStatus.length === 1 ? '' : 's'} ready for AI analysis (cover first)`
        : 'No product photos selected';

    const buildRequestData = async (sections, signal) => {
        const data = new FormData();
        const images = imagesForStatus;

        data.append('title', formData.title || '');
        data.append('webSearchEnabled', String(webSearchEnabled));
        data.append('category', formData.category || '');
        data.append('tags', JSON.stringify(Array.isArray(formData.tags) ? formData.tags : String(formData.tags || '').split(',').map(tag => tag.trim()).filter(Boolean)));
        data.append('sellingPrice', String(formData.pricing?.sellingPrice ?? ''));
        data.append('variants', JSON.stringify(operationInput.variants));
        data.append('existingDescription', formData.description || '');
        data.append('existingSeoTitle', formData.seo?.title || '');
        data.append('existingSeoDescription', formData.seo?.description || '');
        data.append('features', JSON.stringify(normalizeSellingPointRows(formData.features)));
        data.append('specifications', JSON.stringify(formData.specifications || []));
        data.append('comments', JSON.stringify(formData.comments || []));
        data.append('sellerFacts', JSON.stringify(formData.sellerFacts || {}));
        data.append('notesVisibility', 'public');
        data.append('entityId', entityId);
        data.append('entityRevision', formData.updatedAt || '');
        data.append('languageHint', writing.language);
        data.append('tone', writing.tone);
        data.append('requestedSections', JSON.stringify(sections));

        const imageOrder = [];
        const imageUrls = [];
        let fileIndex = 0;
        const files = images.filter(isFileLike);
        const prepared = await prepareProductAiImages(files, { signal });
        images.forEach(image => {
            if (isFileLike(image)) {
                data.append('images', prepared[fileIndex]);
                imageOrder.push({ type: 'file', index: fileIndex++ });
            } else if (typeof image === 'string' && image.trim()) {
                imageOrder.push({ type: 'url', index: imageUrls.push(image.trim()) - 1 });
            }
        });
        data.append('imageUrls', JSON.stringify(imageUrls));
        data.append('imageOrder', JSON.stringify(imageOrder));

        return data;
    };

    const receiveSuggestion = (response) => {
        if (!response) return;
        setHistoryReview(null);
        setFallback(Boolean(response.data.fallback));
        setSuggestion(response.data.data);
        setUsedImage(Boolean(response.data.usedImage));
        setImageSource(response.data.imageSource || 'text_only');
        setImageCount(Number(response.data.imageCount || (response.data.usedImage ? 1 : 0)));
        toast.success(response.data.fallback ? 'Basic suggestions are ready to review.' : 'AI suggestions are ready to review.');
    };
    const generate = async (sections = SECTIONS) => {
        if (optionError) { toast.error(optionError); return; }
        const allContent = sections === SECTIONS;
        if (!hasImage) sections = sections.filter(key => key !== 'imageAlt');
        if (!sections.length) return;
        if (!formData.title?.trim() && !(photoFirst && hasImage && sections.includes('productTitle'))) { toast.error('Add a product title first.'); return; }
        if (!operation.access.allowed) return;
        setRequestedSections(sections);
        setEdited(false);
        setActiveSection(allContent ? 'all' : sections[0]);
        setSuggestion(null);
        try {
            receiveSuggestion(await operation.run(async options => API.post('/admin/products/ai/content-suggest', await buildRequestData(sections, options.signal), {
                ...options, headers: { ...options.headers, 'Content-Type': 'multipart/form-data' }
            })));
        } finally { setActiveSection(null); }
    };

    const applySections = async (sections, mode = 'replace') => {
        if (!suggestion || !operation.canApply()) { toast.error('Inputs changed. Generate again before applying.'); return; }
        sections = sections.flatMap(section => section === 'seo' && !requestedSections.includes('seo')
            ? requestedSections.filter(key => ['seoTitle', 'seoDescription'].includes(key)) : [section])
            .filter(section => requestedSections.includes(section));
        if (!sections.length) return;
        const next = applyProductContentSuggestion(formData, suggestion, sections, mode, reviewMeta);
        if (aiSnapshot(next) === aiSnapshot(formData)) {
            setSuggestion(null);
            toast('No new wording to apply. Your existing details were kept.');
            return;
        }

        if (historyReview) {
            const keys = sections.flatMap(section => section === 'seo' ? ['seoTitle', 'seoDescription'] : [section]).filter(key => historyReview.entry.content[key]);
            try { await API.post(`/admin/ai/history/${historyReview.entry._id}/apply`, { currentVersion: historyReview.currentVersion, fields: keys, edited }); }
            catch (error) { toast.error(error.response?.data?.error || 'Review the current product before applying.'); return; }
            if (!operation.canApply(operationInput)) return;
        }
        undo.record(formData, next);
        operation.rebase({ ...operationInput, formData: next });
        setFormData(next);

        toast.success('AI suggestions applied. Review before saving.');
        setSuggestion(null);
    };

    const buttonClass = 'inline-flex max-w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-100 bg-white px-3 py-2 text-center text-xs font-black text-indigo-700 transition hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-60';

    return (
        <div ref={assistantRef} tabIndex={-1} onClickCapture={event => {
            const button = event.target.closest('button');
            if (button && event.currentTarget.contains(button)) openerRef.current = button;
        }} className={compact ? 'min-w-0 space-y-3' : 'min-w-0 overflow-hidden rounded-2xl border border-indigo-100 bg-indigo-50/60 p-3 sm:p-4'}>
            <AiProductHistory key={entityId} entityId={entityId} operationId={operation.meta?.operationId} onReview={review => {
                setHistoryReview(review); setEdited(false); setUsedImage(false); setImageSource('text_only'); setImageCount(0);
                setSuggestion(review.entry.content);
                setRequestedSections(Object.keys(review.entry.content));
                operation.rebase(operationInput);
            }} />
            {historyReview && suggestion && <p className="text-xs text-amber-800">{historyReview.stale ? 'The saved product changed since generation. Compare every field before Apply.' : 'Comparing against the current saved product.'} Current saved version: {historyReview.currentVersion}</p>}
            <AiOperationStatus operation={visibleOperation} onRetry={async () => receiveSuggestion(await operation.retry())} onUndo={undo.undo} />
            {webSearchEnabled && operation.errorCode === 'AI_BUDGET_UNAVAILABLE' && (
                <button type="button" className={buttonClass} onClick={() => { setResearchRequested(false); operation.reset(); }}>
                    Turn off web search and use product details
                </button>
            )}
            <AiWritingOptions value={writing} onChange={setWriting} disabled={operation.loading} />
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                    <p className="text-sm font-black text-slate-950">AI content helper</p>
                    <p className="mt-1 break-words text-xs leading-5 text-slate-600">
                        {imageStatusLabel}
                    </p>
                    {optionError ? <a className="mt-2 block text-sm text-amber-900 underline" href="#product-options">{optionError}</a>
                        : catalog.count > 0 && <div className="mt-2 break-words text-xs text-slate-700">
                            <p className="font-bold">{catalog.count} active variant{catalog.count === 1 ? '' : 's'} for AI</p>
                            {catalog.groups.map(({ name, values }) => <p key={name}>{name} · {values.slice(0, 4).join(', ')}{values.length > 4 && ` +${values.length - 4} more`}</p>)}
                            {catalog.groups.some(group => group.values.length > 20) && <p>AI receives up to 20 example values per attribute.</p>}
                        </div>}
                    <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-800">
                        <input type="checkbox" role="switch" checked={webSearchEnabled} disabled={isGenerating || !shop.webSearchAvailable}
                            onChange={event => setResearchRequested(event.target.checked)} className="peer sr-only" />
                        <span aria-hidden="true" className="relative h-5 w-9 rounded-full bg-slate-400 transition after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-indigo-600 peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-600 peer-focus-visible:ring-offset-2" />
                        Web search
                    </label>
                    <p className="mt-1 text-xs text-slate-600">{webSearchEnabled ? 'Look up exact-model facts and show sources.' : shop.webSearchAvailable ? 'Use only your product details and photos.' : 'Web search is unavailable. AI can still use your product details and photos.'}</p>

                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                    {photoFirst && hasImage && <button type="button" onClick={() => generate(PHOTO_SECTIONS)}
                        disabled={isGenerating || Boolean(optionError) || !operation.access.allowed} className={buttonClass}>
                        <Sparkles size={14} />{isGenerating && activeSection === 'productTitle' ? 'Generating…' : 'Generate product details from photos'}
                    </button>}
                    <button type="button" onClick={() => generate(SECTIONS)}
                        disabled={isGenerating || Boolean(optionError) || !operation.access.allowed || !formData.title?.trim()}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-center text-sm font-black text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto">
                        {isGenerating && activeSection === 'all' ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                        {isGenerating && activeSection === 'all' ? 'Generating...' : 'Generate all content'}
                    </button>
                    <button type="button" onClick={() => generate(selectedSections)}
                        disabled={isGenerating || Boolean(optionError) || !operation.access.allowed || !selectedSections.length || !formData.title?.trim()}
                        className={buttonClass}>Generate checked improvements</button>
                </div>
            </div>

            <div className="space-y-2 text-sm">
                <h3 className="font-bold">Product health actions</h3>
                {issues.map(issue => <label key={issue.id} className="flex items-start gap-2">
                    {issue.aiSection && (issue.aiSection !== 'imageAlt' || hasImage) ? <input type="checkbox" checked={selectedIssues.includes(issue.id)} onChange={e => setSelectedIssues(current => e.target.checked ? [...current, issue.id] : current.filter(id => id !== issue.id))} /> : <span aria-hidden="true">•</span>}
                    <span>{issue.label}{!issue.aiSection && ' — update in the product form'}</span>
                </label>)}
                {!issues.length && <p>Content basics are complete.</p>}
            </div>
            <details><summary className="cursor-pointer text-sm font-semibold">Generate another content section</summary>
            <div className="mt-3 flex min-w-0 flex-wrap gap-2">
                {SECTIONS.map(section => (
                    <button
                        key={section}
                        type="button"
                        onClick={() => generate([section])}
                        disabled={isGenerating || Boolean(optionError) || !operation.access.allowed || !formData.title?.trim() || (section === 'imageAlt' && !hasImage)}
                        className={buttonClass}
                    >
                        {isGenerating && activeSection === section ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                        {section === 'seo'
                            ? 'Generate SEO'
                            : section === 'description'
                                ? 'Auto-write description'
                                : section === 'imageAlt'
                                    ? 'Generate alt text'
                                    : section === 'sellingPoints'
                                        ? 'Suggest buyer benefits'
                                        : `Auto-fill ${SECTION_LABELS[section].toLowerCase()}`}
                    </button>
                ))}
            </div>

            </details>
            {suggestion && <ProductAiSuggestionModal
                assistantRef={assistantRef}
                openerRef={openerRef}
                suggestion={suggestion}
                usedImage={usedImage}
                imageSource={imageSource}
                imageCount={imageCount}
                onClose={() => setSuggestion(null)}
                onApply={applySections}
                formData={formData}
                shop={shop}
                meta={reviewMeta}
                edited={edited}
                sections={requestedSections}
                onEdit={value => { setSuggestion(value); setEdited(true); }}
                stale={!operation.canApply()}
            />}
        </div>
    );
};

export default ProductAiAssistant;
