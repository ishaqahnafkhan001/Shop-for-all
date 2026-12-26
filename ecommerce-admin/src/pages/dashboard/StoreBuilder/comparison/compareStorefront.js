export const comparisonPages = (published, draft, builtIn) => {
    const pages = new Map();
    for (const item of published.customPages || []) pages.set(item.id, { published: item });
    for (const item of draft.customPages || []) pages.set(item.id, { ...pages.get(item.id), draft: item });
    return [
        ...builtIn,
        ...Array.from(pages, ([id, pair]) => ({
            id: 'page:' + id,
            label: (pair.draft || pair.published).title + (!pair.draft ? ' (removed)' : !pair.published ? ' (new)' : ''),
            ...pair
        }))
    ];
};

// Use relative progress when the two documents have different heights.
export function linkScroll() {
    const entries = new Map();
    let enabled = true;
    let lastActive;
    const follow = doc => {
        const height = doc.documentElement.scrollHeight - doc.documentElement.clientHeight;
        const ratio = height > 0 ? Math.min(1, Math.max(0, doc.defaultView.scrollY / height)) : 0;
        for (const [other, entry] of entries) {
            if (other === doc || !other.defaultView) continue;
            const range = other.documentElement.scrollHeight - other.documentElement.clientHeight;
            const target = Math.round(ratio * Math.max(0, range));
            if (Math.abs(other.defaultView.scrollY - target) < 1) continue;
            entry.target = target;
            other.defaultView.scrollTo({ top: target, behavior: 'instant' });
        }
    };
    return {
        attach(doc) {
            const entry = {};
            entries.set(doc, entry);
            const handle = () => {
                const synced = Math.abs(doc.defaultView.scrollY - entry.target) < 1;
                entry.target = undefined;
                if (synced) return;
                lastActive = doc;
                if (enabled) follow(doc);
            };
            doc.addEventListener('scroll', handle, { passive: true });
            return () => {
                doc.removeEventListener('scroll', handle);
                entries.delete(doc);
                if (lastActive === doc) lastActive = undefined;
            };
        },
        setEnabled(value) {
            enabled = value;
            if (enabled && lastActive) follow(lastActive);
        }
    };
}
