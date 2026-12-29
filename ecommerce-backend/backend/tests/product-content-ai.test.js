const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const {
    generateProductContentSuggestion,
    cleanProductContentSuggestion,
    __test
} = require('../services/products/productContentAiService');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const readProject = (file) => fs.readFileSync(path.join(root, '../..', file), 'utf8');

const scriptedWriter = (...drafts) => {
    const requests = [];
    const providerOptions = {
        config: { apiKey: 'mock', model: 'mock-model', operationTimeoutMs: 8000, attemptTimeoutMs: 3000, outputTokens: 2400 },
        clientFactory: () => ({ responses: { create: async request => {
            requests.push(request);
            const draft = drafts.shift();
            if (draft instanceof Error) throw draft;
            return { status: 'completed', output_text: JSON.stringify(draft) };
        } } })
    };
    return { providerOptions, requests };
};

test('AI omits alt in the schema, metadata and copy when the cover is unavailable', async () => {
    for (const imageAlt of ['No product image provided.', 'ছবি দেওয়া হয়নি।']) {
        const { providerOptions, requests } = scriptedWriter({ imageAlt, description: 'A zippered bag.' });
        const body = { title: 'Travel bag', requestedSections: ['description', 'imageAlt'] };
        const result = await generateProductContentSuggestion({ body, providerOptions });
        assert.equal(result.data.imageAlt, '');
        assert.equal(result.meta.fieldOrigins.imageAlt, undefined);
        assert.deepEqual(result.meta.requestedSections, ['description']);
        assert.equal(requests[0].text.format.schema.properties.imageAlt, undefined);
        assert.equal(result.meta.source, 'provider');
        await assert.rejects(generateProductContentSuggestion({
            body: { ...body, requestedSections: ['imageAlt'] }, providerOptions,
            files: [{ mimetype: 'image/png', buffer: Buffer.from('unreadable') }]
        }), { code: 'AI_IMAGE_REQUIRED' });
        assert.equal(requests.length, 1);
    }
});

test('branded SEO uses the trusted published site name and keeps it out of provider input', async () => {
    const { productTitleBudget } = require('../services/products/productAiCopy');
    const shop = { shopName: 'Fallback', theme: { seo: { siteName: 'Published Store' } }, showPlatformBranding: true };
    const title = 'Model 12 Storage Container | Extra details that will not fit';
    const body = { title: 'Model 12 Storage Container', requestedSections: ['seoTitle'], shopName: 'Untrusted Name', seoTitleBudget: 70 };
    const { providerOptions, requests } = scriptedWriter({ seoTitle: title });
    const result = await generateProductContentSuggestion({ body, providerOptions, getSeoShop: async () => shop });
    const budget = 70 - 'Published Store | '.length - ' | Scaleup'.length;
    assert.equal(productTitleBudget(shop), budget);
    assert.equal(result.data.seoTitle, body.title);
    assert.ok(result.data.seoTitle.length <= budget);
    const request = requests[0];
    assert.match(request.text.format.schema.properties.seoTitle.description, new RegExp('at most ' + budget));
    assert.doesNotMatch(JSON.stringify(request), /Published Store|Untrusted Name/);
    for (const draft of [{ seoTitle: body.title }, {}]) {
        const branded = await generateProductContentSuggestion({
            body, providerOptions: scriptedWriter(draft, draft).providerOptions,
            getSeoShop: async () => ({ shopName: 'X'.repeat(60), showPlatformBranding: true })
        });
        assert.equal(branded.data.seoTitle, body.title);
        assert.match(branded.data.confidenceNotes[0], /site name or SEO title/);
    }
});

test('unrequested text cannot turn empty standalone selling points into a paid result', async () => {
    const draft = { whyBuy: [], imageAlt: 'Unrequested alt text', description: 'A description.' };
    const { requests, providerOptions } = scriptedWriter(draft, draft);
    const result = await generateProductContentSuggestion({
        body: { title: 'Bag', requestedSections: ['sellingPoints'] }, providerOptions
    });
    assert.equal(requests.length, 2);
    assert.equal(result.meta.source, 'deterministic_fallback');
    assert.deepEqual(result.data.sellingPoints, []);
});

test('AI retains all 50 active option values, long names, long codes and deliberate zeroes', () => {
    const name = 'n'.repeat(50);
    const variants = Array.from({ length: 50 }, (_, i) => ({
        attributes: [{ name, value: 'x'.repeat(78) + String(i).padStart(2, '0') }],
        priceOverride: i ? 0 : '', stock: i ? 0 : ''
    }));
    variants.push({ status: 'archived', attributes: [{ name: 'Old', value: 'Removed' }] });
    const context = __test.buildContext({ title: 'Product', variants, sellingPrice: ' ' });
    assert.equal(context.catalogOptions[0].name, name);
    assert.equal(context.catalogOptions[0].values.length, 50);
    assert.equal(context.catalogOptions[0].values[49], variants[49].attributes[0].value);
    assert.equal(context.catalogOptions.length, 1);
    assert.equal(context.sellingPrice, undefined);
    assert.equal(context.variants[0].price, undefined);
    assert.equal(context.variants[0].stock, undefined);
    assert.equal(context.variants[1].price, 0);
    assert.equal(context.variants[1].stock, 0);
    assert.equal(__test.buildFallbackSuggestion(context).specifications.length, 0);
});

