import { isStudio } from '@scaleup/storefront-theme';
import { studioSettings } from './studioSettings.js';

// Keep the field path shared by search, validation and the inspector.
const groups = {
    brand: 'Store identity', colors: 'Colors', typography: 'Fonts & text', layout: 'Layout',
    navigation: 'Header & menu', hero: 'Main banner', products: 'Product appearance',
    checkout: 'Checkout', mobile: 'Mobile', policies: 'Policies', footer: 'Footer', sections: 'Sections'
};
const field = (group, path, label, area = groups[group], keywords = '') => ({ group, path, label, area, keywords });
const fields = (group, prefix, labels, area) => Object.entries(labels).map(([key, label]) =>
    field(group, prefix ? prefix + '.' + key : key, label, area));

export const settingsRegistry = [
    field('brand', 'logoUrl', 'Store logo', undefined, 'brand image header'),
    field('brand', 'faviconUrl', 'Browser tab icon', undefined, 'favicon'),
    field('navigation', 'header.variant', 'Header layout', undefined, 'navbar navigation'),
    ...fields('typography', 'typography', { headingFont: 'Heading font', bodyFont: 'Body font', headingWeight: 'Heading weight' }),
    ...fields('layout', 'layout', {
        containerWidth: 'Container width', contentSpacing: 'Content spacing', sectionWidth: 'Section width',
        sectionPaddingTop: 'Top padding', sectionPaddingBottom: 'Bottom padding', sectionMarginTop: 'Top margin',
        sectionMarginBottom: 'Bottom margin', productColumnsDesktop: 'Desktop product columns',
        productColumnsTablet: 'Tablet product columns', productColumnsMobile: 'Mobile product columns',
        productGap: 'Product gap', cardAlignment: 'Card alignment'
    }),
    ...fields('hero', 'hero', { variant: 'Banner layout', height: 'Banner height', overlayOpacity: 'Image overlay' }),
    ...fields('mobile', 'mobile', {
        heroComposition: 'Banner composition', sectionSpacing: 'Section spacing',
        stickyCheckoutButton: 'Sticky checkout button', compactHeader: 'Compact header', showBottomNavigation: 'Bottom navigation'
    }),
    ...fields('products', 'allProducts', {
        isEnabled: 'Show all products', title: 'Catalog title', subtitle: 'Catalog subtitle', desktopColumns: 'Desktop columns',
        tabletColumns: 'Tablet columns', mobileColumns: 'Mobile columns', spacing: 'Catalog spacing'
    }, 'All products'),
    ...fields('products', 'productCard', {
        style: 'Card style', imageFit: 'Image fit', aspectRatio: 'Image aspect ratio', borderRadius: 'Card corners',
        imageRadius: 'Image corners', shadow: 'Shadow', titleSize: 'Title size', titleWeight: 'Title weight',
        priceSize: 'Price size', showSku: 'Show SKU', showWishlist: 'Wishlist button',
        buttonStyle: 'Button style', buttonShape: 'Add to cart button shape',
        showCategory: 'Show category', showRating: 'Show rating', showReviews: 'Show reviews', showStock: 'Show stock',
        showDiscountBadge: 'Discount badge', showQuickBuy: 'Quick buy', hoverZoom: 'Zoom on hover'
    }),
    ...fields('checkout', 'checkoutBranding', {
        logoUrl: 'Checkout logo', bannerText: 'Checkout banner text', trustMessage: 'Trust message', buttonStyle: 'Button style'
    }),
    ...fields('footer', 'footer', {
        text: 'Short description', contactLabel: 'Contact link text', contactEmail: 'Contact email',
        facebookUrl: 'Facebook URL', instagramUrl: 'Instagram URL', twitterUrl: 'X / Twitter URL',
        youtubeUrl: 'YouTube URL', tiktokUrl: 'TikTok URL'
    }),
    ...fields('policies', 'policies', { refund: 'Refund policy', shipping: 'Shipping policy', terms: 'Terms and conditions', privacy: 'Privacy policy' })
];

const colorLabel = label => /color/i.test(label) ? label : label + ' color';

