import { useReducer, useState } from 'react';
import { ArrowLeft, Home, RotateCcw, ShoppingBag, X } from 'lucide-react';
import { MobileBuilderDialog } from './shell/MobileBuilderDialog.jsx';
import { useNarrowBuilder } from './hooks/useNarrowBuilder.js';
import { STOREFRONT_VIEWPORTS } from '@scaleup/storefront-renderer/viewports';
import { StorefrontPreview } from './StorefrontPreview.jsx';
import { DeviceSwitcher } from './builderUi.jsx';
import { shopperReducer, startShopping } from './shopperSession.js';
import { loadAutomaticProducts } from './loadAutomaticProducts.js';
import API from '../../../api/api';

const testButton = 'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg text-sm font-semibold hover:bg-slate-100 disabled:opacity-45';

const toolStyle = 'min-h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-45';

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
            <button type="button" onClick={onExit} className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-slate-950 px-3 text-sm font-bold text-white"><X size={15} />Exit test</button>
        </nav>
        <p className="shrink-0 bg-indigo-50 py-1 text-center text-xs font-semibold text-indigo-950">{state.route.page === 'checkout' ? 'Test checkout · Use fictional details only' : 'Test mode · No orders or payments'}</p>
        <StorefrontPreview {...props} fluid previewPage={state.route.page} cartCount={cartCount} shopper={{ ...state, visit, dispatch, compact: true }} />
    </MobileBuilderDialog>;
    return <>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-indigo-50 p-3 text-indigo-950">
            <p className="max-w-md text-xs font-medium"><strong>Shopper test</strong> · Browse a sample of your products. No orders or payments are sent. Leaving clears your cart.</p>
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

export function StoreBuilderPreviewPanel({
    shopKey,
    mobileWorkspace,
    setMobileWorkspace,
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
    toggleHomepageSectionVisibility
}) {
    const [previewZoom, setPreviewZoom] = useState('fit');
    // Tapping a section opens Settings on phones. The floating desktop toolbar
    // would cover the selected text, including after the merchant taps Done.
    const narrow = useNarrowBuilder();
    const viewport = STOREFRONT_VIEWPORTS[device] || STOREFRONT_VIEWPORTS.desktop;
    const changeView = id => {
        if (id === 'home' && page) onSwitchPage('');
        else if (id.startsWith('page:')) onSwitchPage(id.slice(5));
        else setPreviewPage(id);
    };
    const currentPage = previewPage === 'home' && page ? 'page:' + page.id : previewPage;
    const Preview = shopperMode ? ShopperPreview : StorefrontPreview;

    return (
        <section id="builder-workspace-preview" tabIndex={-1} aria-label="Storefront preview workspace" className={`${mobileWorkspace === 'preview' || mobileWorkspace === 'edit' ? 'block' : 'hidden'} min-w-0 rounded-lg border border-slate-200 bg-white shadow-sm sm:p-4 xl:block`}>
            <div className={`mb-2 flex-wrap items-center justify-between gap-2 p-2 sm:mb-4 sm:gap-3 sm:p-0 ${mobileWorkspace === 'edit' ? 'hidden xl:flex' : 'flex'}`}>
                <div className="max-sm:sr-only">
                    <h2 className="text-base font-bold text-slate-950">Live preview <span className="whitespace-nowrap text-xs font-medium text-slate-500">{viewport.width} × {viewport.height} px</span></h2>
                    {!shopperMode && <p className="mt-1 text-xs text-slate-500">
                        <span className="xl:hidden">Tap a heading to change its text.</span>
                        <span className="hidden xl:inline">Click a heading to edit it.</span>
                    </p>}
                </div>
                <div className="inline-flex rounded-xl bg-slate-100 p-1" role="group" aria-label="Preview mode">
                    {[[false, 'Edit'], [true, 'Try as shopper']].map(([mode, label]) => {
                        const active = Boolean(shopperMode) === mode;
                        return <button key={label} type="button" aria-pressed={active} onClick={() => setShopperMode(mode)}
                            className={`min-h-11 rounded-lg px-2 text-xs font-bold sm:px-3 ${active ? 'bg-indigo-700 text-white' : 'text-slate-700 hover:bg-white'}`}>{label}</button>;
                    })}
                </div>
                <div className="flex flex-wrap items-center gap-2 max-sm:contents">
                    <div className="max-sm:order-3"><DeviceSwitcher value={device} onChange={setDevice} /></div>
                    {!shopperMode && <>
                    <label className="flex min-h-11 min-w-0 max-w-full items-center gap-2 text-sm font-semibold max-sm:order-2 xl:hidden"><span className="max-sm:sr-only">Page</span>
                        <select aria-label="Preview page" value={currentPage} onChange={event => changeView(event.target.value)} className="min-h-11 min-w-0 max-w-[50vw] rounded-lg border border-slate-200 bg-white px-2 max-sm:w-[min(30vw,7rem)] max-sm:px-1">
                            {previewPages.map(page => <option key={page.id} value={page.id}>{page.label}</option>)}
                            {theme.customPages?.map(item => <option key={item.id} value={'page:' + item.id}>{item.title}</option>)}
                        </select>
                    </label>
                    <div className="hidden flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-1 xl:inline-flex">
                        {previewPages.map(page => (
                            <button title={'Preview ' + page.label}
                                key={page.id}
                                type="button"
                                aria-pressed={currentPage === page.id}
                                onClick={() => changeView(page.id)}
                                className={`rounded-md px-3 py-1.5 text-xs font-black transition focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                                    currentPage === page.id
                                        ? 'bg-slate-950 text-white'
                                        : 'text-slate-600 hover:bg-white hover:text-slate-950'
                                }`}
                            >
                                {page.label}
                            </button>
                        ))}
                        {theme.customPages?.length > 0 && <select aria-label="Preview custom page" value={currentPage.startsWith('page:') ? currentPage : ''}
                            onChange={e => changeView(e.target.value)} className="max-w-36 rounded-md border border-slate-200 bg-white p-1 text-xs font-bold">
                            <option disabled value="">Pages</option>
                            {theme.customPages.map(item => <option key={item.id} value={'page:' + item.id}>{item.title}</option>)}
                        </select>}
                    </div>
                    </>}
                    <label className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-slate-500 max-sm:order-4 max-sm:min-h-11 max-sm:px-1">
                        <span className="sr-only">Preview zoom</span>
                        <select
                            value={previewZoom}
                            onChange={event => setPreviewZoom(event.target.value)}
                            className="bg-transparent text-xs font-black text-slate-700 outline-none"
                            aria-label="Preview zoom"
                        >
                            <option value="fit">Fit</option>
                            <option value="0.75">75%</option>
                            <option value="1">100%</option>
                        </select>
                    </label>
                    {!shopperMode && <button
                        type="button"
                        onClick={() => setMobileWorkspace('edit')}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-black text-slate-600 transition hover:bg-slate-50 max-sm:hidden xl:hidden"
                    >
                        Edit selected
                    </button>}
                </div>
            </div>
            <Preview
                {...(shopperMode && { fluid: narrow, onExit: () => setShopperMode(false) })}
                shopKey={shopKey}
                loadAutomaticProducts={loadAutomaticProducts}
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
                availableProducts={availableProducts}
                availableCategories={productCategoryDetails?.length ? productCategoryDetails : productCategories}
                availableReviews={availableReviews}
                activeElement={narrow ? null : activeElement}
                onSelectElement={shopperMode ? undefined : selectEditorTarget}
                onToggleSectionVisibility={toggleHomepageSectionVisibility}
            />
        </section>
    );
}
