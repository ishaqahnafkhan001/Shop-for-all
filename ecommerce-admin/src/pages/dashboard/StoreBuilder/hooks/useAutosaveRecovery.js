import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import API from '../../../../api/api.js';
import { createDraftWriteQueue } from './draftWriteQueue';

const LOCAL_PREFIX = 'scaleup:store-builder:draft:';
export const readLocalDraft = key => {
    try { return key ? JSON.parse(window.localStorage.getItem(`${LOCAL_PREFIX}${key}`) || 'null') : null; }
    catch { return null; }
};

function forgetLocalCopy(shopKey, snapshot) {
    // Do not delete a newer copy written by another tab during a request.
    if (!shopKey || !snapshot || readLocalDraft(shopKey)?.snapshot !== snapshot) return;
    try { window.localStorage.removeItem(`${LOCAL_PREFIX}${shopKey}`); } catch { /* Storage may be disabled. */ }
}

export function useAutosaveRecovery({ shopKey, enabled, currentSnapshot, theme,
    searchAliases, customDomain, storewideDiscount, basedOnRevision, onConflict, initialDraftVersion = null }) {
    const [status, setStatus] = useState('idle');
    const [lastSavedAt, setLastSavedAt] = useState('');
    const lastSentSnapshot = useRef('');
    const localSavedSnapshot = useRef('');
    const latestSnapshot = useRef(currentSnapshot);
    const timerRef = useRef(null);
    const queueRef = useRef(null);
    const initialVersionRef = useRef(initialDraftVersion);

    useLayoutEffect(() => {
        latestSnapshot.current = currentSnapshot;
        initialVersionRef.current = initialDraftVersion;
    }, [currentSnapshot, initialDraftVersion]);

    useEffect(() => {
        lastSentSnapshot.current = '';
        localSavedSnapshot.current = '';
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
        if (!enabled || !shopKey || !queue || currentSnapshot === lastSentSnapshot.current) return;
        lastSentSnapshot.current = '';
        setStatus('saving');
        try {
            const saved = await queue.save({ theme, searchAliases, customDomain, storewideDiscount, basedOnRevision }, currentSnapshot);
            if (!saved || queueRef.current !== queue) return;
            lastSentSnapshot.current = currentSnapshot;
            setLastSavedAt(saved.updatedAt);
            const current = latestSnapshot.current === currentSnapshot;
            setStatus(current ? 'saved' : 'pending');
            return current ? saved : undefined;
        } catch (error) {
            if (queueRef.current === queue && error.response?.status === 409) {
                onConflict?.(previous => previous || {
                    message: 'Another editor saved a newer draft. Keep this tab open to copy your changes or reload to review their draft.'
                });
            }
            if (queueRef.current === queue) setStatus(error.response?.status === 409 ? 'conflict'
                : localSavedSnapshot.current === currentSnapshot ? 'local-only' : 'error');
            throw error;
        }
    }, [basedOnRevision, currentSnapshot, customDomain, enabled, onConflict, searchAliases, shopKey, storewideDiscount, theme]);

    useEffect(() => {
        if (!shopKey || !enabled || !currentSnapshot || currentSnapshot === lastSentSnapshot.current) return;
        try {
            window.localStorage.setItem(`${LOCAL_PREFIX}${shopKey}`, JSON.stringify({
                snapshot: currentSnapshot, basedOnRevision, savedAt: new Date().toISOString(),
            }));
            localSavedSnapshot.current = currentSnapshot;
        } catch {
            localSavedSnapshot.current = '';
        }
        const stored = localSavedSnapshot.current === currentSnapshot;
        setStatus(previous => {
            if (previous === 'conflict') return previous;
            if (previous === 'local-only') return stored ? previous : 'error';
            return 'pending';
        });
        const timer = window.setTimeout(() => { persist().catch(() => {}); }, 1400);
        timerRef.current = timer;
        return () => window.clearTimeout(timer);
    }, [basedOnRevision, currentSnapshot, enabled, persist, shopKey]);

    const pause = async () => {
        window.clearTimeout(timerRef.current);
        return (await queueRef.current?.pause()) ?? null;
    };
    const clearRecovery = async ({ clearServer = true, localSnapshot } = {}) => {
        window.clearTimeout(timerRef.current);
        await queueRef.current?.clear({ clearServer });
        forgetLocalCopy(shopKey, localSnapshot ?? (localSavedSnapshot.current || currentSnapshot));
        lastSentSnapshot.current = '';
        localSavedSnapshot.current = '';
        setStatus('idle');
        setLastSavedAt('');
    };
    const resetVersion = useCallback(value => {
        queueRef.current?.resetVersion(value);
        lastSentSnapshot.current = '';
        localSavedSnapshot.current = '';
        setLastSavedAt(value || '');
        setStatus('idle');
    }, []);

    return { status, lastSavedAt, clearRecovery, pause,
        resume: () => queueRef.current?.resume(),
        resetVersion,
        recover: async (payload, snapshot) => {
            const result = await queueRef.current?.save(payload, snapshot);
            if (!result) throw new Error('Draft recovery was interrupted.');
            return result;
        },
        acknowledgeServerDraft(snapshot, updatedAt, localSnapshot) {
            window.clearTimeout(timerRef.current);
            forgetLocalCopy(shopKey, localSnapshot);
            lastSentSnapshot.current = snapshot;
            setLastSavedAt(updatedAt);
            setStatus('saved');
        },
        saveNow: () => { window.clearTimeout(timerRef.current); return persist(); } };
}
