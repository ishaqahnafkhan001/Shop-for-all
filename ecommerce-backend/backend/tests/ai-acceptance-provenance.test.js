const test = require('node:test');
const assert = require('node:assert/strict');
const product = require('../services/products/productContentAiService');
const collection = require('../services/collections/collectionAiService');
const seo = require('../services/storeSeoAiService');
const growth = require('../services/adInsightAIService');
const theme = require('@scaleup/storefront-theme');
const options = (output, timeout = 10000) => ({ config: { apiKey: 'mock', model: 'mock-model', operationTimeoutMs: timeout, attemptTimeoutMs: timeout, outputTokens: 2400 },
    clientFactory: () => ({ responses: { create: async () => ({ status: 'completed', output_text: JSON.stringify(output) }) } }) });
const coverPhoto = async () => ({ mimetype: 'image/png', buffer: await require('sharp')({
    create: { width: 12, height: 12, channels: 3, background: 'blue' }
}).png().toBuffer() });

test('explicit product prose in the wrong script or containing unsupported claims is not accepted as provider copy', async () => {
    for (const [language, description] of [['bn', 'Blue cotton dress.'], ['en', 'নীল পোশাক।'],
        ['banglish', 'নিজের সাজ বেছে নিন।'], ['mixed', 'A simple outfit.'],
        ['bn', 'আজই কিনুন। ফ্রি ডেলিভারি পাবেন।'], ['en', 'Save 25% today with free shipping.']]) {
        const result = await product.generateProductContentSuggestion({
            body: { title: 'Blue Dress', requestedSections: ['description'] },
            operation: { preferences: { language, tone: 'friendly' } }, providerOptions: options({ description })
        });
        assert.equal(result.meta.source, 'deterministic_fallback', description);
        assert.equal(result.meta.tone, 'friendly');
        assert.equal(result.meta.attemptCount, 2);
        assert.doesNotMatch(result.data.description, /ফ্রি|shipping|25%/);
        if (['bn', 'mixed'].includes(language)) assert.match(result.data.description, /[অ-হ]/);
    }
});

test('an exact product name and borrowed words do not disqualify Bangla copy', async () => {
    const output = { description: 'Petal Premium দেখুন। নিজের style বেছে নিন।' };
    const result = await product.generateProductContentSuggestion({ body: { title: 'Petal Premium', requestedSections: ['description'] },
        operation: { preferences: { language: 'bn' } }, providerOptions: options(output) });
    assert.equal(result.meta.source, 'provider');
    assert.equal(result.data.description, output.description);
});

test('Generate all checks each requested SEO field independently of the main description', async () => {
    const file = await coverPhoto();
    const body = { title: 'Acme X10+', sellerFacts: { brand: 'Acme', model: 'X10+' } };
    const bn = {
        description: 'Acme X10+ ফোনের বিবরণ দেখুন।',
        seoTitle: 'Acme X10+ 128 GB', seoDescription: 'ফোনের তথ্য দেখুন।',
        imageAlt: 'Acme X10+ ফোনের সামনের অংশ', whyBuy: [], specifications: [{ label: 'মডেল', value: 'X10+' }], extraNotes: []
    };
    const en = {
        ...bn, description: 'See the Acme X10+ phone.', seoTitle: 'Acme X10+ phone',
        seoDescription: 'Read the phone details.', imageAlt: 'Front of the Acme X10+ phone',
        specifications: [{ label: 'Model', value: 'X10+' }]
    };
    for (const [language, valid, invalid] of [['bn', bn, en], ['en', en, { ...bn, seoTitle: 'Acme X10+ ফোন' }]]) {
        const operation = { preferences: { language } };
        const accepted = await product.generateProductContentSuggestion({ body, file, operation, providerOptions: options(valid) });
        assert.equal(accepted.meta.source, 'provider');
        for (const field of ['seoTitle', 'seoDescription', 'imageAlt']) {
            const result = await product.generateProductContentSuggestion({
                body, file, operation, providerOptions: options({ ...valid, [field]: invalid[field] })
            });
            assert.equal(result.meta.source, 'deterministic_fallback', language + ' ' + field);
            assert.equal(result.meta.attemptCount, 2);
            assert.notEqual(result.data[field], invalid[field]);
        }
    }
});