test('source commentary or a rejected benefit triggers one bounded rewrite without shopper-facing editor notes', async () => {
    for (const [languageHint, bad, valid] of [
        ['en', 'Seller-supplied material information identifies cotton.', 'Made of cotton.'],
        ['bn', 'বিক্রেতার তথ্য অনুযায়ী এটি সুতি কাপড়।', 'সুতি কাপড়ে তৈরি।']
    ]) {
        const body = { title: 'Top', languageHint, requestedSections: ['description', 'sellingPoints'] };
        const corrected = { description: valid, whyBuy: [{ point: languageHint === 'bn' ? 'কাপড়' : 'Fabric', reason: valid }] };
        for (const invalid of [{ ...corrected, description: bad }, { ...corrected, whyBuy: [{ point: 'Fabric', reason: bad }] }]) {
            const { providerOptions, requests } = scriptedWriter(invalid, corrected);
            const result = await generateProductContentSuggestion({ body, providerOptions });
            assert.equal(requests.length, 2);
            assert.equal(result.meta.source, 'provider');
            assert.equal(result.data.description, valid);
            assert.equal(result.data.sellingPoints[0].reason, valid);
        }
    }
});

test('circular benefits are omitted without repairing usable English or Bangla drafts', async () => {
    for (const [languageHint, description, fillers, useful] of [
        ['en', 'This container is 20 cm tall.', [
            'Check the material against your preferred shirt fabric.',
            'Choose a 100% cotton shirt if that material suits your preferences.',
            'The package includes one jar and one lid, so you can account for both parts when choosing.'
        ], { point: 'Shelf fit', reason: 'Check that you have 20 cm of space between shelves.' }],
        ['bn', 'পাত্রটির উচ্চতা ২০ সেমি।', [
            'কাপড়ের উপাদান আপনার পছন্দের সঙ্গে মেলে কি না দেখে নিন।',
            'সুতির উপাদানের শার্ট চাইলে এই বিকল্পটি বেছে নিতে পারেন।'
        ], { point: 'তাকের মাপ', reason: 'তাকে রাখতে চাইলে ২০ সেমি জায়গা আছে কি না দেখে নিন।' }]
    ]) {
        const body = { title: 'Container', languageHint, requestedSections: ['description', 'sellingPoints'] };
        for (const keep of [true, false]) {
            const whyBuy = fillers.map(reason => ({ point: useful.point, reason }));
            if (keep) whyBuy.push(useful);
            const { requests, providerOptions } = scriptedWriter({ description, whyBuy });
            const result = await generateProductContentSuggestion({ body, providerOptions });
            assert.equal(requests.length, 1);
            assert.equal(result.data.description, description);
            assert.deepEqual(result.data.sellingPoints.map(row => row.reason), keep ? [useful.reason] : []);
        }
    }
});

test('photo claims require seller evidence for component counts and uncertainty limits confidence', async () => {
    const png = await require('sharp')({ create: { width: 16, height: 16, channels: 3, background: 'blue' } }).png().toBuffer();
    const file = { mimetype: 'image/png', buffer: png };
    for (const [languageHint, bad, valid] of [
        ['en', 'Blue tote with two dark blue handles.', 'Blue tote with a yellow circle.'],
        ['bn', 'নীল ব্যাগে দুটি গাঢ় নীল হাতল আছে।', 'নীল ব্যাগে হলুদ বৃত্তের নকশা।']
    ]) {
        const body = { title: 'Tote', languageHint, requestedSections: ['description'] };
        const analysis = { summary: bad, visibleAttributes: [bad], confidence: 'high' };
        const { requests, providerOptions } = scriptedWriter(
            { description: bad, imageAnalysis: analysis }, { description: valid, imageAnalysis: analysis });
        const result = await generateProductContentSuggestion({ body, file, providerOptions });
        assert.equal(requests.length, 2);
        assert.ok(requests[0].text.format.schema.required.includes('imageAnalysis'));
        assert.equal(result.data.description, valid);
        assert.equal(result.data.imageAnalysis.confidence, 'medium');
        assert.ok(result.data.imageAnalysis.uncertainAttributes.length);
        assert.deepEqual(result.data.imageAnalysis.visibleAttributes, []);
        const confirmed = await generateProductContentSuggestion({ body: { ...body, existingDescription: bad }, file,
            providerOptions: scriptedWriter({ description: bad }).providerOptions });
        assert.equal(confirmed.data.description, bad);
    }
});

