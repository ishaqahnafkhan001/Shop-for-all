import { useEffect, useState } from 'react';
import { AUTOMATIC_PRODUCT_SOURCES } from '@scaleup/storefront-theme';

const keyFor = source => source.type === 'collection' ? 'collection:' + source.collectionId : source.type;

// Fetch once per distinct source, independent of section order, title edits or
// display count. Keep detail records while navigating inside one shopper test.
export function useAutomaticProducts(sections, shopKey, load, shopper) {
    const [responses, setResponses] = useState({});
    const [attempt, setAttempt] = useState(0);
    const automatic = sections.filter(section => section.type === 'FeaturedProducts' && section.isEnabled !== false
        && AUTOMATIC_PRODUCT_SOURCES.includes(section.settings?.source?.type));
    const requested = [...new Set(automatic.map(section => keyFor(section.settings.source)))].sort().join(',');
    useEffect(() => {
        if (!load || !requested) return;
        const controller = new AbortController();
        const keys = requested.split(',');
        const run = async key => {
            const [type, collectionId] = key.split(':');
            let response;
            try {
                response = { products: await load(type, collectionId, controller.signal) };
            } catch {
                response = { products: [], failed: true };
            }
            if (!controller.signal.aborted) setResponses(previous => ({
                ...(previous.shopKey === shopKey ? previous : {}), shopKey, [key]: response
            }));
        };
        // Changing the draft rapidly can create transient sources. Avoid a burst
        // of requests, especially when opening a page with several collections.
        const worker = async () => {
            while (keys.length && !controller.signal.aborted) await run(keys.shift());
        };
        const timer = setTimeout(() => { worker(); worker(); }, 120);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [requested, shopKey, load, attempt]);

    const results = responses.shopKey === shopKey ? responses : {};
    const rows = new Map();
    const details = new Map();
    const empty = [];
    const emptyIds = [];
    let failed = false, loading = false;
    if (shopper) {
        for (const response of Object.values(results)) {
            for (const product of response?.products || []) details.set(String(product._id), product);
        }
    }
    for (const section of automatic) {
        const source = section.settings.source;
        const response = results[keyFor(source)];
        const items = (response?.products || []).slice(0, source.limit);
        rows.set(section.id, items.map(product => product.previewCard));
        if (!response) loading = Boolean(load);
        else if (response.failed) failed = true;
        else if (!items.length) {
            empty.push(section.title);
            emptyIds.push(section.id);
        }
    }
    return { rows, details, failed, loading, empty, emptyIds, retry: () => setAttempt(value => value + 1) };
}