test('Bangla templates localize SEO, alt text and labels even with English seller facts', async () => {
    const body = { title: 'Acme X_10', category: 'Phones', languageHint: 'bn',
        sellerFacts: { model: 'X_10', material: 'Aluminium', dimensions: '18 cm' } };
    const fallback = await product.generateProductContentSuggestion({ body, file: await coverPhoto(), providerOptions: options({}) });
    assert.equal(fallback.meta.source, 'deterministic_fallback');
    assert.match(fallback.data.seoTitle, /Acme X_10.*পণ্যের বিবরণ/);
    assert.match(fallback.data.seoDescription, /উপাদান: Aluminium/);
    assert.match(fallback.data.imageAlt, /Acme X_10 পণ্যের ছবি/);
    assert.ok(fallback.data.specifications.some(row => row.label === 'মডেল' && row.value === 'X_10'));
    const result = await product.generateProductContentSuggestion({
        body: { ...body, title: 'A'.repeat(90), requestedSections: ['seo'] },
        providerOptions: options({ seoTitle: '', seoDescription: 'ফোনের তথ্য দেখুন।' })
    });
    assert.equal(result.meta.source, 'mixed');
    assert.match(result.data.seoTitle, /পণ্যের বিবরণ$/);
    assert.ok(result.data.seoTitle.length <= 70);
});

test('template SEO carries separate origins and does not make a short description unsavable', async () => {
    const body = { title: 'Cup', requestedSections: ['seo'] };
    const result = await product.generateProductContentSuggestion({
        body, providerOptions: options({ seoTitle: 'Ceramic cup', seoDescription: '' })
    });
    assert.equal(result.meta.source, 'mixed');
    assert.deepEqual(result.meta.fieldOrigins, { seoTitle: 'provider', seoDescription: 'deterministic_fallback' });
    assert.deepEqual(result.meta.fallbackFields, ['seoDescription']);
    assert.equal(result.meta.attemptCount, 1);
    const short = await product.generateProductContentSuggestion({
        body: { ...body, requestedSections: ['description'] }, providerOptions: options({ description: 'Cup.' })
    });
    assert.equal(short.meta.source, 'deterministic_fallback');
    assert.equal(short.meta.attemptCount, 2);
    assert.ok(short.data.description.includes('Cup'));
    assert.ok(short.data.description.length >= 10);
    assert.deepEqual(short.meta.fallbackFields, ['description']);
});

test('fallback never replaces existing specifications and notes with a shorter sample', async () => {
    const rows = n => Array.from({ length: n }, (_, i) => ({ title: 'Detail ' + i, value: 'Value ' + i }));
    const body = { title: 'Cup', requestedSections: ['description', 'specifications', 'extraNotes'],
        specifications: JSON.stringify(rows(10)), comments: JSON.stringify(rows(7)), notesVisibility: 'public' };
    for (const output of [{}, { description: 'This is a cup.', specifications: [], extraNotes: [] }]) {
        const result = await product.generateProductContentSuggestion({ body, providerOptions: options(output) });
        assert.deepEqual(result.data.specifications, []);
        assert.deepEqual(result.data.extraNotes, []);
    }
    const existing = { title: 'Material', value: 'x'.repeat(200) };
    const long = await product.generateProductContentSuggestion({
        body: { ...body, specifications: [existing], comments: [existing] }, providerOptions: options({})
    });
    assert.deepEqual(long.data.specifications, []);
    assert.deepEqual(long.data.extraNotes, []);
    const context = product.__test.buildContext({ features: [
        { point: 'Care', reason: 'Hand wash only', title: 'Care', value: 'Machine wash' },
        { point: 'Size', reason: '', title: 'Size', value: 'Large' }
    ] });
    assert.deepEqual(context.features, [{ title: 'Care', value: 'Hand wash only' }, { title: 'Size', value: '' }]);
});

