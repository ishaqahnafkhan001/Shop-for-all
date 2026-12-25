import { useLayoutEffect, useRef } from 'react';

// A native dialog puts the mobile controls above both the fixed inspector
// and the sticky dashboard. Closing it restores focus without losing the draft.
export function MobileBuilderDialog({ label, onDismiss, fullScreen = false, children }) {
    const ref = useRef(null);
    useLayoutEffect(() => {
        const node = ref.current;
        const viewport = window.visualViewport;
        const fit = () => {
            node.style.setProperty('--visible-height', (viewport?.height || window.innerHeight) + 'px');
            node.style.top = (viewport?.offsetTop || 0) + 'px';
        };
        fit();
        node.showModal();
        viewport?.addEventListener('resize', fit);
        viewport?.addEventListener('scroll', fit);
        return () => {
            viewport?.removeEventListener('resize', fit);
            viewport?.removeEventListener('scroll', fit);
            node.close();
        };
    }, []);
    return <dialog ref={ref} aria-label={label}
        onCancel={event => { event.preventDefault(); onDismiss(); }}
        onClick={event => {
            if (event.target !== ref.current || fullScreen) return;
            const box = ref.current.getBoundingClientRect();
            if (event.clientY < box.top || event.clientY > box.bottom || event.clientX < box.left || event.clientX > box.right) onDismiss();
        }}
        className={`fixed inset-x-0 bottom-auto mx-auto flex flex-col overflow-hidden bg-white text-slate-950 shadow-2xl backdrop:bg-slate-950/45 ${fullScreen
            ? 'm-0 h-[var(--visible-height)] w-full max-w-none max-h-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]'
            : 'mt-[5dvh] max-h-[calc(var(--visible-height)-10dvh)] w-[min(92vw,390px)] max-w-none rounded-2xl'}`}>
        {children}
    </dialog>;
}
