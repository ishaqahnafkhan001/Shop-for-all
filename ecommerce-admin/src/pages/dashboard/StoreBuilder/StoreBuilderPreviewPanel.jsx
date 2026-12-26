import { useReducer, useState } from 'react';
import { ArrowLeft, ChevronDown, Eye, Home, Monitor, Pencil, RotateCcw, ShoppingBag, Smartphone, Tablet, X } from 'lucide-react';
import { MobileBuilderDialog } from './shell/MobileBuilderDialog.jsx';
import { useNarrowBuilder } from './hooks/useNarrowBuilder.js';
import { STOREFRONT_VIEWPORTS } from '@scaleup/storefront-renderer/viewports';
import { StorefrontPreview } from './StorefrontPreview.jsx';
import { DeviceSwitcher } from './builderUi.jsx';
import { shopperReducer, startShopping } from './shopperSession.js';
import { loadAutomaticProducts } from './loadAutomaticProducts.js';
import API from '../../../api/api';
import './previewCanvas.css';

const testButton = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg text-sm font-semibold hover:bg-emerald-50 disabled:opacity-45';

const toolStyle = 'min-h-10 rounded-lg border border-[var(--sb-line)] bg-white px-3 text-xs font-semibold text-[var(--sb-ink)] hover:bg-[var(--sb-soft)] disabled:opacity-45';

// Leaving shopper mode unmounts the complete test session, including form data.
function ShopperPreview({ onExit, fluid, ...props }) {
    const [state, dispatch] = useReducer(shopperReducer, props.customPage, initial => ({
        ...startShopping(), ...(initial && { route: { page: 'custom', value: initial.slug } })
    }));
    const cartCount = state.cart.reduce((total, item) => total + item.quantity, 0);
    const visit = href => dispatch({ type: 'visit', href });
    if (fluid) return <MobileBuilderDialog label="Try as shopper" onDismiss={onExit} fullScreen>
        <nav aria-label="Test shopping controls" className="flex shrink-0 items-center justify-between gap-1 border-b border-slate-200 px-2 py-1">
            <button className={testButton} type="button" aria-label="Back" disabled={!state.history.length}
                onClick={() => dispatch({ type: 'back' })}><ArrowLeft size={19} /></button>
            <button className={testButton} type="button" aria-label="Home" onClick={() => visit('/')}><Home size={18} /></button>
            <button className={testButton} type="button" aria-label={`Cart (${cartCount})`} onClick={() => visit('/cart')}><ShoppingBag size={17} />{cartCount}</button>
            <button className={testButton} type="button" aria-label="Reset test" onClick={() => dispatch({ type: 'reset' })}><RotateCcw size={17} /></button>
            <button type="button" onClick={onExit} className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-[var(--sb-brand)] px-3 text-sm font-semibold text-white"><X size={15} />Exit test</button>
        </nav>
        <p className="shrink-0 bg-[var(--sb-soft)] py-1 text-center text-xs font-semibold text-[var(--sb-ink)]">{state.route.page === 'checkout' ? 'Test checkout · Use fictional details only' : 'Test mode · No orders or payments'}</p>
        <StorefrontPreview {...props} fluid previewPage={state.route.page} cartCount={cartCount} shopper={{ ...state, visit, dispatch, compact: true }} />
    </MobileBuilderDialog>;
    return <>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sb-line)] bg-[var(--sb-soft)] px-4 py-2 text-[var(--sb-ink)]">
            <p className="max-w-md flex-1 basis-48 text-xs font-medium"><strong>Shopper test</strong> · No orders or payments are sent. Leaving clears your cart.</p>
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={toolStyle} disabled={!state.history.length} onClick={() => dispatch({ type: 'back' })}>Back</button>
                <button type="button" className={toolStyle} onClick={() => visit('/')}>Home</button>
                <button type="button" className={toolStyle} onClick={() => visit('/cart')}>Cart ({cartCount})</button>
                <button type="button" className={toolStyle} onClick={() => dispatch({ type: 'reset' })}>Reset test</button>
            </div>
        </div>
        <StorefrontPreview {...props} previewPage={state.route.page} cartCount={cartCount} shopper={{ ...state, visit, dispatch }} />
    </>;
}

const readSamplePage = async id => (await API.get('/store-builder/admin/chapter-pages/' + encodeURIComponent(id))).data.src;
const loadCatalogPage = async (page, signal, filters) => (
    await API.get('/store-builder/admin/catalog', { params: { page, ...filters }, signal })
).data;

