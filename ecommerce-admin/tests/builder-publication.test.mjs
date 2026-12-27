import assert from 'node:assert/strict';
import test from 'node:test';
import { printEditorIssue, publicationChanges, publicationWarnings } from '../src/pages/dashboard/StoreBuilder/publicationReview.js';

test('the publication issue targets a hidden Forma editor only for design-required products', () => {
    const theme = { presentationVariant: 'forma', studio: { forma: { records: [{ customOnly: true }] } } };
    const hidden = { hidden: true };
    assert.equal(printEditorIssue(theme, hidden).path, 'hero.hidden');
    assert.equal(printEditorIssue(theme, { hidden: false }), null);
    assert.equal(printEditorIssue({ ...theme, presentationVariant: 'chapter' }, hidden), null);
    theme.studio.forma.records[0].customOnly = false;
    assert.equal(printEditorIssue(theme, hidden), null);
});

test('a browser icon alone is visible when added, replaced or removed', () => {
    const icon = faviconUrl => ({ theme: { faviconUrl } });
    const empty = icon('');
    const old = icon('https://cdn.example.com/old.png');
    const next = icon('https://cdn.example.com/new.png');
    for (const [before, after] of [[empty, old], [old, next], [next, empty]]) {
        const changes = publicationChanges(before, after);
        assert.deepEqual(changes.map(row => row.area), ['Browser icon']);
    }
    assert.deepEqual(publicationChanges(next, next), []);
});

test('publish review shows changed commercial terms and section visibility by ID even when reordered', () => {
    const hidden = { id: 'a', title: 'Older sale', isEnabled: false, type: 'PromoBlock' };
    const both = { id: 'b', title: 'Current sale', type: 'PromoBlock' };
    const before = { theme: { homepageSections: [hidden, both] }, storewideDiscount: 15, searchAliases: ['Old name'] };
    const after = { theme: { homepageSections: [
        { ...both, mobileSettings: { isVisible: false } }, { ...hidden, isEnabled: true }
    ] }, storewideDiscount: 0, searchAliases: ['New name'] };
    assert.deepEqual(publicationChanges(before, before), []);
    const changes = publicationChanges(before, after).map(change => change.message).join(' ');
    assert.match(changes, /Older sale.*hidden to desktop and mobile/);
    assert.match(changes, /Current sale.*desktop and mobile to desktop/);
    assert.match(changes, /15% to 0%/);
    assert.match(changes, /Old name.*New name/);
});

test('publish review keeps distinct publication warnings and handles future codes', () => {
    const messages = publicationWarnings({ warnings: ['DRAFT_PRESERVED', 'CACHE_INVALIDATION_PENDING',
        'DRAFT_PRESERVED', 'NEW_CODE'] });
    assert.equal(messages.length, 3);
    assert.match(messages[0], /draft was kept/);
    assert.match(messages[1], /previous version/);
    assert.match(messages[2], /NEW_CODE/);
    assert.deepEqual(publicationWarnings({}), []);
});
