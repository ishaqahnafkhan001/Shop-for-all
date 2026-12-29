import assert from 'node:assert/strict';
import { File } from 'node:buffer';
import test from 'node:test';
import { applyProductContentSuggestion } from '../src/utils/applyProductContentSuggestion.js';
import { createAiPatch, undoAiPatch } from '../src/utils/aiOperationState.js';
import { hasIncompleteSellingPoint, normalizeSellingPointRows } from '../src/utils/productContentRows.js';
import { prepareProductAiImages } from '../src/utils/optimizeProductImages.js';

const rowSections = ['sellingPoints', 'specifications', 'extraNotes'];
const suggestions = {
    sellingPoints: [{ point: 'Care', reason: 'Machine wash.' }],
    specifications: [{ label: 'Size', value: 'Small' }],
    extraNotes: ['Check the size chart.']
};

test('AI, restored drafts and saves use current benefit text, including explicit deletions', () => {
    const applied = applyProductContentSuggestion({}, suggestions, rowSections);
    assert.deepEqual(applied.features, suggestions.sellingPoints);
    const oldDraft = { ...applied.features[0], title: 'Care', value: 'Machine wash.' };
    const corrected = { ...oldDraft, point: 'Cleaning', reason: 'Hand wash only.' };
    assert.deepEqual(normalizeSellingPointRows([corrected]), [{ point: 'Cleaning', reason: 'Hand wash only.' }]);
    for (const field of ['point', 'reason']) {
        const cleared = { ...corrected, [field]: '' };
        assert.equal(hasIncompleteSellingPoint([cleared]), true);
        assert.deepEqual(normalizeSellingPointRows([cleared]), []);
    }
    const removed = { ...oldDraft, point: '', reason: '' };
    assert.equal(hasIncompleteSellingPoint([removed]), false);
    assert.deepEqual(normalizeSellingPointRows([removed]), []);
    assert.deepEqual(normalizeSellingPointRows([{ title: 'Care', value: 'Hand wash.' }, 'Air dry.']), [
        { point: 'Care', reason: 'Hand wash.' }, { point: 'Product benefit', reason: 'Air dry.' }
    ]);
});

test('Undo uses independent snapshots of original and applied rows, even if later edited in place', () => {
    const before = { features: [{ point: 'Care', reason: 'Original.' }], comments: [], specifications: [], description: 'Original description' };
    const after = applyProductContentSuggestion(before, { ...suggestions, description: 'New product description' }, [...rowSections, 'description']);
    const patch = createAiPatch(before, after);
    before.features[0].reason = 'Changed outside the editor';
    assert.equal(undoAiPatch(after, patch).value.features[0].reason, 'Original.');
    after.features[0].reason = 'Hand wash only.';
    after.specifications[0].value = 'Medium';
    after.comments[0].value = 'Wash separately.';
    const result = undoAiPatch(after, patch);
    assert.equal(result.conflicts, 3);
    assert.deepEqual(result.value, { ...after, description: before.description });
});

test('partial, template and empty suggestions cannot silently clear or truncate existing rows', () => {
    const before = {
        features: [{ point: 'Care', reason: 'Hand wash only.' }],
        specifications: Array.from({ length: 12 }, (_, index) => ({ title: 'Detail ' + index, value: 'Original' })),
        comments: [{ title: 'Drying', value: 'Air dry.' }],
        seo: { title: 'Custom title', description: 'Existing copy' }
    };
    for (const meta of [{ fallback: true }, { source: 'deterministic_fallback' }, { source: 'mixed', fallbackFields: rowSections }]) {
        assert.deepEqual(applyProductContentSuggestion(before, suggestions, rowSections, 'replace', meta), before);
    }
    const partial = applyProductContentSuggestion(before, suggestions, rowSections, 'replace',
        { source: 'mixed', fallbackFields: ['specifications', 'extraNotes'] });
    assert.deepEqual(partial, { ...before, features: suggestions.sellingPoints });
    const filled = applyProductContentSuggestion({}, suggestions, rowSections, 'replace', { fallback: true });
    assert.equal(filled.specifications[0].value, 'Small');
    assert.deepEqual(filled.features, suggestions.sellingPoints);
    assert.equal(filled.comments[0].value, suggestions.extraNotes[0]);
    const blank = { sellingPoints: [{ point: 'Care', reason: '' }], specifications: [{ label: '  ', value: 'Old' }], extraNotes: [' '], seoTitle: ' ', seoDescription: '' };
    assert.deepEqual(applyProductContentSuggestion(before, blank, [...rowSections, 'seo']), before);
    assert.deepEqual(applyProductContentSuggestion(before, {}, rowSections), before);
});

test('appending benefits preserves unfinished rows and does not duplicate prior suggestions', () => {
    const before = { features: [{ point: 'Finish', reason: '' }] };
    const after = applyProductContentSuggestion(before, suggestions, ['sellingPoints'], 'append');
    assert.deepEqual(after.features, [...before.features, ...suggestions.sellingPoints]);
    assert.deepEqual(applyProductContentSuggestion(after, suggestions, ['sellingPoints'], 'append'), after);
});

test('AI photos preserve order and use the inclusive 5 MiB limit after optimization, including original-file fallback', async () => {
    const MiB = 1024 * 1024;
    // Animation bypasses canvas optimization, simulating a retained original.
    const animated = size => {
        const data = new Uint8Array(size);
        data.set([86, 80, 56, 88], 12);
        data[20] = 2;
        return new File([data], 'animated.webp', { type: 'image/webp' });
    };
    const cover = animated(5 * MiB), next = animated(128);
    const prepared = await prepareProductAiImages([cover, next]);
    assert.equal(prepared[0], cover);
    assert.equal(prepared[1], next);
    await assert.rejects(prepareProductAiImages([cover, animated(5 * MiB + 1)]), /5 MiB.*Resize or replace.*animated\.webp/);
    const cancelled = AbortSignal.abort();
    await assert.rejects(prepareProductAiImages([cover], { signal: cancelled }), { name: 'AbortError' });
});

test('AI prepares the largest accepted gallery photo before applying its smaller transfer limit', async t => {
    // Exercise the real serial preparation path with a synthetic browser codec.
    const original = new File([new Uint8Array(10 * 1024 * 1024)], 'cover.jpg', { type: 'image/jpeg' });
    const priorImage = globalThis.Image, priorDocument = globalThis.document;
    t.after(() => {
        globalThis.Image = priorImage;
        globalThis.document = priorDocument;
    });
    globalThis.Image = class {
        naturalWidth = 3200;
        naturalHeight = 1600;
        async decode() {}
        removeAttribute() {}
    };
    const drawn = [];
    globalThis.document = { createElement: () => ({
        getContext: () => ({ drawImage: (_image, _x, _y, width, height) => drawn.push([width, height]) }),
        toBlob: (callback, type) => callback(new Blob(['compressed'], { type }))
    }) };
    const [prepared] = await prepareProductAiImages([original]);
    assert.deepEqual(drawn, [[1200, 600]]);
    assert.equal(prepared.name, 'cover.webp');
    assert.equal(prepared.type, 'image/webp');
    assert.equal(original.size, 10 * 1024 * 1024);
});
