import { useEffect, useMemo, useReducer } from 'react';
import API from '../api/api';
import { fingerprintEntries, submissionHeaders } from '../services/productSubmissionManager.js';
import { optimizeProductImages } from '../utils/optimizeProductImages.js';

const storageKey = file => JSON.stringify([file.name, file.size, file.lastModified, file.type]);
const usable = photo => Boolean(photo?.id && Date.parse(photo.expiresAt) > Date.now() + 30000);
const expired = photo => photo?.state === 'ready' && !usable(photo);

function createQueue(scope, draftId, changed) {
    const photos = new Map();
    const preparedFiles = new WeakMap();
    const waiting = [];
    const active = new Set();
    let session;
    let previous;
    let preparation = Promise.resolve();
    const url = `/admin/product-drafts/${draftId}/photos`;
    const headers = submissionHeaders(scope);

    function list(signal) {
        return API.get(url, { headers, signal, timeout: 10000 })
            .then(({ data }) => new Map(data.data.map(photo => [photo.photoKey, photo])))
            .catch(() => new Map());
    }

    async function upload(file, key, job, signal, initial) {
        let photoKey;
        const accept = result => {
            if (signal.aborted || !usable(result) || result.photoKey !== photoKey) return false;
            photos.set(key, { ...result, state: 'ready', originalFallback: job.originalFallback });
            preparedFiles.delete(file);
            return true;
        };
        try {
            photoKey = await fingerprintEntries([['file', key]]);
            const restored = (await initial).get(photoKey);
            if (signal.aborted || accept(restored)) return;
            // Allow two transfers while decoding just one full-size camera photo at a time.
            let photo = preparedFiles.get(file);
            if (!photo) {
                const prepared = preparation.then(() => optimizeProductImages([file], {
                    signal,
                    onTimeout: () => { job.originalFallback = true; changed(); }
                }));
                preparation = prepared.catch(() => {});
                [photo] = await prepared;
            }
            if (signal.aborted) return;
            // Reuse the processed bytes for a retry, releasing them on confirmation.
            preparedFiles.set(file, photo);
            const body = new FormData();
            body.append('photo', photo);
            const { data } = await API.post(`${url}/${photoKey}`, body, {
                headers, signal, timeout: 180000,
                onUploadProgress: event => {
                    if (!signal.aborted && event.total) {
                        job.percent = Math.min(100, Math.round(event.loaded / event.total * 100));
                        changed();
                    }
                }
            });
            if (!accept(data?.data)) throw new Error('Missing photo confirmation.');
        } catch (error) {
            if (signal.aborted) return;
            const timedOut = ['ECONNABORTED', 'ETIMEDOUT'].includes(error.code) || [408, 504].includes(error.response?.status);
            // A lost response can hide a successful upload. Check the scoped
            // draft before offering a retry. Never repeat a product save here.
            if (photoKey && (timedOut || !error.response || error.response.status >= 500)) {
                job.checking = true;
                changed();
                const confirmed = await list(signal);
                if (signal.aborted || accept(confirmed.get(photoKey))) return;
            }
            if (!signal.aborted) photos.set(key, {
                state: 'failed',
                reconnect: !error.response,
                originalFallback: job.originalFallback,
                error: timedOut ? 'Photo upload timed out. Retry this photo or remove it.'
                    : error.response?.data?.error || 'Upload paused. Check your connection and retry this photo.'
            });
        }
    }

    function pump() {
        while (session && active.size < 2 && waiting.length) {
            const { file, key, job, resolve } = waiting.shift();
            job.controller = new AbortController();
            const signal = job.controller.signal;
            active.add(job);
            job.state = 'uploading';
            if (!previous) previous = list(session.signal);
            void upload(file, key, job, signal, previous).finally(() => {
                active.delete(job);
                resolve();
                if (!signal.aborted) changed();
                pump();
            });
        }
    }

    function add(file, retry = false) {
        const key = storageKey(file);
        const current = photos.get(key);
        if (current && !expired(current) && !(retry && current.state === 'failed')) return current.promise;
        if (expired(current) || retry) previous = undefined;
        const job = { state: 'queued', key, originalFallback: current?.originalFallback };
        job.promise = new Promise(resolve => waiting.push({ file, key, job, resolve }));
        photos.set(key, job);
        pump();
        changed();
        return job.promise;
    }

    return {
        start() { session = new AbortController(); },
        stop() {
            session?.abort();
            session = undefined;
            previous = undefined;
            for (const job of active) job.controller.abort();
            for (const task of waiting.splice(0)) task.resolve();
            active.clear();
            for (const [key, photo] of photos) if (photo.promise) photos.delete(key);
        },
        add,
        sync(files) {
            const selected = new Set(files.map(storageKey));
            for (const job of active) {
                if (!selected.has(job.key)) {
                    job.controller.abort();
                    photos.delete(job.key);
                }
            }
            for (let index = waiting.length - 1; index >= 0; index--) {
                if (!selected.has(waiting[index].key)) {
                    const [removed] = waiting.splice(index, 1);
                    photos.delete(removed.key);
                    removed.resolve();
                }
            }
            for (const file of files) add(file);
        },
        status: file => photos.get(storageKey(file)),
        async invalidate(files) {
            if (!session) return;
            const owner = session;
            previous = list(owner.signal);
            const fresh = await previous;
            if (owner.signal.aborted) return;
            for (const file of files) {
                const key = storageKey(file);
                const current = photos.get(key);
                if (current?.state !== 'ready') continue;
                const found = fresh.get(current.photoKey);
                if (usable(found) && found.id === current.id) continue;
                photos.set(key, { state: 'failed', error: 'Photo could not be confirmed. Retry to check the upload.' });
            }
            changed();
        },
        async finish(files) {
            const owner = session;
            if (!owner) throw new Error('Photo uploads are paused. Reopen the product to continue.');
            await Promise.all(files.map(file => add(file)));
            if (owner.signal.aborted) throw new Error('The product or account changed. Check the product before saving.');
            const records = files.map(file => photos.get(storageKey(file)));
            // One confirmation may expire while we wait for another upload.
            if (records.some(expired)) {
                files.forEach((file, i) => {
                    if (expired(records[i])) photos.set(storageKey(file), { state: 'failed', error: 'Photo expired. Retry this upload.' });
                });
                changed();
            }
            if (records.some(record => record?.state !== 'ready' || !record.id || expired(record))) {
                throw new Error('Retry or remove the photos that could not upload before saving.');
            }
            return records.map(record => record.id);
        }
    };
}

export function useProductDraftPhotos(scope, draftId, files, enabled) {
    const [, changed] = useReducer(count => count + 1, 0);
    const queue = useMemo(() => createQueue(scope, draftId, changed), [scope, draftId]);
    useEffect(() => {
        if (!enabled) return;
        queue.start();
        return () => queue.stop();
    }, [queue, enabled]);
    useEffect(() => {
        if (!enabled) return;
        queue.sync(files);
        const resume = () => {
            for (const file of files) if (queue.status(file)?.reconnect) queue.add(file, true);
        };
        window.addEventListener('online', resume);
        return () => window.removeEventListener('online', resume);
    }, [queue, enabled, files]);
    return queue;
}
