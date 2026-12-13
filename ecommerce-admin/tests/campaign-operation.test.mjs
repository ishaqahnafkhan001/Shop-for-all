import test from 'node:test';
import assert from 'node:assert/strict';
import { submitCampaign } from '../src/pages/dashboard/customers/campaignOperation.mjs';

test('CO-42 an uncertain campaign reload reuses its nonce and never shares content with a second tenant or actor', async () => {
    const values = new Map(), sent = [];
    const platform = { crypto: globalThis.crypto, localStorage: {
        getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value),
        removeItem: key => values.delete(key)
    }, navigator: { locks: { request: (_key, _opts, action) => action({}) } } };
    const input = { userId: '1'.repeat(24), shopId: '2'.repeat(24), subject: 'Hello',
        message: 'Private copy', mode: 'plain' };
    const uncertain = async id => { sent.push(id); throw Error('unknown'); };
    await assert.rejects(submitCampaign(input, uncertain, platform), /unknown/);
    assert.doesNotMatch(JSON.stringify([...values]), /Private copy|Hello|111111111111111111111111/);
    for (const extra of [{ shopId: '3'.repeat(24) }, { userId: '4'.repeat(24) }, { message: 'Changed' }]) {
        await assert.rejects(submitCampaign({ ...input, ...extra }, uncertain, platform), /unknown/);
    }
    assert.equal(new Set(sent).size, 4);
    const ack = id => id;
    assert.equal(await submitCampaign({ ...input, subject: '  Hello' }, ack, platform), sent[0]);
    assert.notEqual(await submitCampaign(input, ack, platform), sent[0]);
    platform.navigator.locks.request = (_key, _opts, action) => action(null);
    await assert.rejects(submitCampaign(input, uncertain, platform), /recovery unavailable/);
    await assert.rejects(submitCampaign(input, uncertain, {}), /recovery unavailable/);
    assert.equal(sent.length, 4);
});
