import { useLayoutEffect, useRef } from 'react';

// The iframe owns the selection. Keep its DOM text out of the shared theme
// until the edit is accepted, so one inline edit is one undo operation.
export function InlinePreviewText({ label, value, limit, onCommit }) {
    const ref = useRef(null);
    useLayoutEffect(() => {
        ref.current.textContent = value;
    }, [value]);

    const commit = event => {
        const node = event.currentTarget;
        const next = node.textContent.trim().slice(0, limit);
        // A blank value would remove the click target. Use the settings panel
        // for intentional removal of an optional label.
        node.textContent = next || value;
        if (next && next !== value) onCommit(next);
    };
    return (
        <span ref={ref} contentEditable="plaintext-only" role="textbox" tabIndex={0}
            aria-label={`Edit ${label} inline`}
            title="Click to edit. Enter applies the change. Escape cancels."
            className="cursor-text rounded-sm hover:outline-2 hover:outline-offset-2 hover:outline-indigo-400 focus:bg-white focus:text-slate-950 focus:outline-2 focus:outline-offset-2 focus:outline-indigo-600"
            onFocus={event => {
                const node = event.currentTarget;
                node.ownerDocument.getSelection()?.selectAllChildren(node);
            }}
            onClick={event => { event.stopPropagation(); event.preventDefault(); }}
            onKeyDown={event => {
                event.stopPropagation();
                if (event.nativeEvent.isComposing || !['Enter', 'Escape'].includes(event.key)) return;
                event.preventDefault();
                if (event.key === 'Escape') event.currentTarget.textContent = value;
                event.currentTarget.blur();
            }}
            onBlur={commit}
        />
    );
}
