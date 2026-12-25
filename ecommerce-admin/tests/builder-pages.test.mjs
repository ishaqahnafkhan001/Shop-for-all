import test from 'node:test';
import assert from 'node:assert/strict';
import { editPageWorkspace, pageSlug, pageField, pageProblem, savePage, sectionCopy } from '../src/pages/dashboard/StoreBuilder/pageWorkspace.js';
import { getBuilderLinkIssues, getDestinationGroups } from '../src/pages/dashboard/StoreBuilder/storeBuilderLinks.js';
import { previewRoute } from '../src/pages/dashboard/StoreBuilder/shopperSession.js';
import { evaluateReadiness } from '../src/pages/dashboard/StoreBuilder/readiness.js';

const section = { id: 'home', type: 'Banner', settings: { buttonLink: '/pages/about#visit', desktopImages: ['banner'], isLocked: true } };
const page = { id: 'page-1', title: 'About', slug: 'about', sections: [sectionCopy(section, 'visit')] };
const theme = { homepageSections: [section], customPages: [page], navigation: [{ label: 'Visit', url: '/pages/about' }] };

test('projecting page changes preserves global changes, homepage and other pages, including late callbacks', () => {
    const extra = { ...page, id: 'extra', slug: 'extra', sections: [] };
    const edited = editPageWorkspace({ ...theme, customPages: [page, extra] }, page.id, prev => ({
        ...prev, logoUrl: 'new', homepageSections: prev.homepageSections.map(row => ({ ...row, title: 'New visit' }))
    }));
    assert.equal(edited.homepageSections, theme.homepageSections);
    assert.equal(edited.customPages[0].sections[0].title, 'New visit');
    assert.equal(edited.logoUrl, 'new');
    assert.equal(edited.customPages[1], extra);
    assert.equal(editPageWorkspace(theme, 'deleted', () => assert.fail()), theme);
});

test('copies preserve nested content without shared mutable values or locked state', () => {
    const copy = sectionCopy({ ...section, _id: 'db', sortOrder: 10 }, 'fresh');
    copy.settings.desktopImages.push('second');
    assert.equal(copy._id, undefined);
    assert.equal(copy.sortOrder, 0);
    assert.equal(copy.settings.isLocked, false);
    assert.deepEqual(section.settings.desktopImages, ['banner']);
    assert.equal(section.settings.isLocked, true);
});

test('page address validation, creation and exact link rewrites cover menus, buttons and saved copies', () => {
    assert.equal(pageSlug('  Café & Gifts — 2026 '), 'cafe-gifts-2026');
    assert.ok(pageProblem([page], { ...page, id: null }));
    for (const slug of ['', 'a--b', '../a', 'has space', 'a'.repeat(81)]) assert.ok(pageProblem([], { ...page, slug }));
    const created = savePage({}, page, true);
    assert.equal(created.navigation[0].url, '/pages/about');
    const renamed = savePage({
        ...theme, footer: { links: [{ label: 'About', url: '/pages/about?from=footer' }] },
        navigation: [{ label: 'More', url: '#', children: [...theme.navigation, { url: '/pages/about-us' }] }],
        hero: { bannerSlides: [{ primaryCtaLink: '/pages/about', secondaryCtaLink: 'https://other.test/pages/about' }] },
        savedSections: [{ section }]
    }, { ...page, title: 'History', slug: 'history' });
    assert.equal(renamed.footer.links[0].url, '/pages/history?from=footer');
    assert.equal(renamed.footer.links[0].label, 'History');
    assert.deepEqual(renamed.navigation[0].children, [{ label: 'Visit', url: '/pages/history' }, { url: '/pages/about-us' }]);
    assert.equal(renamed.hero.bannerSlides[0].secondaryCtaLink, 'https://other.test/pages/about');
    assert.equal(renamed.hero.bannerSlides[0].primaryCtaLink, '/pages/history');
    for (const item of [renamed.homepageSections[0], renamed.customPages[0].sections[0], renamed.savedSections[0].section]) {
        assert.equal(item.settings.buttonLink, '/pages/history#visit');
    }
    assert.equal(section.settings.buttonLink, '/pages/about#visit');
});

test('picker, shopper and validation resolve the same internal page targets', () => {
    assert.ok(getDestinationGroups({ theme }).Pages.some(item => item.url === '/pages/about'));
    assert.deepEqual(previewRoute('/pages/about'), { page: 'custom', value: 'about' });
    assert.deepEqual(getBuilderLinkIssues(theme), []);
    assert.equal(getBuilderLinkIssues({ ...theme, customPages: [] }).length, 2);
    const missing = { ...theme, customPages: [{ ...page, slug: 'gone' }] };
    const issue = getBuilderLinkIssues(missing).find(item => item.path.startsWith('customPages.'));
    assert.deepEqual(pageField(issue.path, missing), { page: missing.customPages[0], path: 'homepageSections.0.settings.buttonLink' });
    const result = evaluateReadiness({ theme: { customPages: [{ ...page, sections: [] }] }, slides: [], products: [], issues: [] });
    assert.ok(result.suggestions.some(item => item.path === 'customPages.0.sections'));
});
