import { useEffect, useRef, useState } from 'react';
import { ChevronsDown, ChevronsUp, LockKeyhole, PanelRightClose } from 'lucide-react';

export function StoreBuilderEditorPanel({
    mobileWorkspace,
    inspectorOpen,
    selectedLabel,
    selectedIsLockedLayout,
    planRestriction,
    setMobileWorkspace,
    onCloseInspector,
    children
}) {
    const [expanded, setExpanded] = useState(false);
    const sheet = useRef(null);
    const startY = useRef(null);
    const editing = mobileWorkspace === 'edit';
    useEffect(() => {
        if (!editing) return;
        const node = sheet.current;
        const viewport = window.visualViewport;
        let frame;
        const resize = () => {
            const keyboard = viewport ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
            node.style.setProperty('--keyboard-offset', keyboard + 'px');
            node.style.setProperty('--visible-height', (viewport?.height || window.innerHeight) + 'px');
            cancelAnimationFrame(frame);
            // The virtual keyboard can shrink the panel after focus has moved.
            // Scroll only the panel, leaving the preview and page in place.
            if (!viewport || window.innerHeight - viewport.height < 100) return;
            frame = requestAnimationFrame(() => {
                const field = document.activeElement;
                if (!node.contains(field) || !field.matches('input, textarea, select')) return;
                const rect = field.getBoundingClientRect();
                const top = node.firstElementChild.getBoundingClientRect().bottom + 8;
                const bottom = node.getBoundingClientRect().bottom - 8;
                if (rect.top < top || rect.height > bottom - top) node.scrollTop += rect.top - top;
                else if (rect.bottom > bottom) node.scrollTop += rect.bottom - bottom;
            });
        };
        resize();
        viewport?.addEventListener('resize', resize);
        viewport?.addEventListener('scroll', resize);
        return () => {
            cancelAnimationFrame(frame);
            viewport?.removeEventListener('resize', resize);
            viewport?.removeEventListener('scroll', resize);
        };
    }, [editing]);
    const leaveSheet = next => { setExpanded(false); setMobileWorkspace(next); };

    return (
        <aside
            ref={sheet}
            onKeyDown={event => {
                if (event.key === 'Escape' && !event.defaultPrevented && window.matchMedia('(max-width: 1279px)').matches) leaveSheet('preview');
            }}
            id="builder-workspace-edit"
            tabIndex={-1}
            data-store-builder-editor
            aria-label="Storefront settings inspector"
            className={`${mobileWorkspace === 'edit' ? 'block' : 'hidden'} max-xl:fixed max-xl:inset-x-0 max-xl:bottom-[var(--keyboard-offset,0px)] max-xl:z-[60] max-xl:max-h-[calc(var(--visible-height,100dvh)-56px)] max-xl:overflow-y-auto max-xl:overscroll-contain max-xl:rounded-t-2xl max-xl:border-t max-xl:border-slate-200 max-xl:bg-slate-50 max-xl:px-3 max-xl:pb-[calc(1rem+env(safe-area-inset-bottom))] max-xl:shadow-[0_-6px_32px_rgba(15,23,42,0.16)] max-xl:scroll-pt-20 ${expanded ? 'max-xl:h-[76dvh]' : 'max-xl:h-[48dvh]'} min-w-0 space-y-4 xl:fixed xl:bottom-0 xl:right-0 xl:top-16 xl:mt-[calc(var(--builder-toolbar-bottom,174px)-4rem)] 2xl:mt-0 xl:z-40 xl:w-[380px] xl:overflow-y-auto xl:border-l xl:border-slate-200 xl:bg-slate-50 xl:p-4 xl:shadow-2xl ${inspectorOpen ? 'xl:block' : 'xl:hidden'} 2xl:static 2xl:z-auto 2xl:block 2xl:w-auto 2xl:overflow-visible 2xl:border-0 2xl:bg-transparent 2xl:p-0 2xl:shadow-none`}
        >
            <div className="sticky top-0 z-20 rounded-lg border border-slate-200 bg-white/95 px-2 pb-1 shadow-sm backdrop-blur xl:px-4 xl:py-3">
                <button type="button" aria-label={expanded ? 'Shrink settings panel' : 'Expand settings panel'} aria-expanded={expanded}
                    className="flex h-7 w-full touch-none items-center justify-center rounded outline-offset-2 xl:hidden"
                    onPointerDown={event => { startY.current = event.clientY; event.currentTarget.setPointerCapture(event.pointerId); }}
                    onPointerUp={event => {
                        if (startY.current == null) return;
                        const delta = event.clientY - startY.current;
                        if (Math.abs(delta) > 30) setExpanded(delta < 0);
                        startY.current = delta;
                    }}
                    onPointerCancel={() => { startY.current = null; }}
                    onClick={event => {
                        if (!event.detail || Math.abs(startY.current || 0) <= 30) setExpanded(value => !value);
                        startY.current = null;
                    }}>
                    <span className="h-1 w-12 rounded-full bg-slate-300" />
                    {expanded ? <ChevronsDown size={16} /> : <ChevronsUp size={16} />}
                </button>
                <div className="flex items-center justify-between gap-2 xl:items-start xl:gap-3">
                    <button type="button" onClick={() => leaveSheet('structure')} aria-label="Back to Store" className="min-h-11 shrink-0 text-xs font-semibold text-indigo-700 xl:hidden">← Store</button>
                    <div className="min-w-0">
                        <p className="hidden text-[11px] font-black uppercase tracking-[0.14em] text-slate-400 xl:block">Editing</p>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                            <h2 className="truncate text-base font-black text-slate-950">{selectedLabel}</h2>
                            {selectedIsLockedLayout && !planRestriction && (
                                <span className="hidden items-center gap-1 rounded-full sm:inline-flex bg-amber-50 px-2 py-0.5 text-[10px] font-black uppercase text-amber-800">
                                    <LockKeyhole size={10} /> Fixed
                                </span>
                            )}
                            {planRestriction && (
                                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-black uppercase text-blue-700">Plan locked</span>
                            )}
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => leaveSheet('preview')}
                        className="min-h-11 shrink-0 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-bold text-white hover:bg-indigo-700 xl:hidden"
                    >
                        Done
                    </button>
                    <button
                        type="button"
                        onClick={onCloseInspector}
                        aria-label="Close settings panel"
                        title="Close settings"
                        className="hidden min-h-10 min-w-10 rounded-lg border border-slate-200 bg-white p-2 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900 xl:block 2xl:hidden"
                    >
                        <PanelRightClose className="mx-auto" size={17} />
                    </button>
                </div>
                {planRestriction && <p className="mt-2 text-xs leading-5 text-blue-700">{planRestriction}</p>}
            </div>
            {children}
        </aside>
    );
}