test('budget denials retain the actionable code without a new provider attempt', async () => {
    const denied = Object.assign(new Error('Budget unavailable'), { code: 'AI_BUDGET_UNAVAILABLE' });
    for (const webSearchEnabled of [true, false]) {
        const { requests, providerOptions } = scriptedWriter(denied);
        await assert.rejects(generateProductContentSuggestion({
            body: { title: 'Test product', webSearchEnabled, requestedSections: ['seo'] }, providerOptions
        }), { code: 'AI_BUDGET_UNAVAILABLE' });
        assert.equal(requests.length, 1);
    }
});

test('product content AI route is protected and mounted before product id route', () => {
    const adminRoutes = read('routes/adminRoutes.js');
    const contentRouteIndex = adminRoutes.indexOf("'/products/ai/content-suggest'");
    const productIdRouteIndex = adminRoutes.indexOf("'/products/:id'");

    assert.ok(contentRouteIndex > -1);
    assert.ok(productIdRouteIndex > -1);
    assert.ok(contentRouteIndex < productIdRouteIndex);
    assert.match(adminRoutes, /'\/products\/ai\/content-suggest'[\s\S]*protect[\s\S]*authorize\('VendorAdmin', 'VendorStaff'\)[\s\S]*requirePermission\('products'\)[\s\S]*blockBillingSuspendedShop[\s\S]*blockVerificationSuspendedShop[\s\S]*productAiLimiter[\s\S]*productAiImageUpload[\s\S]*generateProductContent/);
    assert.match(adminRoutes, /multer\.memoryStorage\(\)/);
    assert.match(adminRoutes, /\.fields\(\[\{ name: 'image', maxCount: 1 \}, \{ name: 'images', maxCount: 3 \}\]\)/);
    assert.match(adminRoutes, /AI_IMAGE_UNSUPPORTED/);
    assert.match(adminRoutes, /AI_IMAGE_TOO_LARGE/);
});

test('product content AI missing OpenAI key is friendly and backend-only', async () => {
    await assert.rejects(generateProductContentSuggestion({ body: { title: 'Test Product' },
        providerOptions: { config: require('../config/ai').readAiConfig({}) } }), { code: 'AI_NOT_CONFIGURED' });

    const controller = read('controllers/productController.js');
    const adminAdd = readProject('ecommerce-admin/src/pages/dashboard/products/AddProduct.jsx');
    const adminEdit = readProject('ecommerce-admin/src/pages/dashboard/products/EditProduct.jsx');

    assert.match(controller, /configured:\s*false/);
    assert.match(controller, /configured:\s*false/);
    assert.doesNotMatch(adminAdd + adminEdit, /OPENAI_API_KEY/);
});

test('product content AI uses bounded provider timeouts and safe failure codes', () => {
    const { readAiConfig } = require('../config/ai');
    assert.equal(readAiConfig({}).attemptTimeoutMs, 45000);
    assert.equal(readAiConfig({ OPENAI_TIMEOUT_MS: '2000' }).attemptTimeoutMs, 2000);
    assert.throws(() => readAiConfig({ OPENAI_TIMEOUT_MS: 'Infinity' }));

    assert.equal(__test.getProviderFailureCode({ code: 'AI_PROVIDER_TIMEOUT' }), 'AI_PROVIDER_TIMEOUT');
    assert.equal(__test.getProviderFailureCode({ status: 403 }), 'AI_PROVIDER_AUTH_FAILED');
    assert.equal(__test.getProviderFailureCode({ status: 404 }), 'AI_MODEL_NOT_FOUND');
    assert.equal(__test.getProviderFailureCode({ status: 429 }), 'AI_PROVIDER_RATE_LIMITED');
    assert.equal(__test.getProviderFailureCode({ status: 503 }), 'AI_PROVIDER_UNAVAILABLE');
});

test('product content AI builds text-only and image-aware prompts without private pricing', async () => {
    const context = __test.buildContext({
        title: 'গঙ্গা যমুনা বালা',
        category: 'Bala',
        tags: JSON.stringify(['bala', 'jewellery']),
        sellingPrice: '680',
        buyingPrice: '250',
        costPrice: '250',
        variants: JSON.stringify([
            {
                attributes: [{ name: 'color', value: 'Brass Gold' }],
                stock: 4,
                pricing: { price: 680, costPrice: 250 }
            }
        ])
    });

    const textPrompt = __test.buildPrompt(context, false);
    const imagePrompt = __test.buildPrompt(context, true);

    assert.match(textPrompt, /Image available: no/);
    assert.match(imagePrompt, /Image available: yes/);
    assert.match(imagePrompt, /avoid plurals.*handles.*হাতলগুলো/);
    assert.match(imagePrompt, /If unclear, omit the feature/);
    assert.match(textPrompt, /গঙ্গা যমুনা বালা/);
    assert.doesNotMatch(JSON.stringify(context), /250/);
    assert.doesNotMatch(JSON.stringify(context), /buyingPrice|costPrice|supplier/i);

    const imageInput = await __test.buildImagePart({
        file: {
            buffer: Buffer.from('fake-image'),
            mimetype: 'image/png'
        }
    });

    assert.equal(imageInput.usedImage, false);
    assert.equal(imageInput.imageSource, 'text_only');
    assert.equal(imageInput.part, null);
    assert.equal(__test.isTrustedImageUrl('https://res.cloudinary.com/demo/image/upload/product.jpg'), true);
    assert.equal(__test.isTrustedImageUrl('http://169.254.169.254/latest/meta-data'), false);
});

