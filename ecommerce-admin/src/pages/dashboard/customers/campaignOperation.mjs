// Persist only a tenant/actor/input digest and the operation nonce. A tab
// must not issue a new operation after navigation or a missing acknowledgement.
export async function submitCampaign({ shopId, userId, mode, subject, message, productId, scheduledFor }, send, platform = globalThis) {
    const stop = () => { throw Error('Campaign recovery unavailable. Check campaign history before retrying.'); };
    if (![shopId, userId].every(id => typeof id === 'string' && /^[a-f0-9]{24}$/.test(id)) ||
        !platform.navigator?.locks || !platform.crypto?.subtle) stop();
    const data = [shopId, userId, mode, subject.trim().slice(0, 160), message.trim().slice(0, 5000),
        mode === 'product' ? productId : null, ...(scheduledFor ? [scheduledFor] : [])];
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    const digest = await platform.crypto.subtle.digest('SHA-256', bytes);
    const key = 'campaign:v1:' + Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
    return platform.navigator.locks.request(key, { ifAvailable: true }, async lock => {
        if (!lock) stop();
        const storage = platform.localStorage;
        let id = storage.getItem(key);
        if (id === null) {
            id = platform.crypto.randomUUID();
            storage.setItem(key, id);
        }
        if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id) ||
            storage.getItem(key) !== id) stop();
        const result = await send(id);
        if (storage.getItem(key) === id) storage.removeItem(key);
        return result;
    });
}
