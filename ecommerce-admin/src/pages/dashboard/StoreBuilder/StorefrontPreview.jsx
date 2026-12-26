import {hasJourneySearch, PreviewSearch} from '@scaleup/storefront-renderer/presentation/JourneySearch';
import { StudioProvider } from '@scaleup/storefront-renderer/studio';
import { CheckoutBrandingBanner, CheckoutTrustBadges } from '@scaleup/storefront-renderer/presentation/CheckoutSections';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { StorefrontPreviewFrame } from './StorefrontPreviewFrame.jsx';
import { PreviewReaderButton } from './PreviewReaderButton.jsx';
import { PreviewCommercePage } from './PreviewCommercePages.jsx';
import { ShopperCatalog } from './ShopperCatalog.jsx';
import { previewListing } from './shopperSession.js';
import { useAutomaticProducts } from './hooks/useAutomaticProducts.js';
import { usePreviewCatalog } from './hooks/usePreviewCatalog.js';
import { normalizeProduct } from '@scaleup/storefront-renderer/product-data';
import { PresentationRuntime, NativeImage } from '@scaleup/storefront-renderer/presentation/Runtime';
import { STOREFRONT_VIEWPORTS } from '@scaleup/storefront-renderer/viewports';
import { createPreviewEditor } from './createPreviewEditor.js';
import {
    ReferenceStorefrontFooter,
    ReferenceStorefrontHeader,
    ReferenceStorefrontHome,
    getReferenceThemeStyle
} from '@scaleup/storefront-renderer';
import { getStorefrontPresentationVariant, resolveEffectiveTheme } from '@scaleup/storefront-theme';

const getCategoryName = (category) => (
    typeof category === 'string'
        ? category.trim()
        : String(category?.name || category?.title || category?.label || category?.slug || '').trim()
);

const PreviewLink = ({ href, children, className, ...props }) => {
    const anchorProps = { ...props };
    delete anchorProps.prefetch;
    return (
        <a href={href || '#'} className={className} {...anchorProps} onClick={event => { anchorProps.onClick?.(event); event.preventDefault(); }}>
            {children}
        </a>
    );
};

export const CheckoutBrandingPreview = ({ theme, shopName }) => {
    const resolved = resolveEffectiveTheme(theme, { shopName });
    return <div className="sf-presentation" data-sf-presentation={getStorefrontPresentationVariant(resolved) === 'default' ? undefined : getStorefrontPresentationVariant(resolved)} style={getReferenceThemeStyle(resolved)}><CheckoutBrandingBanner checkoutBranding={resolved.checkoutBranding} /><CheckoutTrustBadges /></div>;
};