test('secondary text cannot mask a wrong-script caption or product description', async () => {
    const operation = { preferences: { language: 'bn' } };
    const description = 'Browse this collection.';
    const result = await product.generateProductContentSuggestion({
        body: { title: 'Bangle', requestedSections: ['description', 'seo'] }, operation,
        providerOptions: options({ description, seoDescription: 'নকশাটি দেখুন।', seoTitle: 'চুড়ি' })
    });
    assert.equal(result.meta.source, 'deterministic_fallback');
    const ad = await growth.generateAdInsight({ product: { title: 'Bangle' }, operation,
        providerOptions: options({ primaryText: description, headline: 'চুড়ি', description: 'নকশাটি দেখুন।', callToAction: 'Shop Now' }) });
    assert.equal(ad.meta.source, 'deterministic_fallback');
});

test('ad regeneration rejects wrong-script copy and claim-only text, keeps valid wording within editor limits', async () => {
    const generate = (language, output) => growth.generateAdInsight({ product: { title: 'Premium Gold Plated Bangle' },
        operation: { preferences: { language } }, requestedFields: Object.keys(output), providerOptions: options(output) });
    for (const [language, primaryText] of [['bn', 'Try the look.'], ['mixed', 'শুধু বাংলা।'], ['en', 'Save 30% today.'], ['bn', '৫০% অফ।']]) {
        const result = await generate(language, { primaryText });
        assert.equal(result.meta.source, 'deterministic_fallback', primaryText);
        assert.doesNotMatch(result.primaryText, /%/);
    }
    const title = await generate('en', { headline: 'Limited stock' });
    assert.ok(title.headline.trim());
    const result = await generate('en', { headline: 'Look '.repeat(50), description: 'Style '.repeat(100) });
    assert.ok(result.headline.length <= 160 && result.description.length <= 500);
    const localized = await generate('bn', { callToAction: 'Learn More' });
    assert.equal(localized.meta.source, 'provider');
});

test('empty Product output is never chargeable; every requested section is checked', async () => {
    const file = await coverPhoto();
    for (const section of ['description', 'seo', 'sellingPoints', 'specifications', 'extraNotes', 'imageAlt']) {
        const result = await product.generateProductContentSuggestion({ body: { title: 'Blue shirt', category: 'clothing', requestedSections: [section] }, file, providerOptions: options({}) });
        assert.equal(result.meta.source, 'deterministic_fallback', section);
    }
    assert.throws(() => product.__test.parseAndCleanProviderText('{"description":{}}'), { code: 'AI_RESPONSE_PARSE_FAILED' });
    assert.equal(product.__test.hasUsefulSellingPoints({ description: 'নীল শাড়ি।' }, { requestedSections: ['description'] }), true);
    assert.equal(product.__test.hasUsefulSellingPoints({ description: 'নীল শাড়ি।' }, { requestedSections: ['description', 'seo'] }), false);
});

test('concise Bangla is accepted and quality repair shares the remaining deadline', async () => {
    const result = await product.generateProductContentSuggestion({ body: { title: 'শাড়ি', requestedSections: ['description'], webSearchEnabled: false }, providerOptions: options({ description: 'নীল শাড়ি।' }) });
    assert.equal(result.meta.source, 'provider'); assert.equal(result.meta.attemptCount, 1);
    const fallback = await product.generateProductContentSuggestion({ body: { title: 'Shirt', category: 'clothing', requestedSections: ['description'], webSearchEnabled: false }, providerOptions: options({}, 1000) });
    assert.equal(fallback.meta.source, 'deterministic_fallback'); assert.equal(fallback.meta.attemptCount, 1);
    const cleaned = product.cleanProductContentSuggestion({ whyBuy: [{ point: 'নীল রং', reason: 'নীল পোশাকের সঙ্গে মানায়।' }] });
    assert.equal(cleaned.sellingPoints.length, 1);
});

