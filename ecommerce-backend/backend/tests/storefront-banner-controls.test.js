'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const Module = require('node:module');
const { pathToFileURL } = require('node:url');
const { normalizeTheme } = require('@scaleup/storefront-theme');
const { PREBUILT_THEMES, resolvePrebuiltTheme } = require('@scaleup/storefront-theme/prebuilt');

let render;
test.before(async () => {
    const root = path.resolve(__dirname, '../../..');
    const filename = path.join(root, 'ecommerce-admin/banner-controls-test.cjs');
    const adminRequire = Module.createRequire(filename);
    const { rolldown } = await import(pathToFileURL(adminRequire.resolve('rolldown')).href);
    const renderer = file => JSON.stringify(path.join(root, 'packages/storefront-renderer/reference', file));
    const editor = path.join(root, 'ecommerce-admin/src/pages/dashboard/StoreBuilder/editors/HeroEditor.jsx');
    const bundle = await rolldown({
        input: 'banner-controls',
        platform: 'node',
        external: ['react', 'react/jsx-runtime', 'lucide-react'],
        resolve: { alias: { '@scaleup/storefront-theme': path.join(root, 'packages/storefront-theme/index.mjs') } },
        plugins: [{
            name: 'banner-controls',
            resolveId: id => id === 'banner-controls' ? '\0banner-controls' : null,
            load: id => id === '\0banner-controls'
                ? `export { HeroEditor } from ${JSON.stringify(editor)};
                   export { StorefrontHero } from ${renderer('StorefrontHero.jsx')};
                   export { BannerVariantSection } from ${renderer('StorefrontSectionVariants.jsx')};` : null
        }]
    });
    try {
        const { output } = await bundle.generate({ format: 'cjs' });
        const compiled = new Module(filename, module);
        compiled.paths = Module._nodeModulePaths(path.dirname(filename));
        compiled._compile(output[0].code, filename);
        const { createElement } = adminRequire('react');
        const { renderToStaticMarkup } = adminRequire('react-dom/server');
        render = (name, props) => renderToStaticMarkup(createElement(compiled.exports[name], props));
    } finally {
        await bundle.close();
    }
});

test('each preset preserves repeated offers and the visibility of every existing block on each device', () => {
    const currentTheme = normalizeTheme({ homepageSections: [
        { id: 'expired', type: 'PromoBlock', isEnabled: false, settings: { text: 'Expired offer' } },
        { id: 'current', type: 'PromoBlock', isEnabled: true, settings: { text: 'Current offer' }, mobileSettings: { isVisible: false } },
        { id: 'mobile', type: 'PromoBlock', isEnabled: true, settings: { text: 'Mobile offer' }, desktopSettings: { isVisible: false } },
        { id: 'old-banner', type: 'Banner', isEnabled: false, settings: { title: 'Retired banner' } }
    ] });
    for (const { id: presetId } of PREBUILT_THEMES) {
        const { homepageSections } = resolvePrebuiltTheme({ currentTheme, presetId });
        for (const before of currentTheme.homepageSections) {
            const after = homepageSections.filter(item => item.id === before.id);
            assert.equal(after.length, 1, presetId);
            const flags = section => [section.isEnabled, section.desktopSettings.isVisible, section.mobileSettings.isVisible];
            assert.deepEqual(flags(after[0]), flags(before), presetId + '/' + before.id);
        }
    }
});

test('a preset cannot push the last existing block past the section limit', () => {
    const currentTheme = normalizeTheme({ homepageSections: Array.from({ length: 30 }, (_, i) => ({
        id: 'offer-' + i, type: 'PromoBlock', title: 'Offer ' + i
    })) });
    const { homepageSections } = resolvePrebuiltTheme({ currentTheme, presetId: 'modern-general' });
    assert.deepEqual(homepageSections.map(s => s.id), currentTheme.homepageSections.map(s => s.id));
});

