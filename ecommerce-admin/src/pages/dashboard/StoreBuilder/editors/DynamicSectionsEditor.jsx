import { getThemeCapabilities, MANUAL_PRODUCT_LIMIT } from '@scaleup/storefront-theme';
import { unavailableIds } from '../sectionEditing.js';
import {
    BadgeCheck, BookOpen, ChevronDown, ChevronUp, CircleHelp, Columns2, Grid2X2, Image, LayoutTemplate,
    Lock, Mail, Megaphone, MessageSquareQuote, Plus, Search, ShoppingBag, Trash2, Unlock, Upload, X
} from 'lucide-react';
import { LinkPicker } from './LinkPicker.jsx';
import { ProductSourceControls } from './ProductSourceControls.jsx';
import { MediaTools } from '../media/MediaTools.jsx';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
    BuilderButton,
    BuilderInput,
    BuilderSelect,
    BuilderTextarea,
    BuilderToggle,
    SettingsGroup,
    inputClass
} from '../builderUi.jsx';
import {
    editorSectionOptions,
    getSectionIndexFromSelection,
    inlineSectionPresets,
    isHomepageSectionLocked,
    sectionVariantOptions
} from '../storeBuilderConstants.jsx';

function BannerImageActions({ device, position, total, locked, move, remove }) {
    const name = device + ' image ' + (position + 1);
    const button = 'grid size-11 shrink-0 place-items-center rounded-lg disabled:opacity-30';
    const act = (event, direction) => {
        const group = event.currentTarget.closest('[data-banner-images]');
        if (direction) move(direction);
        else remove();
        requestAnimationFrame(() => {
            const cards = group.querySelectorAll('[data-banner-card]');
            const next = cards[Math.min(position + direction, cards.length - 1)];
            (next || group.querySelector('input[type="file"]'))?.focus();
        });
    };
    return <div className="flex items-center justify-between px-1 py-1">
        <button type="button" aria-label={'Move ' + name + ' up'} onClick={event => act(event, -1)}
            disabled={locked || position === 0} className={button + ' text-slate-600 hover:bg-slate-100'}>
            <ChevronUp size={18} aria-hidden />
        </button>
        <button type="button" aria-label={'Move ' + name + ' down'} onClick={event => act(event, 1)}
            disabled={locked || position === total - 1} className={button + ' text-slate-600 hover:bg-slate-100'}>
            <ChevronDown size={18} aria-hidden />
        </button>
        <button type="button" aria-label={'Delete ' + name} onClick={event => act(event, 0)}
            disabled={locked} className={button + ' text-red-700 hover:bg-red-50'}>
            <Trash2 size={17} aria-hidden />
        </button>
    </div>;
}

const getCategoryOption = (category, index) => {
    const value = typeof category === 'string'
        ? category.trim()
        : String(category?.name || category?.title || category?.label || category?.slug || '').trim();

    if (!value) return null;

    return {
        key: typeof category === 'object'
            ? String(category?._id || category?.slug || `${value}-${index}`)
            : `${value}-${index}`,
        label: value,
        value
    };
};

const getCategoryOptions = (categories = []) => {
    const optionsByIdentity = new Map();
    categories.map(getCategoryOption).filter(Boolean).forEach(option => {
        const identity = option.value
            .normalize('NFKC')
            .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();
        if (identity && !optionsByIdentity.has(identity)) optionsByIdentity.set(identity, option);
    });
    return [...optionsByIdentity.values()];
};

function UnavailableSelections({ ids, kind, locked, onRemove }) {
    if (!ids.length) return null;
    return <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-950">
        <p>These selections are no longer available to shoppers.</p>
        {ids.map(id => <div className="flex flex-wrap items-center justify-between gap-x-2" key={id}>
            <span>Unavailable {kind} · {String(id).slice(-8)}</span>
            <button type="button" className="min-h-11 font-semibold underline" disabled={locked}
                aria-label={`Remove unavailable ${kind} ${String(id).slice(-8)}`} onClick={() => onRemove(id)}>Remove</button>
        </div>)}
        {ids.length > 1 && <button type="button" disabled={locked} onClick={() => onRemove(ids)}
            className="min-h-11 font-semibold underline">Clear unavailable {kind}s</button>}
    </div>;
}

const presetIcons = {
    grid: ShoppingBag, image: Image, chips: Grid2X2, split: Columns2, quotes: MessageSquareQuote,
    strip: Megaphone, list: CircleHelp, mail: Mail, story: BookOpen, badges: BadgeCheck
};

