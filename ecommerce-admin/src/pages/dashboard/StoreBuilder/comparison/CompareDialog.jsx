import { useLayoutEffect, useRef, useState } from 'react';
import { Columns2, X } from 'lucide-react';
import { StorefrontPreview } from '../StorefrontPreview.jsx';
import { DeviceSwitcher } from '../builderUi.jsx';
import { previewPages } from '../hooks/usePreviewMode.js';
import { loadAutomaticProducts } from '../loadAutomaticProducts.js';
import { comparisonPages, linkScroll } from './compareStorefront.js';

export default function CompareDialog({ published, draft, revision, initialDevice, initialPage, preview, changes, conflict, onClose }) {
    const dialog = useRef(null);
    const [device, setDevice] = useState(initialDevice);
    const [selected, setSelected] = useState(initialPage);
    const [mode, setMode] = useState(() => window.matchMedia('(max-width: 767px)').matches ? 'draft' : 'both');
    const [sync, setSync] = useState(true);
    const [scroll] = useState(linkScroll);
    const pages = preview.planAccess?.storeBuilderAccess === 'full'
        ? comparisonPages(published.theme, draft.theme, previewPages) : previewPages;
    const page = pages.find(item => item.id === selected) || pages[0];
    const custom = page.id.startsWith('page:');
    useLayoutEffect(() => {
        const node = dialog.current;
        const trigger = document.activeElement;
        node.showModal();
        return () => {
            node.close();
            trigger?.focus?.({ preventScroll: true });
        };
    }, []);

    return <dialog ref={dialog} aria-labelledby="compare-heading" onCancel={onClose}
        className="fixed inset-0 m-auto h-[96dvh] max-h-[100dvh] w-[min(98vw,1800px)] max-w-none overflow-y-auto rounded-2xl bg-slate-50 text-slate-900 shadow-2xl backdrop:bg-slate-950/60">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 py-2 sm:px-6 sm:py-3">
            <div className="flex items-center gap-2">
                <Columns2 size={19} className="hidden sm:block" />
                <h2 id="compare-heading" className="text-sm font-black sm:text-lg">Compare storefronts</h2>
            </div>
            <button type="button" onClick={onClose} aria-label="Close comparison"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-slate-200 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <div className="space-y-4 p-3 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex min-w-0 max-w-full items-center gap-2 text-sm font-bold">Page
                    <select aria-label="Compare page" className="min-h-11 min-w-0 max-w-[min(18rem,65vw)] rounded-lg border border-slate-200 bg-white px-2"
                        value={page.id} onChange={event => setSelected(event.target.value)}>
                        {pages.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
                    </select>
                </label>
                <DeviceSwitcher value={device} onChange={setDevice} />
                <div role="group" aria-label="Comparison layout" className="flex flex-wrap rounded-lg border border-slate-200 bg-white p-1">
                    {[['both', 'Side by side'], ['published', 'Published'], ['draft', 'Draft']].map(([key, text]) =>
                        <button type="button" key={key} aria-pressed={mode === key} onClick={() => setMode(key)}
                            className={`min-h-9 rounded-md px-2.5 text-xs font-bold ${mode === key ? 'bg-slate-950 text-white' : 'text-slate-700 hover:bg-slate-50'}`}>{text}</button>)}
                </div>
                <label className="flex min-h-9 items-center gap-2 text-xs font-bold">
                    <input className="size-4" type="checkbox" checked={sync} onChange={event => {
                        setSync(event.target.checked);
                        scroll.setEnabled(event.target.checked);
                    }} />Sync scrolling
                </label>
            </div>
            {conflict && <p role="alert" className="rounded-lg bg-amber-100 p-3 text-sm text-amber-950">A newer version may be available. This comparison uses the published revision you loaded.</p>}
            <div className={mode === 'both' ? 'grid grid-cols-2 gap-2 sm:gap-4' : 'grid grid-cols-1'}>
                {['published', 'draft'].map(side => {
                    const version = side === 'published' ? published : draft;
                    const hidden = mode !== 'both' && mode !== side;
                    const title = side === 'published' ? 'Published' : 'Draft';
                    return <section key={side} aria-label={title + ' storefront'} inert={hidden}
                        className={`min-w-0 space-y-2 ${mode !== 'both' ? 'col-start-1 row-start-1' : ''} ${hidden ? 'invisible' : ''}`}>
                        <div className="flex flex-wrap items-center gap-2">
                            <h3 className={`rounded-full px-3 py-1 text-xs font-bold ${side === 'draft' ? 'bg-indigo-100 text-indigo-900' : 'bg-emerald-100 text-emerald-900'}`}>{title}</h3>
                            <span className="min-w-0 break-all text-xs text-slate-500">{side === 'published' ? 'Revision ' + revision : 'Unpublished preview'}
                                {page[side] && ' · /pages/' + page[side].slug}</span>
                        </div>
                        {custom && !page[side] ? <p className="grid min-h-44 place-items-center rounded-lg border border-dashed border-slate-300 bg-white p-3 text-center text-sm text-slate-600">
                            {side === 'published' ? 'This page is new in your draft.' : 'This page was removed from your draft.'}
                        </p> : <StorefrontPreview key={page.id + '-' + device} {...preview}
                            frameTitle={title + ' storefront preview'} readOnly onFrameReady={scroll.attach}
                            loadAutomaticProducts={loadAutomaticProducts} theme={version.theme} storewideDiscount={Number(version.storewideDiscount) || 0}
                            previewPage={custom ? 'home' : page.id} customPage={page[side]} device={device} />}
                    </section>;
                })}
            </div>
            <p className="text-xs text-slate-600">Read-only previews use the same sample catalog. Scroll inside either preview to check the rest of the page.</p>
            <details className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
                <summary className="cursor-pointer font-bold">Changes in this draft ({changes.length})</summary>
                <ul className="mt-2 space-y-2 break-words">{changes.map((change, index) => <li key={index}><strong>{change.area}</strong> {change.message}</li>)}</ul>
            </details>
        </div>
    </dialog>;
}