test('product content AI accepts one to three ordered images and does not require three benefits', async () => {
    const sharp = require('sharp');
    const files = await Promise.all(['red', 'green', 'blue'].map(async color => ({
        mimetype: 'image/png', buffer: await sharp({ create: { width: 20, height: 20,
            channels: 3, background: color } }).png().toBuffer()
    })));
    let request;
    const result = await generateProductContentSuggestion({
        body: { title: 'Cotton shirt', category: 'Clothing', requestedSections: ['seo', 'sellingPoints', 'specifications', 'extraNotes'],
            specifications: JSON.stringify([{ title: 'Material', value: 'Cotton' }]),
            comments: JSON.stringify([{ title: 'Care', value: 'Wash in cool water' }]), notesVisibility: 'public',
            imageOrder: JSON.stringify([{ type: 'file', index: 2 }, { type: 'file', index: 0 }, { type: 'file', index: 1 }]) },
        files,
        providerOptions: { config: { apiKey: 'mock', model: 'gpt-6-luna', operationTimeoutMs: 5000,
            attemptTimeoutMs: 5000, outputTokens: 2400 },
            clientFactory: () => ({ responses: { create: async body => {
                request = body;
                return { status: 'completed', output_text: JSON.stringify({ seoTitle: '', seoDescription: '', whyBuy: [{
                    point: 'Cotton fabric', reason: 'Choose cotton if you prefer a shirt made from a natural fibre.'
                }], specifications: [], extraNotes: [] }) };
            } } }) }
    });
    assert.equal(request.input[0].content.filter(item => item.type === 'input_image').length, 3);
    assert.match(request.input[0].content[0].text, /image count: 3/);
    assert.equal(request.text.format.schema.properties.whyBuy.minItems, undefined);
    assert.equal(result.imageCount, 3);
    assert.equal(result.data.sellingPoints.length, 1);
    assert.ok(result.data.seoTitle);
    assert.deepEqual(result.data.specifications, [{ label: 'Material', value: 'Cotton' }]);
    assert.deepEqual(result.data.extraNotes, ['Wash in cool water']);
    assert.equal(result.fallback, false);
    assert.equal(result.meta.source, 'mixed');
    assert.deepEqual(result.meta.fallbackFields, ['seoTitle', 'seoDescription', 'specifications', 'extraNotes']);
    assert.equal(result.meta.fieldOrigins.sellingPoints, 'provider');
});

test('product content AI drafts a title, description and alt text from a photo without a product title', async () => {
    const png = await require('sharp')({ create: { width: 16, height: 16, channels: 3, background: 'blue' } }).png().toBuffer();
    const result = await generateProductContentSuggestion({
        body: { requestedSections: ['productTitle', 'description', 'imageAlt'] },
        files: [{ mimetype: 'image/png', buffer: png }],
        providerOptions: {
            config: { apiKey: 'mock', model: 'gpt-6-luna', operationTimeoutMs: 5000, attemptTimeoutMs: 5000, outputTokens: 2400 },
            clientFactory: () => ({ responses: { create: async request => {
                assert.ok(request.text.format.schema.properties.productTitle);
                assert.ok(request.input[0].content.some(item => item.type === 'input_image'));
                return { status: 'completed', output_text: JSON.stringify({
                    productTitle: 'Blue canvas bag',
                    description: 'A blue bag with a dark blue handle.',
                    imageAlt: 'Blue bag shown from the front'
                }) };
            } } })
        }
    });
    assert.equal(result.data.productTitle, 'Blue canvas bag');
    assert.equal(result.data.description, 'A blue bag with a dark blue handle.');
    assert.equal(result.usedImage, true);
    const { applyProductContentSuggestion } = await import('../../../ecommerce-admin/src/utils/applyProductContentSuggestion.js');
    assert.equal(applyProductContentSuggestion({ title: '' }, result.data, ['productTitle']).title, 'Blue canvas bag');
});

