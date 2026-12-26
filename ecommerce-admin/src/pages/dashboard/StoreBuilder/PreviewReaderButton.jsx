import { forwardRef, useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

// Let the browser handle pointer and keyboard activation in a scriptless frame. The
// editor observes only its own reader controls, never merchant-provided markup.
export const PreviewReaderButton = forwardRef(function PreviewReaderButton(
    { onClick, disabled, children, type = 'button', className = '', ...props }, ref
) {
    const details = useRef(null);
    const dismiss = props['data-dialog-close'] !== undefined;
    useLayoutEffect(() => {
        const node = details.current;
        if (!node) return;
        // Escape closes the native dialog without delivering a JS cancel
        // event. Update the reader state before it can be opened again.
        const dialog = dismiss && node.closest('dialog');
        const observer = new MutationObserver(() => {
            if (!node.open && (!dialog || dialog.open)) return;
            node.open = false;
            // A mutation callback is outside React's discrete event handling.
            // Commit each zoom step before the next input reads the page width.
            flushSync(onClick);
        });
        observer.observe(node, { attributes: true, attributeFilter: ['open'] });
        if (dialog) observer.observe(dialog, { attributes: true, attributeFilter: ['open'] });
        return () => observer.disconnect();
    }, [onClick, disabled, dismiss]);

    if (disabled) return <button ref={ref} type={type} className={className} disabled {...props}>{children}</button>;
    return <details ref={details} style={{ display: 'contents' }}>
        <summary ref={ref} role="button" className={`ch-preview-action ${className}`} {...props}>
            {children}
        </summary>
    </details>;
});
