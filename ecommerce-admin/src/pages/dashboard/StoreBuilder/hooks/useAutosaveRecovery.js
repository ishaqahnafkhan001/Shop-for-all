import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import API from '../../../../api/api.js';
import { createDraftWriteQueue } from './draftWriteQueue';
import { useDraftNavigationGuard } from './useDraftNavigationGuard';

const LOCAL_PREFIX = 'scaleup:store-builder:draft:';
export const readLocalDraft = key => {
    try { return key ? JSON.parse(window.localStorage.getItem(`${LOCAL_PREFIX}${key}`) || 'null') : null; }
    catch { return null; }
};

function forgetLocalCopy(shopKey, saved) {
    // A second tab can write even the same content after this tab's edit.
    if (!shopKey || !saved?.snapshot) return;
    const current = readLocalDraft(shopKey);
    if (current?.snapshot !== saved.snapshot || (saved.savedAt && current.savedAt !== saved.savedAt)) return;
    try { window.localStorage.removeItem(`${LOCAL_PREFIX}${shopKey}`); } catch { /* Storage may be disabled. */ }
}

export function useAutosaveRecovery({ shopKey, enabled, hasUnsavedChanges, currentSnapshot, theme,
    searchAliases, customDomain, storewideDiscount, basedOnRevision, onConflict, onRevert, initialDraftVersion = null }) {
    const [status, setStatus] = useState('idle');
    const [savedDraft, setSavedDraft] = useState(null);
    const lastSavedAt = savedDraft?.updatedAt || '';
    const lastSentSnapshot = useRef('');
    // Only reconcile drafts this editor wrote or explicitly restored. Opening a
    // store, reloading or viewing a recovery choice must never discard anything.
    const workingDraft = useRef(false);
    const writeSequence = useRef(0);
    const localWrite = useRef(null);
    const latestSnapshot = useRef(currentSnapshot);
    const timerRef = useRef(null);
    const queueRef = useRef(null);
    const initialVersionRef = useRef(initialDraftVersion);

    // A successful device write can be superseded by another tab. Verify the
    // actual stored copy at navigation time, including during the debounce.
    const hasBackup = () => (lastSentSnapshot.current === currentSnapshot && status !== 'conflict')
        || readLocalDraft(shopKey)?.snapshot === currentSnapshot;
    useDraftNavigationGuard(hasUnsavedChanges, hasBackup);

    useLayoutEffect(() => {
        latestSnapshot.current = currentSnapshot;
        initialVersionRef.current = initialDraftVersion;
    }, [currentSnapshot, initialDraftVersion]);

    useEffect(() => {
        workingDraft.current = false;
        lastSentSnapshot.current = '';
        localWrite.current = null;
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
        if (!enabled || !hasUnsavedChanges || !shopKey || !queue || currentSnapshot === lastSentSnapshot.current) return;
        const sequence = ++writeSequence.current;
        workingDraft.current = true;
        lastSentSnapshot.current = '';
        setStatus('saving');
        try {
            const saved = await queue.save({ theme, searchAliases, customDomain, storewideDiscount, basedOnRevision }, currentSnapshot);
            if (!saved || queueRef.current !== queue || sequence !== writeSequence.current) return;
            lastSentSnapshot.current = currentSnapshot;
            setSavedDraft({ snapshot: currentSnapshot, updatedAt: saved.updatedAt });
            const current = latestSnapshot.current === currentSnapshot;
            setStatus(current ? 'saved' : 'pending');
            return current ? saved : undefined;
        } catch (error) {
            if (queueRef.current !== queue || sequence !== writeSequence.current) return;
            if (error.response?.status === 409) {
                onConflict?.(previous => previous || {
                    message: 'Another editor saved a newer draft. Keep this tab open to copy your changes or reload to review their draft.'
                });
            }
            setStatus(error.response?.status === 409 ? 'conflict'
                : localWrite.current?.snapshot === currentSnapshot ? 'local-only' : 'error');
            throw error;
        }
    }, [basedOnRevision, currentSnapshot, customDomain, enabled, hasUnsavedChanges, onConflict, searchAliases, shopKey, storewideDiscount, theme]);

    const reconcilePublished = useCallback(async () => {
        const queue = queueRef.current;
        if (!queue || !shopKey || !enabled || hasUnsavedChanges) return;
        // Undo can run before a debounce fires, during a PUT, or after it. Drop
        // only the device copy we wrote and serialize deletion behind any PUT so
        // the request always carries the exact server version it supersedes.
        const local = localWrite.current;
        forgetLocalCopy(shopKey, local);
        localWrite.current = null;
        if (!workingDraft.current) {
            if (local) setStatus(previous => previous === 'removing' ? previous : 'idle');
            return;
        }
        const sequence = ++writeSequence.current;
        workingDraft.current = false;
        lastSentSnapshot.current = '';
        setStatus('removing');
        try {
            await queue.clear();
            if (queueRef.current !== queue || sequence !== writeSequence.current) return;
            lastSentSnapshot.current = '';
            setSavedDraft(null);
            if (latestSnapshot.current === currentSnapshot) setStatus('idle');
        } catch (error) {
            if (queueRef.current !== queue || sequence !== writeSequence.current) return;
            workingDraft.current = true;
            if (error.response?.status === 409) {
                onConflict?.(error.response.data);
                setStatus('conflict');
            } else if (latestSnapshot.current === currentSnapshot) {
                setStatus('remove-error');
            }
        }
    }, [currentSnapshot, enabled, hasUnsavedChanges, onConflict, shopKey]);

    const canReconcile = useEffectEvent(() => !workingDraft.current || onRevert?.() !== false);
    useEffect(() => {
        if (!shopKey || !enabled || !currentSnapshot) return;
        if (!hasUnsavedChanges) {
            // Allow hydration and explicit discard to finish resetting the queue
            // before deciding whether this edit needs a versioned removal.
            let active = true;
            queueMicrotask(() => { if (active && canReconcile()) void reconcilePublished(); });
            return () => { active = false; };
        }
        if (currentSnapshot === lastSentSnapshot.current) {
            // A → B → A within the debounce must not resurrect B on reload.
            if (localWrite.current?.snapshot !== currentSnapshot) {
                forgetLocalCopy(shopKey, localWrite.current);
                localWrite.current = null;
            }
            setStatus(previous => previous === 'conflict' ? previous : 'saved');
            return;
        }
        try {
            const entry = { snapshot: currentSnapshot, basedOnRevision, savedAt: new Date().toISOString() };
            window.localStorage.setItem(`${LOCAL_PREFIX}${shopKey}`, JSON.stringify(entry));
            localWrite.current = entry;
        } catch {
            localWrite.current = null;
        }
        const stored = localWrite.current?.snapshot === currentSnapshot;
        setStatus(previous => {
            if (previous === 'conflict') return previous;
            if (previous === 'local-only') return stored ? previous : 'error';
            return 'pending';
        });
        const timer = window.setTimeout(() => { persist().catch(() => {}); }, 1400);
        timerRef.current = timer;
        return () => window.clearTimeout(timer);
    }, [basedOnRevision, currentSnapshot, enabled, hasUnsavedChanges, persist, reconcilePublished, shopKey]);

    const pause = async () => {
        window.clearTimeout(timerRef.current);
        return (await queueRef.current?.pause()) ?? null;
    };
    const clearRecovery = async ({ clearServer = true, localSnapshot } = {}) => {
        window.clearTimeout(timerRef.current);
        await queueRef.current?.clear({ clearServer });
        forgetLocalCopy(shopKey, localSnapshot ? { snapshot: localSnapshot } : localWrite.current);
        workingDraft.current = false;
        lastSentSnapshot.current = '';
        localWrite.current = null;
        setStatus('idle');
        setSavedDraft(null);
    };
    const resetVersion = useCallback(value => {
        ++writeSequence.current;
        queueRef.current?.resetVersion(value);
        workingDraft.current = false;
        lastSentSnapshot.current = '';
        localWrite.current = null;
        setSavedDraft(value ? { updatedAt: value } : null);
        setStatus('idle');
    }, []);

    return { status, lastSavedAt, savedSnapshot: savedDraft?.snapshot, reconcilePublished, clearRecovery, pause, hasBackup,
        resume: () => queueRef.current?.resume(),
        resetVersion,
        recover: async (payload, snapshot) => {
            const result = await queueRef.current?.save(payload, snapshot);
            if (!result) throw new Error('Draft recovery was interrupted.');
            return result;
        },
        acknowledgeServerDraft(snapshot, updatedAt, localSnapshot) {
            window.clearTimeout(timerRef.current);
            forgetLocalCopy(shopKey, { snapshot: localSnapshot });
            workingDraft.current = true;
            lastSentSnapshot.current = snapshot;
            setSavedDraft({ snapshot, updatedAt });
            setStatus('saved');
        },
        confirmDraft: async () => {
            window.clearTimeout(timerRef.current);
            const saved = await persist();
            const version = saved?.updatedAt || lastSavedAt;
            if (!version || lastSentSnapshot.current !== currentSnapshot || latestSnapshot.current !== currentSnapshot) {
                throw new Error('The draft changed while saving. Review it again before scheduling.');
            }
            return version;
        },
        saveNow: () => { window.clearTimeout(timerRef.current); return persist(); } };
}
