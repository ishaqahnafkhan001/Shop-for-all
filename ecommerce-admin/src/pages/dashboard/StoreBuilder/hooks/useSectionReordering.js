import { useEffect, useRef, useState } from 'react';
import { canMoveSectionTo } from '../sectionReordering.js';

export function useSectionReordering(sections, capabilities, moveSectionTo) {
    const [drop, setDrop] = useState(null);
    const [announcement, setAnnouncement] = useState('');
    const frame = useRef(0);
    const pointer = useRef(null);
    const allowed = (from, to) => canMoveSectionTo(sections, from, to, capabilities);

    useEffect(() => () => cancelAnimationFrame(frame.current), []);
    const stop = () => {
        cancelAnimationFrame(frame.current);
        pointer.current = null;
        setDrop(null);
    };
    const move = (from, to, label) => {
        if (!moveSectionTo || !allowed(from, to)) return;
        moveSectionTo(from, to);
        setAnnouncement(`${label} moved to position ${to + 1} of ${sections.length}.`);
    };
    const targetAt = (from, x, y) => {
        const row = document.elementFromPoint(x, y)?.closest('[data-builder-row]');
        const to = row ? Number(row.dataset.builderRow) : -1;
        return allowed(from, to) ? to : null;
    };
    const update = () => {
        const drag = pointer.current;
        if (!drag) return;
        const { from, x, y, scroller } = drag;
        const to = targetAt(from, x, y);
        setDrop(previous => previous?.from === from && previous.to === to ? previous : { from, to });

        // Auto-scroll only the list near its edges. Ordinary scrolling remains
        // available on every part of a row except its drag handle.
        const rect = scroller.getBoundingClientRect();
        if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return;
        const delta = y < rect.top + 38 ? -9 : y > rect.bottom - 38 ? 9 : 0;
        const before = scroller.scrollTop;
        scroller.scrollTop += delta;
        if (before !== scroller.scrollTop) frame.current = requestAnimationFrame(update);
    };
    const handleProps = (from, label) => ({
        'aria-label': `Reorder ${label}`,
        'aria-keyshortcuts': 'ArrowUp ArrowDown',
        title: 'Drag to reorder, or use the up and down arrow keys',
        onKeyDown(event) {
            if (event.key === 'Escape') stop();
            if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                event.preventDefault();
                if (!pointer.current) move(from, from + (event.key === 'ArrowUp' ? -1 : 1), label);
            }
        },
        onPointerDown(event) {
            if (!event.isPrimary || event.button !== 0) return;
            const scroller = event.currentTarget.closest('[data-builder-scroller]');
            event.currentTarget.setPointerCapture(event.pointerId);
            pointer.current = { id: event.pointerId, from, sections, scroller };
            setDrop({ from, to: null });
        },
        onPointerMove(event) {
            if (event.pointerId !== pointer.current?.id) return;
            pointer.current.x = event.clientX;
            pointer.current.y = event.clientY;
            cancelAnimationFrame(frame.current);
            update();
        },
        onPointerUp(event) {
            if (event.pointerId !== pointer.current?.id) return;
            const unchanged = pointer.current.sections === sections;
            stop();
            if (unchanged) move(from, targetAt(from, event.clientX, event.clientY), label);
        },
        onLostPointerCapture: stop,
        onPointerCancel: stop,
    });

    return { drop, announcement, handleProps };
}
