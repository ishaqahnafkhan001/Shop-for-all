const test = require('node:test');
const assert = require('node:assert/strict');
const { effectivePreferences, normalizePreferences } = require('../services/ai/aiPreferencesService');
const { hashRequest } = require('../services/ai/aiOperationIdentity');
const { collectionSlug } = require('../utils/collectionSlug');
const features = [require('../services/products/productContentAiService'), require('../services/collections/collectionAiService'), require('../services/storeSeoAiService'), require('../services/adInsightAIService')];

test('preferences preserve Unicode, validate bounded business wording, and normalize explicit language overrides', () => {
    const value = normalizePreferences({ language: 'bn', terminology: ['সুতি', 'e\u0301', 'সুতি'], brandDescription: 'দোকানের পণ্য।' });
    assert.deepEqual(value.terminology, ['সুতি', 'é']);
    assert.equal(effectivePreferences({ ...value, version: 2 }, 'auto').language, 'bn');
    assert.equal(effectivePreferences(value, 'en-BD').language, 'en');
    for (const input of [{ language: 'invalid' }, { tone: 'evil' }, { terminology: Array(11).fill('x') }, { avoidPhrases: ['x'.repeat(61)] }, { brandDescription: {} }]) assert.throws(() => normalizePreferences(input));
    assert.match(collectionSlug('শাড়ি'), /^[a-z0-9-]+$/);
    assert.equal(collectionSlug('শাড়ি'), collectionSlug('শাড়ি'.normalize('NFD')));
    assert.equal(collectionSlug('existing-store-slug'), 'existing-store-slug');
});

test('semantic operation identity agrees for JSON multipart fields and rejects different image/entity/version/interval', () => {
    const body = { requestedSections: ['seo', 'description'], tags: ['blue', 'cotton'], title: 'é' };
    const hash = hashRequest({ body }, 'product.content');
    assert.equal(hash, hashRequest({ body: { title: ' e\u0301 ', requestedSections: '["description", "seo"]', tags: '["cotton", "blue"]' } }, 'product.content'));
    for (const extra of [{ entityId: 'one' }, { entityRevision: 2 }, { imageUrl: 'https://example.com/a' }, { interval: { from: 'x', to: 'y' } }]) assert.notEqual(hash, hashRequest({ body: { ...body, ...extra } }, 'product.content'));
    assert.notEqual(hashRequest({ body, file: { buffer: Buffer.from('a'), mimetype: 'image/png' } }, 'product.content'), hashRequest({ body, file: { buffer: Buffer.from('b'), mimetype: 'image/png' } }, 'product.content'));
});

test('per-request tone and language use bounded values and leave the saved voice intact', () => {
    const stored = { language: 'bn', tone: 'friendly', version: 9 };
    const selected = effectivePreferences(stored, 'en', 'professional');
    assert.equal(selected.language, 'en');
    assert.equal(selected.tone, 'professional');
    assert.equal(selected.version, 9);
    assert.equal(effectivePreferences(stored, 'auto', 'auto').tone, 'friendly');
    assert.equal(stored.tone, 'friendly');
    for (const value of ['urgent', '<tag>', ['friendly'], null, {}]) {
        assert.throws(() => effectivePreferences(stored, 'en', value), { code: 'AI_INVALID_INPUT' });
    }
    const req = { language: 'bn', channel: 'instagram', tone: 'friendly' };
    for (const change of [{ language: 'en' }, { channel: 'facebook' }, { tone: 'neutral' }]) {
        assert.notEqual(hashRequest({ body: req }, 'growth.ad_planning'),
            hashRequest({ body: { ...req, ...change } }, 'growth.ad_planning'));
    }
});

test('all four generators use the same effective voice for automatic, English, Bangla, Banglish and mixed content', async () => {
    for (const language of ['auto', 'en', 'bn', 'banglish', 'mixed']) {
        const preferences = effectivePreferences({ language, tone: 'friendly', terminology: ['সুতি'], version: 3 });
        const description = { auto: 'সুতির পোশাক।', en: 'Cotton dress.', bn: 'সুতির পোশাক।', banglish: 'Sutir poshak.', mixed: 'Cotton dress. সুতির পোশাক।' }[language];
        const prompts = [];
        const providerOptions = { config: { apiKey: 'mock', model: 'gpt-test', operationTimeoutMs: 10000, attemptTimeoutMs: 10000, outputTokens: 2400 },
            clientFactory: () => ({ responses: { create: async input => {
                prompts.push(input.input[0].content[0].text);
                return { status: 'completed', output_text: JSON.stringify({ description, name: 'পোশাক', seoTitle: 'পোশাক', seoDescription: 'সুতির পোশাক দেখুন।', slug: 'clothing', keywords: ['সুতি'],
                    alternatives: [1, 2, 3].map(i => ({ title: `দোকান ${i}`, description: 'সুতির পোশাক দেখুন।' })), primaryText: description, headline: 'পোশাক', callToAction: 'Shop Now' }) };
            } } }) };
        const operation = { preferences };
        const outputs = [
            await features[0].generateProductContentSuggestion({ body: { title: 'পোশাক', requestedSections: ['description'], webSearchEnabled: false }, operation, providerOptions }),
            await features[1].generateCollectionSuggestion({ title: 'পোশাক' }, { operation, providerOptions }),
            await features[2].generateStoreSeoSuggestion({ shop: { shopName: 'দোকান' }, operation, providerOptions }),
            await features[3].generateAdInsight({ product: { title: 'পোশাক' }, metrics: {}, operation, providerOptions })
        ];
        assert.equal(prompts.length, 4);
        assert.equal(outputs[0].meta.source, 'provider', language);
        assert.equal(outputs[3].meta.source, 'mixed', language);
        for (const prompt of prompts) { assert.ok(prompt.includes(`"language":"${language}"`)); assert.ok(prompt.includes('সুতি')); }
        assert.deepEqual(outputs.map(output => output.meta.promptVersion), ['6.2.0', '4.0.0', '4.0.0', '4.2.0']);
        for (const output of outputs) { assert.equal(output.meta.preferenceVersion, 3); assert.equal(output.meta.language, language); }
    }
});

test('selected Product SEO fields define provider schema and acceptance independently', async () => {
    let required;
    const result = await features[0].generateProductContentSuggestion({ body: { title: 'নীল পোশাক', requestedSections: ['seoDescription'] },
        providerOptions: { config: { apiKey: 'mock', model: 'gpt-test', operationTimeoutMs: 10000, attemptTimeoutMs: 10000, outputTokens: 2400 },
            clientFactory: () => ({ responses: { create: async input => { required = input.text.format.schema.required;
                return { status: 'completed', output_text: JSON.stringify({ seoDescription: 'সুতির পোশাক দেখুন।' }) }; } } }) } });
    assert.deepEqual(required, ['seoDescription', 'imageAnalysis', 'confidenceNotes']);
    assert.equal(result.fallback, false);
    assert.deepEqual(result.meta.requestedSections, ['seoDescription']);
    assert.equal(result.data.seoTitle, '');
});
