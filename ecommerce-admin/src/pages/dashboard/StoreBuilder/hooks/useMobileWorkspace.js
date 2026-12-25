import { useCallback, useEffect, useRef, useState } from 'react';

const previewId = target => {
    if (['navigation', 'logo'].includes(target) || target?.startsWith('navigation-')) return 'header';
    if (target?.startsWith('hero')) return 'hero';
    if (target === 'productCard') return 'allProducts';
    if (target?.startsWith('footer')) return 'footer';
    return target;
};

// Scroll the preview document independently, leaving the inspector in place.
export function useMobilePreviewTarget(workspace, target, page) {
    useEffect(() => {
        if (workspace !== 'edit' || !window.matchMedia('(max-width: 1279px)').matches) return;
        let timer;
        let tries = 0;
        const locate = () => {
            const iframe = document.querySelector('#builder-workspace-preview [data-preview-viewport] iframe');
            const preview = iframe?.contentDocument;
            const element = preview?.querySelector('[data-builder-section="' + CSS.escape(previewId(target)) + '"]');
            if (element && iframe.getBoundingClientRect().width > 0) {
                const top = element.getBoundingClientRect().top + preview.documentElement.scrollTop;
                preview.defaultView.scrollTo({ top: Math.max(0, top - 12), behavior: 'instant' });
                return;
            }
            if (++tries < 24) timer = window.setTimeout(locate, 100);
        };
        timer = window.setTimeout(locate, 80);
        return () => window.clearTimeout(timer);
    }, [workspace, target, page]);
}

// View navigation only. Theme state, undo and publication stay in StoreBuilderPage.
export function useMobileWorkspace() {
    const [workspace, setWorkspace] = useState('structure');
    const frame = useRef(null);
    useEffect(() => () => cancelAnimationFrame(frame.current), []);
    const selectWorkspace = useCallback(next => {
        if (!['structure', 'preview', 'edit'].includes(next)) return;
        setWorkspace(next);
        cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(() => {
            if (!window.matchMedia('(max-width: 1279px)').matches) return;
            const panel = document.getElementById(`builder-workspace-${next}`);
            if (!panel?.contains(document.activeElement)) panel?.focus({ preventScroll: true });
            if (next === 'edit') {
                if (panel === document.activeElement) panel.scrollTop = 0;
                document.getElementById('builder-workspace-preview')?.scrollIntoView({ block: 'start', behavior: 'instant' });
            } else panel?.scrollIntoView({ block: 'start', behavior: 'instant' });
        });
    }, []);
    return [workspace, selectWorkspace];
}
