'use strict';

const PAGE_LIMIT = 10;
const SECTION_LIMIT = 30;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(id)
    && !['constructor', 'prototype', '__proto__'].includes(id);
const validSlug = slug => typeof slug === 'string' && slug.length <= 80 && slugPattern.test(slug);

// Pages and saved copies share the exact section normalizer, limits and
// validation used for the homepage. Empty lists remain absent in legacy themes.
module.exports = ({ cleanText, normalizeHomepageSections, isLegacyAllProductsSection }) => {
    const normalizePageContent = theme => {
        const pages = Array.isArray(theme.customPages) ? theme.customPages : [];
        const copies = Array.isArray(theme.savedSections) ? theme.savedSections : [];
        const seen = new Set();
        theme.customPages = pages.filter(page => {
            if (!validId(page?.id) || !validSlug(page.slug) || seen.has(page.slug)) return false;
            seen.add(page.slug);
            return true;
        }).slice(0, PAGE_LIMIT).map(page => ({
            id: page.id,
            title: cleanText(page.title, 100),
            slug: page.slug,
            sections: normalizeHomepageSections(page.sections)
        }));
        theme.savedSections = copies.filter(copy => validId(copy?.id)).slice(0, SECTION_LIMIT).map(copy => ({
            id: copy.id,
            name: cleanText(copy.name, 100),
            section: normalizeHomepageSections([copy.section])[0]
        })).filter(copy => copy.section);
        if (!theme.customPages.length) delete theme.customPages;
        if (!theme.savedSections.length) delete theme.savedSections;
    };

    const validatePageContent = (theme, homepage, validateSection, errors) => {
        const invalid = (path, message) => errors.push({ path, code: 'INVALID_PAGE_CONTENT', message });
        const sectionIds = new Set(homepage.map(section => section?.id));
        const slugs = new Set();
        const checkSection = (section, index, path, saved = false) => {
            validateSection(section, index, path);
            if (!validId(section?.id) || section.id.length > 80 || (!saved && sectionIds.has(section.id))) {
                invalid(path + '.id', 'Each section needs a unique ID of up to 80 characters.');
            }
            if (!saved) sectionIds.add(section?.id);
            if (section && isLegacyAllProductsSection(section)) {
                invalid(path + '.settings.source', 'Select products or choose an automatic source.');
            }
        };
        const checkEntries = (key, field, limit, validate) => {
            const entries = theme[key];
            if (entries === undefined) return;
            if (!Array.isArray(entries) || entries.length > limit) {
                invalid(key, 'Provide a list of up to ' + limit + (field === 'title' ? ' custom pages.' : ' saved sections.'));
                return;
            }
            const ids = new Set();
            entries.forEach((entry, index) => {
                const path = key + '.' + index;
                if (!validId(entry?.id) || ids.has(entry.id)) invalid(path + '.id', 'Use a unique ID for each item.');
                ids.add(entry?.id);
                const value = entry?.[field];
                if (typeof value !== 'string' || !cleanText(value) || value.trim().length > 100) {
                    invalid(path + '.' + field, 'Enter a ' + field + ' of up to 100 characters.');
                }
                if (entry) validate(entry, path);
            });
        };
        checkEntries('customPages', 'title', PAGE_LIMIT, (page, path) => {
            if (!validSlug(page.slug) || slugs.has(page.slug)) {
                invalid(path + '.slug', 'Use a unique page address with lowercase letters, numbers and single hyphens, up to 80 characters.');
            }
            slugs.add(page.slug);
            if (!Array.isArray(page.sections) || page.sections.length > SECTION_LIMIT) {
                invalid(path + '.sections', 'Provide a list of up to 30 page sections.');
            } else {
                page.sections.forEach((section, index) => checkSection(section, index, path + '.sections.' + index));
            }
        });
        checkEntries('savedSections', 'name', SECTION_LIMIT, (copy, path) => {
            checkSection(copy.section, 0, path + '.section', true);
        });
    };

    return { normalizePageContent, validatePageContent };
};
