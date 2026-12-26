'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    normalizeTheme, validateTheme, resolveEffectiveTheme, getPublicThemeForPlan, summarizeThemeChanges,
    assertStoreBuilderUpdateAllowed, getThemePropertyCapability
} = require('@scaleup/storefront-theme');
const { resolvePrebuiltTheme } = require('@scaleup/storefront-theme/prebuilt');

const full = { storeBuilderAccess: 'full' };
const limited = { storeBuilderAccess: 'limited' };
const banner = { id: 'banner-1', type: 'Banner', settings: {
    title: 'Our team', desktopImage: '/images/desktop.jpg', mobileImage: '/images/mobile.jpg',
    buttonLink: '/pages/contact'
} };
const page = { id: 'about-page', slug: 'about-us', title: 'About us', sections: [banner] };
const saved = { id: 'copy-1', name: 'Private library item', section: banner };
const candidate = { customPages: [page], savedSections: [saved] };

test('custom pages and saved sections use the homepage contract and survive theme changes as independent copies', () => {
    const theme = normalizeTheme(candidate);
    assert.equal(validateTheme(theme).valid, true);
    assert.deepEqual(theme.savedSections[0].section, theme.customPages[0].sections[0]);
    const after = resolvePrebuiltTheme({ currentTheme: theme, presetId: 'modern-general', appliedAt: '2026-10-20T00:00:00Z' });
    assert.deepEqual(after.customPages, theme.customPages);
    assert.deepEqual(after.savedSections, theme.savedSections);
    after.customPages[0].sections[0].settings.title = 'A new title';
    assert.equal(after.savedSections[0].section.settings.title, 'Our team');
    assert.equal(theme.customPages[0].sections[0].settings.title, 'Our team');
    assert.deepEqual(summarizeThemeChanges({}, theme).map(change => change.area), ['Pages', 'Saved sections']);
    assert.deepEqual(normalizeTheme({ customPages: [], savedSections: [] }), normalizeTheme({}));
});

test('public resolution omits library content and only full access can serve custom pages or modify protected data', () => {
    const theme = normalizeTheme(candidate);
    for (const planAccess of [full, limited, { storeBuilderAccess: 'none' }]) {
        for (const visible of [getPublicThemeForPlan(theme, planAccess), resolveEffectiveTheme(theme, { planAccess })]) {
            assert.equal(visible.savedSections, undefined);
            assert.deepEqual(visible.customPages, planAccess === full ? theme.customPages : undefined);
        }
        for (const key of Object.keys(candidate)) {
            assert.equal(getThemePropertyCapability(key, { planAccess, theme }).allowedByPlan, planAccess === full);
        }
    }
    assert.equal(theme.savedSections[0].name, saved.name);
    assert.doesNotThrow(() => assertStoreBuilderUpdateAllowed({ currentTheme: theme, incomingTheme: theme, planAccess: limited }));
    for (const incomingTheme of [{ ...theme, customPages: [] }, { ...theme, savedSections: [] }]) {
        assert.throws(() => assertStoreBuilderUpdateAllowed({ currentTheme: theme, incomingTheme, planAccess: limited }),
            { code: 'STORE_BUILDER_CAPABILITY_REQUIRED' });
    }
});

test('validation identifies nested section errors, invalid addresses, excessive lists and duplicate identities', () => {
    const cases = [
        [{ customPages: [page, { ...page, id: 'duplicate-url' }] }, 'customPages.1.slug'],
        [{ customPages: [{ ...page, slug: 'a--b' }] }, 'customPages.0.slug'],
        [{ customPages: [{ ...page, title: ' ' }] }, 'customPages.0.title'],
        [{ customPages: Array(11).fill(page) }, 'customPages'],
        [{ customPages: [{ ...page, sections: Array(31).fill(banner) }] }, 'customPages.0.sections'],
        [{ customPages: [page], homepageSections: [banner] }, 'customPages.0.sections.0.id'],
        [{ savedSections: Array(31).fill(saved) }, 'savedSections'],
        [{ savedSections: [{ ...saved, name: 'a'.repeat(101) }] }, 'savedSections.0.name'],
        [{ savedSections: [{ ...saved, section: { ...banner, settings: false } }] }, 'savedSections.0.section.settings'],
        [{ savedSections: [{ ...saved, section: { ...banner, settings: { variant: 'bad' } } }] }, 'savedSections.0.section.settings.variant'],
        [{ customPages: [{ ...page, sections: [{ ...banner, settings: { buttonLink: 'javascript:void(0)' } }] }] },
            'customPages.0.sections.0.settings.buttonLink'],
        [{ customPages: [{ ...page, sections: [{ ...banner, type: 'FeaturedProducts', settings: { source: { type: 'collection' } } }] }] },
            'customPages.0.sections.0.settings.source.collectionId']
    ];
    for (const [input, path] of cases) {
        const errors = validateTheme(input).errors;
        assert.ok(errors.some(error => error.path === path), path + ' missing in ' + JSON.stringify(errors));
    }
});
