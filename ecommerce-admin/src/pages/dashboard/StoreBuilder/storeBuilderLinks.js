// The theme contract keeps at most 20 links per menu and 100 other array entries.
export const MENU_LINK_LIMIT = 20;
export const FOOTER_LINK_LIMIT = 100;

export function getBuilderLinkOptions(theme, collections = []) {
    return [
        ['/', 'Home'],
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

export function getBuilderLinkIssues(theme) {
    const issues = [];
    const catalogEnabled = theme.allProducts?.isEnabled !== false;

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