export function buildSettingIndex(theme, slides, colorGroups, legacyColors, capabilities) {
    const id = theme.presentationVariant;
    const studio = isStudio(id);
    const studioPanels = studio && capabilities.sectionStructure.editable;
    const noHeroStyle = id === 'nordic-living' || id === 'single-product';
    const index = settingsRegistry.filter(item => {
        if (studioPanels && ['layout', 'products', 'mobile'].includes(item.group)) return false;
        if (studio && item.path === 'hero.variant') return false;
        return !noHeroStyle || item.group !== 'hero';
    });
    if (studioPanels) {
        for (const { group, path, label, key } of studioSettings(id)) {
            index.push(field(group, path, label, groups[group], key === 'stickyDetails' ? 'sticky checkout button' : ''));
        }
    }
    const add = (group, prefix, labels, area) => index.push(...fields(group, prefix, labels, area));
    colorGroups.forEach(group => group.fields.forEach(({ path, label, help }) => {
        if (capabilities.colors.editable || path === 'brand.primary') {
            index.push({ ...field('colors', 'colors.' + path, colorLabel(label), group.title, help), colorSection: group.id });
        }
    }));
    if (capabilities.colors.editable) {
        legacyColors.forEach(({ key, label, help }) => index.push(field('colors', 'colors.' + key, colorLabel(label), 'Advanced colors', help)));
    }
    slides.forEach((slide, i) => add('hero', 'hero.bannerSlides.' + i, {
        title: 'Headline', subtitle: 'Subtitle', badgeText: 'Badge text', discountText: 'Offer text',
        desktopImage: 'Desktop image', ...(id !== 'nordic-living' && { mobileImage: 'Mobile image' }),
        ...(id !== 'single-product' && { primaryCtaText: 'Primary button text', primaryCtaLink: 'Primary button link',
            secondaryCtaText: 'Secondary button text', secondaryCtaLink: 'Secondary button link' })
    }, 'Main banner · Slide ' + (i + 1) + (slide.title ? ' · ' + slide.title : '')));
    const addLinks = (group, links, prefix, parent) => (links || []).forEach((link, i) => {
        const path = prefix + '.' + i;
        const name = parent + ' · ' + (link.label || 'Link ' + (i + 1));
        add(group, path, { label: 'Link label', url: 'Link URL', ...(prefix === 'navigation' ? { megaMenu: 'Wide desktop menu' } : {}) }, name);
        if (link.children) addLinks(group, link.children, path + '.children', name);
    });
    addLinks('navigation', theme.navigation, 'navigation', groups.navigation);
    addLinks('footer', theme.footer?.links, 'footer.links', groups.footer);
    const addSections = (sections, prefix, pageName = '') => (sections || []).forEach((section, i) => {
        const name = pageName + (section.title || section.type) + ' · Section ' + (i + 1);
        const root = prefix + '.' + i;
        add('sections', root, { title: 'Section title', type: 'Section type', isEnabled: 'Section visibility',
            'desktopSettings.isVisible': 'Visible on desktop', 'mobileSettings.isVisible': 'Visible on mobile' }, name);
        const content = {
            Banner: { title: 'Banner headline', subtitle: 'Subtitle', desktopImages: 'Desktop images', mobileImages: 'Mobile images', buttonText: 'Button text', buttonLink: 'Button link' },
            FeaturedProducts: {},
            BrandStory: { imageUrl: 'Story image', text: 'Story text' },
            Reviews: { mode: 'Review source', reviewIds: 'Customer reviews', text: 'Fallback text' },
            CategoryList: { maxCategories: 'Max categories', columns: 'Desktop columns' }
        };
        const extra = content[section.type] || (['TextBlock', 'Newsletter', 'FAQ', 'TrustBadges', 'PromoBlock'].includes(section.type)
            ? { text: 'Section text' } : {});
        add('sections', root + '.settings', extra, name);
        if (capabilities.sections[section.type]?.variants?.allowed?.length) {
            add('sections', root + '.settings', { variant: 'Section layout' }, name);
        }
        if (['FeaturedProducts', 'CategoryList'].includes(section.type)) {
            add('sections', root + '.mobileSettings', { columns: 'Mobile columns' }, name);
        }
        if (section.type === 'FeaturedProducts') {
            const type = section.settings?.source?.type || section.source?.type || 'manual';
            index.push(field('sections', root + '.settings.source.type', 'Product source', name,
                'automatic featured products new arrivals best sellers discounted products collection manual'));
            if (type === 'manual') add('sections', root + '.settings', { productIds: 'Featured products' }, name);
            else add('sections', root + '.settings.source', { limit: 'Maximum products' }, name);
            if (type === 'collection') add('sections', root + '.settings.source', { collectionId: 'Collection' }, name);
            add('sections', root + '.desktopSettings', { columns: 'Desktop columns' }, name);
        }
    });
    addSections(theme.homepageSections, 'homepageSections');
    (theme.customPages || []).forEach((page, i) => {
        const path = 'customPages.' + i;
        add('sections', path, { title: 'Page title', slug: 'Page address' }, page.title);
        addSections(page.sections, path + '.sections', page.title + ' · ');
    });
    return index;
}

const normalize = text => text.toLowerCase().replace(/colour/g, 'color').replace(/navbar/g, 'header').replace(/\bhero\b/g, 'banner').trim();
export function searchSettings(settings, query) {
    const normalized = normalize(query);
    if (!normalized) return [];
    const terms = normalized.split(/\s+/);
    const matches = [];
    for (const setting of settings) {
        const label = normalize(setting.label);
        const title = normalize(setting.area + ' ' + setting.label);
        const all = normalize([title, setting.keywords, setting.path, groups[setting.group], setting.group].join(' '));
        if (!terms.every(term => all.includes(term))) continue;
        const score = label === normalized ? 0 : title.includes(normalized) ? 1
            : terms.every(term => title.includes(term)) ? 2 : 3;
        matches.push({ ...setting, score });
    }
    return matches.sort((a, b) => a.score - b.score);
}
