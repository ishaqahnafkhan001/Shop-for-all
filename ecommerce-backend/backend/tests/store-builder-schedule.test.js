'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Job = require('../models/Job');
const Shop = require('../models/Shop');
const Draft = require('../models/StoreBuilderDraft');
const { getPublication, schedulePublication, PUBLICATION_QUEUE } = require('../services/storeBuilder/scheduledPublication');

test('scheduling rejects ambiguous and non-existent UTC dates before opening a transaction', async t => {
    t.mock.method(Job.db, 'transaction', () => assert.fail('invalid time reached storage'));
    t.mock.method(Date, 'now', () => Date.parse('2029-01-01T00:00:00.000Z'));
    for (const publishAt of [
        '2029-01-01T00:00:00Z', '2029-03-10 12:00', '2029-02-29T15:00:00Z',
        '2029-06-31T09:00:00.000Z', '2029-09-02T24:00:00Z', '2030-01-01T00:00:00.001Z'
    ]) {
        await assert.rejects(schedulePublication({ body: { publishAt } }), { code: 'INVALID_PUBLISH_AT' });
    }
});

test('publication receipts expose safe statuses, including retry, and distinguish replacement drafts with the same timestamp', async t => {
    const draft = { _id: 'draft', basedOnRevision: 1, updatedAt: new Date() };
    const shop = { _id: 'shop', storeBuilderScheduleId: 'selected', themeRevision: 1 };
    const job = {
        _id: 'selected', shop_id: 'shop', requestedAt: new Date(), lastError: 'internal failure detail',
        payload: { expectedRevision: 1, expectedDraftUpdatedAt: draft.updatedAt.toISOString(),
            draftId: 'draft', userId: 'private identity' }
    };
    const query = data => ({ select() { return this; }, session() { return this; }, lean: async () => data });
    t.mock.method(Shop, 'findById', () => query(shop));
    t.mock.method(Draft, 'findOne', () => query(draft));
    t.mock.method(Job, 'findOne', filter => {
        assert.deepEqual(filter, { shop_id: shop._id, queue: PUBLICATION_QUEUE, name: 'publish', _id: 'selected' });
        return query(job);
    });
    for (const [stored, status] of [['queued', 'scheduled'], ['running', 'scheduled'], ['failed', 'scheduled'],
        ['completed', 'published'], ['dead', 'failed']]) {
        job.status = stored;
        const receipt = await getPublication('shop');
        assert.equal(receipt.status, status);
        assert.doesNotMatch(JSON.stringify(receipt), /private identity|internal failure detail/);
    }
    job.status = 'queued';
    draft._id = 'another';
    assert.equal((await getPublication('shop')).status, 'skipped');
    draft._id = 'draft';
    shop.themeRevision += 1;
    assert.equal((await getPublication('shop')).status, 'skipped');
});
