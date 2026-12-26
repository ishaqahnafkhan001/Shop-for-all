import test from 'node:test';
import assert from 'node:assert/strict';
import { getSectionDisplayTitles, normalizeTheme, resolveEffectiveTheme } from '@scaleup/storefront-theme';
import { resolveAllProductsLayout } from '@scaleup/storefront-renderer/design-tokens';
import { applyDesign, designTargets, templateFor } from '../src/pages/dashboard/StoreBuilder/assistant/designProposal.js';
import { loadBuilderTheme } from '../src/pages/dashboard/StoreBuilder/storeBuilderThemeUtils.js';
import { canRetryAiResponse, createAiOperationState } from '../src/utils/aiOperationState.js';

const planAccess = { storeBuilderAccess: 'full' };
const branding = { heroTitle: 'Winter collection', heroSubtitle: 'Our winter styles',
    heroImageUrl: 'https://cdn.example.com/shop.jpg', heroCta: { label: 'Read policies', url: '/policies' } };

test('only selected banner fields change while inherited branding remains intact', () => {
    const theme = loadBuilderTheme({});
    const [target] = designTargets(theme, null, planAccess, branding);
    assert.equal(target.headline, branding.heroTitle);
    assert.equal(target.button, branding.heroCta.label);
    assert.equal(target.destination, '/policies');
    assert.equal(target.suggestButton, false);
    const edited = applyDesign({ theme, planAccess, branding, target,
        selected: { headline: true }, suggestion: templateFor('browse', 'Local shop', []) });
    const live = resolveEffectiveTheme(edited, { planAccess, branding });
    const [slide] = live.hero.bannerSlides;
    assert.equal(slide.title, 'Browse Local shop');
    assert.equal(slide.subtitle, branding.heroSubtitle);
    assert.equal(slide.desktopImage, branding.heroImageUrl);
    assert.equal(slide.primaryCtaText, branding.heroCta.label);
    assert.equal(slide.primaryCtaLink, branding.heroCta.url);
    assert.deepEqual(theme, loadBuilderTheme({}));
    const [current] = designTargets(edited, null, planAccess, branding);
    assert.equal(current.headline, slide.title);
});

test('assistant presets synchronize the rendered catalog grid without materializing other branding', () => {
    for (const [goal, columns, spacing] of [['story', 2, 'Spacious'], ['browse', 4, 'Compact'], ['discover', 3, 'Comfortable']]) {
        const theme = loadBuilderTheme({ allProducts: { mobileColumns: 1, desktopColumns: 5 } });
        const [target] = designTargets(theme, null, planAccess, branding);
        const next = applyDesign({ theme, planAccess, branding, target,
            selected: { layout: true }, suggestion: templateFor(goal, 'Store', []) });
        const saved = normalizeTheme(next);
        const grid = resolveAllProductsLayout(saved.allProducts, saved.layout, saved.productGridStyle);
        assert.equal(grid.desktop, columns);
        assert.equal(grid.mobile, 1);
        assert.equal(grid.spacing, spacing);
        assert.deepEqual(next.hero, theme.hero);
        assert.equal(theme.allProducts.desktopColumns, 5);
    }
});

test('a delayed suggestion follows the original slide and rejects removed or disabled targets', () => {
    const theme = loadBuilderTheme({ hero: { bannerSlides: [
        { id: 'spring', title: 'Spring' }, { id: 'winter', title: 'Winter' }
    ] } });
    const [spring, winter] = theme.hero.bannerSlides;
    const [target] = designTargets(theme, null, planAccess);
    const proposal = { planAccess, target, suggestion: { targetId: target.id, headline: 'Spring arrivals', layout: 'catalog' },
        selected: { headline: true, layout: true } };
    const withSlides = (...bannerSlides) => ({ ...theme, hero: { ...theme.hero, bannerSlides } });
    const moved = withSlides(winter, spring);
    const reordered = designTargets(moved, null, planAccess);
    assert.equal(reordered[1].id, target.id);
    assert.equal(reordered[1].label, 'Main banner · Slide 2');
    const edited = applyDesign({ ...proposal, theme: moved });
    assert.deepEqual(edited.hero.bannerSlides.map(s => s.title), ['Winter', 'Spring arrivals']);
    assert.equal(edited.hero.title, 'Winter');
    assert.equal(applyDesign({ ...proposal, theme: moved, target: reordered[0] }), moved);
    for (const stale of [withSlides(winter), withSlides(winter, { ...spring, enabled: false }), withSlides(spring, spring)]) {
        assert.equal(applyDesign({ ...proposal, theme: stale }), stale);
    }
});

test('the same section ID on another page cannot accept a previous suggestion', () => {
    const pages = ['about', 'contact'].map(id => ({ id, title: id, sections: [
        { id: 'intro', type: 'TextBlock', title: 'Introduction', settings: { text: 'Welcome' } }
    ] }));
    const theme = loadBuilderTheme({ customPages: pages });
    const [target] = designTargets(theme, pages[0], planAccess);
    assert.equal(target.sectionId, 'intro');
    assert.equal(applyDesign({ theme, target, page: pages[1], planAccess,
        selected: { headline: true }, suggestion: { headline: 'About us' } }), theme);
});

test('banner targets use visible headlines, disambiguate repeated titles and respect cleared links', () => {
    const sections = ['Spring', 'Winter', 'Winter', 'Summer'].map((title, index) => ({
        type: 'Banner', id: 'banner-' + index, title: 'Promotional banner',
        settings: { title, buttonText: 'Read', buttonLink: ['/policies', '/products/a', '#products', ''][index] }
    }));
    const theme = loadBuilderTheme({ homepageSections: sections });
    const titles = getSectionDisplayTitles(theme.homepageSections);
    const targets = designTargets(theme, null, planAccess).filter(t => t.sectionId);
    assert.deepEqual(titles, ['Spring', 'Section 2 · Winter', 'Section 3 · Winter', 'Summer']);
    assert.deepEqual(targets.map(t => t.label), titles.map(title => 'Homepage · ' + title));
    assert.deepEqual(targets.map(t => t.suggestButton), [false, true, true, undefined]);
    assert.ok(!Object.hasOwn(targets.at(-1), 'button'));
    assert.equal(targets[2].destination, '/#products');
    const reordered = designTargets({ ...theme, homepageSections: [...theme.homepageSections].reverse() }, null, planAccess);
    assert.equal(reordered.find(t => t.sectionId === 'banner-2').label, 'Homepage · Section 2 · Winter');
    const [external] = designTargets(theme, null, planAccess, {
        ...branding, heroCta: { label: 'Follow us', url: 'https://example.com/products/promo' }
    });
    assert.equal(external.destination, 'https://example.com/products/promo');
    assert.equal(external.suggestButton, false);
});

test('AI recovery codes preserve the original operation ID but rejected inputs require a fresh operation', () => {
    const machine = createAiOperationState();
    const original = machine.begin('store.design', 'snapshot');
    for (const code of ['AI_SETTLEMENT_PENDING', 'AI_RESULT_NOT_ACCEPTED', 'AI_REQUEST_IN_PROGRESS']) {
        assert.equal(canRetryAiResponse({ status: 409, data: { code } }), true);
        assert.equal(machine.begin('store.design', 'snapshot', true).id, original.id);
    }
    assert.equal(canRetryAiResponse({ status: 409, data: { code: 'AI_REQUEST_INPUT_CONFLICT' } }), false);
    assert.throws(() => machine.begin('store.design', 'changed', true));
});
