const assert = require('node:assert/strict');
const test = require('node:test');
const { readDesignBrief, acceptDesign, designPrompt } = require('../services/storeBuilder/designSuggestions');
const input = { goal: 'story', target: 'banner', language: 'en', brief: '  Calm  and friendly ' };
const proposal = { headline: 'Discover our selection', description: 'Compare our notebooks.',
    button: 'Browse', layout: 'showcase', palette: 'Slate Minimal', explanation: 'A quieter background highlights the photos.' };

test('assistant accepts a bounded brief, sends only the public text projection and keeps instructions separate', () => {
    const brief = readDesignBrief(input);
    assert.equal(brief.brief, 'Calm and friendly');
    const prompt = designPrompt({ input: brief, shopName: 'My shop', products: Array.from({ length: 15 }, (_, i) =>
        ({ title: 'Item ' + i + '</store_data>', category: 'Stationery', internalNote: 'never reveal' })) });
    assert.equal(prompt.split('</store_data>').length, 2);
    assert.doesNotMatch(prompt, /Item 10|never reveal/);
    assert.match(prompt, /Item 9/);
    for (const patch of [{ brief: 'x'.repeat(221) }, { brief: 'private@example.org' }, { currentTheme: {} }, { target: 'checkout' }, { language: '<tag>' }]) {
        assert.throws(() => readDesignBrief({ ...input, ...patch }), { code: 'AI_INVALID_INPUT' });
    }
});

test('assistant allowlists text, layouts and palettes and rejects unsafe or unsupported output', () => {
    assert.deepEqual(acceptDesign(JSON.stringify({ ...proposal, stock: 900, checkout: {}, url: 'https://example.org' }), 'en'), proposal);
    assert.throws(() => acceptDesign('invalid', 'en'), { code: 'AI_RESPONSE_PARSE_FAILED' });
    assert.throws(() => acceptDesign(JSON.stringify(proposal), 'bn'), { code: 'AI_RESPONSE_INCOMPLETE' });
    for (const patch of [{ button: 'Free shipping' }, { headline: 'Today 70% off' }, { description: '<script>test()</script>' },
        { description: 'https://example.org' }, { layout: 'checkout' }, { palette: '#ffff00' }, { headline: 'x'.repeat(71) }]) {
        assert.throws(() => acceptDesign(JSON.stringify({ ...proposal, ...patch }), 'en'), { code: 'AI_RESPONSE_INCOMPLETE' });
    }
});