function FeaturedProductOrder({ ids, products, locked, onChange, onRemove }) {
    // Unavailable IDs stay in their original slots until the merchant removes them.
    const move = (from, to) => {
        if (locked || !products[from] || !products[to]) return;
        const source = ids.findIndex(id => String(id) === String(products[from]._id));
        const target = ids.findIndex(id => String(id) === String(products[to]._id));
        if (source < 0 || target < 0) return;
        const next = [...ids];
        [next[source], next[target]] = [next[target], next[source]];
        onChange(next);
    };
    const control = 'grid size-9 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30';
    return (
        <ol aria-label="Featured product order" className="mb-3 divide-y divide-(--sb-line) rounded-lg bg-white">
            {products.map((product, i) => {
                const image = product.images?.[0] || product.previewCard?.images?.[0] || product.imageUrl;
                const src = typeof image === 'string' ? image : image?.url;
                return (
                    <li key={product._id} className="flex items-center gap-1 py-1 pl-1">
                        <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-md bg-slate-50">
                            {src ? <img loading="lazy" src={src} alt="" className="size-full object-cover" /> : <ShoppingBag size={15} />}
                        </span>
                        <div className="min-w-0 flex-1 text-xs">
                            <span className="block truncate font-semibold" title={product.title}>{product.title}</span>
                            {product.pricing?.sellingPrice != null && <span className="text-slate-600">৳ {product.pricing.sellingPrice}</span>}
                        </div>
                        <div className="flex">
                            {products.length > 1 && <>
                                <button type="button" aria-label={`Move ${product.title} up`} onClick={() => move(i, i - 1)}
                                    disabled={locked || i === 0} className={control}><ChevronUp size={16} /></button>
                                <button type="button" aria-label={`Move ${product.title} down`} onClick={() => move(i, i + 1)}
                                    disabled={locked || i === products.length - 1} className={control}><ChevronDown size={16} /></button>
                            </>}
                            <button type="button" aria-label={`Remove ${product.title}`} onClick={() => onRemove(product._id)}
                                disabled={locked} className={control}><X size={15} /></button>
                        </div>
                    </li>
                );
            })}
        </ol>
    );
}

