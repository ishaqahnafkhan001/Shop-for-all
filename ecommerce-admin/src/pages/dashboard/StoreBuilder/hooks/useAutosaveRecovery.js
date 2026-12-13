import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import API from '../../../../api/api.js';
import { createDraftWriteQueue } from './draftWriteQueue';

const LOCAL_PREFIX = 'scaleup:store-builder:draft:';
const readLocal = key => {
    try { return key ? JSON.parse(window.localStorage.getItem(`${LOCAL_PREFIX}${key}`) || 'null') : null; }
    catch { return null; }
};

export function useAutosaveRecovery({ shopKey, enabled, currentSnapshot, theme,
    searchAliases, customDomain, storewideDiscount, basedOnRevision, initialDraftVersion = null }) {
    const [status, setStatus] = useState('idle');
    const [lastSavedAt, setLastSavedAt] = useState('');
    const lastSentSnapshot = useRef('');
    const localSavedSnapshot = useRef('');
    const latestSnapshot = useRef(currentSnapshot);
    const timerRef = useRef(null);
    const localRecovery = useMemo(() => readLocal(shopKey), [shopKey]);
    const queueRef = useRef(null);
    const initialVersionRef = useRef(initialDraftVersion);

    useLayoutEffect(() => {
        latestSnapshot.current = currentSnapshot;
        initialVersionRef.current = initialDraftVersion;
    }, [currentSnapshot, initialDraftVersion]);

    useEffect(() => {
        lastSentSnapshot.current = '';
        const queue = createDraftWriteQueue({
            initialVersion: initialVersionRef.current,
            save: async payload => (await API.put('/store-builder/admin/draft', { ...payload, expectedShopId: shopKey })).data.data,
            remove: version => API.delete('/store-builder/admin/draft', { data: { expectedDraftUpdatedAt: version, expectedShopId: shopKey } }),
        });
        queueRef.current = queue;
        return () => queue.close();
    }, [shopKey]);

    const persist = useCallback(async () => {
        const queue = queueRef.current;
        if (!shopKey || !queue) return;
        setStatus('saving');
        try {
            const saved = await queue.save({ theme, searchAliases, customDomain, storewideDiscount, basedOnRevision });
            if (!saved || queueRef.current !== queue) return;
            lastSentSnapshot.current = currentSnapshot;
            setLastSavedAt(saved.updatedAt);
            setStatus(latestSnapshot.current === currentSnapshot ? 'saved' : 'pending');
            return saved;
        } catch (error) {
            if (queueRef.current === queue) setStatus(error.response?.status === 409 ? 'conflict'
                : localSavedSnapshot.current === currentSnapshot ? 'local-only' : 'error');
            throw error;
        }
    }, [basedOnRevision, currentSnapshot, customDomain, searchAliases, shopKey, storewideDiscount, theme]);

    useEffect(() => {
        if (!shopKey || !enabled || !currentSnapshot || currentSnapshot === lastSentSnapshot.current) return;
        try {
            window.localStorage.setItem(`${LOCAL_PREFIX}${shopKey}`, JSON.stringify({
                snapshot: currentSnapshot, basedOnRevision, savedAt: new Date().toISOString(),
            }));
            localSavedSnapshot.current = currentSnapshot;
        } catch { /* Storage restrictions must not prevent a server save. */ }
        const timer = window.setTimeout(() => { persist().catch(() => {}); }, 1400);
        timerRef.current = timer;
        return () => window.clearTimeout(timer);
    }, [basedOnRevision, currentSnapshot, enabled, persist, shopKey]);

    const pause = async () => {
        window.clearTimeout(timerRef.current);
        return (await queueRef.current?.pause()) ?? null;
    };
    const clearRecovery = async ({ clearServer = true } = {}) => {
        window.clearTimeout(timerRef.current);
        await queueRef.current?.clear({ clearServer });
        try { if (shopKey) window.localStorage.removeItem(`${LOCAL_PREFIX}${shopKey}`); } catch { /* Optional storage. */ }
        lastSentSnapshot.current = '';
        localSavedSnapshot.current = '';
        setStatus('idle');
    };
    const resetVersion = useCallback(value => { queueRef.current?.resetVersion(value); }, []);

    return { status, lastSavedAt, localRecovery, clearRecovery, pause,
        resume: () => queueRef.current?.resume(),
        resetVersion,
        saveNow: () => { window.clearTimeout(timerRef.current); return persist(); } };
}
