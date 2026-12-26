import { ArrowDown, ArrowUp, Eye, EyeOff, Lock, Pencil } from 'lucide-react';
import { useEffect, useRef } from 'react';

export const PreviewSectionToolbar = ({
    id,
    label = 'Section',
    locked,
    onSelectElement,
    onMove,
    canMoveUp,
    canMoveDown,
    visible,
    onToggleVisibility
}) => {
    const controls = useRef(null);
    useEffect(() => {
        // Sidebar selection can target a section far down the page. Scroll just
        // the preview document, without moving the merchant's settings panel.
        const node = controls.current;
        const viewport = node.ownerDocument.defaultView;
        const frame = requestAnimationFrame(() => {
            const { top, bottom, height } = node.getBoundingClientRect();
            if (height && (top < 0 || bottom > viewport.innerHeight)) {
                viewport.scrollBy({ top: top - 24, behavior: 'instant' });
            }
        });
        return () => cancelAnimationFrame(frame);
    }, [id]);

    // The storefront's selection frame is itself keyboard-activatable. Keep
    // events from these nested controls from re-opening the inspector.
    const stop = event => event.stopPropagation();
    const toggleLabel = `${visible ? 'Hide' : 'Show'} ${label}`;
    return (
        <div ref={controls} className="sb-section-tools" role="group" aria-label={`${label} controls`}
            onMouseDown={stop} onKeyDown={stop} onClick={stop}>
            <button type="button" aria-label={`Edit ${label}`} title={`Edit ${label}`} onClick={() => onSelectElement(id)}>
                <Pencil size={14} aria-hidden />
                <span>{label}</span>
                {locked && <Lock size={13} aria-label="Locked layout" />}
            </button>
            {onMove && <>
                <button type="button" disabled={!canMoveUp} aria-label={`Move ${label} up`} title="Move up" onClick={() => onMove(-1)}>
                    <ArrowUp size={16} aria-hidden />
                </button>
                <button type="button" disabled={!canMoveDown} aria-label={`Move ${label} down`} title="Move down" onClick={() => onMove(1)}>
                    <ArrowDown size={16} aria-hidden />
                </button>
            </>}
            {onToggleVisibility && <button type="button" aria-label={toggleLabel} title={toggleLabel} onClick={onToggleVisibility}>
                {visible ? <EyeOff size={15} aria-hidden /> : <Eye size={15} aria-hidden />}
            </button>}
        </div>
    );
};
