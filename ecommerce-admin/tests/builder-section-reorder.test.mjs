import assert from 'node:assert/strict';
import test from 'node:test';
import { canMoveSectionTo } from '../src/pages/dashboard/StoreBuilder/sectionReordering.js';

const caps = { sectionStructure: { editable: true }, sections: { Banner: { editable: true }, Reviews: { editable: false } } };
const block = { type: 'Banner' };
const sections = [block, block, block];

test('reordering supports both directions and ignores missing targets and unchanged positions', () => {
    assert.ok(canMoveSectionTo(sections, 0, 2, caps));
    assert.ok(canMoveSectionTo(sections, 2, 0, caps));
    for (const target of [0, -1, 3, null, NaN, 1.5]) assert.equal(canMoveSectionTo(sections, 0, target, caps), false);
});

test('plan restrictions and locked sections block moves past a protected position', () => {
    assert.equal(canMoveSectionTo(sections, 0, 2, { ...caps, sectionStructure: { editable: false } }), false);
    for (const middle of [{ ...block, settings: { isLocked: true } }, { type: 'Reviews' }]) {
        for (const [from, to] of [[0, 2], [2, 0], [1, 2], [0, 1]]) {
            assert.equal(canMoveSectionTo([block, middle, block], from, to, caps), false);
        }
    }
});
