import { useEffect, useMemo, useReducer } from 'react';
import API from '../api/api';
import { fingerprintEntries, submissionHeaders } from '../services/productSubmissionManager.js';
import { optimizeProductImages } from '../utils/optimizeProductImages.js';

const storageKey = file => JSON.stringify([file.name, file.size, file.lastModified, file.type]);
const expired = photo => photo?.state === 'ready' && Date.parse(photo.expiresAt) <= Date.now() + 30000;

function createQueue(scope, draftId, changed) {
    const photos = new Map();
    const waiting = [];
    const active = new Set();
    let session;
    let previous;
    let preparation = Promise.resolve();
    const url = `/admin/product-drafts/${draftId}/photos`;
    const headers = submissionHeaders(scope);

    async function upload(file, key, job, signal) {
        try {
            const photoKey = await fingerprintEntries([['file', key]]);
            const restored = (await previous).get(photoKey);
            if (signal.aborted) return;
            if (restored && Date.parse(restored.expiresAt) > Date.now() + 30000) {
                photos.set(key, { ...restored, state: 'ready' });
                return;
            }
            // Allow two transfers while decoding just one full-size camera photo at a time.
            const prepared = preparation.then(async () => signal.aborted ? file : (await optimizeProductImages([file]))[0]);
            preparation = prepared.catch(() => {});
            const photo = await prepared;
            if (signal.aborted) return;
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
            if (!signal.aborted) photos.set(key, { ...data.data, state: 'ready' });
        } catch (error) {
            if (!signal.aborted) photos.set(key, {
                state: 'failed',
                reconnect: !error.response,
                error: error.response?.data?.error || 'Upload paused. Check your connection and retry this photo.'
            });
        }
    }

    function pump() {
        while (session && active.size < 2 && waiting.length) {
            const { file, key, job, resolve } = waiting.shift();
            const signal = session.signal;
            active.add(job);
            job.state = 'uploading';
            if (!previous) previous = API.get(url, { headers, signal, timeout: 10000 })
                .then(({ data }) => new Map(data.data.map(photo => [photo.photoKey, photo])))
                .catch(() => new Map());
            void upload(file, key, job, signal).finally(() => {
                active.delete(job);
                resolve();
                if (!signal.aborted) { changed(); pump(); }
            });
        }
    }

    function add(file, retry = false) {
        const key = storageKey(file);
        const current = photos.get(key);
        if (current && !expired(current) && !(retry && current.state === 'failed')) return current.promise;
        if (expired(current)) previous = undefined;
        const job = { state: 'queued' };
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
            for (const task of waiting.splice(0)) task.resolve();
            active.clear();
            for (const [key, photo] of photos) if (photo.promise) photos.delete(key);
        },
        add,
        sync(files) {
            const selected = new Set(files.map(storageKey));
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
        async finish(files) {
            await Promise.all(files.map(file => add(file)));
            const records = files.map(file => photos.get(storageKey(file)));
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
