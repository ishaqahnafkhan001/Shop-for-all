// The theme contract keeps at most 20 links per menu and 100 other array entries.
export const MENU_LINK_LIMIT = 20;
export const FOOTER_LINK_LIMIT = 100;

export function getBuilderLinkOptions(theme, collections = []) {
    return [
        ['/', 'Home'],
        ...(theme.customPages || []).map(page => ['/pages/' + page.slug, page.title]),
        ...(theme.allProducts?.isEnabled === false ? [] : [['/#products', theme.allProducts?.title || 'All products']]),
        ['/track', 'Track order'],
        ['/cart', 'Cart'],
        ['/account', 'Account'],
        ['/policies', 'All policies'],
        ['/policies/shipping', 'Shipping policy'],
        ['/policies/refund', 'Refund policy'],
        ['/policies/privacy', 'Privacy policy'],
        ['/policies/terms', 'Terms and conditions'],
        ...collections.filter(item => item?.slug).map(item => [`/collections/${item.slug}`, item.title || item.slug]),
    ];
}

const thumbnail = image => typeof image === 'string' ? image : image?.url;
const compact = items => [...new Map(items.map(item => [item.url, item])).values()];

export function productLinkOptions(products = []) {
    return compact(products.filter(item => item?._id && !item.isDeleted && item.previewCard !== null)
        .map(product => ({
            url: `/products/${encodeURIComponent(product.slug || product._id)}`,
            label: product.title || product.name || String(product._id),
            image: thumbnail(product.images?.[0]),
            product
        })));
}

function sectionLink(section) {
    const id = section.id || section._id;
    if (!id || section.isEnabled === false || section.mobileSettings?.isVisible === false ||
        section.desktopSettings?.isVisible === false) return null;
    return `/#section-${encodeURIComponent(id)}`;
}

export function getDestinationGroups({ theme = {}, products, categories = [], categoryDetails = [], collections = [], emptySections }) {
    const routes = getBuilderLinkOptions(theme);
    const groups = { Pages: [], Products: productLinkOptions(products), Categories: [], Collections: [], Sections: [], Policies: [] };
    for (const [url, label] of routes) {
        const kind = url.startsWith('/policies') ? 'Policies' : url === '/#products' ? 'Sections' : 'Pages';
        groups[kind].push({ url, label });
    }
    const byName = new Map(categoryDetails.map(category => [category.name, category]));
    const values = categories.map(value => byName.get(value) || value);
    groups.Categories = compact([...values, ...categoryDetails].flatMap(category => {
        const label = typeof category === 'string' ? category : category?.name || category?.title || category?.slug;
        if (!label) return [];
        return [{ label, url: `/categories/${encodeURIComponent(category.slug || label)}`, image: thumbnail(category.coverImage || category.image) }];
    }));
    groups.Collections = compact(collections.filter(item => item?.slug && item.isActive !== false).map(item => ({
        url: `/collections/${encodeURIComponent(item.slug)}`, label: item.title || item.slug, image: thumbnail(item.coverImage || item.image)
    })));
    for (const section of theme.homepageSections || []) {
        if (emptySections?.has(section.id)) continue;
        const url = sectionLink(section);
        if (url) groups.Sections.push({ url, label: section.settings?.title || section.title || section.settings?.visualLabel || section.type });
    }
    return groups;
}

export function getBuilderLinkIssues(theme) {
    const issues = [];
    const catalogEnabled = theme.allProducts?.isEnabled !== false;
    const visible = new Set((theme.homepageSections || []).map(sectionLink));
    const pages = new Set((theme.customPages || []).map(page => '/pages/' + page.slug));
    const problem = url => {
        if (!url) return '';
        if (url.startsWith('/#section-') && !visible.has(url)) return 'Choose a homepage section that is visible on desktop and mobile.';
        const route = url.split(/[?#]/)[0].replace(/\/+$/, '');
        if (/^\/pages(?:\/|$)/.test(route) && !pages.has(route)) return 'Choose an existing store page or update this link.';
        return '';
    };
    (theme.hero?.bannerSlides || []).forEach((slide, index) => {
        for (const key of ['primaryCtaLink', 'secondaryCtaLink']) {
            const message = problem(slide[key]);
            if (message) issues.push({ path: `hero.bannerSlides.${index}.${key}`, group: 'hero',
                message: `Slide ${index + 1} — ${message}` });
        }
    });
    function checkSections(sections, prefix, area = '') {
        (sections || []).forEach((section, index) => {
            const message = problem(section.settings?.buttonLink);
            if (message) issues.push({ path: `${prefix}.${index}.settings.buttonLink`, group: 'sections',
                message: area + (section.title || 'Banner') + ' — ' + message });
        });
    }
    checkSections(theme.homepageSections, 'homepageSections');
    (theme.customPages || []).forEach((item, i) => checkSections(item.sections, 'customPages.' + i + '.sections', item.title + ' · '));

    function checkLinks(links, path, group, limit) {
        if (links.length > limit) {
            issues.push({ path, group, message: `Keep this list to ${limit} links or fewer.` });
        }
        links.forEach((link, index) => {
            const key = `${path}.${index}`;
            const label = link.label?.trim() || `Link ${index + 1}`;
            const url = link.url?.trim() || '';
            const route = url.split(/[?#]/)[0].replace(/\/+$/, '');
            let message;
            if (!url || (url === '#' && !link.children?.length)) {
                message = 'Choose a destination.';
            } else if (problem(url)) {
                message = problem(url);
            } else if (route === '/products' || (!catalogEnabled && ['#products', '/#products'].includes(url))) {
                message = catalogEnabled ? 'Use /#products for the catalog.' : 'Enable All Products or choose another destination.';
            } else if (/^\/(collections?|categories)$/.test(route)) {
                message = 'Choose a specific collection or category.';
            } else if (/^\/policy(?:\/|$)/.test(route)) {
                message = `Use ${route.replace('/policy', '/policies')} for the policy page.`;
            }
            if (message) issues.push({ path: `${key}.url`, group, message: `${label} — ${message}` });
            if (group === 'footer' && !link.label?.trim()) {
                issues.push({ path: `${key}.label`, group, message: 'Add a label for the footer link.' });
            }
            if (link.children?.length) checkLinks(link.children, `${key}.children`, group, MENU_LINK_LIMIT);
        });
    }

    checkLinks(theme.navigation || [], 'navigation', 'navigation', MENU_LINK_LIMIT);
    checkLinks(theme.footer?.links || [], 'footer.links', 'footer', FOOTER_LINK_LIMIT);
    return issues;
}
