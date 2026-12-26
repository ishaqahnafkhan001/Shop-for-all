import { useEffectEvent, useLayoutEffect } from 'react';

let activeTraversalGuard;
export function guardDraftTraversal(event) {
    activeTraversalGuard?.(event);
}

// BrowserRouter navigates in the current document. These transitions don't
// trigger beforeunload, and the declarative router has no useBlocker support.
export function useDraftNavigationGuard(dirty, hasBackup) {
    const allowLeaving = useEffectEvent(() => hasBackup() || window.confirm(
        'Your latest store changes have no saved copy. Leave and lose those changes? Cancel to stay and retry saving.'
    ));

    useLayoutEffect(() => {
        if (!dirty) return;
        const { history, location } = window;
        const editorPath = location.pathname;
        let editorState = history.state;
        let editorUrl = location.href;
        const guardExit = event => {
            if (event.defaultPrevented) return;
            if (!event.target.closest?.('[data-builder-exit]')) {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                const link = event.target.closest?.('a[href]');
                if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
                if (link.origin !== location.origin || link.pathname === editorPath) return;
            }
            if (allowLeaving()) return;
            event.preventDefault();
            event.stopPropagation();
        };
        const guardTraversal = event => {
            if (location.pathname === editorPath) {
                editorState = history.state;
                editorUrl = location.href;
                return;
            }
            if (allowLeaving()) return;
            // The browser already moved. Keep the editor mounted until the
            // original entry is restored, including multi-step Back/Forward.
            event.stopImmediatePropagation();
            const delta = editorState?.idx - event.state?.idx;
            if (Number.isInteger(delta) && delta !== 0) history.go(delta);
            else history.pushState(editorState, '', editorUrl);
        };
        document.addEventListener('click', guardExit, true);
        activeTraversalGuard = guardTraversal;
        return () => {
            document.removeEventListener('click', guardExit, true);
            if (activeTraversalGuard === guardTraversal) activeTraversalGuard = undefined;
        };
    }, [dirty]);
}
