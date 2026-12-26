import { useEffect } from 'react';

const controlSelector = 'input:not([type="hidden"]),select,textarea,button,[tabindex]';

// Settings panels load on demand. Wait for their actual controls, including
// fields inside collapsed groups and non-default slides, before moving focus.
export function useFieldFocus(request) {
    useEffect(() => {
        if (!request?.path) return;
        const panel = document.querySelector('[data-store-builder-editor]');
        if (!panel) return;
        let timer, frame, highlight;
        const observer = new MutationObserver(locate);
        function locate() {
            const target = panel.querySelector('[data-field-path="' + CSS.escape(request.path) + '"]');
            if (!target) return;
            for (let parent = target.parentElement; parent && parent !== panel; parent = parent.parentElement) {
                if (parent.tagName === 'DETAILS' && !parent.open) parent.open = true;
            }
            const control = target.matches(controlSelector) ? target : target.querySelector(controlSelector);
            if (!control?.getClientRects().length) return;
            observer.disconnect();
            window.clearTimeout(timer);
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                if (!control.isConnected) return;
                if (!request.revealOnly) control.focus({ preventScroll: true });
                control.scrollIntoView({ block: 'center', behavior: 'instant' });
                if (request.revealOnly) return;
                highlight = control;
                control.classList.add('ring-2', 'ring-amber-400');
                timer = window.setTimeout(() => control.classList.remove('ring-2', 'ring-amber-400'), 1800);
            });
        }
        observer.observe(panel, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'data-field-path'] });
        timer = window.setTimeout(() => observer.disconnect(), 5000);
        locate();
        return () => {
            observer.disconnect();
            window.clearTimeout(timer);
            cancelAnimationFrame(frame);
            highlight?.classList.remove('ring-2', 'ring-amber-400');
        };
    }, [request]);
}