export const StorefrontPreviewContent = ({
    theme,
    planAccess,
    branding,
    storewideDiscount,
    shopName,
    trustedBadge,
    shopVerification,
    cartCount = 3,
    previewPage = 'home',
    customPage: editingPage,
    readOnly = false,
    availableProducts = [],
    shopKey,
    loadAutomaticProducts,
    readSamplePage,
    readerButton,
    onEmptySectionsChange,
    previewCatalog,
    loadCatalogPage,
    availableCategories = [],
    availableReviews = [],
    shopper,
    collections = [],
    setTheme,
    activeElement,
    heroSelection,
    showBannerCue,
    onSelectElement,
    onMoveSection,
    onToggleSectionVisibility
}) => {
    const resolved = resolveEffectiveTheme(theme || {}, { planAccess, branding, shopName });
    const current = shopper ? (shopper.route.page === 'custom' && resolved.customPages?.find(item => item.slug === shopper.route.value)) : editingPage;
    const customPage = current && resolved.customPages?.find(item => item.id === current.id);
    const normalizedTheme = customPage ? { ...resolved, homepageSections: customPage.sections } : resolved;
    const automatic = useAutomaticProducts(normalizedTheme.homepageSections, shopKey, loadAutomaticProducts, shopper);
    // Reuse the resolved homepage request without treating failures as empty
    // rows or replacing the homepage status while previewing a custom page.
    const emptyKey = customPage ? null : JSON.stringify(automatic.emptyIds);
    useEffect(() => {
        if (emptyKey !== null) onEmptySectionsChange?.(emptyKey);
    }, [emptyKey, onEmptySectionsChange]);
    const sample = new Map(availableProducts.map(item => [String(item._id), item]));
    automatic.details.forEach((item, id) => sample.set(id, item));
    const eligible = item => item && sample.get(String(item._id))?.previewCard !== null;
    const route = shopper?.route;
    const listing = route && previewListing(route, loadCatalogPage ? [] : [...sample.values()].filter(eligible).map(normalizeProduct), availableCategories, collections);
    const catalog = usePreviewCatalog(previewCatalog, loadCatalogPage, route, listing);
    for (const item of catalog.details || []) {
        if (eligible(item)) sample.set(String(item._id), item);
    }
    const products = [...sample.values()].filter(eligible).map(normalizeProduct).filter(Boolean);
    const catalogProducts = catalog.products
        ? catalog.products.filter(eligible).map(item => normalizeProduct(item.previewCard || item)).filter(Boolean)
        : products;
    const previewCategories = availableCategories.length
        ? availableCategories
        : [...new Set(products.map(product => product.category).filter(Boolean))];
    const categoryNames = [...new Set(previewCategories.map(getCategoryName).filter(Boolean))];
    const categoryDetails = previewCategories.filter(category => category && typeof category === 'object');
    const previewSectionProducts = useMemo(() => {
        const productMap = new Map(products.map(product => [String(product._id), product]));
        Object.entries(previewCatalog?.productsById || {}).forEach(([id, product]) => productMap.set(id, normalizeProduct(product)));
        // Fresh picker results take precedence over the opening snapshot. A null
        // public card means the product is no longer eligible for storefront use.
        availableProducts.forEach(product => {
            if (!Object.hasOwn(product, 'previewCard')) return;
            if (product.previewCard) productMap.set(String(product._id), normalizeProduct(product.previewCard));
            else productMap.delete(String(product._id));
        });
        return (normalizedTheme.homepageSections || []).reduce((acc, section) => {
            if (!['FeaturedProducts', 'Collection', 'CollectionShowcase'].includes(section.type)) return acc;
            const sectionId = section.id || section._id;
            if (automatic.rows.has(sectionId)) {
                acc[sectionId] = automatic.rows.get(sectionId).map(normalizeProduct).filter(Boolean);
                return acc;
            }
            const productIds = section.settings?.productIds || section.settings?.source?.productIds || section.source?.productIds || [];
            if (!sectionId || !Array.isArray(productIds) || productIds.length === 0) return acc;
            acc[sectionId] = productIds.map(id => productMap.get(String(id))).filter(Boolean);
            return acc;
        }, {});
    }, [products, availableProducts, previewCatalog, normalizedTheme.homepageSections, automatic.rows]);
    const previewSectionReviews = useMemo(() => {
        const reviewMap = new Map(availableReviews.map(review => [String(review._id), review]));
        return (normalizedTheme.homepageSections || []).reduce((acc, section) => {
            if (section.type !== 'Reviews') return acc;
            const sectionId = section.id || section._id;
            const reviewIds = section.settings?.reviewIds || [];
            if (!sectionId || !Array.isArray(reviewIds) || reviewIds.length === 0) return acc;
            acc[sectionId] = reviewIds.map(id => reviewMap.get(String(id))).filter(Boolean);
            return acc;
        }, {});
    }, [availableReviews, normalizedTheme.homepageSections]);
    const editor = useMemo(() => shopper || readOnly ? null : createPreviewEditor({ theme, activeElement, heroSelection, onSelectElement, onMoveSection, onToggleSectionVisibility, setTheme, planAccess, branding }),
        [activeElement, heroSelection, theme, onSelectElement, onMoveSection, onToggleSectionVisibility, setTheme, planAccess, branding, shopper, readOnly]);
    const root = useRef(null);
    useLayoutEffect(() => {
        if (!route || !root.current) return;
        const doc = root.current.ownerDocument;
        const target = route.anchor && doc.getElementById(route.anchor);
        if (target) target.scrollIntoView({ block: 'start' });
        else doc.defaultView.scrollTo(0, 0);
        const focus = route.page === 'search' ? doc.querySelector('input[aria-label^="Search catalog"], .js-finder input') : root.current;
        focus?.focus({ preventScroll: true });
    }, [route]);

    // Route all links inside the sandbox, including policy and checkout links
    // rendered by shared components. No navigation reaches the parent dashboard.
    const follow = event => {
        const anchor = event.target.closest?.('a[href]');
        if (!anchor) return;
        event.preventDefault();
        const href = anchor.getAttribute('href');
        if (href && href !== '#') shopper.visit(href);
    };
    const renderPreviewPage = () => {
        if (shopper) {
            const value = route.value;
            if (route.page === 'search' && hasJourneySearch(normalizedTheme.presentationVariant)) {
                return <PreviewSearch theme={normalizedTheme} products={products} Link={PreviewLink}
                    catalog={loadCatalogPage ? catalog : undefined}
                    close={()=>shopper.dispatch({type:'back'})}/>;
            }
            if (previewPage === 'home' || customPage || listing) return <ShopperCatalog customPage={customPage} key={shopper.history.length}
                controls={catalog.actions} catalogProducts={loadCatalogPage ? catalogProducts : undefined}
                shopper={shopper} listing={listing} theme={normalizedTheme} shopName={shopName || 'Store preview'}
                categories={route.page === 'category' ? [listing.title] : categoryNames} categoryDetails={categoryDetails} sectionProducts={previewSectionProducts}
                sectionReviews={previewSectionReviews} products={products} storewideDiscount={storewideDiscount} LinkComponent={PreviewLink} />;
            const product = products.find(item => item.slug === value || String(item._id) === value);
            return <PreviewCommercePage key={`${previewPage}-${value || ''}`} page={previewPage} shopper={shopper}
                theme={normalizedTheme} shopName={shopName} products={products} reviews={availableReviews} selectedProduct={product} />;
        }
        if (previewPage !== 'home') return <PreviewCommercePage key={`${previewPage}-${products[0]?._id || 'empty'}`} page={previewPage} theme={normalizedTheme} shopName={shopName} products={products} reviews={availableReviews} />;

        return (
            <ReferenceStorefrontHome
                customPage={customPage}
                theme={normalizedTheme}
                shopName={shopName || 'Store preview'}
                subdomain="preview"
                cartCount={cartCount}
                storewideDiscount={storewideDiscount}
                products={catalogProducts}
                categories={categoryNames}
                categoryDetails={categoryDetails}
                sectionProducts={previewSectionProducts}
                sectionReviews={previewSectionReviews}
                {...catalog.actions}
                onProductBuyNow={() => {}}
                preview
                previewDevice={undefined}
                editor={editor}
                LinkComponent={PreviewLink}
            />
        );
    };

    return <PresentationRuntime value={{ Link: PreviewLink, Image: NativeImage }}>
        <StudioProvider theme={normalizedTheme} readSamplePage={readSamplePage} readerButton={readerButton} cart={shopper?.cart} products={products}
            change={(id, quantity) => shopper?.dispatch({type:'quantity', id, quantity})}
            order={(product, {selectedVariant, quantity}, buyNow) => {
                if (!shopper) return;
                const attributes = selectedVariant && Object.fromEntries((selectedVariant.attributes || []).map(a => [a.name,a.value]));
                shopper.dispatch({type:'add', product, quantity, attributes, buyNow, stay: !buyNow});
                return true;
            }}>
        <div ref={root} data-canvas-editor={editor ? (showBannerCue ? 'touch' : '') : undefined} tabIndex={shopper ? -1 : undefined} inert={readOnly} onClickCapture={shopper ? follow : undefined}
            onAuxClick={event => event.preventDefault()} onSubmitCapture={event => event.preventDefault()}
            className="sf-presentation" style={{ ...getReferenceThemeStyle(normalizedTheme), minHeight: '100vh' }} data-sf-presentation={getStorefrontPresentationVariant(normalizedTheme) === 'default' ? undefined : getStorefrontPresentationVariant(normalizedTheme)}>
            <ReferenceStorefrontHeader theme={normalizedTheme} shopName={shopName || 'Store preview'} subdomain="preview" cartCount={cartCount} trustedBadge={trustedBadge} shopVerification={shopVerification} editor={editor} LinkComponent={PreviewLink}
                onSearch={shopper ? () => shopper.visit('/search') : undefined} />
            {shopper?.message && <div role="status" className="fixed inset-x-3 top-24 z-[100] flex items-center justify-between gap-3 rounded-xl bg-indigo-950 px-4 py-3 text-sm font-semibold text-white shadow-lg">
                {shopper.message}
                <button type="button" className="p-2 underline" onClick={() => shopper.dispatch({ type: 'message', text: '' })}>Dismiss</button>
            </div>}
            {!shopper && previewPage === 'home' && (automatic.failed || automatic.loading || automatic.empty.length > 0) &&
                <div role="status" className="m-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-950">
                    {automatic.failed ? <>Could not preview automatic products. <button type="button" className="underline" onClick={automatic.retry}>Retry</button></>
                        : automatic.loading ? 'Loading automatic products…'
                            : <>Hidden until products match · {automatic.empty.join(', ')}</>}
                </div>}
            {renderPreviewPage()}
            {catalog.failed && <p role="alert" className="p-3 text-center text-sm text-red-800">
                Could not load products. <button type="button" className="underline" onClick={catalog.retry}>Retry this page</button>
            </p>}
            <ReferenceStorefrontFooter showPlatformBranding={planAccess?.features?.platformBrandingRemoval !== true} theme={normalizedTheme} shopName={shopName || 'Store preview'} subdomain="preview" cartCount={cartCount} shopVerification={shopVerification} editor={editor} LinkComponent={PreviewLink} />
        </div>
    </StudioProvider></PresentationRuntime>;
};