test('partial Collection and three blank SEO alternatives are deterministic fallback', async () => {
    for (const raw of [{}, { name: 'Summer' }, null, [], { description: 123 }]) {
        const result = await collection.generateCollectionSuggestion({ title: 'Summer' }, { providerOptions: options(raw) });
        assert.equal(result.meta.source, 'deterministic_fallback');
    }
    for (const raw of [{ alternatives: [{}, {}, {}] }, null, { alternatives: [null, null, null] }]) {
        const result = await seo.generateStoreSeoSuggestion({ shop: { shopName: 'ঢাকা দোকান' }, providerOptions: options(raw) });
        assert.equal(result.meta.source, 'deterministic_fallback'); assert.equal(result.alternatives.length, 3);
    }
});

test('Growth missing copy falls back; synthesized advice is mixed and CTA is validated', async () => {
    const input = { product: { title: 'Blue shirt', category: 'clothing' }, shop: {}, metrics: {} };
    const fallback = await growth.generateAdInsight({ ...input, providerOptions: options({}) });
    assert.equal(fallback.meta.source, 'deterministic_fallback');
    const raw = { primaryText: 'Explore Blue shirt.', headline: 'Blue shirt', description: 'See the shirt details.', callToAction: 'Shop Now' };
    const result = await growth.generateAdInsight({ ...input, providerOptions: options(raw) });
    assert.equal(result.meta.source, 'mixed'); assert.equal(result.meta.fieldOrigins.primaryText, 'provider');
    assert.equal(growth.__test.acceptAdCopy({ ...raw, callToAction: 'Pay instantly' }), false);
});

test('SEO Apply-normalize-revision-publish-resolver keeps precise origin and selective manual edits', () => {
    for (const source of ['provider', 'deterministic_fallback', 'mixed']) {
        const option = { id: 'one', title: 'ঢাকা দোকান', description: 'দোকানের পণ্য দেখুন।' };
        const result = { alternatives: [option], meta: { source, operationId: 'operation-123', promptVersion: '2.0.0' } };
        let saved = theme.applySeoSuggestion({}, result, option);
        // Same normalizer used at domain draft/publish boundaries; serialization models stored Mixed revisions.
        saved = JSON.parse(JSON.stringify(theme.sanitizeThemePayload({ seo: saved }))).seo;
        const resolved = theme.resolveHomepageSeo({ seo: saved, shopIdentity: { shopName: 'ঢাকা দোকান' } });
        assert.equal(resolved.origin.title, source); assert.equal(resolved.origin.description, source);
        saved = theme.editSeoField(saved, 'title', 'Merchant title');
        saved = theme.sanitizeThemePayload({ seo: saved }).seo;
        const edited = theme.resolveHomepageSeo({ seo: saved });
        assert.equal(edited.origin.title, 'manual'); assert.equal(edited.origin.description, source);
    }
});

test('historical SEO matches remain unknown and direct field edits cannot retain provider attribution', () => {
    const option = { id: 'old', title: 'Old title', description: 'Old text' };
    const old = { ...option, aiSuggestion: { alternatives: [option], acceptedFields: ['title'], acceptedOptionId: 'old', acceptedAt: '2026-01-01' } };
    assert.equal(theme.resolveHomepageSeo({ seo: old }).origin.title, 'unknown_legacy');
    const applied = theme.applySeoSuggestion({}, { alternatives: [option], meta: { source: 'provider' } }, option);
    const edited = theme.sanitizeThemePayload({ seo: { ...applied, title: 'Different title' } }).seo;
    assert.equal(theme.resolveHomepageSeo({ seo: edited }).origin.title, 'manual');
});
