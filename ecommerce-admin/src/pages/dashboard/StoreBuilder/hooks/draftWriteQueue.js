// One queue owns autosave, explicit save, discard and the publication barrier.
export function createDraftWriteQueue({ save, remove, initialVersion = null }) {
    let tail = Promise.resolve();
    let version = initialVersion;
    let generation = 0;
    let accepted = null;
    let paused = false;
    let closed = false;
    const enqueue = task => {
        const result = tail.then(task);
        tail = result.catch(() => {});
        return result;
    };
    return {
        save(payload, snapshot) {
            const epoch = generation;
            return enqueue(async () => {
                if (closed || paused || epoch !== generation) return null;
                // Compare inside the queue so A → B → A still persists the last edit.
                if (snapshot !== undefined && accepted?.snapshot === snapshot) return accepted.result;
                const result = await save({ ...payload, expectedDraftUpdatedAt: version });
                accepted = { snapshot, result };
                version = result.updatedAt;
                return result;
            });
        },
        async pause() { paused = true; generation += 1; await tail; return version; },
        resume() { if (!closed) paused = false; },
        resetVersion(next) { version = next ?? null; accepted = null; },
        async clear({ clearServer = true } = {}) {
            generation += 1;
            return enqueue(async () => {
                if (closed) return;
                if (clearServer) await remove(version);
                version = null;
                accepted = null;
            });
        },
        close() { closed = true; generation += 1; },
    };
}
