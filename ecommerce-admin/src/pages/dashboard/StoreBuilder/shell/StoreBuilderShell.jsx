import { useLayoutEffect, useRef } from 'react';
import './storeBuilderShell.css';

export function StoreBuilderShell({ header, notices, navigation, preview, inspector, drawers, publishDialog, children, busy = false }) {
    const root = useRef(null);
    useLayoutEffect(() => {
        const headerElement = root.current?.querySelector('[data-builder-header]');
        if (!headerElement) return;
        const measure = () => {
            const { bottom, height } = headerElement.getBoundingClientRect();
            root.current?.style.setProperty('--sb-sticky-top', `${height}px`);
            root.current?.style.setProperty('--builder-header-height', `${height}px`);
            // The sticky header can start below dashboard notices, then move
            // up as the containing dashboard scrolls.
            root.current?.style.setProperty('--builder-toolbar-bottom', `${bottom}px`);
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(headerElement);
        if (root.current.parentElement) observer.observe(root.current.parentElement);
        window.addEventListener('scroll', measure, true);
        window.addEventListener('resize', measure);
        return () => {
            observer.disconnect();
            window.removeEventListener('scroll', measure, true);
            window.removeEventListener('resize', measure);
        };
    }, []);
    if (children) return <div ref={root} inert={busy || undefined} aria-busy={busy} className="store-builder-shell min-h-full">{children}</div>;
    return (
        <div ref={root} className="store-builder-shell min-h-full bg-slate-50">
            {header}
            {notices}
            <div className="mx-auto grid max-w-[1800px] grid-cols-1 gap-4 p-4 xl:grid-cols-[280px_minmax(0,1fr)] 2xl:grid-cols-[280px_minmax(520px,1fr)_380px]">
                {navigation}
                {preview}
                {inspector}
            </div>
            {drawers}
            {publishDialog}
        </div>
    );
}