const slide = { desktopImage: '/hero.webp', title: 'Collection', primaryCtaText: 'Browse', primaryCtaLink: '/products' };
const renderHero = (options, enabled = true) => render('StorefrontHero', {
    theme: normalizeTheme({ hero: { bannerSlides: [slide], ...options }, allProducts: { isEnabled: enabled } })
});

test('the editor explains and disables image-only settings until an image is present', () => {
    const editor = desktopImage => render('HeroEditor', {
        theme: normalizeTheme({ hero: { bannerSlides: [{ ...slide, desktopImage }] } })
    });
    const empty = editor('');
    assert.match(empty, /Hero height<\/span><select[^>]* disabled=/);
    assert.match(empty, /Image overlay<\/span><input[^>]* disabled=/);
    assert.match(empty, /Add a slide image/);
    assert.doesNotMatch(empty, /Advanced image positioning/);
    const filled = editor('/slide.webp');
    assert.doesNotMatch(filled, /Hero height<\/span><select[^>]* disabled=|Image overlay<\/span><input[^>]* disabled=/);
    assert.match(filled, /gradient for readability/);
    assert.match(filled, /Advanced image positioning/);
});

test('all image hero layouts respond to height and overlay independently, including a true zero', () => {
    for (const variant of ['split', 'minimal', 'editorial', 'centered', 'fullBleed']) {
        const compact = renderHero({ variant, height: 'Compact', overlayOpacity: 0 });
        const tall = renderHero({ variant, height: 'Tall', overlayOpacity: 0 });
        const shaded = renderHero({ variant, height: 'Tall', overlayOpacity: 80 });
        assert.match(compact, /min-h-\[318px\]/, variant);
        assert.match(tall, /min-h-\[370px\]/, variant);
        assert.doesNotMatch(tall, /--sf-hero-overlay|(?:linear|radial)-gradient/, variant);
        assert.match(shaded, /--sf-hero-overlay/, variant);
    }
});

test('hero keeps different actions on otherwise identical slides and hides only unavailable catalog actions', () => {
    const bannerSlides = [slide, { ...slide, primaryCtaLink: '/sale' }, { ...slide, secondaryCtaText: 'Help', secondaryCtaLink: '/contact' }];
    const html = renderHero({ bannerSlides });
    assert.match(html, /Show banner slide 3/);
    assert.match(html, /href="\/#products"/);
    const hidden = renderHero({ bannerSlides: [bannerSlides[2]] }, false);
    assert.doesNotMatch(hidden, /Browse|#products/);
    assert.match(hidden, /href="\/contact"/);
});

const renderBanner = (desktopImages, mobileImages, previewDevice, options) => render('BannerVariantSection', {
    section: {
        settings: { desktopImages, mobileImages, focalPoint: { x: 70, y: 40 }, buttonText: 'Browse' },
        mobileSettings: { focalPoint: { x: 15, y: 90 } }
    },
    colors: {}, sectionLayout: {}, responsiveClass: '', previewDevice, ...options
});

test('banner arrows and positions follow the active image set even with shared images', () => {
    const one = ['/shared.webp'];
    const many = [...one, '/two.webp', '/three.webp'];
    const mobile = renderBanner(one, many, 'mobile', { activeImage: 2 });
    assert.match(mobile, /Next banner image/);
    assert.match(mobile, /src="\/three.webp"/);
    assert.match(mobile, /object-position:15% 90%/);
    assert.match(renderBanner(one, one, 'smallMobile'), /object-position:15% 90%/);
    assert.match(renderBanner(one, many, 'desktop'), /object-position:70% 40%/);
    assert.doesNotMatch(renderBanner(one, many, 'desktop'), /Next banner image/);
    assert.doesNotMatch(renderBanner(many, one, 'mobile'), /Next banner image/);
    assert.match(renderBanner(many, one, 'desktop'), /Next banner image/);
    const live = renderBanner(one, many);
    assert.match(live, /Next banner image/);
    assert.match(live, /href="\/#products"/);
    assert.doesNotMatch(live, /<a [^>]*>.*<button.*<\/a>/);
    assert.doesNotMatch(renderBanner(one, many, null, { catalogEnabled: false }), /<a |Browse|#products/);
});
