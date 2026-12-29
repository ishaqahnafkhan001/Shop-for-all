import test from 'node:test';
import assert from 'node:assert/strict';
import {
    catalogSession, catalogSessionKey, csvTemplate, canApplyImport, costShortfalls, hasImportPreview, publicationLabel
} from '../src/utils/catalogWorkspace.js';

test('catalog view memory is scoped to both the seller and the current shop', () => {
    const scoped = catalogSessionKey({ _id: 'a', shop_id: 's' });
    assert.ok(scoped);
    assert.equal(scoped, catalogSessionKey({ id: 'a', shop: { _id: 's' } }));
    assert.notEqual(scoped, catalogSessionKey({ _id: 'b', shop_id: 's' }));
    assert.notEqual(scoped, catalogSessionKey({ _id: 'a', shop_id: 'other' }));
    assert.equal(catalogSessionKey({ _id: 'a' }), null);
});

test('reload restores filters and page but never restores selections or edit drafts', () => {
    const view = catalogSession({
        searchQuery: 'শাড়ি', statusFilter: 'scheduled', sortOrder: 'stock', page: 3,
        selected: ['A'], importDraft: { key: 'sensitive' }, savedViews: [{ name: 'Summer', categoryFilter: 'Summer', selected: ['A'] }]
    });
    assert.equal(view.searchQuery, 'শাড়ি');
    assert.equal(view.statusFilter, 'scheduled');
    assert.equal(view.sortOrder, 'stock');
    assert.equal(view.page, 3);
    assert.equal(view.savedViews[0].categoryFilter, 'Summer');
    assert.equal(view.selected, undefined);
    assert.equal(view.importDraft, undefined);
    assert.equal(view.savedViews[0].selected, undefined);
    assert.deepEqual(catalogSession({ stockFilter: {}, sortOrder: 'invalid', page: -5, savedViews: [null, {}] }), catalogSession());
});

test('an update can only use its own complete server preview and every version', () => {
    const draft = { key: 'fileA', rows: [{ id: 'id1' }] };
    const result = { success: true, key: 'fileA', preview: true, count: 1, versions: { id1: 'v' }, previewRows: [{ row: 2, id: 'id1', changed: true, changes: [] }] };
    assert.ok(canApplyImport(draft, result, 'update'));
    for (const patch of [{ key: 'previous' }, { preview: false }, { count: 0 }, { versions: {} }, { previewRows: [] }, { previewRows: [{ row: 3, id: 'id1', changes: [] }] }]) {
        assert.equal(canApplyImport(draft, { ...result, ...patch }, 'update'), false);
    }
    assert.equal(canApplyImport(null, result, 'update'), false);
    assert.equal(canApplyImport({ ...draft, rows: [{ id: 'id2' }] }, result, 'update'), false);
    const unchanged = { ...result, count: 0, previewRows: [{ ...result.previewRows[0], changed: false }] };
    assert.ok(hasImportPreview(draft, unchanged, 'update'));
    assert.equal(canApplyImport(draft, unchanged, 'update'), false);
});

test('CSV templates separate opening stock and new product fields from update IDs', () => {
    const create = csvTemplate('create').trim().split(',');
    const update = csvTemplate('update').trim().split(',');
    assert.equal(update[0], 'id');
    assert.ok(!create.includes('id'));
    for (const field of ['image', 'description', 'stock', 'sku', 'slug']) {
        assert.ok(create.includes(field));
        assert.ok(!update.includes(field));
    }
    for (const field of ['seoTitle', 'seoDescription', 'tags', 'sellingPrice']) assert.ok(update.includes(field));
});

test('cost-only changes show shortfalls against discounted net price including zero', () => {
    const rows = [{ title: 'A', variants: [
        { sku: 'SKU', payableBefore: 80, payableAfter: 80, costBefore: 70, costAfter: 84 },
        { payableAfter: 0, costAfter: 0.01 }, { payableAfter: 7, costAfter: 7 }, { payableAfter: null, costAfter: 4 }
    ] }];
    const items = costShortfalls(rows);
    assert.deepEqual(items.map(item => item.difference), [4, 0.01]);
    assert.equal(items[0].sku, 'SKU');
});

test('scheduled visibility takes precedence over the draft status and published hidden rows are distinct', () => {
    assert.match(publicationLabel({ publicationStatus: 'scheduled', status: 'Draft', publishAt: '2027-05-09T00:00:00Z' }), /^Scheduled · /);
    assert.equal(publicationLabel({ status: 'Published', isActive: false }), 'Published · Hidden');
    assert.equal(publicationLabel({ status: 'Published', isActive: true }), 'Published');
    assert.equal(publicationLabel({ status: 'Archived', isActive: false }), 'Archived');
});
