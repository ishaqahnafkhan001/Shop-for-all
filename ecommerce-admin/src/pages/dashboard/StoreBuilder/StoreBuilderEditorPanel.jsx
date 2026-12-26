import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
    ChevronDown, ChevronsDown, ChevronsUp, CreditCard, FileText, Image, Layers, LayoutTemplate,
    LockKeyhole, Palette, PanelBottom, PanelTop, Search, ShoppingBag, SlidersHorizontal,
    Smartphone, Store, Type, X
} from 'lucide-react';
import './inspector.css';

const inspectorIcons = {
    brand: Store, colors: Palette, typography: Type, navigation: PanelTop, layout: LayoutTemplate,
    hero: Image, seo: Search, products: ShoppingBag, sections: Layers, checkout: CreditCard,
    mobile: Smartphone, footer: PanelBottom, policies: FileText
};

export function StoreBuilderEditorPanel({
    mobileWorkspace,
    inspectorOpen,
    activeGroup,
    selectedLabel,
    selectedIsLockedLayout,
    planRestriction,
    setMobileWorkspace,
    onCloseInspector,
    onRetrySave,
    retryDisabled,
    children
}) {
    const [expanded, setExpanded] = useState(false);
    const sheet = useRef(null);
    const startY = useRef(null);
    const editing = mobileWorkspace === 'edit';
    const Icon = inspectorIcons[activeGroup] || SlidersHorizontal;
    const title = activeGroup === 'hero' ? 'Main banner' : selectedLabel;

    // Reset a long inspector when selecting another group, without unmounting edits.
    useLayoutEffect(() => {
        if (inspectorOpen || editing) sheet.current.scrollTop = 0;
    }, [activeGroup, inspectorOpen, editing]);

    useEffect(() => {
        if (!editing) return;
        const node = sheet.current;
        const toolbar = node.closest('.store-builder-shell')?.querySelector('[data-builder-header]');
        const viewport = window.visualViewport;
        let frame;
        const resize = () => {
            const visibleHeight = viewport?.height || window.innerHeight;
            const visibleBottom = visibleHeight + (viewport?.offsetTop || 0);
            const keyboard = Math.max(0, window.innerHeight - visibleBottom);
            node.style.setProperty('--keyboard-offset', keyboard + 'px');
            node.style.setProperty('--visible-height', visibleHeight + 'px');
            // A save warning can consume more room than the keyboard. Use the
            // real toolbar edge, including when the warning appears after focus.
            const available = visibleBottom - (toolbar?.getBoundingClientRect().bottom || 0);
            const compact = (visibleHeight < 280 || available < 150) && node.matches(':focus-within');
            node.toggleAttribute('data-compact-keyboard', compact);
            cancelAnimationFrame(frame);
            // The virtual keyboard can shrink the panel after focus has moved.
            // Scroll only the panel, leaving the preview and page in place.
            frame = requestAnimationFrame(() => {
                const field = document.activeElement;
                if (!node.contains(field) || !field.matches('input, textarea, select')) return;
                const rect = field.getBoundingClientRect();
                const top = node.firstElementChild.getBoundingClientRect().bottom + 8;
                const bottom = Math.min(visibleBottom, node.getBoundingClientRect().bottom) - 6;
                if (rect.top < top || rect.height > bottom - top) node.scrollTop += rect.top - top;
                else if (rect.bottom > bottom) node.scrollTop += rect.bottom - bottom;
            });
        };
        resize();
        const observer = new ResizeObserver(resize);
        if (toolbar) observer.observe(toolbar);
        observer.observe(node);
        node.addEventListener('focusin', resize);
        window.addEventListener('resize', resize);
        viewport?.addEventListener('resize', resize);
        viewport?.addEventListener('scroll', resize);
        return () => {
            cancelAnimationFrame(frame);
            observer.disconnect();
            node.removeAttribute('data-compact-keyboard');
            node.removeEventListener('focusin', resize);
            window.removeEventListener('resize', resize);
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
            data-expanded={expanded}
            className={`sb-inspector ${editing ? 'block' : 'hidden'} ${inspectorOpen ? 'xl:block' : 'xl:hidden'}`}
        >
            <div className="sticky top-0 z-20 flex items-center gap-1 border-b border-(--sb-line) bg-white py-2 xl:gap-2 xl:py-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-(--sb-soft) text-(--sb-brand) max-[360px]:hidden">
                    <Icon size={17} aria-hidden />
                </span>
                <div className="relative flex min-w-0 flex-1 items-center">
                    <h2 className="truncate text-base font-semibold tracking-tight text-(--sb-ink)" title={title}>{title}</h2>
                    <button type="button" onClick={() => leaveSheet('structure')} aria-label="Back to Store"
                        className="flex shrink-0 items-center rounded-lg px-1 after:absolute after:inset-0 xl:hidden">
                        <ChevronDown size={16} className="shrink-0 text-slate-500" aria-hidden />
                    </button>
                </div>
                {selectedIsLockedLayout && !planRestriction && (
                    <span className="hidden items-center gap-1 text-xs text-slate-500 xl:inline-flex" title="This section has a fixed position">
                        <LockKeyhole size={12} aria-hidden /> Fixed
                    </span>
                )}
                {planRestriction && <span className="shrink-0 rounded-md bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-800">Plan locked</span>}
                <button type="button" aria-label={expanded ? 'Shrink settings panel' : 'Expand settings panel'} aria-expanded={expanded}
                    className="flex size-11 shrink-0 touch-none items-center justify-center rounded-lg text-slate-600 hover:bg-slate-50 md:hidden"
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
                    {expanded ? <ChevronsDown size={18} /> : <ChevronsUp size={18} />}
                </button>
                {onRetrySave && <button type="button" onClick={onRetrySave} disabled={retryDisabled}
                    className="sb-compact-retry min-h-11 shrink-0 rounded-lg bg-amber-100 px-2 text-xs font-semibold text-amber-950">
                    Retry save
                </button>}
                <button type="button" onClick={() => leaveSheet('preview')}
                    className="min-h-11 shrink-0 rounded-lg bg-(--sb-brand) px-4 py-2 text-sm font-semibold text-white xl:hidden">
                    Done
                </button>
                <button type="button" onClick={onCloseInspector} aria-label="Close settings panel" title="Close settings"
                    className="hidden size-9 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-50 xl:flex">
                    <X size={18} />
                </button>
            </div>
            <div className="sb-inspector-body">{children}</div>
        </aside>
    );
}
