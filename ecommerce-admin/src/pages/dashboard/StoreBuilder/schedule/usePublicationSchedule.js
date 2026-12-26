import { useCallback, useEffect, useRef, useState } from 'react';
import API from '../../../../api/api.js';

const endpoint = '/store-builder/admin/schedule';

function readReceipt(data, shopKey) {
    if (String(data?.shopId || data?.data?.shopId) !== shopKey) {
        throw new Error('The active store changed. Reload the builder before managing scheduled changes.');
    }
    return data.data;
}

export function usePublicationSchedule({ shopKey, revision, savedAt, open }) {
    const [state, setState] = useState({});
    const request = useRef(0);
    const entry = state.key === shopKey ? state.entry : null;
    const pending = entry?.status === 'scheduled';
    const invalidate = useCallback(() => { request.current += 1; }, []);
    const refresh = useCallback(async () => {
        if (!shopKey) return;
        const sequence = ++request.current;
        try {
            const { data } = await API.get(endpoint);
            if (sequence !== request.current) return;
            setState({ key: shopKey, entry: readReceipt(data, shopKey) });
        } catch {
            if (sequence === request.current) setState(prev => ({
                key: shopKey, entry: prev.key === shopKey ? prev.entry : null, error: 'Could not check the schedule. Please retry.'
            }));
        }
    }, [shopKey]);
    // Subscribe to changes across tabs and recheck a scheduled draft after
    // autosave. Poll only while a job is due or the details are open.
    const trackedSave = pending ? savedAt : '';
    useEffect(() => {
        if (!shopKey) return;
        const initial = window.setTimeout(refresh, 0);
        const timer = pending || open ? window.setInterval(() => {
            if (document.visibilityState !== 'hidden') refresh();
        }, 30000) : undefined;
        window.addEventListener('focus', refresh);
        return () => {
            invalidate();
            window.clearTimeout(initial);
            window.clearInterval(timer);
            window.removeEventListener('focus', refresh);
        };
    }, [shopKey, revision, trackedSave, pending, refresh, invalidate, open]);

    const mutate = async operation => {
        try {
            const { data } = await operation();
            const next = readReceipt(data, shopKey);
            request.current++;
            setState({ key: shopKey, entry: next });
            return next;
        } catch (error) {
            await refresh();
            throw error;
        }
    };
    return {
        entry, pending, loading: !shopKey || state.key !== shopKey, error: state.key === shopKey && state.error, refresh,
        schedule: (publishAt, expectedDraftUpdatedAt) => mutate(() => API.post(endpoint, {
            expectedShopId: shopKey, expectedRevision: revision, expectedDraftUpdatedAt, publishAt
        })),
        cancel: id => mutate(() => API.delete(endpoint + '/' + encodeURIComponent(id), { data: { expectedShopId: shopKey } }))
    };
}
