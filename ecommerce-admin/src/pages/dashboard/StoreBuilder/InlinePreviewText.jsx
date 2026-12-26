import { useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';

// The iframe owns the selection. Keep its DOM text out of the shared theme
// until the edit is accepted, so one inline edit is one undo operation.
export function InlinePreviewText({ label, value, limit, onCommit }) {
    const ref = useRef(null);
    const accepted = useRef(value);
    const [remaining, setRemaining] = useState(null);
    useLayoutEffect(() => {
        ref.current.textContent = value;
        accepted.current = value;
    }, [value]);

    // Match the inspector's UTF-16 limit, but never cut a paste, emoji or
    // composed character in half. Reject the whole overflowing input event.
    const checkInput = node => {
        if (node.textContent.length <= limit) {
            accepted.current = node.textContent;
        } else {
            node.textContent = accepted.current;
            if (node.ownerDocument.activeElement === node) {
                const selection = node.ownerDocument.getSelection();
                selection?.selectAllChildren(node);
                selection?.collapseToEnd();
            }
            toast.error('The ' + label + ' allows ' + limit + ' characters. Shorten the text and try again.', {
                id: 'builder-inline-limit'
            });
        }
        setRemaining(limit - accepted.current.length);
    };

    const commit = event => {
        const node = event.currentTarget;
        checkInput(node);
        setRemaining(null);
        const next = accepted.current.trim();
        // A blank value would remove the click target. Use the settings panel
        // for intentional removal of an optional label.
        node.textContent = next || value;
        if (next && next !== value) onCommit(next);
    };
    return (<>
        <span ref={ref} contentEditable="plaintext-only" role="textbox" tabIndex={0}
            aria-label={`Edit ${label} inline`}
            title="Click to edit. Enter applies the change. Escape cancels."
            className="cursor-text rounded-sm hover:outline-2 hover:outline-offset-2 hover:outline-indigo-400 focus:bg-white focus:text-slate-950 focus:outline-2 focus:outline-offset-2 focus:outline-indigo-600"
            onFocus={event => {
                const node = event.currentTarget;
                setRemaining(limit - node.textContent.length);
                node.ownerDocument.getSelection()?.selectAllChildren(node);
            }}
            onInput={event => {
                if (!event.nativeEvent.isComposing) checkInput(event.currentTarget);
            }}
            onCompositionEnd={event => checkInput(event.currentTarget)}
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
        {remaining !== null && remaining <= 20 && <span aria-live="polite"
            className="pointer-events-none inline-block rounded bg-slate-950 px-2 py-1 align-middle font-sans text-xs font-normal normal-case tracking-normal text-white">
            {remaining} left
        </span>}
    </>);
}
