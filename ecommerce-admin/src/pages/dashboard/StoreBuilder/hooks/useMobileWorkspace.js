import { useCallback, useEffect, useRef, useState } from 'react';

const previewId = target => {
    if (['navigation', 'logo'].includes(target) || target?.startsWith('navigation-')) return 'header';
    if (target?.startsWith('hero')) return 'hero';
    if (target === 'productCard') return 'allProducts';
    if (target?.startsWith('footer')) return 'footer';
    return target;
};

// The preview has two scroll areas. Near the end of the inner document a
// phone must also pan the frame itself to clear the settings sheet.
export function useMobilePreviewTarget(workspace, target, page) {
    useEffect(() => {
        const narrow = window.matchMedia('(max-width: 1279px)');
        if (workspace !== 'edit' || !narrow.matches) return;
        let timer;
        let tries = 0;
        const locate = () => {
            if (!narrow.matches) return;
            // The lazy preview may still be loading on the first selection.
            const canvas = document.getElementById('builder-workspace-preview');
            const iframe = canvas?.querySelector('[data-preview-viewport] iframe');
            const preview = iframe?.contentDocument;
            const element = preview?.querySelector('[data-builder-section="' + CSS.escape(previewId(target)) + '"]');
            if (element && iframe.getBoundingClientRect().width > 0) {
                const top = element.getBoundingClientRect().top + preview.documentElement.scrollTop;
                preview.defaultView.scrollTo({ top: Math.max(0, top - 12), behavior: 'instant' });
                const frame = iframe.getBoundingClientRect();
                const scale = frame.width / iframe.offsetWidth;
                const tools = canvas.querySelector('.sb-canvas-tools')?.offsetHeight || 0;
                const desired = canvas.getBoundingClientRect().top + tools + 12 * scale;
                canvas.scrollTop += frame.top + element.getBoundingClientRect().top * scale - desired;
                return;
            }
            if (++tries < 24) timer = window.setTimeout(locate, 100);
        };
        const observer = new ResizeObserver(() => {
            window.clearTimeout(timer);
            tries = 0;
            timer = window.setTimeout(locate, 80);
        });
        document.querySelectorAll('#builder-workspace-preview, #builder-workspace-edit').forEach(node => observer.observe(node));
        timer = window.setTimeout(locate, 80);
        return () => {
            observer.disconnect();
            window.clearTimeout(timer);
        };
    }, [workspace, target, page]);
}

// View navigation only. Theme state, undo and publication stay in StoreBuilderPage.
export function useMobileWorkspace() {
    const [workspace, setWorkspace] = useState('preview');
    const frame = useRef(null);
    useEffect(() => {
        const narrow = window.matchMedia('(max-width: 1279px)');
        // A desktop selection should not automatically cover a newly narrow canvas.
        const reset = () => { if (narrow.matches) setWorkspace('preview'); };
        narrow.addEventListener('change', reset);
        return () => {
            narrow.removeEventListener('change', reset);
            cancelAnimationFrame(frame.current);
        };
    }, []);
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
