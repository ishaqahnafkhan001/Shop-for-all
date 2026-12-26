import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// The document is constant. Merchant content only enters via the React portal.
// WebKit suppresses even listeners installed by the parent in a sandboxed
// document. Its interactive fallback uses a script-free CSP and the parent
// handles every navigation. Never grant scripts to a same-origin sandbox.
const previewDocument = `<!doctype html><html lang="en"><head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; style-src 'self' 'unsafe-inline' https:; img-src 'self' data: blob: https: http:; font-src 'self' data: https:; media-src 'self' blob: https:">
</head><body style="margin:0;min-width:0"><div id="storefront-preview-root"></div></body></html>`;

function receivesParentEvents(doc) {
    const probe = doc.createElement('button');
    let handled = false;
    probe.addEventListener('click', () => { handled = true; }, { once: true });
    probe.click();
    return handled;
}

// A real document viewport gives Tailwind media queries, fixed bars and sticky
// elements the same containing viewport as the live store. Only the outer frame
// is scaled to fit the editor. The iframe cannot execute document scripts.
export function StorefrontPreviewFrame({ width, height = 800, title, zoom = 'fit', thumbnail = false, fluid = false, fillHeight = false, onFrameReady, children }) {
    const host = useRef(null);
    const [mount, setMount] = useState(null);
    const [needsParentEvents, setNeedsParentEvents] = useState(false);
    const attach = event => {
        const doc = event.currentTarget.contentDocument;
        const root = doc?.getElementById('storefront-preview-root');
        if (!root || doc.URL !== 'about:srcdoc') return;
        if (!thumbnail && !needsParentEvents && !receivesParentEvents(doc)) {
            setNeedsParentEvents(true);
            return;
        }
        const blockNavigation = e => {
            if (e.type === 'submit' || e.target.closest?.('a[href],area[href]')) e.preventDefault();
        };
        for (const type of ['click', 'auxclick', 'submit']) doc.addEventListener(type, blockNavigation, true);
        setMount(root);
    };
    const [scale, setScale] = useState(1);
    useEffect(() => {
        if (fluid) return;
        const resize = () => setScale(zoom === 'fit' ? Math.min(1, Math.max(0.05, (host.current?.clientWidth || width) / width)) : Number(zoom) || 1);
        resize();
        const observer = new ResizeObserver(resize);
        observer.observe(host.current);
        return () => observer.disconnect();
    }, [width, zoom, fluid]);
    useEffect(() => {
        if (!mount) return;
        const document = mount.ownerDocument;
        const sync = () => {
            document.head.querySelectorAll('[data-preview-style]').forEach(node => node.remove());
            host.current.ownerDocument.querySelectorAll('link[rel="stylesheet"], style').forEach(source => {
                const copy = source.cloneNode(true);
                if (source.tagName === 'LINK') copy.href = source.href;
                copy.setAttribute('data-preview-style', '');
                document.head.appendChild(copy);
            });
        };
        sync();
        const observer = new MutationObserver(sync);
        observer.observe(host.current.ownerDocument.head, { childList: true, subtree: true, characterData: true });
        return () => observer.disconnect();
    }, [mount]);
    useEffect(() => {
        if (mount && onFrameReady) return onFrameReady(mount.ownerDocument);
    }, [mount, onFrameReady]);
    // Phone frames can be taller than the space between the canvas tools and
    // the dock. Native dialogs otherwise anchor to the clipped frame bottom.
    useEffect(() => {
        const canvas = host.current?.closest('.sb-canvas');
        if (!mount || !canvas || thumbnail) return;
        const frame = mount.ownerDocument.defaultView.frameElement;
        const tools = canvas.querySelector('.sb-canvas-tools');
        const measure = () => {
            const bounds = frame.getBoundingClientRect();
            if (!bounds.width || !frame.offsetWidth) return;
            const ratio = bounds.width / frame.offsetWidth;
            const area = canvas.getBoundingClientRect();
            const viewport = window.visualViewport;
            const start = Math.max(area.top, tools?.getBoundingClientRect().bottom || 0, viewport?.offsetTop || 0);
            const end = Math.min(area.bottom, viewport ? viewport.offsetTop + viewport.height : window.innerHeight);
            mount.style.setProperty('--sb-clip-top', Math.max(0, (start - bounds.top) / ratio) + 'px');
            mount.style.setProperty('--sb-clip-bottom', Math.max(0, (bounds.bottom - end) / ratio) + 'px');
        };
        const observer = new ResizeObserver(measure);
        observer.observe(canvas);
        observer.observe(frame);
        if (tools) observer.observe(tools);
        canvas.addEventListener('scroll', measure);
        window.visualViewport?.addEventListener('resize', measure);
        window.visualViewport?.addEventListener('scroll', measure);
        measure();
        return () => {
            observer.disconnect();
            canvas.removeEventListener('scroll', measure);
            window.visualViewport?.removeEventListener('resize', measure);
            window.visualViewport?.removeEventListener('scroll', measure);
        };
    }, [mount, scale, thumbnail]);
    // Compensate for canvas zoom only on the editor controls. Storefront pixels
    // and responsive breakpoints must stay identical to the selected device.
    useEffect(() => {
        mount?.style.setProperty('--sb-control-scale', String(Math.min(2, 1 / scale)));
        mount?.style.setProperty('--sb-slide-target', `${44 / scale}px`);
    }, [mount, scale]);
    const canPan = !fluid && !thumbnail && zoom !== 'fit';
    const frameProps = {
        title, tabIndex: thumbnail ? -1 : 0, srcDoc: previewDocument, onLoad: attach,
        className: 'absolute left-0 top-0 border-0 bg-white',
        style: fluid ? { width: '100%', height: '100%' } : {
            width, height: fillHeight ? `${100 / scale}%` : height,
            transform: `scale(${scale})`, transformOrigin: 'top left', pointerEvents: thumbnail ? 'none' : undefined
        }
    };
    return <div ref={host} className={fluid ? 'h-full w-full overflow-hidden' : canPan ? 'w-full overflow-x-auto' : 'w-full grow overflow-hidden'} data-preview-viewport={width}
        style={{ '--sb-canvas-width': `${canPan ? width * scale : width}px`, minHeight: fillHeight ? height * scale : undefined }}
        tabIndex={canPan ? 0 : undefined} role={canPan ? 'region' : undefined} aria-label={canPan ? 'Scrollable storefront preview' : undefined}>
        <div className="relative mx-auto overflow-hidden" style={fluid ? { height: '100%' } : { width: width * scale, height: fillHeight ? '100%' : height * scale }}>
            {needsParentEvents
                ? <iframe key="parent-events" {...frameProps} />
                : <iframe key="sandbox" sandbox="allow-same-origin" {...frameProps} />}
            {mount && createPortal(children, mount)}
        </div>
    </div>;
}
