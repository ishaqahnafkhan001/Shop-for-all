// Section editors, inline fields and drag handles share one section list. Only
// the selected page gets this list back. History and autosave keep the full theme.
export function pageWorkspace(theme, page) {
    return page ? { ...theme, homepageSections: page.sections } : theme;
}

export function editPageWorkspace(theme, pageId, update) {
    if (!pageId) return update(theme);
    const page = theme.customPages?.find(item => item.id === pageId);
    if (!page) return theme; // e.g. an upload finished after the page was removed
    const current = pageWorkspace(theme, page);
    const next = update(current);
    if (current === next) return theme;
    return {
        ...next,
        homepageSections: theme.homepageSections,
        customPages: next.customPages.map(item => item.id === pageId ? { ...item, sections: next.homepageSections } : item)
    };
}

export const pageSlug = title => title.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').slice(0, 80).replace(/^-|-$/g, '');

export function pageProblem(pages, { title, slug, id }) {
    if (!title.trim() || title.trim().length > 100) return 'Enter a page title of up to 100 characters.';
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) return 'Use lowercase letters, numbers and single hyphens in the address.';
    if (pages.some(page => page.id !== id && page.slug === slug)) return 'Another page already uses this address.';
    if (!id && pages.length >= 10) return 'This store already has 10 pages.';
    return '';
}

export function savePage(theme, page, addMenuLink) {
    const pages = theme.customPages || [];
    const original = pages.find(item => item.id === page.id);
    const url = '/pages/' + page.slug;
    const updated = {
        ...theme,
        customPages: original ? pages.map(item => item === original ? { ...item, title: page.title, slug: page.slug } : item)
            : [...pages, page]
    };
    if (!original) {
        if (addMenuLink) updated.navigation = [...(theme.navigation || []), {
            label: page.title, url, isExternal: false, sortOrder: theme.navigation?.length || 0, children: [], megaMenu: false
        }];
        return updated;
    }
    // Preserve custom labels and query strings. Only internal destinations with
    // the exact old path are updated, including buttons in saved sections.
    const old = '/pages/' + original.slug;
    const pointsHere = value => typeof value === 'string' && value.split(/[?#]/)[0] === old;
    const rewrite = (obj, keys) => {
        const result = { ...obj };
        for (const key of keys) if (pointsHere(obj[key])) result[key] = url + obj[key].slice(old.length);
        return result;
    };
    const menu = links => links.map(item => ({
        ...rewrite(item, ['url']),
        ...(item.label === original.title && pointsHere(item.url) ? { label: page.title } : {}),
        ...(item.children ? { children: menu(item.children) } : {})
    }));
    const section = item => item.settings ? { ...item, settings: rewrite(item.settings, ['buttonLink', 'link', 'ctaUrl']) } : item;
    if (theme.navigation) updated.navigation = menu(theme.navigation);
    if (theme.footer?.links) updated.footer = { ...theme.footer, links: menu(theme.footer.links) };
    if (theme.hero) {
        const keys = ['primaryCtaLink', 'secondaryCtaLink', 'ctaUrl'];
        updated.hero = rewrite(theme.hero, keys);
        if (theme.hero.bannerSlides) updated.hero.bannerSlides = theme.hero.bannerSlides.map(slide => rewrite(slide, keys));
    }
    if (theme.homepageSections) updated.homepageSections = theme.homepageSections.map(section);
    updated.customPages = updated.customPages.map(item => ({ ...item, sections: item.sections.map(section) }));
    if (theme.savedSections) updated.savedSections = theme.savedSections.map(item => ({ ...item, section: section(item.section) }));
    return updated;
}

export function sectionCopy(section, id) {
    const copy = structuredClone(section);
    delete copy._id;
    copy.id = id;
    copy.sortOrder = 0;
    copy.settings = { ...copy.settings, isLocked: false };
    return copy;
}

export function pageField(path, theme) {
    const match = path.match(/^customPages\.(\d+)(?:\.sections\.(\d+)(.*))?/);
    if (!match) return null;
    const page = theme.customPages?.[Number(match[1])];
    if (!page) return null;
    return { page, path: match[2] ? 'homepageSections.' + match[2] + match[3] : '' };
}