// Some engines suppress even parent-owned event listeners in a scriptless
// iframe. Probe the actual preview document without changing its sandbox.
function supportsPreviewClicks(doc) {
    const button = doc.createElement('button');
    let received = false;
    button.addEventListener('click', () => { received = true; }, { once: true });
    button.click();
    return received;
}

export function StorefrontPreview({ device = 'desktop', previewZoom = 'fit', thumbnail = false, fluid = false, fillHeight = false, frameTitle, onFrameReady, ...props }) {
    const viewport = STOREFRONT_VIEWPORTS[device] || STOREFRONT_VIEWPORTS.desktop;
    const [nativeReader, setNativeReader] = useState(false);
    const testReader = Boolean(props.shopper && props.theme?.presentationVariant === 'chapter');
    const ready = useCallback(doc => {
        setNativeReader(testReader && !supportsPreviewClicks(doc));
        return onFrameReady?.(doc);
    }, [testReader, onFrameReady]);
    return <div data-preview-device={device} className={fluid ? 'min-h-0 flex-1' : thumbnail ? '' : fillHeight ? 'flex grow flex-col' : 'rounded-lg border border-slate-200 bg-slate-100 sm:p-3'}>
        <StorefrontPreviewFrame fluid={fluid} fillHeight={fillHeight} width={viewport.width} height={thumbnail ? 740 : viewport.height}
            onFrameReady={ready} title={frameTitle || `${props.shopName || 'Store'} ${props.previewPage || 'home'} preview`} zoom={previewZoom} thumbnail={thumbnail}>
            <StorefrontPreviewContent {...props} device={device} readerButton={nativeReader ? PreviewReaderButton : undefined} />
        </StorefrontPreviewFrame>
    </div>;
}