export function DynamicSectionsEditor({
    initiallyOpenLibrary = false,
    theme,
    activeElement,
    availableProducts,
    collections = [],
    availableReviews,
    productCategories,
    productPicker,
    changeProductSearch,
    reviewPicker,
    changeReviewSearch,
    uploadingThemeImage,
    handleThemeImageUpload,
    addHomepageSection,
    pageTitle,
    onSaveSection,
    onSavedSections,
    toggleHomepageSectionLock,
    updateHomepageSection,
    getBannerImages,
    handleBannerImagesUpload,
    removeBannerImage,
    moveBannerImage,
    addBannerImageUrl,
    updateBannerImages,
    updateHomepageSectionSetting,
    updateHomepageSectionDesktopSetting,
    updateHomepageSectionMobileSetting,
    loadProductOptions,
    updateFeaturedProductsSelection,
    loadReviewOptions,
    updateReviewSelection,
    capabilities = getThemeCapabilities(theme)
}) {
    const [sectionLibraryOpen, setSectionLibraryOpen] = useState(initiallyOpenLibrary);
    const selectedSectionIndex = getSectionIndexFromSelection(activeElement, theme);
    const selectedSectionEntries = selectedSectionIndex >= 0 && theme.homepageSections?.[selectedSectionIndex]
        ? [{ section: theme.homepageSections[selectedSectionIndex], index: selectedSectionIndex }]
        : [];

    const libraryVisible = sectionLibraryOpen && capabilities.sectionStructure.editable;
    const current = !libraryVisible && selectedSectionEntries[0]?.section;
    const source = current?.settings?.source || current?.source;
    const manual = current?.type === 'FeaturedProducts' && (!source?.type || source.type === 'manual');
    const picker = manual ? productPicker : current?.type === 'Reviews' ? reviewPicker : null;
    const load = manual ? loadProductOptions : loadReviewOptions;
    useEffect(() => {
        if (picker && !picker.page && !picker.loading && !picker.dirty && !picker.error) load?.();
    }, [picker, load]);
    const productOptions = productPicker?.options || [];
    const reviewOptions = reviewPicker?.options || [];
    const root = useRef(null);
    useLayoutEffect(() => {
        // Opening the library from the bottom of a long section should show its first option.
        const inspector = root.current?.closest('[data-store-builder-editor]');
        if (inspector) inspector.scrollTop = 0;
    }, [libraryVisible, activeElement]);

    const savedButton = onSavedSections && <BuilderButton variant="secondary" onClick={onSavedSections}>Saved sections</BuilderButton>;
    const tools = (
        <div className="flex flex-wrap gap-2">
            <BuilderButton variant="secondary" disabled={!capabilities.sectionStructure.editable} onClick={() => setSectionLibraryOpen(true)}>
                <Plus size={16} /> Add section
            </BuilderButton>
            {savedButton}
        </div>
    );

    return (
        <div className="space-y-3" ref={root}>
            {libraryVisible && (
                <div className="grid grid-cols-1 gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <div className="min-w-0 flex-1">
                            <h3 className="text-sm font-semibold">Add section</h3>
                            <p className="text-xs text-slate-600">{pageTitle || 'Homepage'}</p>
                        </div>
                        {savedButton}
                        <button type="button" aria-label="Close section library" onClick={() => setSectionLibraryOpen(false)}
                            className="grid size-10 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><X size={16} /></button>
                    </div>
                    {inlineSectionPresets.filter(preset => capabilities.sections[preset.type]?.addable).map(preset => {
                        const Icon = presetIcons[preset.thumbnail] || LayoutTemplate;
                        return (
                            <button key={preset.templateId} type="button" title={preset.useCase}
                                onClick={() => { addHomepageSection(preset); setSectionLibraryOpen(false); }}
                                className="flex items-center gap-3 rounded-xl border border-(--sb-line) bg-white p-3 text-left hover:border-(--sb-brand)">
                                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-(--sb-soft) text-(--sb-brand)">
                                    <Icon size={17} aria-hidden />
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-semibold text-slate-900">{preset.label}</span>
                                    <span className="mt-0.5 block text-xs leading-4 text-slate-600">{preset.description}</span>
                                </span>
                                <Plus size={16} aria-hidden className="shrink-0 text-slate-500" />
                            </button>
                        );
                    })}
                </div>
            )}
            {!libraryVisible && !selectedSectionEntries.length && (
                <div className="space-y-3 text-sm text-slate-600">
                    {tools}
                    <p className="mb-1 font-semibold text-slate-800">{theme.homepageSections?.length || 0} {theme.homepageSections?.length === 1 ? 'section' : 'sections'}</p>
                    <p>{pageTitle ? 'Page sections appear between the shared header and footer.' : capabilities.composition.orderingHelp}</p>
                    {!!theme.homepageSections?.length && <p className="mt-2">Select a section in the list or preview to edit it.</p>}
                </div>
            )}
            {!libraryVisible && selectedSectionEntries.map(({ section, index }) => {
                    const path = key => `homepageSections.${index}.${key}`;
                    const sectionCapabilities = capabilities.sections[section.type];
                    const locked = isHomepageSectionLocked(section) || !sectionCapabilities?.editable;
                    const variantOptions = (sectionVariantOptions[section.type] || []).filter(option => sectionCapabilities?.variants?.allowed.includes(option.value));
                    const selectedProductIds = section.settings?.productIds || section.settings?.source?.productIds || [];
                    const productSource = section.settings?.source || section.source || {};
                    const selectedProducts = selectedProductIds
                        .map(productId => availableProducts.find(product => String(product._id) === String(productId)))
                        .filter(product => product && product.previewCard !== null);
                    const selectedReviewIds = section.settings?.reviewIds || [];
                    const selectedReviews = selectedReviewIds
                        .map(reviewId => availableReviews.find(review => String(review._id) === String(reviewId)))
                        .filter(Boolean);
                    const availableCategoryOptions = getCategoryOptions(productCategories.length
                        ? productCategories
                        : [...new Set(availableProducts.map(product => product.category).filter(Boolean))]);
                    return (
                        <div key={section.id || section._id || index} className="space-y-3">
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                {onSaveSection && <BuilderButton variant="secondary" onClick={() => onSaveSection(section)}>Save section</BuilderButton>}
                                <BuilderButton variant="secondary" disabled={!sectionCapabilities?.editable}
                                    onClick={() => toggleHomepageSectionLock(index)} title={locked ? 'Unlock section' : 'Lock section'}>
                                    {locked ? <Unlock size={15} /> : <Lock size={15} />}
                                    {locked ? 'Unlock' : 'Lock'}
                                </BuilderButton>
                            </div>
                            {locked && <p className="mb-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
                                {sectionCapabilities?.editable ? 'Unlock to edit this section.' : 'This section is fixed by your theme.'}
                            </p>}
                            <div>
                                <BuilderInput label="Section title" data-field-path={path('title')} value={section.title || ''} onChange={e => updateHomepageSection(index, 'title', e.target.value)} disabled={locked} />
                                {section.type === 'Banner' && (
                                    <div className="mt-3 grid grid-cols-1 gap-3">
                                        {[
                                            { key: 'desktopImages', label: 'Desktop images', help: 'Wide campaign images for laptop and desktop shoppers.' },
                                            { key: 'mobileImages', label: 'Mobile images', help: 'Vertical or square campaign images for phones.' }
                                        ].map(({ key, label, help }) => {
                                            const images = getBannerImages(section, key);
                                            return (
                                                <div key={key} data-banner-images className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                                                    <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                                                        <div>
                                                            <p className="text-sm font-bold text-slate-900">{label}</p>
                                                            <p className="text-xs text-slate-500">{help} Maximum 5 images.</p>
                                                        </div>
                                                        <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-black text-slate-700 transition hover:bg-slate-100">
                                                            <Upload size={14} />
                                                            {uploadingThemeImage ? 'Uploading...' : 'Upload'}
                                                            <input
                                                                type="file"
                                                                multiple
                                                                aria-label={'Upload ' + label.toLowerCase()}
                                                                accept="image/png,image/jpeg,image/webp"
                                                                className="sr-only"
                                                                disabled={locked || uploadingThemeImage || images.length >= 5}
                                                                onChange={event => handleBannerImagesUpload(event, index, key)}
                                                            />
                                                        </label>
                                                    </div>
                                                    <MediaTools label={label} disabled={locked || images.length >= 5}
                                                        preset={key === 'mobileImages' ? 'mobile' : 'desktop'}
                                                        onChoose={url => addBannerImageUrl(index, key, url)} />
                                                    {images.length === 0 ? (
                                                        <p className="rounded-lg border border-dashed border-slate-300 bg-white p-3 text-xs text-slate-500">No images added yet.</p>
                                                    ) : (
                                                        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,148px),1fr))] gap-3">
                                                            {images.map((image, imageIndex) => (
                                                                <div key={image} data-banner-card tabIndex={-1} role="group"
                                                                    aria-label={label + ' · ' + (imageIndex + 1) + ' of ' + images.length}
                                                                    className="overflow-hidden rounded-lg border border-slate-200 bg-white focus-visible:outline-2">
                                                                    <img src={image} alt="" className="h-24 w-full object-cover" />
                                                                    <MediaTools label={label + ' ' + (imageIndex + 1)} value={image} editOnly
                                                                        preset={key === 'mobileImages' ? 'mobile' : 'desktop'} disabled={locked}
                                                                        onChoose={url => updateBannerImages(index, key, images.map(item => item === image ? url : item))} />
                                                                    <BannerImageActions device={key === 'mobileImages' ? 'mobile' : 'desktop'}
                                                                        position={imageIndex} total={images.length} locked={locked}
                                                                        move={direction => moveBannerImage(index, key, imageIndex, direction)}
                                                                        remove={() => removeBannerImage(index, key, imageIndex)} />
                                                                </div>
                                                            ))}
                                                        </div>
                                                    )}
                                                    <BuilderInput
                                                        label="Paste image URL" data-field-path={path('settings.' + key)}
                                                        defaultValue=""
                                                        onBlur={e => {
                                                            addBannerImageUrl(index, key, e.currentTarget.value);
                                                            e.currentTarget.value = '';
                                                        }}
                                                        disabled={locked || images.length >= 5}
                                                        placeholder="https://..."
                                                        help="Optional. Upload is recommended for reliable image delivery."
                                                    />
                                                </div>
                                            );
                                        })}
                                        <div className="grid grid-cols-1 gap-3">
                                            <BuilderInput label="Banner headline" data-field-path={path('settings.title')} value={section.settings?.title || ''} onChange={e => updateHomepageSectionSetting(index, 'title', e.target.value)} disabled={locked} />
                                            <BuilderInput label="Subtitle" data-field-path={path('settings.subtitle')} value={section.settings?.subtitle || ''} onChange={e => updateHomepageSectionSetting(index, 'subtitle', e.target.value)} disabled={locked} />
                                            <BuilderInput label="Button text" data-field-path={path('settings.buttonText')} value={section.settings?.buttonText || ''} onChange={e => updateHomepageSectionSetting(index, 'buttonText', e.target.value)} disabled={locked} />
                                            <LinkPicker label="Button link" path={path('settings.buttonLink')} value={section.settings?.buttonLink || ''}
                                                onChange={url => updateHomepageSectionSetting(index, 'buttonLink', url)} disabled={locked} optional />
                                        </div>
                                        <SettingsGroup title="Image position" hint="Choose where to focus each crop">
                                            <div className="grid grid-cols-1 gap-3">
                                                {[
                                                    ['settings', 'Desktop image focus', section.settings?.focalPoint || { x: 50, y: 50 }],
                                                    ['mobileSettings', 'Mobile image focus', section.mobileSettings?.focalPoint || { x: 50, y: 50 }]
                                                ].map(([scope, label, point]) => (
                                                    <div key={scope} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                                                        <p className="text-xs font-bold text-slate-700">{label}</p>
                                                        <label className="mt-2 block text-[11px] font-semibold text-slate-500">Horizontal: {point.x}%</label>
                                                        <input type="range" min="0" max="100" value={point.x} disabled={locked} onChange={event => {
                                                            const next = { ...point, x: Number(event.target.value) };
                                                            if (scope === 'settings') updateHomepageSectionSetting(index, 'focalPoint', next);
                                                            else updateHomepageSectionMobileSetting(index, 'focalPoint', next);
                                                        }} className="w-full accent-indigo-600" />
                                                        <label className="mt-2 block text-[11px] font-semibold text-slate-500">Vertical: {point.y}%</label>
                                                        <input type="range" min="0" max="100" value={point.y} disabled={locked} onChange={event => {
                                                            const next = { ...point, y: Number(event.target.value) };
                                                            if (scope === 'settings') updateHomepageSectionSetting(index, 'focalPoint', next);
                                                            else updateHomepageSectionMobileSetting(index, 'focalPoint', next);
                                                        }} className="w-full accent-indigo-600" />
                                                    </div>
                                                ))}
                                            </div>
                                        </SettingsGroup>
                                    </div>
                                )}
                                {section.type === 'FeaturedProducts' && (
                                    <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                                        <ProductSourceControls path={path} source={productSource} locked={locked}
                                            productIds={selectedProductIds} collections={collections}
                                            onChange={source => updateHomepageSectionSetting(index, 'source', source)} />
                                        {(!productSource.type || productSource.type === 'manual') && <>
                                        <div className="mb-3 mt-4 flex items-start justify-between gap-3">
                                            <div>
                                                <p className="text-sm font-bold text-slate-900">Manual product selection</p>
                                                <p className="mt-1 text-xs text-slate-500">{selectedProductIds.length >= MANUAL_PRODUCT_LIMIT
                                                    ? `Limit of ${MANUAL_PRODUCT_LIMIT} reached. Remove a product to select another.`
                                                    : `Choose up to ${MANUAL_PRODUCT_LIMIT} products.`}</p>
                                            </div>
                                            <span className="rounded-full bg-white px-2 py-1 text-[11px] font-bold text-slate-500">
                                                {selectedProductIds.length} selected
                                            </span>
                                        </div>
                                        <UnavailableSelections kind="product" ids={unavailableIds(selectedProductIds, availableProducts)}
                                            locked={locked} onRemove={ids => updateFeaturedProductsSelection(index, ids, false)} />
                                        {selectedProducts.length > 0 && (
                                            <FeaturedProductOrder ids={selectedProductIds} products={selectedProducts} locked={locked}
                                                onChange={productIds => updateHomepageSectionSetting(index, 'source', { type: 'manual', productIds })}
                                                onRemove={id => updateFeaturedProductsSelection(index, id, false)} />
                                        )}
                                        <div className="mb-3 grid grid-cols-1 gap-2">
                                            <label className="relative">
                                                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                                <input
                                                    enterKeyHint="search" value={productPicker.search} data-field-path={path('settings.productIds')} aria-label="Search products"
                                                    onChange={e => changeProductSearch(e.target.value)}
                                                    onKeyDown={e => {
                                                        if (e.key === 'Enter') {
                                                            e.preventDefault();
                                                            loadProductOptions({ page: 1, search: productPicker.search, category: productPicker.category });
                                                        }
                                                    }}
                                                    className={`${inputClass} pl-9`}
                                                    placeholder="Search products"
                                                    disabled={locked}
                                                />
                                            </label>
                                            <select
                                                value={productPicker.category} aria-label="Product category"
                                                onChange={e => {
                                                    const category = e.target.value;
                                                    loadProductOptions({ page: 1, search: productPicker.search, category });
                                                }}
                                                className={inputClass}
                                                disabled={locked}
                                            >
                                                <option value="All">All categories</option>
                                                {availableCategoryOptions.map(category => (
                                                    <option key={category.key} value={category.value}>{category.label}</option>
                                                ))}
                                            </select>
                                            <BuilderButton type="button" variant="secondary" onClick={() => loadProductOptions({ page: 1, search: productPicker.search, category: productPicker.category })} disabled={locked || productPicker.loading}>
                                                {productPicker.loading ? 'Searching...' : 'Search'}
                                            </BuilderButton>
                                        </div>
                                        <div className="max-h-56 space-y-2 overflow-y-auto">
                                            {productPicker.loading || productPicker.error || productPicker.dirty || productOptions.length === 0 ? (
                                                <p role="status" className="rounded-lg border border-dashed border-slate-300 bg-white p-3 text-xs text-slate-500">
                                                    {productPicker.loading ? 'Loading products…' : productPicker.error ? 'Could not load products. Search again to retry.'
                                                        : productPicker.dirty ? 'Press Search to see matching products.'
                                                            : productPicker.search || productPicker.category !== 'All' ? 'No matching products. Try another search or category.' : 'No published products available yet.'}
                                                </p>
                                            ) : productOptions.map(product => {
                                                const productId = product._id;
                                                const selected = selectedProductIds.map(String).includes(String(productId));
                                                return (
                                                    <label key={productId} className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 text-sm">
                                                        <span className="min-w-0">
                                                            <span className="block truncate font-semibold text-slate-800">{product.title}</span>
                                                            {product.previewCard === null && <span className="block text-xs text-amber-800">Unavailable to shoppers</span>}
                                                            <span className="text-xs text-slate-500">{product.category || 'No category'} · ৳ {product.pricing?.sellingPrice || 0}</span>
                                                        </span>
                                                        <input
                                                            type="checkbox"
                                                            checked={selected}
                                                            disabled={locked || (!selected && (selectedProductIds.length >= MANUAL_PRODUCT_LIMIT || product.previewCard === null))}
                                                            onChange={e => updateFeaturedProductsSelection(index, productId, e.target.checked)}
                                                            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                                                        />
                                                    </label>
                                                );
                                            })}
                                        </div>
                                        {!productPicker.dirty && !productPicker.error && productPicker.page < productPicker.pages && (
                                            <BuilderButton
                                                type="button"
                                                variant="secondary"
                                                className="mt-3 w-full"
                                                onClick={() => loadProductOptions({ page: productPicker.page + 1, append: true, search: productPicker.search, category: productPicker.category })}
                                                disabled={locked || productPicker.loading}
                                            >
                                                {productPicker.loading ? 'Loading...' : 'Load more products'}
                                            </BuilderButton>
                                        )}
                                        </>}
                                    </div>
                                )}
                                {section.type === 'Reviews' && (
                                    <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                                        <div className="mb-3 flex items-start justify-between gap-3">
                                            <div>
                                                <p className="text-sm font-bold text-slate-900">Real 5-star testimonials</p>
                                                <p className="mt-1 text-xs text-slate-500">Find a review by customer, product or comment.</p>
                                            </div>
                                            <span className="rounded-full bg-white px-2 py-1 text-[11px] font-bold text-slate-500">
                                                {selectedReviewIds.length} selected
                                            </span>
                                        </div>
                                        <BuilderSelect
                                            label="Review source" data-field-path={path('settings.mode')}
                                            value={section.settings?.mode || (selectedReviewIds.length ? 'selectedReviews' : 'text')}
                                            onChange={e => updateHomepageSectionSetting(index, 'mode', e.target.value)}
                                            disabled={locked}
                                            help="Use real reviews when available, or a manual testimonial as fallback."
                                        >
                                            <option value="selectedReviews">Selected 5-star reviews</option>
                                            <option value="text">Manual testimonial text</option>
                                        </BuilderSelect>
                                        <UnavailableSelections kind="review" ids={unavailableIds(selectedReviewIds, availableReviews)}
                                            locked={locked} onRemove={ids => updateReviewSelection(index, ids, false)} />
                                        {selectedReviews.length > 0 && (
                                            <div className="my-3 space-y-2">
                                                {selectedReviews.map(review => (
                                                    <div key={review._id} className="rounded-lg bg-white p-3 text-sm shadow-sm">
                                                        <div className="flex items-start justify-between gap-3">
                                                            <div className="min-w-0">
                                                                <p className="font-black text-slate-900">{review.name}</p>
                                                                <p className="text-xs font-bold text-amber-500">★★★★★ <span className="text-slate-400">Review ID {String(review._id).slice(-8)}</span></p>
                                                                <p className="mt-1 truncate text-xs text-slate-500">{review.product?.title || 'Product review'}</p>
                                                            </div>
                                                            <button type="button" aria-label={`Remove review by ${review.name}`} onClick={() => updateReviewSelection(index, review._id, false)} disabled={locked} className="grid min-h-11 min-w-11 place-items-center rounded text-red-500 hover:bg-red-50 disabled:opacity-40">
                                                                <X size={14} />
                                                            </button>
                                                        </div>
                                                        <p className="mt-2 line-clamp-2 text-xs leading-5 text-slate-600">{review.comment}</p>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                        <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
                                            <label className="relative">
                                                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                                                <input
                                                    enterKeyHint="search" value={reviewPicker.search} data-field-path={path('settings.reviewIds')} aria-label="Search reviews"
                                                    onChange={e => changeReviewSearch(e.target.value)}
                                                    onKeyDown={e => {
                                                        if (e.key === 'Enter') {
                                                            e.preventDefault();
                                                            loadReviewOptions({ page: 1, search: reviewPicker.search });
                                                        }
                                                    }}
                                                    className={`${inputClass} pl-9`}
                                                    placeholder="Search reviewer, product, or comment"
                                                    disabled={locked}
                                                />
                                            </label>
                                            <BuilderButton type="button" variant="secondary" onClick={() => loadReviewOptions({ page: 1, search: reviewPicker.search })} disabled={locked || reviewPicker.loading}>
                                                {reviewPicker.loading ? 'Searching...' : 'Search'}
                                            </BuilderButton>
                                        </div>
                                        <div className="max-h-64 space-y-2 overflow-y-auto">
                                            {reviewPicker.loading || reviewPicker.error || reviewPicker.dirty || reviewOptions.length === 0 ? (
                                                <p role="status" className="rounded-lg border border-dashed border-slate-300 bg-white p-3 text-xs text-slate-500">
                                                    {reviewPicker.loading ? 'Loading reviews…' : reviewPicker.error ? 'Could not load reviews. Search again to retry.'
                                                        : reviewPicker.dirty ? 'Press Search to see matching reviews.'
                                                            : reviewPicker.search ? 'No matching reviews. Try another search.' : 'No 5-star reviews found yet.'}
                                                </p>
                                            ) : reviewOptions.map(review => {
                                                const selected = selectedReviewIds.map(String).includes(String(review._id));
                                                return (
                                                    <label key={review._id} className="flex items-start justify-between gap-3 rounded-lg bg-white px-3 py-2 text-sm">
                                                        <span className="min-w-0">
                                                            <span className="block truncate font-semibold text-slate-800">{review.name}</span>
                                                            <span className="block text-xs font-bold text-amber-500">★★★★★ <span className="text-slate-400">Review ID {String(review._id).slice(-8)}</span></span>
                                                            <span className="block truncate text-xs text-slate-500">{review.product?.title || 'Product review'}</span>
                                                            <span className="mt-1 block line-clamp-2 text-xs leading-5 text-slate-600">{review.comment}</span>
                                                        </span>
                                                        <input
                                                            type="checkbox"
                                                            checked={selected}
                                                            disabled={locked}
                                                            onChange={e => updateReviewSelection(index, review._id, e.target.checked)}
                                                            className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                                                        />
                                                    </label>
                                                );
                                            })}
                                        </div>
                                        {!reviewPicker.dirty && !reviewPicker.error && reviewPicker.page < reviewPicker.pages && (
                                            <BuilderButton
                                                type="button"
                                                variant="secondary"
                                                className="mt-3 w-full"
                                                onClick={() => loadReviewOptions({ page: reviewPicker.page + 1, append: true, search: reviewPicker.search })}
                                                disabled={locked || reviewPicker.loading}
                                            >
                                                {reviewPicker.loading ? 'Loading...' : 'Load more reviews'}
                                            </BuilderButton>
                                        )}
                                        <div className="mt-3">
                                            <BuilderTextarea
                                                label="Manual fallback text" data-field-path={path('settings.text')}
                                                value={section.settings?.text || ''}
                                                onChange={e => updateHomepageSectionSetting(index, 'text', e.target.value)}
                                                disabled={locked}
                                                help="Used when no real review is selected, or when you choose manual testimonial text."
                                            />
                                        </div>
                                    </div>
                                )}
                                {section.type === 'CategoryList' && (
                                    <div className="mt-3 grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                                        <BuilderInput
                                            label="Max categories" data-field-path={path('settings.maxCategories')}
                                            type="number"
                                            min="1"
                                            max="24"
                                            value={section.settings?.maxCategories || 10}
                                            onChange={e => updateHomepageSectionSetting(index, 'maxCategories', Math.min(Math.max(Number(e.target.value) || 1, 1), 24))}
                                            disabled={locked}
                                            help="Limits how many category links appear."
                                        />

                                    </div>
                                )}
                                {section.type === 'BrandStory' && (
                                    <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                                        <BuilderInput
                                            label="Story image URL" data-field-path={path('settings.imageUrl')}
                                            value={section.settings?.imageUrl || ''}
                                            onChange={event => updateHomepageSectionSetting(index, 'imageUrl', event.target.value)}
                                            disabled={locked}
                                            placeholder="https://..."
                                            help="Used by image-based Story layouts. The standard layout remains text-first."
                                        />
                                        <label className="mt-2 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 focus-within:ring-2 focus-within:ring-indigo-500">
                                            <Upload size={14} />{uploadingThemeImage ? 'Uploading...' : 'Upload story image'}
                                            <input
                                                type="file"
                                                accept="image/png,image/jpeg,image/webp"
                                                className="sr-only"
                                                disabled={locked || uploadingThemeImage}
                                                onChange={event => handleThemeImageUpload(event, url => updateHomepageSectionSetting(index, 'imageUrl', url), { sectionId: section.id })}
                                            />
                                        </label>
                                        <MediaTools label="Story image" value={section.settings?.imageUrl} preset="original" disabled={locked}
                                            onChoose={url => updateHomepageSectionSetting(index, 'imageUrl', url)} />
                                        {section.settings?.imageUrl && <img src={section.settings.imageUrl} alt="" className="mt-3 h-32 w-full rounded-lg border border-slate-200 object-cover" />}
                                    </div>
                                )}
                                {['TextBlock', 'Newsletter', 'FAQ', 'TrustBadges', 'BrandStory', 'PromoBlock'].includes(section.type) && (
                                    <div className="mt-3">
                                        <BuilderTextarea
                                            label="Section text" data-field-path={path('settings.text')}
                                            value={section.settings?.text || ''}
                                            onChange={e => updateHomepageSectionSetting(index, 'text', e.target.value)}
                                            disabled={locked}
                                            help="Shown below the section title on the storefront."
                                        />
                                    </div>
                                )}
                                <div className="mt-3">
                                    <BuilderToggle label="Visible on storefront" data-field-path={path('isEnabled')} checked={section.isEnabled !== false} onChange={() => updateHomepageSection(index, 'isEnabled', section.isEnabled === false)} disabled={locked} />
                                </div>
                                <div className="mt-3 space-y-3">
                                    <SettingsGroup title="Appearance" hint="Layout and device visibility">
                                        {variantOptions.length > 0 && (
                                            <div className="mt-3">
                                                <BuilderSelect
                                                    label="Section layout" data-field-path={path('settings.variant')}
                                                    value={section.settings?.variant || variantOptions[0].value}
                                                    onChange={event => updateHomepageSectionSetting(index, 'variant', event.target.value)}
                                                    disabled={locked || !sectionCapabilities?.variants?.merchantSelectable}
                                                    help={sectionCapabilities?.variants?.merchantSelectable ? 'Changes presentation only; section content and links stay the same.' : sectionCapabilities?.variants?.reason}
                                                >
                                                    {variantOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                                                </BuilderSelect>
                                            </div>
                                        )}
                                        {section.type === 'CategoryList' && (
                                            <BuilderSelect
                                                label="Desktop columns" data-field-path={path('settings.columns')}
                                                help={capabilities.composition.slots.companion?.includes('CategoryList') ? 'The first eligible category section appears beside the hero. One column suits this narrow area; all four column options remain available.' : undefined}
                                                value={section.settings?.columns || 4}
                                                onChange={e => updateHomepageSectionSetting(index, 'columns', Number(e.target.value))}
                                                disabled={locked}
                                            >
                                                <option value={1}>1 column</option>
                                                <option value={2}>2 columns</option>
                                                <option value={3}>3 columns</option>
                                                <option value={4}>4 columns</option>
                                            </BuilderSelect>
                                        )}
                                        <BuilderToggle label="Visible on desktop" data-field-path={path('desktopSettings.isVisible')} checked={section.desktopSettings?.isVisible !== false} onChange={() => updateHomepageSectionDesktopSetting(index, 'isVisible', section.desktopSettings?.isVisible === false)} disabled={locked} />
                                        <BuilderToggle label="Visible on mobile" data-field-path={path('mobileSettings.isVisible')} checked={section.mobileSettings?.isVisible !== false} onChange={() => updateHomepageSectionMobileSetting(index, 'isVisible', section.mobileSettings?.isVisible === false)} disabled={locked} />
                                        {section.type === 'FeaturedProducts' && (
                                            <BuilderSelect label="Desktop columns" data-field-path={path('desktopSettings.columns')} value={section.desktopSettings?.columns || 3} onChange={e => updateHomepageSectionDesktopSetting(index, 'columns', Number(e.target.value))} disabled={locked}>
                                                <option value={2}>2 columns</option>
                                                <option value={3}>3 columns</option>
                                                <option value={4}>4 columns</option>
                                                <option value={5}>5 columns</option>
                                            </BuilderSelect>
                                        )}
                                        {['FeaturedProducts', 'CategoryList'].includes(section.type) && (
                                            <BuilderSelect label="Mobile columns" data-field-path={path('mobileSettings.columns')} value={section.mobileSettings?.columns || 2} onChange={e => updateHomepageSectionMobileSetting(index, 'columns', Number(e.target.value))} disabled={locked}>
                                                <option value={1}>1 column</option>
                                                <option value={2}>2 columns</option>
                                            </BuilderSelect>
                                        )}
                                    </SettingsGroup>
                                    <SettingsGroup title="Advanced settings" hint="Change section type">
                                        <BuilderSelect label="Section type" data-field-path={path('type')} value={section.type || 'FeaturedProducts'} onChange={e => updateHomepageSection(index, 'type', e.target.value)} disabled={locked || !capabilities.sectionStructure.editable}>
                                            {editorSectionOptions.map(option => (
                                                <option key={option.value} value={option.value}>{option.label}</option>
                                            ))}
                                        </BuilderSelect>
                                        <p className="text-xs text-slate-500">Changing the type can change which text, images and products appear here.</p>
                                    </SettingsGroup>
                                </div>
                            </div>
                            {tools}
                        </div>
                    );
            })}
        </div>
    );
}