test('product content AI preserves mixed saved and uploaded image order within the three-image limit', () => {
    const first = { buffer: Buffer.from('first') };
    const second = { buffer: Buffer.from('second') };
    const inputs = __test.getImageInputs({
        files: [first, second],
        body: { imageUrls: JSON.stringify(['https://res.cloudinary.com/demo/image/upload/saved.jpg']),
            imageOrder: JSON.stringify([{ type: 'url', index: 0 }, { type: 'file', index: 1 },
                { type: 'file', index: 0 }, { type: 'file', index: 0 }]) }
    });
    assert.deepEqual(inputs, [
        { imageUrl: 'https://res.cloudinary.com/demo/image/upload/saved.jpg' },
        { file: second }, { file: first }
    ]);
    assert.deepEqual(__test.getImageInputs({ file: first }), [{ file: first }]);
});

test('product content AI does not invent specifications or notes when no evidence exists', () => {
    const context = __test.buildContext({ title: 'Mystery item', requestedSections: ['seo', 'specifications', 'extraNotes'] });
    const completed = __test.fillSupportedFields(__test.cleanProductContentSuggestion({
        seoTitle: '', seoDescription: '', specifications: [], extraNotes: []
    }), context);
    assert.ok(completed.seoTitle);
    assert.deepEqual(completed.specifications, []);
    assert.deepEqual(completed.extraNotes, []);
    assert.equal(__test.hasUsefulSellingPoints(completed, context), true);
});

test('seller-confirmed facts pass product parsing, validation and model casting, then enrich AI privately', () => {
    const { parseProductPayload } = require('../services/products/productMediaService');
    const { createProductSchema, updateProductSchema } = require('../validations/productValidation');
    const { sanitizePublicProduct } = require('../services/publicProductSerializer');
    const Product = require('../models/Product');
    const facts = { brand: 'Acme', model: 'A24', material: '100% cotton',
        dimensions: '30 × 20 × 5 cm', packageContents: '1 shirt and 1 belt' };
    const parsed = parseProductPayload({ sellerFacts: JSON.stringify(facts) });
    assert.deepEqual(parsed.sellerFacts, facts);
    assert.deepEqual(createProductSchema.extract('sellerFacts').validate(facts).value, facts);
    assert.deepEqual(updateProductSchema.validate({ sellerFacts: facts }).value.sellerFacts, facts);
    assert.deepEqual(new Product({ sellerFacts: facts }).sellerFacts.toObject(), facts);
    assert.ok(updateProductSchema.validate({ sellerFacts: { internalCost: '42' } }).error);
    assert.ok(updateProductSchema.validate({ sellerFacts: { material: 'x'.repeat(161) } }).error);
    const context = __test.buildContext({ title: 'Blue shirt', sellerFacts: JSON.stringify({ ...facts, internalCost: '42' }),
        requestedSections: ['seo', 'specifications'] });
    assert.deepEqual(context.sellerFacts, facts);
    assert.equal(__test.normalizeSellerFacts({ dimensions: '30*20*5 cm' }).dimensions, '30 × 20 × 5 cm');
    assert.doesNotMatch(JSON.stringify(context), /internalCost|42/);
    assert.match(__test.buildPrompt(context), /product-wide seller-confirmed brand, model, material, dimensions, and package contents/);
    const completed = __test.fillSupportedFields(__test.cleanProductContentSuggestion({
        seoTitle: '', seoDescription: '', specifications: []
    }), context);
    assert.match(completed.seoTitle, /Acme Blue shirt A24/);
    assert.ok(completed.specifications.some(row => row.label === 'Material' && row.value === '100% cotton'));
    assert.ok(completed.specifications.some(row => row.label === 'Package contents' && row.value === facts.packageContents));
    assert.equal(sanitizePublicProduct({ title: 'Blue shirt', sellerFacts: facts }).sellerFacts, undefined);
});