export function StoreBuilderPreviewPanel({
    heroSelection,
    shopKey,
    mobileWorkspace,
    shopperMode,
    setShopperMode,
    page,
    onSwitchPage,
    previewPages,
    previewPage,
    setPreviewPage,
    device,
    setDevice,
    theme,
    setTheme,
    planAccess,
    branding,
    trustedBadge,
    shopVerification,
    storewideDiscount,
    shopName,
    availableProducts,
    collections,
    previewCatalog,
    onEmptySectionsChange,
    productCategories,
    productCategoryDetails,
    availableReviews,
    activeElement,
    selectEditorTarget,
    toggleHomepageSectionVisibility,
    onMoveSection
}) {
    const [previewZoom, setPreviewZoom] = useState('fit');
    const [showDevices, setShowDevices] = useState(false);
    // Tapping a section opens Settings on phones. The floating desktop toolbar
    // would cover the selected text, including after the merchant taps Done.
    const narrow = useNarrowBuilder();
    const viewport = STOREFRONT_VIEWPORTS[device] || STOREFRONT_VIEWPORTS.desktop;
    const DeviceIcon = device === 'desktop' ? Monitor : device === 'tablet' ? Tablet : Smartphone;
    const changeView = id => {
        if (id === 'home' && page) onSwitchPage('');
        else if (id.startsWith('page:')) onSwitchPage(id.slice(5));
        else setPreviewPage(id);
    };
    const currentPage = previewPage === 'home' && page ? 'page:' + page.id : previewPage;
    const Preview = shopperMode ? ShopperPreview : StorefrontPreview;
    const fillHeight = !shopperMode && (device === 'desktop' || device === 'tablet') && previewZoom === 'fit';

    return (
        <section id="builder-workspace-preview" tabIndex={-1} aria-label="Storefront preview workspace"
            className={`sb-canvas ${mobileWorkspace === 'structure' && !shopperMode ? 'max-md:hidden' : ''} ${fillHeight ? 'flex flex-col' : 'block'}`}>
            <div className={`sb-canvas-tools ${mobileWorkspace === 'edit' ? 'hidden md:flex' : 'flex'}`}>
                <h2 className="sr-only">Live preview</h2>
                {!shopperMode && <select
                    aria-label={!narrow && theme.customPages?.length ? 'Preview custom page' : 'Preview page'}
                    value={currentPage}
                    onChange={event => changeView(event.target.value)}
                    className="sb-canvas-page"
                >
                    {previewPages.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
                    {theme.customPages?.map(item => <option key={item.id} value={'page:' + item.id}>{item.title}</option>)}
                </select>}
                <button type="button" className="sb-canvas-size" aria-label="Preview device and zoom"
                    aria-expanded={showDevices} aria-controls="sb-preview-devices" onClick={() => setShowDevices(value => !value)}>
                    <DeviceIcon size={17} aria-hidden />
                    <span>{viewport.width}px</span>
                    <ChevronDown size={14} aria-hidden />
                </button>
                <div id="sb-preview-devices" className="sb-canvas-devices" data-expanded={showDevices}>
                    <DeviceSwitcher value={device} onChange={setDevice} />
                    <select aria-label="Preview zoom" value={previewZoom} onChange={event => setPreviewZoom(event.target.value)}>
                        <option value="fit">Fit</option>
                        <option value="0.75">75%</option>
                        <option value="1">100%</option>
                    </select>
                </div>
                <div className="sb-canvas-modes" role="group" aria-label="Preview mode">
                    {shopperMode && <button type="button" onClick={() => setShopperMode(false)}>
                        <Pencil size={15} aria-hidden /> Edit
                    </button>}
                    <button type="button" aria-pressed={Boolean(shopperMode)} onClick={() => setShopperMode(true)}>
                        <Eye size={16} aria-hidden /> Try as shopper
                    </button>
                </div>
            </div>
            <Preview
                {...(shopperMode && { fluid: narrow, onExit: () => setShopperMode(false) })}
                shopKey={shopKey}
                loadAutomaticProducts={loadAutomaticProducts}
                loadCatalogPage={loadCatalogPage}
                readSamplePage={readSamplePage}
                previewCatalog={previewCatalog}
                onEmptySectionsChange={onEmptySectionsChange}
                trustedBadge={trustedBadge}
                shopVerification={shopVerification}
                theme={theme}
                setTheme={shopperMode ? undefined : setTheme}
                collections={collections}
                planAccess={planAccess}
                branding={branding}
                storewideDiscount={Number(storewideDiscount) || 0}
                shopName={shopName}
                device={device}
                customPage={previewPage === 'home' ? page : undefined}
                previewPage={previewPage}
                previewZoom={previewZoom}
                fillHeight={fillHeight}
                showBannerCue={narrow && !shopperMode && mobileWorkspace === 'preview' && previewPage === 'home' && !page}
                availableProducts={availableProducts}
                availableCategories={productCategoryDetails?.length ? productCategoryDetails : productCategories}
                availableReviews={availableReviews}
                activeElement={narrow ? null : activeElement}
                heroSelection={heroSelection}
                onSelectElement={shopperMode ? undefined : selectEditorTarget}
                onMoveSection={onMoveSection}
                onToggleSectionVisibility={toggleHomepageSectionVisibility}
            />
            {!shopperMode && <p className="sb-canvas-caption hidden xl:flex">
                <span>Click a heading to edit it directly.</span>
                <span className="tabular-nums">{viewport.width}{fillHeight ? ' px wide' : ` × ${viewport.height} px`}</span>
            </p>}
        </section>
    );
}