test('product content AI normalizes shapes and length limits', () => {
    const cleaned = cleanProductContentSuggestion({
        seoTitle: '<script>x()</script>#1 Best Product in Bangladesh With A Very Long Title That Should Be Trimmed Quickly',
        seoDescription: 'Guaranteed '.repeat(40),
        description: '<b>Nice product</b> '.repeat(80),
        whyBuy: [
            {
                point: 'Traditional design',
                reason: 'Engraved detailing gives the product a festive look for special outfits.',
                visualEvidence: 'The image shows decorative engraved patterns.',
                confidence: 'high'
            },
            {
                point: 'Traditional design',
                reason: 'Engraved detailing gives the product a festive look for special outfits.',
                visualEvidence: 'Duplicate should be removed.',
                confidence: 'high'
            },
            {
                point: 'Two finish choices',
                reason: 'Brass and nickel options let shoppers choose the finish that better matches their outfit and personal style.',
                visualEvidence: 'The variants include brass and nickel options.',
                confidence: 'high'
            },
            { point: 'Premium quality', reason: 'x'.repeat(260) },
            { point: 'Clear details', reason: 'This helps customers understand what they are buying before ordering.' }
        ],
        specifications: [
            { label: '<b>Product type</b>', value: 'Traditional hand jewellery' },
            { label: 'Material', value: 'Unknown unless seller confirms' }
        ],
        extraNotes: ['Actual color may vary slightly due to lighting.', 'x'.repeat(180)],
        imageAlt: '<img> traditional jewellery on red fabric '.repeat(10),
        confidenceNotes: ['Avoided material claims because seller did not provide material.']
    });

    assert.ok(cleaned.seoTitle.length <= 70);
    assert.ok(cleaned.seoDescription.length <= 170);
    assert.ok(cleaned.description.length <= 700);
    assert.ok(cleaned.sellingPoints.length <= 5);
    assert.equal(cleaned.sellingPoints.length, 2);
    assert.ok(cleaned.sellingPoints.every(item => item.point.length <= 50 && item.reason.length <= 220));
    assert.ok(cleaned.sellingPoints.every(item => item.visualEvidence && item.confidence));
    assert.doesNotMatch(cleaned.sellingPoints.map(item => item.point).join(' '), /Premium quality|Clear details|Image confidence|Choice options/i);
    assert.ok(cleaned.specifications.every(item => item.label.length <= 40 && item.value.length <= 100));
    assert.ok(cleaned.extraNotes.every(item => item.length <= 120));
    assert.ok(cleaned.imageAlt.length <= 130);
    assert.ok(cleaned.imageAnalysis);
    assert.doesNotMatch(JSON.stringify(cleaned), /<script|<b>|#1|Best Product in Bangladesh/i);
});

test('product content AI malformed JSON path falls back only to evidence-based content', () => {
    const controller = read('controllers/productController.js');
    const start = controller.indexOf('exports.generateProductContent');
    const end = controller.indexOf('\n};', start + 1);
    assert.ok(start >= 0 && end > start);
    const block = controller.slice(start, end);
    const fallback = __test.buildFallbackSuggestion({
        title: 'গঙ্গা যমুনা বালা',
        category: 'Bala',
        tags: ['jewellery'],
        variants: [{ attributes: [{ name: 'color', value: 'Gold' }] }]
    }, { usedImage: true, reason: 'parse' });

    assert.throws(() => __test.parseProviderJson('not json'), /JSON object/);
    assert.match(controller, /fallback:\s*Boolean\(suggestion\.fallback\)/);
    assert.match(controller, /imageSource:\s*suggestion\.imageSource/);
    assert.match(controller, /imageAnalysis:\s*suggestion\.data\?\.imageAnalysis/);
    assert.match(controller, /errorCode:\s*'AI_RESPONSE_PARSE_FAILED'/);
    assert.match(controller, /errorCode:\s*'AI_PROVIDER_FAILED'/);
    assert.doesNotMatch(block, /status\(500\)/);
    assert.ok(fallback.seoTitle);
    assert.ok(fallback.description);
    assert.ok(fallback.sellingPoints.length > 0);
    assert.ok(fallback.sellingPoints.every(point => point.point && point.reason && point.visualEvidence && point.confidence));
    assert.ok(fallback.sellingPoints.some(point => /Gold|Occasion|Outfit|Finish/i.test(`${point.point} ${point.reason}`)));
    assert.doesNotMatch(fallback.sellingPoints.map(point => `${point.point} ${point.reason}`).join(' '), /SEO friendly|product cards|shared links|improves trust|clear product content|Clear details|Image confidence|Choice options|helps customers understand|suitable for shoppers looking/i);
    assert.ok(fallback.specifications.length > 0);
    assert.deepEqual(fallback.confidenceNotes, []);
    assert.doesNotMatch(JSON.stringify(fallback), /unreadable response|safe basic suggestion/i);
});

test('product content AI wraps OpenAI provider failures as safe response codes', () => {
    const service = read('services/products/productContentAiService.js');
    const controller = read('controllers/productController.js');

    assert.match(service, /providerError\.code = 'AI_PROVIDER_FAILED'/);
    assert.match(service, /providerError\.causeCode/);
    assert.match(controller, /err\?\.code === 'AI_PROVIDER_FAILED'/);
    assert.match(controller, /Product content AI provider failure/);
    assert.match(controller, /message:\s*'AI product suggestions could not be generated right now\. Please try again later\.'/);
});

test('product content AI sends selected sections through OpenAI Responses strict JSON', async () => {
    let request, requestOptions;
    const result = await generateProductContentSuggestion({ body: { title: 'Blue shirt', requestedSections: ['description'] },
        providerOptions: { config: { apiKey: 'mock', model: 'gpt-4.1-mini', operationTimeoutMs: 1000, attemptTimeoutMs: 1000, outputTokens: 2400 },
            clientFactory: () => ({ responses: { create: async (body, extra) => {
                request = body; requestOptions = extra; return { status: 'completed', output_text: '{"description":"Blue shirt."}' };
            } } }) } });
    assert.equal(request.text.format.type, 'json_schema');
    assert.equal(request.text.format.strict, true);
    assert.ok(request.text.format.schema.properties.description);
    assert.equal(request.text.format.schema.properties.seoTitle, undefined);
    assert.equal(request.input[0].role, 'user');
    assert.ok(requestOptions.signal instanceof AbortSignal);
    assert.equal(requestOptions.maxRetries, 0);
    assert.equal(result.meta.provider, 'openai');
    assert.equal(result.fallback, false);
});

test('selective Product Apply maps public content without changing commerce or unselected fields', async () => {
    const { applyProductContentSuggestion } = await import('../../../ecommerce-admin/src/utils/applyProductContentSuggestion.js');
    const before = { title: 'Merchant title', pricing: { sellingPrice: 50 }, stock: 3, status: 'Draft', description: 'Original', seo: { title: 'Saved SEO' } };
    const suggestion = { description: 'Suggested', seoTitle: 'Other', pricing: { sellingPrice: 0 }, stock: 999, status: 'Published', specifications: [{ label: 'Material', value: 'Cotton' }] };
    const next = applyProductContentSuggestion(before, suggestion, ['description', 'specifications']);
    assert.equal(next.description, 'Suggested');
    assert.deepEqual(next.specifications, [{ title: 'Material', value: 'Cotton' }]);
    assert.deepEqual(next.pricing, before.pricing); assert.equal(next.stock, 3); assert.equal(next.status, 'Draft');
    assert.equal(next.title, 'Merchant title'); assert.equal(next.seo.title, 'Saved SEO'); assert.equal(before.description, 'Original');
});

test('selling point point-reason format remains compatible with legacy rows', async () => {
    const model = read('models/Product.js');
    const validation = read('validations/productValidation.js');
    const serializer = read('services/publicProductSerializer.js');
    const ui = await require('./helpers/aiPresentationHarness').loadAiPresentation();
    const html = ui.render(ui.ProductFeatures, { features: [{ point: 'Current point', reason: 'Current reason' }, { title: 'Legacy title', value: 'Legacy value' }, 'Text row'] });
    const adminRows = readProject('ecommerce-admin/src/utils/productContentRows.js');

    assert.match(model, /point:\s*\{\s*type:\s*String/);
    assert.match(model, /reason:\s*\{\s*type:\s*String/);
    assert.match(model, /normalizeContentRows\(this\.features,\s*\{\s*sellingPoints:\s*true\s*\}\)/);
    assert.match(validation, /point:\s*Joi\.string/);
    assert.match(validation, /reason:\s*Joi\.string/);
    assert.match(serializer, /sanitizePublicSellingPoints/);
    assert.match(serializer, /point:\s*'Product benefit'/);
    for (const text of ['Current point', 'Current reason', 'Legacy title', 'Legacy value', 'Text row']) assert.ok(html.includes(text));
    assert.match(adminRows, /normalizeSellingPointRows/);
    assert.match(adminRows, /MAX_SELLING_POINTS\s*=\s*6/);
});

test('product copy sees merchant options beyond its sample without exposing inactive options or private fields', () => {
    const rows = ['Red', 'Black', 'Green'].flatMap(color => ['256', '512', '1TB'].flatMap(storage =>
        ['US', 'JP', 'CH', 'IND'].map(region => ({
            attributes: [{ name: 'color', value: color }, { name: 'storage', value: storage }, { name: 'variant', value: region }],
            stock: 2, pricing: { costPrice: 912345 }
        }))));
    rows.push({ status: 'draft', attributes: [{ name: 'color', value: 'Prototype' }] });
    const context = __test.buildContext({ title: 'Phone', variants: JSON.stringify(rows) });
    assert.equal(context.variants.length, 8);
    assert.deepEqual(context.catalogOptions.find(g => g.name === 'color').values, ['Red', 'Black', 'Green']);
    assert.deepEqual(context.catalogOptions.find(g => g.name === 'storage').values, ['256', '512', '1TB']);
    assert.doesNotMatch(__test.buildPrompt(context), /Prototype|912345/);
    assert.equal(__test.buildContext({ variants: [{ attributes: [{ name: 'default', value: 'default' }] }] }).catalogOptions.length, 0);
});

test('research drafts receive only exact-model facts carrying provider citations and expose their source to the seller', async () => {
    const inputs = [];
    const lines = ['Acme X10 | Supports two inputs. [1]', 'Acme X10 Pro | Has four inputs. [2]', 'Acme X10 | Uncited rumor.'];
    const text = lines.join('\n');
    const result = await generateProductContentSuggestion({
        body: { title: 'Acme X10', webSearchEnabled: true, sellerFacts: { brand: 'Acme', model: 'X10' }, requestedSections: ['description'] },
        providerOptions: { config: { apiKey: 'mock', model: 'gpt-4.1-mini', operationTimeoutMs: 3000, attemptTimeoutMs: 2000, outputTokens: 2000 },
            clientFactory: () => ({ responses: { create: async body => {
                inputs.push(body);
                if (body.tools) return { status: 'completed', output: [
                    { type: 'web_search_call', status: 'completed' },
                    { type: 'message', content: [{ type: 'output_text', text, annotations: ['[1]', '[2]'].map(marker => ({
                        type: 'url_citation', start_index: text.indexOf(marker), end_index: text.indexOf(marker) + 3,
                        title: 'Manufacturer manual', url: 'https://example.com/manual'
                    })) }] }
                ] };
                return { status: 'completed', output_text: JSON.stringify({ description: 'Acme X10 supports two inputs.' }) };
            } } }) }
    });
    assert.deepEqual(inputs[0].tools.map(tool => tool.type), ['web_search']);
    assert.equal(inputs[0].tool_choice, 'required');
    assert.match(inputs[1].input[0].content[0].text, /Supports two inputs/);
    assert.doesNotMatch(inputs[1].input[0].content[0].text, /Has four inputs|Uncited rumor/);
    assert.equal(result.data.researchStatus, 'cited');
    assert.deepEqual(result.data.webFacts, [{ model: 'Acme X10', fact: 'Supports two inputs.', url: 'https://example.com/manual', title: 'Manufacturer manual' }]);
});

test('research keeps exact model suffixes and excludes ambiguous matches from the writing prompt', async () => {
    for (const [title, sellerFacts, source, expected] of [
        ['Acme X10+', { brand: 'Acme', model: 'X10+' }, 'Acme X10', false],
        ['Acme X10', { brand: 'Acme', model: 'X10' }, 'Acme X10+', false],
        ['Acme X10+', { brand: 'Acme', model: 'X10+' }, 'ACME X10+', true],
        ['Acme X_10', { brand: 'Acme', model: 'X_10' }, 'Acme X10', false],
        ['Acme X#10', { brand: 'Acme', model: 'X#10' }, 'Acme X10', false],
        ['Acme X#10', { brand: 'Acme', model: 'X#10' }, 'Acme X#10', true],
        ['Acme X_10', {}, 'Acme X10', false],
        ['Acme X_10', {}, 'Acme X_10', true],
        ['Acme X10+', {}, 'Acme X10', false],
        ['Acme X10+', {}, 'Acme X10+', true],
        ['Blue shirt', {}, 'Blue shirt', false],
        ['Blue shirt', {}, 'Unrelated model', false]
    ]) {
        const text = source + ' | Four inputs. [1]';
        let prompt;
        const result = await generateProductContentSuggestion({
            body: { title, sellerFacts, webSearchEnabled: true, requestedSections: ['description'] },
            providerOptions: {
                config: { apiKey: 'mock', model: 'mock-model', operationTimeoutMs: 5000, attemptTimeoutMs: 2000, outputTokens: 2000 },
                clientFactory: () => ({ responses: { create: async request => {
                    if (request.tools) return { status: 'completed', output: [
                        { type: 'web_search_call', status: 'completed' },
                        { type: 'message', content: [{ type: 'output_text', text, annotations: [
                            { type: 'url_citation', start_index: text.indexOf('[1]'), end_index: text.length, url: 'https://example.com/manual' }
                        ] }] }
                    ] };
                    prompt = request.input[0].content[0].text;
                    return { status: 'completed', output_text: '{"description":"Read product details."}' };
                } } })
            }
        });
        assert.equal(prompt.includes('Four inputs.'), expected, title + ' vs ' + source);
        assert.equal(result.data.researchStatus, expected ? 'cited' : 'no_match');
        assert.equal(result.data.webFacts.length, expected ? 1 : 0);
    }
});

test('web search switch controls tool use for multipart and JSON without skipping the draft', async () => {
    // Missing values grant no permission for an additional paid search.
    for (const [setting, expected] of [['false', false], [false, false], ['true', true], [true, true], [undefined, false], ['yes', false], [1, false]]) {
        const requests = [];
        const result = await generateProductContentSuggestion({
            body: { title: 'Cotton shirt', requestedSections: ['description'], webSearchEnabled: setting },
            providerOptions: { config: { apiKey: 'mock', model: 'gpt-4.1-mini', operationTimeoutMs: 3000, attemptTimeoutMs: 2000, outputTokens: 1000 },
                clientFactory: () => ({ responses: { create: async request => {
                    requests.push(request);
                    return { status: 'completed', output_text: request.tools ? 'NO_MATCH' : '{"description":"Cotton shirt."}' };
                } } }) }
        });
        assert.equal(requests.length, expected ? 2 : 1);
        assert.equal(requests.some(r => r.tools?.some(t => t.type === 'web_search')), expected);
        assert.equal(result.data.description, 'Cotton shirt.');
        assert.equal(result.data.researchStatus, expected ? 'no_match' : 'skipped');
    }
});
